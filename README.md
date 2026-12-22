# 🤖 WhatsApp Group AI Bot

Bot personal de WhatsApp en Node.js (`baileys` + Google Gemini `@google/genai`) diseñado para **gestionar tus grupos** bajo demanda con los comandos `grupo on` / `grupo off` y **responder automáticamente con inteligencia artificial** cada vez que alguien se refiera a ti (responda un mensaje tuyo, te mencione con `@` o te llame por tu nombre/alias).

---

## ✨ Características

- **Control total por grupo (`grupo on` / `grupo off`)**: El bot no interviene en ningún grupo hasta que **tú** (el dueño de la cuenta) envíes `grupo on`. Puedes desactivarlo en cualquier momento con `grupo off`. El estado se guarda en `data/groups.json` entre reinicios.
- **Respuestas automáticas con IA**: En grupos activos, cuando alguien:
  1. **Responde (cita) un mensaje tuyo**
  2. **Te menciona (`@tu_numero`)**
  3. **Te nombra** (si configuras `OWNER_NAME` / `OWNER_ALIASES`)
  
  El bot lee el contexto reciente del grupo y responde de forma natural en tu nombre usando **Gemini AI**.
- **Gestión completa de grupos**:
  - `grupo bienvenida on/off`: Saluda automáticamente a nuevos miembros.
  - `grupo antilink on/off`: Elimina enlaces enviados por participantes que no sean administradores.
  - `grupo abrir` / `grupo cerrar`: Abre o cierra el grupo (solo administradores).
  - `grupo todos [mensaje]`: Menciona a todos los participantes del grupo.
  - `grupo resumen`: Genera un resumen con IA de los últimos mensajes del grupo.
  - `grupo prompt <instrucción>`: Personaliza el comportamiento de la IA para ese grupo específico.
  - `grupo status`: Muestra la configuración actual del grupo.
  - `grupo ayuda`: Lista todos los comandos disponibles.

---

## 🚀 Instalación y uso

### 1. Clonar e instalar dependencias
```bash
git clone https://github.com/dafredafre4-ship-it/whatsapp-group-ai-bot.git
cd whatsapp-group-ai-bot
npm install
```

### 2. Configurar variables de entorno
Copia el archivo de ejemplo y edita tu clave de Gemini:
```bash
cp .env.example .env
```
Obtén una API key gratuita en [Google AI Studio](https://aistudio.google.com/apikey) y colócala en `GEMINI_API_KEY` dentro de `.env`.

### 3. Iniciar el bot y vincular WhatsApp
```bash
npm start
```
Aparecerá un **código QR** en la terminal. Escanéalo desde tu teléfono en:
**WhatsApp → Dispositivos vinculados → Vincular un dispositivo**.

### 4. Usar en tus grupos
Entra a cualquier grupo de WhatsApp donde quieras que el bot trabaje y envía desde tu cuenta:
- `grupo on` → Activa el bot en ese grupo.
- `grupo off` → Desactiva el bot en ese grupo.

---

## 🐳 Ejecutar con Docker (opcional)

```bash
docker build -t whatsapp-group-ai-bot .
docker run -it --env-file .env -v $(pwd)/auth_info:/app/auth_info -v $(pwd)/data:/app/data whatsapp-group-ai-bot
```

---

## 🧪 Pruebas

```bash
npm test
```
