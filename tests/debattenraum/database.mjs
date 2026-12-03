import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const a = '00000000-0000-4000-8000-000000000001';
const b = '00000000-0000-4000-8000-000000000002';
const moderator = '00000000-0000-4000-8000-000000000003';
const hash = '7089ef4ff1c03fbd32ade643f5801bece7b337c45e23308718733b68b08d92cc';
const migration = new URL('../../ops/debattenraum/supabase/migrations/20261203000100_debate_membership.sql', import.meta.url);

test('Migration transaction enforces database privileges, visibility, replay and consent', async () => {
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth; create table auth.users(id uuid primary key);
    insert into auth.users values ('${a}'), ('${b}'), ('${moderator}');`);
  await db.exec(readFileSync(migration, 'utf8'));
  const rpc = async (op, actor = null, input = {}) => (
    await db.query('select public.debate_service($1, $2, $3::jsonb) as data', [op, actor, JSON.stringify(input)])
  ).rows[0].data;

  for (const role of ['anon','authenticated']) {
    await db.exec('set role ' + role);
    await assert.rejects(() => rpc('directory'), { code:'42501' });
    await assert.rejects(() => db.query('select * from debate_private.members'), { code:'42501' });
    await db.exec('reset role');
  }
  await db.exec(`insert into debate_private.moderators values ('${moderator}'); set role service_role;`);
  const directory = async () => (await rpc('directory')).profiles;
  const join = { adult:true, charter:true, hash, public:false };
  const verification = { subject:'example-subject', handle:'verified_host', name:'Beispiel' };
  const reason = { reason:'Nachweis und Einwilligung geprüft.' };
  const proof = { proof:'example-oauth-state-hash' };

  await assert.rejects(() => rpc('admin_list', a), { code:'42501' });
  assert.deepEqual(await directory(), []);
  await rpc('start_oauth', a, proof);
  assert.equal((await rpc('consume_oauth', b, proof)).consumed, false);
  assert.equal((await rpc('consume_oauth', a, proof)).consumed, true);
  assert.equal((await rpc('consume_oauth', a, proof)).consumed, false);
  await rpc('verify_oauth', a, verification);
  await assert.rejects(() => rpc('verify_oauth', b, verification), { code:'23505' });
  await assert.rejects(() => rpc('join', a, {...join, adult:false}), { code:'23514' });
  await assert.rejects(() => rpc('join', a, {...join, hash:'outdated'}), { code:'P0002' });
  await rpc('join', a, join);
  await assert.rejects(() => rpc('join', a, join), { code:'23505' });
  assert.deepEqual(await directory(), []);

  const { id } = (await rpc('admin_list', moderator)).members[0];
  await rpc('public', a, { public:true });
  assert.deepEqual(await directory(), []);
  await rpc('admin_approve', moderator, {id, ...reason});
  assert.deepEqual(await directory(), [{name:'Beispiel', handle:'verified_host'}]);
  await assert.rejects(() => rpc('private', b, {member_id:id}), {code:'P0002'});
  await rpc('private', a);
  assert.deepEqual(await directory(), []);
  await rpc('public', a, { public:true });
  await rpc('admin_approve', moderator, {id, ...reason});
  await rpc('verify_oauth', a, {...verification, handle:'renamed_host'});
  assert.deepEqual(await directory(), []);
  await rpc('public', a, { public:true });
  await rpc('admin_approve', moderator, {id, ...reason});
  await rpc('withdraw', a);
  assert.deepEqual(await directory(), []);
  assert.equal((await rpc('account', a)).status, 'withdrawn');

  const { reference } = await rpc('report', a, {category:'correction', details:'Eine konkrete Information soll korrigiert werden.'});
  await rpc('admin_report_review', moderator, {id:reference, ...reason});
  await rpc('admin_report_resolved', moderator, {id:reference, ...reason});
  assert.equal((await rpc('admin_list', moderator)).reports[0].status, 'resolved');

  await rpc('start_manual', b, {handle:'manual_host', proof:'manual-proof'});
  await rpc('request_manual', b);
  await assert.rejects(() => rpc('admin_verify', moderator, {id:b, proof:'wrong', ...reason}), {code:'P0002'});
  await rpc('admin_verify', moderator, {id:b, proof:'manual-proof', ...reason});
  assert.equal((await rpc('account', b)).verified, true);
  assert.deepEqual(await rpc('rate', null, {bucket:'test',limit:1,seconds:60}), {allowed:true});
  assert.deepEqual(await rpc('rate', null, {bucket:'test',limit:1,seconds:60}), {allowed:false});
  await rpc('delete', a);
  assert.equal((await rpc('account', a)).verified, false);
  await db.exec('reset role');
  assert.equal((await db.query('select count(*)::int as n from auth.users')).rows[0].n, 3);
  assert.equal((await db.query('select count(*)::int as n from debate_private.reports')).rows[0].n, 0);
  await db.close();
});
