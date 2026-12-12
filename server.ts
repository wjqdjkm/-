import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import {
  deterministicNick,
  INTERESTS,
  MAX_MESSAGE_LENGTH,
  MAX_NICKNAME_LENGTH,
  MAX_REPORT_DETAIL_LENGTH,
  MAX_SELECTED_INTERESTS,
  ALLOWED_REACTIONS,
  RANDOM_FALLBACK_SECONDS,
  REPORT_REASONS,
  type ClientEvent,
  type OnlineStats,
  type RoomEndReason,
  type ServerEvent,
  type WireChatMessage,
} from './shared/protocol.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const HEARTBEAT_MS = 25_000;
const DISCONNECT_GRACE_MS = 20_000;
const SKIP_COOLDOWN_MS = 20_000;

const VALID_INTERESTS = new Set<string>(INTERESTS);
const VALID_REACTIONS = new Set<string>(ALLOWED_REACTIONS);
const VALID_REPORT_REASONS = new Set<string>(REPORT_REASONS);

interface ClientRecord {
  id: string;
  nick: string;
  ws: WebSocket | null;
  isAlive: boolean;
  state: 'idle' | 'waiting' | 'in_room';
  interests: string[];
  forceRandom: boolean;
  queueJoinedAt: number | null;
  roomId: string | null;
  blockedIds: Set<string>;
  skippedUntil: Map<string, number>;
  disconnectTimer: ReturnType<typeof setTimeout> | null;
  msgTimestamps: number[];
}

interface ChatRoom {
  id: string;
  memberIds: [string, string];
  shared: string[];
  matchedAt: number;
  messages: Map<string, WireChatMessage>;
}

const clients = new Map<string, ClientRecord>();
const waitingQueue: string[] = [];
const rooms = new Map<string, ChatRoom>();

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\r\n/g, '\n').trim().slice(0, maxLen);
}

function sanitizeClientId(raw: unknown): string {
  if (typeof raw === 'string') {
    const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (cleaned.length >= 6 && cleaned.length <= 64) return cleaned;
  }
  return crypto.randomUUID();
}

function sanitizeInterests(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && VALID_INTERESTS.has(item) && !out.includes(item)) {
      out.push(item);
      if (out.length >= MAX_SELECTED_INTERESTS) break;
    }
  }
  return out;
}

function getOrCreateClient(clientId: string): ClientRecord {
  let rec = clients.get(clientId);
  if (!rec) {
    rec = {
      id: clientId,
      nick: deterministicNick(clientId),
      ws: null,
      isAlive: true,
      state: 'idle',
      interests: [],
      forceRandom: false,
      queueJoinedAt: null,
      roomId: null,
      blockedIds: new Set(),
      skippedUntil: new Map(),
      disconnectTimer: null,
      msgTimestamps: [],
    };
    clients.set(clientId, rec);
  }
  return rec;
}

function send(ws: WebSocket | null, event: ServerEvent): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(event));
  } catch {
    // Ignore write failure on closing socket
  }
}

function sendTo(clientId: string, event: ServerEvent): void {
  const c = clients.get(clientId);
  if (c?.ws) send(c.ws, event);
}

function computeStats(): OnlineStats {
  let online = 0;
  for (const c of clients.values()) {
    if (c.ws && c.ws.readyState === WebSocket.OPEN) online += 1;
  }
  return {
    count: online,
    waiting: waitingQueue.length,
    activeRooms: rooms.size,
  };
}

let onlineBroadcastQueued = false;
function scheduleOnlineBroadcast(): void {
  if (onlineBroadcastQueued) return;
  onlineBroadcastQueued = true;
  queueMicrotask(() => {
    onlineBroadcastQueued = false;
    const stats = computeStats();
    const payload = JSON.stringify({ type: 'online', stats } satisfies ServerEvent);
    for (const c of clients.values()) {
      if (c.ws && c.ws.readyState === WebSocket.OPEN) {
        try {
          c.ws.send(payload);
        } catch {
          // Ignore
        }
      }
    }
  });
}

