import { Moon, Sun } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChatScreen } from './components/ChatScreen.tsx';
import { MatchScreen } from './components/MatchScreen.tsx';
import { PlumCrestOverlay } from './components/PlumCrestOverlay.tsx';
import { PlumPetals } from './components/PlumPetals.tsx';
import { useMajuApp } from './hooks/useMajuApp.ts';
import { loadTheme, saveTheme, type ThemeMode } from './lib/storage.ts';

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [plumActive, setPlumActive] = useState(false);
  const [showCrestOverlay, setShowCrestOverlay] = useState(false);
  const lastThemeTapRef = useRef<number>(0);
  const app = useMajuApp();

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    saveTheme(theme);
  }, [theme]);

  const handleThemeButtonClick = useCallback(() => {
    const now = Date.now();
    const isDoubleTap = now - lastThemeTapRef.current <= 420;
    lastThemeTapRef.current = isDoubleTap ? 0 : now;

    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

    if (isDoubleTap) {
      if (!plumActive) {
        // Play dramatic black-screen "화산이여.." crest reveal, with petals ready behind it
        setPlumActive(true);
        setShowCrestOverlay(true);
      } else {
        setPlumActive(false);
        setShowCrestOverlay(false);
        app.showToast('매화가 졌습니다.', 'info');
      }
    }
  }, [plumActive, app]);

  const handleOverlayComplete = useCallback(() => {
    setShowCrestOverlay(false);
  }, []);

  const handleCopyInvite = useCallback(() => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(window.location.href)
        .then(() => app.showToast('초대 링크가 복사되었습니다.', 'success'))
        .catch(() => app.showToast('주소창 링크를 직접 복사해 주세요.', 'info'));
    } else {
      app.showToast('주소창 링크를 직접 복사해 주세요.', 'info');
    }
  }, [app]);

  const statusText =
    app.connectionState === 'connected'
      ? `접속 ${app.stats.count}명 · 대기 ${app.stats.waiting}명`
      : app.connectionState === 'reconnecting'
        ? '재연결 중...'
        : '연결 중...';

  return (
    <div className="h-[100dvh] flex flex-col overflow-hidden relative">
      {/* Secret plum blossom petals fluttering behind the start screen */}
      {plumActive && app.phase === 'idle' && <PlumPetals />}

      {/* Dramatic black screen "화산이여.." reveal overlay */}
      {showCrestOverlay && <PlumCrestOverlay onComplete={handleOverlayComplete} />}

      {/* Ultra-clean floating header */}
      <header className="relative z-10 h-14 shrink-0 px-5 sm:px-8 flex items-center justify-end max-w-[920px] w-full mx-auto">
        <div className="flex items-center gap-3">
          <span className="text-xs font-medium text-[var(--muted)] tabular-nums whitespace-nowrap">
            {statusText}
          </span>
          <button
            type="button"
            onClick={handleThemeButtonClick}
            aria-label={theme === 'dark' ? '라이트 모드' : '다크 모드'}
            className="w-8 h-8 rounded-full bg-[var(--card)] border border-[var(--line)] flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)] cursor-pointer select-none"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
        </div>
      </header>

      {/* Main centered open canvas */}
      <main
        className={`relative z-10 flex-1 min-h-0 px-4 sm:px-6 pb-5 sm:pb-8 flex flex-col ${
          app.phase === 'in_room' ? 'justify-stretch' : 'justify-center overflow-y-auto chat-scroll'
        }`}
      >
        {app.phase === 'in_room' && app.activeRoom ? (
          <ChatScreen
            room={app.activeRoom}
            myNick={app.myNick}
            clientId={app.clientId}
            onSendMessage={app.sendMessage}
            onTyping={app.notifyTyping}
            onToggleReaction={app.toggleReaction}
            onSkip={app.skipPartner}
            onLeave={app.leaveRoom}
            onReport={app.reportPartner}
          />
        ) : (
          <MatchScreen
            phase={app.phase}
            connectionState={app.connectionState}
            stats={app.stats}
            queueJoinedAt={app.queueJoinedAt}
            endedReason={app.endedReason}
            lastEndedRoom={app.lastEndedRoom}
            onStartMatching={app.startMatching}
            onForceRandom={app.forceRandomMatch}
            onCancelMatching={app.cancelMatching}
            onResetEnded={app.resetEnded}
            onCopyInvite={handleCopyInvite}
            onShowToast={app.showToast}
          />
        )}
      </main>

      {/* Transient toast */}
      {app.toast && (
        <button
          type="button"
          onClick={app.dismissToast}
          role="status"
          aria-live="polite"
          className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full text-xs font-semibold shadow-md cursor-pointer ${
            app.toast.tone === 'error'
              ? 'bg-[#DC2626] text-white'
              : app.toast.tone === 'success'
                ? 'bg-[var(--accent-dark)] text-white'
                : 'bg-[#4a0c1d] text-white dark:bg-[var(--warm)] dark:text-[#3f0a19]'
          }`}
        >
          {app.toast.text}
        </button>
      )}
    </div>
  );
}
