// Firebase Web SDK v10+ modular configuration.
// Paste your own Firebase project keys below to enable Google Sign-In,
// Firestore cloud profile saves, and Realtime Database online multiplayer.
// See README.md for step-by-step setup instructions.

export const firebaseConfig = {
  apiKey: 'YOUR_FIREBASE_API_KEY',
  authDomain: 'YOUR_PROJECT_ID.firebaseapp.com',
  databaseURL: 'https://YOUR_PROJECT_ID-default-rtdb.firebaseio.com',
  projectId: 'YOUR_PROJECT_ID',
  storageBucket: 'YOUR_PROJECT_ID.appspot.com',
  messagingSenderId: 'YOUR_MESSAGING_SENDER_ID',
  appId: 'YOUR_FIREBASE_APP_ID',
};

export function isFirebaseConfigured() {
  const { apiKey, projectId, databaseURL } = firebaseConfig;
  if (!apiKey || !projectId || !databaseURL) return false;
  if (
    String(apiKey).includes('YOUR_') ||
    String(projectId).includes('YOUR_') ||
    String(databaseURL).includes('YOUR_')
  ) {
    return false;
  }
  return true;
}

let cachedPromise = null;

/**
 * Lazily imports and initializes Firebase v10 modular SDK.
 * When placeholder keys are present, returns { configured: false, ready: false }
 * immediately with zero external network calls or console errors.
 */
export async function ensureFirebase() {
  if (!isFirebaseConfigured()) {
    return { configured: false, ready: false };
  }
  if (cachedPromise) return cachedPromise;

  cachedPromise = (async () => {
    try {
      const [appMod, authMod, fsMod, dbMod] = await Promise.all([
        import('firebase/app'),
        import('firebase/auth'),
        import('firebase/firestore'),
        import('firebase/database'),
      ]);

      const app = appMod.getApps().length > 0
        ? appMod.getApp()
        : appMod.initializeApp(firebaseConfig);
      const auth = authMod.getAuth(app);
      const firestore = fsMod.getFirestore(app);
      const rtdb = dbMod.getDatabase(app);

      return {
        configured: true,
        ready: true,
        app,
        auth,
        firestore,
        rtdb,
        authMod,
        fsMod,
        dbMod,
      };
    } catch (err) {
      console.warn('Firebase SDK failed to initialize; continuing in offline guest mode.', err);
      cachedPromise = null;
      return { configured: true, ready: false, error: String(err?.message || err) };
    }
  })();

  return cachedPromise;
}
