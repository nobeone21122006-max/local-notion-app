// src/components/AiSettingsWidget.tsx
// Quản lý Gemini Free & Groq Free API Keys được mã hóa AES-256-GCM bằng Privacy PIN,
// kiểm tra kết nối, chọn model và cấu hình chia task thông minh tránh hết hạn mức token.

import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Sparkles,
  Lock,
  KeyRound,
  CheckCircle2,
  AlertTriangle,
  Eye,
  EyeOff,
  Trash2,
  RefreshCw,
  ExternalLink,
  ShieldCheck,
  Split,
  Copy,
  Check,
  Code2,
} from 'lucide-react';
import { db } from '../db';
import {
  clearEncryptedAiKey,
  getSessionPrivacyKey,
  hasEncryptedAiKey,
  loadEncryptedAiKey,
  lockPrivacySession,
  PRIVACY_CONFIG_ID,
  resetPrivacyPinAndClearLocked,
  saveEncryptedAiKey,
  setupPrivacyPin,
  subscribePrivacyLock,
  unlockPrivacyPin,
} from '../utils/privacyCrypto';
import {
  AI_TASK_LABELS,
  CLOUDFLARE_MODEL_PRESETS,
  GEMINI_MODEL_PRESETS,
  GROQ_MODEL_PRESETS,
  getAiPreferences,
  getConfiguredAiProviders,
  getDailyAiUsage,
  saveAiPreferences,
  testAiProviderConnection,
  validateApiKeyFormat,
  validateCloudflareWorkerUrl,
  type AiPreferences,
  type AiProvider,
  type AiRouteChoice,
  type AiTaskType,
} from '../services/aiService';

const CUSTOM_MODEL_VALUE = '__custom__';

const CLOUDFLARE_WORKER_SNIPPET = `const ALLOWED_ORIGINS = new Set([
  'https://nobeone21122006-max.github.io',
  'http://localhost:5173',
]);
function cors(origin) {
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.has(origin)
      ? origin
      : 'https://nobeone21122006-max.github.io',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  };
}
export default {
  async fetch(req, env) {
    const headers = cors(req.headers.get('Origin') || '');
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (env.CLIENT_SECRET && req.headers.get('Authorization') !== 'Bearer ' + env.CLIENT_SECRET) {
      return Response.json({ error: { message: 'Unauthorized' } }, { status: 401, headers });
    }
    const body = await req.json();
    const res = await env.AI.run(body.model || '@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
      messages: body.messages || [],
      max_tokens: body.max_tokens || 1400,
      temperature: body.temperature ?? 0.7,
      stream: Boolean(body.stream),
    });
    if (body.stream) {
      return new Response(res, { headers: { ...headers, 'Content-Type': 'text/event-stream' } });
    }
    return Response.json({ choices: [{ message: { content: res?.response || '' } }] }, { headers });
  },
};`;

interface ProviderTestState {
  status: 'idle' | 'testing' | 'ok' | 'error';
  message?: string;
}

