import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface GravityReading {
  /** Normalized tilt angle in radians: negative = tilted right (water climbs right wall), positive = tilted left */
  tiltRad: number;
  /** Lateral acceleration / shake impulse */
  impulse: number;
}

interface GravitySensorPlugin {
  start(): Promise<{ started: boolean; hasReading?: boolean; gx?: number; gy?: number; gz?: number }>;
  stop(): Promise<{ stopped: boolean }>;
  addListener(
    eventName: 'gravity',
    listenerFunc: (data: { gx: number; gy: number; gz: number }) => void
  ): Promise<PluginListenerHandle>;
}

const NativeGravity = registerPlugin<GravitySensorPlugin>('GravitySensor');

const MAX_TILT_RAD = (54 * Math.PI) / 180;

function clampTilt(rad: number): number {
  return Math.max(-MAX_TILT_RAD, Math.min(MAX_TILT_RAD, rad));
}

export function needsIOSMotionPermission(): boolean {
  if (typeof window === 'undefined') return false;
  if (Capacitor.getPlatform() === 'android' || /Android/i.test(navigator.userAgent)) return false;
  const dm = window.DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> } | undefined;
  const doEv = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined;
  return typeof dm?.requestPermission === 'function' || typeof doEv?.requestPermission === 'function';
}

export async function requestIOSMotionPermission(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const dm = window.DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> } | undefined;
  const doEv = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined;
  try {
    if (typeof dm?.requestPermission === 'function') {
      const state = await dm.requestPermission();
      return state === 'granted';
    }
    if (typeof doEv?.requestPermission === 'function') {
      const state = await doEv.requestPermission();
      return state === 'granted';
    }
    return true;
  } catch {
    return false;
  }
}

// Singleton shared stream: stays warm across tab switches (Android pauses automatically in handleOnPause)
type Listener = (reading: GravityReading) => void;
type ActiveListener = (active: boolean) => void;

const readingListeners = new Set<Listener>();
const activeListeners = new Set<ActiveListener>();

let engineStarted = false;
let sensorIsActive = false;
let latestReading: GravityReading | null = null;
let smoothedGx = 0;
let smoothedGy = 9.8;
let hasSmoothed = false;
let prevGx = 0;
let hasPrev = false;
let receivedNative = false;
let receivedMotion = false;
let nativeHandle: PluginListenerHandle | undefined;

function notifyActive() {
  if (!sensorIsActive) {
    sensorIsActive = true;
    activeListeners.forEach((cb) => cb(true));
  }
}

function pushReading(reading: GravityReading) {
  latestReading = reading;
  notifyActive();
  readingListeners.forEach((cb) => cb(reading));
}

function emitFromGravityVector(gx: number, gy: number) {
  if (!Number.isFinite(gx) || !Number.isFinite(gy)) return;

  // Low-pass separate gravity component from sharp hand-shake impulse
  if (!hasSmoothed) {
    smoothedGx = gx;
    smoothedGy = gy;
    hasSmoothed = true;
  } else {
    smoothedGx += (gx - smoothedGx) * 0.28;
    smoothedGy += (gy - smoothedGy) * 0.28;
  }

  const deltaGx = hasPrev ? gx - prevGx : 0;
  prevGx = gx;
  hasPrev = true;

  // Even when phone is held nearly flat in bed, lateral tilt still produces clear gx
  const planarMag = Math.hypot(smoothedGx, smoothedGy);
  const rawAngle = planarMag < 0.45
    ? 0
    : Math.atan2(smoothedGx, Math.max(1.4, Math.abs(smoothedGy)));

  // Combine both sharp acceleration spike and tilt velocity into fluid slosh impulse
  const impulse = Math.max(-0.9, Math.min(0.9, deltaGx * 0.095));
  pushReading({ tiltRad: clampTilt(rawAngle), impulse });
}

function startSharedEngine() {
  if (engineStarted || typeof window === 'undefined') return;
  engineStarted = true;

  const handleMotion = (event: DeviceMotionEvent) => {
    if (receivedNative) return;
    const acc = event.accelerationIncludingGravity;
    if (!acc || acc.x == null || acc.y == null) return;
    receivedMotion = true;
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const gx = isIOS ? -acc.x : acc.x;
    const gy = isIOS ? -acc.y : acc.y;
    emitFromGravityVector(gx, gy);
  };

  const handleOrientation = (event: DeviceOrientationEvent) => {
    if (receivedNative || receivedMotion) return;
    if (event.gamma == null) return;
    const rad = clampTilt((-event.gamma * Math.PI) / 180);
    const delta = hasPrev ? rad - prevGx : 0;
    prevGx = rad;
    hasPrev = true;
    pushReading({ tiltRad: rad, impulse: Math.max(-0.7, Math.min(0.7, delta * 0.85)) });
  };

  window.addEventListener('devicemotion', handleMotion, true);
  window.addEventListener('deviceorientation', handleOrientation, true);

  if (Capacitor.getPlatform() === 'android') {
    const bootNative = async () => {
      try {
        if (!nativeHandle) {
          nativeHandle = await NativeGravity.addListener('gravity', ({ gx, gy }) => {
            receivedNative = true;
            emitFromGravityVector(gx, gy);
          });
        }
        const res = await NativeGravity.start();
        if (res?.hasReading && typeof res.gx === 'number' && typeof res.gy === 'number') {
          receivedNative = true;
          emitFromGravityVector(res.gx, res.gy);
        }
      } catch {
        // Browser listeners remain active as fallback
      }
    };
    void bootNative();

    // Ensure sensor restarts cleanly whenever WebView returns to foreground
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        void NativeGravity.start().catch(() => {});
      }
    });
  }
}

export function getLatestGravityReading(): GravityReading | null {
  return latestReading;
}

/**
 * Subscribe to the always-on shared gravity stream.
 * Immediately replays the latest gravity angle on mount so switching tabs animates on frame 1.
 */
export function subscribeGravityTilt(
  onReading: (reading: GravityReading) => void,
  onActive?: (active: boolean) => void
): () => void {
  startSharedEngine();
  readingListeners.add(onReading);
  if (onActive) {
    activeListeners.add(onActive);
    if (sensorIsActive) onActive(true);
  }
  if (latestReading) {
    onReading(latestReading);
  }

  // Re-nudge Android native sensor on mount in case it hadn't started yet
  if (Capacitor.getPlatform() === 'android') {
    void NativeGravity.start().then((res) => {
      if (res?.hasReading && typeof res.gx === 'number' && typeof res.gy === 'number') {
        receivedNative = true;
        emitFromGravityVector(res.gx, res.gy);
      }
    }).catch(() => {});
  }

  return () => {
    readingListeners.delete(onReading);
    if (onActive) activeListeners.delete(onActive);
  };
}
