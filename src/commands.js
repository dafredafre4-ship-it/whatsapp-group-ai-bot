import { normalizeJid } from './jid.js';

/**
 * Parsea un comando de grupo enviado por el dueño.
 * Devuelve { command, arg } o null si el texto no es un comando reconocido.
 */
export function parseGroupCommand(text) {
  if (!text || typeof text !== 'string') return null;
  const trimmed = text.trim();
  const match = trimmed.match(/^grupo(?:\s+([a-záéíóúñ]+)(?:\s+([\s\S]+))?)?$/i);
  if (!match) return null;

  const sub = (match[1] || 'ayuda').toLowerCase();
  const arg = (match[2] || '').trim();
  return { command: sub, arg };
}

export function formatHelpMessage() {
  return [
    '🤖 *Comandos del Bot de Grupos*',
    '',
    '• `grupo on` — Activa el bot en este grupo',
    '• `grupo off` — Desactiva el bot en este grupo',
    '• `grupo status` — Muestra el estado actual del grupo',
    '• `grupo bienvenida on/off` — Activa/desactiva saludos a nuevos miembros',
    '• `grupo antilink on/off` — Activa/desactiva eliminación de enlaces',
    '• `grupo abrir` — Permite que todos escriban en el grupo',
    '• `grupo cerrar` — Solo administradores pueden escribir',
    '• `grupo todos [texto]` — Menciona a todos los miembros del grupo',
    '• `grupo resumen` — Resume con IA los mensajes recientes',
    '• `grupo prompt <texto>` — Personaliza el rol de la IA en este grupo',
    '• `grupo prompt reset` — Restaura el prompt por defecto',
    '• `grupo ayuda` — Muestra esta lista de comandos'
  ].join('\n');
}

/**
 * Ejecuta un comando de grupo del dueño.
 * Retorna true si el mensaje fue manejado como comando.
 */
