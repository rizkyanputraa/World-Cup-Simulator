import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth } from './firebase';

export async function signInWithGooglePopup(): Promise<{
  uid: string;
  idToken: string;
  email: string;
  name: string;
  emailVerified: boolean;
}> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  const credential = await signInWithPopup(auth, provider);
  const idToken = await credential.user.getIdToken();
  return {
    uid: credential.user.uid,
    idToken,
    email: credential.user.email ?? '',
    name: credential.user.displayName ?? '',
    emailVerified: credential.user.emailVerified,
  };
}

export function subscribeFirebaseAuth(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

export async function firebaseSignOut(): Promise<void> {
  await signOut(auth);
}
