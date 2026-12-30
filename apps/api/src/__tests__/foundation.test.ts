import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  chatDisplayName,
  messagePreviewText,
  normalizeChat,
  normalizeMessage,
  normalizeDoctor,
  normalizeWebhookMessage,
} from '../wacli/normalize.js';
import { ModeManager } from '../wacli/mode.js';
import { openDatabaseAt } from '../db/index.js';
import { isDiskLoggingEnabled, LOG_RETENTION_DAYS, parseLogLevel, RunLogger } from '../logger.js';
import type { RawChat, RawMessage, UnifiedMessage } from '../types.js';

describe('Normalize utilities', () => {
  it('normalizes raw chats with various kinds and formats', () => {
    const rawDm: RawChat = {
      jid: '15551234567@s.whatsapp.net',
      name: 'Alice',
      last_message_ts: '2026-08-31T01:00:00Z',
      archived: false,
      pinned: true,
      muted_until: 0,
      unread: true,
      unread_count: 3,
    };

    const chat = normalizeChat(rawDm);
    expect(chat.jid).toBe('15551234567@s.whatsapp.net');
    expect(chat.kind).toBe('dm');
    expect(chat.name).toBe('Alice');
    expect(chat.pinned).toBe(true);
    expect(chat.unread).toBe(true);
    expect(chat.unreadCount).toBe(3);

    const rawGroup: RawChat = {
      jid: '120363000000000000@g.us',
      name: 'Test Group',
    };
    expect(normalizeChat(rawGroup).kind).toBe('group');
  });

  it('names an unnamed group without passing its group id off as a name', () => {
    // A left group keeps its chat row but never comes back from `groups
    // refresh`, so nothing local knows what it was called. The 18-digit id is
    // not a name, and shown as one it reads like a phone number.
    const unnamedGroup = normalizeChat({ jid: '120363111111111111@g.us', name: '' });
    expect(unnamedGroup.name).toBe('Group 111111');
    expect(unnamedGroup.kind).toBe('group');

    // A DM's local part *is* the phone number, so that fallback stays.
    expect(normalizeChat({ jid: '15551234567@s.whatsapp.net', name: '' }).name).toBe('15551234567');

    // A real name always wins, whitespace-only never does.
    expect(chatDisplayName('120363111111111111@g.us', 'Ops Team')).toBe('Ops Team');
    expect(chatDisplayName('120363111111111111@g.us', '   ')).toBe('Group 111111');
    expect(chatDisplayName('120363111111111111@g.us', null)).toBe('Group 111111');
    expect(chatDisplayName('@g.us')).toBe('Unnamed group');
    // wacli's last resort for a chat it cannot name is the JID itself.
    expect(chatDisplayName('120363111111111111@g.us', '120363111111111111@g.us')).toBe('Group 111111');
  });

  it('normalizes raw messages', () => {
    const rawMsg: RawMessage = {
      ChatJID: '15551234567@s.whatsapp.net',
      ChatName: 'Alice',
      MsgID: 'MSG-1234',
      SenderJID: '15551234567@s.whatsapp.net',
      SenderName: 'Alice',
      Timestamp: '2026-08-31T12:00:00Z',
      FromMe: false,
      Text: 'Hello world',
      DisplayText: 'Hello world',
      IsForwarded: true,
      Starred: true,
    };

    const msg = normalizeMessage(rawMsg);
    expect(msg.chatJid).toBe('15551234567@s.whatsapp.net');
    expect(msg.msgId).toBe('MSG-1234');
    expect(msg.fromMe).toBe(false);
    expect(msg.text).toBe('Hello world');
    expect(msg.isForwarded).toBe(true);
    expect(msg.starred).toBe(true);
  });

  it('derives ticks for outgoing messages from the receipts wacli stored', () => {
    const sent = (over: Partial<RawMessage>): RawMessage => ({
      ChatJID: '15551234567@s.whatsapp.net',
      MsgID: 'MSG-OUT',
      Timestamp: '2026-08-31T12:00:00Z',
      FromMe: true,
      Text: 'On its way',
      ...over,
    });

    expect(normalizeMessage(sent({ DeliveredTo: 1, ReadBy: 1 }))).toMatchObject({
      deliveryStatus: 'read',
      deliveredTo: 1,
      readBy: 1,
    });
    expect(normalizeMessage(sent({ DeliveredTo: 4, ReadBy: 0 })).deliveryStatus).toBe('delivered');
    // Nothing reported is still sent, not undelivered.
    expect(normalizeMessage(sent({ DeliveredTo: 0, ReadBy: 0 })).deliveryStatus).toBe('sent');
    // An older wacli keeps no counts, and nothing is claimed.
    const unknown = normalizeMessage(sent({}));
    expect(unknown.deliveryStatus).toBeUndefined();
    expect(unknown).not.toHaveProperty('deliveredTo');
    // Receipts say nothing about a message somebody else sent.
    expect(
      normalizeMessage(sent({ FromMe: false, DeliveredTo: 1, ReadBy: 1 })).deliveryStatus
    ).toBeUndefined();
  });

  it('carries the message a reply quotes', () => {
    const reply = normalizeMessage({
      ChatJID: '15551234567@s.whatsapp.net',
      MsgID: 'MSG-REPLY',
      Timestamp: '2026-08-31T12:00:00Z',
      Text: 'Agreed',
      quoted_msg_id: 'MSG-QUOTED',
      quoted_sender_jid: '15550100001@s.whatsapp.net',
    });
    expect(reply.quotedMsgId).toBe('MSG-QUOTED');
    expect(reply.quotedSenderJid).toBe('15550100001@s.whatsapp.net');

    const plain = normalizeMessage({ MsgID: 'MSG-PLAIN', quoted_msg_id: '' });
    expect(plain.quotedMsgId).toBeNull();
    expect(plain.quotedSenderJid).toBeNull();
  });

  it('takes the quote wacli folds into a reply\'s display text back out', () => {
    const reply = (over: Partial<RawMessage>): RawMessage => ({
      ChatJID: '15551234567@s.whatsapp.net',
      MsgID: 'MSG-REPLY',
      Timestamp: '2026-08-31T12:00:00Z',
      quoted_msg_id: 'MSG-QUOTED',
      ...over,
    });

    const text = normalizeMessage(
      reply({ Text: 'Agreed', DisplayText: '> Shall we meet at noon?\nAgreed' })
    );
    expect(text.displayText).toBe('Agreed');
    expect(text.quotedText).toBe('Shall we meet at noon?');

    // The quoted part can run over lines; the body is found from the end.
    const multiline = normalizeMessage(
      reply({ Text: 'Both work', DisplayText: '> Tuesday\nor Wednesday?\nBoth work' })
    );
    expect(multiline.displayText).toBe('Both work');
    expect(multiline.quotedText).toBe('Tuesday\nor Wednesday?');

    // Media has no text of its own, and wacli describes it in one line.
    const media = normalizeMessage(
      reply({ Text: '', MediaType: 'image', DisplayText: '> Send me a photo\n[Image]' })
    );
    expect(media.displayText).toBe('[Image]');
    expect(media.quotedText).toBe('Send me a photo');

    // "message" is wacli admitting it never saw the quote.
    expect(
      normalizeMessage(reply({ Text: 'Yes', DisplayText: '> message\nYes' })).quotedText
    ).toBeNull();

    // A body that merely starts with "> " is not a reply, and keeps it.
    const quoting = normalizeMessage({
      MsgID: 'MSG-PLAIN',
      Text: '> not a reply',
      DisplayText: '> not a reply',
    });
    expect(quoting.displayText).toBe('> not a reply');
    expect(quoting.quotedText).toBeNull();
  });

  it('normalizes webhook messages', () => {
    const rawWh = {
      Chat: '15551234567@s.whatsapp.net',
      ID: 'WH-999',
      Timestamp: '2026-08-31T12:05:00Z',
      FromMe: true,
      Text: 'Sent from phone',
      ChatName: 'Alice',
    };

    const msg = normalizeWebhookMessage(rawWh);
    expect(msg.chatJid).toBe('15551234567@s.whatsapp.net');
    expect(msg.msgId).toBe('WH-999');
    expect(msg.fromMe).toBe(true);
    expect(msg.text).toBe('Sent from phone');
  });

  it('reads the sender, attachment and reaction from the fields wacli puts in a live event', () => {
    const event = {
      Chat: '15550100001@s.whatsapp.net',
      ID: 'WH-1',
      SenderJID: '15550100001@s.whatsapp.net',
      Timestamp: '2026-12-25T12:05:00Z',
      FromMe: false,
      PushName: 'Ada',
      Media: null,
      ReactionToID: '',
      ReactionEmoji: '',
    };
    expect(normalizeWebhookMessage({ ...event, Text: 'hi' })).toMatchObject({
      senderName: 'Ada',
      mediaType: null,
      reactionToId: null,
    });

    const Media = { Type: 'image', Caption: 'the view', Filename: '', MimeType: 'image/jpeg' };
    expect(normalizeWebhookMessage({ ...event, Media })).toMatchObject({
      mediaType: 'image',
      mediaCaption: 'the view',
      filename: null,
      mimeType: 'image/jpeg',
    });

    expect(
      normalizeWebhookMessage({ ...event, ReactionToID: 'WH-0', ReactionEmoji: '👍' })
    ).toMatchObject({ reactionToId: 'WH-0', reactionEmoji: '👍' });
  });

  it('carries wacli 0.29’s HD link from a stored message and a webhook', () => {
    const hd = normalizeMessage({
      MsgID: 'HD-1',
      MediaType: 'image',
      ParentMsgID: 'SD-1',
      AssociationType: 'HD_IMAGE_DUAL_UPLOAD',
    });
    expect(hd.hdParentMsgId).toBe('SD-1');

    const live = normalizeWebhookMessage({
      Chat: '15551234567@s.whatsapp.net',
      ID: 'HD-2',
      Timestamp: '2026-12-21T12:05:00Z',
      FromMe: false,
      MediaType: 'video',
      ParentMsgID: 'SD-2',
    });
    expect(live.hdParentMsgId).toBe('SD-2');

    // An older wacli, or a message that is not an HD copy, carries no key at all.
    expect(normalizeMessage({ MsgID: 'PLAIN', MediaType: 'image' })).not.toHaveProperty('hdParentMsgId');
    expect(normalizeMessage({ MsgID: 'BLANK', ParentMsgID: '  ' })).not.toHaveProperty('hdParentMsgId');
  });

  it('normalizes doctor output', () => {
    const rawDoc = {
      store_dir: '/home/user/.wacli',
      lock_held: false,
      authenticated: true,
      linked_jid: '15551234567@s.whatsapp.net',
      connected: true,
      connection_state: 'connected',
      fts_enabled: true,
      store: {
        messages: 500,
        chats: 20,
        contacts: 15,
        groups: 5,
        last_sync_at: '2026-08-31T10:00:00Z',
        last_activity_at: '2026-08-31T10:01:00Z',
      },
    };

    const doc = normalizeDoctor(rawDoc);
    expect(doc.storeDir).toBe('/home/user/.wacli');
    expect(doc.authenticated).toBe(true);
    expect(doc.connected).toBe(true);
    expect(doc.store.messages).toBe(500);
    expect(doc.store.chats).toBe(20);
  });
});

