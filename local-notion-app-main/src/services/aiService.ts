// src/services/aiService.ts
// Dịch vụ AI đa nhà cung cấp (Groq Free + Cloudflare Workers AI Free + Gemini Free) với:
// - Lưu khóa AES-256-GCM qua Privacy PIN (không lưu trần, không gửi key qua URL query)
// - Chia task thông minh & ưu tiên Gemini cuối cùng để tránh quá tải server Gemini
// - Streaming SSE, Exponential Backoff + Jitter, Circuit Breaker ngắn hạn, Auto-Fallback & Redact secret

import {
  getSessionPrivacyKey,
  hasEncryptedAiKey,
  loadEncryptedAiKey,
  type AiKeyProvider,
} from '../utils/privacyCrypto';

export type AiProvider = AiKeyProvider; // 'gemini' | 'groq' | 'cloudflare'
export type AiTaskType = 'chat' | 'journal_reflect' | 'page_assist' | 'quick_summary';
export type AiRouteChoice = 'auto' | AiProvider;

export interface AiChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiPreferences {
  geminiModel: string;
  groqModel: string;
  cloudflareModel: string;
  cloudflareWorkerUrl: string;
  cloudflareAccountId: string;
  autoFallback: boolean;
  taskRouting: Record<AiTaskType, AiRouteChoice>;
}

export interface AiModelPreset {
  id: string;
  label: string;
  note: string;
}

export const GEMINI_MODEL_PRESETS: AiModelPreset[] = [
  {
    id: 'gemini-2.5-flash',
    label: 'Gemini 2.5 Flash',
    note: 'Cân bằng tốc độ & phân tích sâu (Free)',
  },
  {
    id: 'gemini-2.5-flash-lite',
    label: 'Gemini 2.5 Flash-Lite',
    note: 'Nhẹ, quota lượt/ngày cao (Free)',
  },
  {
    id: 'gemini-2.0-flash',
    label: 'Gemini 2.0 Flash',
    note: 'Ổn định, phản hồi nhanh',
  },
];

export const GROQ_MODEL_PRESETS: AiModelPreset[] = [
  {
    id: 'llama-3.3-70b-versatile',
    label: 'Llama 3.3 70B Versatile',
    note: 'Tiếng Việt mượt, thông minh, tốc độ cao (Free)',
  },
  {
    id: 'llama-3.1-8b-instant',
    label: 'Llama 3.1 8B Instant',
    note: 'Siêu nhanh, hạn mức token/ngày lớn (Free)',
  },
  {
    id: 'qwen/qwen3-32b',
    label: 'Qwen 3 32B',
    note: 'Suy luận & viết tốt (Free)',
  },
  {
    id: 'openai/gpt-oss-20b',
    label: 'GPT-OSS 20B',
    note: 'Nhẹ, đa dụng (Free)',
  },
];

export const CLOUDFLARE_MODEL_PRESETS: AiModelPreset[] = [
  {
    id: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    label: 'Llama 3.3 70B FP8 Fast',
    note: 'Thông minh, chạy FP8 siêu nhanh trên Edge (Free)',
  },
  {
    id: '@cf/meta/llama-4-scout-17b-16e-instruct',
    label: 'Llama 4 Scout 17B',
    note: 'Thế hệ mới, cân bằng tốc độ & chất lượng (Free)',
  },
  {
    id: '@cf/google/gemma-4-26b-a4b-it',
    label: 'Gemma 4 26B',
    note: 'Tiếng Việt mượt, context 256k (Free)',
  },
  {
    id: '@cf/qwen/qwen3.8-27b',
    label: 'Qwen 3.8 27B',
    note: 'Đa ngôn ngữ, viết & lập luận tốt (Free)',
  },
  {
    id: '@cf/meta/llama-3.1-8b-instruct-fast',
    label: 'Llama 3.1 8B Fast',
    note: 'Siêu nhẹ, tiết kiệm 10.000 Neurons/ngày (Free)',
  },
];

const PREFS_STORAGE_KEY = 'local_notion_ai_prefs_v1';
const USAGE_STORAGE_KEY = 'local_notion_ai_usage_v1';

const DEFAULT_PREFS: AiPreferences = {
  geminiModel: 'gemini-2.5-flash',
  groqModel: 'llama-3.3-70b-versatile',
  cloudflareModel: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  cloudflareWorkerUrl: '',
  cloudflareAccountId: '',
  autoFallback: true,
  taskRouting: {
    journal_reflect: 'auto', // auto -> Cloudflare -> Groq -> Gemini (cuối cùng)
    page_assist: 'auto', // auto -> Groq -> Cloudflare -> Gemini (cuối cùng)
    chat: 'auto', // auto -> Groq -> Cloudflare -> Gemini (cuối cùng)
    quick_summary: 'auto', // auto -> Groq -> Cloudflare -> Gemini (cuối cùng)
  },
};

// Thứ tự ưu tiên mặc định theo từng tác vụ: chia tải Groq & Cloudflare, luôn để Gemini CUỐI CÙNG
const AUTO_TASK_CHAIN: Record<AiTaskType, AiProvider[]> = {
  journal_reflect: ['cloudflare', 'groq', 'gemini'],
  page_assist: ['groq', 'cloudflare', 'gemini'],
  chat: ['groq', 'cloudflare', 'gemini'],
  quick_summary: ['groq', 'cloudflare', 'gemini'],
};

export const AI_TASK_LABELS: Record<
  AiTaskType,
  { title: string; autoDesc: string }
> = {
  journal_reflect: {
    title: 'Nhật ký (tóm tắt, cảm xúc, điểm sáng)',
    autoDesc: 'Cloudflare → Groq → Gemini (cuối cùng)',
  },
  page_assist: {
    title: 'Tài liệu (tóm tắt, tags, dàn ý, viết lại)',
    autoDesc: 'Groq → Cloudflare → Gemini (cuối cùng)',
  },
  chat: {
    title: 'Chat AI nhanh toàn app',
    autoDesc: 'Groq → Cloudflare → Gemini (cuối cùng)',
  },
  quick_summary: {
    title: 'Tóm tắt nhanh',
    autoDesc: 'Groq → Cloudflare → Gemini (cuối cùng)',
  },
};

