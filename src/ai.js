import { GoogleGenAI } from '@google/genai';

const REASON_LABELS = {
  reply: 'respondió directamente a un mensaje del dueño',
  mention: 'mencionó (@) al dueño',
  alias: 'nombró al dueño en el chat'
};

export class AIClient {
  constructor({ apiKey, model = 'gemini-2.5-flash', systemPrompt = '' } = {}) {
    this.apiKey = apiKey;
    this.model = model;
    this.systemPrompt = systemPrompt;
    this.client = apiKey ? new GoogleGenAI({ apiKey }) : null;
  }

  isConfigured() {
    return Boolean(this.client);
  }

  async generateGroupReply({
    groupName = 'Grupo',
    senderName = 'Participante',
    messageText = '',
    quotedText = '',
    reason = 'mention',
    recentHistory = [],
    customPrompt = '',
    ownerName = ''
  }) {
    if (!this.client) {
      return null;
    }

    const systemInstruction = [
      this.systemPrompt,
      ownerName ? `El nombre del dueño es ${ownerName}.` : '',
      customPrompt ? `Instrucciones adicionales para este grupo: ${customPrompt}` : '',
      'Responde únicamente con el texto del mensaje para enviar en WhatsApp, sin prefijos como "Bot:" ni comillas externas.'
    ]
      .filter(Boolean)
      .join('\n');

    const historyBlock =
      recentHistory.length > 0
        ? recentHistory
            .map((m) => `- ${m.isOwner ? 'Dueño' : m.senderName}: ${m.text}`)
            .join('\n')
        : '(Sin mensajes previos recientes)';

    const promptParts = [
      `Grupo: "${groupName}"`,
      `Motivo de activación: ${senderName} ${REASON_LABELS[reason] || 'se refirió al dueño'}.`
    ];

    if (quotedText) {
      promptParts.push(`Mensaje del dueño al que están respondiendo: "${quotedText}"`);
    }

    promptParts.push(
      `Contexto reciente del grupo:\n${historyBlock}`,
      `Mensaje actual de ${senderName}:\n"${messageText || '[Mensaje multimedia sin texto]'}"`,
      'Genera una respuesta natural, útil y adecuada.'
    );

    const response = await this.client.models.generateContent({
      model: this.model,
      contents: promptParts.join('\n\n'),
      config: {
        systemInstruction,
        temperature: 0.7
      }
    });

    return response?.text?.trim() || null;
  }

  async summarizeGroup({ groupName = 'Grupo', recentHistory = [] }) {
    if (!this.client) {
      return null;
    }

    if (recentHistory.length === 0) {
      return 'No hay mensajes recientes suficientes en memoria para generar un resumen.';
    }

    const historyBlock = recentHistory
      .map((m) => `- ${m.isOwner ? 'Dueño' : m.senderName}: ${m.text}`)
      .join('\n');

    const response = await this.client.models.generateContent({
      model: this.model,
      contents: `Resume en puntos claros y breves (en español) lo más importante de la conversación reciente en el grupo "${groupName}":\n\n${historyBlock}`,
      config: {
        systemInstruction:
          'Eres un asistente que resume conversaciones de grupos de WhatsApp de forma clara, ordenada y concisa.',
        temperature: 0.4
      }
    });

    return response?.text?.trim() || null;
  }
}
