import { useEffect } from 'react';

export const PLUM_CREST_SRC = '/assets/aistudio/image_7db22bb4.png';

interface PlumCrestOverlayProps {
  onComplete: () => void;
}

export function PlumCrestOverlay({ onComplete }: PlumCrestOverlayProps) {
  useEffect(() => {
    const timer = window.setTimeout(onComplete, 3800);
    return () => window.clearTimeout(timer);
  }, [onComplete]);

  return (
    <div
      role="presentation"
      onClick={onComplete}
      className="plum-overlay-bg fixed inset-0 z-[100] bg-black flex items-center justify-center px-4 cursor-pointer select-none overflow-hidden"
    >
      <div className="relative flex items-center justify-center w-[min(86vw,35rem)] h-[min(86vw,35rem)]">
        <img
          src={PLUM_CREST_SRC}
          alt="화산 매화 문장"
          className="plum-overlay-crest w-full h-full object-contain drop-shadow-[0_0_52px_rgba(244,63,94,0.5)]"
        />
        <p className="plum-overlay-text absolute inset-0 z-10 flex items-center justify-center text-white leading-none whitespace-nowrap pl-[0.12em]">
          화산이여..
        </p>
      </div>
    </div>
  );
}