export const AI_PROVIDER_LABELS: Record<AiProvider, string> = {
  groq: 'Groq',
  cloudflare: 'Cloudflare AI',
  gemini: 'Gemini',
};

// Circuit breaker nhẹ trong RAM (nếu provider chạm 429/503 liên tục sẽ tạm nghỉ 45s)
const providerCooldownUntil: Record<AiProvider, number> = {
  gemini: 0,
  groq: 0,
  cloudflare: 0,
};
const COOLDOWN_MS = 45_000;
const REQUEST_TIMEOUT_MS = 45_000;
const MAX_RETRIES_PER_PROVIDER = 2;

export type AiErrorCode =
  | 'LOCKED'
  | 'MISSING_KEY'
  | 'INVALID_KEY'
  | 'RATE_LIMITED'
  | 'MODEL_NOT_FOUND'
  | 'SAFETY_BLOCKED'
  | 'TIMEOUT'
  | 'ABORTED'
  | 'CORS_OR_NETWORK'
  | 'SERVER_ERROR'
  | 'BAD_REQUEST'
  | 'UNKNOWN';

export class AiServiceError extends Error {
  readonly code: AiErrorCode;
  readonly provider?: AiProvider;
  readonly status?: number;
  readonly retryable: boolean;

  constructor(
    code: AiErrorCode,
    message: string,
    opts?: { provider?: AiProvider; status?: number; retryable?: boolean }
  ) {
    super(redactSecrets(message));
    this.name = 'AiServiceError';
    this.code = code;
    this.provider = opts?.provider;
    this.status = opts?.status;
    this.retryable = Boolean(opts?.retryable);
  }
}

/**
 * Loại bỏ mọi chuỗi có dạng API key khỏi thông báo lỗi trước khi hiển thị/log.
 */
export function redactSecrets(input: string): string {
  return String(input || '')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_GEMINI_KEY]')
    .replace(/AQ\.[0-9A-Za-z._-]{16,}/g, '[REDACTED_GOOGLE_AQ_KEY]')
    .replace(/gsk_[0-9A-Za-z_-]{20,}/g, '[REDACTED_GROQ_KEY]')
    .replace(/Bearer\s+[0-9A-Za-z._-]{16,}/gi, 'Bearer [REDACTED]');
}

/**
 * Kiểm tra sơ bộ định dạng API key trước khi mã hóa lưu.
 */
export function validateApiKeyFormat(
  provider: AiProvider,
  rawKey: string
): string | null {
  const key = rawKey.trim();
  if (!key) return null; // cho phép rỗng để xóa key
  if (/\s/.test(key)) {
    return 'API key / Secret không được chứa khoảng trắng hoặc xuống dòng.';
  }
  if (provider === 'cloudflare') {
    if (key.length < 4) {
      return 'Token / Secret Cloudflare quá ngắn (tối thiểu 4 ký tự).';
    }
    return null;
  }
  if (key.length < 20) {
    return 'API key quá ngắn, vui lòng kiểm tra lại.';
  }
  if (
    provider === 'gemini' &&
    !key.startsWith('AIza') &&
    !key.startsWith('AQ.')
  ) {
    return 'Gemini / Google Cloud API key thường bắt đầu bằng "AIza..." hoặc "AQ....".';
  }
  if (provider === 'groq' && !key.startsWith('gsk_')) {
    return 'Groq API key từ console.groq.com thường bắt đầu bằng "gsk_...".';
  }
  return null;
}

/**
 * Kiểm tra URL Worker Cloudflare hợp lệ & an toàn (chỉ cho phép https:// hoặc http://localhost).
 */
export function validateCloudflareWorkerUrl(rawUrl: string): string | null {
  const clean = rawUrl.trim();
  if (!clean) return null;
  try {
    const parsed = new URL(clean);
    const isLocal =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (parsed.protocol !== 'https:' && !isLocal) {
      return 'Worker URL phải dùng giao thức https:// (hoặc http://localhost khi test máy cục bộ).';
    }
    return null;
  } catch {
    return 'Worker URL không đúng định dạng (ví dụ: https://my-ai-proxy.yourname.workers.dev).';
  }
}

export function getAiPreferences(): AiPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS, taskRouting: { ...DEFAULT_PREFS.taskRouting } };
    const parsed = JSON.parse(raw) as Partial<AiPreferences>;
    return {
      geminiModel:
        typeof parsed.geminiModel === 'string' && parsed.geminiModel.trim()
          ? parsed.geminiModel.trim()
          : DEFAULT_PREFS.geminiModel,
      groqModel:
        typeof parsed.groqModel === 'string' && parsed.groqModel.trim()
          ? parsed.groqModel.trim()
          : DEFAULT_PREFS.groqModel,
      cloudflareModel:
        typeof parsed.cloudflareModel === 'string' && parsed.cloudflareModel.trim()
          ? parsed.cloudflareModel.trim()
          : DEFAULT_PREFS.cloudflareModel,
      cloudflareWorkerUrl:
        typeof parsed.cloudflareWorkerUrl === 'string'
          ? parsed.cloudflareWorkerUrl.trim()
          : '',
      cloudflareAccountId:
        typeof parsed.cloudflareAccountId === 'string'
          ? parsed.cloudflareAccountId.trim()
          : '',
      autoFallback:
        typeof parsed.autoFallback === 'boolean'
          ? parsed.autoFallback
          : DEFAULT_PREFS.autoFallback,
      taskRouting: {
        ...DEFAULT_PREFS.taskRouting,
        ...(parsed.taskRouting || {}),
      },
    };
  } catch {
    return { ...DEFAULT_PREFS, taskRouting: { ...DEFAULT_PREFS.taskRouting } };
  }
}

export function saveAiPreferences(next: AiPreferences): void {
  localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
}

export interface DailyAiUsage {
  date: string;
  gemini: number;
  groq: number;
  cloudflare: number;
}

