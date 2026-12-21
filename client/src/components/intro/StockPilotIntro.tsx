import React, { useCallback, useEffect, useState } from 'react';
import StockPilotMark, { BRAND_COLORS } from './StockPilotMark';

// Strict timeline & brand constants (6.5s total duration, rebrand.gallery minimal geometric reveal)
export const INTRO_TOTAL_MS = 6500;
export const INTRO_REDUCED_HOLD_MS = 1200;
export const INTRO_FADE_MS = 300;
export const INTRO_SESSION_KEY = 'sp_intro_seen';
export const INTRO_ACCENT_AMBER = BRAND_COLORS.amber; // #FF9F1C — Manufacturing & industrial crate
export const INTRO_ACCENT_CYAN = BRAND_COLORS.cyan; // #35D6F5 — AI intelligence spark & pilot chevron

interface StationDef {
  id: string;
  label: string;
  xDesktop: number; // Relative to center on 1280x720 stage (--u units)
  xMobile: number | null; // Phones show 4 key stations cleanly on portrait (820u wide)
  delaySec: number; // Stagger ~0.28s each along conveyor travel
  icon: React.ReactNode;
}

// 1.5px crisp geometric line icons for the 6 manufacturing departments
const STATIONS: StationDef[] = [
  {
    id: 'procurement',
    label: 'PROCUREMENT',
    xDesktop: -410,
    xMobile: null,
    delaySec: 0.48,
    icon: (
      <g strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M5 7h11v9H5z" />
        <path d="M16 10h4l3 3v3h-7" />
        <circle cx="9" cy="18.5" r="1.5" />
        <circle cx="19.5" cy="18.5" r="1.5" />
        <path d="M2 11h5m-2-2 2 2-2 2" />
      </g>
    ),
  },
  {
    id: 'inventory',
    label: 'INVENTORY',
    xDesktop: -246,
    xMobile: -255,
    delaySec: 0.76,
    icon: (
      <g strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <rect x="4" y="13" width="7" height="7" rx="1" />
        <rect x="13" y="13" width="7" height="7" rx="1" />
        <rect x="8.5" y="4" width="7" height="7" rx="1" />
      </g>
    ),
  },
  {
    id: 'production',
    label: 'PRODUCTION',
    xDesktop: -82,
    xMobile: -85,
    delaySec: 1.04,
    icon: (
      <g strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <circle cx="12" cy="12" r="3.2" />
        <path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.5 1.5M16.5 16.5L18 18M18 6l-1.5 1.5M7.5 16.5L6 18" />
        <circle cx="12" cy="12" r="6.6" />
      </g>
    ),
  },
  {
    id: 'quality',
    label: 'QUALITY',
    xDesktop: 82,
    xMobile: 85,
    delaySec: 1.32,
    icon: (
      <g strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M12 3l7 3v5.5c0 4.5-3 7.8-7 9.5-4-1.7-7-5-7-9.5V6l7-3z" />
        <path d="M9 12l2 2 4-4" />
      </g>
    ),
  },
  {
    id: 'dispatch',
    label: 'SALES & DISPATCH',
    xDesktop: 246,
    xMobile: 255,
    delaySec: 1.60,
    icon: (
      <g strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M3 7h11v9H3z" />
        <path d="M14 10h4.5l2.5 3v3H14" />
        <circle cx="7" cy="18.5" r="1.5" />
        <circle cx="17.5" cy="18.5" r="1.5" />
      </g>
    ),
  },
  {
    id: 'finance_hr',
    label: 'FINANCE & HR',
    xDesktop: 410,
    xMobile: null,
    delaySec: 1.88,
    icon: (
      <g strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M6 5h8M6 8.5h8M9.5 5c2.2 0 3.2 1.2 3.2 3.5S11.4 12 9 12H6.5l5.5 7" />
        <circle cx="18.5" cy="8.5" r="2.2" />
        <path d="M15 18c.4-2.5 1.8-3.8 3.5-3.8s3.1 1.3 3.5 3.8" />
      </g>
    ),
  },
];

