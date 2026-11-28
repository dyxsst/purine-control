// Lazy Firebase bootstrap. Nothing Firebase-related is downloaded until we know it is configured.
import type { FirebaseApp } from 'firebase/app';
import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';

const env = import.meta.env;

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: env.VITE_FIREBASE_APP_ID as string | undefined,
};

export const isFirebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);

export const AI_MODELS = {
  main: (env.VITE_AI_MODEL as string | undefined) || 'gemini-3.8-flash',
  lite: (env.VITE_AI_MODEL_LITE as string | undefined) || 'gemini-3.5-flash-lite',
};

export interface FirebaseHandles {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
}

let handles: Promise<FirebaseHandles> | null = null;

export function loadFirebase(): Promise<FirebaseHandles> {
  if (!isFirebaseConfigured) return Promise.reject(new Error('Firebase no está configurado'));
  handles ??= (async () => {
    const [{ initializeApp }, { getAuth }, fs, appCheck] = await Promise.all([
      import('firebase/app'),
      import('firebase/auth'),
      import('firebase/firestore'),
      import('firebase/app-check'),
    ]);
    const app = initializeApp(firebaseConfig);

    const siteKey = env.VITE_APPCHECK_SITE_KEY as string | undefined;
    if (siteKey) {
      if (env.DEV) (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
      const provider =
        env.VITE_APPCHECK_PROVIDER === 'v3' ? new appCheck.ReCaptchaV3Provider(siteKey) : new appCheck.ReCaptchaEnterpriseProvider(siteKey);
      appCheck.initializeAppCheck(app, { provider, isTokenAutoRefreshEnabled: true });
    }

    const db = fs.initializeFirestore(app, {
      ignoreUndefinedProperties: true,
      localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }),
    });
    return { app, auth: getAuth(app), db };
  })();
  return handles;
}
