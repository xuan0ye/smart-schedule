import { useId } from 'react';
import type { WeatherScene } from '../lib/weather';

interface WeatherAtmosphereProps {
  scene: WeatherScene;
}

const RAINDROPS = [
  { left: '8%', delay: '0s', dur: '0.85s', h: 18, op: 0.45 },
  { left: '16%', delay: '0.35s', dur: '0.78s', h: 24, op: 0.6 },
  { left: '24%', delay: '0.12s', dur: '0.92s', h: 16, op: 0.4 },
  { left: '33%', delay: '0.52s', dur: '0.80s', h: 22, op: 0.55 },
  { left: '42%', delay: '0.20s', dur: '0.75s', h: 20, op: 0.5 },
  { left: '51%', delay: '0.64s', dur: '0.88s', h: 26, op: 0.65 },
  { left: '60%', delay: '0.08s', dur: '0.82s', h: 18, op: 0.45 },
  { left: '68%', delay: '0.44s', dur: '0.74s', h: 24, op: 0.6 },
  { left: '76%', delay: '0.28s', dur: '0.90s', h: 19, op: 0.48 },
  { left: '84%', delay: '0.58s', dur: '0.79s', h: 23, op: 0.58 },
  { left: '92%', delay: '0.16s', dur: '0.86s', h: 17, op: 0.42 },
];

const STARS = [
  { left: '14%', top: '18%', size: 2.5, delay: '0s' },
  { left: '28%', top: '12%', size: 2, delay: '1.1s' },
  { left: '44%', top: '22%', size: 2.5, delay: '0.5s' },
  { left: '58%', top: '14%', size: 2, delay: '1.8s' },
  { left: '67%', top: '28%', size: 3, delay: '0.9s' },
  { left: '20%', top: '38%', size: 2, delay: '2.2s' },
  { left: '50%', top: '36%', size: 2, delay: '1.4s' },
];

const SNOWFLAKES = [
  { left: '10%', size: 5, delay: '0s', dur: '4.2s' },
  { left: '22%', size: 4, delay: '1.2s', dur: '5.0s' },
  { left: '35%', size: 6, delay: '0.6s', dur: '3.8s' },
  { left: '48%', size: 4, delay: '2.1s', dur: '4.6s' },
  { left: '60%', size: 5, delay: '0.9s', dur: '4.0s' },
  { left: '72%', size: 6, delay: '1.7s', dur: '4.8s' },
  { left: '85%', size: 4, delay: '0.3s', dur: '3.9s' },
  { left: '93%', size: 5, delay: '2.5s', dur: '4.5s' },
];

export const WEATHER_CARD_BG: Record<WeatherScene, string> = {
  night_clear: 'linear-gradient(150deg, #090D1A 0%, #121C36 52%, #0B1224 100%)',
  sunny: 'linear-gradient(148deg, #13467D 0%, #1E64A6 52%, #194879 100%)',
  sunset: 'linear-gradient(150deg, #221738 0%, #7C3559 46%, #C96446 82%, #8A3A3A 100%)',
  rain: 'linear-gradient(155deg, #0F1724 0%, #1C2B3F 54%, #101926 100%)',
  cloudy: 'linear-gradient(150deg, #1D2838 0%, #34475E 55%, #1E2938 100%)',
  snow: 'linear-gradient(150deg, #162338 0%, #2C4363 55%, #18273E 100%)',
};

