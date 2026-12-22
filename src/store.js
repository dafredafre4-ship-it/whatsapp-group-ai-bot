import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_GROUP_STATE = {
  active: false,
  welcome: false,
  antiLink: false,
  customPrompt: '',
  activatedAt: null
};

export class GroupStore {
  constructor(dataDir = './data', maxHistoryPerGroup = 20) {
    this.dataDir = dataDir;
    this.filePath = path.join(dataDir, 'groups.json');
    this.maxHistoryPerGroup = maxHistoryPerGroup;
    this.groups = new Map();
    this.history = new Map();
    this._load();
  }

  _load() {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        for (const [jid, state] of Object.entries(parsed)) {
          this.groups.set(jid, { ...DEFAULT_GROUP_STATE, ...state });
        }
      }
    } catch (err) {
      console.error('Error cargando groups.json:', err.message);
    }
  }

  _save() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const obj = Object.fromEntries(this.groups.entries());
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(obj, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
  }

  getGroup(groupJid) {
    return this.groups.get(groupJid) || { ...DEFAULT_GROUP_STATE };
  }

  isActive(groupJid) {
    return Boolean(this.groups.get(groupJid)?.active);
  }

  setGroupActive(groupJid, active) {
    const current = this.getGroup(groupJid);
    const updated = {
      ...current,
      active: Boolean(active),
      activatedAt: active ? new Date().toISOString() : current.activatedAt
    };
    this.groups.set(groupJid, updated);
    this._save();
    return updated;
  }

  updateGroupSettings(groupJid, patch) {
    const current = this.getGroup(groupJid);
    const updated = { ...current, ...patch };
    this.groups.set(groupJid, updated);
    this._save();
    return updated;
  }

  listActiveGroups() {
    const active = [];
    for (const [jid, state] of this.groups.entries()) {
      if (state.active) active.push(jid);
    }
    return active;
  }

  addMessageToHistory(groupJid, entry) {
    const list = this.history.get(groupJid) || [];
    list.push({
      senderName: entry.senderName || 'Participante',
      text: entry.text || '',
      isOwner: Boolean(entry.isOwner),
      timestamp: entry.timestamp || Date.now()
    });
    if (list.length > this.maxHistoryPerGroup) {
      list.splice(0, list.length - this.maxHistoryPerGroup);
    }
    this.history.set(groupJid, list);
  }

  getRecentHistory(groupJid, limit = 12) {
    const list = this.history.get(groupJid) || [];
    return list.slice(-limit);
  }
}
