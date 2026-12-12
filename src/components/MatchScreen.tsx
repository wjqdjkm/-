import { ArrowRight, Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  INTERESTS,
  MAX_SELECTED_INTERESTS,
  type OnlineStats,
  type RoomEndReason,
} from '../../shared/protocol.ts';
import type { ActiveRoom, ChatPhase, ConnectionState } from '../hooks/useMajuApp.ts';
import { formatElapsed } from '../lib/format.ts';
import { PLUM_CREST_SRC } from './PlumCrestOverlay.tsx';

interface MatchScreenProps {
  phase: ChatPhase;
  connectionState: ConnectionState;
  stats: OnlineStats;
  queueJoinedAt: number | null;
  endedReason: RoomEndReason | null;
  lastEndedRoom: ActiveRoom | null;
  onStartMatching: (interests: string[]) => void;
  onForceRandom: () => void;
  onCancelMatching: () => void;
  onResetEnded: () => void;
  onCopyInvite: () => void;
  onShowToast: (text: string, tone?: 'info' | 'success' | 'error') => void;
}

const END_COPY: Record<RoomEndReason, { title: string; sub: string }> = {
  partner_left: { title: '상대방이 대화를 마쳤습니다.', sub: '바로 새로운 상대를 찾아볼 수 있습니다.' },
  partner_skipped: { title: '상대방이 다음 상대로 이동했습니다.', sub: '바로 새로운 상대를 찾아볼 수 있습니다.' },
  self_left: { title: '대화를 마쳤습니다.', sub: '대화 내용은 서버에 남지 않고 사라집니다.' },
  self_skipped: { title: '다음 상대를 찾는 중입니다.', sub: '방금 만난 분과는 잠시 다시 연결되지 않습니다.' },
  blocked: { title: '차단하고 대화를 종료했습니다.', sub: '다시 매칭되지 않도록 차단되었습니다.' },
  disconnected: { title: '연결이 끊어졌습니다.', sub: '네트워크를 확인한 뒤 다시 시도해 주세요.' },
};

