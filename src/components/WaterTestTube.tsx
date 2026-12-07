import { useEffect, useId, useRef, useState, type PointerEvent } from 'react';
import {
  needsIOSMotionPermission,
  requestIOSMotionPermission,
  subscribeGravityTilt,
} from '../lib/gravitySensor';

interface WaterTestTubeProps {
  waterMl: number;
  goalMl: number;
  onTapTube?: () => void;
}

interface Bubble {
  x: number;
  y: number;
  r: number;
  speed: number;
  phase: number;
  opacity: number;
}

// Geometry inside 88x148 viewBox
const VB_W = 88;
const VB_H = 148;
const TUBE_X = 20;
const TUBE_W = 48;
const TUBE_TOP = 18;
const TUBE_BOTTOM = 136;
const TUBE_RADIUS = TUBE_W / 2; // 24 -> perfect rounded hemispherical test tube base
const TUBE_CENTER_X = TUBE_X + TUBE_W / 2; // 44
const LIQUID_MIN_Y = 30; // 100% fill sits comfortably below flared rim
const LIQUID_MAX_Y = TUBE_BOTTOM - 2; // 0% fill

function buildWavePath(
  surfaceY: number,
  tiltSlope: number,
  phase: number,
  amp: number,
  extraOffset = 0
): string {
  const x0 = TUBE_X - 24;
  const x1 = TUBE_X + TUBE_W + 24;
  const steps = 16;
  const parts: string[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = x0 + (x1 - x0) * t;
    const dx = x - TUBE_CENTER_X;
    const y =
      surfaceY +
      extraOffset +
      dx * tiltSlope +
      Math.sin(t * Math.PI * 2.2 + phase) * amp +
      Math.cos(t * Math.PI * 4.1 - phase * 1.35) * (amp * 0.35);
    parts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }

  parts.push(`L ${x1} ${VB_H + 30}`);
  parts.push(`L ${x0} ${VB_H + 30} Z`);
  return parts.join(' ');
}