function checkRate(list: number[], maxCount: number, windowMs: number): boolean {
  const now = Date.now();
  while (list.length > 0 && now - list[0] > windowMs) list.shift();
  if (list.length >= maxCount) return false;
  list.push(now);
  return true;
}

function removeFromQueue(clientId: string): boolean {
  const idx = waitingQueue.indexOf(clientId);
  if (idx !== -1) {
    waitingQueue.splice(idx, 1);
    return true;
  }
  return false;
}

function sharedInterests(a: ClientRecord, b: ClientRecord): string[] {
  return a.interests.filter((t) => b.interests.includes(t));
}

function canPair(a: ClientRecord, b: ClientRecord, now: number): boolean {
  if (a.id === b.id) return false;
  if (a.state !== 'waiting' || b.state !== 'waiting') return false;
  if (!a.ws || a.ws.readyState !== WebSocket.OPEN) return false;
  if (!b.ws || b.ws.readyState !== WebSocket.OPEN) return false;
  if (a.blockedIds.has(b.id) || b.blockedIds.has(a.id)) return false;
  if ((a.skippedUntil.get(b.id) ?? 0) > now) return false;
  if ((b.skippedUntil.get(a.id) ?? 0) > now) return false;
  return true;
}

function startRoom(a: ClientRecord, b: ClientRecord, shared: string[]): void {
  removeFromQueue(a.id);
  removeFromQueue(b.id);

  if (a.roomId) endRoom(a.roomId, a.id, 'self_left', 'partner_left', false);
  if (b.roomId) endRoom(b.roomId, b.id, 'self_left', 'partner_left', false);

  const roomId = crypto.randomUUID();
  const matchedAt = Date.now();

  rooms.set(roomId, {
    id: roomId,
    memberIds: [a.id, b.id],
    shared,
    matchedAt,
    messages: new Map(),
  });

  a.state = 'in_room';
  a.roomId = roomId;
  a.queueJoinedAt = null;
  a.forceRandom = false;

  b.state = 'in_room';
  b.roomId = roomId;
  b.queueJoinedAt = null;
  b.forceRandom = false;

  send(a.ws, {
    type: 'matched',
    roomId,
    partnerNick: b.nick,
    shared,
    matchedAt,
  });
  send(b.ws, {
    type: 'matched',
    roomId,
    partnerNick: a.nick,
    shared,
    matchedAt,
  });

  scheduleOnlineBroadcast();
}

function tryMatchmaking(): void {
  const now = Date.now();
  let matched = true;

  while (matched && waitingQueue.length >= 2) {
    matched = false;

    outerShared: for (let i = 0; i < waitingQueue.length; i++) {
      const a = clients.get(waitingQueue[i]);
      if (!a || a.state !== 'waiting') continue;

      for (let j = i + 1; j < waitingQueue.length; j++) {
        const b = clients.get(waitingQueue[j]);
        if (!b || b.state !== 'waiting') continue;
        if (!canPair(a, b, now)) continue;
        const shared = sharedInterests(a, b);
        if (shared.length > 0) {
          startRoom(a, b, shared);
          matched = true;
          break outerShared;
        }
      }
    }

    if (matched) continue;

    outerRandom: for (let i = 0; i < waitingQueue.length; i++) {
      const a = clients.get(waitingQueue[i]);
      if (!a || a.state !== 'waiting') continue;
      const aFlex =
        a.interests.length === 0 ||
        a.forceRandom ||
        (a.queueJoinedAt !== null && now - a.queueJoinedAt >= RANDOM_FALLBACK_SECONDS * 1000);
      if (!aFlex) continue;

      for (let j = i + 1; j < waitingQueue.length; j++) {
        const b = clients.get(waitingQueue[j]);
        if (!b || b.state !== 'waiting') continue;
        if (!canPair(a, b, now)) continue;
        const bFlex =
          b.interests.length === 0 ||
          b.forceRandom ||
          (b.queueJoinedAt !== null && now - b.queueJoinedAt >= RANDOM_FALLBACK_SECONDS * 1000);
        if (bFlex) {
          startRoom(a, b, sharedInterests(a, b));
          matched = true;
          break outerRandom;
        }
      }
    }
  }
}

