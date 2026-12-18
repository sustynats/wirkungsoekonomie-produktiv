const authorization = 'https://www.tiktok.com/v2/auth/authorize/';
const api = 'https://open.tiktokapis.com';
const tiktokCallback = 'https://apphost.wirkungsoekonomie.de/debattenraum/auth/tiktok/';
const utf8 = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const receiptLifetime = 45;
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const providerCodePattern = /^[^\s\u0000-\u001f]{5,1024}$/;
const returnCodePattern = /^[A-Za-z0-9._~-]{10,512}$/;
const expiredCodes = new Set(['bad_oauth_state','flow_state_expired','flow_state_not_found','flow_state_already_used']);
const handlePattern = /^[a-z0-9_][a-z0-9_.]{0,24}$/;

const hex = (bytes) => Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
const base64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const fromBase64url = (text) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
const digest = (text) => crypto.subtle.digest('SHA-256', utf8.encode(text));
const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
const json = (body, status = 200) => Response.json(body, { status, headers });

async function sameSecret(expected, supplied) {
  const [a, b] = await Promise.all([digest(expected), digest(supplied)]);
  const left = new Uint8Array(a);
  const right = new Uint8Array(b);
  let different = 0;
  for (let i = 0; i < left.length; i++) different |= left[i] ^ right[i];
  return different === 0;
}

async function readForm(req) {
  if (!req.headers.get('Content-Type')?.toLowerCase().startsWith('application/x-www-form-urlencoded')) return null;
  let body = '';
  let used = 0;
  const stream = req.body?.getReader();
  if (!stream) return null;
  const decode = new TextDecoder('utf-8', { fatal: true });
  for (;;) {
    const {value, done} = await stream.read();
    if (done) return new URLSearchParams(body + decode.decode());
    used += value.byteLength;
    if (used > 8192) {
      await stream.cancel();
      return null;
    }
    body += decode.decode(value, {stream:true});
  }
}

function clientCredentials(req, form) {
  const auth = req.headers.get('Authorization');
  if (!auth) return [form.get('client_id') || '', form.get('client_secret') || ''];
  const encoded = /^Basic ([A-Za-z0-9+/=]{4,1024})$/i.exec(auth)?.[1];
  if (!encoded || form.has('client_id') || form.has('client_secret')) return ['', ''];
  const raw = atob(encoded);
  const separator = raw.indexOf(':');
  if (separator <= 0) return ['', ''];
  const decode = (value) => decodeURIComponent(value.replaceAll('+', ' '));
  return [decode(raw.slice(0, separator)), decode(raw.slice(separator + 1))];
}

