import type { FirestoreSettings } from 'firebase/firestore';

export function getFirestoreTransportSettings(): FirestoreSettings {
  // Force clean request/response long-polling so buffering proxies, VPNs,
  // or restrictive networks do not stall streaming WebChannel for 10 seconds.
  return {
    experimentalForceLongPolling: true,
  };
}

export function isFirestoreOfflineError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.message.toLowerCase().includes('the client is offline');
}

export function shouldDeferConnectionProbe(isNavigatorOnline?: boolean): boolean {
  return isNavigatorOnline === false;
}