function buildMeniscusPath(surfaceY: number, tiltSlope: number, phase: number, amp: number): string {
  const x0 = TUBE_X - 6;
  const x1 = TUBE_X + TUBE_W + 6;
  const steps = 14;
  const parts: string[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = x0 + (x1 - x0) * t;
    const dx = x - TUBE_CENTER_X;
    const y =
      surfaceY +
      dx * tiltSlope +
      Math.sin(t * Math.PI * 2.2 + phase) * amp +
      Math.cos(t * Math.PI * 4.1 - phase * 1.35) * (amp * 0.35);
    parts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return parts.join(' ');
}

function createInitialBubbles(): Bubble[] {
  return Array.from({ length: 9 }, (_, i) => ({
    x: TUBE_X + 8 + ((i * 11) % (TUBE_W - 16)),
    y: TUBE_BOTTOM - 10 - i * 11,
    r: 1.1 + (i % 3) * 0.65,
    speed: 10 + (i % 4) * 5.5,
    phase: i * 1.1,
    opacity: 0.28 + (i % 3) * 0.16,
  }));
}

export function WaterTestTube({ waterMl, goalMl, onTapTube }: WaterTestTubeProps) {
  const uid = useId().replace(/:/g, '');
  const fillRatio = Math.max(0, Math.min(1, goalMl > 0 ? waterMl / goalMl : 0));
  const goalReached = goalMl > 0 && waterMl >= goalMl;

  const [sensorActive, setSensorActive] = useState(false);
  const [iosNeedsTap, setIosNeedsTap] = useState(() => needsIOSMotionPermission());
  const [pouring, setPouring] = useState(false);

  const frontWaveRef = useRef<SVGPathElement>(null);
  const backWaveRef = useRef<SVGPathElement>(null);
  const meniscusRef = useRef<SVGPathElement>(null);
  const pourStreamRef = useRef<SVGLineElement>(null);
  const bubbleRefs = useRef<(SVGCircleElement | null)[]>([]);

  const physics = useRef({
    targetFill: fillRatio,
    currentFill: fillRatio,
    fillVel: 0,
    targetTilt: 0,
    currentTilt: 0,
    tiltVel: 0,
    waveEnergy: 0.25,
    phase: 0,
    pourAlpha: 0,
    bubbles: createInitialBubbles(),
    prevMl: waterMl,
    dragLastX: null as number | null,
  });

  // React to waterMl changes with pour splash + slosh impulse
  useEffect(() => {
    const p = physics.current;
    p.targetFill = fillRatio;
    const delta = waterMl - p.prevMl;
    p.prevMl = waterMl;

    if (delta > 0) {
      p.tiltVel += (Math.random() > 0.5 ? 1 : -1) * 1.65;
      p.waveEnergy = Math.min(1.6, p.waveEnergy + 1.05);
      p.pourAlpha = 1;
      setPouring(true);
      const timer = window.setTimeout(() => setPouring(false), 620);
      return () => window.clearTimeout(timer);
    }
    if (delta < 0) {
      p.tiltVel += (Math.random() > 0.5 ? 1 : -1) * 0.85;
      p.waveEnergy = Math.min(1.2, p.waveEnergy + 0.55);
    }
  }, [waterMl, fillRatio]);

  // Gravity sensor subscription
  useEffect(() => {
    if (iosNeedsTap) return;
    return subscribeGravityTilt(
      ({ tiltRad, impulse }) => {
        physics.current.targetTilt = tiltRad;
        if (Math.abs(impulse) > 0.04) {
          physics.current.tiltVel += impulse * 1.4;
          physics.current.waveEnergy = Math.min(1.5, physics.current.waveEnergy + Math.abs(impulse) * 0.9);
        }
      },
      (active) => setSensorActive(active)
    );
  }, [iosNeedsTap]);

  // 60fps spring-damped liquid & bubble animation loop
  useEffect(() => {
    const reducedMotion =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const applyFrame = (fill: number, tiltRad: number, phase: number, energy: number, pourAlpha: number) => {
      const clampedFill = Math.max(0, Math.min(1.03, fill));
      const surfaceY = LIQUID_MAX_Y - clampedFill * (LIQUID_MAX_Y - LIQUID_MIN_Y);
      const hasWater = clampedFill > 0.008;
      // Suppress extreme tilt when empty or 100% topped out
      const tiltScale = hasWater ? Math.sin(Math.min(1, clampedFill) * Math.PI * 0.85 + 0.15) : 0;
      const slope = Math.tan(tiltRad) * 0.86 * tiltScale;
      const amp = hasWater ? Math.min(6.4, 1.15 + energy * 3.3) : 0;

      if (frontWaveRef.current) {
        frontWaveRef.current.setAttribute(
          'd',
          hasWater ? buildWavePath(surfaceY, slope, phase, amp, 0) : ''
        );
      }
      if (backWaveRef.current) {
        backWaveRef.current.setAttribute(
          'd',
          hasWater ? buildWavePath(surfaceY, slope * 0.82, phase + 2.1, amp * 0.85, -1.6) : ''
        );
      }
      if (meniscusRef.current) {
        meniscusRef.current.setAttribute(
          'd',
          hasWater ? buildMeniscusPath(surfaceY, slope, phase, amp) : ''
        );
      }
      if (pourStreamRef.current) {
        pourStreamRef.current.setAttribute('y2', String(Math.min(TUBE_BOTTOM - 4, surfaceY + 4)));
        pourStreamRef.current.setAttribute('opacity', String(Math.max(0, pourAlpha).toFixed(2)));
      }

      const bubbles = physics.current.bubbles;
      for (let i = 0; i < bubbles.length; i++) {
        const el = bubbleRefs.current[i];
        if (!el) continue;
        const b = bubbles[i];
        const localSurfaceY = surfaceY + (b.x - TUBE_CENTER_X) * slope + 3;
        const visible = hasWater && b.y > localSurfaceY && b.y < TUBE_BOTTOM - 4;
        if (!visible) {
          el.setAttribute('opacity', '0');
          continue;
        }
        el.setAttribute('cx', (b.x + Math.sin(phase * 1.4 + b.phase) * 2.2).toFixed(1));
        el.setAttribute('cy', b.y.toFixed(1));
        el.setAttribute('r', b.r.toFixed(1));
        el.setAttribute('opacity', (b.opacity * Math.min(1, (b.y - localSurfaceY) / 10)).toFixed(2));
      }
    };

    if (reducedMotion) {
      applyFrame(fillRatio, 0, 0, 0.15, 0);
      return;
    }

    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      if (document.visibilityState === 'hidden') {
        rafId = window.requestAnimationFrame(step);
        lastTime = now;
        return;
      }

      const dt = Math.min(0.05, Math.max(0.004, (now - lastTime) / 1000));
      lastTime = now;

      const p = physics.current;

      // Spring-damped fill height
      const fillForce = (p.targetFill - p.currentFill) * 28;
      p.fillVel = (p.fillVel + fillForce * dt) * Math.exp(-6.5 * dt);
      p.currentFill += p.fillVel * dt;

      // Spring-damped gravity slosh angle
      const tiltForce = (p.targetTilt - p.currentTilt) * 34;
      p.tiltVel = (p.tiltVel + tiltForce * dt) * Math.exp(-3.4 * dt);
      p.currentTilt += p.tiltVel * dt;

      // Wave energy decays smoothly to gentle ambient ripple
      const sloshSpeed = Math.abs(p.tiltVel);
      p.waveEnergy = Math.max(
        0.16,
        Math.min(1.6, p.waveEnergy * Math.exp(-1.9 * dt) + sloshSpeed * dt * 1.15)
      );
      p.phase += dt * (2.6 + p.waveEnergy * 2.4);
      if (p.pourAlpha > 0) {
        p.pourAlpha = Math.max(0, p.pourAlpha - dt * 1.85);
      }

      // Advance rising bubbles
      const surfaceY = LIQUID_MAX_Y - Math.max(0, p.currentFill) * (LIQUID_MAX_Y - LIQUID_MIN_Y);
      const speedBoost = 1 + p.waveEnergy * 1.3;
      for (const b of p.bubbles) {
        b.y -= b.speed * speedBoost * dt;
        if (b.y < surfaceY + 2) {
          b.y = TUBE_BOTTOM - 5 - Math.random() * 12;
          b.x = TUBE_X + 7 + Math.random() * (TUBE_W - 14);
        }
      }

      applyFrame(p.currentFill, p.currentTilt, p.phase, p.waveEnergy, p.pourAlpha);
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [fillRatio]);

  const handlePointerDown = async (event: PointerEvent<HTMLButtonElement>) => {
    physics.current.dragLastX = event.clientX;
    physics.current.tiltVel += (Math.random() > 0.5 ? 1 : -1) * 1.45;
    physics.current.waveEnergy = Math.min(1.5, physics.current.waveEnergy + 0.85);

    if (iosNeedsTap) {
      const granted = await requestIOSMotionPermission();
      if (granted) setIosNeedsTap(false);
    }
    onTapTube?.();
  };

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (physics.current.dragLastX == null || event.buttons === 0) return;
    const dx = event.clientX - physics.current.dragLastX;
    physics.current.dragLastX = event.clientX;
    physics.current.tiltVel += Math.max(-0.9, Math.min(0.9, dx * 0.06));
    physics.current.waveEnergy = Math.min(1.5, physics.current.waveEnergy + Math.abs(dx) * 0.025);
  };

  const handlePointerUp = () => {
    physics.current.dragLastX = null;
  };

  const pct = Math.min(100, Math.round(fillRatio * 100));

  return (
    <button
      type="button"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerUp}
      aria-label={`饮水实体试管，当前 ${waterMl} / ${goalMl} 毫升（${pct}%），点击或倾斜手机可晃动水面`}
      title={sensorActive ? '重力感应已开启 · 倾斜手机可晃动水面' : '点击或左右滑动试管晃动水面'}
      className="group relative flex shrink-0 flex-col items-center justify-center rounded-2xl p-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
    >
      <svg
        viewBox={`0 0 ${VB_W} ${VB_H}`}
        className="h-[118px] w-[70px] overflow-visible drop-shadow-[0_10px_18px_rgba(14,165,233,0.18)] transition-transform duration-200 active:scale-[0.97]"
      >
        <defs>
          {/* Inner test tube bore clip path */}
          <clipPath id={`bore-${uid}`}>
            <path
              d={`M ${TUBE_X + 2} ${TUBE_TOP + 2}
                  V ${TUBE_BOTTOM - TUBE_RADIUS}
                  A ${TUBE_RADIUS - 2} ${TUBE_RADIUS - 2} 0 0 0 ${TUBE_X + TUBE_W - 2} ${TUBE_BOTTOM - TUBE_RADIUS}
                  V ${TUBE_TOP + 2} Z`}
            />
          </clipPath>

          {/* Liquid front gradient */}
          <linearGradient id={`liq-front-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={goalReached ? '#34d399' : '#38bdf8'} stopOpacity="0.92" />
            <stop offset="52%" stopColor={goalReached ? '#10b981' : '#0ea5e9'} stopOpacity="0.94" />
            <stop offset="100%" stopColor={goalReached ? '#047857' : '#0369a1'} stopOpacity="0.98" />
          </linearGradient>

          {/* Liquid back wave gradient */}
          <linearGradient id={`liq-back-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={goalReached ? '#6ee7b7' : '#7dd3fc'} stopOpacity="0.58" />
            <stop offset="100%" stopColor={goalReached ? '#059669' : '#0284c7'} stopOpacity="0.72" />
          </linearGradient>

          {/* Glass cylinder ambient tint */}
          <linearGradient id={`glass-body-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.42" />
            <stop offset="20%" stopColor="#ffffff" stopOpacity="0.10" />
            <stop offset="78%" stopColor="#94a3b8" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.34" />
          </linearGradient>

          {/* Specular left glass reflection */}
          <linearGradient id={`glass-shine-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.72" />
            <stop offset="65%" stopColor="#ffffff" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.06" />
          </linearGradient>

          {/* Pouring stream gradient */}
          <linearGradient id={`pour-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#bae6fd" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.35" />
          </linearGradient>
        </defs>

        {/* Soft bottom shadow ellipse */}
        <ellipse
          cx={TUBE_CENTER_X}
          cy={TUBE_BOTTOM + 7}
          rx="18"
          ry="3.6"
          fill={goalReached ? 'rgba(16,185,129,0.28)' : 'rgba(14,165,233,0.24)'}
        />

        {/* Glass test tube back shell */}
        <path
          d={`M ${TUBE_X} ${TUBE_TOP}
              V ${TUBE_BOTTOM - TUBE_RADIUS}
              A ${TUBE_RADIUS} ${TUBE_RADIUS} 0 0 0 ${TUBE_X + TUBE_W} ${TUBE_BOTTOM - TUBE_RADIUS}
              V ${TUBE_TOP} Z`}
          fill={`url(#glass-body-${uid})`}
        />

        {/* Dynamic sloshing water + rising bubbles clipped inside tube */}
        <g clipPath={`url(#bore-${uid})`}>
          {/* Pouring splash stream when +250ml is tapped */}
          <line
            ref={pourStreamRef}
            x1={TUBE_CENTER_X}
            y1={TUBE_TOP - 2}
            x2={TUBE_CENTER_X}
            y2={TUBE_BOTTOM - 20}
            stroke={`url(#pour-${uid})`}
            strokeWidth={pouring ? '4.5' : '3'}
            strokeLinecap="round"
            opacity="0"
          />

          {/* Back translucent wave */}
          <path ref={backWaveRef} fill={`url(#liq-back-${uid})`} />

          {/* Front main liquid body */}
          <path ref={frontWaveRef} fill={`url(#liq-front-${uid})`} />

          {/* Bright liquid surface meniscus rim */}
          <path
            ref={meniscusRef}
            fill="none"
            stroke="rgba(255,255,255,0.75)"
            strokeWidth="1.6"
            strokeLinecap="round"
          />

          {/* Rising micro-bubbles */}
          {physics.current.bubbles.map((_, i) => (
            <circle
              key={i}
              ref={(el) => {
                bubbleRefs.current[i] = el;
              }}
              cx={TUBE_CENTER_X}
              cy={TUBE_BOTTOM - 10}
              r="1.5"
              fill="#ffffff"
              opacity="0"
            />
          ))}
        </g>

        {/* Etched lab graduation ticks (25%, 50%, 75%, 100%) */}
        {[0.25, 0.5, 0.75, 1].map((mark) => {
          const y = LIQUID_MAX_Y - mark * (LIQUID_MAX_Y - LIQUID_MIN_Y);
          const isHalfOrFull = mark === 0.5 || mark === 1;
          return (
            <line
              key={mark}
              x1={TUBE_X + TUBE_W - (isHalfOrFull ? 11 : 7)}
              y1={y}
              x2={TUBE_X + TUBE_W - 3.5}
              y2={y}
              stroke="currentColor"
              strokeOpacity={isHalfOrFull ? 0.45 : 0.28}
              strokeWidth={isHalfOrFull ? 1.3 : 1}
              strokeLinecap="round"
            />
          );
        })}

        {/* Left glass specular highlight bar */}
        <path
          d={`M ${TUBE_X + 6.5} ${TUBE_TOP + 8}
              V ${TUBE_BOTTOM - TUBE_RADIUS - 2}
              Q ${TUBE_X + 7} ${TUBE_BOTTOM - 12} ${TUBE_X + 16} ${TUBE_BOTTOM - 6}`}
          fill="none"
          stroke={`url(#glass-shine-${uid})`}
          strokeWidth="4.2"
          strokeLinecap="round"
        />

        {/* Right subtle specular edge */}
        <line
          x1={TUBE_X + TUBE_W - 5.5}
          y1={TUBE_TOP + 12}
          x2={TUBE_X + TUBE_W - 5.5}
          y2={TUBE_BOTTOM - TUBE_RADIUS - 4}
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1.6"
          strokeLinecap="round"
        />

        {/* Crisp glass outer wall contour */}
        <path
          d={`M ${TUBE_X} ${TUBE_TOP}
              V ${TUBE_BOTTOM - TUBE_RADIUS}
              A ${TUBE_RADIUS} ${TUBE_RADIUS} 0 0 0 ${TUBE_X + TUBE_W} ${TUBE_BOTTOM - TUBE_RADIUS}
              V ${TUBE_TOP}`}
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.32"
          strokeWidth="1.8"
          strokeLinecap="round"
        />

        {/* Flared borosilicate test tube lip at top */}
        <rect
          x={TUBE_X - 4.5}
          y={TUBE_TOP - 5}
          width={TUBE_W + 9}
          height="6.5"
          rx="3.25"
          fill="rgba(255,255,255,0.28)"
          stroke="currentColor"
          strokeOpacity="0.38"
          strokeWidth="1.4"
        />
        <line
          x1={TUBE_X - 1}
          y1={TUBE_TOP - 2.6}
          x2={TUBE_X + 16}
          y2={TUBE_TOP - 2.6}
          stroke="rgba(255,255,255,0.85)"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
      </svg>

      {/* Subtle status micro-tag under tube */}
      <span className="mt-0.5 text-[10px] font-bold tabular-nums text-[var(--accent-text)]">
        {pct}%{sensorActive ? ' · 重力' : iosNeedsTap ? ' · 点开重力' : ''}
      </span>
    </button>
  );
}
