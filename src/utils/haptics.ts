export type HapticPattern = 'light' | 'medium' | 'heavy' | 'success' | 'error';

interface CapacitorHapticsPlugin {
  impact?: (options: { style: 'LIGHT' | 'MEDIUM' | 'HEAVY' }) => Promise<void>;
  notification?: (options: { type: 'SUCCESS' | 'WARNING' | 'ERROR' }) => Promise<void>;
  selectionChanged?: () => Promise<void>;
}

interface CapacitorGlobal {
  Capacitor?: {
    Plugins?: {
      Haptics?: CapacitorHapticsPlugin;
    };
  };
}

const WEB_VIBRATION_PATTERNS: Record<HapticPattern, number | number[]> = {
  light: 8,
  medium: 15,
  heavy: 25,
  success: [12, 40, 20],
  error: [30, 50, 30, 50, 30],
};

let hapticsEnabled = false;

export function setHapticsEnabled(enabled: boolean): void {
  hapticsEnabled = enabled;
}

export function isHapticsEnabled(): boolean {
  return hapticsEnabled;
}

function vibrateWebFallback(pattern: HapticPattern): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return;
  }
  try {
    navigator.vibrate(WEB_VIBRATION_PATTERNS[pattern]);
  } catch {
    // Ignore browser vibration permission/policy blocks
  }
}

export function triggerHaptic(pattern: HapticPattern = 'light'): void {
  if (!hapticsEnabled || typeof window === 'undefined') return;

  const plugin = (window as unknown as CapacitorGlobal).Capacitor?.Plugins?.Haptics;

  if (plugin) {
    try {
      if (pattern === 'light') {
        if (typeof plugin.impact === 'function') {
          void plugin.impact({ style: 'LIGHT' }).catch(() => vibrateWebFallback(pattern));
          return;
        }
        if (typeof plugin.selectionChanged === 'function') {
          void plugin.selectionChanged().catch(() => vibrateWebFallback(pattern));
          return;
        }
      } else if (pattern === 'medium' && typeof plugin.impact === 'function') {
        void plugin.impact({ style: 'MEDIUM' }).catch(() => vibrateWebFallback(pattern));
        return;
      } else if (pattern === 'heavy' && typeof plugin.impact === 'function') {
        void plugin.impact({ style: 'HEAVY' }).catch(() => vibrateWebFallback(pattern));
        return;
      } else if (pattern === 'success' && typeof plugin.notification === 'function') {
        void plugin.notification({ type: 'SUCCESS' }).catch(() => vibrateWebFallback(pattern));
        return;
      } else if (pattern === 'error' && typeof plugin.notification === 'function') {
        void plugin.notification({ type: 'ERROR' }).catch(() => vibrateWebFallback(pattern));
        return;
      }
    } catch {
      // Fall through to web vibration API
    }
  }

  vibrateWebFallback(pattern);
}