function getLocalToday(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getDailyAiUsage(): DailyAiUsage {
  const today = getLocalToday();
  try {
    const raw = localStorage.getItem(USAGE_STORAGE_KEY);
    if (!raw) return { date: today, gemini: 0, groq: 0, cloudflare: 0 };
    const parsed = JSON.parse(raw) as DailyAiUsage;
    if (parsed?.date !== today) return { date: today, gemini: 0, groq: 0, cloudflare: 0 };
    return {
      date: today,
      gemini: Number(parsed.gemini) || 0,
      groq: Number(parsed.groq) || 0,
      cloudflare: Number(parsed.cloudflare) || 0,
    };
  } catch {
    return { date: today, gemini: 0, groq: 0, cloudflare: 0 };
  }
}

function recordAiUsage(provider: AiProvider): void {
  const cur = getDailyAiUsage();
  cur[provider] += 1;
  try {
    localStorage.setItem(USAGE_STORAGE_KEY, JSON.stringify(cur));
  } catch {
    // ignore storage quota errors
  }
}

export function getConfiguredAiProviders(): {
  gemini: boolean;
  groq: boolean;
  cloudflare: boolean;
} {
  const prefs = getAiPreferences();
  const hasCf =
    Boolean(prefs.cloudflareWorkerUrl.trim()) ||
    (Boolean(prefs.cloudflareAccountId.trim()) && hasEncryptedAiKey('cloudflare'));
  return {
    gemini: hasEncryptedAiKey('gemini'),
    groq: hasEncryptedAiKey('groq'),
    cloudflare: hasCf,
  };
}

export function isProviderInCooldown(provider: AiProvider): boolean {
  return Date.now() < providerCooldownUntil[provider];
}

function markProviderCooldown(provider: AiProvider): void {
  providerCooldownUntil[provider] = Date.now() + COOLDOWN_MS;
}

function clearProviderCooldown(provider: AiProvider): void {
  providerCooldownUntil[provider] = 0;
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new AiServiceError('ABORTED', 'Đã dừng yêu cầu AI.'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new AiServiceError('ABORTED', 'Đã dừng yêu cầu AI.'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function createCombinedSignal(
  userSignal: AbortSignal | undefined,
  timeoutMs: number
): { signal: AbortSignal; cleanup: () => void; wasTimeout: () => boolean } {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onUserAbort = () => {
    controller.abort();
  };

  if (userSignal) {
    if (userSignal.aborted) {
      controller.abort();
    } else {
      userSignal.addEventListener('abort', onUserAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    wasTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      userSignal?.removeEventListener('abort', onUserAbort);
    },
  };
}

function mapHttpError(
  provider: AiProvider,
  status: number,
  rawBody: string
): AiServiceError {
  const name = AI_PROVIDER_LABELS[provider];
  let detail = '';
  try {
    const parsed = JSON.parse(rawBody);
    detail =
      parsed?.error?.message ||
      parsed?.message ||
      '';
  } catch {
    detail = rawBody.slice(0, 200);
  }
  const safeDetail = redactSecrets(detail);

  if (status === 401 || status === 403 || /API_KEY_INVALID|invalid_api_key/i.test(safeDetail)) {
    return new AiServiceError(
      'INVALID_KEY',
      `${name}: API key không hợp lệ hoặc không có quyền truy cập (${status}${
        safeDetail ? `: ${safeDetail}` : ''
      }).`,
      { provider, status, retryable: false }
    );
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|rate_limit/i.test(safeDetail)) {
    return new AiServiceError(
      'RATE_LIMITED',
      `${name} tạm hết hạn mức miễn phí (429 Rate Limit). ${safeDetail ? `(${safeDetail})` : ''}`.trim(),
      { provider, status, retryable: true }
    );
  }
  if (status === 404 || /not found|decommissioned|deprecated/i.test(safeDetail)) {
    return new AiServiceError(
      'MODEL_NOT_FOUND',
      `${name}: Model đã chọn không khả dụng hoặc đã ngừng hỗ trợ (${status}${
        safeDetail ? `: ${safeDetail}` : ''
      }).`,
      { provider, status, retryable: false }
    );
  }
  if (status === 400) {
    return new AiServiceError(
      'BAD_REQUEST',
      `${name}: Yêu cầu không hợp lệ (400). ${safeDetail}`.trim(),
      { provider, status, retryable: false }
    );
  }
  if (status >= 500) {
    return new AiServiceError(
      'SERVER_ERROR',
      `${name} đang quá tải hoặc gặp sự cố tạm thời (${status}${
        safeDetail ? `: ${safeDetail}` : ''
      }).`,
      { provider, status, retryable: true }
    );
  }
  return new AiServiceError(
    'UNKNOWN',
    `${name} trả về lỗi (${status})${safeDetail ? `: ${safeDetail}` : ''}.`,
    { provider, status, retryable: false }
  );
}

function mapNetworkError(
  provider: AiProvider,
  err: unknown,
  wasTimeout: boolean,
  userAborted: boolean
): AiServiceError {
  if (err instanceof AiServiceError) return err;
  if (userAborted) {
    return new AiServiceError('ABORTED', 'Đã dừng tạo phản hồi AI.', {
      provider,
      retryable: false,
    });
  }
  if (wasTimeout) {
    return new AiServiceError(
      'TIMEOUT',
      `${AI_PROVIDER_LABELS[provider]} phản hồi quá lâu (hết thời gian chờ).`,
      { provider, retryable: true }
    );
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (err instanceof TypeError || /failed to fetch|network|cors/i.test(msg)) {
    return new AiServiceError(
      'CORS_OR_NETWORK',
      `Không thể kết nối tới ${AI_PROVIDER_LABELS[provider]} (mất mạng hoặc bị chặn bởi trình duyệt/CORS).`,
      { provider, retryable: false }
    );
  }
  return new AiServiceError(
    'UNKNOWN',
    `Lỗi không xác định khi gọi ${AI_PROVIDER_LABELS[provider]}: ${redactSecrets(msg)}`,
    { provider, retryable: false }
  );
}

/**
 * Đọc luồng SSE an toàn cho cả Gemini (`?alt=sse`) và Groq (OpenAI SSE).
 */
async function readSseStream(
  res: Response,
  onDataLine: (dataPayload: string) => void
): Promise<void> {
  if (!res.body) {
    throw new Error('Trình duyệt không hỗ trợ đọc luồng phản hồi (ReadableStream).');
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith(':')) continue;
        if (line.startsWith('data:')) {
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          onDataLine(payload);
        }
      }
    }

    const tail = buffer.trim();
    if (tail.startsWith('data:')) {
      const payload = tail.slice(5).trim();
      if (payload && payload !== '[DONE]') {
        onDataLine(payload);
      }
    }
  } finally {
    reader.releaseLock();
  }
}

type GeminiEndpointKind = 'aistudio' | 'vertex';
let cachedAqEndpoint: GeminiEndpointKind = 'aistudio';

function buildGeminiUrl(
  endpoint: GeminiEndpointKind,
  safeModel: string,
  useStream: boolean
): string {
  const method = useStream
    ? 'streamGenerateContent?alt=sse'
    : 'generateContent';
  if (endpoint === 'vertex') {
    return `https://aiplatform.googleapis.com/v1/publishers/google/models/${safeModel}:${method}`;
  }
  return `https://generativelanguage.googleapis.com/v1beta/models/${safeModel}:${method}`;
}

async function callGeminiAtEndpoint(params: {
  endpoint: GeminiEndpointKind;
  apiKey: string;
  model: string;
  systemInstruction?: string;
  messages: AiChatMessage[];
  temperature?: number;
  maxOutputTokens?: number;
  onToken?: (delta: string, fullText: string) => void;
  signal?: AbortSignal;
}): Promise<string> {
  const safeModel = encodeURIComponent(params.model.replace(/^models\//, ''));
  const useStream = Boolean(params.onToken);
  const url = buildGeminiUrl(params.endpoint, safeModel, useStream);

  const body: Record<string, unknown> = {
    contents: params.messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    })),
    generationConfig: {
      temperature: params.temperature ?? 0.7,
      maxOutputTokens: params.maxOutputTokens ?? 1400,
    },
  };

  if (params.systemInstruction?.trim()) {
    body.systemInstruction = {
      parts: [{ text: params.systemInstruction.trim() }],
    };
  }

  const { signal, cleanup, wasTimeout } = createCombinedSignal(
    params.signal,
    REQUEST_TIMEOUT_MS
  );

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': params.apiKey,
      },
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw mapHttpError('gemini', res.status, errText);
    }

    if (!useStream) {
      const data = await res.json();
      const blockReason = data?.promptFeedback?.blockReason;
      if (blockReason) {
        throw new AiServiceError(
          'SAFETY_BLOCKED',
          `Gemini chặn phản hồi do bộ lọc an toàn (${blockReason}).`,
          { provider: 'gemini', retryable: false }
        );
      }
      const parts = data?.candidates?.[0]?.content?.parts;
      const text = Array.isArray(parts)
        ? parts.map((p: { text?: string }) => p.text || '').join('')
        : '';
      return text;
    }

    let fullText = '';
    await readSseStream(res, (payload) => {
      let chunk: any;
      try {
        chunk = JSON.parse(payload);
      } catch {
        return;
      }
      const blockReason = chunk?.promptFeedback?.blockReason;
      if (blockReason) {
        throw new AiServiceError(
          'SAFETY_BLOCKED',
          `Gemini chặn phản hồi do bộ lọc an toàn (${blockReason}).`,
          { provider: 'gemini', retryable: false }
        );
      }
      const parts = chunk?.candidates?.[0]?.content?.parts;
      if (Array.isArray(parts)) {
        const delta = parts.map((p: { text?: string }) => p.text || '').join('');
        if (delta) {
          fullText += delta;
          params.onToken?.(delta, fullText);
        }
      }
    });
    return fullText;
  } catch (err) {
    throw mapNetworkError(
      'gemini',
      err,
      wasTimeout(),
      Boolean(params.signal?.aborted)
    );
  } finally {
    cleanup();
  }
}

