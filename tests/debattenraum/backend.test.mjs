import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDebateHandler } from '../../ops/debattenraum/supabase/functions/debattenraum/handler.mjs';
import { createTikTokProvider } from '../../ops/debattenraum/supabase/functions/debattenraum/tiktok-provider.mjs';

const origin = 'https://wirkungsoekonomie.de';
const db = 'https://db.example.invalid';
const callback = db + '/auth/v1/callback';
const bridge = db + '/functions/v1/debattenraum/oauth/';
const websiteCallback = origin + '/debattenraum/auth/tiktok/callback/';
const tiktokCallback = 'https://apphost.wirkungsoekonomie.de/debattenraum/auth/tiktok/';
const providerState = '00000000-0000-4000-8000-000000000075';
const loginUrl = 'https://www.tiktok.com/v2/auth/authorize/';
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
const bridgeSettings = { origin, supabase:db, provider:'custom:tiktok', serviceRole:'test-server', clientId, clientSecret, secret,
  tiktokKey:'fake-tiktok', tiktokSecret:'fixture-token-key', enabled:true };

const json = (body,status=200) => Response.json(body,{status});
const send = (handler, body, requestOrigin=origin, session='test-session') => handler(new Request(db + '/functions/v1/debattenraum', {
  method:'POST', headers:{Origin:requestOrigin,'Content-Type':'application/json',...(session ? {Authorization:'Bearer '+session} : {})},
  body:JSON.stringify(body),
}));