// Critical inline CSS guarantees immediate first paint with zero white flash or FOUC
const INTRO_STYLES = `
.sp-intro-root {
  --u: min(calc(100vw / 1280), calc(100vh / 720));
  position: fixed;
  inset: 0;
  z-index: 9999;
  background: #0b1220;
  color: #ffffff;
  font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  display: grid;
  place-items: center;
  overflow: hidden;
  user-select: none;
  -webkit-font-smoothing: antialiased;
  animation: spIntroExit 0.45s cubic-bezier(.4,0,.2,1) 6.05s forwards;
}
@media (max-aspect-ratio: 1/1) {
  .sp-intro-root {
    --u: calc(100vw / 820);
  }
}

.sp-intro-root.is-exiting {
  animation: spSkipFade 0.30s ease forwards !important;
  pointer-events: none;
}

.sp-intro-grid {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(to right, rgba(185, 194, 240, 0.45) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(185, 194, 240, 0.45) 1px, transparent 1px);
  background-size: calc(44 * var(--u)) calc(44 * var(--u));
  -webkit-mask-image: radial-gradient(circle at center, #000 0%, rgba(0, 0, 0, 0.45) 45%, transparent 78%);
  mask-image: radial-gradient(circle at center, #000 0%, rgba(0, 0, 0, 0.45) 45%, transparent 78%);
  opacity: 0;
  animation: spGridIn 0.50s ease 0s forwards, spFadeOut 0.40s ease 2.95s forwards;
}

.sp-intro-stage {
  position: relative;
  width: calc(1160 * var(--u));
  height: calc(520 * var(--u));
  display: grid;
  place-items: center;
}
@media (max-aspect-ratio: 1/1) {
  .sp-intro-stage {
    width: calc(760 * var(--u));
  }
}

/* Phase 1-2: Conveyor Belt Track & Moving Crate */
.sp-belt-wrap {
  position: absolute;
  left: 50%;
  top: 50%;
  width: calc(1020 * var(--u));
  height: calc(10 * var(--u));
  transform: translate(-50%, -50%);
  animation: spBeltCollapse 0.42s cubic-bezier(.4,0,.2,1) 2.58s forwards;
}
@media (max-aspect-ratio: 1/1) {
  .sp-belt-wrap {
    width: calc(680 * var(--u));
  }
}

.sp-belt-svg {
  width: 100%;
  height: 100%;
  display: block;
  overflow: visible;
}
.sp-belt-line {
  stroke: rgba(185, 194, 240, 0.36);
  stroke-width: 1.5;
  stroke-dasharray: 1020;
  stroke-dashoffset: 1020;
  animation: spBeltDraw 1.85s cubic-bezier(.22,.61,.36,1) 0.40s forwards;
}

.sp-crate-mover {
  position: absolute;
  left: 50%;
  top: 50%;
  width: calc(44 * var(--u));
  height: calc(44 * var(--u));
  margin-left: calc(-22 * var(--u));
  margin-top: calc(-50 * var(--u));
  opacity: 0;
  transform: translateX(calc(-510 * var(--u))) scale(0.85);
  animation:
    spCrateRide 1.90s cubic-bezier(.4,0,.2,1) 0.40s forwards,
    spCrateFadeOut 0.24s ease 2.84s forwards;
}
@media (max-aspect-ratio: 1/1) {
  .sp-crate-mover {
    animation:
      spCrateRideMobile 1.90s cubic-bezier(.4,0,.2,1) 0.40s forwards,
      spCrateFadeOut 0.24s ease 2.84s forwards;
  }
}

/* AI 4-point Spark & Pulse Ring above center crate (2.30-2.60s) */
.sp-ai-burst {
  position: absolute;
  left: 50%;
  top: 50%;
  width: calc(56 * var(--u));
  height: calc(56 * var(--u));
  margin-left: calc(-28 * var(--u));
  margin-top: calc(-92 * var(--u));
  display: grid;
  place-items: center;
  pointer-events: none;
}
.sp-ai-star {
  width: calc(22 * var(--u));
  height: calc(22 * var(--u));
  opacity: 0;
  transform: scale(0);
  animation:
    spSparkPop 0.30s cubic-bezier(.2,1.4,.4,1) 2.30s forwards,
    spSparkAbsorb 0.35s ease 2.65s forwards;
}
.sp-ai-ring {
  position: absolute;
  width: calc(44 * var(--u));
  height: calc(44 * var(--u));
  border-radius: 50%;
  border: calc(1.5 * var(--u)) solid #35D6F5;
  opacity: 0;
  transform: scale(0.35);
  animation: spPulseRing 0.55s cubic-bezier(.16,1,.3,1) 2.30s forwards;
}

/* Station Icons + Labels */
.sp-station {
  position: absolute;
  left: 50%;
  top: 50%;
  width: calc(144 * var(--u));
  margin-left: calc(-72 * var(--u));
  margin-top: calc(-86 * var(--u));
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: calc(56 * var(--u));
  transform: translateX(calc(var(--sx) * var(--u)));
  animation: spStationCollapse 0.42s cubic-bezier(.4,0,.2,1) 2.58s forwards;
}
.sp-station-icon {
  width: calc(36 * var(--u));
  height: calc(36 * var(--u));
  color: #B9C2F0;
  opacity: 0;
  transform: translateY(calc(6 * var(--u)));
  animation: spStationEnter 0.56s cubic-bezier(.2,0,.2,1) var(--sd) forwards;
}
.sp-station-icon path,
.sp-station-icon rect,
.sp-station-icon circle {
  stroke-dasharray: 80;
  stroke-dashoffset: 80;
  animation: spStrokeDraw 0.40s ease var(--sd) forwards;
}
.sp-station-label {
  font-size: calc(12.5 * var(--u));
  font-weight: 500;
  letter-spacing: 0.3em;
  color: #B9C2F0;
  white-space: nowrap;
  opacity: 0;
  transform: translateY(calc(6 * var(--u)));
  animation: spLabelIn 0.30s ease calc(var(--sd) + 0.08s) forwards;
}
@media (max-aspect-ratio: 1/1) {
  .sp-station.is-desktop-only {
    display: none;
  }
  .sp-station {
    transform: translateX(calc(var(--sxm) * var(--u)));
  }
  .sp-station-label {
    font-size: calc(11.5 * var(--u));
    letter-spacing: 0.22em;
  }
}

/* Phase 3-5: Morph to Brand Lockup */
.sp-mark-stage {
  position: absolute;
  left: 50%;
  top: 50%;
  width: calc(86 * var(--u));
  height: calc(86 * var(--u));
  margin-left: calc(-43 * var(--u));
  margin-top: calc(-64 * var(--u));
  opacity: 0;
  transform: translateX(0) scale(0.55);
  animation:
    spMarkAppear 0.28s ease 2.86s forwards,
    spMarkSlideLeft 0.52s cubic-bezier(.7,0,.2,1) 2.94s forwards;
}

.sp-lockup-text {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(calc(-128 * var(--u)), calc(-66 * var(--u)));
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  width: calc(480 * var(--u));
}

.sp-mask-row {
  overflow: hidden;
}

.sp-wordmark {
  font-family: Manrope, Inter, system-ui, sans-serif;
  font-size: calc(64 * var(--u));
  font-weight: 600;
  line-height: 1.05;
  letter-spacing: -0.025em;
  transform: translateY(112%);
  animation: spRiseMask 0.72s cubic-bezier(.2,.9,.2,1) 3.30s forwards;
}
.sp-wordmark-pilot {
  color: #FF9F1C;
}

.sp-caption {
  margin-top: calc(8 * var(--u));
  font-size: calc(13.5 * var(--u));
  font-weight: 600;
  letter-spacing: 0.28em;
  color: #B9C2F0;
  opacity: 0;
  transform: translateY(105%);
  animation:
    spRiseMask 0.55s cubic-bezier(.2,.9,.2,1) 3.50s forwards,
    spFadeOnly 0.45s ease 3.50s forwards;
}

.sp-rule-wrap {
  position: relative;
  width: calc(430 * var(--u));
  height: calc(2.5 * var(--u));
  margin-top: calc(22 * var(--u));
}
.sp-rule-line {
  width: 100%;
  height: 100%;
  background: linear-gradient(90deg, #FF9F1C 0%, #35D6F5 100%);
  transform-origin: left center;
  transform: scaleX(0);
  animation: spScaleLine 0.58s cubic-bezier(.4,0,.2,1) 4.30s forwards;
}
.sp-rule-dot {
  position: absolute;
  left: 0;
  top: 50%;
  width: calc(8 * var(--u));
  height: calc(8 * var(--u));
  margin-top: calc(-4 * var(--u));
  margin-left: calc(-4 * var(--u));
  border-radius: 50%;
  background: #35D6F5;
  opacity: 0;
  transform: translateX(0);
  animation: spDotTravel 0.65s cubic-bezier(.4,0,.2,1) 4.30s forwards;
}

.sp-tagline {
  margin-top: calc(16 * var(--u));
  font-size: calc(17 * var(--u));
  font-weight: 500;
  color: #e2e8f0;
  letter-spacing: 0.01em;
  opacity: 0;
  transform: translateY(calc(12 * var(--u)));
  animation: spTaglineUp 0.48s cubic-bezier(.2,0,.2,1) 4.62s forwards;
}

@media (max-aspect-ratio: 1/1) {
  .sp-mark-stage {
    width: calc(74 * var(--u));
    height: calc(74 * var(--u));
    margin-left: calc(-37 * var(--u));
    margin-top: calc(-58 * var(--u));
    animation:
      spMarkAppear 0.28s ease 2.86s forwards,
      spMarkSlideLeftMobile 0.52s cubic-bezier(.7,0,.2,1) 2.94s forwards;
  }
  .sp-lockup-text {
    transform: translate(calc(-105 * var(--u)), calc(-60 * var(--u)));
    width: calc(390 * var(--u));
  }
  .sp-wordmark {
    font-size: calc(52 * var(--u));
  }
  .sp-rule-wrap {
    width: calc(350 * var(--u));
  }
}

.sp-skip-btn {
  position: fixed;
  right: max(18px, env(safe-area-inset-right));
  bottom: max(18px, env(safe-area-inset-bottom));
  min-width: 76px;
  min-height: 44px;
  padding: 0 18px;
  border-radius: 99px;
  border: 1px solid rgba(185, 194, 240, 0.32);
  background: rgba(15, 23, 42, 0.72);
  color: #B9C2F0;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.14em;
  cursor: pointer;
  opacity: 0;
  transform: translateY(6px);
  animation: spSkipShow 0.30s ease 1.00s forwards;
}
.sp-skip-btn:hover {
  border-color: #FF9F1C;
  color: #ffffff;
}

/* Keyframes strictly animating transform, opacity, stroke-dashoffset */
@keyframes spGridIn {
  from { opacity: 0; }
  to { opacity: 0.08; }
}
@keyframes spFadeOut {
  to { opacity: 0; }
}
@keyframes spFadeOnly {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes spBeltDraw {
  from { stroke-dashoffset: 1020; }
  to { stroke-dashoffset: 0; }
}
@keyframes spBeltCollapse {
  to { transform: translate(-50%, -50%) scaleX(0.02); opacity: 0; }
}
@keyframes spCrateRide {
  0% { opacity: 0; transform: translateX(calc(-480 * var(--u))) scale(0.85); }
  8% { opacity: 1; }
  80% { opacity: 1; transform: translateX(calc(440 * var(--u))) scale(1); }
  100% { opacity: 1; transform: translateX(0) scale(1); }
}
@keyframes spCrateRideMobile {
  0% { opacity: 0; transform: translateX(calc(-310 * var(--u))) scale(0.85); }
  8% { opacity: 1; }
  80% { opacity: 1; transform: translateX(calc(290 * var(--u))) scale(1); }
  100% { opacity: 1; transform: translateX(0) scale(1); }
}
@keyframes spCrateFadeOut {
  to { opacity: 0; transform: translateX(0) scale(0.72); }
}
@keyframes spStrokeDraw {
  to { stroke-dashoffset: 0; }
}
@keyframes spStationEnter {
  0% { opacity: 0; transform: translateY(calc(6 * var(--u))) scale(0.92); color: #B9C2F0; }
  45% { opacity: 1; transform: translateY(calc(-4 * var(--u))) scale(1.16); color: #FF9F1C; }
  100% { opacity: 0.94; transform: translateY(0) scale(1); color: #B9C2F0; }
}
@keyframes spLabelIn {
  to { opacity: 1; transform: translateY(0); }
}
@keyframes spStationCollapse {
  to { transform: translateX(0) scale(0.15); opacity: 0; }
}
@keyframes spSparkPop {
  0% { opacity: 0; transform: scale(0) rotate(-35deg); }
  70% { opacity: 1; transform: scale(1.18) rotate(0deg); }
  100% { opacity: 1; transform: scale(1) rotate(0deg); }
}
@keyframes spSparkAbsorb {
  to { opacity: 0; transform: scale(0.3) translateY(calc(16 * var(--u))); }
}
@keyframes spPulseRing {
  0% { opacity: 0.9; transform: scale(0.35); }
  100% { opacity: 0; transform: scale(2.35); }
}
@keyframes spMarkAppear {
  from { opacity: 0; transform: translateX(0) scale(0.55); }
  to { opacity: 1; transform: translateX(0) scale(1); }
}
@keyframes spMarkSlideLeft {
  from { transform: translateX(0) scale(1); }
  to { transform: translateX(calc(-196 * var(--u))) scale(1); }
}
@keyframes spMarkSlideLeftMobile {
  from { transform: translateX(0) scale(1); }
  to { transform: translateX(calc(-165 * var(--u))) scale(1); }
}
@keyframes spRiseMask {
  from { transform: translateY(112%); }
  to { transform: translateY(0); }
}
@keyframes spScaleLine {
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
}
@keyframes spDotTravel {
  0% { opacity: 1; transform: translateX(0) scale(0.8); }
  75% { opacity: 1; transform: translateX(calc(430 * var(--u))) scale(1.15); }
  100% { opacity: 0; transform: translateX(calc(430 * var(--u))) scale(0.5); }
}
@keyframes spTaglineUp {
  from { opacity: 0; transform: translateY(calc(12 * var(--u))); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes spSkipShow {
  to { opacity: 1; transform: translateY(0); }
}
@keyframes spIntroExit {
  from { opacity: 1; transform: scale(1); }
  to { opacity: 0; transform: scale(1.04); }
}
@keyframes spSkipFade {
  from { opacity: 1; }
  to { opacity: 0; }
}

/* Reduced motion: show final crisp lockup immediately for 1.2s, then fade */
.sp-intro-root.is-reduced {
  animation: spIntroExit 0.30s ease 1.20s forwards;
}
.sp-intro-root.is-reduced .sp-belt-wrap,
.sp-intro-root.is-reduced .sp-crate-mover,
.sp-intro-root.is-reduced .sp-ai-burst,
.sp-intro-root.is-reduced .sp-station {
  display: none;
}
.sp-intro-root.is-reduced .sp-grid-static,
.sp-intro-root.is-reduced .sp-intro-grid {
  opacity: 0.08;
  animation: none;
}
.sp-intro-root.is-reduced .sp-mark-stage {
  opacity: 1;
  transform: translateX(calc(-196 * var(--u))) scale(1);
  animation: none;
}
@media (max-aspect-ratio: 1/1) {
  .sp-intro-root.is-reduced .sp-mark-stage {
    transform: translateX(calc(-165 * var(--u))) scale(1);
  }
}
.sp-intro-root.is-reduced .sp-wordmark,
.sp-intro-root.is-reduced .sp-caption {
  opacity: 1;
  transform: translateY(0);
  animation: none;
}
.sp-intro-root.is-reduced .sp-rule-line {
  transform: scaleX(1);
  animation: none;
}
.sp-intro-root.is-reduced .sp-rule-dot {
  display: none;
}
.sp-intro-root.is-reduced .sp-tagline {
  opacity: 1;
  transform: translateY(0);
  animation: none;
}
.sp-intro-root.is-reduced .sp-skip-btn {
  opacity: 1;
  transform: none;
  animation: none;
}
`;

