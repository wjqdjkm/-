import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { MAX_REPORT_DETAIL_LENGTH, REPORT_REASONS } from '../../shared/protocol.ts';

interface ReportModalProps {
  partnerNickname: string;
  onClose: () => void;
  onSubmit: (reason: string, detail: string, block: boolean) => void;
}

export function ReportModal({ partnerNickname, onClose, onSubmit }: ReportModalProps) {
  const [reason, setReason] = useState<string>(REPORT_REASONS[0]);
  const [detail, setDetail] = useState('');
  const [block, setBlock] = useState(true);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(reason, detail.trim(), block);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-[var(--card)] border-2 border-[var(--line)] p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 mb-3">
          <div>
            <h2 id="report-modal-title" className="text-base font-bold text-[var(--text)]">
              신고 및 차단
            </h2>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              상대방에 대한 신고 사유를 선택해 주세요.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--muted)] hover:bg-[var(--accent-soft)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1.5">
            {REPORT_REASONS.map((item) => {
              const checked = reason === item;
              return (
                <label
                  key={item}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs cursor-pointer transition-colors ${
                    checked
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-dark)] dark:text-[#ffe4e6] font-semibold'
                      : 'border-[var(--line)] bg-white dark:bg-[#361b25] text-[var(--text)]'
                  }`}
                >
                  <input
                    type="radio"
                    name="report-reason"
                    checked={checked}
                    onChange={() => setReason(item)}
                    className="accent-[var(--accent)]"
                  />
                  <span>{item}</span>
                </label>
              );
            })}
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-[var(--muted)]">
              <label htmlFor="report-detail">상세 설명 (선택)</label>
              <span className="tabular-nums">{detail.length}/{MAX_REPORT_DETAIL_LENGTH}</span>
            </div>
            <textarea
              id="report-detail"
              rows={2}
              maxLength={MAX_REPORT_DETAIL_LENGTH}
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              placeholder="간단한 내용을 남겨 주세요."
              className="w-full px-3 py-2 rounded-xl border border-[var(--line)] bg-white dark:bg-[#361b25] text-xs text-[var(--text)] placeholder:text-[var(--muted)] resize-none"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-[var(--muted)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={block}
              onChange={(e) => setBlock(e.target.checked)}
              className="h-4 w-4 rounded accent-[var(--accent)]"
            />
            차단하고 대화 나가기
          </label>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-dark)] dark:text-[#ffe4e6] text-xs font-semibold cursor-pointer"
            >
              취소
            </button>
            <button
              type="submit"
              className="h-9 px-4 rounded-xl bg-[var(--danger)] text-white text-xs font-bold cursor-pointer"
            >
              신고 제출
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