export function AiSettingsWidget() {
  const privacyConfig = useLiveQuery(() =>
    db.vaultConfig.get(PRIVACY_CONFIG_ID)
  );
  const lockedCount =
    useLiveQuery(async () => {
      const [lockedJournals, lockedPeople] = await Promise.all([
        db.journals.filter((j) => Boolean(j.isLocked)).count(),
        db.people.filter((p) => Boolean(p.isNoteLocked)).count(),
      ]);
      return lockedJournals + lockedPeople;
    }) ?? 0;
  const [privacyKey, setPrivacyKey] = useState<CryptoKey | null>(() =>
    getSessionPrivacyKey()
  );

  // PIN unlock / setup state
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  // Keys state (chỉ giữ trong state khi phiên đã mở khóa PIN)
  const [geminiHasSaved, setGeminiHasSaved] = useState(() =>
    hasEncryptedAiKey('gemini')
  );
  const [groqHasSaved, setGroqHasSaved] = useState(() =>
    hasEncryptedAiKey('groq')
  );
  const [cfHasSaved, setCfHasSaved] = useState(
    () => getConfiguredAiProviders().cloudflare
  );
  const [geminiKeyInput, setGeminiKeyInput] = useState('');
  const [groqKeyInput, setGroqKeyInput] = useState('');
  const [cfKeyInput, setCfKeyInput] = useState('');
  const [cfWorkerUrlInput, setCfWorkerUrlInput] = useState(
    () => getAiPreferences().cloudflareWorkerUrl
  );
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [showGroqKey, setShowGroqKey] = useState(false);
  const [showCfKey, setShowCfKey] = useState(false);
  const [showWorkerSnippet, setShowWorkerSnippet] = useState(false);
  const [copiedWorkerCode, setCopiedWorkerCode] = useState(false);
  const [geminiLiveModels, setGeminiLiveModels] = useState<string[]>([]);
  const [groqLiveModels, setGroqLiveModels] = useState<string[]>([]);

  const [prefs, setPrefs] = useState<AiPreferences>(() => getAiPreferences());
  const [customGeminiModel, setCustomGeminiModel] = useState('');
  const [customGroqModel, setCustomGroqModel] = useState('');
  const [customCfModel, setCustomCfModel] = useState('');

  const [geminiTest, setGeminiTest] = useState<ProviderTestState>({
    status: 'idle',
  });
  const [groqTest, setGroqTest] = useState<ProviderTestState>({
    status: 'idle',
  });
  const [cfTest, setCfTest] = useState<ProviderTestState>({
    status: 'idle',
  });
  const [notice, setNotice] = useState<string | null>(null);
  const [usage, setUsage] = useState(() => getDailyAiUsage());

  useEffect(() => {
    return subscribePrivacyLock(() => {
      const next = getSessionPrivacyKey();
      setPrivacyKey(next);
      if (!next) {
        setGeminiKeyInput('');
        setGroqKeyInput('');
        setCfKeyInput('');
        setShowGeminiKey(false);
        setShowGroqKey(false);
        setShowCfKey(false);
      }
    });
  }, []);

  // Giải mã các API key đã lưu khi phiên đã mở khóa PIN
  useEffect(() => {
    let cancelled = false;
    const configured = getConfiguredAiProviders();
    setGeminiHasSaved(configured.gemini);
    setGroqHasSaved(configured.groq);
    setCfHasSaved(configured.cloudflare);
    setUsage(getDailyAiUsage());

    if (!privacyKey) return;

    (async () => {
      const [gKey, qKey, cKey] = await Promise.all([
        loadEncryptedAiKey(privacyKey, 'gemini'),
        loadEncryptedAiKey(privacyKey, 'groq'),
        loadEncryptedAiKey(privacyKey, 'cloudflare'),
      ]);
      if (!cancelled) {
        setGeminiKeyInput(gKey || '');
        setGroqKeyInput(qKey || '');
        setCfKeyInput(cKey || '');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [privacyKey]);

  const updatePrefs = (updater: (prev: AiPreferences) => AiPreferences) => {
    setPrefs((prev) => {
      const next = updater(prev);
      saveAiPreferences(next);
      return next;
    });
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    try {
      if (!privacyConfig) {
        if (pinInput !== pinConfirm) {
          setPinError('Mã PIN xác nhận không khớp.');
          return;
        }
        await setupPrivacyPin(pinInput);
      } else {
        await unlockPrivacyPin(pinInput);
      }
      setPinInput('');
      setPinConfirm('');
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Lỗi xác thực mã PIN.');
    }
  };

  const handleResetPin = async () => {
    const warnMsg =
      lockedCount > 0
        ? `Hiện có ${lockedCount} mục (Nhật ký / CRM) đang khóa bằng mã PIN cũ. Đặt lại mã PIN sẽ xóa nội dung đã khóa của các mục này và các API key đã lưu để bạn tạo mã PIN mới. Tiếp tục?`
        : 'Bạn chưa có bài Nhật ký hay ghi chú CRM nào bị khóa. Đặt lại mã PIN cũ để tạo mã PIN mới ngay bây giờ?';
    if (!window.confirm(warnMsg)) return;
    await resetPrivacyPinAndClearLocked();
    setPinInput('');
    setPinConfirm('');
    setPinError(null);
    setGeminiHasSaved(false);
    setGroqHasSaved(false);
    setCfHasSaved(Boolean(prefs.cloudflareWorkerUrl.trim()));
    setNotice('Đã xóa mã PIN cũ. Hãy tạo mã PIN mới (tối thiểu 4 ký tự) bên trên.');
  };

  const handleSaveKey = async (provider: AiProvider) => {
    if (!privacyKey) return;
    setNotice(null);

    if (provider === 'cloudflare') {
      const urlErr = validateCloudflareWorkerUrl(cfWorkerUrlInput);
      if (urlErr) {
        setCfTest({ status: 'error', message: urlErr });
        return;
      }
      const keyErr = validateApiKeyFormat('cloudflare', cfKeyInput);
      if (keyErr) {
        setCfTest({ status: 'error', message: keyErr });
        return;
      }
      try {
        const cleanUrl = cfWorkerUrlInput.trim();
        updatePrefs((p) => ({ ...p, cloudflareWorkerUrl: cleanUrl }));
        await saveEncryptedAiKey(privacyKey, 'cloudflare', cfKeyInput);
        const ready = Boolean(cleanUrl);
        setCfHasSaved(ready);
        setCfTest({
          status: 'ok',
          message: ready
            ? 'Đã lưu Cloudflare Worker URL & mã hóa Secret (AES-256-GCM).'
            : 'Đã xóa cấu hình Cloudflare Workers AI.',
        });
      } catch (err) {
        setCfTest({
          status: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'Không thể lưu cấu hình Cloudflare.',
        });
      }
      return;
    }

    const rawValue = provider === 'gemini' ? geminiKeyInput : groqKeyInput;
    const setTestState = provider === 'gemini' ? setGeminiTest : setGroqTest;

    const validationErr = validateApiKeyFormat(provider, rawValue);
    if (validationErr) {
      setTestState({ status: 'error', message: validationErr });
      return;
    }

    try {
      await saveEncryptedAiKey(privacyKey, provider, rawValue);
      const hasNow = hasEncryptedAiKey(provider);
      if (provider === 'gemini') setGeminiHasSaved(hasNow);
      else setGroqHasSaved(hasNow);

      setTestState({
        status: 'ok',
        message: hasNow
          ? 'Đã mã hóa AES-256-GCM và lưu an toàn trên thiết bị này.'
          : 'Đã xóa API key khỏi trình duyệt.',
      });
      setNotice(null);
    } catch (err) {
      setTestState({
        status: 'error',
        message:
          err instanceof Error ? err.message : 'Không thể mã hóa lưu API key.',
      });
    }
  };

  const handleClearKey = (provider: AiProvider) => {
    clearEncryptedAiKey(provider);
    if (provider === 'gemini') {
      setGeminiKeyInput('');
      setGeminiHasSaved(false);
      setGeminiTest({ status: 'idle' });
    } else if (provider === 'cloudflare') {
      setCfKeyInput('');
      setCfWorkerUrlInput('');
      updatePrefs((p) => ({
        ...p,
        cloudflareWorkerUrl: '',
        cloudflareAccountId: '',
      }));
      setCfHasSaved(false);
      setCfTest({ status: 'idle' });
    } else {
      setGroqKeyInput('');
      setGroqHasSaved(false);
      setGroqTest({ status: 'idle' });
    }
    setNotice(
      `Đã xóa cấu hình ${
        provider === 'gemini'
          ? 'Gemini'
          : provider === 'cloudflare'
          ? 'Cloudflare Workers AI'
          : 'Groq'
      }.`
    );
  };

  const handleTestProvider = async (provider: AiProvider) => {
    if (provider === 'cloudflare') {
      const cleanUrl = cfWorkerUrlInput.trim();
      const urlErr = validateCloudflareWorkerUrl(cleanUrl);
      if (urlErr) {
        setCfTest({ status: 'error', message: urlErr });
        return;
      }
      if (!cleanUrl) {
        setCfTest({
          status: 'error',
          message:
            'Hãy dán Worker URL (https://...workers.dev) trước khi kiểm tra kết nối.',
        });
        return;
      }
      setCfTest({ status: 'testing', message: 'Đang kiểm tra Cloudflare Worker...' });
      try {
        const res = await testAiProviderConnection(
          'cloudflare',
          cfKeyInput.trim(),
          prefs.cloudflareModel,
          { cloudflareWorkerUrl: cleanUrl }
        );
        updatePrefs((p) => ({
          ...p,
          cloudflareWorkerUrl: cleanUrl,
          cloudflareModel: res.resolvedModel || p.cloudflareModel,
        }));
        if (privacyKey) {
          await saveEncryptedAiKey(privacyKey, 'cloudflare', cfKeyInput);
        }
        setCfHasSaved(true);
        setCfTest({
          status: 'ok',
          message: res.autoSwitched
            ? `Kết nối thành công (${res.latencyMs}ms) · Model cũ đã ngừng, đã tự chuyển sang "${res.resolvedModel}" & lưu.`
            : `Kết nối Cloudflare AI thành công (${res.latencyMs}ms · ${res.resolvedModel}) · Đã lưu.`,
        });
        setUsage(getDailyAiUsage());
      } catch (err) {
        setCfTest({
          status: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'Kiểm tra kết nối Cloudflare thất bại.',
        });
      }
      return;
    }

    const keyVal = (
      provider === 'gemini' ? geminiKeyInput : groqKeyInput
    ).trim();
    const modelVal =
      provider === 'gemini' ? prefs.geminiModel : prefs.groqModel;
    const setTestState = provider === 'gemini' ? setGeminiTest : setGroqTest;

    if (!keyVal) {
      setTestState({
        status: 'error',
        message: 'Hãy nhập API key trước khi kiểm tra kết nối.',
      });
      return;
    }

    setTestState({ status: 'testing', message: 'Đang kiểm tra kết nối...' });
    try {
      const res = await testAiProviderConnection(provider, keyVal, modelVal);
      if (provider === 'gemini' && res.availableModels.length > 0) {
        setGeminiLiveModels(res.availableModels);
      } else if (provider === 'groq' && res.availableModels.length > 0) {
        setGroqLiveModels(res.availableModels);
      }

      if (res.autoSwitched && res.resolvedModel) {
        updatePrefs((p) =>
          provider === 'gemini'
            ? { ...p, geminiModel: res.resolvedModel }
            : { ...p, groqModel: res.resolvedModel }
        );
      }

      // Tự động lưu mã hóa luôn nếu kết nối thành công và đang mở khóa PIN
      if (privacyKey) {
        await saveEncryptedAiKey(privacyKey, provider, keyVal);
        if (provider === 'gemini') setGeminiHasSaved(true);
        else setGroqHasSaved(true);
      }

      setTestState({
        status: 'ok',
        message: res.autoSwitched
          ? `Kết nối thành công (${res.latencyMs}ms) · Đã tự chọn model khả dụng "${res.resolvedModel}" & lưu E2EE.`
          : `Kết nối thành công (${res.latencyMs}ms · ${res.resolvedModel}) · Đã lưu mã hóa E2EE.`,
      });
      setUsage(getDailyAiUsage());
    } catch (err) {
      setTestState({
        status: 'error',
        message:
          err instanceof Error ? err.message : 'Kiểm tra kết nối thất bại.',
      });
    }
  };

  const handleCopyWorkerCode = async () => {
    try {
      await navigator.clipboard.writeText(CLOUDFLARE_WORKER_SNIPPET);
      setCopiedWorkerCode(true);
      setTimeout(() => setCopiedWorkerCode(false), 1800);
    } catch {
      // ignore
    }
  };

  const geminiModelOptions = Array.from(
    new Set([
      ...geminiLiveModels,
      prefs.geminiModel,
      ...GEMINI_MODEL_PRESETS.map((m) => m.id),
    ])
  );
  const groqModelOptions = Array.from(
    new Set([
      ...groqLiveModels,
      prefs.groqModel,
      ...GROQ_MODEL_PRESETS.map((m) => m.id),
    ])
  );
  const cfModelOptions = Array.from(
    new Set([
      prefs.cloudflareModel,
      ...CLOUDFLARE_MODEL_PRESETS.map((m) => m.id),
    ])
  );

  const isGeminiCustomOpen = customGeminiModel !== '';
  const isGroqCustomOpen = customGroqModel !== '';
  const isCfCustomOpen = customCfModel !== '';

  return (
    <div className="ai-settings-card">
      <div className="ai-settings-head">
        <div className="ai-settings-title">
          <Sparkles size={15} />
          <span>Groq · Cloudflare AI · Gemini (Ưu tiên Gemini cuối)</span>
        </div>
        <div className="ai-settings-badges">
          <span className={`ai-pill-dot ${groqHasSaved ? 'ready' : ''}`}>
            Groq {groqHasSaved ? '✓' : '–'}
          </span>
          <span className={`ai-pill-dot ${cfHasSaved ? 'ready' : ''}`}>
            CF AI {cfHasSaved ? '✓' : '–'}
          </span>
          <span className={`ai-pill-dot ${geminiHasSaved ? 'ready' : ''}`}>
            Gemini {geminiHasSaved ? '✓' : '–'}
          </span>
          {privacyKey && (
            <button
              type="button"
              className="ai-mini-link-btn"
              onClick={lockPrivacySession}
              title="Khóa phiên riêng tư (xóa khóa giải mã khỏi RAM)"
            >
              <KeyRound size={11} /> Khóa PIN
            </button>
          )}
        </div>
      </div>

      <div className="ai-security-note">
        <ShieldCheck size={13} />
        <span>
          API key được mã hóa <strong>AES-256-GCM</strong> bằng mã PIN riêng tư,
          chỉ lưu cục bộ trên trình duyệt này và <strong>không bao giờ</strong>{' '}
          đẩy lên GitHub hay Firebase Cloud.
        </span>
      </div>

      {!privacyKey ? (
        <form className="ai-pin-gate" onSubmit={handlePinSubmit}>
          <div className="ai-pin-gate-title">
            <Lock size={13} />
            <span>
              {!privacyConfig
                ? 'Tạo mã PIN riêng tư (dùng chung với Nhật ký E2EE & CRM) để mã hóa API key:'
                : 'Nhập mã PIN riêng tư để mở khóa & cấu hình API key:'}
            </span>
          </div>
          <div className="ai-pin-gate-row">
            <input
              type="password"
              className="modal-input"
              placeholder={
                !privacyConfig
                  ? 'Tạo PIN (tối thiểu 4 ký tự)...'
                  : 'Nhập mã PIN riêng tư...'
              }
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              autoComplete="off"
              required
            />
            {!privacyConfig && (
              <input
                type="password"
                className="modal-input"
                placeholder="Nhập lại mã PIN..."
                value={pinConfirm}
                onChange={(e) => setPinConfirm(e.target.value)}
                autoComplete="off"
                required
              />
            )}
            <button type="submit" className="cal-btn primary">
              {!privacyConfig ? 'Tạo PIN' : 'Mở khóa'}
            </button>
          </div>
          {pinError && <div className="sim-warn">{pinError}</div>}
          {privacyConfig && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="muted-hint" style={{ fontSize: 11 }}>
                Mã PIN này dùng chung với Nhật ký E2EE / CRM (được đồng bộ từ Firebase Cloud).
              </span>
              <button
                type="button"
                className="link-btn"
                onClick={() => void handleResetPin()}
              >
                Quên / Chưa biết PIN? Đặt lại để tạo mới
              </button>
            </div>
          )}
        </form>
      ) : (
        <div className="ai-providers-stack">
          {/* === GEMINI FREE === */}
          <div className="ai-provider-box">
            <div className="ai-provider-top">
              <strong>1. Google Gemini (Free Tier)</strong>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="ai-ext-link"
              >
                Lấy key miễn phí <ExternalLink size={11} />
              </a>
            </div>

            <div className="ai-key-input-row">
              <div className="ai-password-wrap">
                <input
                  type={showGeminiKey ? 'text' : 'password'}
                  className="modal-input"
                  placeholder="Dán Gemini API key (AIza... hoặc AQ....)..."
                  value={geminiKeyInput}
                  onChange={(e) => setGeminiKeyInput(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
                <button
                  type="button"
                  className="ai-eye-btn"
                  onClick={() => setShowGeminiKey((v) => !v)}
                  aria-label={showGeminiKey ? 'Ẩn Gemini key' : 'Hiện Gemini key'}
                >
                  {showGeminiKey ? <EyeOff size={13} /> : <Eye size={13} />}
                </button>
              </div>
              <button
                type="button"
                className="cal-btn primary"
                onClick={() => void handleSaveKey('gemini')}
              >
                Lưu
              </button>
              <button
                type="button"
                className="cal-btn"
                disabled={geminiTest.status === 'testing'}
                onClick={() => void handleTestProvider('gemini')}
                title="Gửi thử 1 tin nhắn ngắn để kiểm tra key và tải danh sách model"
              >
                <RefreshCw
                  size={12}
                  className={geminiTest.status === 'testing' ? 'ai-spin' : ''}
                />{' '}
                Test
              </button>
              {geminiHasSaved && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => handleClearKey('gemini')}
                  title="Xóa Gemini API key"
                  aria-label="Xóa Gemini API key"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>

            <div className="ai-model-row">
              <label htmlFor="ai-gemini-model">Model:</label>
              <select
                id="ai-gemini-model"
                className="task-mini-select"
                value={isGeminiCustomOpen ? CUSTOM_MODEL_VALUE : prefs.geminiModel}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === CUSTOM_MODEL_VALUE) {
                    setCustomGeminiModel(prefs.geminiModel);
                  } else {
                    setCustomGeminiModel('');
                    updatePrefs((p) => ({ ...p, geminiModel: val }));
                  }
                }}
              >
                {geminiModelOptions.map((id) => {
                  const preset = GEMINI_MODEL_PRESETS.find((p) => p.id === id);
                  return (
                    <option key={id} value={id}>
                      {preset ? `${preset.label} — ${preset.note}` : id}
                    </option>
                  );
                })}
                <option value={CUSTOM_MODEL_VALUE}>+ Tự nhập mã model...</option>
              </select>
            </div>

            {isGeminiCustomOpen && (
              <div className="ai-custom-model-row">
                <input
                  type="text"
                  className="modal-input"
                  placeholder="vd: gemini-2.5-flash"
                  value={customGeminiModel}
                  onChange={(e) => setCustomGeminiModel(e.target.value)}
                />
                <button
                  type="button"
                  className="cal-btn primary"
                  onClick={() => {
                    const clean = customGeminiModel.trim();
                    if (clean) {
                      updatePrefs((p) => ({ ...p, geminiModel: clean }));
                    }
                    setCustomGeminiModel('');
                  }}
                >
                  Áp dụng
                </button>
              </div>
            )}

            {geminiTest.message && (
              <div
                className={`ai-status-msg ${
                  geminiTest.status === 'error'
                    ? 'error'
                    : geminiTest.status === 'ok'
                    ? 'ok'
                    : ''
                }`}
              >
                {geminiTest.status === 'ok' && <CheckCircle2 size={12} />}
                {geminiTest.status === 'error' && <AlertTriangle size={12} />}
                <span>{geminiTest.message}</span>
              </div>
            )}
          </div>

          {/* === GROQ FREE === */}
          <div className="ai-provider-box">
            <div className="ai-provider-top">
              <strong>2. Groq Cloud (Free Tier — Siêu tốc)</strong>
              <a
                href="https://console.groq.com/keys"
                target="_blank"
                rel="noopener noreferrer"
                className="ai-ext-link"
              >
                Lấy key miễn phí <ExternalLink size={11} />
              </a>
            </div>

            <div className="ai-key-input-row">
              <div className="ai-password-wrap">
                <input
                  type={showGroqKey ? 'text' : 'password'}
                  className="modal-input"
                  placeholder="Dán Groq API key (gsk_...)..."
                  value={groqKeyInput}
                  onChange={(e) => setGroqKeyInput(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
                <button
                  type="button"
                  className="ai-eye-btn"
                  onClick={() => setShowGroqKey((v) => !v)}
                  aria-label={showGroqKey ? 'Ẩn Groq key' : 'Hiện Groq key'}
                >
                  {showGroqKey ? <EyeOff size={13} /> : <Eye size={13} />}
                </button>
              </div>
              <button
                type="button"
                className="cal-btn primary"
                onClick={() => void handleSaveKey('groq')}
              >
                Lưu
              </button>
              <button
                type="button"
                className="cal-btn"
                disabled={groqTest.status === 'testing'}
                onClick={() => void handleTestProvider('groq')}
                title="Gửi thử 1 tin nhắn ngắn để kiểm tra key Groq và tải danh sách model"
              >
                <RefreshCw
                  size={12}
                  className={groqTest.status === 'testing' ? 'ai-spin' : ''}
                />{' '}
                Test
              </button>
              {groqHasSaved && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => handleClearKey('groq')}
                  title="Xóa Groq API key"
                  aria-label="Xóa Groq API key"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>

            <div className="ai-model-row">
              <label htmlFor="ai-groq-model">Model:</label>
              <select
                id="ai-groq-model"
                className="task-mini-select"
                value={isGroqCustomOpen ? CUSTOM_MODEL_VALUE : prefs.groqModel}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === CUSTOM_MODEL_VALUE) {
                    setCustomGroqModel(prefs.groqModel);
                  } else {
                    setCustomGroqModel('');
                    updatePrefs((p) => ({ ...p, groqModel: val }));
                  }
                }}
              >
                {groqModelOptions.map((id) => {
                  const preset = GROQ_MODEL_PRESETS.find((p) => p.id === id);
                  return (
                    <option key={id} value={id}>
                      {preset ? `${preset.label} — ${preset.note}` : id}
                    </option>
                  );
                })}
                <option value={CUSTOM_MODEL_VALUE}>+ Tự nhập mã model...</option>
              </select>
            </div>

            {isGroqCustomOpen && (
              <div className="ai-custom-model-row">
                <input
                  type="text"
                  className="modal-input"
                  placeholder="vd: llama-3.3-70b-versatile"
                  value={customGroqModel}
                  onChange={(e) => setCustomGroqModel(e.target.value)}
                />
                <button
                  type="button"
                  className="cal-btn primary"
                  onClick={() => {
                    const clean = customGroqModel.trim();
                    if (clean) {
                      updatePrefs((p) => ({ ...p, groqModel: clean }));
                    }
                    setCustomGroqModel('');
                  }}
                >
                  Áp dụng
                </button>
              </div>
            )}

            {groqTest.message && (
              <div
                className={`ai-status-msg ${
                  groqTest.status === 'error'
                    ? 'error'
                    : groqTest.status === 'ok'
                    ? 'ok'
                    : ''
                }`}
              >
                {groqTest.status === 'ok' && <CheckCircle2 size={12} />}
                {groqTest.status === 'error' && <AlertTriangle size={12} />}
                <span>{groqTest.message}</span>
              </div>
            )}
          </div>

          {/* === CLOUDFLARE WORKERS AI (FREE 10K NEURONS/NGÀY) === */}
          <div className="ai-provider-box">
            <div className="ai-provider-top">
              <strong>3. Cloudflare Workers AI (Free 10k Neurons/ngày)</strong>
              <a
                href="https://dash.cloudflare.com/?to=/:account/workers-and-pages"
                target="_blank"
                rel="noopener noreferrer"
                className="ai-ext-link"
              >
                Mở Cloudflare Workers <ExternalLink size={11} />
              </a>
            </div>

            <div className="ai-key-input-row">
              <input
                type="url"
                className="modal-input"
                style={{ flex: 1 }}
                placeholder="Dán Worker URL (vd: https://my-ai.tenban.workers.dev)..."
                value={cfWorkerUrlInput}
                onChange={(e) => setCfWorkerUrlInput(e.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
            </div>

            <div className="ai-key-input-row">
              <div className="ai-password-wrap">
                <input
                  type={showCfKey ? 'text' : 'password'}
                  className="modal-input"
                  placeholder="Mã bí mật CLIENT_SECRET trên Worker (tùy chọn)..."
                  value={cfKeyInput}
                  onChange={(e) => setCfKeyInput(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
                <button
                  type="button"
                  className="ai-eye-btn"
                  onClick={() => setShowCfKey((v) => !v)}
                  aria-label={showCfKey ? 'Ẩn Secret Cloudflare' : 'Hiện Secret Cloudflare'}
                >
                  {showCfKey ? <EyeOff size={13} /> : <Eye size={13} />}
                </button>
              </div>
              <button
                type="button"
                className="cal-btn primary"
                onClick={() => void handleSaveKey('cloudflare')}
              >
                Lưu
              </button>
              <button
                type="button"
                className="cal-btn"
                disabled={cfTest.status === 'testing'}
                onClick={() => void handleTestProvider('cloudflare')}
                title="Gửi thử 1 tin nhắn ngắn tới Cloudflare Worker của bạn"
              >
                <RefreshCw
                  size={12}
                  className={cfTest.status === 'testing' ? 'ai-spin' : ''}
                />{' '}
                Test
              </button>
              {cfHasSaved && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => handleClearKey('cloudflare')}
                  title="Xóa cấu hình Cloudflare Workers AI"
                  aria-label="Xóa cấu hình Cloudflare Workers AI"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>

            <div className="ai-model-row">
              <label htmlFor="ai-cf-model">Model:</label>
              <select
                id="ai-cf-model"
                className="task-mini-select"
                value={isCfCustomOpen ? CUSTOM_MODEL_VALUE : prefs.cloudflareModel}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === CUSTOM_MODEL_VALUE) {
                    setCustomCfModel(prefs.cloudflareModel);
                  } else {
                    setCustomCfModel('');
                    updatePrefs((p) => ({ ...p, cloudflareModel: val }));
                  }
                }}
              >
                {cfModelOptions.map((id) => {
                  const preset = CLOUDFLARE_MODEL_PRESETS.find((p) => p.id === id);
                  return (
                    <option key={id} value={id}>
                      {preset ? `${preset.label} — ${preset.note}` : id}
                    </option>
                  );
                })}
                <option value={CUSTOM_MODEL_VALUE}>+ Tự nhập mã model...</option>
              </select>
            </div>

            {isCfCustomOpen && (
              <div className="ai-custom-model-row">
                <input
                  type="text"
                  className="modal-input"
                  placeholder="vd: @cf/meta/llama-3.3-70b-instruct-fp8-fast"
                  value={customCfModel}
                  onChange={(e) => setCustomCfModel(e.target.value)}
                />
                <button
                  type="button"
                  className="cal-btn primary"
                  onClick={() => {
                    const clean = customCfModel.trim();
                    if (clean) {
                      updatePrefs((p) => ({ ...p, cloudflareModel: clean }));
                    }
                    setCustomCfModel('');
                  }}
                >
                  Áp dụng
                </button>
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="ai-mini-link-btn"
                onClick={() => setShowWorkerSnippet((v) => !v)}
              >
                <Code2 size={12} />
                {showWorkerSnippet
                  ? 'Ẩn hướng dẫn tạo Worker'
                  : 'Hướng dẫn tạo Cloudflare Worker miễn phí (không bị CORS)'}
              </button>
              {showWorkerSnippet && (
                <button
                  type="button"
                  className="ai-mini-btn"
                  onClick={() => void handleCopyWorkerCode()}
                >
                  {copiedWorkerCode ? <Check size={11} /> : <Copy size={11} />}
                  {copiedWorkerCode ? 'Đã chép code' : 'Chép code Worker'}
                </button>
              )}
            </div>

            {showWorkerSnippet && (
              <div className="ai-worker-guide">
                <div className="muted-hint" style={{ fontSize: 11.5, lineHeight: 1.5 }}>
                  1. Vào Cloudflare Dashboard → <strong>Workers &amp; Pages</strong> → <strong>Create Worker</strong> → dán code bên dưới → <strong>Deploy</strong>.<br />
                  2. Vào <strong>Settings → Bindings → Add → Workers AI</strong> → đặt tên biến là <code>AI</code>.<br />
                  3. (Khuyên dùng) Vào <strong>Variables &amp; Secrets</strong> thêm Secret tên <code>CLIENT_SECRET</code> rồi dán cùng chuỗi đó vào ô ở trên.
                </div>
                <pre className="ai-code-block" style={{ maxHeight: 170 }}>
                  <code>{CLOUDFLARE_WORKER_SNIPPET}</code>
                </pre>
              </div>
            )}

            {cfTest.message && (
              <div
                className={`ai-status-msg ${
                  cfTest.status === 'error'
                    ? 'error'
                    : cfTest.status === 'ok'
                    ? 'ok'
                    : ''
                }`}
              >
                {cfTest.status === 'ok' && <CheckCircle2 size={12} />}
                {cfTest.status === 'error' && <AlertTriangle size={12} />}
                <span>{cfTest.message}</span>
              </div>
            )}
          </div>

          {/* === CHIA TASK & TỰ ĐỘNG DỰ PHÒNG === */}
          <div className="ai-routing-box">
            <div className="ai-routing-head">
              <span className="ai-routing-title">
                <Split size={13} /> Chia task chống quá tải (Gemini ưu tiên cuối)
              </span>
              <span className="ai-usage-chip" title="Số lượt gọi thành công hôm nay">
                Hôm nay: Groq {usage.groq} · CF {usage.cloudflare} · Gemini {usage.gemini}
              </span>
            </div>

            <label className="ai-fallback-toggle">
              <input
                type="checkbox"
                checked={prefs.autoFallback}
                onChange={(e) =>
                  updatePrefs((p) => ({ ...p, autoFallback: e.target.checked }))
                }
              />
              <span>
                Tự động chuyển sang model dự phòng khi chạm giới hạn (429) hoặc
                quá tải (503)
              </span>
            </label>

            <div className="ai-routing-grid">
              {(['journal_reflect', 'page_assist', 'chat'] as AiTaskType[]).map(
                (taskKey) => (
                  <div key={taskKey} className="ai-routing-row">
                    <div className="ai-routing-meta">
                      <span>{AI_TASK_LABELS[taskKey].title}</span>
                      <small>{AI_TASK_LABELS[taskKey].autoDesc}</small>
                    </div>
                    <select
                      className="task-mini-select"
                      value={prefs.taskRouting[taskKey]}
                      onChange={(e) => {
                        const choice = e.target.value as AiRouteChoice;
                        updatePrefs((p) => ({
                          ...p,
                          taskRouting: { ...p.taskRouting, [taskKey]: choice },
                        }));
                      }}
                    >
                      <option value="auto">Tự động (Gemini cuối)</option>
                      <option value="groq">Ưu tiên Groq</option>
                      <option value="cloudflare">Ưu tiên Cloudflare AI</option>
                      <option value="gemini">Ưu tiên Gemini</option>
                    </select>
                  </div>
                )
              )}
            </div>
          </div>

          {notice && <div className="ai-status-msg ok">{notice}</div>}
        </div>
      )}
    </div>
  );
}
