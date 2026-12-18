import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
} from 'firebase/auth';
import {
  doc,
  enableNetwork,
  getDoc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  getFirestoreTransportSettings,
  isFirestoreOfflineError,
  shouldDeferConnectionProbe,
} from './utils/firebaseConnection';

export const firebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);

function createPersistentAuth(): Auth {
  try {
    return initializeAuth(firebaseApp, {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
      ],
    });
  } catch {
    return getAuth(firebaseApp);
  }
}

export const auth = createPersistentAuth();

export function createGoogleAuthProvider(loginHint?: string): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  const params: Record<string, string> = { prompt: 'select_account' };
  if (loginHint && loginHint.trim()) {
    params.login_hint = loginHint.trim();
  }
  provider.setCustomParameters(params);
  return provider;
}

export const googleProvider = createGoogleAuthProvider();

function createResilientFirestore(): Firestore {
  const databaseId =
    firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
      ? firebaseConfig.firestoreDatabaseId
      : undefined;

  const transportSettings = getFirestoreTransportSettings();

  try {
    return databaseId
      ? initializeFirestore(firebaseApp, transportSettings, databaseId)
      : initializeFirestore(firebaseApp, transportSettings);
  } catch {
    return databaseId ? getFirestore(firebaseApp, databaseId) : getFirestore(firebaseApp);
  }
}

export const firestoreDb = createResilientFirestore();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let onlineProbeListenerAttached = false;
let connectionProbeInFlight: Promise<void> | null = null;

function scheduleOnlineProbe(): void {
  if (typeof window === 'undefined' || onlineProbeListenerAttached) return;
  onlineProbeListenerAttached = true;
  window.addEventListener(
    'online',
    () => {
      onlineProbeListenerAttached = false;
      void testConnection();
    },
    { once: true },
  );
}

async function runConnectionProbe(): Promise<void> {
  if (typeof navigator !== 'undefined' && shouldDeferConnectionProbe(navigator.onLine)) {
    scheduleOnlineProbe();
    return;
  }

  // Wait for Firebase Auth to restore persisted credentials from IndexedDB / localStorage
  // before opening the initial Watch stream so CredentialChange does not
  // tear down the first Listen/channel handshake mid-flight.
  await auth.authStateReady().catch(() => {});

  if (typeof navigator !== 'undefined' && shouldDeferConnectionProbe(navigator.onLine)) {
    scheduleOnlineProbe();
    return;
  }

  try {
    await getDocFromServer(doc(firestoreDb, 'test', 'connection'));
  } catch (error) {
    if (!isFirestoreOfflineError(error)) {
      return;
    }

    if (typeof navigator !== 'undefined' && shouldDeferConnectionProbe(navigator.onLine)) {
      scheduleOnlineProbe();
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 1800));
    if (typeof navigator !== 'undefined' && shouldDeferConnectionProbe(navigator.onLine)) {
      scheduleOnlineProbe();
      return;
    }

    try {
      await enableNetwork(firestoreDb).catch(() => {});
      await getDocFromServer(doc(firestoreDb, 'test', 'connection'));
    } catch (retryError) {
      if (
        isFirestoreOfflineError(retryError) &&
        !(typeof navigator !== 'undefined' && shouldDeferConnectionProbe(navigator.onLine))
      ) {
        console.error('Please check your Firebase configuration.');
      }
    }
  }
}

function testConnection(): Promise<void> {
  if (connectionProbeInFlight) {
    return connectionProbeInFlight;
  }
  connectionProbeInFlight = runConnectionProbe().finally(() => {
    connectionProbeInFlight = null;
  });
  return connectionProbeInFlight;
}

void testConnection();

export async function syncVerifiedUserProfileDoc(params: {
  uid: string;
  email: string;
  username: string;
  displayName: string;
  provider: 'password' | 'google.com';
}): Promise<void> {
  const userPath = `users/${params.uid}`;
  const userRef = doc(firestoreDb, 'users', params.uid);

  let exists = false;
  try {
    const snap = await getDoc(userRef);
    exists = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (!exists) {
    try {
      await setDoc(userRef, {
        uid: params.uid,
        email: params.email,
        emailVerified: Boolean(auth.currentUser?.emailVerified),
        username: params.username,
        displayName: params.displayName,
        provider: params.provider,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
  } else {
    try {
      await updateDoc(userRef, {
        username: params.username,
        displayName: params.displayName,
        emailVerified: Boolean(auth.currentUser?.emailVerified),
        provider: params.provider,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    }
  }
}
