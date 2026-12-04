import { createDebateHandler } from './handler.mjs';
import { createTikTokProvider } from './tiktok-provider.mjs';

const env = (key: string) => Deno.env.get(key)?.trim() ?? '';
const mode = env('DEBATE_DIRECT_PROVIDER');
const sandbox = mode === 'custom:tiktok-sandbox';
const registration = env('DEBATE_REGISTRATION_ENABLED') === 'true';
const memberService = env('DEBATE_MEMBER_SERVICE_ENABLED') === 'true';
const supabase = env('SUPABASE_URL');
const serviceRole = env('SUPABASE_SERVICE_ROLE_KEY');
const origin = env('DEBATE_WEB_ORIGIN') || 'https://wirkungsoekonomie.de';
const tiktok = createTikTokProvider({
  origin,
  supabase,
  provider: mode,
  serviceRole,
  clientId: env('DEBATE_OAUTH_CLIENT_ID'),
  clientSecret: env('DEBATE_OAUTH_CLIENT_SECRET'),
  tiktokKey: env(sandbox ? 'TIKTOK_SANDBOX_CLIENT_KEY' : 'TIKTOK_CLIENT_KEY'),
  tiktokSecret: env(sandbox ? 'TIKTOK_SANDBOX_CLIENT_SECRET' : 'TIKTOK_CLIENT_SECRET'),
  secret: env('DEBATE_HMAC_KEY'),
  enabled: memberService && (sandbox ? !registration : mode === 'custom:tiktok' && registration),
  profileScope: !sandbox && env('DEBATE_TIKTOK_PROFILE_SCOPE') === 'true',
});
const members = createDebateHandler({
  origin,
  supabase,
  publishable: env('DEBATE_SUPABASE_PUBLISHABLE_KEY') || env('SUPABASE_ANON_KEY'),
  serviceRole,
  provider: mode,
  memberService,
  registration,
  startTikTok: tiktok.start,
});

Deno.serve((request) => {
  const path = new URL(request.url).pathname;
  return /\/oauth\/(authorize|callback|token|userinfo)$/.test(path) ? tiktok.handle(request) : members(request);
});
