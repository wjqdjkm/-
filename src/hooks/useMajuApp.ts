import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ChatMessage,
  ClientEvent,
  OnlineStats,
  RoomEndReason,
  ServerEvent,
} from '../../shared/protocol.ts';
import { createMessageId } from '../lib/format.ts';
import { playMatchChime, playMessageChime } from '../lib/sound.ts';
import { getOrCreateClientId, loadSavedNick, saveNick } from '../lib/storage.ts';

export type ConnectionState = 'connecting' | 'connected' | 'reconnecting';
export type ChatPhase = 'idle' | 'waiting' | 'in_room' | 'ended';

export interface ActiveRoom {
  roomId: string;
  partnerNick: string;
  shared: string[];
  matchedAt: number;
  messages: ChatMessage[];
  partnerTyping: boolean;
  partnerAway: boolean;
  lastReadMessageId: string | null;
}

export interface ToastNotice {
  id: string;
  tone: 'info' | 'success' | 'error';
  text: string;
}

const DEFAULT_STATS: OnlineStats = {
  count: 0,
  waiting: 0,
  activeRooms: 0,
};

export function useMajuApp() {
  const [clientId] = useState<string>(() => getOrCreateClientId());
  const [myNick, setMyNick] = useState<string>(() => loadSavedNick() || '익명');
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');
  const [stats, setStats] = useState<OnlineStats>(DEFAULT_STATS);
  const [phase, setPhase] = useState<ChatPhase>('idle');
  const [queueJoinedAt, setQueueJoinedAt] = useState<number | null>(null);
  const [activeRoom, setActiveRoom] = useState<ActiveRoom | null>(null);
  const [endedReason, setEndedReason] = useState<RoomEndReason | null>(null);
  const [lastEndedRoom, setLastEndedRoom] = useState<ActiveRoom | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const phaseRef = useRef<ChatPhase>('idle');
  const roomRef = useRef<ActiveRoom | null>(null);
  const nickRef = useRef<string>(myNick);
  const toastTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef<number>(0);
  const typingStopTimerRef = useRef<number | null>(null);
  const lastTypingSentRef = useRef<number>(0);
  const unmountedRef = useRef<boolean>(false);

  phaseRef.current = phase;
  roomRef.current = activeRoom;
  nickRef.current = myNick;

  const showToast = useCallback((text: string, tone: ToastNotice['tone'] = 'info') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: createMessageId(), text, tone });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3000);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast(null);
  }, []);

  const sendEvent = useCallback((event: ClientEvent): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify(event));
      return true;
    } catch {
      return false;
    }
  }, []);

  const handleServerEvent = useCallback(
    (event: ServerEvent) => {
      switch (event.type) {
        case 'hello_ack':
          setMyNick(event.nick);
          saveNick(event.nick);
          setStats(event.stats);
          break;

        case 'nick_updated':
          setMyNick(event.nick);
          saveNick(event.nick);
          break;

        case 'online':
          setStats(event.stats);
          break;

        case 'waiting':
          setPhase('waiting');
          setQueueJoinedAt(event.joinedAt);
          setEndedReason(null);
          break;

        case 'waiting_cancelled':
          setPhase('idle');
          setQueueJoinedAt(null);
          break;

        case 'matched':
          setActiveRoom({
            roomId: event.roomId,
            partnerNick: event.partnerNick,
            shared: event.shared,
            matchedAt: event.matchedAt,
            messages: [],
            partnerTyping: false,
            partnerAway: false,
            lastReadMessageId: null,
          });
          setEndedReason(null);
          setLastEndedRoom(null);
          setQueueJoinedAt(null);
          setPhase('in_room');
          playMatchChime();
          break;

        case 'resumed': {
          const mapped: ChatMessage[] = event.messages.map((m) => ({
            id: m.id,
            sender: m.senderId === clientId ? 'me' : 'them',
            text: m.text,
            timestamp: m.timestamp,
            reactions: m.reactions,
          }));
          setActiveRoom({
            roomId: event.roomId,
            partnerNick: event.partnerNick,
            shared: event.shared,
            matchedAt: Date.now(),
            messages: mapped,
            partnerTyping: false,
            partnerAway: false,
            lastReadMessageId: null,
          });
          setPhase('in_room');
          showToast('대화에 다시 연결됐어요.', 'success');
          break;
        }

        case 'resume_failed':
          setPhase((prev) => (prev === 'in_room' ? 'ended' : 'idle'));
          setEndedReason('disconnected');
          setActiveRoom(null);
          break;

        case 'msg': {
          const isMe = event.message.senderId === clientId;
          setActiveRoom((prev) => {
            if (!prev || prev.roomId !== event.roomId) return prev;
            if (prev.messages.some((m) => m.id === event.message.id)) {
              return {
                ...prev,
                partnerTyping: isMe ? prev.partnerTyping : false,
                messages: prev.messages.map((m) =>
                  m.id === event.message.id
                    ? { ...m, timestamp: event.message.timestamp, reactions: event.message.reactions }
                    : m,
                ),
              };
            }
            return {
              ...prev,
              partnerTyping: isMe ? prev.partnerTyping : false,
              messages: [
                ...prev.messages,
                {
                  id: event.message.id,
                  sender: isMe ? 'me' : 'them',
                  text: event.message.text,
                  timestamp: event.message.timestamp,
                  reactions: event.message.reactions,
                },
              ],
            };
          });
          if (!isMe) {
            playMessageChime();
            if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
              sendEvent({ type: 'read', roomId: event.roomId, lastMessageId: event.message.id });
            }
          }
          break;
        }

        case 'typing':
          setActiveRoom((prev) =>
            prev && prev.roomId === event.roomId ? { ...prev, partnerTyping: event.isTyping } : prev,
          );
          break;

        case 'read':
          setActiveRoom((prev) =>
            prev && prev.roomId === event.roomId ? { ...prev, lastReadMessageId: event.lastMessageId } : prev,
          );
          break;

        case 'react':
          setActiveRoom((prev) => {
            if (!prev || prev.roomId !== event.roomId) return prev;
            return {
              ...prev,
              messages: prev.messages.map((m) =>
                m.id === event.messageId ? { ...m, reactions: event.reactions } : m,
              ),
            };
          });
          break;

        case 'partner_away':
          setActiveRoom((prev) =>
            prev && prev.roomId === event.roomId
              ? { ...prev, partnerAway: true, partnerTyping: false }
              : prev,
          );
          break;

        case 'partner_back':
          setActiveRoom((prev) =>
            prev && prev.roomId === event.roomId ? { ...prev, partnerAway: false } : prev,
          );
          showToast('상대방이 다시 연결됐어요.', 'info');
          break;

        case 'room_ended': {
          const cur = roomRef.current;
          if (cur && cur.roomId === event.roomId) setLastEndedRoom(cur);
          setActiveRoom(null);
          setEndedReason(event.reason);
          if (event.reason === 'self_left') {
            setPhase('idle');
            setQueueJoinedAt(null);
          } else if (event.reason === 'self_skipped') {
            setPhase('waiting');
          } else {
            setPhase('ended');
            setQueueJoinedAt(null);
          }
          break;
        }

        case 'toast':
          showToast(event.message, event.tone);
          break;

        case 'pong':
          break;
      }
    },
    [clientId, sendEvent, showToast],
  );

  useEffect(() => {
    unmountedRef.current = false;

    const connect = (tryResume: boolean) => {
      if (unmountedRef.current) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmountedRef.current) {
          ws.close();
          return;
        }
        reconnectAttemptRef.current = 0;
        setConnectionState('connected');
        if (tryResume && roomRef.current) {
          sendEvent({ type: 'resume', clientId });
        } else {
          sendEvent({ type: 'hello', clientId, nick: loadSavedNick() || undefined });
        }
        if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
        pingTimerRef.current = window.setInterval(() => sendEvent({ type: 'ping' }), 25_000);
      };

      ws.onmessage = (e) => {
        try {
          handleServerEvent(JSON.parse(String(e.data)) as ServerEvent);
        } catch {
          // Ignore malformed event
        }
      };

      ws.onclose = () => {
        if (pingTimerRef.current) {
          window.clearInterval(pingTimerRef.current);
          pingTimerRef.current = null;
        }
        wsRef.current = null;
        if (unmountedRef.current) return;

        setConnectionState('reconnecting');
        const attempt = reconnectAttemptRef.current;
        reconnectAttemptRef.current = attempt + 1;
        const delay = Math.min(8000, 1000 * Math.pow(1.6, attempt));
        reconnectTimerRef.current = window.setTimeout(() => {
          connect(phaseRef.current === 'in_room');
        }, delay);
      };
    };

    connect(false);

    return () => {
      unmountedRef.current = true;
      if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (typingStopTimerRef.current) window.clearTimeout(typingStopTimerRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [clientId, handleServerEvent, sendEvent]);

  const updateNick = useCallback(
    (nextNick: string) => {
      const trimmed = nextNick.trim();
      if (!trimmed) return;
      setMyNick(trimmed);
      saveNick(trimmed);
      sendEvent({ type: 'set_nick', nick: trimmed });
    },
    [sendEvent],
  );

  const startMatching = useCallback(
    (interests: string[]) => {
      const ok = sendEvent({ type: 'join', clientId, interests, nick: nickRef.current });
      if (!ok) showToast('서버에 연결 중이에요. 잠시 후 다시 시도해 주세요.', 'error');
    },
    [clientId, sendEvent, showToast],
  );

  const forceRandomMatch = useCallback(() => {
    sendEvent({ type: 'force_random' });
    showToast('관심사 상관없이 빠른 매칭으로 전환했어요.', 'info');
  }, [sendEvent, showToast]);

  const cancelMatching = useCallback(() => {
    sendEvent({ type: 'leave', requeue: false });
    setPhase('idle');
    setQueueJoinedAt(null);
  }, [sendEvent]);

  const sendMessage = useCallback(
    (text: string): boolean => {
      const room = roomRef.current;
      const trimmed = text.trim();
      if (!room || !trimmed) return false;
      const id = createMessageId();
      const ok = sendEvent({ type: 'msg', id, roomId: room.roomId, text: trimmed });
      if (!ok) {
        showToast('연결이 불안정해 메시지를 보내지 못했어요.', 'error');
        return false;
      }
      setActiveRoom((prev) => {
        if (!prev || prev.roomId !== room.roomId) return prev;
        if (prev.messages.some((m) => m.id === id)) return prev;
        return {
          ...prev,
          messages: [
            ...prev.messages,
            { id, sender: 'me', text: trimmed, timestamp: Date.now(), reactions: {} },
          ],
        };
      });
      if (typingStopTimerRef.current) {
        window.clearTimeout(typingStopTimerRef.current);
        typingStopTimerRef.current = null;
      }
      sendEvent({ type: 'typing', roomId: room.roomId, isTyping: false });
      return true;
    },
    [sendEvent, showToast],
  );

  const notifyTyping = useCallback(() => {
    const room = roomRef.current;
    if (!room) return;
    const now = Date.now();
    if (now - lastTypingSentRef.current > 1800) {
      lastTypingSentRef.current = now;
      sendEvent({ type: 'typing', roomId: room.roomId, isTyping: true });
    }
    if (typingStopTimerRef.current) window.clearTimeout(typingStopTimerRef.current);
    typingStopTimerRef.current = window.setTimeout(() => {
      const cur = roomRef.current;
      if (cur) sendEvent({ type: 'typing', roomId: cur.roomId, isTyping: false });
    }, 2400);
  }, [sendEvent]);

  const toggleReaction = useCallback(
    (messageId: string, emoji: string) => {
      const room = roomRef.current;
      if (!room) return;
      sendEvent({ type: 'react', roomId: room.roomId, messageId, emoji });
    },
    [sendEvent],
  );

  const skipPartner = useCallback(() => {
    sendEvent({ type: 'leave', requeue: true });
  }, [sendEvent]);

  const leaveRoom = useCallback(() => {
    if (!roomRef.current) {
      setPhase('idle');
      setEndedReason(null);
      return;
    }
    sendEvent({ type: 'leave', requeue: false });
  }, [sendEvent]);

  const reportPartner = useCallback(
    (reason: string, detail: string, block: boolean) => {
      const room = roomRef.current;
      if (!room) return;
      sendEvent({ type: 'report', roomId: room.roomId, reason, detail, block });
    },
    [sendEvent],
  );

  const resetEnded = useCallback(() => {
    setEndedReason(null);
    setLastEndedRoom(null);
    setPhase('idle');
  }, []);

  return {
    clientId,
    myNick,
    connectionState,
    stats,
    phase,
    queueJoinedAt,
    activeRoom,
    endedReason,
    lastEndedRoom,
    toast,
    showToast,
    dismissToast,
    updateNick,
    startMatching,
    forceRandomMatch,
    cancelMatching,
    sendMessage,
    notifyTyping,
    toggleReaction,
    skipPartner,
    leaveRoom,
    reportPartner,
    resetEnded,
  };
}
