import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { handleOwnerCommand, parseGroupCommand } from '../src/commands.js';
import {
  buildOwnerIdentifiers,
  extractTextContent,
  isOwnerSender,
  isReferringToOwner,
  normalizeJid
} from '../src/jid.js';
import { GroupStore } from '../src/store.js';

test('normalizeJid strips device suffix and normalizes @c.us', () => {
  assert.equal(normalizeJid('584121234567:14@s.whatsapp.net'), '584121234567@s.whatsapp.net');
  assert.equal(normalizeJid('584121234567@c.us'), '584121234567@s.whatsapp.net');
  assert.equal(normalizeJid('123456789:2@lid'), '123456789@lid');
  assert.equal(normalizeJid('120363000000000000@g.us'), '120363000000000000@g.us');
});

test('isOwnerSender detects fromMe and configured owner numbers/LIDs', () => {
  const ownerIds = buildOwnerIdentifiers(
    { id: '584121234567:1@s.whatsapp.net', lid: '99887766@lid' },
    ['584149998877']
  );

  assert.equal(isOwnerSender({ key: { fromMe: true } }, ownerIds), true);
  assert.equal(
    isOwnerSender({ key: { fromMe: false, participant: '584121234567:4@s.whatsapp.net' } }, ownerIds),
    true
  );
  assert.equal(
    isOwnerSender({ key: { fromMe: false, participant: '99887766@lid' } }, ownerIds),
    true
  );
  assert.equal(
    isOwnerSender({ key: { fromMe: false, participant: '584149998877@s.whatsapp.net' } }, ownerIds),
    true
  );
  assert.equal(
    isOwnerSender({ key: { fromMe: false, participant: '584160000000@s.whatsapp.net' } }, ownerIds),
    false
  );
});

test('isReferringToOwner detects reply to owner message', () => {
  const ownerIds = buildOwnerIdentifiers({ id: '584121234567:1@s.whatsapp.net' });
  const msg = {
    message: {
      extendedTextMessage: {
        text: '¿A qué hora llegas?',
        contextInfo: {
          participant: '584121234567:2@s.whatsapp.net',
          quotedMessage: { conversation: 'Voy saliendo para allá' }
        }
      }
    }
  };

  const result = isReferringToOwner({
    msg,
    text: extractTextContent(msg.message),
    ownerIds,
    ownerAliases: ['david']
  });

  assert.equal(result.matched, true);
  assert.equal(result.reason, 'reply');
  assert.equal(result.quotedText, 'Voy saliendo para allá');
});

test('isReferringToOwner detects @mention and text alias', () => {
  const ownerIds = buildOwnerIdentifiers({
    id: '584121234567:1@s.whatsapp.net',
    lid: '11223344@lid'
  });

  const mentionMsg = {
    message: {
      extendedTextMessage: {
        text: 'Oye @584121234567 revisa esto',
        contextInfo: {
          mentionedJid: ['11223344@lid']
        }
      }
    }
  };

  const mentionResult = isReferringToOwner({
    msg: mentionMsg,
    text: extractTextContent(mentionMsg.message),
    ownerIds,
    ownerAliases: []
  });
  assert.equal(mentionResult.matched, true);
  assert.equal(mentionResult.reason, 'mention');

  const aliasMsg = { message: { conversation: 'David, ¿puedes aprobar el diseño?' } };
  const aliasResult = isReferringToOwner({
    msg: aliasMsg,
    text: extractTextContent(aliasMsg.message),
    ownerIds,
    ownerAliases: ['david']
  });
  assert.equal(aliasResult.matched, true);
  assert.equal(aliasResult.reason, 'alias');

  const unrelatedMsg = { message: { conversation: 'Hola grupo, ¿qué tal?' } };
  const unrelatedResult = isReferringToOwner({
    msg: unrelatedMsg,
    text: extractTextContent(unrelatedMsg.message),
    ownerIds,
    ownerAliases: ['david']
  });
  assert.equal(unrelatedResult.matched, false);
});

test('parseGroupCommand parses grupo on/off and subcommands', () => {
  assert.deepEqual(parseGroupCommand('grupo on'), { command: 'on', arg: '' });
  assert.deepEqual(parseGroupCommand('  GRUPO OFF  '), { command: 'off', arg: '' });
  assert.deepEqual(parseGroupCommand('grupo bienvenida on'), { command: 'bienvenida', arg: 'on' });
  assert.deepEqual(parseGroupCommand('grupo prompt Responde formalmente'), {
    command: 'prompt',
    arg: 'Responde formalmente'
  });
  assert.equal(parseGroupCommand('hola grupo on'), null);
});

test('GroupStore persists active state and handles grupo on / grupo off commands', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bot-test-'));
  try {
    const store = new GroupStore(tmpDir);
    const groupJid = '120363123456789012@g.us';
    const replies = [];
    const sendReply = async (jid, text) => replies.push({ jid, text });
    const aiClient = { isConfigured: () => true };

    assert.equal(store.isActive(groupJid), false);

    await handleOwnerCommand({
      sock: {},
      msg: { key: { remoteJid: groupJid, fromMe: true } },
      remoteJid: groupJid,
      text: 'grupo on',
      store,
      aiClient,
      sendReply
    });

    assert.equal(store.isActive(groupJid), true);
    assert.match(replies[0].text, /activado/i);

    // Reload from disk to verify persistence
    const reloadedStore = new GroupStore(tmpDir);
    assert.equal(reloadedStore.isActive(groupJid), true);

    await handleOwnerCommand({
      sock: {},
      msg: { key: { remoteJid: groupJid, fromMe: true } },
      remoteJid: groupJid,
      text: 'grupo off',
      store: reloadedStore,
      aiClient,
      sendReply
    });

    assert.equal(reloadedStore.isActive(groupJid), false);
    assert.match(replies[1].text, /desactivado/i);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
