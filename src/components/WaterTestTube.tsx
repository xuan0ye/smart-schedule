import { useEffect, useId, useRef, useState, type PointerEvent } from 'react';
import {
  getLatestGravityReading,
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
const TUBE_RADIUS = TUBE_W / 2; // 24 -> rounded hemispherical test tube base
const TUBE_CENTER_X = TUBE_X + TUBE_W / 2; // 44
const LIQUID_MIN_Y = 30; // 100% fill sits cleanly below flared rim
const LIQUID_MAX_Y = TUBE_BOTTOM - 2; // 0% fill

function buildWavePath(
  surfaceY: number,
  tiltSlope: number,
  phase: number,
  amp: number,
  extraOffset = 0
): string {
  const x0 = TUBE_X - 30;
  const x1 = TUBE_X + TUBE_W + 30;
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

  parts.push(`L ${x1} ${VB_H + 40}`);
  parts.push(`L ${x0} ${VB_H + 40} Z`);
  return parts.join(' ');
}

function buildMeniscusPath(surfaceY: number, tiltSlope: number, phase: number, amp: number): string {
  const x0 = TUBE_X - 8;
  const x1 = TUBE_X + TUBE_W + 8;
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
  return Array.from({ length: 10 }, (_, i) => ({
    x: TUBE_X + 8 + ((i * 11) % (TUBE_W - 16)),
    y: TUBE_BOTTOM - 10 - i * 10,
    r: 1.1 + (i % 3) * 0.65,
    speed: 11 + (i % 4) * 5.5,
    phase: i * 1.1,
    opacity: 0.3 + (i % 3) * 0.16,
  }));
}

export function WaterTestTube({ waterMl, goalMl, onTapTube }: WaterTestTubeProps) {
  const uid = useId().replace(/:/g, '');
  const fillRatio = Math.max(0, Math.min(1, goalMl > 0 ? waterMl / goalMl : 0));
  const goalReached = goalMl > 0 && waterMl >= goalMl;

  const [sensorActive, setSensorActive] = useState(() => getLatestGravityReading() !== null);
  const [iosNeedsTap, setIosNeedsTap] = useState(() => needsIOSMotionPermission());
  const [pouring, setPouring] = useState(false);

  const frontWaveRef = useRef<SVGPathElement>(null);
  const backWaveRef = useRef<SVGPathElement>(null);
  const meniscusRef = useRef<SVGPathElement>(null);
  const pourStreamRef = useRef<SVGLineElement>(null);
  const bubbleRefs = useRef<(SVGCircleElement | null)[]>([]);

  const initialGravity = getLatestGravityReading();
  const physics = useRef({
    targetFill: fillRatio,
    currentFill: fillRatio,
    fillVel: 0,
    targetTilt: initialGravity?.tiltRad ?? 0,
    currentTilt: initialGravity?.tiltRad ?? 0,
    // Gentle entrance ripple the moment the user switches onto this page
    tiltVel: fillRatio > 0 ? 0.65 : 0,
    waveEnergy: fillRatio > 0 ? 0.65 : 0.2,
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
      p.tiltVel += (Math.random() > 0.5 ? 1 : -1) * 1.85;
      p.waveEnergy = Math.min(1.8, p.waveEnergy + 1.15);
      p.pourAlpha = 1;
      setPouring(true);
      const timer = window.setTimeout(() => setPouring(false), 620);
      return () => window.clearTimeout(timer);
    }
    if (delta < 0) {
      p.tiltVel += (Math.random() > 0.5 ? 1 : -1) * 0.9;
      p.waveEnergy = Math.min(1.4, p.waveEnergy + 0.6);
    }
  }, [waterMl, fillRatio]);

  // Always-on gravity sensor subscription (auto-starts immediately on Android/Desktop/non-permission browsers)
  useEffect(() => {
    if (iosNeedsTap) return;
    return subscribeGravityTilt(
      ({ tiltRad, impulse }) => {
        const p = physics.current;
        const angleJump = tiltRad - p.targetTilt;
        p.targetTilt = tiltRad;
        if (Math.abs(impulse) > 0.025 || Math.abs(angleJump) > 0.015) {
          p.tiltVel += impulse * 1.65 + angleJump * 1.8;
          p.waveEnergy = Math.min(
            1.8,
            p.waveEnergy + Math.abs(impulse) * 1.1 + Math.abs(angleJump) * 1.4
          );
        }
      },
      (active) => setSensorActive(active)
    );
  }, [iosNeedsTap]);

  // Continuous 60fps spring-damped liquid & anti-gravity bubble physics loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const applyFrame = (fill: number, tiltRad: number, phase: number, energy: number, pourAlpha: number) => {
      const clampedFill = Math.max(0, Math.min(1.03, fill));
      // Keep low-volume water (e.g. 250ml = 12.5%) clearly visible above the hemispherical bottom curve
      const visualFill = clampedFill > 0 ? Math.min(1.03, 0.08 + clampedFill * 0.92) : 0;
      const surfaceY = LIQUID_MAX_Y - visualFill * (LIQUID_MAX_Y - LIQUID_MIN_Y);
      const hasWater = clampedFill > 0.005;

      // Vivid true-horizontal tilt even at low fill; only taper slightly right at 100% rim
      const topTaper = clampedFill > 0.92 ? Math.max(0.45, 1 - (clampedFill - 0.92) * 5) : 1;
      const slope = hasWater ? Math.tan(tiltRad) * 1.12 * topTaper : 0;
      const amp = hasWater ? Math.min(6.8, 1.2 + energy * 3.4) : 0;

      if (frontWaveRef.current) {
        frontWaveRef.current.setAttribute(
          'd',
          hasWater ? buildWavePath(surfaceY, slope, phase, amp, 0) : ''
        );
      }
      if (backWaveRef.current) {
        backWaveRef.current.setAttribute(
          'd',
          hasWater ? buildWavePath(surfaceY, slope * 0.85, phase + 2.1, amp * 0.88, -1.7) : ''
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
        el.setAttribute('cx', (b.x + Math.sin(phase * 1.4 + b.phase) * 2.1).toFixed(1));
        el.setAttribute('cy', b.y.toFixed(1));
        el.setAttribute('r', b.r.toFixed(1));
        el.setAttribute('opacity', (b.opacity * Math.min(1, (b.y - localSurfaceY) / 10)).toFixed(2));
      }
    };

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
      p.fillVel = (p.fillVel + fillForce * dt) * Math.exp(-6.2 * dt);
      p.currentFill += p.fillVel * dt;

      // Responsive spring-damped gravity slosh angle
      const tiltForce = (p.targetTilt - p.currentTilt) * 42;
      p.tiltVel = (p.tiltVel + tiltForce * dt) * Math.exp(-3.1 * dt);
      p.currentTilt += p.tiltVel * dt;

      // Wave energy decays smoothly to living ambient ripple
      const sloshSpeed = Math.abs(p.tiltVel);
      p.waveEnergy = Math.max(
        0.18,
        Math.min(1.8, p.waveEnergy * Math.exp(-1.75 * dt) + sloshSpeed * dt * 1.25)
      );
      p.phase += dt * (2.8 + p.waveEnergy * 2.6);
      if (p.pourAlpha > 0) {
        p.pourAlpha = Math.max(0, p.pourAlpha - dt * 1.85);
      }

      // Advance rising bubbles along anti-gravity direction
      const visualFill = p.currentFill > 0 ? Math.min(1.03, 0.08 + p.currentFill * 0.92) : 0;
      const surfaceY = LIQUID_MAX_Y - visualFill * (LIQUID_MAX_Y - LIQUID_MIN_Y);
      const speedBoost = 1 + p.waveEnergy * 1.35;
      const driftX = -Math.sin(p.currentTilt) * 14 * dt;
      for (const b of p.bubbles) {
        b.y -= b.speed * speedBoost * dt;
        b.x = Math.max(TUBE_X + 6, Math.min(TUBE_X + TUBE_W - 6, b.x + driftX));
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
  }, []);

  const handlePointerDown = async (event: PointerEvent<HTMLButtonElement>) => {
    physics.current.dragLastX = event.clientX;
    physics.current.tiltVel += (Math.random() > 0.5 ? 1 : -1) * 1.5;
    physics.current.waveEnergy = Math.min(1.8, physics.current.waveEnergy + 0.9);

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
    physics.current.tiltVel += Math.max(-0.95, Math.min(0.95, dx * 0.065));
    physics.current.waveEnergy = Math.min(1.8, physics.current.waveEnergy + Math.abs(dx) * 0.03);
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
      aria-label={`饮水实体试管，当前 ${waterMl} / ${goalMl} 毫升（${pct}%），倾斜手机可实时晃动水面`}
      title={sensorActive ? '重力感应常开 · 倾斜手机可实时晃动水面' : '倾斜或轻滑试管晃动水面'}
      className="group relative flex shrink-0 flex-col items-center justify-center rounded-2xl p-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
    >
      <svg
        viewBox={`0 0 ${VB_W} ${VB_H}`}
        className="h-[118px] w-[70px] overflow-visible drop-shadow-[0_10px_18px_rgba(14,165,233,0.18)] transition-transform duration-200 active:scale-[0.97]"
      >
        <defs>
          <clipPath id={`bore-${uid}`}>
            <path
              d={`M ${TUBE_X + 2} ${TUBE_TOP + 2}
                  V ${TUBE_BOTTOM - TUBE_RADIUS}
                  A ${TUBE_RADIUS - 2} ${TUBE_RADIUS - 2} 0 0 0 ${TUBE_X + TUBE_W - 2} ${TUBE_BOTTOM - TUBE_RADIUS}
                  V ${TUBE_TOP + 2} Z`}
            />
          </clipPath>

          <linearGradient id={`liq-front-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={goalReached ? '#34d399' : '#38bdf8'} stopOpacity="0.93" />
            <stop offset="52%" stopColor={goalReached ? '#10b981' : '#0ea5e9'} stopOpacity="0.95" />
            <stop offset="100%" stopColor={goalReached ? '#047857' : '#0369a1'} stopOpacity="0.98" />
          </linearGradient>

          <linearGradient id={`liq-back-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={goalReached ? '#6ee7b7' : '#7dd3fc'} stopOpacity="0.6" />
            <stop offset="100%" stopColor={goalReached ? '#059669' : '#0284c7'} stopOpacity="0.74" />
          </linearGradient>

          <linearGradient id={`glass-body-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.42" />
            <stop offset="20%" stopColor="#ffffff" stopOpacity="0.10" />
            <stop offset="78%" stopColor="#94a3b8" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.34" />
          </linearGradient>

          <linearGradient id={`glass-shine-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.72" />
            <stop offset="65%" stopColor="#ffffff" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.06" />
          </linearGradient>

          <linearGradient id={`pour-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#bae6fd" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.35" />
          </linearGradient>
        </defs>

        <ellipse
          cx={TUBE_CENTER_X}
          cy={TUBE_BOTTOM + 7}
          rx="18"
          ry="3.6"
          fill={goalReached ? 'rgba(16,185,129,0.28)' : 'rgba(14,165,233,0.24)'}
        />

        <path
          d={`M ${TUBE_X} ${TUBE_TOP}
              V ${TUBE_BOTTOM - TUBE_RADIUS}
              A ${TUBE_RADIUS} ${TUBE_RADIUS} 0 0 0 ${TUBE_X + TUBE_W} ${TUBE_BOTTOM - TUBE_RADIUS}
              V ${TUBE_TOP} Z`}
          fill={`url(#glass-body-${uid})`}
        />

        <g clipPath={`url(#bore-${uid})`}>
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

          <path ref={backWaveRef} fill={`url(#liq-back-${uid})`} />
          <path ref={frontWaveRef} fill={`url(#liq-front-${uid})`} />

          <path
            ref={meniscusRef}
            fill="none"
            stroke="rgba(255,255,255,0.78)"
            strokeWidth="1.7"
            strokeLinecap="round"
          />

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

        <path
          d={`M ${TUBE_X + 6.5} ${TUBE_TOP + 8}
              V ${TUBE_BOTTOM - TUBE_RADIUS - 2}
              Q ${TUBE_X + 7} ${TUBE_BOTTOM - 12} ${TUBE_X + 16} ${TUBE_BOTTOM - 6}`}
          fill="none"
          stroke={`url(#glass-shine-${uid})`}
          strokeWidth="4.2"
          strokeLinecap="round"
        />

        <line
          x1={TUBE_X + TUBE_W - 5.5}
          y1={TUBE_TOP + 12}
          x2={TUBE_X + TUBE_W - 5.5}
          y2={TUBE_BOTTOM - TUBE_RADIUS - 4}
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1.6"
          strokeLinecap="round"
        />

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

      <span className="mt-0.5 text-[10px] font-bold tabular-nums text-[var(--accent-text)]">
        {pct}%{sensorActive ? ' · 重力' : iosNeedsTap ? ' · 点开重力' : ''}
      </span>
    </button>
  );
}
