import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDebateHandler } from '../../ops/debattenraum/supabase/functions/debattenraum/handler.mjs';

const origin = 'https://wirkungsoekonomie.de';
const actor = '00000000-0000-4000-8000-000000000001';
const otherActor = '00000000-0000-4000-8000-000000000002';
const settings = { origin, supabase: 'https://db.example.invalid', publishable: 'test-public', serviceRole: 'test-server', secret: 'test-placeholder-no-real-deployment-credentials', clientKey: 'example-app', clientSecret: 'example-secret', memberService: true, registration: true, oauth: true, manual: true, profileScope: true, captcha: '0x-test', captchaSecret: 'test-captcha' };
const response = (body, status = 200) => Response.json(body, { status });
const sessionBearer = (session_id) => 'Bearer test.' + Buffer.from(JSON.stringify({ session_id })).toString('base64url') + '.token';
const bearer = sessionBearer('00000000-0000-4000-8000-000000000003');
const otherSession = sessionBearer('00000000-0000-4000-8000-000000000004');
const send = (handler, body, requestOrigin = origin, auth = bearer) => handler(new Request('https://db.example.invalid/functions/v1/debattenraum', {
  method: 'POST', headers: { Origin: requestOrigin, 'Content-Type': 'application/json', ...(auth ? { Authorization: auth } : {}) },
  body: JSON.stringify(body),
}));

function fixture(overrides = {}) {
  const changes = [];
  let state;
  let rate = true;
  let tokenError = false;
  let actorId = actor;
  let scope = 'user.info.basic';
  let expired = false;
  const handler = createDebateHandler({ ...settings, ...overrides }, async (url, init) => {
    if (url.endsWith('/auth/v1/user')) return response({ id: actorId });
    if (url.includes('/auth/v1/otp?')) { changes.push(['otp', JSON.parse(init.body)]); return response({}); }
    if (url.includes('/auth/v1/token?')) return response({ access_token: 'test-access', refresh_token: 'test-refresh', expires_at: 1700000000 });
    if (url.includes('/auth/v1/logout?')) { changes.push(['logout']); return response({}); }
    if (url.includes('siteverify')) return response({ success: true, hostname: 'wirkungsoekonomie.de', action: 'debate_login' });
    if (url.endsWith('/token/')) return tokenError ? response({}, 400) : response({ access_token: 'test-not-persisted', open_id: 'known-subject', scope });
    if (url.includes('/user/info/?fields=')) return response({ data: { user: { open_id: 'known-subject', display_name: 'Beispiel', username: 'approved_account' } }, error: { code: 'ok' } });
    if (url.endsWith('/revoke/')) { changes.push(['revoked']); return response({}); }
    if (!url.endsWith('/rpc/debate_service')) throw new Error('Unexpected request');
    const { op, actor_id, input } = JSON.parse(init.body);
    changes.push([op, actor_id, input]);
    switch (op) {
      case 'start_oauth': state = input.proof; return response({});
      case 'consume_oauth': {
        const consumed = Boolean(!expired && actor_id === actor && state && state === input.proof);
        if (consumed) state = null;
        return response({ consumed });
      }
      case 'rate': return response({ allowed: rate });
      case 'admin_list': return response({ code: '42501' }, 403);
      case 'directory': return response({ profiles: [] });
      default: return response({});
    }
  });
  const start = async () => {
    const result = await (await send(handler, { op: 'start_oauth' })).json();
    return new URL(result.destination).searchParams.get('state');
  };
  return { handler, changes, start, setRate: (arg) => rate = arg, failToken: () => tokenError = true, expire: () => expired = true, useActor: (id) => actorId = id, useScopes: (scopes) => scope = scopes };
}

test('Registration is closed by default, foreign origins and unauthenticated writes fail', async () => {
  const { handler } = fixture({ registration: false, memberService: false });
  const status = await send(handler, { op: 'status' }, origin, null);
  assert.deepEqual(await status.json(), { available: false, membership: false, oauth: false, manual: false, captcha: null });
  assert.match(status.headers.get('Cache-Control'), /no-store/);
  assert.equal((await send(handler, { op: 'join' })).status, 503);
  assert.equal((await send(fixture().handler, { op: 'join' }, 'https://other.example.invalid')).status, 403);
  assert.equal((await send(fixture().handler, { op: 'join' }, origin, null)).status, 401);
});

test('Magic-link login binds PKCE to the exact callback, supports exchange and local logout', async () => {
  const { handler, changes } = fixture();
  const login = await send(handler, { op:'login', email:'member@example.invalid', challenge:'L'.repeat(43), captcha:'test-captcha-response' }, origin, null);
  assert.equal(login.status, 200);
  assert.equal(changes.find(([op]) => op === 'otp')[1].code_challenge_method, 's256');
  const session = await send(handler, { op: 'exchange', code: 'test-authorization-code', verifier: 'V'.repeat(50) }, origin, null);
  assert.deepEqual(await session.json(), { access:'test-access', refresh:'test-refresh', expiry:1700000000 });
  assert.equal((await send(handler, { op: 'logout' })).status, 200);
  assert.ok(changes.some(([op]) => op === 'logout'));
});