describe('ModeManager', () => {
  let tmpSettingsPath: string;

  beforeEach(() => {
    tmpSettingsPath = path.join(os.tmpdir(), `wacli-test-settings-${Date.now()}-${Math.random().toString(36).slice(2)}.db`);
  });

  afterEach(() => {
    if (fs.existsSync(tmpSettingsPath)) {
      fs.unlinkSync(tmpSettingsPath);
    }
  });

  it('defaults to readOnly = true on first run (no settings file yet)', () => {
    const mm = new ModeManager(tmpSettingsPath);
    expect(mm.isReadOnly()).toBe(true);
  });

  it('persists and updates readOnly state', () => {
    const mm = new ModeManager(tmpSettingsPath);
    expect(mm.isReadOnly()).toBe(true);

    mm.setReadOnly(false);
    expect(mm.isReadOnly()).toBe(false);

    // Reload from disk
    const mm2 = new ModeManager(tmpSettingsPath);
    expect(mm2.isReadOnly()).toBe(false);
  });

  it('keeps the operator in write mode across restarts once they unlock', () => {
    const first = new ModeManager(tmpSettingsPath);
    first.setReadOnly(false);

    // Safe mode is a first-run default only; it must never be re-imposed.
    for (let restart = 0; restart < 3; restart++) {
      expect(new ModeManager(tmpSettingsPath).isReadOnly()).toBe(false);
    }
  });

  it('does not let an unrelated settings save erase the stored mode', () => {
    const mm = new ModeManager(tmpSettingsPath);
    mm.setReadOnly(false);

    // A partial update: only storeDir set, the rest left undefined.
    mm.updateSettings({ storeDir: '/tmp/store', account: undefined, readOnly: undefined });

    expect(mm.isReadOnly()).toBe(false);
    expect(new ModeManager(tmpSettingsPath).isReadOnly()).toBe(false);

    // Read back out of the table rather than through the manager, so a cache
    // that never wrote would still fail this.
    const stored = Object.fromEntries(
      (
        openDatabaseAt(tmpSettingsPath).prepare('SELECT key, value FROM settings').all() as Array<{
          key: string;
          value: string;
        }>
      ).map((row) => [row.key, JSON.parse(row.value)])
    );
    expect(stored.readOnly).toBe(false);
    expect(stored.storeDir).toBe('/tmp/store');
  });
});

