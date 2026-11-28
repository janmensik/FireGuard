import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User as FirebaseUser,
} from 'firebase/auth';
import { auth, GOOGLE_SHEETS_SCOPES, googleAuthProvider } from '../lib/firebase';

export const SCOPES = GOOGLE_SHEETS_SCOPES;

// Google Sheets OAuth access token is strictly cached in memory (never persisted to localStorage/sessionStorage)
let cachedAccessToken: string | null = null;

export const subscribeAuthState = (
  onChange: (user: FirebaseUser | null, sheetsAccessToken: string | null) => void
) => {
  return onAuthStateChanged(auth, (firebaseUser: FirebaseUser | null) => {
    if (!firebaseUser) {
      cachedAccessToken = null;
      onChange(null, null);
      return;
    }
    onChange(firebaseUser, cachedAccessToken);
  });
};

export const googleSignIn = async (): Promise<{
  user: FirebaseUser;
  idToken: string;
  accessToken: string | null;
}> => {
  const result = await signInWithPopup(auth, googleAuthProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  cachedAccessToken = credential?.accessToken ?? null;
  const idToken = await result.user.getIdToken();
  return {
    user: result.user,
    idToken,
    accessToken: cachedAccessToken,
  };
};

export const getFirebaseIdToken = async (forceRefresh = false): Promise<string | null> => {
  const currentUser = auth.currentUser;
  if (!currentUser) return null;
  return currentUser.getIdToken(forceRefresh);
};

export const getGoogleAccessToken = (): string | null => {
  return cachedAccessToken;
};

export const getCurrentGoogleUser = (): FirebaseUser | null => {
  return auth.currentUser;
};

export const clearGoogleAccessToken = (): void => {
  cachedAccessToken = null;
};

export const googleSignOut = async (): Promise<void> => {
  cachedAccessToken = null;
  await auth.signOut();
};