test('TikTok state is unpredictable, account and session-bound, short-lived and single use', async () => {
  const f = fixture();
  const state = await f.start();
  assert.match(state, /^[0-9a-f]{64}$/);
  assert.equal((await send(f.handler, { op: 'finish_oauth', code: 'code-from-provider' })).status, 400);
  assert.equal((await send(f.handler, { op: 'finish_oauth', state, code: 'code-from-provider' }, origin, otherSession)).status, 409);
  f.useActor(otherActor);
  assert.equal((await send(f.handler, { op: 'finish_oauth', state, code: 'code-from-provider' })).status, 409);
  f.useActor(actor);
  assert.equal((await send(f.handler, { op: 'finish_oauth', state, denied: true })).status, 422);
  assert.equal((await send(f.handler, { op: 'finish_oauth', state, code: 'code-from-provider' })).status, 409);
  const next = await f.start();
  assert.notEqual(state, next);
  f.expire();
  assert.equal((await send(f.handler, { op: 'finish_oauth', state: next, code: 'code-from-provider' })).status, 409);
});

test('OAuth trusts approved API fields only and revokes temporary tokens', async () => {
  const f = fixture();
  let state = await f.start();
  const sendCode = () => send(f.handler, { op: 'finish_oauth', state, code: 'code-from-provider', handle: 'unverified-input' });
  assert.equal((await sendCode()).status, 200);
  const record = f.changes.find(([op]) => op === 'verify_oauth');
  assert.equal(record[2].handle, null);
  assert.equal(record[2].name, null);
  assert.notEqual(record[2].subject, 'known-subject');
  f.useScopes('user.info.basic,user.info.profile');
  state = await f.start();
  assert.equal((await sendCode()).status, 200);
  assert.equal(f.changes.filter(([op]) => op === 'verify_oauth').at(-1)[2].handle, 'approved_account');
  assert.equal(f.changes.filter(([op]) => op === 'revoked').length, 2);
  f.failToken();
  state = await f.start();
  assert.equal((await sendCode()).status, 422);
  assert.equal(f.changes.filter(([op]) => op === 'verify_oauth').length, 2);
  assert.equal((await sendCode()).status, 409);
});

test('Sandbox OAuth lets only the designated account test while public signup stays closed', async () => {
  const f = fixture({ registration: false, captcha: '', captchaSecret: '', sandboxActor: actor, sandboxEmail: 'tester@example.invalid',
    sandboxClientKey: 'sandbox-app', sandboxClientSecret: 'sandbox-secret' });
  const status = await send(f.handler, { op: 'status' }, origin, null);
  assert.deepEqual(await status.json(), { available: false, membership: true, oauth: false, manual: false, captcha: null, sandbox: true });
  const login = { op: 'login', email: 'other@example.invalid', challenge: 'L'.repeat(43) };
  assert.equal((await send(f.handler, login, origin, null)).status, 200);
  assert.ok(!f.changes.some(([op]) => op === 'otp'));
  await send(f.handler, { ...login, email: 'tester@example.invalid' }, origin, null);
  assert.equal(f.changes.find(([op]) => op === 'otp')[1].create_user, false);
  assert.equal((await send(f.handler, { op: 'join' })).status, 503);
  assert.equal((await send(f.handler, { op: 'start_oauth' }, origin, null)).status, 401);
  f.useActor(otherActor);
  assert.equal((await send(f.handler, { op: 'start_oauth' })).status, 503);
  assert.equal((await send(f.handler, { op: 'account' })).status, 403);
  f.useActor(actor);
  assert.equal((await (await send(f.handler, { op: 'account' })).json()).sandboxOAuth, true);
  const start = await (await send(f.handler, { op: 'start_oauth' })).json();
  const query = new URL(start.destination).searchParams;
  assert.equal(query.get('client_key'), 'sandbox-app');
  assert.equal(query.get('scope'), 'user.info.basic');
  const finish = { op: 'finish_oauth', state: query.get('state'), code: 'code-from-provider' };
  assert.deepEqual(await (await send(f.handler, finish)).json(), { sandboxVerified: true });
  assert.ok(!f.changes.some(([op]) => op === 'verify_oauth'));
  assert.ok(f.changes.some(([op]) => op === 'revoked'));
  assert.equal((await send(f.handler, finish)).status, 409);
  const publicConfig = fixture({ captcha: '', captchaSecret: '' });
  assert.equal((await send(publicConfig.handler, login, origin, null)).status, 503);
});

test('Ownership comes from Auth, admin permission and rate decisions are enforced', async () => {
  const { handler, changes, setRate } = fixture();
  assert.equal((await send(handler, { op: 'public', member_id: otherActor, public: true })).status, 200);
  assert.deepEqual(changes.find(([op]) => op === 'public'), ['public', actor, { public: true }]);
  assert.equal((await send(handler, { op: 'admin_list' })).status, 403);
  assert.equal((await send(handler, { op: 'report', category: 'conduct', details: 'Ein konkreter Vorfall im Live.', website: 'bot.example.invalid' })).status, 400);
  setRate(false);
  assert.equal((await send(handler, { op: 'join' })).status, 429);
});

test('The manual route accepts the same proof at creation and moderator approval', async () => {
  const { handler, changes } = fixture();
  assert.equal((await send(handler, { op:'start_manual', handle:'https://example.invalid' })).status, 400);
  const res = await send(handler, { op:'start_manual', handle:'Example.Host' });
  const body = await res.json();
  assert.match(body.code, /^DEB-[0-9A-F]{20}$/);
  assert.equal(body.handle, 'example.host');
  const record = changes.find(([op]) => op === 'start_manual');
  assert.notEqual(record[2].proof, body.code);
  assert.equal(record[2].handle, body.handle);
  const approval = await send(handler, { op:'admin_verify', id:actor, reason:'Profilcode im öffentlichen Profil gesehen.', proof:body.code });
  assert.equal(approval.status, 200);
  assert.equal(changes.find(([op]) => op === 'admin_verify')[2].proof, record[2].proof);

});