describe('RunLogger', () => {
  let tmpLogsDir: string;
  const previousLog = process.env.LOG;

  beforeEach(() => {
    tmpLogsDir = path.join(os.tmpdir(), `wacli-test-logs-${Date.now()}`);
    delete process.env.LOG;
  });

  afterEach(() => {
    vi.useRealTimers();
    if (previousLog === undefined) delete process.env.LOG;
    else process.env.LOG = previousLog;
    if (fs.existsSync(tmpLogsDir)) {
      fs.rmSync(tmpLogsDir, { recursive: true, force: true });
    }
  });

  /** Names a run log the way RunLogger does, for a chosen start time. */
  const runLogName = (iso: string) => `run-${iso.replace(/[:.]/g, '-')}.log`;
  const seed = (name: string) => {
    fs.mkdirSync(tmpLogsDir, { recursive: true });
    fs.writeFileSync(path.join(tmpLogsDir, name), 'previous run');
    return path.join(tmpLogsDir, name);
  };

  it('does not write a run log to disk unless LOG=1 or file logging is enabled', () => {
    const defaultDir = path.join(tmpLogsDir, 'default');
    const logger = new RunLogger(defaultDir, { console: false });
    logger.info('process', 'console only');

    expect(logger.getFilePath()).toBeNull();
    expect(fs.existsSync(defaultDir)).toBe(false);
  });

  it('keeps run logs beside the database, readable by the owner only', () => {
    // Not `../logs` from the code: for a global install that is inside
    // node_modules, which the next upgrade wipes.
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'wacli-test-home-'));
    vi.spyOn(os, 'homedir').mockReturnValue(home);
    try {
      const logger = new RunLogger(undefined, { file: true, console: false });
      const filePath = logger.getFilePath()!;
      const dir = path.join(home, '.wacli-mission-control', 'logs');

      expect(path.dirname(filePath)).toBe(dir);
      expect(fs.statSync(dir).mode & 0o777).toBe(0o700);
      expect(fs.statSync(filePath).mode & 0o777).toBe(0o600);
    } finally {
      vi.mocked(os.homedir).mockRestore();
      fs.rmSync(home, { recursive: true, force: true });
    }
  });

  it('writes a run log to disk when LOG=1', () => {
    process.env.LOG = '1';
    const logger = new RunLogger(tmpLogsDir, { console: false });
    logger.info('process', 'disk enabled');

    const filePath = logger.getFilePath();
    expect(filePath).not.toBeNull();
    expect(fs.readFileSync(filePath!, 'utf8')).toContain('[INFO] [process] disk enabled');
  });

  it('creates log file and writes structured lines', async () => {
    const logger = new RunLogger(tmpLogsDir, { file: true });
    logger.info('process', 'Process started');
    logger.warn('api', 'Rate limit near');
    logger.error('send', 'Send failed');
    logger.close();

    const filePath = logger.getFilePath();
    expect(fs.existsSync(filePath)).toBe(true);

    const contents = fs.readFileSync(filePath, 'utf8');
    expect(contents).toContain('[INFO] [process] Process started');
    expect(contents).toContain('[WARN] [api] Rate limit near');
    expect(contents).toContain('[ERROR] [send] Send failed');
  });

  it(`deletes run logs older than ${LOG_RETENTION_DAYS} days and keeps newer ones`, () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00.000Z'));

    const stale = seed(runLogName('2026-06-11T12:00:00.000Z')); // 4 days old
    const fresh = seed(runLogName('2026-06-13T12:00:00.000Z')); // 2 days old

    new RunLogger(tmpLogsDir, { file: true });

    expect(fs.existsSync(stale)).toBe(false);
    expect(fs.existsSync(fresh)).toBe(true);
  });

  it('keeps a log that is exactly at the retention boundary', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00.000Z'));

    const boundary = seed(runLogName('2026-06-12T12:00:00.000Z')); // exactly 3 days

    new RunLogger(tmpLogsDir, { file: true });

    expect(fs.existsSync(boundary)).toBe(true);
  });

  it('only removes files it wrote itself', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00.000Z'));

    // The logs directory is caller-supplied, so anything not matching the name
    // this logger writes is none of its business, however old it looks.
    const bystanders = [
      seed('notes.txt'),
      seed('run-2020-01-01.log'),
      seed('run-nonsense.log'),
      seed('wacli.db'),
      seed('run-2020-01-01T00-00-00-000Z.log.bak'),
    ];

    new RunLogger(tmpLogsDir, { file: true });

    for (const file of bystanders) {
      expect(fs.existsSync(file)).toBe(true);
    }
  });

  it('never deletes the log the current run is writing to', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00.000Z'));
    const first = new RunLogger(tmpLogsDir, { file: true });

    // A later run, far enough ahead that the earlier log has expired.
    vi.setSystemTime(new Date('2026-06-24T12:00:00.000Z'));
    const second = new RunLogger(tmpLogsDir, { file: true });
    second.info('process', 'still running');

    expect(fs.existsSync(first.getFilePath()!)).toBe(false);
    expect(fs.existsSync(second.getFilePath()!)).toBe(true);
    expect(fs.readFileSync(second.getFilePath()!, 'utf8')).toContain('still running');
  });

  it('records the prune in the new run log', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00.000Z'));

    seed(runLogName('2026-06-01T09:00:00.000Z'));
    seed(runLogName('2026-06-02T09:00:00.000Z'));

    const logger = new RunLogger(tmpLogsDir, { file: true });

    expect(fs.readFileSync(logger.getFilePath()!, 'utf8')).toContain(
      `Pruned 2 run logs older than ${LOG_RETENTION_DAYS} days`
    );
  });

  it('starts a run normally when the logs directory cannot be read', () => {
    const readdir = vi.spyOn(fs, 'readdirSync').mockImplementation(() => {
      throw new Error('EACCES: permission denied');
    });

    try {
      const logger = new RunLogger(tmpLogsDir, { file: true });
      logger.info('process', 'started anyway');
      expect(fs.readFileSync(logger.getFilePath()!, 'utf8')).toContain('started anyway');
    } finally {
      readdir.mockRestore();
    }
  });

  it('skips retention pruning when disk logging is off', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00.000Z'));

    const stale = seed(runLogName('2026-06-01T12:00:00.000Z'));
    new RunLogger(tmpLogsDir, { file: false, console: false });

    expect(fs.existsSync(stale)).toBe(true);
  });
});

