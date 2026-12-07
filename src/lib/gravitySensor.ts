import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface GravityReading {
  /** Normalized tilt angle in radians: negative = tilted left, positive = tilted right */
  tiltRad: number;
  /** Lateral acceleration / shake impulse */
  impulse: number;
}

interface GravitySensorPlugin {
  start(): Promise<{ started: boolean }>;
  stop(): Promise<{ stopped: boolean }>;
  addListener(
    eventName: 'gravity',
    listenerFunc: (data: { gx: number; gy: number; gz: number }) => void
  ): Promise<PluginListenerHandle>;
}

const NativeGravity = registerPlugin<GravitySensorPlugin>('GravitySensor');

const MAX_TILT_RAD = (42 * Math.PI) / 180;

function clampTilt(rad: number): number {
  return Math.max(-MAX_TILT_RAD, Math.min(MAX_TILT_RAD, rad));
}

export function needsIOSMotionPermission(): boolean {
  if (typeof window === 'undefined') return false;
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

/**
 * Subscribe to real-time device gravity tilt:
 * - On Android Capacitor: uses native GravitySensorPlugin (TYPE_GRAVITY / TYPE_ACCELEROMETER, zero permissions)
 * - On Web / iOS: uses DeviceMotionEvent / DeviceOrientationEvent
 */
export function subscribeGravityTilt(
  onReading: (reading: GravityReading) => void,
  onActive?: (active: boolean) => void
): () => void {
  let disposed = false;
  let activeNotified = false;
  let prevGx = 0;
  let hasPrev = false;

  const markActive = () => {
    if (!activeNotified) {
      activeNotified = true;
      onActive?.(true);
    }
  };

  const emitFromGravityVector = (gx: number, gy: number) => {
    if (disposed) return;
    // In portrait mode on Android, holding upright has gy ~ +9.8, tilting right makes gx < 0.
    // Liquid surface aligns horizontally with earth gravity, so tilting phone right rotates water counter-clockwise (+angle in SVG when inverted).
    const magnitude = Math.hypot(gx, gy);
    if (magnitude < 1.2) return; // Phone is nearly flat on a table — gently hold upright level
    const rawAngle = Math.atan2(gx, Math.max(2.2, Math.abs(gy)));
    const deltaGx = hasPrev ? gx - prevGx : 0;
    prevGx = gx;
    hasPrev = true;
    // Clamp sudden spikes
    const impulse = Math.max(-0.55, Math.min(0.55, deltaGx * 0.045));
    markActive();
    onReading({ tiltRad: clampTilt(rawAngle), impulse });
  };

  if (Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('GravitySensor')) {
    let listenerHandle: PluginListenerHandle | undefined;
    void (async () => {
      try {
        listenerHandle = await NativeGravity.addListener('gravity', ({ gx, gy }) => {
          emitFromGravityVector(gx, gy);
        });
        if (disposed) {
          await listenerHandle.remove();
          return;
        }
        await NativeGravity.start();
      } catch {
        // Fall back silently if sensor unavailable
      }
    })();

    return () => {
      disposed = true;
      if (listenerHandle) void listenerHandle.remove();
      void NativeGravity.stop().catch(() => {});
    };
  }

  let receivedMotion = false;

  const handleMotion = (event: DeviceMotionEvent) => {
    const acc = event.accelerationIncludingGravity;
    if (!acc || acc.x == null || acc.y == null) return;
    receivedMotion = true;
    // Note: iOS Safari accelerationIncludingGravity has opposite sign to Android in some versions,
    // use screen-relative sign (on desktop/mobile browsers, x>0 when tilted right on iOS, x<0 on Android Chrome).
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const gx = isIOS ? -acc.x : acc.x;
    const gy = isIOS ? -acc.y : acc.y;
    emitFromGravityVector(gx, gy);
  };

  const handleOrientation = (event: DeviceOrientationEvent) => {
    if (receivedMotion) return;
    if (event.gamma == null) return;
    // gamma: left-to-right tilt in degrees [-90, 90]
    const rad = clampTilt((-event.gamma * Math.PI) / 180);
    const delta = hasPrev ? rad - prevGx : 0;
    prevGx = rad;
    hasPrev = true;
    markActive();
    onReading({ tiltRad: rad, impulse: Math.max(-0.45, Math.min(0.45, delta * 0.6)) });
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('devicemotion', handleMotion, true);
    window.addEventListener('deviceorientation', handleOrientation, true);
  }

  return () => {
    disposed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('devicemotion', handleMotion, true);
      window.removeEventListener('deviceorientation', handleOrientation, true);
    }
  };
}
