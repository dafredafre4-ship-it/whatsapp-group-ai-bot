import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState
} from 'baileys';
import pino from 'pino';
import qrcode from 'qrcode-terminal';

import { AIClient } from './ai.js';
import { handleOwnerCommand } from './commands.js';
import { config } from './config.js';
import {
  buildOwnerIdentifiers,
  extractTextContent,
  isOwnerSender,
  isReferringToOwner,
  normalizeJid
} from './jid.js';
import { GroupStore } from './store.js';

const URL_REGEX = /(https?:\/\/[^\s]+|chat\.whatsapp\.com\/[^\s]+)/i;

export async function startWhatsAppBot() {
  const logger = pino({ level: config.logLevel });
  const store = new GroupStore(config.dataDir);
  const aiClient = new AIClient({
    apiKey: config.geminiApiKey,
    model: config.geminiModel,
    systemPrompt: config.aiSystemPrompt
  });

  if (!aiClient.isConfigured()) {
    console.warn(
      '⚠️  GEMINI_API_KEY no está configurada. El bot gestionará comandos de grupo, pero no podrá generar respuestas de IA hasta configurarla en .env.'
    );
  }

  const { state, saveCreds } = await useMultiFileAuthState(config.authDir);
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    version,
    logger,
    auth: state,
    markOnlineOnConnect: false
  });

  // Rastrea IDs de mensajes enviados por el propio bot para evitar bucles
  const botSentIds = new Set();
  const groupCooldowns = new Map();
  const groupMetadataCache = new Map();

  function trackSentMessage(sentMsg) {
    const id = sentMsg?.key?.id;
    if (!id) return;
    botSentIds.add(id);
    if (botSentIds.size > 500) {
      const oldest = botSentIds.values().next().value;
      botSentIds.delete(oldest);
    }
  }

  async function sendReply(jid, text, quotedMsg = null) {
    const payload = { text };
    const options = quotedMsg ? { quoted: quotedMsg } : undefined;
    const sent = await sock.sendMessage(jid, payload, options);
    trackSentMessage(sent);
    return sent;
  }

  async function getGroupMetadataCached(groupJid) {
    const cached = groupMetadataCache.get(groupJid);
    if (cached && Date.now() - cached.fetchedAt < 60_000) {
      return cached.data;
    }
    const data = await sock.groupMetadata(groupJid);
    groupMetadataCache.set(groupJid, { data, fetchedAt: Date.now() });
    return data;
  }

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      console.log('\n📱 Escanea este código QR con tu WhatsApp (Dispositivos vinculados):\n');
      qrcode.generate(qr, { small: true });
    }

    if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
      console.log(
        `🔌 Conexión cerrada (código: ${statusCode ?? 'desconocido'}). ${
          shouldReconnect ? 'Reconectando...' : 'Sesión cerrada, borra auth_info/ para volver a vincular.'
        }`
      );
      if (shouldReconnect) {
        startWhatsAppBot().catch((err) => console.error('Error al reconectar:', err));
      }
    } else if (connection === 'open') {
      const activeCount = store.listActiveGroups().length;
      console.log(`✅ Bot conectado a WhatsApp como ${sock.user?.id || 'usuario'}.`);
      console.log(`📂 Grupos activos guardados: ${activeCount}`);
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;

    const ownerIds = buildOwnerIdentifiers(sock.user, config.ownerNumbers);

    for (const msg of messages) {
      try {
        if (!msg.message || !msg.key) continue;

        const remoteJid = normalizeJid(msg.key.remoteJid);
        if (!remoteJid || remoteJid === 'status@broadcast' || !remoteJid.endsWith('@g.us')) {
          continue;
        }

        // Ignorar mensajes enviados por este mismo bot
        if (botSentIds.has(msg.key.id)) {
          continue;
        }

        const text = extractTextContent(msg.message);
        const senderIsOwner = isOwnerSender(msg, ownerIds);

        // 1. Si el mensaje es del dueño, revisar comandos (grupo on / grupo off / etc.)
        if (senderIsOwner) {
          const handled = await handleOwnerCommand({
            sock,
            msg,
            remoteJid,
            text,
            store,
            aiClient,
            sendReply
          });
          if (handled) continue;

          if (text) {
            store.addMessageToHistory(remoteJid, {
              senderName: config.ownerName || 'Dueño',
              text,
              isOwner: true
            });
          }
          continue;
        }

        // 2. Mensajes de otros participantes: solo actuar si el grupo está activo
        if (!store.isActive(remoteJid)) {
          continue;
        }

        const senderName = msg.pushName || 'Participante';
        const senderJid = normalizeJid(msg.key.participant || msg.key.participantAlt || '');

        if (text) {
          store.addMessageToHistory(remoteJid, {
            senderName,
            text,
            isOwner: false
          });
        }

        const groupState = store.getGroup(remoteJid);
        const metadata = await getGroupMetadataCached(remoteJid).catch(() => null);

        // 3. Moderación anti-link (si está activada en el grupo y quien envía no es admin)
        if (groupState.antiLink && text && URL_REGEX.test(text)) {
          const participant = metadata?.participants?.find(
            (p) => normalizeJid(p.id) === senderJid
          );
          const isAdmin = participant?.admin === 'admin' || participant?.admin === 'superadmin';
          if (!isAdmin) {
            try {
              await sock.sendMessage(remoteJid, { delete: msg.key });
              await sendReply(
                remoteJid,
                `⚠️ @${senderJid.split('@')[0]}, los enlaces no están permitidos en este grupo.`,
                null
              );
            } catch {
              // Ignorar si el bot/dueño no es admin del grupo
            }
            continue;
          }
        }

        // 4. Detectar si el participante se refiere al dueño (respuesta a su mensaje, @mención o alias)
        const ref = isReferringToOwner({
          msg,
          text,
          ownerIds,
          ownerAliases: config.ownerAliases
        });

        if (!ref.matched) {
          continue;
        }

        if (!aiClient.isConfigured()) {
          continue;
        }

        // Cooldown básico por grupo para evitar respuestas duplicadas en ráfaga
        const now = Date.now();
        const lastReplyAt = groupCooldowns.get(remoteJid) || 0;
        if (now - lastReplyAt < config.cooldownMs) {
          continue;
        }
        groupCooldowns.set(remoteJid, now);

        await sock.sendPresenceUpdate('composing', remoteJid).catch(() => {});

        const aiReply = await aiClient.generateGroupReply({
          groupName: metadata?.subject || 'Grupo',
          senderName,
          messageText: text,
          quotedText: ref.quotedText,
          reason: ref.reason,
          recentHistory: store.getRecentHistory(remoteJid, 12),
          customPrompt: groupState.customPrompt,
          ownerName: config.ownerName
        });

        await sock.sendPresenceUpdate('paused', remoteJid).catch(() => {});

        if (aiReply) {
          await sendReply(remoteJid, aiReply, msg);
          store.addMessageToHistory(remoteJid, {
            senderName: `${config.ownerName || 'Dueño'} (IA)`,
            text: aiReply,
            isOwner: true
          });
        }
      } catch (err) {
        console.error('Error procesando mensaje:', err);
      }
    }
  });

  sock.ev.on('group-participants.update', async (event) => {
    try {
      const remoteJid = normalizeJid(event.id);
      if (!store.isActive(remoteJid)) return;

      const groupState = store.getGroup(remoteJid);
      if (!groupState.welcome) return;

      // Invalidar caché de participantes
      groupMetadataCache.delete(remoteJid);

      if (event.action === 'add' && Array.isArray(event.participants)) {
        const mentions = event.participants.map((p) => normalizeJid(p)).filter(Boolean);
        if (mentions.length === 0) return;

        const tags = mentions.map((j) => `@${j.split('@')[0]}`).join(', ');
        const sent = await sock.sendMessage(remoteJid, {
          text: `👋 ¡Bienvenido/a ${tags} al grupo!`,
          mentions
        });
        trackSentMessage(sent);
      }
    } catch (err) {
      console.error('Error en evento de participantes:', err);
    }
  });

  return sock;
}