export const StockPilotIntro: React.FC = () => {
  const [reducedMotion] = useState<boolean>(() => {
    try {
      return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
    } catch {
      return false;
    }
  });

  const [mounted, setMounted] = useState<boolean>(() => {
    try {
      if (new URLSearchParams(window.location.search).has('intro')) return true;
      return sessionStorage.getItem(INTRO_SESSION_KEY) !== '1';
    } catch {
      return true;
    }
  });

  const [exiting, setExiting] = useState(false);

  const finish = useCallback(() => {
    try {
      sessionStorage.setItem(INTRO_SESSION_KEY, '1');
    } catch {
      // ignore storage failure in private browsing
    }
    setMounted(false);
    window.dispatchEvent(new CustomEvent('stockpilot:intro-end'));
  }, []);

  const triggerSkip = useCallback(() => {
    if (exiting) return;
    setExiting(true);
    window.setTimeout(finish, INTRO_FADE_MS);
  }, [exiting, finish]);

  useEffect(() => {
    if (!mounted) {
      window.dispatchEvent(new CustomEvent('stockpilot:intro-end'));
      return undefined;
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') triggerSkip();
    };
    window.addEventListener('keydown', onKeyDown);

    const totalMs = reducedMotion ? INTRO_REDUCED_HOLD_MS + INTRO_FADE_MS : INTRO_TOTAL_MS;
    const endTimer = window.setTimeout(finish, totalMs);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(endTimer);
    };
  }, [mounted, reducedMotion, triggerSkip, finish]);

  if (!mounted) return null;

  return (
    <div
      className={`sp-intro-root${reducedMotion ? ' is-reduced' : ''}${exiting ? ' is-exiting' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="StockPilot ERP Intro"
    >
      <style>{INTRO_STYLES}</style>
      <div className="sp-intro-grid" aria-hidden="true" />

      <div className="sp-intro-stage">
        {/* Conveyor Belt Line */}
        <div className="sp-belt-wrap" aria-hidden="true">
          <svg className="sp-belt-svg" viewBox="0 0 1020 4" preserveAspectRatio="none">
            <line className="sp-belt-line" x1="0" y1="2" x2="1020" y2="2" />
          </svg>
        </div>

        {/* 6 Manufacturing Station Line Icons (4 shown on mobile portrait) */}
        {STATIONS.map((s) => (
          <div
            key={s.id}
            className={`sp-station${s.xMobile === null ? ' is-desktop-only' : ''}`}
            style={
              {
                '--sx': s.xDesktop,
                '--sxm': s.xMobile ?? 0,
                '--sd': `${s.delaySec}s`,
              } as React.CSSProperties
            }
          >
            <svg className="sp-station-icon" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              {s.icon}
            </svg>
            <span className="sp-station-label">{s.label}</span>
          </div>
        ))}

        {/* Small Amber Crate Riding Belt */}
        <div className="sp-crate-mover" aria-hidden="true">
          <svg viewBox="0 0 44 44" fill="none" width="100%" height="100%">
            <path
              d="M22 4 L38 13 L38 31 L22 40 L6 31 L6 13 Z"
              stroke={INTRO_ACCENT_AMBER}
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="#0b1220"
            />
            <path
              d="M6 13 L22 22 L38 13 M22 22 L22 40"
              stroke={INTRO_ACCENT_AMBER}
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        {/* Cyan 4-Point AI Spark + Single Pulse Ring */}
        <div className="sp-ai-burst" aria-hidden="true">
          <div className="sp-ai-ring" />
          <svg className="sp-ai-star" viewBox="0 0 24 24" fill="none">
            <path
              d="M12 1 L14.6 9.4 L23 12 L14.6 14.6 L12 23 L9.4 14.6 L1 12 L9.4 9.4 Z"
              fill={INTRO_ACCENT_CYAN}
            />
          </svg>
        </div>

        {/* Final Brand Lockup: Isometric Mark + Wordmark + Caption + Gradient Line + Tagline */}
        <div className="sp-mark-stage" aria-hidden="true">
          <StockPilotMark size="100%" strokeWidth={6} />
        </div>

        <div className="sp-lockup-text">
          <div className="sp-mask-row">
            <div className="sp-wordmark">
              Stock<span className="sp-wordmark-pilot">Pilot</span>
            </div>
          </div>
          <div className="sp-mask-row">
            <div className="sp-caption">ERP FOR MANUFACTURERS</div>
          </div>
          <div className="sp-rule-wrap" aria-hidden="true">
            <div className="sp-rule-line" />
            <div className="sp-rule-dot" />
          </div>
          <div className="sp-tagline">Every department. One system. Intelligent.</div>
        </div>
      </div>

      <button type="button" className="sp-skip-btn" onClick={triggerSkip} aria-label="Skip intro">
        SKIP
      </button>
    </div>
  );
};

export default StockPilotIntro;
