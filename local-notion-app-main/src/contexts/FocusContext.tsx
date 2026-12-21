// src/contexts/FocusContext.tsx
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { db, type FocusMode } from '../db';
import {
  ambientAudio,
  type AmbientSoundType,
} from '../utils/ambientAudio';

export type FocusPhase = 'focus' | 'break';

export interface FocusPreset {
  mode: FocusMode;
  label: string;
  shortLabel: string;
  focusMin: number;
  breakMin: number;
}

export interface FocusTaskMeta {
  taskId?: number | null;
  areaId?: number | null;
  goalId?: number | null;
}

export const FOCUS_PRESETS: Record<FocusMode, FocusPreset> = {
  pomodoro: {
    mode: 'pomodoro',
    label: 'Pomodoro (25/5)',
    shortLabel: '25/5',
    focusMin: 25,
    breakMin: 5,
  },
  animedoro: {
    mode: 'animedoro',
    label: 'Animedoro (45/15)',
    shortLabel: '45/15',
    focusMin: 45,
    breakMin: 15,
  },
  deep: {
    mode: 'deep',
    label: 'Deep Work (60/10)',
    shortLabel: '60/10',
    focusMin: 60,
    breakMin: 10,
  },
  stopwatch: {
    mode: 'stopwatch',
    label: 'Bấm giờ (Stopwatch)',
    shortLabel: 'Đếm tăng',
    focusMin: 0,
    breakMin: 0,
  },
};

const STORAGE_KEY = 'local_notion_focus_state_v1';

interface PersistedFocusState {
  mode: FocusMode;
  phase: FocusPhase;
  taskTitle: string;
  taskId: number | null;
  areaId: number | null;
  goalId: number | null;
  isRunning: boolean;
  remainingSec: number;
  elapsedSec: number;
  endAt: number | null;
  stopwatchAnchorAt: number | null;
  sessionStartedAt: number | null;
  sound: AmbientSoundType;
  volume: number;
}

function loadInitialState(): PersistedFocusState {
  const fallback: PersistedFocusState = {
    mode: 'pomodoro',
    phase: 'focus',
    taskTitle: 'Tập trung học & làm việc',
    taskId: null,
    areaId: null,
    goalId: null,
    isRunning: false,
    remainingSec: 25 * 60,
    elapsedSec: 0,
    endAt: null,
    stopwatchAnchorAt: null,
    sessionStartedAt: null,
    sound: 'off',
    volume: 0.35,
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedFocusState>;
    const mode: FocusMode =
      parsed.mode && FOCUS_PRESETS[parsed.mode] ? parsed.mode : 'pomodoro';
    const phase: FocusPhase = parsed.phase === 'break' ? 'break' : 'focus';
    let isRunning = Boolean(parsed.isRunning);
    let remainingSec =
      typeof parsed.remainingSec === 'number' && parsed.remainingSec >= 0
        ? parsed.remainingSec
        : FOCUS_PRESETS[mode].focusMin * 60;
    let elapsedSec =
      typeof parsed.elapsedSec === 'number' && parsed.elapsedSec >= 0
        ? parsed.elapsedSec
        : 0;
    let endAt = typeof parsed.endAt === 'number' ? parsed.endAt : null;
    let stopwatchAnchorAt =
      typeof parsed.stopwatchAnchorAt === 'number' ? parsed.stopwatchAnchorAt : null;

    if (isRunning) {
      if (mode === 'stopwatch' && stopwatchAnchorAt) {
        elapsedSec = Math.max(0, Math.floor((Date.now() - stopwatchAnchorAt) / 1000));
      } else if (mode !== 'stopwatch' && endAt) {
        const diff = Math.ceil((endAt - Date.now()) / 1000);
        if (diff <= 0) {
          isRunning = false;
          endAt = null;
          remainingSec =
            (phase === 'focus'
              ? FOCUS_PRESETS[mode].focusMin
              : FOCUS_PRESETS[mode].breakMin) * 60;
        } else {
          remainingSec = diff;
        }
      }
    }

    return {
      mode,
      phase,
      taskTitle: parsed.taskTitle || fallback.taskTitle,
      taskId: typeof parsed.taskId === 'number' ? parsed.taskId : null,
      areaId: typeof parsed.areaId === 'number' ? parsed.areaId : null,
      goalId: typeof parsed.goalId === 'number' ? parsed.goalId : null,
      isRunning,
      remainingSec,
      elapsedSec,
      endAt,
      stopwatchAnchorAt,
      sessionStartedAt:
        typeof parsed.sessionStartedAt === 'number' ? parsed.sessionStartedAt : null,
      sound: parsed.sound || 'off',
      volume: typeof parsed.volume === 'number' ? parsed.volume : 0.35,
    };
  } catch {
    return fallback;
  }
}

