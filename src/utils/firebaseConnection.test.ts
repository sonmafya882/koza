import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getFirestoreTransportSettings,
  isFirestoreOfflineError,
  shouldDeferConnectionProbe,
} from './firebaseConnection';

test('getFirestoreTransportSettings forces long polling with 25s timeout and no auto-detect conflict', () => {
  const settings = getFirestoreTransportSettings();
  assert.equal(settings.experimentalForceLongPolling, true);
  assert.equal(settings.experimentalAutoDetectLongPolling, undefined);
  assert.equal(settings.experimentalLongPollingOptions?.timeoutSeconds, 25);
});

test('isFirestoreOfflineError detects offline errors accurately', () => {
  assert.equal(
    isFirestoreOfflineError(new Error('Failed to get document because the client is offline.')),
    true,
  );
  assert.equal(
    isFirestoreOfflineError(new Error('Missing or insufficient permissions.')),
    false,
  );
  assert.equal(isFirestoreOfflineError('the client is offline'), false);
  assert.equal(isFirestoreOfflineError(null), false);
});

test('shouldDeferConnectionProbe defers only when browser reports offline', () => {
  assert.equal(shouldDeferConnectionProbe(false), true);
  assert.equal(shouldDeferConnectionProbe(true), false);
  assert.equal(shouldDeferConnectionProbe(undefined), false);
});
