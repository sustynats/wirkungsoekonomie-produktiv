begin;

create schema debate_private;
revoke all on schema debate_private from public, anon, authenticated;

create table debate_private.charter_versions (
  version text primary key,
  text_hash text not null unique check (text_hash ~ '^[0-9a-f]{64}$'),
  published_at timestamptz not null default now(),
  current_flag boolean not null default false
);
create unique index debate_current_charter on debate_private.charter_versions (current_flag) where current_flag;
insert into debate_private.charter_versions (version, text_hash, current_flag)
values ('1.0', '7089ef4ff1c03fbd32ade643f5801bece7b337c45e23308718733b68b08d92cc', true);

create table debate_private.members (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null unique references auth.users on delete cascade,
  provider_subject text unique,
  verification_method text check (verification_method in ('oauth', 'manual')),
  verified_at timestamptz,
  status text not null default 'pending' check (status in ('pending','active','withdrawn','suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table debate_private.public_profiles (
  member_id uuid primary key references debate_private.members on delete cascade,
  display_name text check (length(display_name) between 1 and 80),
  verified_handle text unique check (verified_handle ~ '^[a-z0-9_][a-z0-9_.]{0,24}$' and right(verified_handle, 1) <> '.'),
  visibility boolean not null default false,
  approved_at timestamptz
);
create table debate_private.consents (
  id bigint generated always as identity primary key,
  member_id uuid not null references debate_private.members on delete cascade,
  charter_version text not null references debate_private.charter_versions,
  signed_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  visibility_consent_at timestamptz,
  visibility_withdrawn_at timestamptz
);
create unique index debate_open_signatures on debate_private.consents (member_id) where withdrawn_at is null;
create table debate_private.reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid references auth.users on delete set null,
  category text not null check (category in ('correction','conduct','privacy')),
  details text not null check (length(details) between 20 and 1200),
  link text check (length(link) <= 400),
  resolution text check (length(resolution) between 10 and 400),
  status text not null default 'open' check (status in ('open','review','resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table debate_private.moderators (auth_user_id uuid primary key references auth.users on delete cascade);
create table debate_private.admin_events (
  id bigint generated always as identity primary key,
  actor uuid references auth.users on delete set null,
  member_id uuid references debate_private.members on delete cascade,
  report_id uuid references debate_private.reports on delete cascade,
  action text not null,
  reason text check (length(reason) <= 400),
  created_at timestamptz not null default now()
);
create table debate_private.challenges (
  auth_user_id uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('oauth','manual')),
  proof_hash text not null,
  handle text,
  requested_at timestamptz,
  expires_at timestamptz not null,
  primary key (auth_user_id, kind)
);
create table debate_private.rate_limits (
  bucket text primary key,
  count int not null,
  expires_at timestamptz not null
);

alter table debate_private.charter_versions enable row level security;
alter table debate_private.members enable row level security;
alter table debate_private.public_profiles enable row level security;
alter table debate_private.consents enable row level security;
alter table debate_private.reports enable row level security;
alter table debate_private.moderators enable row level security;
alter table debate_private.admin_events enable row level security;
alter table debate_private.challenges enable row level security;
alter table debate_private.rate_limits enable row level security;
revoke all on all tables in schema debate_private from public, anon, authenticated;

create function public.debate_service(op text, actor_id uuid default null, input jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  m debate_private.members%rowtype;
  c debate_private.challenges%rowtype;
  p debate_private.public_profiles%rowtype;
  r debate_private.reports%rowtype;
  cv debate_private.charter_versions%rowtype;
  effective_actor uuid := actor_id;
  item_id uuid;
  reason_text text;
  allowed boolean;
  include_public boolean;
  result jsonb;
  offset_value integer;
begin
  if op = 'rate' then
    insert into debate_private.rate_limits as l (bucket, count, expires_at)
    values (input->>'bucket', 1, now() + make_interval(secs => (input->>'seconds')::int))
    on conflict (bucket) do update set
      count = case when l.expires_at <= now() then 1 else l.count + 1 end,
      expires_at = case when l.expires_at <= now() then excluded.expires_at else l.expires_at end
    returning count <= (input->>'limit')::int into allowed;
    return jsonb_build_object('allowed', allowed);
  end if;

  if op = 'directory' then
    select coalesce(jsonb_agg(item), '[]'::jsonb) into result from (
      select jsonb_build_object('handle', pp.verified_handle, 'name', pp.display_name) as item
      from debate_private.public_profiles pp
      join debate_private.members mm on mm.id = pp.member_id
      join debate_private.consents cs on cs.member_id = mm.id
      where mm.status = 'active' and mm.verified_at is not null
        and pp.visibility and pp.approved_at is not null and pp.verified_handle is not null
        and cs.withdrawn_at is null and cs.visibility_consent_at is not null
        and cs.visibility_withdrawn_at is null
      order by pp.verified_handle
      limit 60 offset greatest(0, least(120000, coalesce((input->>'offset')::int, 0)))
    ) profiles;
    return jsonb_build_object('profiles', result);
  end if;

  if op = 'purge' then
    delete from debate_private.rate_limits where expires_at < now();
    delete from debate_private.challenges where expires_at < now();
    delete from debate_private.members where status = 'pending' and updated_at < now() - interval '30 days';
    delete from debate_private.reports where status = 'resolved' and updated_at < now() - interval '90 days';
    delete from debate_private.admin_events where created_at < now() - interval '180 days';
    return '{}'::jsonb;
  end if;

  if actor_id is null then raise insufficient_privilege; end if;
  if op like 'admin_%' then
    if not exists (select 1 from debate_private.moderators where auth_user_id = actor_id) then
      raise insufficient_privilege;
    end if;
    if op = 'admin_list' then
      offset_value := greatest(0, coalesce((input->>'offset')::int, 0));
      return jsonb_build_object(
        'members', coalesce((select jsonb_agg(row) from (select mm.id, mm.status, mm.verified_at is not null as verified,
          pp.visibility, pp.approved_at is not null as approved, pp.verified_handle as handle
          from debate_private.members mm left join debate_private.public_profiles pp on pp.member_id = mm.id
          order by mm.updated_at desc, mm.id limit 60 offset offset_value) row), '[]'),
        'proofs', coalesce((select jsonb_agg(row) from (select auth_user_id as id, handle, expires_at
          from debate_private.challenges where kind = 'manual' and requested_at is not null and expires_at > now()
          order by requested_at, auth_user_id limit 60 offset offset_value) row), '[]'),
        'reports', coalesce((select jsonb_agg(row) from (select id, category, details, link, status, resolution
          from debate_private.reports order by updated_at desc, id limit 60 offset offset_value) row), '[]')
      );
    end if;

    item_id := (input->>'id')::uuid;
    reason_text := nullif(btrim(input->>'reason'), '');
    if reason_text is null or length(reason_text) not between 10 and 400 then raise check_violation; end if;
    if op in ('admin_report_review','admin_report_resolved') then
      update debate_private.reports
      set status = case when op = 'admin_report_review' then 'review' else 'resolved' end,
          resolution = reason_text, updated_at = now()
      where id = item_id returning * into r;
      if not found then raise no_data_found; end if;
      insert into debate_private.admin_events (actor, report_id, action, reason) values (actor_id, item_id, op, reason_text);
      return '{}'::jsonb;
    end if;
    if op in ('admin_verify','admin_reject_proof') then
      effective_actor := item_id;
    else
      select auth_user_id into strict effective_actor from debate_private.members where id = item_id;
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(effective_actor::text, 8460));
  select * into m from debate_private.members where auth_user_id = effective_actor for update;

  if op = 'start_oauth' then
    if m.status = 'suspended' then raise insufficient_privilege; end if;
    insert into debate_private.challenges(auth_user_id, kind, proof_hash, expires_at)
    values (actor_id, 'oauth', input->>'proof', now() + interval '10 minutes')
    on conflict (auth_user_id, kind) do update set proof_hash = excluded.proof_hash, expires_at = excluded.expires_at;
    return '{}'::jsonb;
  end if;
  if op = 'consume_oauth' then
    delete from debate_private.challenges where auth_user_id = actor_id and kind = 'oauth'
       and proof_hash = input->>'proof' and expires_at > now()
    returning * into c;
    return jsonb_build_object('consumed', found);
  end if;
  if op = 'start_manual' then
    if m.status = 'suspended' then raise insufficient_privilege; end if;
    insert into debate_private.challenges(auth_user_id, kind, proof_hash, handle, expires_at)
    values (actor_id, 'manual', input->>'proof', input->>'handle', now() + interval '24 hours')
    on conflict (auth_user_id, kind) do update set proof_hash = excluded.proof_hash, handle = excluded.handle, expires_at = excluded.expires_at, requested_at = null;
    return '{}'::jsonb;
  end if;
  if op = 'request_manual' then
    update debate_private.challenges set requested_at = now()
      where auth_user_id = actor_id and kind = 'manual' and expires_at > now();
    if not found then raise no_data_found; end if;
    return '{}'::jsonb;
  end if;

  if op in ('verify_oauth','admin_verify','admin_reject_proof') then
    if m.status = 'suspended' then raise insufficient_privilege; end if;
    if op in ('admin_verify', 'admin_reject_proof') then
      delete from debate_private.challenges where auth_user_id = effective_actor and kind = 'manual'
        and expires_at > now() and requested_at is not null
        and (op = 'admin_reject_proof' or proof_hash = input->>'proof')
      returning * into c;
      if not found then raise no_data_found; end if;
    end if;
    if op <> 'admin_reject_proof' then
      if m.provider_subject is not null and op = 'verify_oauth' and m.provider_subject <> input->>'subject' then
        raise check_violation;
      end if;
      insert into debate_private.members as mm (auth_user_id, provider_subject, verification_method, verified_at)
      values (effective_actor, input->>'subject', case when op = 'verify_oauth' then 'oauth' else 'manual' end, now())
      on conflict (auth_user_id) do update set provider_subject = coalesce(excluded.provider_subject, mm.provider_subject),
        verification_method = excluded.verification_method, verified_at = now(), updated_at = now()
      returning * into m;
      insert into debate_private.public_profiles as pp (member_id, display_name, verified_handle)
      values (m.id, case when op = 'verify_oauth' then input->>'name' end, coalesce(c.handle, input->>'handle'))
      on conflict (member_id) do update set display_name = excluded.display_name, verified_handle = excluded.verified_handle,
        visibility = pp.visibility and pp.verified_handle is not distinct from excluded.verified_handle and pp.display_name is not distinct from excluded.display_name,
        approved_at = case when pp.verified_handle is not distinct from excluded.verified_handle and pp.display_name is not distinct from excluded.display_name then pp.approved_at end
      returning * into p;
      if not p.visibility then
        update debate_private.consents set visibility_withdrawn_at = now()
        where member_id = m.id and visibility_consent_at is not null and visibility_withdrawn_at is null;
      end if;
    end if;
    if op like 'admin_%' then
      insert into debate_private.admin_events (actor, member_id, action, reason) values (actor_id, m.id, op, reason_text);
    end if;
    return '{}'::jsonb;
  end if;

  if op = 'report' then
    insert into debate_private.reports(reporter, category, details, link)
    values (actor_id, input->>'category', input->>'details', input->>'link') returning * into r;
    return jsonb_build_object('reference', r.id);
  end if;

  if op = 'account' then
    select * into p from debate_private.public_profiles where member_id = m.id;
    select * into c from debate_private.challenges where auth_user_id = actor_id and kind = 'manual' and expires_at > now();
    return jsonb_strip_nulls(jsonb_build_object(
      'status', coalesce(m.status, 'pending'), 'verified', m.verified_at is not null,
      'handle', p.verified_handle, 'name', p.display_name, 'visible', coalesce(p.visibility,false),
      'approved', p.approved_at is not null, 'manualPending', c.requested_at is not null
    ));
  end if;

  if op = 'delete' then
    delete from debate_private.challenges where auth_user_id = actor_id;
    delete from debate_private.reports where reporter = actor_id;
    delete from debate_private.admin_events where actor = actor_id;
    delete from debate_private.members where auth_user_id = actor_id;
    return '{}'::jsonb;
  end if;

  if m.id is null then raise no_data_found; end if;
  if op in ('join','public','private','withdraw') then
    if op in ('public','join') and (m.verified_at is null or m.status = 'suspended') then raise insufficient_privilege; end if;
    if op = 'join' then
      if m.status = 'active' then raise unique_violation; end if;
      select * into strict cv from debate_private.charter_versions where current_flag and text_hash = input->>'hash';
      if input->>'adult' is distinct from 'true' or input->>'charter' is distinct from 'true' then raise check_violation; end if;
      include_public := coalesce(input->>'public', 'false') = 'true';
      if include_public and not exists (select 1 from debate_private.public_profiles where member_id = m.id and verified_handle is not null) then raise check_violation; end if;
      insert into debate_private.consents(member_id, charter_version, visibility_consent_at)
      values (m.id, cv.version, case when include_public then now() end);
      update debate_private.members set status = 'active', updated_at = now() where id = m.id;
      update debate_private.public_profiles set visibility = include_public, approved_at = null where member_id = m.id;
    elsif op = 'public' then
      if m.status <> 'active' or input->>'public' is distinct from 'true' then raise check_violation; end if;
      update debate_private.public_profiles set visibility = true, approved_at = case when visibility then approved_at end
      where member_id = m.id and verified_handle is not null;
      if not found then raise check_violation; end if;
      update debate_private.consents set visibility_consent_at = now(), visibility_withdrawn_at = null
      where member_id = m.id and withdrawn_at is null and (visibility_consent_at is null or visibility_withdrawn_at is not null);
    else
      update debate_private.public_profiles set visibility = false, approved_at = null where member_id = m.id;
      update debate_private.consents set visibility_withdrawn_at = coalesce(visibility_withdrawn_at,now()),
        withdrawn_at = case when op = 'withdraw' then coalesce(withdrawn_at,now()) else withdrawn_at end
      where member_id = m.id and withdrawn_at is null;
      if op = 'withdraw' then
        update debate_private.members set status = case when status = 'suspended' then status else 'withdrawn' end, updated_at = now() where id = m.id;
      end if;
    end if;
    insert into debate_private.admin_events (member_id, action) values (m.id, op);
    return '{}'::jsonb;
  end if;

  if op = 'admin_approve' then
    if m.status <> 'active' then raise check_violation; end if;
    update debate_private.public_profiles set approved_at = now()
    where member_id = m.id and visibility and verified_handle is not null;
    if not found then raise check_violation; end if;
  elsif op in ('admin_hide','admin_suspend') then
    update debate_private.public_profiles set visibility = false, approved_at = null where member_id = m.id;
    update debate_private.consents set visibility_withdrawn_at = coalesce(visibility_withdrawn_at, now())
    where member_id = m.id and withdrawn_at is null;
    if op = 'admin_suspend' then
      update debate_private.members set status = 'suspended', updated_at = now() where id = m.id;
    end if;
  elsif op = 'admin_restore' then
    update debate_private.members set status = case when exists (
      select 1 from debate_private.consents where member_id = m.id and withdrawn_at is null
    ) then 'active' else 'withdrawn' end, updated_at = now() where id = m.id and status = 'suspended';
    if not found then raise check_violation; end if;
  else
    raise invalid_parameter_value;
  end if;
  insert into debate_private.admin_events (actor, member_id, action, reason) values (actor_id, m.id, op, reason_text);
  return '{}'::jsonb;
end;
$$;

revoke all on function public.debate_service(text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.debate_service(text, uuid, jsonb) to service_role;
commit;
