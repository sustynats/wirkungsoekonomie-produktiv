const authorization = 'https://www.tiktok.com/v2/auth/authorize/';
const tikApi = 'https://open.tiktokapis.com';
const validHandle = /^[a-z0-9_][a-z0-9_.]{0,24}$/;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const manualProof = /^DEB-[0-9A-F]{20}$/;
const authenticator = /^[A-Za-z0-9_-]{43,128}$/;
const restart = new Set(['login','exchange','start_oauth','finish_oauth','start_manual','request_manual','join']);
const actions = new Set(['account','private','public','withdraw','delete','logout','report',...restart]);
const moderation = new Set(['admin_list','admin_verify','admin_reject_proof','admin_approve','admin_hide','admin_suspend','admin_restore','admin_report_review','admin_report_resolved']);
const handle = (input) => typeof input === 'string' && validHandle.test(input.toLowerCase()) && !input.endsWith('.') ? input.toLowerCase() : null;
const encoder = new TextEncoder();
const encode = (bytes) => Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');

class Failure extends Error {
  constructor(status, code) { super(code); this.status = status; }
}

const reject = (status, code) => { throw new Failure(status, code); };

function text(value, min, max) {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) reject(400, 'invalid');
  return value.trim();
}

function verifiedSessionId(token) {
  // Call only after Supabase has accepted the JWT via /auth/v1/user.
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/')));
    if (uuid.test(payload.session_id || '')) return payload.session_id;
  } catch {
    // TikTok OAuth requires a JWT carrying the stable session identifier.
  }
  reject(401, 'session');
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
  const {
    origin, supabase, publishable, serviceRole, secret,
    clientKey, clientSecret, captcha = '', captchaSecret = '', existingAuthCaptcha = false,
    memberService = false, registration = false, oauth = false, profileScope = false, manual = false,
    sandboxActor = '', sandboxEmail = '', sandboxClientKey = '', sandboxClientSecret = '',
  } = config;
  const captchaReady = captcha.startsWith('0x') && Boolean(captchaSecret || existingAuthCaptcha);
  const joinEnabled = memberService && registration && captchaReady && Boolean(manual || (oauth && clientKey && clientSecret));
  const oauthEnabled = joinEnabled && oauth && Boolean(clientKey && clientSecret);
  const sandbox = memberService && !registration && oauth && uuid.test(sandboxActor)
    && Boolean(sandboxEmail && sandboxClientKey && sandboxClientSecret);
  const needsCaptcha = !sandbox || existingAuthCaptcha;
  const providerKey = sandbox ? sandboxClientKey : clientKey;
  const providerSecret = sandbox ? sandboxClientSecret : clientSecret;
  const profileEnabled = !sandbox && profileScope;
  const redirect = origin + '/debattenraum/auth/tiktok/callback/';
  const join = origin + '/debattenraum/mitmachen/';
  let hmacKey;
  async function digest(label, value) {
    if (!secret || secret.length < 32) reject(503, 'unavailable');
    hmacKey ??= crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return encode(await crypto.subtle.sign('HMAC', await hmacKey, encoder.encode(label + ':' + value)));
  }

  async function remote(url, init) {
    return await fetcher(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(10_000) });
  }

  async function rpc(op, actor_id, input = {}) {
    const res = await remote(supabase + '/rest/v1/rpc/debate_service', {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: serviceRole, Authorization: 'Bearer ' + serviceRole },
      body: JSON.stringify({ op, actor_id, input }),
    });
    if (res.ok) return await res.json();
    const error = await res.json().catch(() => ({}));
    if (error.code === '42501') reject(403, 'forbidden');
    if (error.code === '23505') reject(409, 'duplicate');
    if (error.code === 'P0002') reject(409, 'expired');
    if (error.code === '23514') reject(400, 'invalid');
    reject(502, 'unavailable');
  }

  async function auth(path, body, bearer) {
    return await remote(supabase + '/auth/v1/' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { apikey: publishable, ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}), 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  async function rate(bucket, limit, seconds) {
    const check = await rpc('rate', null, { bucket, seconds, limit });
    if (!check.allowed) reject(429, 'rate');
  }

  async function saveSession(res) {
    if (!res.ok) reject(401, 'session');
    const data = await res.json();
    if (typeof data.access_token !== 'string' || typeof data.refresh_token !== 'string') reject(502, 'unavailable');
    return { access: data.access_token, refresh: data.refresh_token, expiry: data.expires_at || Math.floor(Date.now()/1000) + data.expires_in };
  }

  async function tiktokForm(path, params) {
    return await remote(tikApi + '/v2/oauth/' + path + '/', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_key: providerKey, client_secret: providerSecret, ...params }),
    });
  }

  async function readTikTokProfile(code) {
    const tokenRes = await tiktokForm('token', { code, grant_type: 'authorization_code', redirect_uri: redirect });
    if (!tokenRes.ok) reject(422, 'tiktok');
    const tokens = await tokenRes.json();
    if (typeof tokens.access_token !== 'string' || !tokens.access_token) reject(422, 'tiktok');
    try {
      const scopes = new Set(String(tokens.scope || '').split(',').map(x => x.trim()));
      if (!scopes.has('user.info.basic')) reject(422, 'tiktok');
      const fields = scopes.has('user.info.profile') && profileEnabled ? 'open_id,display_name,username' : 'open_id';
      const profileRes = await remote(tikApi + '/v2/user/info/?fields=' + fields, {
        headers: { Authorization: 'Bearer ' + tokens.access_token },
      });
      if (!profileRes.ok) reject(422, 'tiktok');
      const profile = await profileRes.json();
      const user = profile.data?.user;
      if (profile.error?.code !== 'ok' || typeof user?.open_id !== 'string' ||
          !user.open_id || user.open_id.length > 200 || user.open_id !== tokens.open_id) reject(422, 'tiktok');
      const verifiedHandle = fields.includes('username') ? handle(user.username) : null;
      const name = verifiedHandle && typeof user.display_name === 'string' ?
        user.display_name.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 80) || null : null;
      return { subject: await digest('open-id', user.open_id), handle: verifiedHandle, name };
    } finally {
      const revoked = await tiktokForm('revoke', { token: tokens.access_token }).catch(() => null);
      if (!revoked?.ok) reject(502, 'revoke');
    }
  }

  async function process(op, body, token) {
    if (op === 'status') return { available: joinEnabled, membership: memberService, oauth: oauthEnabled,
      manual: joinEnabled && manual, captcha: memberService && captchaReady && needsCaptcha ? captcha : null,
      ...(sandbox ? { sandbox: true } : {}) };
    if (!memberService || !supabase || !publishable || !serviceRole) reject(503, 'unavailable');
    if (op === 'directory') return await rpc('directory', null, { offset: pageOffset(body.offset) });
    if (!actions.has(op) && !moderation.has(op) && op !== 'refresh') reject(404, 'unknown');
    const oauthOperation = op === 'start_oauth' || op === 'finish_oauth';
    const canBegin = joinEnabled || op === 'login' || op === 'exchange' || (sandbox && oauthOperation);
    if (restart.has(op) && !canBegin) reject(503, 'closed');

    if (op === 'login') {
      // Maintenance remains possible for existing accounts after onboarding closes.
      if (!captchaReady && needsCaptcha) reject(503, 'unavailable');
      const email = text(body.email, 5, 254).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !authenticator.test(body.challenge || '')) reject(400, 'invalid');
      if (sandbox && email !== sandboxEmail) return {};
      const captchaToken = needsCaptcha ? text(body.captcha, 8, 2048) : null;
      await rate('otp:' + await digest('mail', email), 3, 1800);
      await rate('otp:shared', 120, 3600);
      if (needsCaptcha && !existingAuthCaptcha) {
        const validation = await remote('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ secret: captchaSecret, response: captchaToken }),
        });
        if (!validation.ok) reject(502, 'unavailable');
        const result = await validation.json();
        if (!result.success || result.hostname !== new URL(origin).hostname || result.action !== 'debate_login') reject(400, 'login');
      }
      const res = await auth('otp?redirect_to=' + encodeURIComponent(join), {
        email, create_user: joinEnabled, code_challenge: body.challenge, code_challenge_method: 's256', ...(existingAuthCaptcha ? { gotrue_meta_security: { captcha_token: captchaToken } } : {}),
      });
      if (res.ok) return {};
      if ((await res.json().catch(() => ({}))).error_code === 'signup_disabled') return {};
      if (res.status === 429) reject(429, 'rate');
      reject(400, 'login');
    }
    if (op === 'exchange') {
      await rate('auth:exchange', 300, 900);
      return await saveSession(await auth('token?grant_type=pkce', { auth_code: text(body.code, 10, 512), code_verifier: text(body.verifier, 43, 128) }));
    }
    if (op === 'refresh') {
      await rate('auth:refresh', 500, 900);
      return await saveSession(await auth('token?grant_type=refresh_token', { refresh_token: text(body.refresh, 8, 1024) }));
    }

    if (!token) reject(401, 'session');
    const who = await auth('user', undefined, token);
    if (!who.ok) reject(401, 'session');
    const actor = (await who.json()).id;
    if (!uuid.test(actor || '')) reject(401, 'session');
    const sandboxTester = sandbox && actor === sandboxActor;
    if (oauthOperation && !oauthEnabled && !sandboxTester) reject(503, 'closed');
    if (op === 'logout') {
      const result = await auth('logout?scope=local', {}, token);
      if (!result.ok && result.status !== 401) reject(502, 'unavailable');
      return {};
    }
    if (sandbox && !sandboxTester) reject(403, 'forbidden');
    if (sandbox && !oauthOperation && op !== 'account') reject(503, 'closed');
    if (op !== 'account' && !['private','withdraw','delete'].includes(op)) {
      const [limit, duration] = op === 'report' ? [4, 3600] : [op.startsWith('admin_') ? 120 : 18, 600];
      await rate('member:' + actor + ':' + op, limit, duration);
    }

    if (op === 'start_oauth') {
      const session = verifiedSessionId(token);
      const state = encode(crypto.getRandomValues(new Uint8Array(32)));
      await rpc('start_oauth', actor, { proof: await digest('state:' + session, state) });
      return { destination: authorization + '?' + new URLSearchParams({
        client_key: providerKey, response_type: 'code',
        scope: profileEnabled ? 'user.info.basic,user.info.profile' : 'user.info.basic',
        redirect_uri: redirect, state,
      }) };
    }
    if (op === 'finish_oauth') {
      if (typeof body.state !== 'string' || !/^[0-9a-f]{64}$/.test(body.state)) reject(400, 'oauth-state');
      const session = verifiedSessionId(token);
      const result = await rpc('consume_oauth', actor, { proof: await digest('state:' + session, body.state) });
      if (!result.consumed) reject(409, 'oauth-state');
      if (body.denied === true) reject(422, 'denied');
      const profile = await readTikTokProfile(text(body.code, 5, 1024));
      if (sandboxTester) return { sandboxVerified: true };
      return await rpc('verify_oauth', actor, profile);
    }
    if (op === 'account' && sandboxTester) return { ...await rpc(op, actor), sandboxOAuth: true };
    if (op === 'start_manual') {
      if (!manual) reject(503, 'closed');
      const profile = handle(body.handle);
      if (!profile) reject(400, 'handle');
      const code = 'DEB-' + encode(crypto.getRandomValues(new Uint8Array(10))).toUpperCase();
      await rpc('start_manual', actor, { handle: profile, proof: await digest('manual', actor + ':' + code) });
      return { code, handle: profile };
    }
    if (op === 'request_manual' && !manual) reject(503, 'closed');
    if (op === 'join') {
      if (!/^[0-9a-f]{64}$/.test(body.hash || '') || body.adult !== true || body.charter !== true || typeof body.public !== 'boolean') reject(400, 'invalid');
      return await rpc(op, actor, { adult: true, charter: true, hash: body.hash, public: body.public });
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
      return await rpc(op, actor, { category: body.category, details: text(body.details, 20, 1200), link });
    }
    if (op === 'admin_list') return await rpc(op, actor, { offset: pageOffset(body.offset) });
    if (moderation.has(op)) {
      if (!uuid.test(body.id || '')) reject(400, 'invalid');
      const input = { id: body.id, reason: text(body.reason, 10, 400) };
      if (op === 'admin_verify') {
        const code = text(body.proof, 24, 24);
        if (!manualProof.test(code)) reject(400, 'invalid');
        input.proof = await digest('manual', body.id + ':' + code);
      }
      return await rpc(op, actor, input);
    }
    return await rpc(op, actor, op === 'public' ? { public: body.public === true } : {});
  }

  return async (req) => {
    const headers = {
      'Cache-Control': 'no-store, max-age=0', 'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', Vary: 'Origin',
    };
    const requestOrigin = req.headers.get('Origin');
    if (requestOrigin === origin) headers['Access-Control-Allow-Origin'] = origin;
    const respond = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });
    if (requestOrigin && requestOrigin !== origin) return respond({ error: 'origin' }, 403);
    if (req.method === 'OPTIONS' && requestOrigin === origin) {
      return new Response(null, { status: 204, headers: {
        ...headers, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      } });
    }
    if (req.method !== 'POST' || requestOrigin !== origin) return respond({ error: 'request' }, 403);
    try {
      const body = await parseRequest(req);
      const bearer = req.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9._-]{8,3072})$/)?.[1];
      return respond(await process(body.op, body, bearer));
    } catch (error) {
      return error instanceof Failure ? respond({ error: error.message }, error.status) : respond({ error: 'unavailable' }, 502);
    }
  };
}