async function callGeminiOnce(params: {
  apiKey: string;
  model: string;
  systemInstruction?: string;
  messages: AiChatMessage[];
  temperature?: number;
  maxOutputTokens?: number;
  onToken?: (delta: string, fullText: string) => void;
  signal?: AbortSignal;
}): Promise<string> {
  const isAqKey = params.apiKey.trim().startsWith('AQ.');
  if (!isAqKey) {
    return callGeminiAtEndpoint({ ...params, endpoint: 'aistudio' });
  }

  // Key bắt đầu bằng AQ. có thể thuộc Google AI Studio hoặc Vertex AI Express Mode -> tự thử cả 2 endpoint
  const firstEndpoint: GeminiEndpointKind = cachedAqEndpoint;
  const secondEndpoint: GeminiEndpointKind =
    firstEndpoint === 'aistudio' ? 'vertex' : 'aistudio';

  try {
    const result = await callGeminiAtEndpoint({
      ...params,
      endpoint: firstEndpoint,
    });
    cachedAqEndpoint = firstEndpoint;
    return result;
  } catch (firstErr) {
    // Nếu AI Studio báo MODEL_NOT_FOUND nghĩa là key AQ. HỢP LỆ trên AI Studio, chỉ sai tên model -> không che lỗi bằng 403 của Vertex
    if (
      firstEndpoint === 'aistudio' &&
      firstErr instanceof AiServiceError &&
      firstErr.code === 'MODEL_NOT_FOUND'
    ) {
      throw firstErr;
    }
    if (
      firstErr instanceof AiServiceError &&
      (firstErr.code === 'INVALID_KEY' ||
        firstErr.code === 'BAD_REQUEST' ||
        firstErr.code === 'MODEL_NOT_FOUND' ||
        firstErr.code === 'CORS_OR_NETWORK')
    ) {
      try {
        const result = await callGeminiAtEndpoint({
          ...params,
          endpoint: secondEndpoint,
        });
        cachedAqEndpoint = secondEndpoint;
        return result;
      } catch (secondErr) {
        const firstMsg =
          firstErr instanceof Error ? firstErr.message : String(firstErr);
        const secondMsg =
          secondErr instanceof Error ? secondErr.message : String(secondErr);
        throw new AiServiceError(
          secondErr instanceof AiServiceError ? secondErr.code : firstErr.code,
          `Key AQ. lỗi ở cả 2 cổng — [${firstEndpoint}]: ${firstMsg} | [${secondEndpoint}]: ${secondMsg}`,
          { provider: 'gemini', retryable: false }
        );
      }
    }
    throw firstErr;
  }
}