describe('RunLogger structured output', () => {
  let tmpLogsDir: string;

  beforeEach(() => {
    tmpLogsDir = path.join(os.tmpdir(), `wacli-test-fields-${Date.now()}-${Math.random()}`);
  });

  afterEach(() => {
    if (fs.existsSync(tmpLogsDir)) {
      fs.rmSync(tmpLogsDir, { recursive: true, force: true });
    }
  });

  /** Console output is noise under test; every case here reads the file. */
  const make = (level?: 'DEBUG' | 'INFO' | 'WARN' | 'ERROR') =>
    new RunLogger(tmpLogsDir, { console: false, color: false, level, file: true });

  const read = (logger: RunLogger) => fs.readFileSync(logger.getFilePath()!, 'utf8');

  it('renders fields as key=value alongside the message', () => {
    const logger = make();
    logger.info('api', 'Chat list served', { chats: 100, covered: 98 });

    expect(read(logger)).toContain('[INFO] [api] Chat list served chats=100 covered=98');
  });

  it('quotes values that would otherwise blur into the next field', () => {
    const logger = make();
    logger.info('media', 'Media unavailable', { reason: 'expired on whatsapp', id: 'AC85DD9A' });

    const contents = read(logger);
    expect(contents).toContain('reason="expired on whatsapp"');
    // A plain token stays bare, so the common case reads like prose.
    expect(contents).toContain('id=AC85DD9A');
  });

  it('omits fields that are undefined rather than logging the word', () => {
    const logger = make();
    logger.info('send', 'Dispatching text', { to: '1555@s.whatsapp.net', replyTo: undefined });

    const contents = read(logger);
    expect(contents).toContain('to=1555@s.whatsapp.net');
    expect(contents).not.toContain('replyTo');
  });

  it('drops lines below the configured level', () => {
    const logger = make('INFO');
    logger.debug('api', 'wacli command completed', { cmd: 'chats list' });

    expect(read(logger)).not.toContain('wacli command completed');
  });

  it('emits debug lines once the level allows them', () => {
    const logger = make('DEBUG');
    logger.debug('api', 'wacli command completed', { cmd: 'chats list', durationMs: 41 });

    expect(read(logger)).toContain('[DEBUG] [api] wacli command completed cmd="chats list" durationMs=41');
  });

  it('records an error with its message and a stack', () => {
    const logger = make();
    logger.error('api', 'Unhandled API error', { err: new TypeError('chat is not iterable') });

    const contents = read(logger);
    expect(contents).toContain('err="TypeError: chat is not iterable"');
    // The frames follow the line, indented, so one event still reads as one entry.
    expect(contents).toMatch(/\n {4}at /);
  });

  it('collapses a repeated line into a count instead of copying it', () => {
    const logger = make();

    // A thread of expired attachments reports the same failure per message.
    for (let i = 0; i < 25; i++) {
      logger.warn('media', 'Media unavailable', { id: `MSG-${i}` });
    }
    logger.info('api', 'Chat list served');

    const contents = read(logger);
    // The line itself, plus one tally naming it — not 25 near-identical rows.
    expect(contents.match(/Media unavailable/g)).toHaveLength(2);
    expect(contents).toContain('[WARN] [media] Media unavailable (repeated 24x more)');
  });

  it('flushes a pending repeat count on close', () => {
    const logger = make();
    logger.warn('ws', 'Failed to send to client');
    logger.warn('ws', 'Failed to send to client');
    logger.close();

    expect(read(logger)).toContain('Failed to send to client (repeated 1x more)');
  });

  it('keeps every copy of a routine line, whose fields are the point', () => {
    const logger = make();

    // Two polls of the same endpoint are distinct events: collapsing them would
    // throw away the status and duration that make the line worth having.
    logger.info('http', 'GET /api/chats', { status: 200, durationMs: 203 });
    logger.info('http', 'GET /api/chats', { status: 304, durationMs: 47 });

    const contents = read(logger);
    expect(contents).toContain('status=200 durationMs=203');
    expect(contents).toContain('status=304 durationMs=47');
    expect(contents).not.toContain('repeated');
  });

  it('puts the elapsed time on the line when work is timed', () => {
    const logger = make();
    const done = logger.time('api', 'Chat preview scan');
    const durationMs = done({ chatsCovered: 100 });

    expect(durationMs).toBeGreaterThanOrEqual(0);
    expect(read(logger)).toMatch(/Chat preview scan chatsCovered=100 durationMs=\d+/);
  });
});

