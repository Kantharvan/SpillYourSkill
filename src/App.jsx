import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";

/**
 * Spill Your Skill — Afro-Latin Battle Screen
 * Stage/Control Split + Safe Fullscreen/Audio + Operator Sync
 *
 * NEW: Separate controller window. Use `view=control` (default) for the
 * operator panel, and `view=stage` for the clean projector view.
 * - Click "Open Stage Window" in control to spawn a synced stage window.
 * - Sync uses BroadcastChannel when available (same-origin) and a postMessage
 *   fallback. Control is the source of truth; Stage is read-only.
 * - Timer sync sends start/pause/reset events so both windows stay in lockstep.
 *
 * URL params (examples):
 *   ?view=control | stage
 *   &clean=1            // stage: hide top bar hints
 *   &left=Ana&right=Ravi&leftImg=...&rightImg=...&category=Open Style&duration=60
 *   &selftest=1         // shows helper tests in control
 *
 * Keyboard shortcuts are intentionally disabled to keep the control panel touch-friendly.
 */

const BACKGROUND_IMAGE_URL = `${import.meta.env.BASE_URL}spill-bg.jpg`;
const LOGO_IMAGE_URL = `${import.meta.env.BASE_URL}logo.jpg`;
const LOGO_ONLY_URL = `${import.meta.env.BASE_URL}logoOnly.png`;
const CANDIDATE_BG_URL = `${import.meta.env.BASE_URL}CandidateBackground.jpg`;
const SHIVA_SAMPLE_URL = `${import.meta.env.BASE_URL}Shiva.png`;

const THEME = {
  bg: "from-[#15031e]/96 via-[#07031b]/96 to-[#020109]/98",
  accent: "#ffb02e",
  accentGlow: "rgba(255, 140, 20, 0.65)",
  left: "bg-gradient-to-br from-[#ff3b30]/45 via-[#32101a]/80 to-[#05020a]/90",
  right: "bg-gradient-to-br from-[#ff9f0a]/45 via-[#342110]/80 to-[#05020a]/90",
  backgroundImage: BACKGROUND_IMAGE_URL,
};

function safeURLParam(name, def) {
  try {
    const url = new URL(window.location.href);
    return url.searchParams.get(name) ?? def;
  } catch {
    return def;
  }
}

function useUrlDefaults() {
  return {
    leftName: safeURLParam("left", "Contestant A"),
    rightName: safeURLParam("right", "Contestant B"),
    leftImg: safeURLParam("leftImg", ""),
    rightImg: safeURLParam("rightImg", ""),
    category: safeURLParam("category", "Afro-Latin Open Style"),
    duration: Number(safeURLParam("duration", "60")),
    selftest: safeURLParam("selftest", "0") === "1",
    view: safeURLParam("view", "control"),
    clean: safeURLParam("clean", "0") === "1",
  };
}

function useLocalStorage(key, initialValue) {
  const [value, setValue] = useState(() => {
    try {
      const stored = localStorage.getItem(key);
      return stored ? JSON.parse(stored) : initialValue;
    } catch {
      return initialValue;
    }
  });
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  }, [key, value]);
  return [value, setValue];
}

function formatTime(totalSeconds) {
  const clamped = Math.max(0, Math.floor(totalSeconds || 0));
  return clamped.toString().padStart(2, "0");
}

function parseClock(value) {
  if (!value) return null;
  const trimmed = value.trim();
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0 || num > 999) return null;
  return Math.floor(num);
}

function initials(name) {
  if (!name) return "?";
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0].toUpperCase())
    .join("");
}

function Photo({ src, name, active, accent, accentGlow }) {
  const glow = accentGlow || "rgba(255, 160, 0, 0.5)";
  const imageSrc = src || SHIVA_SAMPLE_URL;

  return (
    <motion.div
      className="relative flex items-center justify-center px-2 md:px-4"
      animate={active ? { scale: [1, 1.01, 1] } : { scale: 1 }}
      transition={{ duration: active ? 1.2 : 0.3, repeat: active ? Infinity : 0, ease: "easeInOut" }}
    >
      {active && (
        <div className="absolute -inset-4 md:-inset-6 rounded-[40px] bg-[radial-gradient(circle,rgba(255,180,46,0.4)_0%,rgba(255,180,46,0)_75%)] blur-2xl opacity-80 -z-10" />
      )}
      <img
        src={imageSrc}
        alt={name || "Performer"}
        className="relative max-w-[36rem] w-full object-contain"
        style={{
          filter: active
            ? `drop-shadow(0 0 35px ${glow}) drop-shadow(0 0 65px rgba(0,0,0,0.65))`
            : "drop-shadow(0 24px 40px rgba(0,0,0,0.75))",
        }}
      />
    </motion.div>
  );
}

// ------- Cross-window sync helpers -------
function createChannel() {
  let bc = null;
  try { if ("BroadcastChannel" in window) bc = new BroadcastChannel("spill-your-skill"); } catch {}
  return bc;
}

