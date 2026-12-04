import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDebateHandler } from '../../ops/debattenraum/supabase/functions/debattenraum/handler.mjs';
import { createTikTokProvider } from '../../ops/debattenraum/supabase/functions/debattenraum/tiktok-provider.mjs';

const origin = 'https://wirkungsoekonomie.de';
const db = 'https://db.example.invalid';
const callback = db + '/auth/v1/callback';
const actor = '00000000-0000-4000-8000-000000000001';
const otherActor = '00000000-0000-4000-8000-000000000002';
const id = 'a'.repeat(64);
const verifier = 'x'.repeat(64);
const challenge = 'X'.repeat(43);
const clientId = 'example-bridge';
const clientSecret = 'test-client-placeholder-'.repeat(2);
const secret = 'test-proof-placeholder-'.repeat(2);
const memberSettings = { origin, supabase:db, publishable:'test-public', serviceRole:'test-server',
  memberService:true, registration:true, provider:'custom:tiktok' };
const bridgeSettings = { supabase:db, serviceRole:'test-server', clientId, clientSecret, secret,
  tiktokKey:'fake-tiktok', tiktokSecret:'fixture-token-key', enabled:true };

const json = (body,status=200) => Response.json(body,{status});
const send = (handler, body, requestOrigin=origin, session='test-session') => handler(new Request(db + '/functions/v1/debattenraum', {
  method:'POST', headers:{Origin:requestOrigin,'Content-Type':'application/json',...(session ? {Authorization:'Bearer '+session} : {})},
  body:JSON.stringify(body),
}));

function memberFixture(overrides={}) {
  const changes = [];
  const settings = { ...memberSettings, ...overrides };
  let used = false;
  let provider = settings.provider;
  let preferredUsername = 'confirmed_account';
  const handler = createDebateHandler(settings, async (url, init) => {
    if (url.endsWith('/auth/v1/user')) return json({
      id:actor, user_metadata:{sub:'ignored',preferred_username:'untrusted'},
      identities:[{provider,identity_data:{sub:id,preferred_username:preferredUsername,name:'Beispiel'}}],
    });
    if (url.includes('/auth/v1/token?')) {
      changes.push(['exchange', JSON.parse(init.body)]);
      if (used && url.endsWith('=pkce')) return json({},400);
      used = true;
      return json({ access_token:'test-session', refresh_token:'test-refresh', expires_at:2147483647,
        provider_token:'already-consumed-receipt', provider_refresh_token:'unexpected' });
    }
    if (url.includes('/auth/v1/logout?')) {
      changes.push(['logout']);
      return json({});
    }
    assert.ok(url.endsWith('/rpc/debate_service'));
    const {op,actor_id,input} = JSON.parse(init.body);
    changes.push([op,actor_id,input]);
    if (op === 'rate') return json({allowed:true});
    if (op === 'admin_list') return json({code:'42501'},403);
    if (op === 'directory') return json({profiles:[]});
    return json({});
  });
  return {handler,changes,useProvider:next=>{provider=next;},useUsername:next=>{preferredUsername=next;}};
}

test('Registration and OAuth are closed by default, foreign origins and email login are rejected', async () => {
  const {handler} = memberFixture({memberService:false,registration:false});
  assert.deepEqual(await (await send(handler,{op:'status'},origin,null)).json(), {available:false,membership:false,oauth:false,sandbox:false});
  assert.equal((await send(handler,{op:'start_oauth',challenge},origin,null)).status,503);
  const configured = memberFixture().handler;
  assert.equal((await send(configured,{op:'start_oauth',challenge},'https://other.invalid',null)).status,403);
  assert.equal((await send(configured,{op:'join'},origin,null)).status,401);
  assert.equal((await send(configured,{op:'login',email:'unused@example.invalid'},origin,null)).status,404);
});

test('The direct login requests the exact TikTok provider and Supabase PKCE callback', async () => {
  const {handler} = memberFixture();
  assert.equal((await send(handler,{op:'start_oauth',challenge:'invalid'},origin,null)).status,400);
  const result = await (await send(handler,{op:'start_oauth',challenge},origin,null)).json();
  const url = new URL(result.destination);
  assert.equal(url.origin,db);
  assert.equal(url.pathname,'/auth/v1/authorize');
  assert.equal(url.searchParams.get('provider'),'custom:tiktok');
  assert.equal(url.searchParams.get('code_challenge'),challenge);
  assert.equal(url.searchParams.get('code_challenge_method'),'s256');
  assert.equal(url.searchParams.get('redirect_to'),origin+'/debattenraum/auth/tiktok/callback/');
});