async function callGroqOnce(params: {
  apiKey: string;
  model: string;
  systemInstruction?: string;
  messages: AiChatMessage[];
  temperature?: number;
  maxOutputTokens?: number;
  onToken?: (delta: string, fullText: string) => void;
  signal?: AbortSignal;
}): Promise<string> {
  const url = 'https://api.groq.com/openai/v1/chat/completions';
  const useStream = Boolean(params.onToken);

  const openAiMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [];
  if (params.systemInstruction?.trim()) {
    openAiMessages.push({
      role: 'system',
      content: params.systemInstruction.trim(),
    });
  }
  for (const m of params.messages) {
    openAiMessages.push({ role: m.role, content: m.content });
  }

  const { signal, cleanup, wasTimeout } = createCombinedSignal(
    params.signal,
    REQUEST_TIMEOUT_MS
  );

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify({
        model: params.model,
        messages: openAiMessages,
        temperature: params.temperature ?? 0.7,
        max_tokens: params.maxOutputTokens ?? 1400,
        stream: useStream,
      }),
      signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw mapHttpError('groq', res.status, errText);
    }

    if (!useStream) {
      const data = await res.json();
      return String(data?.choices?.[0]?.message?.content ?? '');
    }

    let fullText = '';
    await readSseStream(res, (payload) => {
      let chunk: any;
      try {
        chunk = JSON.parse(payload);
      } catch {
        return;
      }
      const delta = chunk?.choices?.[0]?.delta?.content;
      if (typeof delta === 'string' && delta) {
        fullText += delta;
        params.onToken?.(delta, fullText);
      }
    });
    return fullText;
  } catch (err) {
    throw mapNetworkError(
      'groq',
      err,
      wasTimeout(),
      Boolean(params.signal?.aborted)
    );
  } finally {
    cleanup();
  }
}