function memberFixture(overrides={}) {
  const changes = [];
  const settings = { ...memberSettings, startTikTok: async (value) => {
    changes.push(['oauth_start',value]);
    return loginUrl;
  }, ...overrides };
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
    if (op === 'directory') return json({profiles:[{handle:'confirmed_account'}]});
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
  const {handler,changes} = memberFixture();
  assert.equal((await send(handler,{op:'start_oauth',challenge:'invalid'},origin,null)).status,400);
  const result = await (await send(handler,{op:'start_oauth',challenge},origin,null)).json();
  assert.equal(result.destination,loginUrl);
  assert.deepEqual(changes.find(([op])=>op==='oauth_start'),['oauth_start',challenge]);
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
  assert.equal((await send(handler,{op:'join',member_id:otherActor,adult:true,charter:true,hash:id,public:true})).status,200);
  assert.deepEqual(changes.find(([op])=>op==='join'),['join',actor,{adult:true,charter:true,hash:id,public:false}]);
  assert.deepEqual(await (await send(handler,{op:'directory'},origin,null)).json(),{profiles:[]});
  assert.equal((await send(handler,{op:'public',public:true})).status,404);
  assert.equal((await send(handler,{op:'admin_approve',id:otherActor,reason:'Test der Privatsphäre'})).status,404);
  assert.ok(!changes.some(([op])=>['directory','public','admin_approve'].includes(op)));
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
  let authorizeTarget = bridge + 'authorize?' + new URLSearchParams({
    response_type:'code', client_id:clientId, redirect_uri:callback, state:providerState,
  });
  let returnTarget = websiteCallback + '?code=fixture-supabase-code';
  const { start, handle:handler } = createTikTokProvider({ ...bridgeSettings, ...overrides }, async (url,init) => {
    const target = new URL(url);
    if (target.origin === db && target.pathname === '/auth/v1/authorize') {
      events.push(['authorize',Object.fromEntries(target.searchParams)]);
      assert.equal(init.redirect,'manual');
      return Response.redirect(authorizeTarget);
    }
    if (target.origin === db && target.pathname === '/auth/v1/callback') {
      events.push(['callback',Object.fromEntries(target.searchParams)]);
      assert.equal(init.redirect,'manual');
      return Response.redirect(returnTarget);
    }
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
  const finish = params => handler(new Request(bridge+'callback?'+new URLSearchParams(params)));
  return {handler,start,finish,exchange,userinfo,events,advance:ms=>{time+=ms;},failRevoke:()=>{revoked=false;},
    useSubject:next=>{tokenSubject=next;},useScope:next=>{scope=next;},
    useAuthorizeTarget:next=>{authorizeTarget=next;},useReturnTarget:next=>{returnTarget=next;}};

}

test('Only an Auth state for this TikTok login is signed and the return stays bound to the Debattenraum', async () => {
  const f = bridgeFixture();
  const destination = new URL(await f.start(challenge));
  assert.equal(destination.origin + destination.pathname,loginUrl);
  assert.equal(destination.searchParams.get('client_key'),'fake-tiktok');
  assert.equal(destination.searchParams.get('scope'),'user.info.basic');
  assert.equal(destination.searchParams.get('redirect_uri'),tiktokCallback);
  assert.deepEqual(f.events[0],['authorize',{provider:'custom:tiktok',redirect_to:websiteCallback,
    code_challenge:challenge,code_challenge_method:'s256'}]);
  const state = destination.searchParams.get('state');
  assert.equal(state.split('.')[0],providerState);
  const user = await f.finish({state,code:'fixture-tiktok-code',redirect_to:'https://foreign.invalid/'});
  assert.equal(user.status,303);
  assert.equal(user.headers.get('Location'),websiteCallback+'?code=fixture-supabase-code');
  assert.deepEqual(f.events[1],['callback',{state:providerState,code:'fixture-tiktok-code'}]);

  const invalid = await f.finish({state:providerState,code:'fixture-tiktok-code'});
  assert.equal(invalid.headers.get('Location'),websiteCallback+'?error=expired');
  const rawAuthorize = await f.handler(new Request(bridge+'authorize?state='+providerState));
  assert.equal(rawAuthorize.headers.get('Location'),websiteCallback+'?error=expired');
  const tampered = state.replace(providerState,actor);
  assert.equal((await f.finish({state:tampered,code:'fixture-tiktok-code'})).headers.get('Location'),websiteCallback+'?error=expired');
  assert.equal(f.events.length,2);

  f.useAuthorizeTarget('https://foreign.invalid/authorize?state='+providerState);
  assert.equal(await f.start(challenge),null);
});

test('The callback contains expired state, refusal and an unexpected destination inside the Debattenraum', async () => {
  const f = bridgeFixture();
  const state = new URL(await f.start(challenge)).searchParams.get('state');
  const code = 'fixture-tiktok-code';
  assert.equal((await f.finish({state,error:'access_denied'})).headers.get('Location'),websiteCallback+'?error=denied');
  assert.equal(f.events.length,1);
  f.useReturnTarget('https://akademie.wirkungsoekonomie.de/#error=invalid_request&error_code=bad_oauth_state');
  const expired = await f.finish({state,code});
  assert.equal(expired.headers.get('Location'),websiteCallback+'?error=expired');
  f.useReturnTarget('https://akademie.wirkungsoekonomie.de/?code=fixture-supabase-code');
  assert.equal((await f.finish({state,code})).headers.get('Location'),websiteCallback+'?error=tiktok');
  f.useReturnTarget(websiteCallback+'?code=fixture-supabase-code#access_token=invalid');
  assert.equal((await f.finish({state,code})).headers.get('Location'),websiteCallback+'?error=tiktok');
  const disabled = bridgeFixture({enabled:false});
  assert.equal((await disabled.finish({state,code})).headers.get('Location'),websiteCallback+'?error=closed');
});

test('The bridge exchanges credentials server-side, revokes the TikTok token and emits single-use userinfo without email', async () => {
  const f = bridgeFixture();
  const result = await (await f.exchange()).json();
  assert.ok(result.access_token);
  assert.ok(!JSON.stringify(result).includes('provider-only-'));
  assert.deepEqual(f.events.find(([op])=>op==='revoke'),['revoke','provider-only-access']);
  const request = f.events.find(([op])=>op==='token')[1];
  assert.equal(request.client_key,'fake-tiktok');
  assert.equal(request.redirect_uri,tiktokCallback);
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
