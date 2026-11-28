import {
  onAuthStateChanged,
  signInWithPopup,
  type User as FirebaseUser,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';

export const subscribeAuthState = (onChange: (user: FirebaseUser | null) => void) => {
  return onAuthStateChanged(auth, (firebaseUser: FirebaseUser | null) => {
    onChange(firebaseUser);
  });
};

export const googleSignIn = async (): Promise<{
  user: FirebaseUser;
  idToken: string;
}> => {
  const result = await signInWithPopup(auth, googleAuthProvider);
  const idToken = await result.user.getIdToken();
  return {
    user: result.user,
    idToken,
  };
};

export const getFirebaseIdToken = async (forceRefresh = false): Promise<string | null> => {
  const currentUser = auth.currentUser;
  if (!currentUser) return null;
  return currentUser.getIdToken(forceRefresh);
};

export const getCurrentGoogleUser = (): FirebaseUser | null => {
  return auth.currentUser;
};

export const googleSignOut = async (): Promise<void> => {
  await auth.signOut();
};
