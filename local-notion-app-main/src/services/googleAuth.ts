// src/services/googleAuth.ts
declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: {
              access_token?: string;
              expires_in?: number;
              scope?: string;
              error?: string;
            }) => void;
          }) => {
            requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
          };
          revoke: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

// drive.readonly: xem danh sách & mở mọi file Google Docs có sẵn
// drive.file: tạo file Google Docs mới ngay trong web (và dùng lại cho Bước 2 lưu trữ Drive)
export const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
].join(' ');

const STORAGE_KEY = 'local_notion_google_token_v2';

interface StoredToken {
  accessToken: string;
  expiresAt: number;
  scope: string;
}

export function getStoredGoogleToken(): string | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: StoredToken = JSON.parse(raw);
    // Hủy token cũ nếu thiếu quyền mới hoặc sắp hết hạn
    if (
      parsed.scope !== GOOGLE_SCOPES ||
      Date.now() >= parsed.expiresAt - 60_000
    ) {
      sessionStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return parsed.accessToken;
  } catch {
    return null;
  }
}

export function clearStoredGoogleToken(): void {
  sessionStorage.removeItem(STORAGE_KEY);
}

export function requestGoogleAccessToken(forceConsent = false): Promise<string> {
  return new Promise((resolve, reject) => {
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
    if (!clientId) {
      reject(new Error('Thiếu VITE_GOOGLE_CLIENT_ID trong file .env'));
      return;
    }

    if (!window.google?.accounts?.oauth2) {
      reject(new Error('Google Identity Services chưa tải xong. Hãy tải lại trang.'));
      return;
    }

    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: GOOGLE_SCOPES,
      callback: (response) => {
        if (response.error || !response.access_token) {
          reject(new Error(response.error || 'Không lấy được access token từ Google'));
          return;
        }

        const expiresInSec = response.expires_in ?? 3600;
        const payload: StoredToken = {
          accessToken: response.access_token,
          expiresAt: Date.now() + expiresInSec * 1000,
          scope: GOOGLE_SCOPES,
        };
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
        resolve(response.access_token);
      },
    });

    tokenClient.requestAccessToken({
      prompt: forceConsent ? 'consent' : '',
    });
  });
}

export async function ensureGoogleToken(): Promise<string> {
  const cached = getStoredGoogleToken();
  if (cached) return cached;
  return requestGoogleAccessToken();
}

export function signOutGoogle(): void {
  const token = getStoredGoogleToken();
  sessionStorage.removeItem(STORAGE_KEY);
  if (token && window.google?.accounts?.oauth2) {
    window.google.accounts.oauth2.revoke(token);
  }
}
