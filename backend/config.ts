import path from 'node:path';

export const CONFIG = {
  PORT: Number(process.env.PORT || 3000),
  DB_PATH: path.resolve(process.cwd(), process.env.CAREPILOT_DB_PATH || './data/carepilot.db'),
  KNOWLEDGE_DIR: path.resolve(process.cwd(), './data/knowledge'),
  DOCS_DIR: path.resolve(process.cwd(), './docs'),
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
  GEMINI_MODEL: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY || '',
  ANTHROPIC_MODEL: process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5',
  SARVAM_API_KEY: process.env.SARVAM_API_KEY || '',
  HOSPITAL_NAME: 'Aarogya Multi-Specialty Hospital',
  EMERGENCY_NUMBER: '108 or Hospital Emergency Desk +91-80-4000-1080',
};

export function getActiveLlmProvider(): { provider: 'anthropic' | 'gemini'; model: string } {
  if (process.env.ANTHROPIC_API_KEY && process.env.ANTHROPIC_API_KEY !== 'MY_ANTHROPIC_API_KEY') {
    return {
      provider: 'anthropic',
      model: process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5',
    };
  }
  if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY') {
    return {
      provider: 'gemini',
      model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    };
  }
  throw new Error(
    'Missing LLM API key: set GEMINI_API_KEY (auto-injected in AI Studio) or ANTHROPIC_API_KEY in your environment.'
  );
}