export function WeatherAtmosphere({ scene }: WeatherAtmosphereProps) {
  const moonGradientId = useId();

  return (
    <div aria-hidden="true" className="wx-atmosphere pointer-events-none absolute inset-0 overflow-hidden">
      {/* Night Clear: Glowing Crescent Moon + Twinkling Stars */}
      {scene === 'night_clear' && (
        <>
          <div className="absolute -right-8 -top-8 h-40 w-40 rounded-full bg-indigo-400/20 blur-2xl" />
          <div className="wx-float absolute right-5 top-4 h-14 w-14">
            <svg viewBox="0 0 64 64" className="h-full w-full drop-shadow-[0_0_16px_rgba(253,230,138,0.65)]">
              <defs>
                <linearGradient id={moonGradientId} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#FEF3C7" />
                  <stop offset="100%" stopColor="#FCD34D" />
                </linearGradient>
              </defs>
              <path
                d="M42 12A22 22 0 1 0 54 44A18 18 0 1 1 42 12Z"
                fill={`url(#${moonGradientId})`}
              />
            </svg>
          </div>
          {STARS.map((s, idx) => (
            <span
              key={idx}
              className="wx-twinkle absolute rounded-full bg-amber-100"
              style={{
                left: s.left,
                top: s.top,
                width: `${s.size}px`,
                height: `${s.size}px`,
                animationDelay: s.delay,
              }}
            />
          ))}
        </>
      )}

      {/* Sunny: Radiant Big Sun + Rotating Golden Rays */}
      {scene === 'sunny' && (
        <>
          <div className="absolute -right-12 -top-12 h-52 w-52 rounded-full bg-amber-300/35 blur-2xl" />
          <div className="wx-sun-spin absolute -right-4 -top-4 h-28 w-28 opacity-90">
            <svg viewBox="0 0 120 120" className="h-full w-full">
              <g stroke="#FDE68A" strokeWidth="3" strokeLinecap="round" opacity="0.6">
                <line x1="60" y1="6" x2="60" y2="20" />
                <line x1="60" y1="100" x2="60" y2="114" />
                <line x1="6" y1="60" x2="20" y2="60" />
                <line x1="100" y1="60" x2="114" y2="60" />
                <line x1="21" y1="21" x2="31" y2="31" />
                <line x1="89" y1="89" x2="99" y2="99" />
                <line x1="99" y1="21" x2="89" y2="31" />
                <line x1="31" y1="89" x2="21" y2="99" />
              </g>
            </svg>
          </div>
          <div className="absolute right-3 top-3 h-14 w-14 rounded-full bg-gradient-to-br from-yellow-200 via-amber-300 to-orange-400 shadow-[0_0_32px_rgba(253,224,71,0.8)]" />
        </>
      )}

      {/* Sunset: Glowing Dusk Orb + Rosy-Gold Twilight Clouds */}
      {scene === 'sunset' && (
        <>
          <div className="absolute -right-8 bottom-8 h-40 w-56 rounded-full bg-orange-400/35 blur-2xl" />
          <div className="absolute right-6 top-6 h-16 w-16 rounded-full bg-gradient-to-b from-amber-200 via-orange-400 to-rose-500 opacity-90 shadow-[0_0_36px_rgba(251,146,60,0.75)]" />
          <div className="wx-cloud-drift absolute -left-8 top-10 h-10 w-44 rounded-full bg-rose-200/20 blur-md" />
          <div
            className="wx-cloud-drift absolute right-10 top-16 h-8 w-36 rounded-full bg-amber-200/25 blur-md"
            style={{ animationDelay: '-4s' }}
          />
        </>
      )}

      {/* Rain: Storm Cloud Mist + Animated Falling Raindrops */}
      {scene === 'rain' && (
        <>
          <div className="absolute -top-6 left-0 right-0 h-20 bg-gradient-to-b from-slate-300/15 to-transparent blur-md" />
          {RAINDROPS.map((d, idx) => (
            <span
              key={idx}
              className="wx-raindrop absolute -top-6 w-[1.5px] rounded-full bg-gradient-to-b from-transparent via-sky-200 to-white"
              style={{
                left: d.left,
                height: `${d.h}px`,
                opacity: d.op,
                animationDelay: d.delay,
                animationDuration: d.dur,
              }}
            />
          ))}
        </>
      )}

      {/* Cloudy: Soft Drifting Layered Clouds */}
      {scene === 'cloudy' && (
        <>
          <div className="wx-cloud-drift absolute -right-4 top-3 h-14 w-44 rounded-full bg-white/15 blur-md" />
          <div
            className="wx-cloud-drift absolute left-8 top-12 h-12 w-36 rounded-full bg-sky-100/12 blur-lg"
            style={{ animationDelay: '-5s' }}
          />
          <div className="absolute right-8 top-5 h-10 w-24 rounded-full bg-white/12 blur-sm" />
        </>
      )}

      {/* Snow: Gentle Falling Snowflakes */}
      {scene === 'snow' && (
        <>
          <div className="absolute -top-6 left-0 right-0 h-20 bg-sky-200/10 blur-xl" />
          {SNOWFLAKES.map((f, idx) => (
            <span
              key={idx}
              className="wx-snow absolute -top-4 rounded-full bg-white/80 shadow-[0_0_6px_rgba(255,255,255,0.6)]"
              style={{
                left: f.left,
                width: `${f.size}px`,
                height: `${f.size}px`,
                animationDelay: f.delay,
                animationDuration: f.dur,
              }}
            />
          ))}
        </>
      )}

      {/* Keep the bright sky detail on the right and shade the content and action areas. */}
      <div className="absolute inset-0 bg-linear-to-r from-slate-950/70 via-slate-950/45 to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-b from-black/5 via-black/40 to-black/65" />
    </div>
  );
}
