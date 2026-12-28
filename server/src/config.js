// Reads and checks the settings once, so a missing value fails early and clearly.
const env = process.env;

export const config = {
  port: Number(env.PORT) || 4000,
  isProd: env.NODE_ENV === 'production',
  mongoUri: env.MONGODB_URI || 'mongodb://127.0.0.1:27017/capstep',
  jwtSecret: env.JWT_SECRET || '',
  clientOrigins: (env.CLIENT_ORIGIN || 'http://localhost:5173').split(',').map((s) => s.trim().replace(/\/$/, '')),
  trustProxy: Number(env.TRUST_PROXY ?? 1),
  ai: {
    provider: (env.AI_PROVIDER || 'claude').toLowerCase(),
    key: env.AI_API_KEY || '',
    model: env.AI_MODEL || '',
    dailyLimit: Number(env.AI_DAILY_LIMIT) || 20,
  },
};

export function checkConfig() {
  const problems = [];
  if (config.jwtSecret.length < 32) problems.push('JWT_SECRET must have at least 32 characters.');
  if (!['claude', 'gemini', 'openai'].includes(config.ai.provider)) problems.push('AI_PROVIDER must be claude, gemini or openai.');
  if (config.ai.key && !config.ai.model) problems.push('Set AI_MODEL, because AI_API_KEY is filled in.');
  if (problems.length) throw new Error(`Please fix your settings:\n- ${problems.join('\n- ')}`);
}
