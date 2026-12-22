import 'dotenv/config';

const DEFAULT_SYSTEM_PROMPT = [
  'Eres el asistente de inteligencia artificial personal del dueño de esta cuenta de WhatsApp.',
  'Respondes en su nombre en grupos de WhatsApp cuando alguien responde a sus mensajes o lo menciona.',
  'Sé amable, natural, conciso, útil y directo, usando el mismo idioma que la persona que escribió (normalmente español).',
  'No inventes compromisos, citas ni datos privados que no conozcas; si algo requiere confirmación directa del dueño, indícalo con naturalidad.'
].join(' ');

function parseCsv(value) {
  if (!value) return [];
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export function loadConfig(env = process.env) {
  const ownerName = (env.OWNER_NAME || '').trim();
  const rawAliases = parseCsv(env.OWNER_ALIASES);
  const aliasesSet = new Set(
    [ownerName, ...rawAliases]
      .map((a) => a.toLowerCase())
      .filter((a) => a.length >= 2)
  );

  const ownerNumbers = parseCsv(env.OWNER_NUMBERS).map((num) =>
    num.replace(/\D/g, '')
  ).filter(Boolean);

  return {
    geminiApiKey: (env.GEMINI_API_KEY || '').trim(),
    geminiModel: (env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),
    ownerName,
    ownerAliases: [...aliasesSet],
    ownerNumbers,
    aiSystemPrompt: (env.AI_SYSTEM_PROMPT || DEFAULT_SYSTEM_PROMPT).trim(),
    logLevel: (env.LOG_LEVEL || 'info').trim(),
    dataDir: (env.DATA_DIR || './data').trim(),
    authDir: (env.AUTH_DIR || './auth_info').trim(),
    cooldownMs: Number(env.AI_COOLDOWN_MS || 3000)
  };
}

export const config = loadConfig();