function enqueueClient(c: ClientRecord, interests: string[]): void {
  if (c.roomId) {
    endRoom(c.roomId, c.id, 'self_skipped', 'partner_skipped', false);
  }
  removeFromQueue(c.id);
  const now = Date.now();
  c.interests = interests;
  c.forceRandom = interests.length === 0;
  c.state = 'waiting';
  c.queueJoinedAt = now;
  waitingQueue.push(c.id);

  send(c.ws, { type: 'waiting', joinedAt: now, interests });
  tryMatchmaking();
  scheduleOnlineBroadcast();
}

function endRoom(
  roomId: string,
  initiatorId: string,
  initiatorReason: RoomEndReason,
  partnerReason: RoomEndReason,
  requeueInitiator: boolean,
): void {
  const room = rooms.get(roomId);
  if (!room) return;
  rooms.delete(roomId);

  const [idA, idB] = room.memberIds;
  const partnerId = idA === initiatorId ? idB : idA;

  const initiator = clients.get(initiatorId);
  const partner = clients.get(partnerId);

  if (initiatorReason === 'self_skipped' || initiatorReason === 'blocked') {
    const expiry = Date.now() + SKIP_COOLDOWN_MS;
    if (initiator) initiator.skippedUntil.set(partnerId, expiry);
    if (partner) partner.skippedUntil.set(initiatorId, expiry);
  }

  if (initiator && initiator.roomId === roomId) {
    initiator.state = 'idle';
    initiator.roomId = null;
    send(initiator.ws, { type: 'room_ended', roomId, reason: initiatorReason });
  }

  if (partner && partner.roomId === roomId) {
    partner.state = 'idle';
    partner.roomId = null;
    send(partner.ws, { type: 'room_ended', roomId, reason: partnerReason });
  }

  if (requeueInitiator && initiator && initiator.ws?.readyState === WebSocket.OPEN) {
    enqueueClient(initiator, initiator.interests);
  }

  scheduleOnlineBroadcast();
}

function getPartnerId(room: ChatRoom, selfId: string): string | null {
  if (room.memberIds[0] === selfId) return room.memberIds[1];
  if (room.memberIds[1] === selfId) return room.memberIds[0];
  return null;
}