describe('RunLogger terminal level', () => {
  let tmpLogsDir: string;
  let printed: string;

  beforeEach(() => {
    tmpLogsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wacli-test-console-'));
    printed = '';
    const capture = (chunk: unknown) => {
      printed += String(chunk);
      return true;
    };
    vi.spyOn(process.stdout, 'write').mockImplementation(capture);
    vi.spyOn(process.stderr, 'write').mockImplementation(capture);
  });

  afterEach(() => {
    vi.mocked(process.stdout.write).mockRestore();
    vi.mocked(process.stderr.write).mockRestore();
    vi.unstubAllEnvs();
    fs.rmSync(tmpLogsDir, { recursive: true, force: true });
  });

  const logEach = () => {
    const logger = new RunLogger(tmpLogsDir, { console: true, color: false, file: true });
    logger.info('api', 'routine line');
    logger.warn('api', 'warning line');
    logger.error('api', 'error line');
    return fs.readFileSync(logger.getFilePath()!, 'utf8');
  };

  it('prints only WARN and up by default, while the run log keeps INFO', () => {
    vi.stubEnv('LOG_LEVEL', undefined);
    const file = logEach();

    expect(printed).not.toContain('INFO');
    expect(printed).toContain('warning line');
    expect(printed).toContain('error line');
    expect(file).toContain('routine line');
  });

  it('prints routine lines again when LOG_LEVEL asks for them', () => {
    vi.stubEnv('LOG_LEVEL', 'INFO');
    logEach();

    expect(printed).toContain('routine line');
  });
});

