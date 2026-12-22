import { startWhatsAppBot } from './bot.js';

startWhatsAppBot().catch((err) => {
  console.error('❌ Error fatal iniciando el bot de WhatsApp:', err);
  process.exit(1);
});
