export const INTERESTS = [
  '2차 창작',
  '구화산',
  '현화산',
  '사천당가',
  '녹림',
  '개방',
  '소림',
  '종남',
  '무당',
  '야수궁',
  '마교',
  '사패련',
  '남궁세가',
  '기타',
] as const;

export const MAX_SELECTED_INTERESTS = 3;
export const MAX_NICKNAME_LENGTH = 16;
export const MAX_MESSAGE_LENGTH = 600;
export const MAX_REPORT_DETAIL_LENGTH = 300;
export const RANDOM_FALLBACK_SECONDS = 15;

export const QUICK_REACTIONS = ['❤️', '😂', '👍', '😮', '🙏'] as const;

export const EXTRA_REACTIONS = [
  '🌸',
  '😭',
  '🥰',
  '🔥',
  '👏',
  '✨',
  '🤭',
  '🥺',
  '💖',
  '😆',
  '😅',
  '🎉',
  '🫶',
  '🫡',
  '😴',
] as const;

export const ALLOWED_REACTIONS = [...QUICK_REACTIONS, ...EXTRA_REACTIONS] as const;

export const REPORT_REASONS = [
  '욕설 또는 비방',
  '불쾌한 성적 표현',
  '도배 및 광고',
  '개인정보 요구 및 사기 의심',
  '기타 사유',
] as const;

export interface OnlineStats {
  count: number;
  waiting: number;
  activeRooms: number;
}

export interface ChatMessage {
  id: string;
  sender: 'me' | 'them';
  text: string;
  timestamp: number;
  reactions: Record<string, string[]>;
}

export interface WireChatMessage {
  id: string;
  senderId: string;
  text: string;
  timestamp: number;
  reactions: Record<string, string[]>;
}

export type RoomEndReason =
  | 'partner_left'
  | 'partner_skipped'
  | 'self_left'
  | 'self_skipped'
  | 'blocked'
  | 'disconnected';

export type ClientEvent =
  | { type: 'hello'; clientId: string; nick?: string }
  | { type: 'resume'; clientId: string }
  | { type: 'set_nick'; nick: string }
  | { type: 'ping' }
  | { type: 'join'; clientId: string; interests: string[]; nick?: string }
  | { type: 'force_random' }
  | { type: 'leave'; requeue?: boolean }
  | { type: 'msg'; id: string; roomId: string; text: string }
  | { type: 'typing'; roomId: string; isTyping: boolean }
  | { type: 'read'; roomId: string; lastMessageId: string }
  | { type: 'react'; roomId: string; messageId: string; emoji: string }
  | { type: 'report'; roomId: string; reason: string; detail: string; block: boolean };

export type ServerEvent =
  | { type: 'hello_ack'; clientId: string; nick: string; stats: OnlineStats }
  | { type: 'nick_updated'; nick: string }
  | { type: 'online'; stats: OnlineStats }
  | { type: 'waiting'; joinedAt: number; interests: string[] }
  | { type: 'waiting_cancelled' }
  | {
      type: 'matched';
      roomId: string;
      partnerNick: string;
      shared: string[];
      matchedAt: number;
    }
  | {
      type: 'resumed';
      roomId: string;
      partnerNick: string;
      shared: string[];
      messages: WireChatMessage[];
    }
  | { type: 'resume_failed' }
  | { type: 'msg'; roomId: string; message: WireChatMessage }
  | { type: 'typing'; roomId: string; isTyping: boolean }
  | { type: 'read'; roomId: string; lastMessageId: string }
  | { type: 'react'; roomId: string; messageId: string; reactions: Record<string, string[]> }
  | { type: 'partner_away'; roomId: string }
  | { type: 'partner_back'; roomId: string }
  | { type: 'room_ended'; roomId: string; reason: RoomEndReason }
  | { type: 'toast'; tone: 'info' | 'success' | 'error'; message: string }
  | { type: 'pong' };

const NICK_ADJECTIVES = [
  '푸른',
  '맑은',
  '잔잔한',
  '느긋한',
  '조용한',
  '다정한',
  '소소한',
  '가벼운',
  '담백한',
  '따뜻한',
  '늦은',
  '산뜻한',
  '포근한',
  '차분한',
  '해맑은',
  '싱그러운',
];

const NICK_NOUNS = [
  '구름',
  '파도',
  '하늘',
  '바람',
  '산책',
  '창가',
  '별빛',
  '책갈피',
  '달빛',
  '연못',
  '종이배',
  '우산',
  '정류장',
  '햇살',
  '소나기',
  '노을',
];

export function randomNick(): string {
  const adj = NICK_ADJECTIVES[Math.floor(Math.random() * NICK_ADJECTIVES.length)];
  const noun = NICK_NOUNS[Math.floor(Math.random() * NICK_NOUNS.length)];
  const num = Math.floor(Math.random() * 89) + 10;
  return `${adj} ${noun}${num}`;
}

export function deterministicNick(clientId: string): string {
  let hash = 0;
  for (let i = 0; i < clientId.length; i++) {
    hash = (hash * 31 + clientId.charCodeAt(i)) >>> 0;
  }
  const adj = NICK_ADJECTIVES[hash % NICK_ADJECTIVES.length];
  const noun = NICK_NOUNS[(hash >>> 4) % NICK_NOUNS.length];
  const num = (hash % 89) + 10;
  return `${adj} ${noun}${num}`;
}