export function MatchScreen({
  phase,
  connectionState,
  stats,
  queueJoinedAt,
  endedReason,
  lastEndedRoom,
  onStartMatching,
  onForceRandom,
  onCancelMatching,
  onResetEnded,
  onCopyInvite,
  onShowToast,
}: MatchScreenProps) {
  const [selected, setSelected] = useState<string[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (phase !== 'waiting' || !queueJoinedAt) {
      setElapsed(0);
      return;
    }
    const tick = () => setElapsed(Math.floor((Date.now() - queueJoinedAt) / 1000));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [phase, queueJoinedAt]);

  const toggleTag = (tag: string) => {
    if (selected.includes(tag)) {
      setSelected((prev) => prev.filter((t) => t !== tag));
      return;
    }
    if (selected.length >= MAX_SELECTED_INTERESTS) {
      onShowToast(`관심사는 최대 ${MAX_SELECTED_INTERESTS}개까지 선택할 수 있습니다.`, 'info');
      return;
    }
    setSelected((prev) => [...prev, tag]);
  };

  const handleCopy = () => {
    onCopyInvite();
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  if (phase === 'waiting') {
    return (
      <div className="w-full max-w-[460px] mx-auto rounded-3xl bg-[var(--card)] border border-[var(--line)] p-8 text-center space-y-6">
        <div className="relative w-20 h-20 mx-auto rounded-full bg-[var(--accent-soft)] border-2 border-[var(--accent)]/30 flex items-center justify-center font-mono text-lg font-semibold text-[var(--accent-dark)] dark:text-[#fecdd3] tabular-nums">
          {formatElapsed(elapsed)}
        </div>

        <div className="space-y-2">
          <h1 className="text-xl font-bold tracking-tight text-[var(--text)]">
            상대를 찾고 있습니다
          </h1>
          <p className="text-sm text-[var(--muted)] leading-relaxed">
            {selected.length > 0
              ? `같은 관심사(${selected.join(', ')})가 없으면 랜덤으로 연결됩니다.`
              : '지금 대기 중인 사람과 바로 연결합니다.'}
          </p>
          <p className="text-xs text-[var(--muted)] tabular-nums">
            접속 {stats.count}명 · 대기 {stats.waiting}명
          </p>
        </div>

        <div className="space-y-2.5 pt-1">
          {selected.length > 0 && (
            <button
              type="button"
              onClick={onForceRandom}
              className="w-full h-11 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-dark)] dark:text-[#ffe4e6] text-sm font-semibold cursor-pointer"
            >
              지금 바로 아무나 연결하기
            </button>
          )}
          <button
            type="button"
            onClick={onCancelMatching}
            className="w-full h-11 rounded-xl border border-[var(--line)] text-sm font-medium text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
          >
            대기 취소
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'ended' && endedReason) {
    const copy = END_COPY[endedReason];
    return (
      <div className="w-full max-w-[460px] mx-auto rounded-3xl bg-[var(--card)] border border-[var(--line)] p-8 text-center space-y-6">
        <img
          src={PLUM_CREST_SRC}
          alt=""
          aria-hidden="true"
          className="w-10 h-10 object-contain mx-auto"
        />

        <div className="space-y-1.5">
          <h1 className="text-xl font-bold tracking-tight text-[var(--text)]">{copy.title}</h1>
          <p className="text-sm text-[var(--muted)]">{copy.sub}</p>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={connectionState !== 'connected'}
            onClick={() => onStartMatching(selected)}
            className="tactile-cta w-full h-12 rounded-2xl text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            새 채팅 시작
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onResetEnded}
            className="w-full h-11 rounded-xl border border-[var(--line)] text-sm font-medium text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
          >
            처음으로
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[680px] mx-auto space-y-7">
      {/* Open Hero Block */}
      <div className="text-center space-y-4">
        <img
          src={PLUM_CREST_SRC}
          alt="화산 매화"
          className="w-12 h-12 sm:w-14 sm:h-14 object-contain mx-auto drop-shadow-[0_2px_6px_rgba(225,29,72,0.18)]"
        />
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[var(--text)] leading-tight">
          화산귀환 트친 만들기
        </h1>
        <p className="text-sm sm:text-[15px] text-[var(--muted)]">
          관심사를 고르거나 바로 시작하면 지금 접속 중인 사람과 연결됩니다.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            disabled={connectionState !== 'connected'}
            onClick={() => onStartMatching(selected)}
            className="tactile-cta h-13 px-9 rounded-2xl text-[15px] font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            채팅 시작
            <ArrowRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className="h-13 px-5 rounded-2xl bg-[var(--card)] border border-[var(--line)] text-sm font-semibold text-[var(--text)] hover:border-[var(--accent)] transition-colors inline-flex items-center gap-2 cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4 text-[var(--accent)]" /> : <Copy className="w-4 h-4 text-[var(--muted)]" />}
            {copied ? '복사됨' : '초대 링크'}
          </button>
        </div>
      </div>

      {/* Interest Selection Card */}
      <div className="rounded-3xl bg-[var(--card)] border border-[var(--line)] p-6 space-y-3.5 relative">
        <div className="flex items-center justify-between text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--muted)]">
            <img src={PLUM_CREST_SRC} alt="" aria-hidden="true" className="w-4 h-4 object-contain" />
            관심사 선택
          </span>
          <span className="font-mono font-medium text-[var(--muted)] tabular-nums">
            {selected.length}/{MAX_SELECTED_INTERESTS}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {INTERESTS.map((tag) => {
            const active = selected.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={active}
                onClick={() => toggleTag(tag)}
                className={`h-9 px-3.5 rounded-xl text-[13px] font-medium border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--accent)] border-[var(--accent)] text-white font-semibold'
                    : 'bg-[var(--surface-alt)] border-[var(--line)] text-[var(--text)] hover:border-[var(--accent)]'
                }`}
              >
                {tag}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
