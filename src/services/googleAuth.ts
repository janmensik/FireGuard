import {
  onAuthStateChanged,
  signInWithPopup,
  type User as FirebaseUser,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';

// In-memory session token for email+password authentication (never stored in localStorage/sessionStorage)
let passwordSessionToken: string | null = null;

export const setPasswordSessionToken = (token: string | null): void => {
  passwordSessionToken = token;
};

export const hasPasswordSession = (): boolean => {
  return Boolean(passwordSessionToken);
};

export const subscribeAuthState = (onChange: (user: FirebaseUser | null) => void) => {
  return onAuthStateChanged(auth, (firebaseUser: FirebaseUser | null) => {
    onChange(firebaseUser);
  });
};

export const googleSignIn = async (): Promise<{
  user: FirebaseUser;
  idToken: string;
}> => {
  passwordSessionToken = null;
  const result = await signInWithPopup(auth, googleAuthProvider);
  const idToken = await result.user.getIdToken();
  return {
    user: result.user,
    idToken,
  };
};

export const getActiveAuthToken = async (forceRefresh = false): Promise<string | null> => {
  if (passwordSessionToken) {
    return passwordSessionToken;
  }
  const currentUser = auth.currentUser;
  if (!currentUser) return null;
  return currentUser.getIdToken(forceRefresh);
};

export const getCurrentGoogleUser = (): FirebaseUser | null => {
  return auth.currentUser;
};

export const signOutAll = async (): Promise<void> => {
  passwordSessionToken = null;
  if (auth.currentUser) {
    await auth.signOut();
  }
};
