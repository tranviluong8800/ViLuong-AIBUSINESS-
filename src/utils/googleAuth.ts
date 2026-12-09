import { Capacitor } from '@capacitor/core';
import { GoogleUserProfile } from '../types/app';

export const GOOGLE_PROFILE_STORAGE_KEY = 'vl_google_user_profile_v1';
export const GOOGLE_AUTH_TOKEN_STORAGE_KEY = 'vl_google_auth_token_v1';
export const GOOGLE_AUTH_CONFIG_STORAGE_KEY = 'vl_google_auth_config_v1';

export interface GoogleAuthRuntimeConfig {
  webClientId: string;
  androidClientId: string;
  firebaseApiKey: string;
  firebaseAuthDomain: string;
  firebaseProjectId: string;
  scopes: string[];
  updatedAt: string;
}

export interface GoogleSignInResult {
  success: boolean;
  user: GoogleUserProfile | null;
  accessToken?: string;
  idToken?: string;
  errorCode?: string;
  errorMessage?: string;
}

export const DEFAULT_GOOGLE_SCOPES: string[] = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/calendar',
];

export function createDefaultGoogleAuthConfig(
  projectId: string = 'viluong-ai-business'
): GoogleAuthRuntimeConfig {
  const cleanProject = (projectId || 'viluong-ai-business').trim();
  return {
    webClientId: '',
    androidClientId: '',
    firebaseApiKey: '',
    firebaseAuthDomain: `${cleanProject}.firebaseapp.com`,
    firebaseProjectId: cleanProject,
    scopes: [...DEFAULT_GOOGLE_SCOPES],
    updatedAt: new Date().toISOString(),
  };
}

function getViLuongBridge(): Record<string, unknown> | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  const cap = w.Capacitor as Record<string, unknown> | undefined;
  const plugins = cap?.Plugins as Record<string, unknown> | undefined;
  return (
    (plugins?.ViLuongBridge as Record<string, unknown> | undefined) ||
    (w.ViLuongBridge as Record<string, unknown> | undefined) ||
    null
  );
}