// --- Storage bus fallback (helps when BroadcastChannel/opener not available) ---
function storagePost(payload) {
  try {
    const envelope = { __SYS__: true, via: "storage", t: Date.now(), data: payload };
    localStorage.setItem("__spill_bus__", JSON.stringify(envelope));
  } catch {}
}

function buildStatePayload(state) {
  const {
    leftName, rightName, leftImg, rightImg,
    category, duration, remaining,
    running, activeSide, stageMode
  } = state;
  return { leftName, rightName, leftImg, rightImg, category, duration, remaining, running, activeSide, stageMode };
}

export default function BattleScreen() {
  const defaults = useUrlDefaults();
  const viewMode = defaults.view;
  const isStage = viewMode === "stage";
  const isHome = viewMode === "home";
  const isControl = !isStage && !isHome;

  const [leftName, setLeftName] = useLocalStorage("sys_leftName", defaults.leftName);
  const [rightName, setRightName] = useLocalStorage("sys_rightName", defaults.rightName);
  const [leftImg, setLeftImg] = useLocalStorage("sys_leftImg", defaults.leftImg);
  const [rightImg, setRightImg] = useLocalStorage("sys_rightImg", defaults.rightImg);
  const [category, setCategory] = useLocalStorage("sys_category", defaults.category);
  const [duration, setDuration] = useLocalStorage("sys_duration", defaults.duration);
  const [remaining, setRemaining] = useState(duration);
  const [running, setRunning] = useState(false);
  const [activeSide, setActiveSide] = useLocalStorage("sys_activeSide", "left"); // 'left' | 'right'
  const [stageMode, setStageMode] = useLocalStorage("sys_stageMode", "battle"); // 'battle' | 'home'
  const [fsError, setFsError] = useState("");
  const [audioPrimed, setAudioPrimed] = useState(false);
  const [stageWin, setStageWin] = useState(null);
  const [pendingLeftName, setPendingLeftName] = useState(() => leftName);
  const [pendingRightName, setPendingRightName] = useState(() => rightName);
  const [pendingLeftImg, setPendingLeftImg] = useState(() => leftImg);
  const [pendingRightImg, setPendingRightImg] = useState(() => rightImg);
  const [pendingCategory, setPendingCategory] = useState(() => category);
  const [pendingDurationInput, setPendingDurationInput] = useState(() => formatTime(duration));
  const [pendingDurationError, setPendingDurationError] = useState("");
  const [pendingActiveSide, setPendingActiveSide] = useState(() => activeSide);
  const [pendingStageMode, setPendingStageMode] = useState(() => stageMode);

  const theme = THEME;
  const backgroundStyle = useMemo(
    () => ({
      backgroundImage: `linear-gradient(180deg, rgba(9, 3, 24, 0.94) 0%, rgba(6, 2, 18, 0.96) 40%, rgba(3, 1, 10, 0.97) 100%), url("${theme.backgroundImage}")`,
      backgroundSize: "cover",
      backgroundPosition: "center",
      backgroundRepeat: "no-repeat",
    }),
    [theme.backgroundImage]
  );
  const tickRef = useRef(null);
  const bcRef = useRef(null);

  // Create comms channel
  useEffect(() => {
    bcRef.current = createChannel();
    const bc = bcRef.current;

    function handleMessage(data) {
      if (!data || data.__SYS__ !== true) return;
      switch (data.type) {
        case "STATE": {
          const p = data.payload || {};
          if (typeof p.leftName === "string") setLeftName(p.leftName);
          if (typeof p.rightName === "string") setRightName(p.rightName);
          if (typeof p.leftImg === "string") setLeftImg(p.leftImg);
          if (typeof p.rightImg === "string") setRightImg(p.rightImg);
          if (typeof p.category === "string") setCategory(p.category);
          if (typeof p.duration === "number") setDuration(p.duration);
          if (typeof p.activeSide === "string") setActiveSide(p.activeSide);
          if (typeof p.stageMode === "string") setStageMode(p.stageMode);
          if (typeof p.remaining === "number") setRemaining(p.remaining);
          break;
        }
        case "TIMER_START": {
          const { startAtMs, remainingAtStart } = data;
          startTimerFromStamp(startAtMs, remainingAtStart);
          break;
        }
        case "TIMER_PAUSE": {
          clearInterval(tickRef.current);
          setRunning(false);
          if (typeof data.remaining === "number") setRemaining(Math.max(0, data.remaining));
          break;
        }
        case "TIMER_RESET": {
          clearInterval(tickRef.current);
          setRunning(false);
          setRemaining(typeof data.remaining === "number" ? data.remaining : duration);
          break;
        }
      }
    }

    function onBC(e) { handleMessage(e.data); }
    function onWM(e) { handleMessage(e.data); }
    function onStorage(e) {
      if (e.key !== "__spill_bus__" || !e.newValue) return;
      try { const env = JSON.parse(e.newValue); if (env && env.__SYS__ === true) handleMessage(env.data); } catch {}
    }

    if (bc) bc.onmessage = onBC;
    window.addEventListener("message", onWM);
    window.addEventListener("storage", onStorage);
    return () => {
      if (bc) bc.onmessage = null;
      window.removeEventListener("message", onWM);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  function post(msg) {
    const payload = { __SYS__: true, ...msg };
    try { bcRef.current?.postMessage(payload); } catch {}
    try { stageWin?.postMessage?.(payload, "*"); } catch {}
    try { window.opener?.postMessage?.(payload, "*"); } catch {}
    // storage fallback broadcast
    storagePost(payload);
  }

  // Sync remaining when duration changes (outside running state)
  useEffect(() => { if (!running) setRemaining(duration); }, [duration, running]);
  useEffect(() => {
    if (!isControl) return;
    setPendingLeftName(leftName);
    setPendingRightName(rightName);
    setPendingLeftImg(leftImg);
    setPendingRightImg(rightImg);
    setPendingCategory(category);
    setPendingDurationInput(formatTime(duration));
    setPendingDurationError("");
    setPendingActiveSide(activeSide);
    setPendingStageMode(stageMode);
  }, [isControl, leftName, rightName, leftImg, rightImg, category, duration, activeSide, stageMode]);

  // Timer loop (local control or stage when commanded)
  function startTimerFromStamp(startAtMs, remainingAtStart) {
    clearInterval(tickRef.current);
    const start = startAtMs || Date.now();
    const initial = Math.max(0, Math.floor(remainingAtStart ?? remaining));
    setRunning(true);
    tickRef.current = setInterval(() => {
      const elapsed = Math.floor((Date.now() - start) / 1000);
      const next = Math.max(0, initial - elapsed);
      setRemaining(next);
      if (next === 0) {
        if (audioPrimed && !isStage) safeBeep(); // only beep on control to avoid echo
        if (isControl) {
          setActiveSide("standby");
          setPendingActiveSide("standby");
          post({ type: "STATE", payload: buildSnapshot({ remaining: 0, running: false, activeSide: "standby" }) });
        }
        setRunning(false);
        clearInterval(tickRef.current);
      }
    }, 200);
  }

  // --- Control actions (with broadcast) ---
  function broadcastState() {
    if (!isControl) return;
    post({ type: "STATE", payload: buildStatePayload({ leftName, rightName, leftImg, rightImg, category, duration, remaining, running, activeSide, stageMode }) });
  }

  useEffect(() => { broadcastState(); }, [leftName, rightName, leftImg, rightImg, category, duration, remaining, running, activeSide, stageMode]);

  function toggleRun() {
    if (running) {
      setRunning(false);
      post({ type: "TIMER_PAUSE", remaining });
    } else {
      const startAtMs = Date.now();
      startTimerFromStamp(startAtMs, remaining);
      post({ type: "TIMER_START", startAtMs, remainingAtStart: remaining });
    }
  }

  function resetTimerLocal(newDur) {
    const d = newDur ?? duration;
    clearInterval(tickRef.current);
    setRunning(false);
    setRemaining(d);
  }
  function resetTimerSync() {
    resetTimerLocal();
    post({ type: "TIMER_RESET", remaining: duration });
  }

  // --- Fullscreen helpers (unchanged logic, safe guards) ---
  function fullscreenSupported() {
    try { return !!document && document.fullscreenEnabled === true; } catch { return false; }
  }
  function toggleFullScreen() {
    if (!fullscreenSupported()) { setFsError("Fullscreen not allowed here (iframe or browser policy)."); return; }
    const el = document.documentElement;
    try {
      if (!document.fullscreenElement) {
        const p = el.requestFullscreen?.();
        if (p && typeof p.catch === "function") p.catch(() => setFsError("Fullscreen request was blocked."));
      } else {
        const p = document.exitFullscreen?.();
        if (p && typeof p.catch === "function") p.catch(() => setFsError("Exit fullscreen was blocked."));
      }
    } catch { setFsError("Fullscreen blocked by permissions policy."); }
  }

  function safeBeep() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "triangle";
      o.frequency.value = 660;
      o.connect(g);
      g.connect(ctx.destination);
      g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
      o.start();
      o.stop(ctx.currentTime + 0.38);
    } catch {}
  }

  const timeText = useMemo(() => formatTime(remaining), [remaining]);
  const standbyActive = activeSide === "standby";
  const leftActive = activeSide === "left";
  const rightActive = activeSide === "right";
  const pendingLeftActive = pendingActiveSide === "left";
  const pendingRightActive = pendingActiveSide === "right";
  const leftStatusLabel = leftActive ? "Live Now" : pendingLeftActive ? "Queued" : "Standby";
  const rightStatusLabel = rightActive ? "Live Now" : pendingRightActive ? "Queued" : "Standby";
  const leftStatusTone = leftActive ? "text-emerald-300" : pendingLeftActive ? "text-amber-200" : "text-white/50";
  const rightStatusTone = rightActive ? "text-emerald-300" : pendingRightActive ? "text-amber-200" : "text-white/50";

  function goToView(view) {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("view", view);
      window.location.href = url.toString();
    } catch {}
  }

  const timerProgress = useMemo(() => {
    if (!duration || duration <= 0) return 0;
    return Math.max(0, Math.min(1, remaining / duration));
  }, [remaining, duration]);

  function buildSnapshot(overrides = {}) {
    return buildStatePayload({
      leftName,
      rightName,
      leftImg,
      rightImg,
      category,
      duration,
      remaining,
      running,
      activeSide,
      stageMode,
      ...overrides,
    });
  }

  function setStandbyNow() {
    setActiveSide("standby");
    setPendingActiveSide("standby");
    post({ type: "STATE", payload: buildSnapshot({ activeSide: "standby", running: false }) });
  }

  const hasPendingChanges = useMemo(() => {
    return (
      pendingLeftName !== leftName ||
      pendingRightName !== rightName ||
      pendingLeftImg !== leftImg ||
      pendingRightImg !== rightImg ||
      pendingCategory !== category ||
      pendingDurationInput !== formatTime(duration) ||
      pendingActiveSide !== activeSide ||
      pendingStageMode !== stageMode
    );
  }, [
    pendingLeftName,
    pendingRightName,
    pendingLeftImg,
    pendingRightImg,
    pendingCategory,
    pendingDurationInput,
    pendingActiveSide,
    pendingStageMode,
    leftName,
    rightName,
    leftImg,
    rightImg,
    category,
    duration,
    activeSide,
    stageMode,
  ]);

  function applyPendingChanges() {
    const safeLeftName = pendingLeftName.trim() || defaults.leftName;
    const safeRightName = pendingRightName.trim() || defaults.rightName;
    const safeCategory = pendingCategory.trim() || defaults.category;
    const parsedDuration = parseClock(pendingDurationInput);
    if (parsedDuration === null) {
      setPendingDurationError("Use seconds (1-60).");
      setTimeout(() => setPendingDurationError(""), 3000);
      return;
    }
    const safeDuration = Math.max(1, Math.min(60, parsedDuration));
    setPendingDurationError("");
    const safeActiveSide = ["left", "right"].includes(pendingActiveSide) ? pendingActiveSide : "standby";
    const safeStageMode = pendingStageMode === "home" ? "home" : "battle";

    setLeftName(safeLeftName);
    setRightName(safeRightName);
    setLeftImg(pendingLeftImg);
    setRightImg(pendingRightImg);
    setCategory(safeCategory);
    setDuration(safeDuration);
    setActiveSide(safeActiveSide);
    setStageMode(safeStageMode);
    resetTimerLocal(safeDuration);
    post({ type: "TIMER_RESET", remaining: safeDuration });
    const snapshot = {
      leftName: safeLeftName,
      rightName: safeRightName,
      leftImg: pendingLeftImg,
      rightImg: pendingRightImg,
      category: safeCategory,
      duration: safeDuration,
      remaining: safeDuration,
      running: false,
      activeSide: safeActiveSide,
      stageMode: safeStageMode,
    };
    post({ type: "STATE", payload: snapshot });

    setPendingLeftName(safeLeftName);
    setPendingRightName(safeRightName);
    setPendingCategory(safeCategory);
    setPendingDurationInput(formatTime(safeDuration));
    setPendingActiveSide(safeActiveSide);
    setPendingStageMode(safeStageMode);
  }

  if (isHome) {
    return (
      <HomeView
        backgroundStyle={backgroundStyle}
        theme={theme}
        logoSrc={LOGO_IMAGE_URL}
        onOpenControl={() => goToView("control")}
        onOpenStage={() => goToView("stage")}
      />
    );
  }
  if (isStage && stageMode === "home") {
    return (
      <HomeView
        backgroundStyle={backgroundStyle}
        theme={theme}
        logoSrc={LOGO_IMAGE_URL}
      />
    );
  }

  // --- UI ---
  return (
    <div
      className={`min-h-screen w-full text-white bg-gradient-to-b ${theme.bg} relative overflow-hidden`}
      style={backgroundStyle}
    >
      {/* Policy/Info Banners */}
      {fsError && (
        <div className="absolute top-2 left-1/2 -translate-x-1/2 z-50 px-3 py-2 rounded bg-red-600/90 text-white text-xs md:text-sm shadow">
          {fsError}
        </div>
      )}

      {isStage ? (
        // ===================== STAGE VIEW (Projector) =====================
        <>
          {/* Split layout (stage only) */}
          <div className="grid grid-cols-2 gap-4 md:gap-6 h-screen px-3 md:px-6 pt-16 pb-24">
            {/* Left panel */}
            <motion.div
              className={`relative rounded-[32px] ${theme.left} backdrop-blur-xl border overflow-hidden transition-all duration-300 p-6 md:p-10 flex flex-col items-center justify-center gap-6 ${
                leftActive
                  ? "border-amber-200/70 shadow-[0_35px_110px_-30px_rgba(255,176,46,0.9)]"
                  : "border-white/12 shadow-[0_25px_80px_-35px_rgba(0,0,0,0.85)]"
              }`}
              animate={leftActive ? { scale: 1.06 } : { scale: 0.98 }}
              transition={{ type: "spring", stiffness: 120, damping: 16 }}
            >
              <div
                className="absolute inset-0 rounded-[32px] -z-10 opacity-90"
                style={{
                  backgroundImage: `url("${CANDIDATE_BG_URL}")`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }}
              />
              {!leftActive && (
                <div className="absolute top-5 left-6 text-[11px] md:text-sm uppercase tracking-[0.25em] text-white/60">
                  {standbyActive ? "Standby" : "Ready"}
                </div>
              )}

              <Photo src={leftImg} name={leftName} active={leftActive} accent={theme.accent} accentGlow={theme.accentGlow} />
              <div className="text-center">
                <div className="text-4xl md:text-6xl font-black tracking-tight drop-shadow-[0_8px_25px_rgba(0,0,0,0.6)]">
                  {leftName}
                </div>
              </div>
            </motion.div>

            {/* Right panel */}
            <motion.div
              className={`relative rounded-[32px] ${theme.right} backdrop-blur-xl border overflow-hidden transition-all duration-300 p-6 md:p-10 flex flex-col items-center justify-center gap-6 ${
                rightActive
                  ? "border-amber-200/70 shadow-[0_35px_110px_-30px_rgba(255,176,46,0.9)]"
                  : "border-white/12 shadow-[0_25px_80px_-35px_rgba(0,0,0,0.85)]"
              }`}
              animate={rightActive ? { scale: 1.06 } : { scale: 0.98 }}
              transition={{ type: "spring", stiffness: 120, damping: 16 }}
            >
              <div
                className="absolute inset-0 rounded-[32px] -z-10 opacity-90"
                style={{
                  backgroundImage: `url("${CANDIDATE_BG_URL}")`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }}
              />
              {!rightActive && (
                <div className="absolute top-5 right-6 text-[11px] md:text-sm uppercase tracking-[0.25em] text-white/60">
                  {standbyActive ? "Standby" : "Ready"}
                </div>
              )}

              <Photo src={rightImg} name={rightName} active={rightActive} accent={theme.accent} accentGlow={theme.accentGlow} />
              <div className="text-center">
                <div className="text-4xl md:text-6xl font-black tracking-tight drop-shadow-[0_8px_25px_rgba(0,0,0,0.6)]">
                  {rightName}
                </div>
              </div>
            </motion.div>
          </div>

          {/* Center Timer + Category */}
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-12 text-center px-4 translate-y-24 md:translate-y-32">
            <div className="absolute -top-8 md:-top-2 w-[46vw] max-w-[320px]">
              <img src={LOGO_ONLY_URL} alt="Spill Your Skill" className="w-full drop-shadow-[0_20px_60px_rgba(0,0,0,0.8)]" />
            </div>
            <div className="relative w-[46vw] max-w-[280px]">
              <div className="aspect-square flex items-center justify-center">
                <svg viewBox="0 0 200 200" className="w-full h-full drop-shadow-[0_0_35px_rgba(0,0,0,0.6)]">
                  <defs>
                    <linearGradient id="timerStroke" gradientTransform="rotate(90)">
                      <stop offset="0%" stopColor={theme.accent} />
                      <stop offset="100%" stopColor={theme.accentGlow} />
                    </linearGradient>
                  </defs>
                  <circle
                    cx="100"
                    cy="100"
                    r="90"
                    fill="none"
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth="12"
                  />
                  <circle
                    cx="100"
                    cy="100"
                    r="90"
                    fill="none"
                    stroke="url(#timerStroke)"
                    strokeWidth="12"
                    strokeDasharray={2 * Math.PI * 90}
                    strokeDashoffset={(2 * Math.PI * 90) * (1 - timerProgress)}
                    strokeLinecap="round"
                    transform="rotate(-90 100 100)"
                  />
                </svg>
                <motion.div
                  className="absolute text-[10vw] md:text-[6.5vw] font-black tabular-nums leading-none drop-shadow-xl"
                  animate={{ scale: running ? [1, 1.02, 1] : 1 }}
                  transition={{ duration: 1.2, repeat: running ? Infinity : 0 }}
                  style={{ color: "#ffffff", textShadow: `0 0 40px ${theme.accentGlow}, 0 0 90px rgba(255,255,255,0.35)` }}
                >
                  {timeText}
                </motion.div>
              </div>
            </div>
            <div className="mt-3 md:mt-6 px-6 md:px-10 py-3 rounded-full bg-black/75 border border-white/30 text-xs md:text-2xl uppercase tracking-[0.35em] font-semibold text-white shadow-[0_0_25px_rgba(255,255,255,0.3)] backdrop-blur-lg">
              {category || "Category"}
            </div>
          </div>

          {/* Stage-only helper: local fullscreen button (small) */}
          <div className="absolute bottom-3 right-3">
            <button onClick={toggleFullScreen} className="px-3 py-2 rounded-lg bg-white/10 border border-white/10 text-xs">Go Fullscreen</button>
          </div>
        </>
      ) : (
        // ===================== CONTROL VIEW (Operator Console) =====================
        <div className="h-screen w-full flex flex-col gap-4 p-4 md:p-6">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div className="text-sm md:text-base uppercase tracking-widest opacity-90">
              Console • Category: <span className="font-semibold">{category}</span>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={openStageWindow} className="px-3 py-2 rounded-lg bg-white/10 border border-white/10 text-xs md:text-sm">Open Stage Window</button>
              <button onClick={() => { setAudioPrimed(true); toggleFullScreen(); }} className="px-3 py-2 rounded-lg bg-white/10 border border-white/10 text-xs md:text-sm">Full Screen</button>
            </div>
          </div>

          {/* Transport Controls */}
          <div className="backdrop-blur bg-black/30 border border-white/10 rounded-2xl p-3 md:p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs md:text-sm uppercase tracking-widest">
              <button onClick={() => { setAudioPrimed(true); toggleRun(); }} className="px-3 py-2 rounded-lg bg-white text-black font-bold">
                {running ? "Pause" : "Start"}
              </button>
              <button onClick={() => { setAudioPrimed(true); resetTimerSync(); }} className="px-3 py-2 rounded-lg bg-white/10 border border-white/10">Reset</button>
              <button onClick={() => { setAudioPrimed(true); setStandbyNow(); }} className="px-3 py-2 rounded-lg bg-white/10 border border-white/10">Standby</button>
            </div>
            <div className="flex flex-col items-end gap-1 text-right">
              <div className="text-3xl md:text-4xl font-black tabular-nums leading-none">{timeText}</div>
              <div className="px-3 py-1 mt-1 rounded-full bg-white/10 border border-white/15 text-[9px] md:text-xs uppercase tracking-[0.35em] text-white/80">
                {category || "Category"}
              </div>
              <div className="text-[10px] md:text-xs uppercase tracking-[0.3em] opacity-70 mt-1">
                Live: {activeSide === "left" ? leftName : rightName}
              </div>
              {pendingActiveSide !== activeSide && (
                <div className="text-[10px] md:text-xs uppercase tracking-[0.3em] text-amber-200 mt-0.5">
                  Next: {pendingActiveSide === "left" ? pendingLeftName || "Left" : pendingRightName || "Right"}
                </div>
              )}
            </div>
          </div>

          {/* Pure Console Forms (no stage visuals) */}
          <div className="backdrop-blur bg-black/40 border border-white/10 rounded-2xl p-4 md:p-5 shadow-2xl space-y-4">
            <div className="text-sm uppercase tracking-widest opacity-80">Control Panel</div>

            <Field label="Category" value={pendingCategory} onChange={setPendingCategory} />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div
                className={`relative rounded-2xl border p-4 md:p-5 space-y-3 transition overflow-hidden ${
                  pendingLeftActive
                    ? "border-white/80 bg-white/10 shadow-[0_0_40px_rgba(255,176,46,0.35)]"
                    : "border-white/10 bg-white/5"
                }`}
              >
              <div
                className="absolute inset-0 rounded-2xl -z-10 opacity-90"
                style={{
                  backgroundImage: `url("${CANDIDATE_BG_URL}")`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }}
              />
                {leftActive && (
                  <div className="absolute top-4 right-4 px-3 py-1 rounded-full bg-emerald-300 text-black text-[10px] uppercase tracking-[0.35em]">
                    Live
                  </div>
                )}
                <div className="text-xs uppercase tracking-[0.3em] opacity-70">Left Performer</div>
                <Field label="Name" value={pendingLeftName} onChange={setPendingLeftName} />
                <ImageField label="Photo" value={pendingLeftImg} onChange={setPendingLeftImg} placeholder="Paste image or enter URL" />
                <button
                  onClick={() => { setAudioPrimed(true); setPendingActiveSide("left"); }}
                  className={`w-full px-3 py-2 rounded-lg text-xs md:text-sm font-semibold uppercase tracking-[0.25em] ${
                    pendingLeftActive ? "bg-white text-black" : "bg-white/10 border border-white/20 hover:bg-white/20"
                  }`}
                >
                  {pendingLeftActive ? "Queued" : "Queue On Stage"}
                </button>
                <div className={`text-[10px] uppercase tracking-[0.35em] text-center ${leftStatusTone}`}>
                  {leftStatusLabel}
                </div>
              </div>

              <div
                className={`relative rounded-2xl border p-4 md:p-5 space-y-3 transition overflow-hidden ${
                  pendingRightActive
                    ? "border-white/80 bg-white/10 shadow-[0_0_40px_rgba(255,176,46,0.35)]"
                    : "border-white/10 bg-white/5"
                }`}
              >
              <div
                className="absolute inset-0 rounded-2xl -z-10 opacity-90"
                style={{
                  backgroundImage: `url("${CANDIDATE_BG_URL}")`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }}
              />
                {rightActive && (
                  <div className="absolute top-4 right-4 px-3 py-1 rounded-full bg-emerald-300 text-black text-[10px] uppercase tracking-[0.35em]">
                    Live
                  </div>
                )}
                <div className="text-xs uppercase tracking-[0.3em] opacity-70">Right Performer</div>
                <Field label="Name" value={pendingRightName} onChange={setPendingRightName} />
                <ImageField label="Photo" value={pendingRightImg} onChange={setPendingRightImg} placeholder="Paste image or enter URL" />
                <button
                  onClick={() => { setAudioPrimed(true); setPendingActiveSide("right"); }}
                  className={`w-full px-3 py-2 rounded-lg text-xs md:text-sm font-semibold uppercase tracking-[0.25em] ${
                    pendingRightActive ? "bg-white text-black" : "bg-white/10 border border-white/20 hover:bg-white/20"
                  }`}
                >
                  {pendingRightActive ? "Queued" : "Queue On Stage"}
                </button>
                <div className={`text-[10px] uppercase tracking-[0.35em] text-center ${rightStatusTone}`}>
                  {rightStatusLabel}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="flex flex-col gap-1">
                <span className="text-xs uppercase tracking-widest opacity-80">Timer (Sec)</span>
                <input
                  className="px-3 py-2 rounded-lg bg-white/10 border border-white/10 focus:outline-none focus:ring-2 focus:ring-white/30 uppercase"
                  value={pendingDurationInput}
                  onChange={(e) => setPendingDurationInput(e.target.value)}
                  placeholder="30"
                />
                {pendingDurationError && (
                  <span className="text-[10px] uppercase tracking-widest text-rose-300">{pendingDurationError}</span>
                )}
              </label>
              <div className="rounded-2xl border border-white/10 bg-white/5 p-3 text-xs uppercase tracking-[0.25em] text-white/70">
                Start timer, pause/reset above. Submit changes to push updates to the stage screen.
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 md:gap-3">
              <span className="text-[10px] md:text-xs uppercase tracking-[0.35em] opacity-70">Stage Screen</span>
              <button
                onClick={() => setPendingStageMode("battle")}
                className={`px-3 py-2 rounded-lg text-xs md:text-sm uppercase tracking-[0.25em] ${
                  pendingStageMode === "battle" ? "bg-white text-black font-semibold" : "bg-white/10 border border-white/20 hover:bg-white/20"
                }`}
              >
                Battle View
              </button>
              <button
                onClick={() => setPendingStageMode("home")}
                className={`px-3 py-2 rounded-lg text-xs md:text-sm uppercase tracking-[0.25em] ${
                  pendingStageMode === "home" ? "bg-white text-black font-semibold" : "bg-white/10 border border-white/20 hover:bg-white/20"
                }`}
              >
                Logo Screen
              </button>
              <span className="text-[10px] md:text-xs uppercase tracking-[0.3em] text-white/50">
                Current: {stageMode === "home" ? "Logo" : "Battle"}
              </span>
            </div>
          </div>

          {/* Optional: self tests */}
          <div className="mt-auto flex items-center gap-3">
            <button
              onClick={applyPendingChanges}
              disabled={!hasPendingChanges}
              className={`px-4 py-2 rounded-lg text-xs md:text-sm font-semibold tracking-[0.3em] uppercase transition ${
                hasPendingChanges
                  ? "bg-white text-black hover:bg-amber-200"
                  : "bg-white/10 text-white/40 cursor-not-allowed"
              }`}
            >
              Submit To Stage
            </button>
            <span className="text-[10px] md:text-xs uppercase tracking-[0.3em] text-white/60">
              {hasPendingChanges ? "Changes pending" : "Stage synced"}
            </span>
          </div>

          {defaults.selftest && <SelfTests />}
        </div>
      )}
    </div>
  );

  // ----- open stage window -----
  function openStageWindow() {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("view", "stage");
      if (!url.searchParams.has("clean")) url.searchParams.set("clean", "1");
      const child = window.open(url.toString(), "spill-stage", "popup,width=1280,height=720");
      if (child) {
        setStageWin(child);
        // Give it initial state snapshot
        setTimeout(() => broadcastState(), 200);
      }
    } catch {}
  }

}

