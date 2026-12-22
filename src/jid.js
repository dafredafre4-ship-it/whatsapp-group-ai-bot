/**
 * Normaliza un JID de WhatsApp eliminando el sufijo de dispositivo (ej. :12)
 * y unificando @c.us a @s.whatsapp.net.
 */
export function normalizeJid(jid) {
  if (!jid || typeof jid !== 'string') return '';
  const trimmed = jid.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex === -1) return trimmed;

  const userPart = trimmed.slice(0, atIndex).split(':')[0];
  let domainPart = trimmed.slice(atIndex + 1).toLowerCase();
  if (domainPart === 'c.us') {
    domainPart = 's.whatsapp.net';
  }
  return `${userPart}@${domainPart}`;
}

/**
 * Extrae el número telefónico (solo dígitos) de un JID estándar.
 */
export function extractPhoneFromJid(jid) {
  const normalized = normalizeJid(jid);
  if (!normalized.endsWith('@s.whatsapp.net')) return '';
  return normalized.split('@')[0].replace(/\D/g, '');
}

/**
 * Construye el conjunto de identificadores (JIDs, LIDs y números) que pertenecen al dueño.
 */
export function buildOwnerIdentifiers(sockUser = {}, ownerNumbers = []) {
  const jids = new Set();
  const phones = new Set();

  if (sockUser?.id) {
    const norm = normalizeJid(sockUser.id);
    if (norm) jids.add(norm);
    const phone = extractPhoneFromJid(norm);
    if (phone) phones.add(phone);
  }

  if (sockUser?.lid) {
    const normLid = normalizeJid(sockUser.lid);
    if (normLid) jids.add(normLid);
  }

  for (const num of ownerNumbers) {
    const digits = String(num).replace(/\D/g, '');
    if (digits) {
      phones.add(digits);
      jids.add(`${digits}@s.whatsapp.net`);
    }
  }

  return { jids, phones };
}

/**
 * Verifica si un JID dado corresponde al dueño.
 */
export function isOwnerJid(jid, ownerIds) {
  if (!jid || !ownerIds) return false;
  const norm = normalizeJid(jid);
  if (ownerIds.jids?.has(norm)) return true;

  const phone = extractPhoneFromJid(norm);
  if (phone && ownerIds.phones?.has(phone)) return true;

  return false;
}

/**
 * Verifica si el mensaje fue enviado por el dueño de la cuenta / bot.
 */
export function isOwnerSender(msg, ownerIds) {
  if (!msg?.key) return false;
  if (msg.key.fromMe) return true;

  const candidates = [
    msg.key.participant,
    msg.key.participantAlt,
    msg.participant
  ].filter(Boolean);

  return candidates.some((jid) => isOwnerJid(jid, ownerIds));
}

/**
 * Extrae el texto legible de cualquier tipo de mensaje de Baileys.
 */
export function extractTextContent(message) {
  if (!message) return '';

  // Desenvuelve mensajes efímeros o viewOnce si existen
  const inner =
    message.ephemeralMessage?.message ||
    message.viewOnceMessage?.message ||
    message.viewOnceMessageV2?.message ||
    message.documentWithCaptionMessage?.message ||
    message;

  return (
    inner.conversation ||
    inner.extendedTextMessage?.text ||
    inner.imageMessage?.caption ||
    inner.videoMessage?.caption ||
    inner.documentMessage?.caption ||
    inner.buttonsResponseMessage?.selectedDisplayText ||
    inner.listResponseMessage?.title ||
    ''
  ).trim();
}

/**
 * Extrae el contextInfo (menciones y mensaje citado) de un mensaje de Baileys.
 */
export function extractContextInfo(message) {
  if (!message) return null;

  const inner =
    message.ephemeralMessage?.message ||
    message.viewOnceMessage?.message ||
    message.viewOnceMessageV2?.message ||
    message.documentWithCaptionMessage?.message ||
    message;

  return (
    inner.extendedTextMessage?.contextInfo ||
    inner.imageMessage?.contextInfo ||
    inner.videoMessage?.contextInfo ||
    inner.audioMessage?.contextInfo ||
    inner.stickerMessage?.contextInfo ||
    inner.documentMessage?.contextInfo ||
    null
  );
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Detecta si un mensaje en un grupo se refiere al dueño:
 * 1. Respondiendo (citando) un mensaje del dueño.
 * 2. Mencionando (@) al dueño.
 * 3. Nombrando alguno de los alias configurados del dueño.
 */
export function isReferringToOwner({ msg, text, ownerIds, ownerAliases = [] }) {
  const contextInfo = extractContextInfo(msg?.message);
  const quotedText = contextInfo?.quotedMessage
    ? extractTextContent(contextInfo.quotedMessage)
    : '';

  // 1. Respuesta directa a un mensaje del dueño
  const quotedParticipants = [
    contextInfo?.participant,
    contextInfo?.participantAlt
  ].filter(Boolean);

  if (quotedParticipants.some((jid) => isOwnerJid(jid, ownerIds))) {
    return { matched: true, reason: 'reply', quotedText };
  }

  // 2. Mención explícita (@usuario) al dueño
  const mentionedJids = contextInfo?.mentionedJid || [];
  if (mentionedJids.some((jid) => isOwnerJid(jid, ownerIds))) {
    return { matched: true, reason: 'mention', quotedText };
  }

  // 3. Mención por nombre / alias en el texto
  if (text && ownerAliases.length > 0) {
    const lowerText = text.toLowerCase();
    for (const alias of ownerAliases) {
      const pattern = new RegExp(`(^|\\s|@)${escapeRegExp(alias)}(\\b|$|[.,!?¿¡:])`, 'i');
      if (pattern.test(lowerText)) {
        return { matched: true, reason: 'alias', quotedText };
      }
    }
  }

  return { matched: false, reason: null, quotedText };
}
