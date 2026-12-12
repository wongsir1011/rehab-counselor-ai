// RehabCounselor AI - Multimodal Native Audio Core (Phase 3 Item 1)
// Pure helpers for MediaRecorder mode gating, MIME normalization, base64 encoding,
// vocal feedback sanitization, and safe DOM rendering. Imports only sanitize.js (DAG).
import { escHtml } from "../utils/sanitize.js";

export const VOICE_INPUT_MODES = {
  WEB_SPEECH: "web-speech",
  GEMINI_AUDIO: "gemini-audio"
};

export const SUPPORTED_GEMINI_AUDIO_MIMES = [
  "audio/webm",
  "audio/mp4",
  "audio/ogg",
  "audio/wav",
  "audio/mpeg",
  "audio/aac",
  "audio/flac"
];

export const PREFERRED_RECORDER_MIMES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/ogg;codecs=opus",
  "audio/mp4"
];

export const MAX_AUDIO_DURATION_MS = 60000;
export const MIN_AUDIO_DURATION_MS = 400;
export const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
export const MIN_AUDIO_BYTES = 256;

const MIME_ALIASES = {
  "audio/x-m4a": "audio/mp4",
  "audio/m4a": "audio/mp4",
  "audio/x-wav": "audio/wav",
  "audio/mp3": "audio/mpeg",
  "video/webm": "audio/webm",
  "video/mp4": "audio/mp4"
};

/**
 * Normalize persisted voice input mode to either "gemini-audio" or "web-speech".
 */
export function normalizeVoiceInputMode(raw) {
  return raw === VOICE_INPUT_MODES.GEMINI_AUDIO
    ? VOICE_INPUT_MODES.GEMINI_AUDIO
    : VOICE_INPUT_MODES.WEB_SPEECH;
}

/**
 * Determine the effective voice input mode honestly based on API key and browser capabilities.
 */
export function resolveEffectiveVoiceInputMode({
  preferredMode,
  hasApiKey,
  hasMediaRecorder,
  hasWebSpeech
} = {}) {
  const normalized = normalizeVoiceInputMode(preferredMode);
  if (normalized === VOICE_INPUT_MODES.GEMINI_AUDIO) {
    if (!hasApiKey) {
      return {
        effectiveMode: VOICE_INPUT_MODES.WEB_SPEECH,
        fallbackReason: hasWebSpeech
          ? "未設定 Gemini API 金鑰，已改用瀏覽器語音識別（原生音訊需配置金鑰）。"
          : "未設定 Gemini API 金鑰，無法啟用 Gemini 原生音訊，請配置金鑰或使用文字輸入。"
      };
    }
    if (!hasMediaRecorder) {
      return {
        effectiveMode: VOICE_INPUT_MODES.WEB_SPEECH,
        fallbackReason: hasWebSpeech
          ? "此瀏覽器環境不支援 MediaRecorder 原音錄製，已改用瀏覽器語音識別。"
          : "此瀏覽器環境不支援 MediaRecorder 原音錄製與語音識別，請使用文字輸入。"
      };
    }
    return { effectiveMode: VOICE_INPUT_MODES.GEMINI_AUDIO, fallbackReason: "" };
  }

  return { effectiveMode: VOICE_INPUT_MODES.WEB_SPEECH, fallbackReason: "" };
}

/**
 * Pick the first preferred MediaRecorder MIME type supported by this browser.
 */
export function pickSupportedAudioMimeType(isTypeSupportedFn) {
  if (typeof isTypeSupportedFn !== "function") return "";
  for (const candidate of PREFERRED_RECORDER_MIMES) {
    try {
      if (isTypeSupportedFn(candidate)) return candidate;
    } catch (e) {
      // Ignore browser probes throwing on unfamiliar codec strings
    }
  }
  return "";
}

/**
 * Normalize an audio MIME type (stripping codec params and mapping known aliases)
 * against the Gemini supported allow-list.
 */