test('The PKCE exchange uses only the verified identity and excludes provider tokens', async () => {
  const f = memberFixture();
  const req = {op:'exchange',verifier,code:'example-supabase-code',handle:'untrusted',member_id:otherActor};
  assert.equal((await send(f.handler,{...req,verifier:'short'},origin,null)).status,400);
  const response = await (await send(f.handler,req,origin,null)).json();
  assert.deepEqual(response,{access:'test-session',refresh:'test-refresh',expiry:2147483647});
  assert.deepEqual(f.changes.find(([op])=>op==='verify_oauth'),['verify_oauth',actor,{subject:id,handle:'confirmed_account',name:'Beispiel'}]);
  assert.equal((await send(f.handler,req,origin,null)).status,401);
  const another = memberFixture();
  another.useProvider('email');
  assert.equal((await send(another.handler,req,origin,null)).status,403);
  assert.ok(!another.changes.some(([op])=>op==='verify_oauth'));
  const noHandle = memberFixture();
  noHandle.useUsername('');
  assert.equal((await send(noHandle.handler,req,origin,null)).status,200);
  assert.deepEqual(noHandle.changes.find(([op])=>op==='verify_oauth')[2],{subject:id,handle:null,name:null});
});

test('The registered sandbox identity can authenticate without storing a membership or opening signup', async () => {
  const {handler,changes,useProvider} = memberFixture({registration:false,provider:'custom:tiktok-sandbox'});
  assert.deepEqual(await (await send(handler,{op:'status'},origin,null)).json(),{available:false,membership:true,oauth:true,sandbox:true});
  assert.equal((await send(handler,{op:'exchange',verifier,code:'example-sandbox-code'},origin,null)).status,200);
  assert.ok(!changes.some(([op])=>op==='verify_oauth'));
  assert.deepEqual(await (await send(handler,{op:'account'})).json(),{status:'pending',verified:true,sandboxOAuth:true});
  assert.equal((await send(handler,{op:'join'})).status,503);
  assert.equal((await send(handler,{op:'report'})).status,503);
  useProvider('custom:tiktok');
  assert.equal((await send(handler,{op:'account'})).status,403);
});

test('Membership writes trust Auth ownership and retain the moderation privilege gate', async () => {
  const {handler,changes} = memberFixture();
  assert.equal((await send(handler,{op:'public',member_id:otherActor,public:true})).status,200);
  assert.deepEqual(changes.find(([op])=>op==='public'),['public',actor,{public:true}]);
  assert.equal((await send(handler,{op:'admin_list'})).status,403);
  assert.equal((await send(handler,{op:'report',category:'conduct',details:'Ein konkreter Vorfall im Live.',website:'bot.example.invalid'})).status,400);
  assert.equal((await send(handler,{op:'logout'})).status,200);
  assert.ok(changes.some(([op])=>op==='logout'));
});

function bridgeFixture(overrides={}) {
  const events = [];
  const used = new Set();
  let time = 1700000000000;
  let revoked = true;
  let tokenSubject = 'fixture-open-id';
  let scope = 'user.info.basic';
  const handler = createTikTokProvider({ ...bridgeSettings, ...overrides }, async (url,init) => {
    if (url.endsWith('/token/')) {
      events.push(['token',Object.fromEntries(init.body)]);
      return json({access_token:'provider-only-access',refresh_token:'provider-only-refresh',open_id:tokenSubject,scope});
    }
    if (url.includes('/user/info/?fields=')) {
      events.push(['fields',new URL(url).searchParams.get('fields')]);
      return json({error:{code:'ok'},data:{user:{open_id:'fixture-open-id',username:'confirmed_user',display_name:'Creator'}}});
    }
    if (url.endsWith('/revoke/')) {
      events.push(['revoke',init.body.get('token')]);
      return json({},revoked ? 200 : 503);
    }
    assert.ok(url.endsWith('/rpc/debate_service'));
    const {op,input} = JSON.parse(init.body);
    assert.equal(op,'rate');
    const allowed = !used.has(input.bucket);
    used.add(input.bucket);
    return json({allowed});
  },()=>time);
  const exchange = (overrides={}, basic=true) => {
    const payload = {grant_type:'authorization_code',code:'fixture-provider-code',redirect_uri:callback,...overrides};
    if (!basic) Object.assign(payload,{client_id:clientId,client_secret:clientSecret});
    return handler(new Request(db+'/functions/v1/debattenraum/oauth/token',{
      method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',...(basic ? {Authorization:'Basic '+btoa(clientId+':'+clientSecret)} : {})},
      body:new URLSearchParams(payload),
    }));
  };
  const userinfo = receipt => handler(new Request(db+'/functions/v1/debattenraum/oauth/userinfo',{headers:{Authorization:'Bearer '+receipt}}));
  return {handler,exchange,userinfo,events,advance:ms=>{time+=ms;},failRevoke:()=>{revoked=false;},useSubject:next=>{tokenSubject=next;},useScope:next=>{scope=next;}};
}