export function formatClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

async function recordCompletedFocusSession(params: {
  taskTitle: string;
  mode: FocusMode;
  startedAt: number;
  durationSec: number;
  meta: FocusTaskMeta;
}) {
  await db.focusSessions.add({
    taskTitle: params.taskTitle.trim() || 'Phiên tập trung',
    mode: params.mode,
    startedAt: params.startedAt,
    durationSec: params.durationSec,
    completed: true,
    taskId: params.meta.taskId ?? null,
    areaId: params.meta.areaId ?? null,
    goalId: params.meta.goalId ?? null,
  });

  if (params.meta.taskId) {
    const existing = await db.tasks.get(params.meta.taskId);
    if (existing) {
      await db.tasks.update(params.meta.taskId, {
        completedPomos: (existing.completedPomos || 0) + 1,
        updatedAt: Date.now(),
      });
    }
  }
}

interface FocusContextValue {
  mode: FocusMode;
  phase: FocusPhase;
  taskTitle: string;
  isRunning: boolean;
  displaySeconds: number;
  progressRatio: number;
  sound: AmbientSoundType;
  volume: number;
  dockOpen: boolean;
  setDockOpen: (open: boolean) => void;
  setTaskTitle: (title: string) => void;
  setMode: (mode: FocusMode) => void;
  switchPhase: (phase: FocusPhase) => void;
  toggleRun: () => void;
  resetTimer: () => void;
  startTaskFocus: (title: string, meta?: FocusTaskMeta) => void;
  finishAndLogSession: () => Promise<void>;
  setSound: (sound: AmbientSoundType) => void;
  setVolume: (vol: number) => void;
}

const FocusContext = createContext<FocusContextValue | null>(null);

