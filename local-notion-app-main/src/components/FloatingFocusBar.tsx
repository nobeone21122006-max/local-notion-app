// src/components/FloatingFocusBar.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Play,
  Pause,
  RotateCcw,
  Check,
  Volume2,
  VolumeX,
  PictureInPicture2,
  ExternalLink,
  Timer,
  X,
  ChevronDown,
  Plus,
  Monitor,
} from 'lucide-react';
import { db, type FocusMode } from '../db';
import {
  FOCUS_PRESETS,
  formatClock,
  useFocus,
} from '../contexts/FocusContext';
import {
  AMBIENT_SOUNDS,
  type AmbientSoundType,
} from '../utils/ambientAudio';
import { useIsMobile } from '../hooks/useIsMobile';

interface DocumentPiPApi {
  requestWindow: (options?: { width?: number; height?: number }) => Promise<Window>;
  window?: Window | null;
}

function getDocumentPiP(): DocumentPiPApi | null {
  if (typeof window === 'undefined') return null;
  const api = (window as unknown as { documentPictureInPicture?: DocumentPiPApi })
    .documentPictureInPicture;
  return api && typeof api.requestWindow === 'function' ? api : null;
}

function copyStylesToWindow(targetDoc: Document, theme: 'light' | 'dark') {
  targetDoc.documentElement.setAttribute('data-theme', theme);
  targetDoc.title = 'Focus · Local Notion';

  // Copy toàn bộ stylesheet hiện tại để cửa sổ nổi đồng bộ màu giấy kem / tối
  Array.from(document.styleSheets).forEach((sheet) => {
    try {
      const rules = Array.from(sheet.cssRules)
        .map((r) => r.cssText)
        .join('\n');
      const style = targetDoc.createElement('style');
      style.textContent = rules;
      targetDoc.head.appendChild(style);
    } catch {
      if (sheet.href) {
        const link = targetDoc.createElement('link');
        link.rel = 'stylesheet';
        link.href = sheet.href;
        targetDoc.head.appendChild(link);
      }
    }
  });

  const baseStyle = targetDoc.createElement('style');
  baseStyle.textContent = `
    html, body, #pip-mount {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: var(--surface);
      color: var(--text);
      font-family: 'Be Vietnam Pro', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    }
  `;
  targetDoc.head.appendChild(baseStyle);
}

interface FloatingHudContentProps {
  todayMinutes: number;
  todaySessionsCount: number;
  isPopupFallback?: boolean;
  onCloseWindow: () => void;
}