describe('parseLogLevel', () => {
  it('accepts a level in any casing', () => {
    expect(parseLogLevel('debug')).toBe('DEBUG');
    expect(parseLogLevel(' Warn ')).toBe('WARN');
  });

  it('falls back rather than silencing the log on a typo', () => {
    expect(parseLogLevel('verbose')).toBe('INFO');
    expect(parseLogLevel(undefined)).toBe('INFO');
  });
});

describe('isDiskLoggingEnabled', () => {
  it('is off unless LOG is exactly 1', () => {
    expect(isDiskLoggingEnabled(undefined)).toBe(false);
    expect(isDiskLoggingEnabled('0')).toBe(false);
    expect(isDiskLoggingEnabled('true')).toBe(false);
    expect(isDiskLoggingEnabled('1')).toBe(true);
  });
});

describe('messagePreviewText of an event (wacli 0.31+)', () => {
  const preview = (text: string) => messagePreviewText(normalizeMessage({ Text: text, DisplayText: text }));

  it('names the event, and leaves lookalikes alone', () => {
    expect(preview('[Event] Engine demo\nStart 2026-12-28T17:00:00Z\nExample Hall')).toBe('\u{1F4C5} Engine demo');
    expect(preview('[Canceled event]\nStart 2026-12-28T17:00:00Z')).toBe('\u{1F4C5} Event');
    expect(preview('[Event] is what I typed')).toBe('[Event] is what I typed');
  });
});