function handleSocketEvent(
  getSession: () => ClientRecord | null,
  attachSession: (clientId: string) => ClientRecord,
  raw: string,
): void {
  let event: ClientEvent;
  try {
    event = JSON.parse(raw) as ClientEvent;
  } catch {
    return;
  }
  if (!event || typeof event.type !== 'string') return;

  if (event.type === 'hello') {
    const client = attachSession(sanitizeClientId(event.clientId));
    const customNick = sanitizeText(event.nick, MAX_NICKNAME_LENGTH);
    if (customNick) client.nick = customNick;
    send(client.ws, {
      type: 'hello_ack',
      clientId: client.id,
      nick: client.nick,
      stats: computeStats(),
    });
    scheduleOnlineBroadcast();
    return;
  }

  if (event.type === 'resume') {
    const client = attachSession(sanitizeClientId(event.clientId));
    send(client.ws, {
      type: 'hello_ack',
      clientId: client.id,
      nick: client.nick,
      stats: computeStats(),
    });

    if (client.roomId) {
      const room = rooms.get(client.roomId);
      if (room) {
        const partnerId = getPartnerId(room, client.id);
        const partner = partnerId ? clients.get(partnerId) : null;
        if (partner) {
          send(client.ws, {
            type: 'resumed',
            roomId: room.id,
            partnerNick: partner.nick,
            shared: room.shared,
            messages: [...room.messages.values()],
          });
          send(partner.ws, { type: 'partner_back', roomId: room.id });
          scheduleOnlineBroadcast();
          return;
        }
      }
    }
    send(client.ws, { type: 'resume_failed' });
    scheduleOnlineBroadcast();
    return;
  }

  const client = getSession();
  if (!client) return;

  switch (event.type) {
    case 'ping':
      send(client.ws, { type: 'pong' });
      return;

    case 'set_nick': {
      const nextNick = sanitizeText(event.nick, MAX_NICKNAME_LENGTH);
      if (!nextNick) return;
      client.nick = nextNick;
      send(client.ws, { type: 'nick_updated', nick: nextNick });
      return;
    }

    case 'join': {
      const customNick = sanitizeText(event.nick, MAX_NICKNAME_LENGTH);
      if (customNick) client.nick = customNick;
      enqueueClient(client, sanitizeInterests(event.interests));
      return;
    }

    case 'force_random': {
      if (client.state === 'waiting') {
        client.forceRandom = true;
        tryMatchmaking();
      }
      return;
    }

    case 'leave': {
      if (client.state === 'waiting') {
        removeFromQueue(client.id);
        client.state = 'idle';
        client.queueJoinedAt = null;
        send(client.ws, { type: 'waiting_cancelled' });
        scheduleOnlineBroadcast();
        return;
      }
      if (client.roomId) {
        const requeue = Boolean(event.requeue);
        endRoom(
          client.roomId,
          client.id,
          requeue ? 'self_skipped' : 'self_left',
          requeue ? 'partner_skipped' : 'partner_left',
          requeue,
        );
      }
      return;
    }

    case 'msg': {
      if (client.state !== 'in_room' || !client.roomId || client.roomId !== event.roomId) return;
      const room = rooms.get(client.roomId);
      if (!room) return;
      const msgId = sanitizeText(event.id, 80);
      const text = sanitizeText(event.text, MAX_MESSAGE_LENGTH);
      if (!msgId || !text || room.messages.has(msgId)) return;

      if (!checkRate(client.msgTimestamps, 14, 10_000)) {
        send(client.ws, { type: 'toast', tone: 'error', message: '조금만 천천히 보내 주세요.' });
        return;
      }

      const message: WireChatMessage = {
        id: msgId,
        senderId: client.id,
        text,
        timestamp: Date.now(),
        reactions: {},
      };
      room.messages.set(msgId, message);
      if (room.messages.size > 400) {
        const oldest = room.messages.keys().next().value;
        if (oldest) room.messages.delete(oldest);
      }

      sendTo(room.memberIds[0], { type: 'msg', roomId: room.id, message });
      sendTo(room.memberIds[1], { type: 'msg', roomId: room.id, message });
      return;
    }

    case 'typing': {
      if (!client.roomId || client.roomId !== event.roomId) return;
      const room = rooms.get(client.roomId);
      if (!room) return;
      const partnerId = getPartnerId(room, client.id);
      if (partnerId) {
        sendTo(partnerId, { type: 'typing', roomId: room.id, isTyping: Boolean(event.isTyping) });
      }
      return;
    }

    case 'read': {
      if (!client.roomId || client.roomId !== event.roomId) return;
      const room = rooms.get(client.roomId);
      if (!room) return;
      const lastMessageId = sanitizeText(event.lastMessageId, 80);
      const partnerId = getPartnerId(room, client.id);
      if (partnerId && lastMessageId) {
        sendTo(partnerId, { type: 'read', roomId: room.id, lastMessageId });
      }
      return;
    }

    case 'react': {
      if (!client.roomId || client.roomId !== event.roomId) return;
      if (!VALID_REACTIONS.has(event.emoji)) return;
      const room = rooms.get(client.roomId);
      if (!room) return;
      const msg = room.messages.get(event.messageId);
      if (!msg) return;

      const cur = msg.reactions[event.emoji] ? [...msg.reactions[event.emoji]] : [];
      const idx = cur.indexOf(client.id);
      if (idx === -1) cur.push(client.id);
      else cur.splice(idx, 1);
      if (cur.length === 0) delete msg.reactions[event.emoji];
      else msg.reactions[event.emoji] = cur;

      const evt: ServerEvent = {
        type: 'react',
        roomId: room.id,
        messageId: msg.id,
        reactions: { ...msg.reactions },
      };
      sendTo(room.memberIds[0], evt);
      sendTo(room.memberIds[1], evt);
      return;
    }

    case 'report': {
      if (!client.roomId || client.roomId !== event.roomId) return;
      const room = rooms.get(client.roomId);
      if (!room) return;
      const targetId = getPartnerId(room, client.id);
      if (!targetId) return;
      const reason = VALID_REPORT_REASONS.has(event.reason) ? event.reason : '기타 사유';
      const detail = sanitizeText(event.detail, MAX_REPORT_DETAIL_LENGTH);
      void reason;
      void detail;

      if (event.block) {
        client.blockedIds.add(targetId);
        const target = clients.get(targetId);
        if (target) target.blockedIds.add(client.id);
      }

      send(client.ws, { type: 'toast', tone: 'success', message: '신고가 접수되었어요.' });
      if (event.block) {
        endRoom(room.id, client.id, 'blocked', 'partner_left', false);
      }
      return;
    }
  }
}