export function createTikTokProvider(config, fetcher = fetch, now = Date.now) {
  const { origin, supabase, provider, serviceRole, clientId, clientSecret, tiktokKey, tiktokSecret, secret,
    enabled = false, profileScope = false } = config;
  const ready = enabled && clientId && clientSecret?.length >= 32 && tiktokKey && tiktokSecret && serviceRole && secret?.length >= 32;
  const authCallback = supabase + '/auth/v1/callback';
  const bridgeAuthorize = supabase + '/functions/v1/debattenraum/oauth/authorize';
  const websiteCallback = origin + '/debattenraum/auth/tiktok/callback/';
  const scope = profileScope ? 'user.info.basic,user.info.profile' : 'user.info.basic';
  let receiptKey;
  let hmacKey;
  const remote = (url, init) => fetcher(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(8000) });

  function encryptionKey() {
    receiptKey ??= digest('debattenraum:provider-receipt:' + secret + ':' + clientSecret)
      .then(bytes => crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt','decrypt']));
    return receiptKey;
  }

  function signingKey() {
    hmacKey ??= crypto.subtle.importKey('raw', utf8.encode(secret), { name:'HMAC', hash:'SHA-256' }, false, ['sign','verify']);
    return hmacKey;
  }

  async function subject(openId) {
    return hex(await crypto.subtle.sign('HMAC', await signingKey(), utf8.encode('open-id:' + openId)));
  }

  const statePayload = (state) => utf8.encode('debattenraum:oauth-state:' + provider + ':' + state);

  async function start(challenge) {
    if (!ready) return null;
    const query = new URLSearchParams({
      provider, redirect_to:websiteCallback, code_challenge:challenge, code_challenge_method:'s256',
    });
    const response = await fetcher(supabase + '/auth/v1/authorize?' + query, {
      redirect:'manual', signal:AbortSignal.timeout(8000),
    });
    const location = response.headers.get('Location');
    if (response.status !== 302 || !location) return null;
    const redirect = new URL(location);
    const params = redirect.searchParams;
    if (redirect.origin + redirect.pathname !== bridgeAuthorize || params.get('client_id') !== clientId ||
        params.get('response_type') !== 'code' || params.get('redirect_uri') !== authCallback) return null;
    const state = params.get('state');
    if (!uuidPattern.test(state || '')) return null;
    const signature = await crypto.subtle.sign('HMAC', await signingKey(), statePayload(state));
    return authorization + '?' + new URLSearchParams({
      client_key:tiktokKey, redirect_uri:tiktokCallback, response_type:'code', scope, state:state + '.' + base64url(signature),
    });
  }

  function returnToWebsite(query) {
    return new Response(null, {status:303, headers:{ ...headers, Location:websiteCallback + '?' + new URLSearchParams(query) }});
  }

  async function complete(params) {
    if (!ready) return returnToWebsite({error:'closed'});
    const proof = /^([0-9a-f-]{36})\.([A-Za-z0-9_-]{43})$/i.exec(params.get('state') || '');
    if (!proof || !uuidPattern.test(proof[1])) return returnToWebsite({error:'expired'});
    const [, state, encodedSignature] = proof;
    try {
      const signature = fromBase64url(encodedSignature);
      if (base64url(signature) !== encodedSignature ||
          !await crypto.subtle.verify('HMAC', await signingKey(), signature, statePayload(state))) {
        return returnToWebsite({error:'expired'});
      }
      const error = params.get('error');
      if (error) return returnToWebsite({error:error === 'access_denied' ? 'denied' : 'tiktok'});
      const code = params.get('code');
      if (!providerCodePattern.test(code || '')) return returnToWebsite({error:'tiktok'});

      const response = await fetcher(authCallback + '?' + new URLSearchParams({state, code}), {
        redirect:'manual', signal:AbortSignal.timeout(25000),
      });
      const location = response.headers.get('Location');
      if (response.status !== 302 || !location) return returnToWebsite({error:'tiktok'});
      const redirect = new URL(location);
      const query = redirect.searchParams;
      const fragment = new URLSearchParams(redirect.hash.slice(1));
      if (expiredCodes.has(query.get('error_code') || fragment.get('error_code'))) {
        return returnToWebsite({error:'expired'});
      }
      const returnedCode = query.get('code');
      if (redirect.origin + redirect.pathname !== websiteCallback || query.has('error') || redirect.hash ||
          !returnCodePattern.test(returnedCode || '')) return returnToWebsite({error:'tiktok'});
      return returnToWebsite({code:returnedCode});
    } catch {
      return returnToWebsite({error:'tiktok'});
    }
  }

  async function seal(claims) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const expires = Math.floor(now() / 1000) + receiptLifetime;
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await encryptionKey(),
      utf8.encode(JSON.stringify({ claims, expires })));
    return base64url(iv) + '.' + base64url(data);
  }

  async function open(receipt) {
    try {
      const [encodedIv, encodedData] = receipt.split('.');
      const iv = fromBase64url(encodedIv);
      const encrypted = fromBase64url(encodedData);
      if (base64url(iv) !== encodedIv || base64url(encrypted) !== encodedData) return null;
      const data = await crypto.subtle.decrypt({name:'AES-GCM',iv}, await encryptionKey(), encrypted);
      const { claims, expires } = JSON.parse(decoder.decode(data));
      if (Number.isSafeInteger(expires) && expires > Math.floor(now()/1000) && /^[a-f0-9]{64}$/.test(claims?.sub)) return claims;
    } catch { /* Invalid and expired receipts share the same response. */ }
    return null;
  }

  async function tiktokForm(operation, form) {
    return await remote(api + '/v2/oauth/' + operation + '/', {
      method:'POST', headers:{ 'Content-Type':'application/x-www-form-urlencoded' },
      body:new URLSearchParams({ client_key:tiktokKey, client_secret:tiktokSecret, ...form }),
    });
  }

  async function verifiedClaims(code) {
    const token = await tiktokForm('token', { grant_type:'authorization_code', code, redirect_uri:tiktokCallback });
    if (!token.ok) return null;
    const tokens = await token.json();
    if (typeof tokens.access_token !== 'string' || !tokens.access_token) return null;
    try {
      const grants = new Set(String(tokens.scope || '').split(',').map(value => value.trim()));
      if (!grants.has('user.info.basic')) return null;
      const extended = profileScope && grants.has('user.info.profile');
      const fields = extended ? 'open_id,display_name,username' : 'open_id';
      const res = await remote(api + '/v2/user/info/?fields=' + fields, {
        headers:{Authorization:'Bearer ' + tokens.access_token},
      });
      if (!res.ok) return null;
      const profile = await res.json();
      const user = profile.data?.user;
      const openId = user?.open_id;
      if (profile.error?.code !== 'ok' || typeof openId !== 'string' || !openId || openId.length > 200 || openId !== tokens.open_id) return null;
      const claims = { sub:await subject(openId) };
      const username = extended && typeof user.username === 'string' ? user.username.toLowerCase() : '';
      if (handlePattern.test(username) && !username.endsWith('.')) {
        claims.preferred_username = username;
        if (typeof user.display_name === 'string') {
          const name = user.display_name.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 80);
          if (name) claims.name = name;
        }
      }
      return claims;
    } finally {
      const revoked = await tiktokForm('revoke', {token:tokens.access_token});
      if (!revoked.ok) throw new Error('Provider token revocation failed');
    }
  }

  async function consume(receipt) {
    const lock = await remote(supabase + '/rest/v1/rpc/debate_service', {
      method:'POST',
      headers:{ 'Content-Type':'application/json', apikey:serviceRole, Authorization:'Bearer ' + serviceRole },
      body:JSON.stringify({op:'rate', actor_id:null, input:{bucket:'tiktok-receipt:' + hex(await digest(receipt)), seconds:60, limit:1}}),
    });
    return lock.ok && (await lock.json()).allowed === true;
  }

  async function handle(req) {
    const url = new URL(req.url);
    const action = url.pathname.split('/').at(-1);
    if (action === 'callback' && req.method === 'GET') return await complete(url.searchParams);
    if (action === 'authorize' && req.method === 'GET') return returnToWebsite({error:'expired'});
    if (!ready) return json({error:'temporarily_unavailable'}, 503);
    try {
      if (action === 'token' && req.method === 'POST') {
        const form = await readForm(req);
        if (!form) return json({error:'invalid_request'}, 400);
        const [id, proposed] = clientCredentials(req, form);
        if (id !== clientId || proposed.length > 512 || !await sameSecret(clientSecret, proposed)) return json({error:'invalid_client'}, 401);
        const code = form.get('code');
        if (form.get('grant_type') !== 'authorization_code' || form.get('redirect_uri') !== authCallback ||
            !providerCodePattern.test(code || '')) return json({error:'invalid_grant'}, 400);
        const claims = await verifiedClaims(code);
        if (!claims) return json({error:'invalid_grant'}, 400);
        return json({access_token:await seal(claims), token_type:'Bearer', expires_in:receiptLifetime, scope});
      }
      if (action === 'userinfo' && req.method === 'GET') {
        const receipt = /^Bearer ([A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{16,1536})$/i.exec(req.headers.get('Authorization') || '')?.[1];
        const claims = receipt && await open(receipt);
        if (!claims || !await consume(receipt)) return json({error:'invalid_token'}, 401);
        return json(claims);
      }
      return json({error:'invalid_request'}, 404);
    } catch {
      return json({error:'temporarily_unavailable'}, 502);
    }
  }
  return { start, handle };
}
