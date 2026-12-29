// Reads and checks the settings once, so a missing value fails early and clearly.
const env = process.env;

export const config = {
  port: Number(env.PORT) || 4000,
  isProd: env.NODE_ENV === 'production',
  mongoUri: env.MONGODB_URI || 'mongodb://127.0.0.1:27017/capstep',
  jwtSecret: env.JWT_SECRET || '',
  clientOrigins: (env.CLIENT_ORIGIN || 'http://localhost:5173').split(',').map((s) => s.trim().replace(/\/$/, '')),
  trustProxy: Number(env.TRUST_PROXY ?? 1),
  // Address of the app in links inside emails. Defaults to the first CLIENT_ORIGIN.
  appUrl: (env.APP_URL || (env.CLIENT_ORIGIN || 'http://localhost:5173').split(',')[0]).trim().replace(/\/$/, ''),
  // Email checks at sign-up. Off until RESEND_API_KEY is set.
  email: { key: env.RESEND_API_KEY || '', from: env.EMAIL_FROM || '' },
  // Push notifications. Off until both keys are set. Make them with: npx web-push generate-vapid-keys
  push: { publicKey: env.VAPID_PUBLIC_KEY || '', privateKey: env.VAPID_PRIVATE_KEY || '', subject: env.VAPID_SUBJECT || '' }, // defaults to appUrl below
  ai: {
    provider: (env.AI_PROVIDER || 'claude').toLowerCase(),
    key: env.AI_API_KEY || '',
    model: env.AI_MODEL || '',
    dailyLimit: Number(env.AI_DAILY_LIMIT) || 20,
  },
};

if (!config.push.subject) config.push.subject = config.appUrl;

export function checkConfig() {
  const problems = [];
  if (config.jwtSecret.length < 32) problems.push('JWT_SECRET must have at least 32 characters.');
  if (!['claude', 'gemini', 'openai'].includes(config.ai.provider)) problems.push('AI_PROVIDER must be claude, gemini or openai.');
  if (config.ai.key && !config.ai.model) problems.push('Set AI_MODEL, because AI_API_KEY is filled in.');
  if (config.email.key && !/<[^@\s]+@[^>\s]+>$|^[^@\s]+@[^@\s]+$/.test(config.email.from)) problems.push('Set EMAIL_FROM, such as Capstep <hello@yourdomain.com>, because RESEND_API_KEY is filled in.');
  if (!!config.push.publicKey !== !!config.push.privateKey) problems.push('Set both VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY, or neither.');
  if (config.push.publicKey && !/^(mailto:|https:\/\/)/.test(config.push.subject)) problems.push('Set VAPID_SUBJECT to mailto:you@example.com, or APP_URL to your https:// site, because the VAPID keys are filled in.');
  if (problems.length) throw new Error(`Please fix your settings:\n- ${problems.join('\n- ')}`);
}
