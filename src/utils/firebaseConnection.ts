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
  const code =
    'code' in error && typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code.toLowerCase()
      : '';
  const msg = error.message.toLowerCase();
  if (
    msg.includes('the client is offline') ||
    msg.includes('client is offline') ||
    msg.includes('could not reach cloud firestore backend')
  ) {
    return true;
  }
  if (code === 'unavailable' && !msg.includes('permission')) {
    return true;
  }
  return false;
}

export function shouldDeferConnectionProbe(isNavigatorOnline?: boolean): boolean {
  return isNavigatorOnline === false;
}

export function shouldRetryOfflineFirestoreOp(
  attempt: number,
  maxRetries: number,
  isNavigatorOnline?: boolean,
): boolean {
  if (isNavigatorOnline === false) return false;
  return attempt < maxRetries;
}