function handleSocketClose(client: ClientRecord, ws: WebSocket): void {
  if (client.ws !== ws) return;
  client.ws = null;
  removeFromQueue(client.id);
  if (client.state === 'waiting') {
    client.state = 'idle';
    client.queueJoinedAt = null;
  }

  if (client.roomId) {
    const roomId = client.roomId;
    const room = rooms.get(roomId);
    const partnerId = room ? getPartnerId(room, client.id) : null;
    if (partnerId) {
      sendTo(partnerId, { type: 'partner_away', roomId });
    }
    if (client.disconnectTimer) clearTimeout(client.disconnectTimer);
    client.disconnectTimer = setTimeout(() => {
      client.disconnectTimer = null;
      if (!client.ws && client.roomId === roomId) {
        endRoom(roomId, client.id, 'disconnected', 'disconnected', false);
      }
    }, DISCONNECT_GRACE_MS);
  }

  scheduleOnlineBroadcast();
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  app.get('/api/online', (_req, res) => {
    res.json(computeStats());
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 32 * 1024 });

  wss.on('connection', (ws: WebSocket) => {
    let session: ClientRecord | null = null;

    const attachSession = (clientId: string): ClientRecord => {
      const rec = getOrCreateClient(clientId);
      if (rec.disconnectTimer) {
        clearTimeout(rec.disconnectTimer);
        rec.disconnectTimer = null;
      }
      if (rec.ws && rec.ws !== ws && rec.ws.readyState === WebSocket.OPEN) {
        try {
          rec.ws.close();
        } catch {
          // Ignore
        }
      }
      rec.ws = ws;
      rec.isAlive = true;
      session = rec;
      return rec;
    };

    ws.on('pong', () => {
      if (session) session.isAlive = true;
    });

    ws.on('message', (data) => {
      if (session) session.isAlive = true;
      handleSocketEvent(() => session, attachSession, data.toString());
    });

    ws.on('close', () => {
      if (session) handleSocketClose(session, ws);
    });

    ws.on('error', () => {
      if (session) handleSocketClose(session, ws);
    });
  });

  const heartbeat = setInterval(() => {
    for (const c of clients.values()) {
      if (!c.ws) continue;
      if (!c.isAlive) {
        c.ws.terminate();
        handleSocketClose(c, c.ws);
        continue;
      }
      c.isAlive = false;
      try {
        c.ws.ping();
      } catch {
        handleSocketClose(c, c.ws);
      }
    }
  }, HEARTBEAT_MS);

  const matchTick = setInterval(() => {
    if (waitingQueue.length >= 2) tryMatchmaking();
  }, 2000);

  wss.on('close', () => {
    clearInterval(heartbeat);
    clearInterval(matchTick);
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  server.listen(PORT, HOST, () => {
    console.log(`화산귀환 트친 만들기 server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