test('The bridge translates the authorize request without changing Supabase state or the callback', async () => {
  const {handler} = bridgeFixture();
  const state='supabase.test-state.123456';
  const url = new URL(db+'/functions/v1/debattenraum/oauth/authorize');
  url.search = new URLSearchParams({response_type:'code',client_id:clientId,redirect_uri:callback,state});
  const result = await handler(new Request(url));
  assert.equal(result.status,302);
  const redirect = new URL(result.headers.get('Location'));
  assert.equal(redirect.origin,'https://www.tiktok.com');
  assert.equal(redirect.searchParams.get('client_key'),'fake-tiktok');
  assert.equal(redirect.searchParams.get('scope'),'user.info.basic');
  assert.equal(redirect.searchParams.get('redirect_uri'),callback);
  assert.equal(redirect.searchParams.get('state'),state);
  url.searchParams.set('redirect_uri','https://foreign.invalid/callback');
  assert.equal((await handler(new Request(url))).status,400);
});

test('The bridge exchanges credentials server-side, revokes the TikTok token and emits single-use userinfo without email', async () => {
  const f = bridgeFixture();
  const result = await (await f.exchange()).json();
  assert.ok(result.access_token);
  assert.ok(!JSON.stringify(result).includes('provider-only-'));
  assert.deepEqual(f.events.find(([op])=>op==='revoke'),['revoke','provider-only-access']);
  const request = f.events.find(([op])=>op==='token')[1];
  assert.equal(request.client_key,'fake-tiktok');
  assert.ok(!('client_id' in request));
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const finalCharacter = alphabet.indexOf(result.access_token.at(-1));
  assert.equal(finalCharacter % 4, 0);
  const alternative = result.access_token.slice(0, -1) + alphabet[finalCharacter + 1];
  assert.deepEqual(Buffer.from(alternative.split('.')[1], 'base64url'), Buffer.from(result.access_token.split('.')[1], 'base64url'));
  assert.equal((await f.userinfo(alternative)).status,401);
  const user = await (await f.userinfo(result.access_token)).json();
  assert.deepEqual(Object.keys(user),['sub']);
  assert.match(user.sub,/^[a-f0-9]{64}$/);
  assert.equal((await f.userinfo(result.access_token)).status,401);
  const next = await (await f.exchange({},false)).json();
  f.advance(46_000);
  assert.equal((await f.userinfo(next.access_token)).status,401);
});

test('Profile access is scope-bound and the bridge rejects subject, callback and revocation failures', async () => {
  const f = bridgeFixture({profileScope:true});
  let result = await (await f.exchange()).json();
  assert.deepEqual(Object.keys(await (await f.userinfo(result.access_token)).json()),['sub']);
  f.useScope('user.info.basic,user.info.profile');
  result = await (await f.exchange()).json();
  const user = await (await f.userinfo(result.access_token)).json();
  assert.equal(user.preferred_username,'confirmed_user');
  assert.equal(user.name,'Creator');
  assert.ok(!('email' in user));
  assert.equal((await f.exchange({redirect_uri:'https://foreign.invalid/callback'})).status,400);
  f.useSubject('unexpected');
  assert.equal((await f.exchange()).status,400);
  f.useSubject('fixture-open-id');
  f.failRevoke();
  assert.equal((await f.exchange()).status,502);
  const failed = bridgeFixture({enabled:false});
  assert.equal((await failed.exchange()).status,503);
});