export function FocusProvider({ children }: { children: React.ReactNode }) {
  const initial = useMemo(() => loadInitialState(), []);

  const [mode, setModeState] = useState<FocusMode>(initial.mode);
  const [phase, setPhaseState] = useState<FocusPhase>(initial.phase);
  const [taskTitle, setTaskTitle] = useState<string>(initial.taskTitle);
  const [taskMeta, setTaskMeta] = useState<FocusTaskMeta>({
    taskId: initial.taskId,
    areaId: initial.areaId,
    goalId: initial.goalId,
  });
  const [isRunning, setIsRunning] = useState<boolean>(initial.isRunning);
  const [remainingSec, setRemainingSec] = useState<number>(initial.remainingSec);
  const [elapsedSec, setElapsedSec] = useState<number>(initial.elapsedSec);
  const [endAt, setEndAt] = useState<number | null>(initial.endAt);
  const [stopwatchAnchorAt, setStopwatchAnchorAt] = useState<number | null>(
    initial.stopwatchAnchorAt
  );
  const [sessionStartedAt, setSessionStartedAt] = useState<number | null>(
    initial.sessionStartedAt
  );
  const [sound, setSoundState] = useState<AmbientSoundType>(initial.sound);
  const [volume, setVolumeState] = useState<number>(initial.volume);
  const [dockOpen, setDockOpen] = useState<boolean>(false);

  const taskTitleRef = useRef(taskTitle);
  taskTitleRef.current = taskTitle;
  const taskMetaRef = useRef(taskMeta);
  taskMetaRef.current = taskMeta;
  const sessionStartedRef = useRef(sessionStartedAt);
  sessionStartedRef.current = sessionStartedAt;

  // Lưu trạng thái vào localStorage để không mất phiên khi F5
  useEffect(() => {
    const payload: PersistedFocusState = {
      mode,
      phase,
      taskTitle,
      taskId: taskMeta.taskId ?? null,
      areaId: taskMeta.areaId ?? null,
      goalId: taskMeta.goalId ?? null,
      isRunning,
      remainingSec,
      elapsedSec,
      endAt,
      stopwatchAnchorAt,
      sessionStartedAt,
      sound,
      volume,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore quota error
    }
  }, [
    mode,
    phase,
    taskTitle,
    taskMeta,
    isRunning,
    remainingSec,
    elapsedSec,
    endAt,
    stopwatchAnchorAt,
    sessionStartedAt,
    sound,
    volume,
  ]);

  const notifyCompletion = useCallback((finishedPhase: FocusPhase, title: string) => {
    ambientAudio.playChime();
    if (
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted'
    ) {
      new Notification(
        finishedPhase === 'focus'
          ? 'Hoàn thành phiên tập trung!'
          : 'Hết giờ nghỉ, quay lại thôi!',
        {
          body:
            finishedPhase === 'focus'
              ? `Bạn vừa hoàn thành phiên cho "${title}". Nghỉ ngơi một chút nhé!`
              : 'Sẵn sàng cho phiên tập trung tiếp theo.',
        }
      );
    }
  }, []);

  // Vòng lặp đồng hồ theo mốc thời gian thực
  useEffect(() => {
    if (!isRunning) return;

    const tick = () => {
      if (mode === 'stopwatch') {
        if (stopwatchAnchorAt !== null) {
          setElapsedSec(Math.max(0, Math.floor((Date.now() - stopwatchAnchorAt) / 1000)));
        }
        return;
      }

      if (endAt !== null) {
        const left = Math.ceil((endAt - Date.now()) / 1000);
        if (left <= 0) {
          setIsRunning(false);
          setEndAt(null);

          if (phase === 'focus') {
            const totalFocusSec = FOCUS_PRESETS[mode].focusMin * 60;
            void recordCompletedFocusSession({
              taskTitle: taskTitleRef.current,
              mode,
              startedAt: sessionStartedRef.current || Date.now() - totalFocusSec * 1000,
              durationSec: totalFocusSec,
              meta: taskMetaRef.current,
            });
            notifyCompletion('focus', taskTitleRef.current);
            setPhaseState('break');
            setRemainingSec(FOCUS_PRESETS[mode].breakMin * 60);
          } else {
            notifyCompletion('break', taskTitleRef.current);
            setPhaseState('focus');
            setRemainingSec(FOCUS_PRESETS[mode].focusMin * 60);
          }
          setSessionStartedAt(null);
        } else {
          setRemainingSec(left);
        }
      }
    };

    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [isRunning, mode, phase, endAt, stopwatchAnchorAt, notifyCompletion]);

  const displaySeconds = mode === 'stopwatch' ? elapsedSec : remainingSec;
  useEffect(() => {
    if (isRunning) {
      const prefix = phase === 'break' && mode !== 'stopwatch' ? '☕' : '⏱';
      document.title = `${prefix} ${formatClock(displaySeconds)} · ${taskTitle || 'Local Notion'}`;
    } else {
      document.title = 'Local Notion';
    }
    return () => {
      document.title = 'Local Notion';
    };
  }, [isRunning, displaySeconds, phase, mode, taskTitle]);

  const setMode = useCallback((nextMode: FocusMode) => {
    setIsRunning(false);
    setEndAt(null);
    setStopwatchAnchorAt(null);
    setSessionStartedAt(null);
    setModeState(nextMode);
    setPhaseState('focus');
    if (nextMode === 'stopwatch') {
      setElapsedSec(0);
      setRemainingSec(0);
    } else {
      setRemainingSec(FOCUS_PRESETS[nextMode].focusMin * 60);
    }
  }, []);

  const switchPhase = useCallback(
    (nextPhase: FocusPhase) => {
      if (mode === 'stopwatch') return;
      setIsRunning(false);
      setEndAt(null);
      setSessionStartedAt(null);
      setPhaseState(nextPhase);
      setRemainingSec(
        (nextPhase === 'focus'
          ? FOCUS_PRESETS[mode].focusMin
          : FOCUS_PRESETS[mode].breakMin) * 60
      );
    },
    [mode]
  );

  const toggleRun = useCallback(() => {
    if (
      typeof Notification !== 'undefined' &&
      Notification.permission === 'default'
    ) {
      void Notification.requestPermission();
    }

    if (isRunning) {
      if (mode === 'stopwatch' && stopwatchAnchorAt !== null) {
        setElapsedSec(Math.max(0, Math.floor((Date.now() - stopwatchAnchorAt) / 1000)));
        setStopwatchAnchorAt(null);
      } else if (endAt !== null) {
        setRemainingSec(Math.max(0, Math.ceil((endAt - Date.now()) / 1000)));
        setEndAt(null);
      }
      setIsRunning(false);
    } else {
      if (sound !== 'off') {
        ambientAudio.setSound(sound);
      }
      if (!sessionStartedRef.current) {
        setSessionStartedAt(Date.now());
      }
      if (mode === 'stopwatch') {
        setStopwatchAnchorAt(Date.now() - elapsedSec * 1000);
      } else {
        const sec =
          remainingSec > 0
            ? remainingSec
            : (phase === 'focus'
                ? FOCUS_PRESETS[mode].focusMin
                : FOCUS_PRESETS[mode].breakMin) * 60;
        setRemainingSec(sec);
        setEndAt(Date.now() + sec * 1000);
      }
      setIsRunning(true);
    }
  }, [isRunning, mode, phase, remainingSec, elapsedSec, endAt, stopwatchAnchorAt, sound]);

  const resetTimer = useCallback(() => {
    setIsRunning(false);
    setEndAt(null);
    setStopwatchAnchorAt(null);
    setSessionStartedAt(null);
    if (mode === 'stopwatch') {
      setElapsedSec(0);
    } else {
      setRemainingSec(
        (phase === 'focus'
          ? FOCUS_PRESETS[mode].focusMin
          : FOCUS_PRESETS[mode].breakMin) * 60
      );
    }
  }, [mode, phase]);

  const startTaskFocus = useCallback(
    (title: string, meta?: FocusTaskMeta) => {
      const clean = title.trim() || 'Tập trung học & làm việc';
      setTaskTitle(clean);
      setTaskMeta({
        taskId: meta?.taskId ?? null,
        areaId: meta?.areaId ?? null,
        goalId: meta?.goalId ?? null,
      });
      setDockOpen(true);

      if (
        typeof Notification !== 'undefined' &&
        Notification.permission === 'default'
      ) {
        void Notification.requestPermission();
      }

      if (mode === 'stopwatch') {
        setElapsedSec(0);
        setStopwatchAnchorAt(Date.now());
      } else {
        const sec = FOCUS_PRESETS[mode].focusMin * 60;
        setPhaseState('focus');
        setRemainingSec(sec);
        setEndAt(Date.now() + sec * 1000);
      }
      setSessionStartedAt(Date.now());
      setIsRunning(true);
      if (sound !== 'off') {
        ambientAudio.setSound(sound);
      }
    },
    [mode, sound]
  );

  const finishAndLogSession = useCallback(async () => {
    let loggedSec = 0;
    if (mode === 'stopwatch') {
      loggedSec =
        isRunning && stopwatchAnchorAt !== null
          ? Math.max(0, Math.floor((Date.now() - stopwatchAnchorAt) / 1000))
          : elapsedSec;
    } else if (phase === 'focus') {
      const fullSec = FOCUS_PRESETS[mode].focusMin * 60;
      const curLeft =
        isRunning && endAt !== null
          ? Math.max(0, Math.ceil((endAt - Date.now()) / 1000))
          : remainingSec;
      loggedSec = Math.max(0, fullSec - curLeft);
    }

    if (loggedSec >= 30) {
      await recordCompletedFocusSession({
        taskTitle: taskTitleRef.current,
        mode,
        startedAt: sessionStartedRef.current || Date.now() - loggedSec * 1000,
        durationSec: loggedSec,
        meta: taskMetaRef.current,
      });
      ambientAudio.playChime();
    }

    resetTimer();
  }, [mode, phase, isRunning, stopwatchAnchorAt, elapsedSec, endAt, remainingSec, resetTimer]);

  const setSound = useCallback((nextSound: AmbientSoundType) => {
    setSoundState(nextSound);
    ambientAudio.setSound(nextSound);
  }, []);

  const setVolume = useCallback((vol: number) => {
    setVolumeState(vol);
    ambientAudio.setVolume(vol);
  }, []);

  const totalPhaseSec =
    mode === 'stopwatch'
      ? 3600
      : (phase === 'focus'
          ? FOCUS_PRESETS[mode].focusMin
          : FOCUS_PRESETS[mode].breakMin) * 60;

  const progressRatio =
    mode === 'stopwatch'
      ? Math.min(1, (elapsedSec % 3600) / 3600)
      : totalPhaseSec > 0
      ? Math.min(1, Math.max(0, 1 - remainingSec / totalPhaseSec))
      : 0;

  return (
    <FocusContext.Provider
      value={{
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
        startTaskFocus,
        finishAndLogSession,
        setSound,
        setVolume,
      }}
    >
      {children}
    </FocusContext.Provider>
  );
}

export function useFocus(): FocusContextValue {
  const ctx = useContext(FocusContext);
  if (!ctx) {
    throw new Error('useFocus phải được gọi bên trong FocusProvider');
  }
  return ctx;
}