describe('messagePreviewText', () => {
  const base = (over: Partial<UnifiedMessage> = {}): UnifiedMessage => ({
    ...normalizeMessage({ ChatJID: '15551234567@s.whatsapp.net', MsgID: 'MSG-1' }),
    ...over,
  });

  it('uses the message body when there is one', () => {
    expect(messagePreviewText(base({ displayText: 'see you at 6' }))).toBe('see you at 6');
  });

  it('describes media, which carries no body text of its own', () => {
    expect(messagePreviewText(base({ mediaType: 'image' }))).toContain('Photo');
    expect(messagePreviewText(base({ mediaType: 'video' }))).toContain('Video');
    expect(messagePreviewText(base({ mediaType: 'audio' }))).toContain('Voice message');
    expect(messagePreviewText(base({ mediaType: 'sticker' }))).toBe('Sticker');
    expect(messagePreviewText(base({ mediaType: 'document', filename: 'invoice.pdf' }))).toContain(
      'invoice.pdf'
    );
  });

  it('prefers a caption over the generic media label', () => {
    expect(messagePreviewText(base({ mediaType: 'image', mediaCaption: 'the new sign' }))).toContain(
      'the new sign'
    );
  });

  it('reports a deleted message rather than showing it blank', () => {
    expect(messagePreviewText(base({ revoked: true, text: 'oops' }))).toBe(
      'This message was deleted.'
    );
  });

  it('returns an empty string when there is genuinely nothing to show', () => {
    expect(messagePreviewText(base())).toBe('');
  });
});