function FloatingHudContent({
  todayMinutes,
  todaySessionsCount,
  isPopupFallback,
  onCloseWindow,
}: FloatingHudContentProps) {
  const {
    mode,
    phase,
    taskTitle,
    isRunning,
    displaySeconds,
    progressRatio,
    sound,
    setMode,
    switchPhase,
    toggleRun,
    resetTimer,
    finishAndLogSession,
    setSound,
    setTaskTitle,
  } = useFocus();

  const [quickNote, setQuickNote] = useState('');
  const [savedToast, setSavedToast] = useState(false);

  const handleSaveQuickNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickNote.trim()) return;
    await db.quickNotes.add({
      text: quickNote.trim(),
      createdAt: Date.now(),
    });
    setQuickNote('');
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 1500);
  };

  const cycleSound = () => {
    const idx = AMBIENT_SOUNDS.findIndex((s) => s.id === sound);
    const next = AMBIENT_SOUNDS[(idx + 1) % AMBIENT_SOUNDS.length];
    setSound(next.id);
  };

  const currentSoundLabel =
    AMBIENT_SOUNDS.find((s) => s.id === sound)?.label || 'Tắt';

  return (
    <div className="flocus-pip-shell">
      <div className="flocus-pip-topbar">
        <span className="flocus-pip-badge">
          {mode === 'stopwatch'
            ? '⏱ Đếm giờ'
            : phase === 'focus'
            ? '🔥 Tập trung'
            : '☕ Nghỉ ngắn'}
        </span>
        <span className="flocus-pip-meta">
          Hôm nay: {todayMinutes}p ({todaySessionsCount} phiên)
        </span>
        <button
          type="button"
          className="flocus-pip-close"
          onClick={onCloseWindow}
          title="Đóng cửa sổ nổi"
        >
          <X size={14} />
        </button>
      </div>

      <input
        className="flocus-pip-task-input"
        value={taskTitle}
        onChange={(e) => setTaskTitle(e.target.value)}
        placeholder="Đang làm việc gì..."
      />

      <div className="flocus-pip-clock">{formatClock(displaySeconds)}</div>

      <div className="flocus-pip-progress-track">
        <div
          className="flocus-pip-progress-fill"
          style={{ width: `${Math.round(progressRatio * 100)}%` }}
        />
      </div>

      <div className="flocus-pip-controls">
        <button
          type="button"
          className={`flocus-pip-primary ${isRunning ? 'running' : ''}`}
          onClick={toggleRun}
        >
          {isRunning ? <Pause size={14} /> : <Play size={14} />}
          <span>{isRunning ? 'Tạm dừng' : 'Bắt đầu'}</span>
        </button>

        <button
          type="button"
          className="flocus-pip-btn"
          onClick={resetTimer}
          title="Đặt lại đồng hồ"
        >
          <RotateCcw size={14} />
        </button>

        <button
          type="button"
          className="flocus-pip-btn"
          onClick={() => void finishAndLogSession()}
          title="Hoàn thành & lưu phút tập trung"
        >
          <Check size={14} />
        </button>

        <button
          type="button"
          className={`flocus-pip-btn ${sound !== 'off' ? 'active' : ''}`}
          onClick={cycleSound}
          title={`Âm thanh nền: ${currentSoundLabel} (bấm để đổi)`}
        >
          {sound === 'off' ? <VolumeX size={14} /> : <Volume2 size={14} />}
        </button>
      </div>

      <div className="flocus-pip-modes">
        {(Object.keys(FOCUS_PRESETS) as FocusMode[]).map((m) => (
          <button
            key={m}
            type="button"
            className={`flocus-mode-chip ${mode === m ? 'active' : ''}`}
            onClick={() => setMode(m)}
          >
            {FOCUS_PRESETS[m].shortLabel}
          </button>
        ))}
        {mode !== 'stopwatch' && (
          <button
            type="button"
            className="flocus-mode-chip"
            onClick={() => switchPhase(phase === 'focus' ? 'break' : 'focus')}
            title="Đổi giữa Tập trung / Nghỉ"
          >
            {phase === 'focus' ? 'Sang nghỉ' : 'Sang học'}
          </button>
        )}
      </div>

      <form className="flocus-pip-capture" onSubmit={handleSaveQuickNote}>
        <input
          type="text"
          value={quickNote}
          onChange={(e) => setQuickNote(e.target.value)}
          placeholder={
            savedToast
              ? '✓ Đã lưu vào Ghi chú nhanh!'
              : 'Bắt ý tưởng nhanh (Enter)...'
          }
        />
        <button type="submit" title="Lưu nhanh">
          <Plus size={13} />
        </button>
      </form>

      {isPopupFallback && (
        <div className="flocus-pip-hint">
          Mẹo Ubuntu: nhấn <kbd>Alt</kbd>+<kbd>Space</kbd> → <strong>Always on Top</strong> để ghim nổi.
        </div>
      )}
    </div>
  );
}

