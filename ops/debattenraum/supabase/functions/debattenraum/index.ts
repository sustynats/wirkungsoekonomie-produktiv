import { createDebateHandler } from './handler.mjs';

const env = (key: string) => Deno.env.get(key)?.trim() ?? '';
const flag = (key: string) => env(key) === 'true';
Deno.serve(createDebateHandler({
  origin: env('DEBATE_WEB_ORIGIN') || 'https://wirkungsoekonomie.de',
  supabase: env('SUPABASE_URL'),
  publishable: env('DEBATE_SUPABASE_PUBLISHABLE_KEY') || env('SUPABASE_ANON_KEY'),
  serviceRole: env('SUPABASE_SERVICE_ROLE_KEY'),
  secret: env('DEBATE_HMAC_KEY'),
  captcha: env('DEBATE_TURNSTILE_SITE_KEY'),
  captchaSecret: env('DEBATE_TURNSTILE_SECRET'),
  existingAuthCaptcha: flag('DEBATE_USE_EXISTING_AUTH_CAPTCHA'),
  clientKey: env('TIKTOK_CLIENT_KEY'),
  clientSecret: env('TIKTOK_CLIENT_SECRET'),
  sandboxActor: env('DEBATE_SANDBOX_USER_ID').toLowerCase(),
  sandboxEmail: env('DEBATE_SANDBOX_EMAIL').toLowerCase(),
  sandboxClientKey: env('TIKTOK_SANDBOX_CLIENT_KEY'),
  sandboxClientSecret: env('TIKTOK_SANDBOX_CLIENT_SECRET'),
  memberService: flag('DEBATE_MEMBER_SERVICE_ENABLED'),
  registration: flag('DEBATE_REGISTRATION_ENABLED'),
  oauth: flag('DEBATE_TIKTOK_OAUTH_ENABLED'),
  profileScope: flag('DEBATE_TIKTOK_PROFILE_SCOPE'),
  manual: flag('DEBATE_MANUAL_VERIFICATION_ENABLED'),
}));