export function normalizeAudioMimeType(rawMime, fallback = null) {
  if (typeof rawMime !== "string" || !rawMime.trim()) return fallback;
  const base = rawMime.split(";")[0].trim().toLowerCase();
  const mapped = MIME_ALIASES[base] || base;
  return SUPPORTED_GEMINI_AUDIO_MIMES.includes(mapped) ? mapped : fallback;
}

/**
 * Validate captured audio size, duration, and MIME type before encoding/sending.
 */
export function validateAudioPayload({ byteLength, durationMs, mimeType } = {}) {
  const cleanMime = normalizeAudioMimeType(mimeType);
  if (!cleanMime) {
    return {
      ok: false,
      code: "AUDIO_UNSUPPORTED_MIME",
      message: "不支援的錄音音訊格式，請改用現代瀏覽器或文字輸入。"
    };
  }
  if (!Number.isFinite(durationMs) || durationMs < MIN_AUDIO_DURATION_MS) {
    return {
      ok: false,
      code: "AUDIO_TOO_SHORT",
      message: "錄音時間太短，請按住並清楚說出一句完整的話後再結束錄音。"
    };
  }
  if (!Number.isFinite(byteLength) || byteLength < MIN_AUDIO_BYTES) {
    return {
      ok: false,
      code: "AUDIO_EMPTY",
      message: "未能錄到有效音訊，請檢查麥克風權限與收音音量後再試。"
    };
  }
  if (byteLength > MAX_AUDIO_BYTES) {
    return {
      ok: false,
      code: "AUDIO_TOO_LARGE",
      message: "錄音檔案超過 10 MB 上限，請縮短每次發言長度（最多 60 秒）。"
    };
  }
  return { ok: true, mimeType: cleanMime };
}

/**
 * Encode an ArrayBuffer / Uint8Array to base64 in 8KB chunks to avoid call-stack limits.
 */
export function arrayBufferToBase64(buffer) {
  if (!buffer) return "";
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.byteLength === 0) return "";

  const CHUNK_SIZE = 8192;
  let binary = "";
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK_SIZE, bytes.length));
    let chunkStr = "";
    for (let j = 0; j < slice.length; j++) {
      chunkStr += String.fromCharCode(slice[j]);
    }
    binary += chunkStr;
  }
  return btoa(binary);
}

/**
 * Format duration in milliseconds as MM:SS.
 */
export function formatAudioDuration(ms) {
  const safeMs = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  const totalSec = Math.floor(safeMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function cleanVocalField(val, maxLen) {
  if (typeof val !== "string") return "";
  return val.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLen);
}

/**
 * Rebuild vocalFeedback from an allow-list and bounded field lengths.
 * Returns null if all fields are empty or invalid.
 */
export function sanitizeVocalFeedback(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const tone = cleanVocalField(raw.tone, 40);
  const pace = cleanVocalField(raw.pace, 40);
  const empathyWarmth = cleanVocalField(raw.empathyWarmth, 40);
  const observation = cleanVocalField(raw.observation, 260);

  if (!tone && !pace && !empathyWarmth && !observation) {
    return null;
  }
  return { tone, pace, empathyWarmth, observation };
}

/**
 * Render an escaped HTML summary card for vocal tone, pacing, and empathy warmth.
 */
export function renderVocalFeedbackCardHTML(vocalFeedback) {
  const vf = sanitizeVocalFeedback(vocalFeedback);
  if (!vf) return "";

  const pills = [
    vf.tone ? `<span class="vocal-metric-pill"><strong>語氣：</strong>${escHtml(vf.tone)}</span>` : "",
    vf.pace ? `<span class="vocal-metric-pill"><strong>語速停頓：</strong>${escHtml(vf.pace)}</span>` : "",
    vf.empathyWarmth ? `<span class="vocal-metric-pill"><strong>同理溫度：</strong>${escHtml(vf.empathyWarmth)}</span>` : ""
  ].filter(Boolean).join("");

  return `
    ${pills ? `<div class="vocal-metrics-row">${pills}</div>` : ""}
    ${vf.observation ? `<p class="vocal-feedback-obs">${escHtml(vf.observation)}</p>` : ""}
  `;
}