export function FloatingFocusBar({ theme }: { theme: 'light' | 'dark' }) {
  const isMobile = useIsMobile();
  const {
    mode,
    phase,
    taskTitle,
    isRunning,
    displaySeconds,
    progressRatio,
    sound,
    volume,
    dockOpen,
    setDockOpen,
    setTaskTitle,
    setMode,
    switchPhase,
    toggleRun,
    resetTimer,
    finishAndLogSession,
    setSound,
    setVolume,
  } = useFocus();

  // Thống kê tập trung hôm nay
  const todaySessions =
    useLiveQuery(() => {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      return db.focusSessions
        .where('startedAt')
        .aboveOrEqual(startOfDay.getTime())
        .toArray();
    }, []) ?? [];

  const todayMinutes = useMemo(() => {
    const totalSec = todaySessions.reduce((acc, s) => acc + (s.durationSec || 0), 0);
    return Math.round(totalSec / 60);
  }, [todaySessions]);

  // Trạng thái cửa sổ nổi tương tác (Document PiP hoặc Mini Popup)
  const [floatingWin, setFloatingWin] = useState<Window | null>(null);
  const [floatingContainer, setFloatingContainer] = useState<HTMLElement | null>(null);
  const [isPopupFallback, setIsPopupFallback] = useState(false);

  // Trạng thái HUD Video PiP (dành riêng cho Firefox để luôn nổi đè lên mọi web/app)
  const [videoHudActive, setVideoHudActive] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const supportsDocPiP = useMemo(() => Boolean(getDocumentPiP()), []);

  // Đồng bộ theme cho cửa sổ nổi nếu user đổi Sáng/Tối
  useEffect(() => {
    if (floatingWin && !floatingWin.closed) {
      floatingWin.document.documentElement.setAttribute('data-theme', theme);
    }
  }, [theme, floatingWin]);

  // Đóng cửa sổ nổi sạch sẽ khi unmount
  useEffect(() => {
    return () => {
      if (floatingWin && !floatingWin.closed) {
        floatingWin.close();
      }
    };
  }, [floatingWin]);

  const closeFloatingWindow = useCallback(() => {
    if (floatingWin && !floatingWin.closed) {
      floatingWin.close();
    }
    setFloatingWin(null);
    setFloatingContainer(null);
    setIsPopupFallback(false);
  }, [floatingWin]);

  const mountPortalWindow = useCallback(
    (win: Window, popupFallback: boolean) => {
      copyStylesToWindow(win.document, theme);
      const mount = win.document.createElement('div');
      mount.id = 'pip-mount';
      win.document.body.appendChild(mount);

      const handleClosed = () => {
        setFloatingWin(null);
        setFloatingContainer(null);
        setIsPopupFallback(false);
      };
      win.addEventListener('pagehide', handleClosed);
      win.addEventListener('beforeunload', handleClosed);

      setFloatingWin(win);
      setFloatingContainer(mount);
      setIsPopupFallback(popupFallback);
    },
    [theme]
  );

  // Mở Cửa sổ nổi Document PiP (Chrome/Edge/Brave) hoặc Popup tương tác (Firefox)
  const openInteractiveWindow = async () => {
    if (floatingWin && !floatingWin.closed) {
      floatingWin.focus();
      return;
    }

    const docPiP = getDocumentPiP();
    if (docPiP) {
      try {
        const pipWin = await docPiP.requestWindow({ width: 340, height: 290 });
        mountPortalWindow(pipWin, false);
        return;
      } catch {
        // Fallback xuống popup nếu bị từ chối
      }
    }

    const popup = window.open(
      '',
      'LocalNotionFocusHUD',
      'width=350,height=320,menubar=no,toolbar=no,location=no,status=no,resizable=yes'
    );
    if (!popup) {
      alert('Trình duyệt đang chặn cửa sổ bật lên (popup). Hãy cho phép popup cho trang này.');
      return;
    }
    popup.document.open();
    popup.document.write('<!doctype html><html><head></head><body></body></html>');
    popup.document.close();
    mountPortalWindow(popup, true);
  };

  // Vẽ HUD đồng hồ lên Canvas -> đẩy vào Video PiP (đặc biệt hiệu quả trên Firefox!)
  const drawCanvasHud = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const isDark = theme === 'dark';

    // Nền sổ tay giấy kem / tối
    ctx.fillStyle = isDark ? '#231f1a' : '#fcf9f2';
    ctx.fillRect(0, 0, w, h);

    // Viền khung
    ctx.strokeStyle = isDark ? '#3a332a' : '#e5dcc8';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);

    // Chấm bi trang trí mờ
    ctx.fillStyle = isDark ? 'rgba(200,168,112,0.08)' : 'rgba(124,113,98,0.12)';
    for (let x = 24; x < w; x += 28) {
      for (let y = 24; y < h; y += 28) {
        ctx.beginPath();
        ctx.arc(x, y, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Nhãn trạng thái góc trên trái
    const phaseLabel =
      mode === 'stopwatch'
        ? 'BẤM GIỜ'
        : phase === 'focus'
        ? 'TẬP TRUNG'
        : 'NGHỈ NGẮN';
    const pillColor =
      phase === 'break' && mode !== 'stopwatch'
        ? '#2f855a'
        : isRunning
        ? '#e46548'
        : '#635336';

    ctx.fillStyle = pillColor;
    ctx.beginPath();
    ctx.roundRect(32, 26, 152, 34, 17);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isRunning ? `● ${phaseLabel}` : `❚❚ ${phaseLabel}`, 108, 44);

    // Thống kê hôm nay góc trên phải
    ctx.fillStyle = isDark ? '#a69c8d' : '#7c7162';
    ctx.font = '600 16px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`Hôm nay: ${todayMinutes} phút`, w - 32, 44);

    // Đồng hồ lớn giữa màn hình
    ctx.fillStyle = isDark ? '#ece6db' : '#2c2620';
    ctx.font = '800 112px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(formatClock(displaySeconds), w / 2, 165);

    // Tên việc đang tập trung
    const cleanTitle =
      taskTitle.length > 38 ? taskTitle.slice(0, 37) + '…' : taskTitle || 'Local Notion Focus';
    ctx.fillStyle = isDark ? '#c8a870' : '#635336';
    ctx.font = '600 22px sans-serif';
    ctx.fillText(cleanTitle, w / 2, 250);

    // Thanh tiến độ ở đáy
    const barX = 48;
    const barY = 296;
    const barW = w - 96;
    const barH = 14;
    ctx.fillStyle = isDark ? '#3a332a' : '#e5dcc8';
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 7);
    ctx.fill();

    const fillW = Math.max(14, Math.round(barW * progressRatio));
    ctx.fillStyle = pillColor;
    ctx.beginPath();
    ctx.roundRect(barX, barY, fillW, barH, 7);
    ctx.fill();
  }, [theme, mode, phase, isRunning, todayMinutes, displaySeconds, taskTitle, progressRatio]);

  // Khi bật HUD Video PiP: gắn stream từ canvas vào video và vẽ lại mỗi khi đồng hồ đổi
  useEffect(() => {
    if (!videoHudActive) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (document.pictureInPictureElement && document.exitPictureInPicture) {
        void document.exitPictureInPicture().catch(() => {});
      }
      return;
    }

    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;

    drawCanvasHud();

    if (!streamRef.current) {
      const capture = (canvas as unknown as { captureStream?: (fps?: number) => MediaStream })
        .captureStream;
      if (typeof capture === 'function') {
        const stream = capture.call(canvas, 2);
        streamRef.current = stream;
        video.srcObject = stream;
        void video.play().catch(() => {});
      }
    }
  }, [videoHudActive, drawCanvasHud]);

  // Vẽ lại mỗi giây (hoặc ngay khi đổi trạng thái) trong khi Video HUD đang mở
  useEffect(() => {
    if (!videoHudActive) return;
    drawCanvasHud();
  }, [videoHudActive, drawCanvasHud, displaySeconds, isRunning, taskTitle, phase, theme]);

  const handleToggleVideoHud = async () => {
    if (videoHudActive) {
      setVideoHudActive(false);
      return;
    }
    setVideoHudActive(true);
    // Nếu trình duyệt hỗ trợ requestPictureInPicture trực tiếp (Chrome/Edge), mở luôn
    window.setTimeout(async () => {
      const video = videoRef.current;
      if (video && typeof video.requestPictureInPicture === 'function') {
        try {
          await video.play();
          await video.requestPictureInPicture();
        } catch {
          // Trên Firefox người dùng sẽ bấm nút PiP xanh mặc định của Firefox trên khung video
        }
      }
    }, 150);
  };

  if (isMobile) {
    const showMiniBar = isRunning || (mode === 'stopwatch' && displaySeconds > 0);
    return (
      <>
        {showMiniBar && !dockOpen && (
          <div
            className="mobile-mini-focus-bar"
            onClick={() => setDockOpen(true)}
          >
            <div className="mobile-mini-focus-progress">
              <div
                style={{ width: `${Math.round(progressRatio * 100)}%` }}
              />
            </div>
            <div className="mobile-mini-focus-left">
              <span className={`mobile-mini-dot ${isRunning ? 'live' : ''}`} />
              <strong className="mobile-mini-clock">
                {formatClock(displaySeconds)}
              </strong>
              <span className="mobile-mini-title">
                {taskTitle || 'Đang tập trung'}
              </span>
            </div>
            <div
              className="mobile-mini-focus-actions"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="mobile-mini-btn"
                onClick={toggleRun}
                aria-label={isRunning ? 'Tạm dừng' : 'Tiếp tục'}
              >
                {isRunning ? <Pause size={15} /> : <Play size={15} />}
              </button>
              <button
                type="button"
                className="mobile-mini-btn"
                onClick={resetTimer}
                aria-label="Đặt lại"
              >
                <X size={15} />
              </button>
            </div>
          </div>
        )}

        {dockOpen && (
          <div
            className="mobile-sheet-backdrop"
            style={{ zIndex: 9920 }}
            onClick={() => setDockOpen(false)}
          >
            <div
              className="mobile-sheet-panel mobile-focus-sheet"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mobile-sheet-handle" />
              <div className="mobile-sheet-header">
                <div className="focus-dock-title">
                  <Timer size={16} />
                  <span>Focus Timer</span>
                  <span className="focus-today-chip">{todayMinutes}p hôm nay</span>
                </div>
                <button
                  type="button"
                  className="mobile-top-icon-btn"
                  onClick={() => setDockOpen(false)}
                >
                  <X size={18} />
                </button>
              </div>

              <div className="mobile-sheet-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <input
                  type="text"
                  className="focus-task-input"
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="Bạn đang tập trung làm gì?"
                />

                <div className="focus-mode-row">
                  {(Object.keys(FOCUS_PRESETS) as FocusMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`focus-mode-btn ${mode === m ? 'active' : ''}`}
                      onClick={() => setMode(m)}
                    >
                      {FOCUS_PRESETS[m].shortLabel}
                    </button>
                  ))}
                </div>

                {mode !== 'stopwatch' && (
                  <div className="focus-phase-tabs">
                    <button
                      type="button"
                      className={phase === 'focus' ? 'active' : ''}
                      onClick={() => switchPhase('focus')}
                    >
                      Tập trung ({FOCUS_PRESETS[mode].focusMin}p)
                    </button>
                    <button
                      type="button"
                      className={phase === 'break' ? 'active' : ''}
                      onClick={() => switchPhase('break')}
                    >
                      Nghỉ ({FOCUS_PRESETS[mode].breakMin}p)
                    </button>
                  </div>
                )}

                <div className="focus-clock-display" style={{ fontSize: 54 }}>
                  {formatClock(displaySeconds)}
                </div>

                <div className="focus-progress-track">
                  <div
                    className="focus-progress-fill"
                    style={{ width: `${Math.round(progressRatio * 100)}%` }}
                  />
                </div>

                <div className="focus-action-row">
                  <button
                    type="button"
                    className={`btn-next-pill focus-start-btn ${isRunning ? 'running' : ''}`}
                    style={{ minHeight: 44 }}
                    onClick={toggleRun}
                  >
                    {isRunning ? <Pause size={16} /> : <Play size={16} />}
                    <span>{isRunning ? 'Tạm dừng' : 'Bắt đầu'}</span>
                  </button>

                  <button
                    type="button"
                    className="focus-square-btn"
                    style={{ width: 44, height: 44 }}
                    onClick={resetTimer}
                    title="Đặt lại đồng hồ"
                  >
                    <RotateCcw size={16} />
                  </button>

                  <button
                    type="button"
                    className="focus-square-btn"
                    style={{ width: 44, height: 44 }}
                    onClick={() => void finishAndLogSession()}
                    title="Hoàn thành & lưu phút đã học"
                  >
                    <Check size={16} />
                  </button>
                </div>

                <div className="focus-sound-box">
                  <div className="focus-sound-top">
                    <span className="focus-sound-label">
                      {sound === 'off' ? <VolumeX size={14} /> : <Volume2 size={14} />}
                      Âm thanh nền offline
                    </span>
                    <select
                      className="focus-sound-select"
                      value={sound}
                      onChange={(e) => setSound(e.target.value as AmbientSoundType)}
                    >
                      {AMBIENT_SOUNDS.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  {sound !== 'off' && (
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={volume}
                      onChange={(e) => setVolume(Number(e.target.value))}
                      className="focus-volume-slider"
                    />
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <>
      {/* Nút thu gọn / Khung Focus Dock nổi góc dưới phải */}
      <div className={`focus-dock-root ${dockOpen ? 'open' : 'collapsed'}`}>
        {!dockOpen ? (
          <div className="focus-pill-bar">
            <button
              type="button"
              className={`focus-pill-main ${isRunning ? 'running' : ''}`}
              onClick={() => setDockOpen(true)}
              title="Mở bảng Focus Timer & Cửa sổ nổi"
            >
              <Timer size={15} />
              <span className="focus-pill-clock">{formatClock(displaySeconds)}</span>
              {isRunning && <span className="focus-live-dot" />}
            </button>

            <button
              type="button"
              className="focus-pill-icon"
              onClick={toggleRun}
              title={isRunning ? 'Tạm dừng' : 'Bắt đầu tập trung'}
            >
              {isRunning ? <Pause size={14} /> : <Play size={14} />}
            </button>

            <button
              type="button"
              className="focus-pill-icon"
              onClick={() =>
                supportsDocPiP
                  ? void openInteractiveWindow()
                  : (setDockOpen(true), void handleToggleVideoHud())
              }
              title="Mở cửa sổ nổi khi làm việc trên web/app khác"
            >
              <PictureInPicture2 size={14} />
            </button>
          </div>
        ) : (
          <div className="focus-dock-card">
            <div className="focus-dock-header">
              <div className="focus-dock-title">
                <Timer size={15} />
                <span>Focus Mode</span>
                <span className="focus-today-chip">{todayMinutes}p hôm nay</span>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setDockOpen(false)}
                title="Thu gọn thành thanh nhỏ"
              >
                <ChevronDown size={15} />
              </button>
            </div>

            <input
              type="text"
              className="focus-task-input"
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="Bạn đang tập trung làm gì?"
            />

            <div className="focus-mode-row">
              {(Object.keys(FOCUS_PRESETS) as FocusMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`focus-mode-btn ${mode === m ? 'active' : ''}`}
                  onClick={() => setMode(m)}
                >
                  {FOCUS_PRESETS[m].shortLabel}
                </button>
              ))}
            </div>

            {mode !== 'stopwatch' && (
              <div className="focus-phase-tabs">
                <button
                  type="button"
                  className={phase === 'focus' ? 'active' : ''}
                  onClick={() => switchPhase('focus')}
                >
                  Tập trung ({FOCUS_PRESETS[mode].focusMin}p)
                </button>
                <button
                  type="button"
                  className={phase === 'break' ? 'active' : ''}
                  onClick={() => switchPhase('break')}
                >
                  Nghỉ ({FOCUS_PRESETS[mode].breakMin}p)
                </button>
              </div>
            )}

            <div className="focus-clock-display">{formatClock(displaySeconds)}</div>

            <div className="focus-progress-track">
              <div
                className="focus-progress-fill"
                style={{ width: `${Math.round(progressRatio * 100)}%` }}
              />
            </div>

            <div className="focus-action-row">
              <button
                type="button"
                className={`btn-next-pill focus-start-btn ${isRunning ? 'running' : ''}`}
                onClick={toggleRun}
              >
                {isRunning ? <Pause size={14} /> : <Play size={14} />}
                <span>{isRunning ? 'Tạm dừng' : 'Bắt đầu'}</span>
              </button>

              <button
                type="button"
                className="focus-square-btn"
                onClick={resetTimer}
                title="Đặt lại đồng hồ"
              >
                <RotateCcw size={14} />
              </button>

              <button
                type="button"
                className="focus-square-btn"
                onClick={() => void finishAndLogSession()}
                title="Hoàn thành & lưu phút đã học vào thống kê"
              >
                <Check size={14} />
              </button>
            </div>

            {/* Âm thanh nền 0 KB (Web Audio API) */}
            <div className="focus-sound-box">
              <div className="focus-sound-top">
                <span className="focus-sound-label">
                  {sound === 'off' ? <VolumeX size={13} /> : <Volume2 size={13} />}
                  Âm thanh nền
                </span>
                <select
                  className="focus-sound-select"
                  value={sound}
                  onChange={(e) => setSound(e.target.value as AmbientSoundType)}
                >
                  {AMBIENT_SOUNDS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              {sound !== 'off' && (
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={volume}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  className="focus-volume-slider"
                />
              )}
            </div>

            {/* Khu vực mở Cửa sổ nổi kiểu Flocus */}
            <div className="focus-pip-section">
              {supportsDocPiP ? (
                <button
                  type="button"
                  className="focus-pip-launch-btn primary"
                  onClick={() => void openInteractiveWindow()}
                >
                  <PictureInPicture2 size={14} />
                  <span>
                    {floatingWin && !floatingWin.closed
                      ? 'Đang mở Cửa sổ nổi (Bấm để hiện)'
                      : 'Bật Cửa sổ nổi Flocus (PiP)'}
                  </span>
                </button>
              ) : (
                <div className="focus-firefox-pip-grid">
                  <button
                    type="button"
                    className={`focus-pip-launch-btn ${videoHudActive ? 'active' : 'primary'}`}
                    onClick={() => void handleToggleVideoHud()}
                    title="Tạo luồng đồng hồ để bật Picture-in-Picture nổi đè lên mọi web/app trên Firefox"
                  >
                    <Monitor size={14} />
                    <span>{videoHudActive ? 'Tắt HUD PiP' : 'Nổi trên mọi app (PiP)'}</span>
                  </button>

                  <button
                    type="button"
                    className="focus-pip-launch-btn"
                    onClick={() => void openInteractiveWindow()}
                    title="Mở cửa sổ nhỏ có đủ nút bấm & ghi chú nhanh"
                  >
                    <ExternalLink size={14} />
                    <span>Popup tương tác</span>
                  </button>
                </div>
              )}

              {/* Khung Video Canvas ẩn/hiện cho Firefox bật nút PiP bản địa */}
              {videoHudActive && (
                <div className="focus-video-hud-box">
                  <canvas
                    ref={canvasRef}
                    width={640}
                    height={340}
                    style={{ display: 'none' }}
                  />
                  <video
                    ref={videoRef}
                    muted
                    playsInline
                    autoPlay
                    className="focus-video-preview"
                  />
                  <p className="focus-video-tip">
                    Rê chuột vào khung trên → bấm biểu tượng <strong>PiP</strong> của Firefox (hoặc chuột phải → <em>Xem ở chế độ Hình trong hình</em>) để nổi trên mọi tab &amp; ứng dụng.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Render nội dung tương tác vào cửa sổ nổi (Document PiP / Mini Popup) */}
      {floatingContainer &&
        createPortal(
          <FloatingHudContent
            todayMinutes={todayMinutes}
            todaySessionsCount={todaySessions.length}
            isPopupFallback={isPopupFallback}
            onCloseWindow={closeFloatingWindow}
          />,
          floatingContainer
        )}
    </>
  );
}