function Field({ label, value, onChange, placeholder }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs uppercase tracking-widest opacity-80">{label}</span>
      <input
        className="px-3 py-2 rounded-lg bg-white/10 border border-white/10 focus:outline-none focus:ring-2 focus:ring-white/30"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function ImageField({ label, value, onChange, placeholder }) {
  const fileRef = useRef(null);
  const [feedback, setFeedback] = useState("");
  const clearFeedbackLater = () => {
    setTimeout(() => setFeedback(""), 2200);
  };

  const handleFile = (file) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setFeedback("Clipboard item is not an image.");
      clearFeedbackLater();
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      if (result) {
        onChange(result);
        setFeedback("Image pasted.");
      } else {
        setFeedback("Could not read image data.");
      }
      clearFeedbackLater();
    };
    reader.onerror = () => {
      setFeedback("Failed to read image.");
      clearFeedbackLater();
    };
    reader.readAsDataURL(file);
  };

  const handlePaste = (e) => {
    const items = e.clipboardData?.items;
    if (!items || items.length === 0) return;
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        e.preventDefault();
        handleFile(item.getAsFile());
        return;
      }
    }
  };

  const onFileInputChange = (e) => {
    const file = e.target.files?.[0];
    handleFile(file);
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs uppercase tracking-widest opacity-80">{label}</span>
      <div className="flex gap-2">
        <input
          className="px-3 py-2 flex-1 rounded-lg bg-white/10 border border-white/10 focus:outline-none focus:ring-2 focus:ring-white/30"
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onPaste={handlePaste}
        />
        <button
          type="button"
          className="px-3 py-2 rounded-lg bg-white/10 border border-white/10 text-xs uppercase tracking-wide"
          onClick={() => fileRef.current?.click()}
        >
          Upload
        </button>
      </div>
      {feedback && <span className="text-[10px] uppercase tracking-widest text-amber-200/80">{feedback}</span>}
      {value && (
        <div className="mt-2 rounded-lg overflow-hidden border border-white/10 bg-black/40 h-24">
          <img src={value} alt={`${label} preview`} className="w-full h-full object-cover" />
        </div>
      )}
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFileInputChange} />
    </label>
  );
}

