const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const subjectPattern = /^[a-f0-9]{64}$/;
const handlePattern = /^[a-z0-9_][a-z0-9_.]{0,24}$/;
const pkce = /^[A-Za-z0-9._~-]{43,128}$/;
const actions = new Set(['account','private','public','withdraw','delete','logout','report','join']);
const moderation = new Set(['admin_list','admin_approve','admin_hide','admin_suspend','admin_restore','admin_report_review','admin_report_resolved']);

class Failure extends Error {
  constructor(status, code) { super(code); this.status = status; }
}

const reject = (status, code) => { throw new Failure(status, code); };

function text(value, min, max) {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) reject(400, 'invalid');
  return value.trim();
}

function pageOffset(value) {
  if (!Number.isSafeInteger(value ?? 0) || value < 0 || value > 120000) reject(400, 'invalid');
  return value ?? 0;
}

async function parseRequest(req) {
  if (!req.headers.get('content-type')?.toLowerCase().startsWith('application/json')) reject(415, 'invalid');
  const stream = req.body?.getReader();
  if (!stream) reject(400, 'invalid');
  const decoder = new TextDecoder();
  let payload = '';
  let size = 0;
  while (true) {
    const { value, done } = await stream.read();
    if (done) break;
    size += value.byteLength;
    if (size > 4096) { await stream.cancel(); reject(413, 'invalid'); }
    payload += decoder.decode(value, { stream: true });
  }
  payload += decoder.decode();
  let body;
  try { body = JSON.parse(payload); } catch { reject(400, 'invalid'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) reject(400, 'invalid');
  return body;
}

export function createDebateHandler(config, fetcher = fetch) {
  const { origin, supabase, publishable, serviceRole, memberService = false, registration = false, provider = '' } = config;
  const sandbox = memberService && !registration && provider === 'custom:tiktok-sandbox';
  const available = memberService && registration && provider === 'custom:tiktok';
  const oauth = available || sandbox;
  const redirect = origin + '/debattenraum/auth/tiktok/callback/';

  function remote(url, init) {
    return fetcher(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(10_000) });
  }

  async function rpc(op, actor_id, input = {}) {
    const res = await remote(supabase + '/rest/v1/rpc/debate_service', {
      method:'POST', headers:{ 'Content-Type':'application/json', apikey:serviceRole, Authorization:'Bearer ' + serviceRole },
      body:JSON.stringify({ op, actor_id, input }),
    });
    if (res.ok) return await res.json();
    const error = await res.json().catch(() => ({}));
    if (error.code === '42501') reject(403, 'forbidden');
    if (error.code === '23505') reject(409, 'duplicate');
    if (error.code === 'P0002') reject(409, 'expired');
    if (error.code === '23514') reject(400, 'invalid');
    reject(502, 'unavailable');
  }

  function auth(path, body, bearer) {
    return remote(supabase + '/auth/v1/' + path, {
      method:body === undefined ? 'GET' : 'POST',
      headers:{ apikey:publishable, ...(bearer ? { Authorization:'Bearer ' + bearer } : {}), 'Content-Type':'application/json' },
      body:body === undefined ? undefined : JSON.stringify(body),
    });
  }

  async function rate(bucket, limit, seconds) {
    const check = await rpc('rate', null, { bucket, seconds, limit });
    if (!check.allowed) reject(429, 'rate');
  }

  async function authUser(token) {
    if (!token) reject(401, 'session');
    const who = await auth('user', undefined, token);
    if (!who.ok) reject(401, 'session');
    const user = await who.json();
    if (!uuid.test(user.id || '')) reject(401, 'session');
    return user;
  }

  function tikTokProfile(user) {
    const claims = Array.isArray(user.identities) && user.identities
      .find(identity => identity.provider === provider && subjectPattern.test(identity.identity_data?.sub || ''))?.identity_data;
    if (!claims) reject(403, 'forbidden');
    const handle = claims.preferred_username;
    if (typeof handle !== 'string' || !handlePattern.test(handle) || handle.endsWith('.')) {
      return { subject:claims.sub, handle:null, name:null };
    }
    const name = typeof claims.name === 'string' ? claims.name
      .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 80) || null : null;
    return { subject:claims.sub, handle, name };
  }

  async function saveSession(res, verify) {
    if (!res.ok) reject(401, 'session');
    const data = await res.json();
    if (typeof data.access_token !== 'string' || typeof data.refresh_token !== 'string') reject(502, 'unavailable');
    const user = await authUser(data.access_token);
    const profile = tikTokProfile(user);
    if (verify && available) await rpc('verify_oauth', user.id, profile);
    return { access:data.access_token, refresh:data.refresh_token, expiry:data.expires_at || Math.floor(Date.now()/1000) + data.expires_in };
  }

  async function process(op, body, token) {
    if (op === 'status') return { available, membership:memberService, oauth, sandbox };
    if (!memberService || !supabase || !publishable || !serviceRole) reject(503, 'unavailable');
    if (op === 'directory') return await rpc('directory', null, { offset:pageOffset(body.offset) });
    if (op === 'start_oauth') {
      if (!oauth) reject(503, 'closed');
      if (!/^[A-Za-z0-9_-]{43}$/.test(body.challenge || '')) reject(400, 'invalid');
      await rate('auth:authorize', 240, 900);
      const query = new URLSearchParams({ provider, redirect_to:redirect, code_challenge:body.challenge, code_challenge_method:'s256' });
      return { destination:supabase + '/auth/v1/authorize?' + query };
    }
    if (op === 'exchange') {
      if (!oauth) reject(503, 'closed');
      if (!pkce.test(body.verifier || '')) reject(400, 'invalid');
      await rate('auth:exchange', 300, 900);
      return await saveSession(await auth('token?grant_type=pkce', { auth_code:text(body.code, 10, 512), code_verifier:body.verifier }), true);
    }
    if (op === 'refresh') {
      await rate('auth:refresh', 500, 900);
      return await saveSession(await auth('token?grant_type=refresh_token', { refresh_token:text(body.refresh, 8, 1024) }), false);
    }
    if (!actions.has(op) && !moderation.has(op)) reject(404, 'unknown');
    const user = await authUser(token);
    const actor = user.id;
    if (op === 'logout') {
      const result = await auth('logout?scope=local', {}, token);
      if (!result.ok && result.status !== 401) reject(502, 'unavailable');
      return {};
    }
    if (sandbox) {
      tikTokProfile(user);
      if (op === 'account') return { status:'pending', verified:true, sandboxOAuth:true };
      reject(503, 'closed');
    }
    if (!moderation.has(op)) tikTokProfile(user);
    if (op === 'join' && !available) reject(503, 'closed');
    if (op !== 'account' && !['private','withdraw','delete'].includes(op)) {
      const [limit, duration] = op === 'report' ? [4, 3600] : [moderation.has(op) ? 120 : 18, 600];
      await rate('member:' + actor + ':' + op, limit, duration);
    }

    if (op === 'join') {
      if (!subjectPattern.test(body.hash || '') || body.adult !== true || body.charter !== true || typeof body.public !== 'boolean') reject(400, 'invalid');
      return await rpc(op, actor, { adult:true, charter:true, hash:body.hash, public:body.public });
    }
    if (op === 'report') {
      if (!['correction','conduct','privacy'].includes(body.category) || body.website) reject(400, 'invalid');
      let link = null;
      if (body.link) {
        try {
          const url = new URL(text(body.link, 8, 400));
          if (url.protocol !== 'https:' || url.username || url.password) reject(400, 'invalid');
          link = url.href;
        } catch { reject(400, 'invalid'); }
      }
      return await rpc(op, actor, { category:body.category, details:text(body.details,20,1200), link });
    }
    if (op === 'admin_list') return await rpc(op, actor, { offset:pageOffset(body.offset) });
    if (moderation.has(op)) {
      if (!uuid.test(body.id || '')) reject(400, 'invalid');
      return await rpc(op, actor, { id:body.id, reason:text(body.reason,10,400) });
    }
    return await rpc(op, actor, op === 'public' ? { public:body.public === true } : {});
  }

  return async (req) => {
    const headers = {
      'Cache-Control':'no-store, max-age=0', 'Content-Type':'application/json; charset=utf-8',
      'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer', Vary:'Origin',
    };
    const requestOrigin = req.headers.get('Origin');
    if (requestOrigin === origin) headers['Access-Control-Allow-Origin'] = origin;
    const respond = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });
    if (requestOrigin && requestOrigin !== origin) return respond({ error:'origin' }, 403);
    if (req.method === 'OPTIONS' && requestOrigin === origin) {
      return new Response(null, { status:204, headers:{
        ...headers, 'Access-Control-Allow-Methods':'POST, OPTIONS', 'Access-Control-Allow-Headers':'Content-Type, Authorization',
      } });
    }
    if (req.method !== 'POST' || requestOrigin !== origin) return respond({ error:'request' }, 403);
    try {
      const body = await parseRequest(req);
      const bearer = req.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9._-]{8,3072})$/)?.[1];
      return respond(await process(body.op, body, bearer));
    } catch (error) {
      return error instanceof Failure ? respond({ error:error.message }, error.status) : respond({ error:'unavailable' }, 502);
    }
  };
}
