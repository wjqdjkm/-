import { Flag, Plus, RefreshCw, Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ALLOWED_REACTIONS, MAX_MESSAGE_LENGTH, QUICK_REACTIONS } from '../../shared/protocol.ts';
import type { ActiveRoom } from '../hooks/useMajuApp.ts';
import { formatTime } from '../lib/format.ts';
import { ConfirmModal } from './ConfirmModal.tsx';
import { PLUM_CREST_SRC } from './PlumCrestOverlay.tsx';
import { ReportModal } from './ReportModal.tsx';

interface ChatScreenProps {
  room: ActiveRoom;
  myNick: string;
  clientId: string;
  onSendMessage: (text: string) => boolean;
  onTyping: () => void;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onSkip: () => void;
  onLeave: () => void;
  onReport: (reason: string, detail: string, block: boolean) => void;
}

export function ChatScreen({
  room,
  myNick,
  clientId,
  onSendMessage,
  onTyping,
  onToggleReaction,
  onSkip,
  onLeave,
  onReport,
}: ChatScreenProps) {
  const [draft, setDraft] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'skip' | 'leave' | null>(null);
  const [reactionTargetId, setReactionTargetId] = useState<string | null>(null);
  const [reactionExpanded, setReactionExpanded] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [room.messages.length, room.partnerTyping, room.partnerAway]);

  useEffect(() => {
    setDraft('');
    setReactionTargetId(null);
    setReactionExpanded(false);
    inputRef.current?.focus();
  }, [room.roomId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    if (onSendMessage(text)) {
      setDraft('');
      inputRef.current?.focus();
    }
  };

  return (
    <div className="w-full max-w-[740px] mx-auto flex-1 flex flex-col min-h-0 rounded-3xl bg-[var(--card)] border border-[var(--line)] overflow-hidden">
      {/* Header */}
      <div className="px-5 h-16 border-b border-[var(--line)] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-full bg-[var(--accent-soft)] flex items-center justify-center shrink-0">
            <img src={PLUM_CREST_SRC} alt="" aria-hidden="true" className="w-5 h-5 object-contain" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold text-[var(--text)] truncate">상대방</p>
            {room.partnerTyping ? (
              <p className="text-xs font-medium text-[var(--accent)] inline-flex items-center gap-1.5 truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-pulse shrink-0" />
                입력 중...
              </p>
            ) : room.partnerAway ? (
              <p className="text-xs font-medium text-[var(--accent-dark)] dark:text-[#fda4af] truncate">
                연결 지연 중...
              </p>
            ) : (
              <p className="text-xs text-[var(--muted)] truncate">
                {room.shared.length > 0 ? `공통 관심사 · ${room.shared.join(', ')}` : '화산귀환 트친 만들기 · 1:1'}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            title="신고 및 차단"
            aria-label="신고 및 차단"
            onClick={() => setReportOpen(true)}
            className="w-9 h-9 rounded-xl border border-[var(--line)] bg-[var(--surface-alt)] flex items-center justify-center text-[var(--muted)] hover:text-[var(--danger)] cursor-pointer"
          >
            <Flag className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setConfirmAction('skip')}
            className="h-9 px-3 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-dark)] dark:text-[#ffe4e6] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            다음
          </button>
          <button
            type="button"
            onClick={() => setConfirmAction('leave')}
            className="h-9 px-3 rounded-xl border border-[var(--line)] text-xs font-semibold text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
          >
            나가기
          </button>
        </div>
      </div>

      {/* Message Feed */}
      <div
        className="flex-1 overflow-y-auto chat-scroll px-5 py-5 space-y-3"
        onClick={() => {
          setReactionTargetId(null);
          setReactionExpanded(false);
        }}
      >
        <div className="flex flex-col items-center gap-1.5 py-1">
          <img src={PLUM_CREST_SRC} alt="" aria-hidden="true" className="w-5 h-5 object-contain opacity-80" />
          <p className="text-center text-xs text-[var(--muted)]">
            {room.shared.length > 0
              ? `공통 관심사(${room.shared.join(', ')})로 연결되었습니다.`
              : '새로운 상대와 연결되었습니다. 인사를 건네 보세요.'}
          </p>
        </div>

        {room.messages.map((msg, idx) => {
          const isMe = msg.sender === 'me';
          const reactions = Object.entries(msg.reactions).filter(([, ids]) => ids.length > 0);
          const isRead = isMe && room.lastReadMessageId === msg.id;
          const openDown = idx < 2;

          return (
            <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
              <div className={`flex items-end gap-2 max-w-[82%] ${isMe ? 'flex-row-reverse' : 'flex-row'}`}>
                <div className="relative">
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      setReactionExpanded(false);
                      setReactionTargetId((prev) => (prev === msg.id ? null : msg.id));
                    }}
                    className={`px-4 py-2.5 rounded-2xl text-[14.5px] leading-relaxed whitespace-pre-wrap break-words cursor-pointer ${
                      isMe
                        ? 'bg-[var(--warm)] text-[var(--warm-text)] rounded-br-sm'
                        : 'bg-[var(--surface-alt)] text-[var(--text)] border border-[var(--line)] rounded-bl-sm'
                    }`}
                  >
                    {msg.text}
                  </div>

                  {reactionTargetId === msg.id && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className={`absolute z-20 ${openDown ? 'top-full mt-2' : 'bottom-full mb-2'} ${
                        reactionExpanded
                          ? 'rounded-2xl p-2 w-[204px] grid grid-cols-5 gap-1'
                          : 'rounded-full px-1.5 py-1 flex items-center gap-0.5'
                      } ${isMe ? 'right-0' : 'left-0'} bg-[var(--card)] border border-[var(--line)] shadow-md`}
                    >
                      {(reactionExpanded ? ALLOWED_REACTIONS : QUICK_REACTIONS).map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => {
                            onToggleReaction(msg.id, emoji);
                            setReactionTargetId(null);
                            setReactionExpanded(false);
                          }}
                          className="w-8 h-8 rounded-full hover:bg-[var(--accent-soft)] flex items-center justify-center text-base cursor-pointer"
                        >
                          {emoji}
                        </button>
                      ))}
                      {!reactionExpanded && (
                        <button
                          type="button"
                          aria-label="이모티콘 더 보기"
                          title="이모티콘 더 보기"
                          onClick={() => setReactionExpanded(true)}
                          className="w-8 h-8 rounded-full bg-[var(--surface-alt)] hover:bg-[var(--accent-soft)] text-[var(--muted)] hover:text-[var(--accent-dark)] flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className={`flex flex-col text-[10px] tabular-nums text-[var(--muted)] shrink-0 ${isMe ? 'items-end' : 'items-start'}`}>
                  {isRead && <span className="font-semibold text-[var(--accent)]">읽음</span>}
                  <span>{formatTime(msg.timestamp)}</span>
                </div>
              </div>

              {reactions.length > 0 && (
                <div className={`flex flex-wrap gap-1 mt-1 ${isMe ? 'justify-end' : 'justify-start'}`}>
                  {reactions.map(([emoji, ids]) => {
                    const mine = ids.includes(clientId);
                    return (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => onToggleReaction(msg.id, emoji)}
                        className={`h-6 px-2 rounded-full text-xs border inline-flex items-center gap-1 cursor-pointer ${
                          mine
                            ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent-dark)] dark:text-[#ffe4e6]'
                            : 'bg-[var(--surface-alt)] border-[var(--line)] text-[var(--muted)]'
                        }`}
                      >
                        <span>{emoji}</span>
                        <span className="tabular-nums">{ids.length}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {room.partnerAway && (
          <p className="text-center text-xs font-medium text-[var(--accent-dark)] dark:text-[#fda4af] py-1">
            상대방 연결이 잠시 끊어졌습니다. 기다리는 중...
          </p>
        )}

        {room.partnerTyping && (
          <div className="flex items-start" aria-live="polite">
            <div className="px-4 py-3 rounded-2xl rounded-bl-sm bg-[var(--surface-alt)] border border-[var(--line)] inline-flex items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <span className="typing-dot w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
                <span className="typing-dot w-1.5 h-1.5 rounded-full bg-[var(--accent)] [animation-delay:0.18s]" />
                <span className="typing-dot w-1.5 h-1.5 rounded-full bg-[var(--accent)] [animation-delay:0.36s]" />
              </span>
              <span className="text-xs font-medium text-[var(--muted)]">상대방이 입력 중</span>
            </div>
          </div>
        )}

        <div ref={endRef} />
      </div>

      {/* Bottom Composer */}
      <form
        onSubmit={handleSubmit}
        className="px-4 py-3 border-t border-[var(--line)] bg-[var(--card)] flex items-center gap-2 shrink-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <input
          ref={inputRef}
          type="text"
          maxLength={MAX_MESSAGE_LENGTH}
          value={draft}
          disabled={room.partnerAway}
          onChange={(e) => {
            setDraft(e.target.value);
            onTyping();
          }}
          placeholder="메시지를 입력하세요"
          autoComplete="off"
          className="flex-1 min-w-0 h-11 px-4 rounded-full border border-[var(--line)] bg-[var(--surface-alt)] text-sm text-[var(--text)] placeholder:text-[var(--muted)]"
        />
        <button
          type="submit"
          disabled={!draft.trim() || room.partnerAway}
          aria-label="보내기"
          className="w-11 h-11 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-dark)] text-white flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>

      {reportOpen && (
        <ReportModal
          partnerNickname={room.partnerNick}
          onClose={() => setReportOpen(false)}
          onSubmit={onReport}
        />
      )}

      {confirmAction === 'skip' && (
        <ConfirmModal
          title="다음 상대로 넘어갈까요?"
          description="지금 나누던 대화는 사라지며 복구할 수 없습니다."
          confirmLabel="다음으로"
          onCancel={() => setConfirmAction(null)}
          onConfirm={() => {
            setConfirmAction(null);
            onSkip();
          }}
        />
      )}

      {confirmAction === 'leave' && (
        <ConfirmModal
          title="정말 대화에서 나갈까요?"
          description="나가면 지금까지 나눈 대화 내용이 모두 사라집니다."
          confirmLabel="나가기"
          onCancel={() => setConfirmAction(null)}
          onConfirm={() => {
            setConfirmAction(null);
            onLeave();
          }}
        />
      )}
    </div>
  );
}
