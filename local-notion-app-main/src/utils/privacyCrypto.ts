// src/utils/privacyCrypto.ts
import { db } from '../db';
import {
  createVaultCheck,
  decryptText,
  deriveMasterKey,
  encryptText,
  generateSalt,
  verifyVaultKey,
} from './crypto';

export const PRIVACY_CONFIG_ID = 'privacy_pin';
const GH_TOKEN_STORAGE_KEY = 'local_notion_gh_pat_e2ee_v1';
const AI_KEY_STORAGE_KEYS = {
  gemini: 'local_notion_gemini_key_e2ee_v1',
  groq: 'local_notion_groq_key_e2ee_v1',
  cloudflare: 'local_notion_cloudflare_key_e2ee_v1',
} as const;

export type AiKeyProvider = keyof typeof AI_KEY_STORAGE_KEYS;

// Lưu khóa giải mã trong RAM của phiên hiện tại (mất ngay khi F5 hoặc bấm Khóa lại)
let sessionPrivacyKey: CryptoKey | null = null;
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

export function subscribePrivacyLock(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSessionPrivacyKey(): CryptoKey | null {
  return sessionPrivacyKey;
}

export function lockPrivacySession(): void {
  sessionPrivacyKey = null;
  notifyListeners();
}

export async function setupPrivacyPin(pin: string): Promise<CryptoKey> {
  if (pin.length < 4) {
    throw new Error('Mã PIN riêng tư phải có ít nhất 4 ký tự.');
  }
  const salt = generateSalt();
  const key = await deriveMasterKey(pin, salt);
  const check = await createVaultCheck(key);
  await db.vaultConfig.put({
    id: PRIVACY_CONFIG_ID,
    salt,
    checkIv: check.iv,
    checkCiphertext: check.ciphertext,
  });
  sessionPrivacyKey = key;
  notifyListeners();
  return key;
}

export async function unlockPrivacyPin(pin: string): Promise<CryptoKey> {
  const cfg = await db.vaultConfig.get(PRIVACY_CONFIG_ID);
  if (!cfg) {
    throw new Error('Chưa thiết lập mã PIN riêng tư.');
  }
  const key = await deriveMasterKey(pin, cfg.salt);
  const ok = await verifyVaultKey(key, cfg.checkIv, cfg.checkCiphertext);
  if (!ok) {
    throw new Error('Sai mã PIN! Vui lòng kiểm tra lại.');
  }
  sessionPrivacyKey = key;
  notifyListeners();
  return key;
}

/**
 * Đặt lại mã PIN khi quên: xóa cấu hình PIN cũ và xóa dữ liệu bị khóa không thể giải mã.
 */
export async function resetPrivacyPinAndClearLocked(): Promise<void> {
  sessionPrivacyKey = null;
  await db.vaultConfig.delete(PRIVACY_CONFIG_ID);
  localStorage.removeItem(GH_TOKEN_STORAGE_KEY);
  localStorage.removeItem(AI_KEY_STORAGE_KEYS.gemini);
  localStorage.removeItem(AI_KEY_STORAGE_KEYS.groq);
  localStorage.removeItem(AI_KEY_STORAGE_KEYS.cloudflare);

  await db.journals
    .toCollection()
    .modify((j) => {
      if (j.isLocked) {
        j.isLocked = false;
        j.encryptedIv = undefined;
        j.encryptedBody = undefined;
      }
    });

  await db.people
    .toCollection()
    .modify((p) => {
      if (p.isNoteLocked) {
        p.isNoteLocked = false;
        p.encryptedIv = undefined;
        p.encryptedNotes = undefined;
      }
    });

  await db.pages
    .toCollection()
    .modify((page) => {
      if (page.isLocked) {
        page.isLocked = false;
        page.encryptedIv = undefined;
        page.encryptedBody = undefined;
        page.docJson = undefined;
      }
    });

  notifyListeners();
}

export async function encryptWithPrivacyKey(
  key: CryptoKey,
  plaintext: string
): Promise<{ iv: string; ciphertext: string }> {
  return encryptText(key, plaintext);
}

export async function decryptWithPrivacyKey(
  key: CryptoKey,
  iv: string,
  ciphertext: string
): Promise<string> {
  return decryptText(key, iv, ciphertext);
}

// --- Lưu GitHub Token đã mã hóa AES-GCM bằng Privacy PIN (không lưu trần!) ---
export function hasEncryptedGithubToken(): boolean {
  return Boolean(localStorage.getItem(GH_TOKEN_STORAGE_KEY));
}

export async function saveEncryptedGithubToken(
  key: CryptoKey,
  token: string
): Promise<void> {
  const clean = token.trim();
  if (!clean) {
    localStorage.removeItem(GH_TOKEN_STORAGE_KEY);
    return;
  }
  const enc = await encryptText(key, clean);
  localStorage.setItem(GH_TOKEN_STORAGE_KEY, JSON.stringify(enc));
}

export async function loadEncryptedGithubToken(
  key: CryptoKey
): Promise<string | null> {
  const raw = localStorage.getItem(GH_TOKEN_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { iv: string; ciphertext: string };
    if (!parsed?.iv || !parsed?.ciphertext) return null;
    return await decryptText(key, parsed.iv, parsed.ciphertext);
  } catch {
    return null;
  }
}

export function clearEncryptedGithubToken(): void {
  localStorage.removeItem(GH_TOKEN_STORAGE_KEY);
}

// --- Lưu AI API Keys (Gemini / Groq) đã mã hóa AES-256-GCM bằng Privacy PIN (chỉ lưu cục bộ, không đồng bộ Cloud) ---
export function hasEncryptedAiKey(provider: AiKeyProvider): boolean {
  return Boolean(localStorage.getItem(AI_KEY_STORAGE_KEYS[provider]));
}

export async function saveEncryptedAiKey(
  key: CryptoKey,
  provider: AiKeyProvider,
  apiKey: string
): Promise<void> {
  const clean = apiKey.trim();
  const storageKey = AI_KEY_STORAGE_KEYS[provider];
  if (!clean) {
    localStorage.removeItem(storageKey);
    return;
  }
  const enc = await encryptText(key, clean);
  localStorage.setItem(storageKey, JSON.stringify(enc));
}

export async function loadEncryptedAiKey(
  key: CryptoKey,
  provider: AiKeyProvider
): Promise<string | null> {
  const raw = localStorage.getItem(AI_KEY_STORAGE_KEYS[provider]);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { iv: string; ciphertext: string };
    if (!parsed?.iv || !parsed?.ciphertext) return null;
    return await decryptText(key, parsed.iv, parsed.ciphertext);
  } catch {
    return null;
  }
}

export function clearEncryptedAiKey(provider: AiKeyProvider): void {
  localStorage.removeItem(AI_KEY_STORAGE_KEYS[provider]);
}
