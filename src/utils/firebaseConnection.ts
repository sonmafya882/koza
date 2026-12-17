import type { FirestoreSettings } from 'firebase/firestore';

export function getFirestoreTransportSettings(): FirestoreSettings {
  // Force clean request/response long-polling with a 25s hanging-GET timeout
  // so buffering proxies, VPNs, or NAT gateways do not stall or prematurely
  // drop the Firestore WebChannel stream.
  return {
    experimentalForceLongPolling: true,
    experimentalLongPollingOptions: {
      timeoutSeconds: 25,
    },
  };
}

export function isFirestoreOfflineError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.message.toLowerCase().includes('the client is offline');
}

export function shouldDeferConnectionProbe(isNavigatorOnline?: boolean): boolean {
  return isNavigatorOnline === false;
}