async function callCloudflareOnce(params: {
  apiKey: string;
  workerUrl?: string;
  accountId?: string;
  model: string;
  systemInstruction?: string;
  messages: AiChatMessage[];
  temperature?: number;
  maxOutputTokens?: number;
  onToken?: (delta: string, fullText: string) => void;
  signal?: AbortSignal;
}): Promise<string> {
  const workerUrl = (params.workerUrl || '').trim();
  const accountId = (params.accountId || '').trim();

  let url = '';
  if (workerUrl) {
    const urlErr = validateCloudflareWorkerUrl(workerUrl);
    if (urlErr) {
      throw new AiServiceError('BAD_REQUEST', urlErr, {
        provider: 'cloudflare',
        retryable: false,
      });
    }
    url = workerUrl;
  } else if (accountId) {
    url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/v1/chat/completions`;
  } else {
    throw new AiServiceError(
      'MISSING_KEY',
      'Chưa nhập Worker URL (hoặc Account ID) cho Cloudflare Workers AI.',
      { provider: 'cloudflare', retryable: false }
    );
  }

  const useStream = Boolean(params.onToken);
  const openAiMessages: Array<{
    role: 'system' | 'user' | 'assistant';
    content: string;
  }> = [];
  if (params.systemInstruction?.trim()) {
    openAiMessages.push({
      role: 'system',
      content: params.systemInstruction.trim(),
    });
  }
  for (const m of params.messages) {
    openAiMessages.push({ role: m.role, content: m.content });
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (params.apiKey.trim()) {
    headers.Authorization = `Bearer ${params.apiKey.trim()}`;
  }

  const { signal, cleanup, wasTimeout } = createCombinedSignal(
    params.signal,
    REQUEST_TIMEOUT_MS
  );

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: params.model,
        messages: openAiMessages,
        temperature: params.temperature ?? 0.7,
        max_tokens: params.maxOutputTokens ?? 1400,
        stream: useStream,
      }),
      signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw mapHttpError('cloudflare', res.status, errText);
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!useStream || contentType.includes('application/json')) {
      const data = await res.json();
      const text = String(
        data?.choices?.[0]?.message?.content ??
          data?.result?.response ??
          data?.response ??
          ''
      );
      if (useStream && text) {
        params.onToken?.(text, text);
      }
      return text;
    }

    let fullText = '';
    await readSseStream(res, (payload) => {
      let chunk: any;
      try {
        chunk = JSON.parse(payload);
      } catch {
        return;
      }
      // Hỗ trợ cả SSE OpenAI-compatible (choices[0].delta.content) lẫn native Workers AI SSE (response)
      const delta =
        chunk?.choices?.[0]?.delta?.content ??
        (typeof chunk?.response === 'string' ? chunk.response : '');
      if (typeof delta === 'string' && delta) {
        fullText += delta;
        params.onToken?.(delta, fullText);
      }
    });
    return fullText;
  } catch (err) {
    const mapped = mapNetworkError(
      'cloudflare',
      err,
      wasTimeout(),
      Boolean(params.signal?.aborted)
    );
    if (mapped.code === 'CORS_OR_NETWORK' && !workerUrl) {
      throw new AiServiceError(
        'CORS_OR_NETWORK',
        'Cloudflare API trực tiếp bị trình duyệt chặn CORS. Hãy triển khai Cloudflare Worker (có sẵn code mẫu trong Cài đặt) và dán Worker URL vào ô Cloudflare.',
        { provider: 'cloudflare', retryable: false }
      );
    }
    throw mapped;
  } finally {
    cleanup();
  }
}

async function callProviderWithRetry(params: {
  provider: AiProvider;
  apiKey: string;
  model: string;
  cloudflareWorkerUrl?: string;
  cloudflareAccountId?: string;
  systemInstruction?: string;
  messages: AiChatMessage[];
  temperature?: number;
  maxOutputTokens?: number;
  onToken?: (delta: string, fullText: string) => void;
  signal?: AbortSignal;
}): Promise<string> {
  let attempt = 0;
  while (true) {
    let streamedAny = false;
    const wrappedOnToken = params.onToken
      ? (delta: string, fullText: string) => {
          streamedAny = true;
          params.onToken?.(delta, fullText);
        }
      : undefined;

    try {
      const result =
        params.provider === 'gemini'
          ? await callGeminiOnce({ ...params, onToken: wrappedOnToken })
          : params.provider === 'cloudflare'
          ? await callCloudflareOnce({
              ...params,
              workerUrl: params.cloudflareWorkerUrl,
              accountId: params.cloudflareAccountId,
              onToken: wrappedOnToken,
            })
          : await callGroqOnce({ ...params, onToken: wrappedOnToken });
      clearProviderCooldown(params.provider);
      recordAiUsage(params.provider);
      return result;
    } catch (err) {
      const aiErr =
        err instanceof AiServiceError
          ? err
          : new AiServiceError('UNKNOWN', String(err), {
              provider: params.provider,
            });

      // Không retry nếu user bấm Dừng, lỗi không thể thử lại, hoặc đã stream dở dữ liệu ra UI
      if (
        aiErr.code === 'ABORTED' ||
        !aiErr.retryable ||
        streamedAny ||
        attempt >= MAX_RETRIES_PER_PROVIDER
      ) {
        if (aiErr.code === 'RATE_LIMITED' || aiErr.code === 'SERVER_ERROR') {
          markProviderCooldown(params.provider);
        }
        throw aiErr;
      }

      attempt += 1;
      const baseMs = 800 * Math.pow(2, attempt - 1);
      const jitterMs = Math.floor(Math.random() * 350);
      await sleepWithAbort(baseMs + jitterMs, params.signal);
    }
  }
}

export interface RunAiTaskOptions {
  task: AiTaskType;
  messages: AiChatMessage[];
  systemInstruction?: string;
  preferredProvider?: AiRouteChoice;
  temperature?: number;
  maxOutputTokens?: number;
  onToken?: (delta: string, fullText: string) => void;
  onProviderSelected?: (info: {
    provider: AiProvider;
    model: string;
    usedFallback: boolean;
  }) => void;
  signal?: AbortSignal;
}

export interface RunAiTaskResult {
  text: string;
  provider: AiProvider;
  model: string;
  usedFallback: boolean;
  fallbackReason?: string;
}

/**
 * Điểm gọi AI trung tâm:
 * 1. Giải mã key bằng sessionPrivacyKey trong RAM
 * 2. Chọn provider theo cấu hình chia task + trạng thái cooldown
 * 3. Retry với exponential backoff; nếu thất bại và bật autoFallback -> tự chuyển sang provider còn lại
 */
export async function runAiTask(
  options: RunAiTaskOptions
): Promise<RunAiTaskResult> {
  const configured = getConfiguredAiProviders();
  if (!configured.gemini && !configured.groq && !configured.cloudflare) {
    throw new AiServiceError(
      'MISSING_KEY',
      'Chưa cấu hình nhà cung cấp AI nào. Hãy mở Cài đặt → Trợ lý AI để thêm Groq, Cloudflare Workers AI hoặc Gemini.'
    );
  }

  const prefs = getAiPreferences();
  const hasUnprotectedCloudflareWorker =
    Boolean(prefs.cloudflareWorkerUrl.trim()) &&
    !hasEncryptedAiKey('cloudflare');
  const sessionKey = getSessionPrivacyKey();

  if (!sessionKey && !hasUnprotectedCloudflareWorker) {
    throw new AiServiceError(
      'LOCKED',
      'Phiên riêng tư đang khóa. Hãy nhập mã PIN riêng tư để giải mã API key trước khi dùng AI.'
    );
  }

  const [geminiKey, groqKey, cfKey] = await Promise.all([
    sessionKey && configured.gemini
      ? loadEncryptedAiKey(sessionKey, 'gemini')
      : Promise.resolve(null),
    sessionKey && configured.groq
      ? loadEncryptedAiKey(sessionKey, 'groq')
      : Promise.resolve(null),
    sessionKey && hasEncryptedAiKey('cloudflare')
      ? loadEncryptedAiKey(sessionKey, 'cloudflare')
      : Promise.resolve(null),
  ]);

  const isProviderReady: Record<AiProvider, boolean> = {
    gemini: Boolean(geminiKey),
    groq: Boolean(groqKey),
    cloudflare:
      Boolean(prefs.cloudflareWorkerUrl.trim()) &&
      (!hasEncryptedAiKey('cloudflare') || Boolean(cfKey))
        ? true
        : Boolean(prefs.cloudflareAccountId.trim() && cfKey),
  };

  if (
    !isProviderReady.gemini &&
    !isProviderReady.groq &&
    !isProviderReady.cloudflare
  ) {
    throw new AiServiceError(
      'INVALID_KEY',
      'Không giải mã được API key đã lưu (có thể do đổi PIN). Vui lòng kiểm tra lại trong Cài đặt.'
    );
  }

  const keys: Record<AiProvider, string> = {
    gemini: geminiKey || '',
    groq: groqKey || '',
    cloudflare: cfKey || '',
  };

  const routeChoice =
    options.preferredProvider ?? prefs.taskRouting[options.task] ?? 'auto';
  const defaultChain = AUTO_TASK_CHAIN[options.task];
  const baseOrder: AiProvider[] =
    routeChoice === 'auto'
      ? defaultChain
      : [routeChoice, ...defaultChain.filter((p) => p !== routeChoice)];

  const primary = baseOrder[0];

  // Xây dựng danh sách provider sẵn sàng chạy theo thứ tự ưu tiên (Gemini luôn ở cuối khi auto)
  let plan: AiProvider[] = [];
  if (isProviderReady[primary]) {
    plan.push(primary);
  }
  for (const p of baseOrder.slice(1)) {
    if (isProviderReady[p] && (prefs.autoFallback || plan.length === 0)) {
      plan.push(p);
    }
  }

  // Đẩy các provider đang trong thời gian cooldown (vừa bị 429/503) xuống sau provider khỏe mạnh
  if (plan.length > 1 && prefs.autoFallback) {
    const healthy = plan.filter((p) => !isProviderInCooldown(p));
    const cooling = plan.filter((p) => isProviderInCooldown(p));
    plan = [...healthy, ...cooling];
  }

  if (plan.length === 0) {
    throw new AiServiceError(
      'MISSING_KEY',
      `Chưa cấu hình ${AI_PROVIDER_LABELS[primary]}. Hãy thêm cấu hình trong Cài đặt hoặc bật tự động chuyển dự phòng.`
    );
  }

  let lastError: AiServiceError | null = null;
  let fallbackReason: string | undefined;

  for (let i = 0; i < plan.length; i++) {
    const provider = plan[i];
    const apiKey = keys[provider];
    const model =
      provider === 'gemini'
        ? prefs.geminiModel
        : provider === 'cloudflare'
        ? prefs.cloudflareModel
        : prefs.groqModel;
    const usedFallback = i > 0 || (routeChoice !== 'auto' && provider !== primary);

    options.onProviderSelected?.({ provider, model, usedFallback });

    try {
      const text = await callProviderWithRetry({
        provider,
        apiKey,
        model,
        cloudflareWorkerUrl: prefs.cloudflareWorkerUrl,
        cloudflareAccountId: prefs.cloudflareAccountId,
        systemInstruction: options.systemInstruction,
        messages: options.messages,
        temperature: options.temperature,
        maxOutputTokens: options.maxOutputTokens,
        onToken: options.onToken,
        signal: options.signal,
      });
      return {
        text,
        provider,
        model,
        usedFallback,
        fallbackReason,
      };
    } catch (err) {
      let aiErr =
        err instanceof AiServiceError
          ? err
          : new AiServiceError('UNKNOWN', String(err), { provider });

      // Nếu model đã lưu bị ngừng hỗ trợ (404), tự động dò model sống trên chính key này và thử lại ngay
      if (aiErr.code === 'MODEL_NOT_FOUND' && provider !== 'cloudflare') {
        const liveModels: string[] = await fetchAvailableModels(
          provider,
          apiKey
        ).catch(() => [] as string[]);
        const replacement = pickBestFreeModel(
          provider,
          liveModels.filter((m) => m !== model)
        );
        if (replacement) {
          options.onProviderSelected?.({
            provider,
            model: replacement,
            usedFallback,
          });
          try {
            const retryText = await callProviderWithRetry({
              provider,
              apiKey,
              model: replacement,
              systemInstruction: options.systemInstruction,
              messages: options.messages,
              temperature: options.temperature,
              maxOutputTokens: options.maxOutputTokens,
              onToken: options.onToken,
              signal: options.signal,
            });
            const updatedPrefs = getAiPreferences();
            if (provider === 'gemini') updatedPrefs.geminiModel = replacement;
            else updatedPrefs.groqModel = replacement;
            saveAiPreferences(updatedPrefs);
            return {
              text: retryText,
              provider,
              model: replacement,
              usedFallback,
              fallbackReason:
                fallbackReason ||
                `Model "${model}" không còn khả dụng, đã tự chuyển sang "${replacement}".`,
            };
          } catch (retryErr) {
            aiErr =
              retryErr instanceof AiServiceError
                ? retryErr
                : new AiServiceError('UNKNOWN', String(retryErr), { provider });
          }
        }
      }

      lastError = aiErr;

      // User tự dừng thì không fallback
      if (aiErr.code === 'ABORTED') {
        throw aiErr;
      }

      if (i + 1 < plan.length) {
        fallbackReason = `${AI_PROVIDER_LABELS[provider]} gặp lỗi (${aiErr.code}), đã tự động chuyển sang ${AI_PROVIDER_LABELS[plan[i + 1]]}.`;
        continue;
      }
      throw aiErr;
    }
  }

  throw (
    lastError ??
    new AiServiceError('UNKNOWN', 'Không thể hoàn tất yêu cầu AI.')
  );
}

function scoreGeminiModel(id: string): number {
  const lower = id.toLowerCase();
  let score = 0;
  // Ưu tiên dòng flash / flash-lite cho Free tier
  if (lower.includes('flash-lite')) score += 80;
  else if (lower.includes('flash')) score += 90;
  else if (lower.includes('pro')) score += 40;

  // Ưu tiên thế hệ mới hơn (4.x > 3.x > 2.5 > 2.0 > 1.5)
  const verMatch = lower.match(/gemini-(\d+)(?:\.(\d+))?/);
  if (verMatch) {
    const major = Number(verMatch[1]) || 0;
    const minor = Number(verMatch[2]) || 0;
    score += major * 20 + minor * 2;
  }

  // Bản ổn định ưu tiên nhẹ hơn bản -exp / -001 cũ / thinking đặc thù
  if (lower.includes('latest')) score += 5;
  if (lower.includes('preview')) score -= 3;
  if (lower.includes('exp')) score -= 10;
  if (lower.includes('image') || lower.includes('audio') || lower.includes('tts')) {
    score -= 200;
  }
  return score;
}

export function pickBestFreeModel(
  provider: AiProvider,
  availableModels: string[]
): string | null {
  if (!availableModels.length) return null;
  if (provider === 'gemini') {
    const sorted = [...availableModels].sort(
      (a, b) => scoreGeminiModel(b) - scoreGeminiModel(a)
    );
    return sorted[0] || null;
  }
  const preferredOrder = [
    'llama-3.3-70b-versatile',
    'llama-3.1-8b-instant',
    'openai/gpt-oss-20b',
    'qwen/qwen3-32b',
  ];
  for (const id of preferredOrder) {
    if (availableModels.includes(id)) return id;
  }
  return availableModels[0] || null;
}

/**
 * Kiểm tra kết nối trực tiếp 1 provider + tải danh sách model đang hoạt động từ chính key của user.
 * Nếu model đang chọn không có trên key (404), tự động chọn model Flash khả dụng mới nhất để test.
 */
export async function testAiProviderConnection(
  provider: AiProvider,
  apiKey: string,
  model: string,
  extra?: { cloudflareWorkerUrl?: string; cloudflareAccountId?: string }
): Promise<{
  ok: true;
  latencyMs: number;
  reply: string;
  availableModels: string[];
  resolvedModel: string;
  autoSwitched: boolean;
}> {
  const cleanKey = apiKey.trim();
  if (provider === 'cloudflare') {
    const workerUrl = (extra?.cloudflareWorkerUrl || '').trim();
    const accountId = (extra?.cloudflareAccountId || '').trim();
    if (!workerUrl && !accountId) {
      throw new AiServiceError(
        'MISSING_KEY',
        'Vui lòng nhập Cloudflare Worker URL (khuyên dùng) hoặc Account ID + API Token.'
      );
    }
    const cfCandidates = Array.from(
      new Set([model, ...CLOUDFLARE_MODEL_PRESETS.map((m) => m.id)])
    );
    let lastCfErr: unknown = null;
    for (const candidateModel of cfCandidates) {
      const startedAt = performance.now();
      try {
        const reply = await callCloudflareOnce({
          apiKey: cleanKey,
          workerUrl,
          accountId,
          model: candidateModel,
          messages: [{ role: 'user', content: 'Trả lời đúng 2 từ: "Kết nối OK"' }],
          temperature: 0,
          maxOutputTokens: 20,
        });
        const latencyMs = Math.round(performance.now() - startedAt);
        return {
          ok: true,
          latencyMs,
          reply: reply.trim() || 'OK',
          availableModels: CLOUDFLARE_MODEL_PRESETS.map((m) => m.id),
          resolvedModel: candidateModel,
          autoSwitched: candidateModel !== model,
        };
      } catch (err) {
        lastCfErr = err;
        if (err instanceof AiServiceError && err.code === 'MODEL_NOT_FOUND') {
          continue;
        }
        throw err;
      }
    }
    throw lastCfErr instanceof Error
      ? lastCfErr
      : new AiServiceError('MODEL_NOT_FOUND', 'Không tìm thấy model Cloudflare AI khả dụng.');
  }

  if (!cleanKey) {
    throw new AiServiceError('MISSING_KEY', 'Vui lòng nhập API key trước khi kiểm tra.');
  }

  // Tải danh sách model sống trước để không bị kẹt ở model đã ngừng hỗ trợ
  const availableModels: string[] = await fetchAvailableModels(
    provider,
    cleanKey
  ).catch(() => [] as string[]);

  const candidates: string[] = [];
  if (availableModels.length === 0 || availableModels.includes(model)) {
    candidates.push(model);
  }
  const best = pickBestFreeModel(provider, availableModels);
  if (best && !candidates.includes(best)) {
    candidates.push(best);
  }
  for (const m of availableModels) {
    if (!candidates.includes(m)) candidates.push(m);
    if (candidates.length >= 4) break;
  }
  if (candidates.length === 0) {
    candidates.push(model);
  }

  let lastErr: unknown = null;
  for (const candidateModel of candidates) {
    const startedAt = performance.now();
    try {
      const reply =
        provider === 'gemini'
          ? await callGeminiOnce({
              apiKey: cleanKey,
              model: candidateModel,
              messages: [{ role: 'user', content: 'Trả lời đúng 2 từ: "Kết nối OK"' }],
              temperature: 0,
              maxOutputTokens: 20,
            })
          : await callGroqOnce({
              apiKey: cleanKey,
              model: candidateModel,
              messages: [{ role: 'user', content: 'Trả lời đúng 2 từ: "Kết nối OK"' }],
              temperature: 0,
              maxOutputTokens: 20,
            });

      const latencyMs = Math.round(performance.now() - startedAt);
      return {
        ok: true,
        latencyMs,
        reply: reply.trim() || 'OK',
        availableModels,
        resolvedModel: candidateModel,
        autoSwitched: candidateModel !== model,
      };
    } catch (err) {
      lastErr = err;
      if (
        err instanceof AiServiceError &&
        (err.code === 'MODEL_NOT_FOUND' || err.code === 'RATE_LIMITED')
      ) {
        continue;
      }
      throw err;
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new AiServiceError('UNKNOWN', 'Không tìm thấy model khả dụng trên API key này.');
}

export async function fetchAvailableModels(
  provider: AiProvider,
  apiKey: string
): Promise<string[]> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) return [];

  if (provider === 'gemini') {
    const res = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100',
      {
        headers: { 'x-goog-api-key': cleanKey },
      }
    );
    if (!res.ok) return [];
    const data = await res.json();
    const list = Array.isArray(data?.models) ? data.models : [];
    const models: string[] = list
      .filter(
        (m: any) =>
          typeof m?.name === 'string' &&
          Array.isArray(m?.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent') &&
          /gemini/i.test(m.name) &&
          !/embedding|imagen|veo|tts|audio|robotics|computer-use|lyria|aqa|image-generation/i.test(
            m.name
          )
      )
      .map((m: any) => String(m.name).replace(/^models\//, ''));
    return models
      .sort((a, b) => scoreGeminiModel(b) - scoreGeminiModel(a))
      .slice(0, 30);
  }

  const res = await fetch('https://api.groq.com/openai/v1/models', {
    headers: { Authorization: `Bearer ${cleanKey}` },
  });
  if (!res.ok) return [];
  const data = await res.json();
  const list = Array.isArray(data?.data) ? data.data : [];
  return list
    .filter(
      (m: any) =>
        typeof m?.id === 'string' &&
        !/whisper|guard|tts|playai/i.test(m.id)
    )
    .map((m: any) => String(m.id))
    .sort()
    .slice(0, 30);
}