export async function handleOwnerCommand({
  sock,
  msg,
  remoteJid,
  text,
  store,
  aiClient,
  sendReply
}) {
  const parsed = parseGroupCommand(text);
  if (!parsed) return false;

  const { command, arg } = parsed;
  const groupState = store.getGroup(remoteJid);

  if (command === 'on') {
    store.setGroupActive(remoteJid, true);
    await sendReply(
      remoteJid,
      '🤖 *Bot activado en este grupo.*\nGestionaré el grupo y responderé automáticamente con IA cuando respondan tus mensajes o te mencionen.',
      msg
    );
    return true;
  }

  if (command === 'off') {
    store.setGroupActive(remoteJid, false);
    await sendReply(
      remoteJid,
      '🛑 *Bot desactivado en este grupo.*\nNo responderé ni moderaré hasta que envíes `grupo on`.',
      msg
    );
    return true;
  }

  if (command === 'ayuda' || command === 'help') {
    await sendReply(remoteJid, formatHelpMessage(), msg);
    return true;
  }

  if (command === 'status' || command === 'estado') {
    const historyCount = store.getRecentHistory(remoteJid, 100).length;
    const statusText = [
      '📊 *Estado del Bot en este grupo*',
      `• Estado: ${groupState.active ? '✅ Activado' : '⛔ Desactivado'}`,
      `• Bienvenida: ${groupState.welcome ? '✅ Activada' : '❌ Desactivada'}`,
      `• Anti-links: ${groupState.antiLink ? '✅ Activado' : '❌ Desactivado'}`,
      `• IA configurada: ${aiClient.isConfigured() ? '✅ Sí' : '⚠️ Falta GEMINI_API_KEY'}`,
      `• Mensajes en contexto: ${historyCount}`
    ].join('\n');
    await sendReply(remoteJid, statusText, msg);
    return true;
  }

  if (command === 'bienvenida') {
    const toggle = arg.toLowerCase();
    if (toggle !== 'on' && toggle !== 'off') {
      await sendReply(remoteJid, 'Uso: `grupo bienvenida on` o `grupo bienvenida off`', msg);
      return true;
    }
    store.updateGroupSettings(remoteJid, { welcome: toggle === 'on' });
    await sendReply(
      remoteJid,
      `👋 Bienvenida *${toggle === 'on' ? 'activada' : 'desactivada'}* para este grupo.`,
      msg
    );
    return true;
  }

  if (command === 'antilink') {
    const toggle = arg.toLowerCase();
    if (toggle !== 'on' && toggle !== 'off') {
      await sendReply(remoteJid, 'Uso: `grupo antilink on` o `grupo antilink off`', msg);
      return true;
    }
    store.updateGroupSettings(remoteJid, { antiLink: toggle === 'on' });
    await sendReply(
      remoteJid,
      `🛡️ Anti-links *${toggle === 'on' ? 'activado' : 'desactivado'}* para este grupo.`,
      msg
    );
    return true;
  }

  if (command === 'prompt') {
    if (!arg) {
      await sendReply(
        remoteJid,
        groupState.customPrompt
          ? `🧠 Prompt actual del grupo:\n_${groupState.customPrompt}_`
          : '🧠 Este grupo usa el prompt global por defecto. Usa `grupo prompt <instrucción>` para personalizarlo.',
        msg
      );
      return true;
    }
    if (arg.toLowerCase() === 'reset') {
      store.updateGroupSettings(remoteJid, { customPrompt: '' });
      await sendReply(remoteJid, '🧠 Prompt del grupo restaurado al valor por defecto.', msg);
      return true;
    }
    store.updateGroupSettings(remoteJid, { customPrompt: arg });
    await sendReply(remoteJid, '🧠 Prompt personalizado guardado para este grupo.', msg);
    return true;
  }

  // Comandos que requieren que el grupo esté activo (o acciones administrativas)
  if (!groupState.active) {
    await sendReply(
      remoteJid,
      '⚠️ El bot está desactivado en este grupo. Actívalo primero con `grupo on`.',
      msg
    );
    return true;
  }

  if (command === 'abrir') {
    try {
      await sock.groupSettingUpdate(remoteJid, 'not_announcement');
      await sendReply(remoteJid, '🔓 Grupo abierto: ahora todos los participantes pueden escribir.', msg);
    } catch {
      await sendReply(remoteJid, '❌ No pude abrir el grupo. Asegúrate de ser administrador.', msg);
    }
    return true;
  }

  if (command === 'cerrar') {
    try {
      await sock.groupSettingUpdate(remoteJid, 'announcement');
      await sendReply(remoteJid, '🔒 Grupo cerrado: solo administradores pueden escribir.', msg);
    } catch {
      await sendReply(remoteJid, '❌ No pude cerrar el grupo. Asegúrate de ser administrador.', msg);
    }
    return true;
  }

  if (command === 'todos' || command === 'tagall') {
    try {
      const metadata = await sock.groupMetadata(remoteJid);
      const participants = metadata.participants.map((p) => normalizeJid(p.id)).filter(Boolean);
      const header = arg ? `📢 *${arg}*\n\n` : '📢 *Atención a todos:*\n\n';
      const mentionsText = participants.map((jid) => `@${jid.split('@')[0]}`).join(' ');
      await sock.sendMessage(
        remoteJid,
        { text: `${header}${mentionsText}`, mentions: participants },
        { quoted: msg }
      );
    } catch {
      await sendReply(remoteJid, '❌ No pude obtener la lista de participantes del grupo.', msg);
    }
    return true;
  }

  if (command === 'resumen') {
    if (!aiClient.isConfigured()) {
      await sendReply(remoteJid, '⚠️ Configura `GEMINI_API_KEY` en `.env` para usar el resumen con IA.', msg);
      return true;
    }
    const metadata = await sock.groupMetadata(remoteJid).catch(() => null);
    const history = store.getRecentHistory(remoteJid, 20);
    const summary = await aiClient.summarizeGroup({
      groupName: metadata?.subject || 'Grupo',
      recentHistory: history
    });
    await sendReply(remoteJid, summary || 'No pude generar el resumen en este momento.', msg);
    return true;
  }

  await sendReply(
    remoteJid,
    `❓ Comando \`grupo ${command}\` no reconocido. Envía \`grupo ayuda\` para ver los comandos.`,
    msg
  );
  return true;
}