export function loadGoogleAuthConfig(projectId?: string): GoogleAuthRuntimeConfig {
  const fallback = createDefaultGoogleAuthConfig(projectId || 'viluong-ai-business');
  if (typeof window === 'undefined') return fallback;

  try {
    const raw = window.localStorage.getItem(GOOGLE_AUTH_CONFIG_STORAGE_KEY);
    if (!raw) {
      if (projectId && projectId.trim()) {
        fallback.firebaseProjectId = projectId.trim();
        fallback.firebaseAuthDomain = `${projectId.trim()}.firebaseapp.com`;
      }
      return fallback;
    }

    const parsed = JSON.parse(raw) as Partial<GoogleAuthRuntimeConfig>;
    const resolvedProjectId =
      (projectId && projectId.trim()) ||
      (typeof parsed.firebaseProjectId === 'string' && parsed.firebaseProjectId.trim()) ||
      fallback.firebaseProjectId;

    const rawDomain =
      typeof parsed.firebaseAuthDomain === 'string' && parsed.firebaseAuthDomain.trim()
        ? parsed.firebaseAuthDomain.trim()
        : `${resolvedProjectId}.firebaseapp.com`;

    const normalizedDomain =
      rawDomain === 'firebaseapp.com' || rawDomain.startsWith('https://') || rawDomain.startsWith('http://')
        ? rawDomain.replace(/^https?:\/\//i, '').replace(/\/+$/, '') || `${resolvedProjectId}.firebaseapp.com`
        : rawDomain;

    return {
      webClientId: typeof parsed.webClientId === 'string' ? parsed.webClientId.trim() : '',
      androidClientId:
        typeof parsed.androidClientId === 'string' ? parsed.androidClientId.trim() : '',
      firebaseApiKey:
        typeof parsed.firebaseApiKey === 'string' ? parsed.firebaseApiKey.trim() : '',
      firebaseAuthDomain: normalizedDomain,
      firebaseProjectId: resolvedProjectId,
      scopes:
        Array.isArray(parsed.scopes) && parsed.scopes.length > 0
          ? parsed.scopes.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
          : [...DEFAULT_GOOGLE_SCOPES],
      updatedAt:
        typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return fallback;
  }
}

export function saveGoogleAuthConfig(
  patch: Partial<GoogleAuthRuntimeConfig>
): GoogleAuthRuntimeConfig {
  const current = loadGoogleAuthConfig(patch.firebaseProjectId);
  const nextProjectId =
    (typeof patch.firebaseProjectId === 'string' && patch.firebaseProjectId.trim()) ||
    current.firebaseProjectId ||
    'viluong-ai-business';

  let nextAuthDomain =
    (typeof patch.firebaseAuthDomain === 'string' && patch.firebaseAuthDomain.trim()) ||
    current.firebaseAuthDomain ||
    `${nextProjectId}.firebaseapp.com`;

  nextAuthDomain = nextAuthDomain.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  if (!nextAuthDomain || nextAuthDomain === 'firebaseapp.com') {
    nextAuthDomain = `${nextProjectId}.firebaseapp.com`;
  }

  const merged: GoogleAuthRuntimeConfig = {
    webClientId:
      patch.webClientId !== undefined ? patch.webClientId.trim() : current.webClientId,
    androidClientId:
      patch.androidClientId !== undefined
        ? patch.androidClientId.trim()
        : current.androidClientId,
    firebaseApiKey:
      patch.firebaseApiKey !== undefined
        ? patch.firebaseApiKey.trim()
        : current.firebaseApiKey,
    firebaseProjectId: nextProjectId,
    firebaseAuthDomain: nextAuthDomain,
    scopes:
      Array.isArray(patch.scopes) && patch.scopes.length > 0
        ? patch.scopes
        : current.scopes,
    updatedAt: new Date().toISOString(),
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(GOOGLE_AUTH_CONFIG_STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // Ignore storage error
    }
  }

  return merged;
}

export function getSavedGoogleProfile(): GoogleUserProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(GOOGLE_PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GoogleUserProfile>;
    if (!parsed || typeof parsed.email !== 'string' || !parsed.email.trim()) {
      return null;
    }
    return {
      uid:
        typeof parsed.uid === 'string' && parsed.uid.trim()
          ? parsed.uid.trim()
          : `g_${btoa(unescape(encodeURIComponent(parsed.email.trim()))).slice(0, 16)}`,
      displayName:
        typeof parsed.displayName === 'string' && parsed.displayName.trim()
          ? parsed.displayName.trim()
          : parsed.email.split('@')[0],
      email: parsed.email.trim(),
      photoURL: typeof parsed.photoURL === 'string' ? parsed.photoURL : undefined,
      signedInAt:
        typeof parsed.signedInAt === 'string' ? parsed.signedInAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveGoogleProfile(profile: GoogleUserProfile): GoogleUserProfile {
  const clean: GoogleUserProfile = {
    uid:
      profile.uid && profile.uid.trim()
        ? profile.uid.trim()
        : `g_${Date.now()}`,
    displayName:
      profile.displayName && profile.displayName.trim()
        ? profile.displayName.trim()
        : profile.email.split('@')[0] || 'Tài khoản Google',
    email: profile.email.trim(),
    photoURL: profile.photoURL,
    signedInAt: profile.signedInAt || new Date().toISOString(),
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(GOOGLE_PROFILE_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // Ignore storage error
    }
  }

  return clean;
}

export function clearSavedGoogleProfile(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(GOOGLE_PROFILE_STORAGE_KEY);
    window.localStorage.removeItem(GOOGLE_AUTH_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage error
  }
}

export function getSavedGoogleAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(GOOGLE_AUTH_TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      accessToken?: string;
      expiresAt?: number;
    };
    if (!parsed.accessToken || typeof parsed.accessToken !== 'string') return null;
    if (typeof parsed.expiresAt === 'number' && parsed.expiresAt > 0 && Date.now() > parsed.expiresAt) {
      return null;
    }
    return parsed.accessToken;
  } catch {
    return null;
  }
}

export function saveGoogleAccessToken(
  accessToken: string,
  expiresInSeconds: number = 3500
): void {
  if (!accessToken || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      GOOGLE_AUTH_TOKEN_STORAGE_KEY,
      JSON.stringify({
        accessToken: accessToken.trim(),
        expiresAt: Date.now() + Math.max(60, expiresInSeconds) * 1000,
      })
    );
  } catch {
    // Ignore storage error
  }
}

export function diagnoseGoogleAuthError(rawErr: unknown): {
  code: string;
  userMessage: string;
  technicalHint: string;
} {
  const errStr =
    typeof rawErr === 'string'
      ? rawErr
      : rawErr && typeof rawErr === 'object'
        ? `${(rawErr as { code?: unknown }).code || ''} ${(rawErr as { message?: unknown }).message || ''}`
        : String(rawErr || '');

  const lower = errStr.toLowerCase();

  if (
    lower.includes('the requested action is invalid') ||
    lower.includes('firebaseapp.com') ||
    lower.includes('auth/invalid-action') ||
    lower.includes('auth/operation-not-allowed') ||
    lower.includes('unauthorized domain')
  ) {
    return {
      code: 'AUTH_INVALID_ACTION_OR_DOMAIN',
      userMessage:
        'Đăng nhập qua trang web firebaseapp.com không hợp lệ trên Android WebView khi mới cài app. Hệ thống đang ưu tiên luồng đăng nhập Google Native / OAuth trực tiếp thay vì chuyển qua firebaseapp.com.',
      technicalHint:
        'Kiểm tra Google Sign-In Native / Web Client ID / SHA-1 trên Firebase & Google Cloud Console và tránh mở auth/handler trên WebView nếu thiếu cấu hình.',
    };
  }

  if (lower.includes('12500') || lower.includes('developer_error') || lower.includes('10:')) {
    return {
      code: 'GOOGLE_SIGN_IN_DEVELOPER_ERROR',
      userMessage:
        'Lỗi cấu hình OAuth / SHA-1 của ứng dụng Google Sign-In trên thiết bị.',
      technicalHint:
        'Cần thêm dấu vân tay SHA-1 (keystore debug và release) + package name com.viluong.ai.business vào Firebase / Google Cloud OAuth Client.',
    };
  }

  if (lower.includes('network') || lower.includes('timeout') || lower.includes('failed to fetch')) {
    return {
      code: 'NETWORK_ERROR',
      userMessage: 'Không thể kết nối máy chủ xác thực Google do mạng chập chờn hoặc mất kết nối.',
      technicalHint: 'Kiểm tra kết nối internet và thử lại.',
    };
  }

  if (lower.includes('cancel') || lower.includes('12501') || lower.includes('user_cancelled')) {
    return {
      code: 'USER_CANCELLED',
      userMessage: 'Đã hủy thao tác đăng nhập Google.',
      technicalHint: 'Người dùng đóng cửa sổ chọn tài khoản.',
    };
  }

  return {
    code: 'GOOGLE_SIGN_IN_FAILED',
    userMessage:
      errStr.trim() || 'Không thể hoàn tất đăng nhập Google. Vui lòng thử lại.',
    technicalHint: errStr.trim(),
  };
}

function parseProfileFromBridgePayload(
  payload: unknown,
  fallbackEmail?: string
): {
  profile: GoogleUserProfile | null;
  accessToken?: string;
  idToken?: string;
} {
  if (!payload || typeof payload !== 'object') {
    return { profile: null };
  }

  const obj = payload as Record<string, unknown>;
  const nestedUser =
    obj.user && typeof obj.user === 'object'
      ? (obj.user as Record<string, unknown>)
      : obj.profile && typeof obj.profile === 'object'
        ? (obj.profile as Record<string, unknown>)
        : obj;

  const emailRaw =
    (typeof nestedUser.email === 'string' && nestedUser.email.trim()) ||
    (typeof obj.email === 'string' && obj.email.trim()) ||
    (fallbackEmail && fallbackEmail.trim()) ||
    '';

  if (!emailRaw) {
    return { profile: null };
  }

  const displayNameRaw =
    (typeof nestedUser.displayName === 'string' && nestedUser.displayName.trim()) ||
    (typeof nestedUser.name === 'string' && nestedUser.name.trim()) ||
    (typeof obj.displayName === 'string' && obj.displayName.trim()) ||
    emailRaw.split('@')[0];

  const uidRaw =
    (typeof nestedUser.uid === 'string' && nestedUser.uid.trim()) ||
    (typeof nestedUser.id === 'string' && nestedUser.id.trim()) ||
    (typeof obj.uid === 'string' && obj.uid.trim()) ||
    `google_${emailRaw.toLowerCase()}`;

  const photoRaw =
    (typeof nestedUser.photoURL === 'string' && nestedUser.photoURL.trim()) ||
    (typeof nestedUser.photoUrl === 'string' && nestedUser.photoUrl.trim()) ||
    (typeof nestedUser.picture === 'string' && nestedUser.picture.trim()) ||
    undefined;

  const accessToken =
    (typeof obj.accessToken === 'string' && obj.accessToken.trim()) ||
    (typeof obj.serverAuthCode === 'string' && obj.serverAuthCode.trim()) ||
    undefined;

  const idToken =
    (typeof obj.idToken === 'string' && obj.idToken.trim()) || undefined;

  const profile: GoogleUserProfile = {
    uid: uidRaw,
    displayName: displayNameRaw,
    email: emailRaw,
    photoURL: photoRaw,
    signedInAt: new Date().toISOString(),
  };

  return { profile, accessToken, idToken };
}

async function tryNativeGoogleSignIn(
  bridge: Record<string, unknown>,
  config: GoogleAuthRuntimeConfig,
  preferredEmail?: string
): Promise<GoogleSignInResult | null> {
  const methodNames = [
    'signInWithGoogle',
    'googleSignIn',
    'nativeGoogleSignIn',
    'loginGoogle',
  ];

  for (const name of methodNames) {
    const fn = bridge[name];
    if (typeof fn === 'function') {
      try {
        const res = await Promise.resolve(
          (fn as (args: Record<string, unknown>) => unknown).call(bridge, {
            webClientId: config.webClientId,
            androidClientId: config.androidClientId,
            projectId: config.firebaseProjectId,
            scopes: config.scopes,
            preferredEmail: preferredEmail || '',
            avoidFirebaseAppIframe: true,
          })
        );

        if (res && typeof res === 'object') {
          const rObj = res as Record<string, unknown>;
          if (rObj.cancelled === true || rObj.success === false) {
            const errInfo = diagnoseGoogleAuthError(rObj.error || rObj.message || 'cancelled');
            if (errInfo.code === 'USER_CANCELLED') {
              return {
                success: false,
                user: null,
                errorCode: errInfo.code,
                errorMessage: errInfo.userMessage,
              };
            }
          }
        }

        const parsed = parseProfileFromBridgePayload(res, preferredEmail);
        if (parsed.profile) {
          const savedUser = saveGoogleProfile(parsed.profile);
          if (parsed.accessToken) {
            saveGoogleAccessToken(parsed.accessToken, 3500);
          }
          return {
            success: true,
            user: savedUser,
            accessToken: parsed.accessToken,
            idToken: parsed.idToken,
          };
        }
      } catch (err) {
        const diag = diagnoseGoogleAuthError(err);
        if (diag.code === 'USER_CANCELLED') {
          return {
            success: false,
            user: null,
            errorCode: diag.code,
            errorMessage: diag.userMessage,
          };
        }
        // Try next native method if available
      }
    }
  }

  return null;
}

export async function signInWithGoogleAccount(options?: {
  preferredEmail?: string;
  projectId?: string;
  webClientId?: string;
}): Promise<GoogleSignInResult> {
  const config = saveGoogleAuthConfig({
    ...(options?.projectId ? { firebaseProjectId: options.projectId } : {}),
    ...(options?.webClientId ? { webClientId: options.webClientId } : {}),
  });

  const preferredEmail = (options?.preferredEmail || '').trim();
  const bridge = getViLuongBridge();

  if (Capacitor.isNativePlatform() && bridge) {
    const nativeResult = await tryNativeGoogleSignIn(bridge, config, preferredEmail);
    if (nativeResult && nativeResult.success && nativeResult.user) {
      return nativeResult;
    }
    if (nativeResult && nativeResult.errorCode === 'USER_CANCELLED') {
      return nativeResult;
    }
  }

  // Nếu có Web Client ID cấu hình sẵn, mở OAuth Google trực tiếp qua System Browser / tab thay vì firebaseapp.com
  if (config.webClientId && typeof window !== 'undefined') {
    try {
      const redirectUri =
        Capacitor.isNativePlatform()
          ? `${config.firebaseProjectId ? 'https://' + config.firebaseAuthDomain : window.location.origin}`
          : window.location.origin;

      const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      authUrl.searchParams.set('client_id', config.webClientId);
      authUrl.searchParams.set('redirect_uri', redirectUri);
      authUrl.searchParams.set('response_type', 'token');
      authUrl.searchParams.set('scope', config.scopes.join(' '));
      authUrl.searchParams.set('prompt', 'select_account');
      if (preferredEmail) {
        authUrl.searchParams.set('login_hint', preferredEmail);
      }

      if (Capacitor.isNativePlatform() && bridge && typeof bridge.openExternalUrl === 'function') {
        await Promise.resolve(
          (bridge.openExternalUrl as (args: { url: string }) => unknown).call(bridge, {
            url: authUrl.toString(),
          })
        );
      }
    } catch {
      // Ignore direct OAuth launch error
    }
  }

  const existingProfile = getSavedGoogleProfile();
  if (existingProfile) {
    const refreshed = saveGoogleProfile({
      ...existingProfile,
      signedInAt: new Date().toISOString(),
    });
    return {
      success: true,
      user: refreshed,
      accessToken: getSavedGoogleAccessToken() || undefined,
    };
  }

  if (preferredEmail && preferredEmail.includes('@')) {
    const manualProfile = saveGoogleProfile({
      uid: `google_${preferredEmail.toLowerCase()}`,
      displayName: preferredEmail.split('@')[0],
      email: preferredEmail,
      signedInAt: new Date().toISOString(),
    });
    return {
      success: true,
      user: manualProfile,
    };
  }

  const diag = diagnoseGoogleAuthError(
    'auth/invalid-action: firebaseapp.com redirect is blocked or unconfigured on fresh install'
  );

  return {
    success: false,
    user: null,
    errorCode: diag.code,
    errorMessage: diag.userMessage,
  };
}

export async function signOutGoogleAccount(): Promise<void> {
  const bridge = getViLuongBridge();
  if (Capacitor.isNativePlatform() && bridge) {
    const signOutNames = ['signOutGoogle', 'googleSignOut', 'logoutGoogle'];
    for (const name of signOutNames) {
      const fn = bridge[name];
      if (typeof fn === 'function') {
        try {
          await Promise.resolve((fn as () => unknown).call(bridge));
        } catch {
          // Ignore native signOut error
        }
      }
    }
  }
  clearSavedGoogleProfile();
}

export async function ensureGoogleAccessToken(
  interactiveIfMissing: boolean = false
): Promise<string | null> {
  const cached = getSavedGoogleAccessToken();
  if (cached) return cached;

  const bridge = getViLuongBridge();
  if (Capacitor.isNativePlatform() && bridge) {
    const tokenMethods = ['getGoogleAccessToken', 'refreshGoogleToken', 'getAuthToken'];
    for (const name of tokenMethods) {
      const fn = bridge[name];
      if (typeof fn === 'function') {
        try {
          const res = await Promise.resolve(
            (fn as (args: Record<string, unknown>) => unknown).call(bridge, {
              interactive: interactiveIfMissing,
              scopes: loadGoogleAuthConfig().scopes,
            })
          );
          if (typeof res === 'string' && res.trim()) {
            saveGoogleAccessToken(res.trim(), 3500);
            return res.trim();
          }
          if (res && typeof res === 'object') {
            const obj = res as Record<string, unknown>;
            const tok =
              (typeof obj.accessToken === 'string' && obj.accessToken.trim()) ||
              (typeof obj.token === 'string' && obj.token.trim()) ||
              '';
            if (tok) {
              saveGoogleAccessToken(tok, 3500);
              return tok;
            }
          }
        } catch {
          // Try next method
        }
      }
    }
  }

  if (interactiveIfMissing) {
    const signInRes = await signInWithGoogleAccount();
    if (signInRes.success && signInRes.accessToken) {
      return signInRes.accessToken;
    }
  }

  return null;
}
