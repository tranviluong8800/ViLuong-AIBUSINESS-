import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { GoogleUserProfile } from '../types/app';

export const SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/calendar.events',
];

const GOOGLE_PROFILE_STORAGE_KEY = 'vl_google_profile';

const app: FirebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
SCOPES.forEach((scope) => provider.addScope(scope));
// Always prompt Android/browser native Google account chooser without password form in app
provider.setCustomParameters({ prompt: 'select_account' });

let isSigningIn = false;
// Keep OAuth access token strictly in memory (never in localStorage or sessionStorage)
let cachedAccessToken: string | null = null;

export function saveGoogleProfile(profile: GoogleUserProfile): void {
  try {
    localStorage.setItem(GOOGLE_PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage errors
  }
}

export function getSavedGoogleProfile(): GoogleUserProfile | null {
  try {
    const raw = localStorage.getItem(GOOGLE_PROFILE_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as GoogleUserProfile) : null;
  } catch {
    return null;
  }
}

export function clearSavedGoogleProfile(): void {
  try {
    localStorage.removeItem(GOOGLE_PROFILE_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function profileFromFirebaseUser(user: User): GoogleUserProfile {
  return {
    uid: user.uid,
    displayName: user.displayName || 'Trần Vĩ Lương',
    email: user.email || '',
    photoURL: user.photoURL || undefined,
    signedInAt: new Date().toISOString(),
  };
}

export function initGoogleAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      const existing = getSavedGoogleProfile();
      if (!existing || existing.uid !== user.uid) {
        saveGoogleProfile(profileFromFirebaseUser(user));
      }
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
}

export async function googleSignIn(): Promise<{
  user: User;
  accessToken: string;
  profile: GoogleUserProfile;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Không lấy được quyền truy cập Google Drive từ phiên đăng nhập.');
    }
    cachedAccessToken = credential.accessToken;
    const profile = profileFromFirebaseUser(result.user);
    saveGoogleProfile(profile);
    return { user: result.user, accessToken: cachedAccessToken, profile };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('popup-closed-by-user')) {
      throw new Error('Anh đã đóng bảng chọn tài khoản Google.');
    }
    if (msg.includes('popup-blocked')) {
      throw new Error('Trình duyệt đang chặn cửa sổ chọn tài khoản Google, anh bấm Cho phép nhé.');
    }
    throw err;
  } finally {
    isSigningIn = false;
  }
}

export function getGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

export function getCurrentGoogleUser(): User | null {
  return auth.currentUser;
}

export async function googleSignOut(): Promise<void> {
  cachedAccessToken = null;
  clearSavedGoogleProfile();
  await auth.signOut();
}