function HomeView({ backgroundStyle, theme, logoSrc, onOpenControl, onOpenStage }) {
  return (
    <div
      className={`min-h-screen w-full text-white bg-gradient-to-b ${theme.bg} relative overflow-hidden`}
      style={backgroundStyle}
    >
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
      </div>
      <div className="relative min-h-screen flex flex-col items-center justify-center p-6 text-center gap-8">
        {logoSrc ? (
          <img
            src={logoSrc}
            alt="Spill Your Skill"
            className="w-64 md:w-96 max-w-[60vw] drop-shadow-[0_15px_55px_rgba(0,0,0,0.65)]"
          />
        ) : null}
        {onOpenControl && onOpenStage ? (
          <div className="absolute bottom-10 right-8 flex flex-col md:flex-row items-center gap-3 md:gap-4">
            <button
              onClick={onOpenControl}
              className="px-5 py-3 rounded-full bg-white text-black text-xs md:text-sm font-semibold uppercase tracking-[0.35em]"
            >
              Enter Console
            </button>
            <button
              onClick={onOpenStage}
              className="px-5 py-3 rounded-full bg-white/10 border border-white/20 text-xs md:text-sm font-semibold uppercase tracking-[0.35em] hover:bg-white/15"
            >
              View Stage
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** ------------------------
 * Minimal Self-Test Runner
 * Enable with ?selftest=1
 * -----------------------*/
function SelfTests() {
  const tests = [];

  function test(name, fn) {
    try {
      fn();
      tests.push({ name, pass: true });
    } catch (e) {
      tests.push({ name, pass: false, error: e?.message || String(e) });
    }
  }

  // Helper: expect
  function expect(actual) {
    return {
      toBe(expected) {
        if (actual !== expected) {
          throw new Error(`Expected "${expected}", got "${actual}"`);
        }
      },
      toEqual(expected) {
        const a = JSON.stringify(actual);
        const b = JSON.stringify(expected);
        if (a !== b) throw new Error(`Expected ${b}, got ${a}`);
      },
    };
  }

  // --- Tests ---
  test("formatTime 0 -> 00:00", () => expect(formatTime(0)).toBe("00:00"));
  test("formatTime 5 -> 00:05", () => expect(formatTime(5)).toBe("00:05"));
  test("formatTime 65 -> 01:05", () => expect(formatTime(65)).toBe("01:05"));
  test("formatTime -3 -> 00:00 (clamped)", () => expect(formatTime(-3)).toBe("00:00"));
  test("formatTime null -> 00:00 (safety)", () => expect(formatTime(null)).toBe("00:00"));
  test("initials 'Ravi' -> 'R'", () => expect(initials("Ravi")).toBe("R"));
  test("initials 'Ana Maria' -> 'AM'", () => expect(initials("Ana Maria")).toBe("AM"));
  test("initials '' -> '?'", () => expect(initials("")).toBe("?"));
  test("parseClock 30 -> 30", () => expect(parseClock("30")).toBe(30));
  test("parseClock invalid returns null", () => expect(parseClock("75a")).toBe(null));
  test("state payload shape", () => {
    const p = buildStatePayload({ leftName:"A", rightName:"B", leftImg:"", rightImg:"", category:"Cat", duration:60, remaining:55, running:false, activeSide:"left", stageMode:"battle" });
    expect(Object.keys(p).sort()).toEqual(["activeSide","category","duration","leftImg","leftName","remaining","rightImg","rightName","running","stageMode"].sort());
  });

  return (
    <div className="absolute right-4 bottom-24 z-50 max-w-[92vw]">
      <div className="rounded-xl border border-white/10 bg-black/60 p-4 text-sm">
        <div className="font-semibold mb-2">Self Tests</div>
        <ul className="space-y-1">
          {tests.map((t, i) => (
            <li key={i} className={t.pass ? "text-emerald-300" : "text-rose-300"}>
              {t.pass ? "✓" : "✗"} {t.name} {t.pass ? "" : `— ${t.error}`}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
