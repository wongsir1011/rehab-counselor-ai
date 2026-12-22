// RehabCounselor AI - Cantonese Dual-Engine TTS Router, Continuous STT, Gemini Native Audio Recorder & FFT Visualizer
import { state } from "./state.js";
import { AudioSynth } from "./audioSynth.js";
import {
  VOICE_INPUT_MODES,
  MAX_AUDIO_DURATION_MS,
  pickSupportedAudioMimeType,
  validateAudioPayload,
  arrayBufferToBase64,
  formatAudioDuration,
  resolveEffectiveVoiceInputMode
} from "./multimodalAudio.js";

export function initSpeechEngine(onVoicesUpdated = null) {
  // 獨立初始化語音合成播放 (SpeechSynthesis) 的聲音清單，不依賴麥克風辨識支援度
  if (typeof window !== "undefined" && window.speechSynthesis) {
    state.voices = window.speechSynthesis.getVoices();
    window.speechSynthesis.onvoiceschanged = () => {
      state.voices = window.speechSynthesis.getVoices();
      if (typeof onVoicesUpdated === "function") onVoicesUpdated();
    };
  }
}

function releaseAudioStream(stream) {
  if (!stream) return;
  try {
    stream.getTracks().forEach(track => track.stop());
  } catch (e) {}
}

function clearRecordingTimer() {
  if (state.recordingTimerId) {
    clearInterval(state.recordingTimerId);
    state.recordingTimerId = null;
  }
}

export function stopRecording() {
  if (typeof window !== "undefined" && window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
  clearAllSpeakingStates();
  if (state.recognition && state.isRecording) {
    try {
      state.recognition.abort();
    } catch(e) {}
    state.isRecording = false;
  }
  if (state.mediaRecorder || state.recordingTimerId) {
    cancelGeminiAudioRecording();
  }
  // Defensive Phase 6 cleanup to avoid browser recording indicator leaks
  stopVoiceFFT();
}

export function clearAllSpeakingStates() {
  activeSpeechSeq += 1;
  if (activeTtsAbortController) {
    try { activeTtsAbortController.abort(); } catch (e) {}
    activeTtsAbortController = null;
  }
  if (typeof document !== "undefined") {
    document.querySelectorAll(".chat-bubble.bubble-ai.is-speaking").forEach(b => {
      b.classList.remove("is-speaking");
    });
    const avatar = document.getElementById("rp-active-avatar");
    if (avatar) {
      avatar.classList.remove("speaking-pulse");
    }
  }
  state.activeUtterance = null;
  releaseActiveAudioElement();
}

let activeSpeechSeq = 0;
let activeTtsAbortController = null;
let activeAudioObjectUrl = null;

function releaseActiveAudioElement() {
  if (state.activeAudioElement) {
    try {
      state.activeAudioElement.pause();
      state.activeAudioElement.currentTime = 0;
    } catch (e) {}
    state.activeAudioElement = null;
  }
  if (activeAudioObjectUrl) {
    try {
      URL.revokeObjectURL(activeAudioObjectUrl);
    } catch (e) {}
    activeAudioObjectUrl = null;
  }
}

/**
 * 輔助函數：將 Hex 編碼或 Base64 字串轉換為 Uint8Array 位元組陣列
 */
export function hexToUint8Array(hexString) {
  if (!hexString || typeof hexString !== "string") return null;
  if (!/^[0-9a-fA-F]+$/.test(hexString) || hexString.length % 2 !== 0) {
    try {
      const binaryString = atob(hexString);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      return bytes;
    } catch (e) {
      return null;
    }
  }
  const bytes = new Uint8Array(hexString.length / 2);
  for (let i = 0; i < hexString.length; i += 2) {
    bytes[i / 2] = parseInt(hexString.substr(i, 2), 16);
  }
  return bytes;
}

/**
 * 輔助函數：從 MiniMax JWT API Key (eyJ...) 中自動解析出 Group ID
 */
export function extractGroupIdFromJwt(token) {
  if (!token || typeof token !== "string") return null;
  try {
    const parts = token.trim().split(".");
    if (parts.length >= 2) {
      const rawB64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      const b64 = rawB64.padEnd(rawB64.length + ((4 - (rawB64.length % 4)) % 4), "=");
      const jsonStr = atob(b64);
      const payload = JSON.parse(jsonStr);
      const gid = payload.group_id || payload.groupId || payload.GroupID || payload.gid || (payload.sub && /^\d{10,25}$/.test(payload.sub) ? payload.sub : null);
      if (gid) return String(gid);
    }
  } catch (e) {
    // Non-JWT token
  }
  return null;
}

/**
 * 診斷日誌記錄器：向 UI 與內存追加 MiniMax API 追蹤日誌
 */
export function appendMiniMaxLog(line) {
  const timeStr = new Date().toLocaleTimeString();
  const formatted = `[${timeStr}] ${line}`;
  if (!state.minimaxLogs) state.minimaxLogs = [];
  state.minimaxLogs.push(formatted);

  // Milestone 9 / D8：**刻意不再寫入 localStorage**。
  // PRD Security & Secrets：金鑰「are never written to any persisted log」。
  // 舊版把最後 50 行（含金鑰前 5 ＋ 後 4 字元與明文 Group ID）寫進
  // rehab_minimax_debug_log，跨會話存活，把螢幕轉給督導時就在畫面上。
  // 日誌現在只存在於本次會話的記憶體，關閉分頁即消失；按「測試發音」隨時重新產生。

  const logBox = document.getElementById("minimax-debug-log");
  if (logBox) {
    logBox.textContent = state.minimaxLogs.join("\n");
    logBox.scrollTop = logBox.scrollHeight;
  }
}

/**
 * MiniMax 廣東話神經語音合成 API (REST API v2) 帶全程診斷記錄
 */
export async function fetchMiniMaxTTSAudio(text, voiceId, apiKey, groupId, isCn = false, externalSignal = null) {
  const cleanKey = (apiKey || "").replace(/^Bearer\s+/i, "").trim();
  let userGid = (groupId || "").trim();
  const autoGid = extractGroupIdFromJwt(cleanKey);

  appendMiniMaxLog("══════════════════════════════════════════");
  appendMiniMaxLog("🚀 開始 MiniMax 廣東話語音連線診斷流程...");

  if (!cleanKey) {
    appendMiniMaxLog("❌ 錯誤：未輸入任何 API Key！");
    throw new Error("未提供 MiniMax API Key");
  }

  // D8：不再輸出金鑰的任何字元片段。診斷需要知道的是「長度對不對、格式是哪一種」，
  // 不是字元本身 —— 前 5 ＋ 後 4 已足以識別一把金鑰，屬 PRD 禁止寫入日誌之列。
  const keyShape = cleanKey.startsWith("sk-") ? "sk- 標準格式" : (cleanKey.split(".").length === 3 ? "JWT 格式" : "未知格式");
  appendMiniMaxLog(`🔑 金鑰已提供（${keyShape}，長度 ${cleanKey.length}）`);

  if (autoGid) {
    // D8：只記錄「有沒有解析成功」，不輸出值 —— Group ID 是帳號識別。
    appendMiniMaxLog(`🔍 已從 JWT 金鑰 Payload 自動解析出 Group ID（值不記入日誌）`);
  } else if (cleanKey.startsWith("sk-")) {
    appendMiniMaxLog(`ℹ️ 金鑰為 sk- 標準格式 (國內版 / 國際版開放平台 API Key)`);
  }

  // 整理候選 Group ID 優先級（最多 2 組，避免無效重試風暴）
  const candidateGids = [];
  if (userGid) candidateGids.push(userGid);
  else if (autoGid) candidateGids.push(autoGid);
  if (!candidateGids.includes("")) candidateGids.push("");

  // P0 安全修復：嚴格遵守使用者選擇的區域節點，絕不跨區將 Bearer Key 與對話外傳至另一區域。
  const candidateBases = isCn
    ? ["https://api.minimaxi.chat/v1/t2a_v2"]
    : [
        "https://api.minimax.io/v1/t2a_v2",
        "https://api.minimax.chat/v1/t2a_v2"
      ];

  // 整理候選語音聲線（選用聲線 + 1 組保底聲線）
  let primaryVoice = voiceId || "male-qn-qingse";
  if (primaryVoice === "cantonese_male") primaryVoice = "male-qn-qingse";
  if (primaryVoice === "cantonese_female") primaryVoice = "female-yujie";

  const isFemaleCandidate = primaryVoice.includes("female") || primaryVoice.includes("yujie") || primaryVoice.includes("shaonv") || primaryVoice.includes("tianmei");
  const fallbackVoice = isFemaleCandidate ? "female-yujie" : "male-qn-qingse";
  const uniqueCandidateVoices = [...new Set([primaryVoice, fallbackVoice])];

  const candidateModels = ["speech-02-turbo", "speech-01-turbo"];
  const MAX_MINIMAX_ATTEMPTS = 6;
  const MINIMAX_TIMEOUT_MS = 12000;

  // 建立有限的嘗試清單：若有已驗證快取組合則排最前
  const attempts = [];
  const seenKey = new Set();
  const pushAttempt = (baseUrl, gid, curVoice, modelName) => {
    const k = `${baseUrl}|${gid}|${curVoice}|${modelName}`;
    if (!seenKey.has(k)) {
      seenKey.add(k);
      attempts.push({ baseUrl, gid, curVoice, modelName });
    }
  };

  if (state.minimaxWorkingConfig && state.minimaxWorkingConfig.isCn === isCn) {
    pushAttempt(
      state.minimaxWorkingConfig.baseUrl,
      state.minimaxWorkingConfig.gid,
      primaryVoice,
      state.minimaxWorkingConfig.modelName
    );
  }
  for (const baseUrl of candidateBases) {
    for (const gid of candidateGids) {
      for (const modelName of candidateModels) {
        for (const curVoice of uniqueCandidateVoices) {
          pushAttempt(baseUrl, gid, curVoice, modelName);
        }
      }
    }
  }

  let lastError = null;
  let attemptCount = 0;

  for (const { baseUrl, gid, curVoice, modelName } of attempts.slice(0, MAX_MINIMAX_ATTEMPTS)) {
    if (externalSignal && externalSignal.aborted) {
      const abortErr = new Error("TTS 請求已取消");
      abortErr.name = "AbortError";
      throw abortErr;
    }
    attemptCount++;
    const targetUrl = gid ? `${baseUrl}?GroupId=${encodeURIComponent(gid)}` : baseUrl;
    // P0 / D8 隱私修復：日誌 URL 遮蔽 GroupId 值，絕不把明文帳號識別寫進診斷視窗。
    const redactedLogUrl = gid ? `${baseUrl}?GroupId=[REDACTED]` : baseUrl;
    appendMiniMaxLog(`\n[嘗試 #${attemptCount}/${Math.min(attempts.length, MAX_MINIMAX_ATTEMPTS)}] 發送請求至: ${redactedLogUrl}`);
    appendMiniMaxLog(`參數: model=${modelName}, voice_id=${curVoice}, textLen=${text.length}`);

    const controller = new AbortController();
    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, MINIMAX_TIMEOUT_MS);
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }

    try {
      const payload = {
        model: modelName,
        text: text,
        stream: false,
        language_boost: "Chinese,Yue",
        voice_setting: {
          voice_id: curVoice,
          speed: 1.0,
          vol: 1.0,
          pitch: 0
        },
        audio_setting: {
          sample_rate: 32000,
          bitrate: 128000,
          format: "mp3",
          channel: 1
        }
      };

      const response = await fetch(targetUrl, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${cleanKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);

      appendMiniMaxLog(`HTTP 回應狀態: ${response.status} ${response.statusText}`);

      const rawText = await response.text();
      let result = null;
      try {
        result = JSON.parse(rawText);
      } catch (e) {
        appendMiniMaxLog(`⚠️ 非 JSON 回應（長度 ${rawText.length}）`);
      }

      if (result) {
        if (result.base_resp) {
          appendMiniMaxLog(`伺服器返回 base_resp: status_code=${result.base_resp.status_code}, status_msg="${result.base_resp.status_msg || ''}"`);
        }
        if (result.base_resp && result.base_resp.status_code !== 0) {
          const err = new Error(`MiniMax API Error (${result.base_resp.status_code}): ${result.base_resp.status_msg}`);
          err.code = result.base_resp.status_code;
          throw err;
        }
        if (result.data && result.data.audio) {
          appendMiniMaxLog(`🎉 成功獲取音訊二進制數據 (Hex 長度: ${result.data.audio.length})！`);
          const audioBytes = hexToUint8Array(result.data.audio);
          if (!audioBytes) throw new Error("音訊解碼失敗");
          state.minimaxWorkingConfig = { isCn, baseUrl, gid, modelName };
          appendMiniMaxLog(`✅ 成功解碼 MP3 音訊流 (聲線: ${curVoice})，準備播放！`);
          const blob = new Blob([audioBytes], { type: "audio/mp3" });
          return URL.createObjectURL(blob);
        }
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
    } catch (err) {
      clearTimeout(timeoutId);
      if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
      if ((externalSignal && externalSignal.aborted) || (!timedOut && err && err.name === "AbortError")) {
        const abortErr = new Error("TTS 請求已取消");
        abortErr.name = "AbortError";
        throw abortErr;
      }
      const normalizedErr = (err && err.name === "AbortError")
        ? new Error(`MiniMax 請求逾時（超過 ${MINIMAX_TIMEOUT_MS / 1000} 秒）`)
        : err;
      lastError = normalizedErr;
      appendMiniMaxLog(`❌ 該輪嘗試失敗: ${normalizedErr.message}`);
      if (normalizedErr.code === 2056) {
        throw new Error("MiniMax (2056 額度不足)：您的帳戶餘額已耗盡，請至控制台充值。");
      }
      // 僅對端點/聲線相容錯誤繼續下一候選；明確業務錯立即停止，防止風暴
      if (normalizedErr.code && normalizedErr.code !== 2049 && normalizedErr.code !== 2042 && normalizedErr.code !== 1004 && normalizedErr.code !== 2013) {
        throw normalizedErr;
      }
    }
  }

  appendMiniMaxLog("══════════════════════════════════════════");
  appendMiniMaxLog(`❌ 已達上限（${attemptCount} 次嘗試）仍無法取得語音，自動降級至系統語音。`);
  const keyTypeHint = cleanKey.startsWith("sk-") ? `（金鑰格式為 sk- 標準格式）` : `（金鑰為 JWT 格式）`;
  throw new Error(`MiniMax 連線失敗 ${keyTypeHint}：${lastError ? lastError.message : "所有候選組合皆失敗"}`);
}

/**
 * 廣東話雙引擎語音朗讀路由器 (MiniMax Neural TTS + Native Web Speech Fallback)
 */
export async function speakCantonese(text, bubbleEl = null, forcePlay = false) {
  // 停止正在播放的所有語音並使舊的非同步 TTS 請求失效
  if (typeof window !== "undefined" && window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
  clearAllSpeakingStates();

  if (state.isSpeechMuted && !forcePlay) {
    return;
  }

  const cleanText = text.replace(/【.*】/g, "").replace(/\（.*?\）/g, "").replace(/\(.*?\)/g, "").trim();
  if (!cleanText) return;

  const mySeq = activeSpeechSeq;
  const isFemaleCase = state.activeCase && (state.activeCase.gender === "女" || state.activeCase.gender === "Female");

  // 1. 如果啟用了 MiniMax 且已配置 API Key，優先使用 MiniMax 高品質廣東話
  if (state.ttsEngine && state.ttsEngine.startsWith("minimax") && state.minimaxApiKey) {
    const isCn = state.ttsEngine === "minimax-cn";
    const voiceId = isFemaleCase 
      ? (state.minimaxFemaleTimbre || "cantonese_female") 
      : (state.minimaxMaleTimbre || "cantonese_male");

    const ttsController = new AbortController();
    activeTtsAbortController = ttsController;

    try {
      if (bubbleEl) bubbleEl.classList.add("is-speaking");
      const avatar = typeof document !== "undefined" ? document.getElementById("rp-active-avatar") : null;
      if (avatar) avatar.classList.add("speaking-pulse");

      const audioUrl = await fetchMiniMaxTTSAudio(
        cleanText,
        voiceId,
        state.minimaxApiKey,
        state.minimaxGroupId,
        isCn,
        ttsController.signal
      );

      if (activeTtsAbortController === ttsController) activeTtsAbortController = null;

      // 請求返回期間若已被新語音、切頁或靜音取代，立即回收 Blob URL 並停止播放
      if (mySeq !== activeSpeechSeq || (state.isSpeechMuted && !forcePlay)) {
        try { URL.revokeObjectURL(audioUrl); } catch (e) {}
        return;
      }

      const audio = new Audio(audioUrl);
      state.activeAudioElement = audio;
      activeAudioObjectUrl = audioUrl;

      audio.onended = () => {
        if (state.activeAudioElement === audio) {
          releaseActiveAudioElement();
          if (bubbleEl) bubbleEl.classList.remove("is-speaking");
          if (avatar) avatar.classList.remove("speaking-pulse");
        } else {
          try { URL.revokeObjectURL(audioUrl); } catch (e) {}
        }
      };

      audio.onerror = (e) => {
        console.warn("MiniMax Audio playback error, falling back to Web Speech:", e);
        const stillCurrent = (mySeq === activeSpeechSeq && state.activeAudioElement === audio);
        if (state.activeAudioElement === audio) {
          releaseActiveAudioElement();
        } else {
          try { URL.revokeObjectURL(audioUrl); } catch (e2) {}
        }
        if (stillCurrent) speakWebSpeech(cleanText, bubbleEl, forcePlay);
      };

      await audio.play();
      return;
    } catch (err) {
      if (activeTtsAbortController === ttsController) activeTtsAbortController = null;
      releaseActiveAudioElement();
      if (mySeq !== activeSpeechSeq || (err && err.name === "AbortError")) {
        return;
      }
      console.warn("MiniMax TTS Request failed, falling back to Web Speech:", err);
      // 降級使用原生 Web Speech 播放
    }
  }

  if (mySeq !== activeSpeechSeq || (state.isSpeechMuted && !forcePlay)) {
    return;
  }

  // 2. 原生 Web Speech 引擎回退
  speakWebSpeech(cleanText, bubbleEl, forcePlay);
}

/**
 * 系統原生 Web Speech 廣東話朗讀引擎
 */
export function speakWebSpeech(cleanText, bubbleEl = null, forcePlay = false) {
  if (typeof window === "undefined" || !window.speechSynthesis) return;

  const utterance = new SpeechSynthesisUtterance(cleanText);
  utterance.lang = "zh-HK";

  if (state.speechUtteranceRefs) {
    state.speechUtteranceRefs.add(utterance);
    if (state.speechUtteranceRefs.size > 5) {
      const oldestUtterance = state.speechUtteranceRefs.values().next().value;
      state.speechUtteranceRefs.delete(oldestUtterance);
    }
  }
  
  if (state.selectedVoiceName && state.selectedVoiceName !== "") {
    const matched = state.voices.find(v => v.name === state.selectedVoiceName);
    if (matched) utterance.voice = matched;
  } else {
    const hkVoices = state.voices.filter(v => 
      v.lang === "zh-HK" || 
      v.lang === "zh-Hant-HK" || 
      v.lang.toLowerCase().replace(/_/g, "-").startsWith("zh-hk") ||
      v.name.toLowerCase().includes("hong kong") ||
      v.name.toLowerCase().includes("cantonese") ||
      v.name.toLowerCase().includes("sin-ji")
    );
    
    if (hkVoices.length > 0) {
      const isFemaleCase = state.activeCase && (state.activeCase.gender === "女" || state.activeCase.gender === "Female");
      let selectedVoice = null;
      
      if (isFemaleCase) {
        const femaleKeywords = ["sin-ji", "tracy", "hiumaan", "ting-ting", "yu-ting", "female", "szemin"];
        selectedVoice = hkVoices.find(v => femaleKeywords.some(kw => v.name.toLowerCase().includes(kw)));
      } else {
        const maleKeywords = ["danny", "wanlung", "limu", "male", "kangkang"];
        selectedVoice = hkVoices.find(v => maleKeywords.some(kw => v.name.toLowerCase().includes(kw)));
      }
      
      if (!selectedVoice) selectedVoice = hkVoices[0];
      utterance.voice = selectedVoice;
    }
  }

  let rate = 1.05;
  let pitch = 1.0;
  
  if (state.activeCase) {
    const emotion = (state.activeCase.emotional_state || "").toLowerCase();
    const isAnxious = emotion.includes("抗拒") || emotion.includes("焦慮") || emotion.includes("憤怒");
    const isDepressed = emotion.includes("沮喪") || emotion.includes("低落") || emotion.includes("無力") || emotion.includes("悲觀");
    
    if (isAnxious) {
      rate = 1.15;
      pitch = 1.06;
    } else if (isDepressed) {
      rate = 0.90;
      pitch = 0.92;
    }
  }
  
  utterance.rate = rate;
  utterance.pitch = pitch;
  state.activeUtterance = utterance;

  utterance.onstart = () => {
    if (state.activeUtterance !== utterance) return;
    if (bubbleEl) bubbleEl.classList.add("is-speaking");
    const avatar = document.getElementById("rp-active-avatar");
    if (avatar) avatar.classList.add("speaking-pulse");
  };

  const cleanup = () => {
    if (state.speechUtteranceRefs) {
      state.speechUtteranceRefs.delete(utterance);
    }
    if (state.activeUtterance === utterance) {
      if (bubbleEl) bubbleEl.classList.remove("is-speaking");
      const avatar = document.getElementById("rp-active-avatar");
      if (avatar) avatar.classList.remove("speaking-pulse");
      state.activeUtterance = null;
    }
  };

  utterance.onend = cleanup;
  utterance.onerror = (e) => {
    console.warn("Web Speech Utterance error:", e);
    cleanup();
  };

  // 語音前置聲學呼吸 (Breathing Acoustic Cue)
  if (cleanText.includes("…") || cleanText.includes("...") || Math.random() < 0.3) {
    AudioSynth.playSigh();
    setTimeout(() => {
      if (state.activeUtterance === utterance) {
        if (typeof window !== "undefined" && window.speechSynthesis) {
          window.speechSynthesis.speak(utterance);
        }
      }
    }, 280);
    return;
  }

  window.speechSynthesis.speak(utterance);
}

/* ==========================================================================
   Session Report & Evaluation
   ========================================================================== */
/**
 * Milestone 8：「正在評估」的**非破壞性**覆蓋層。
 * 疊在面談房間之上而不取代它，失敗時移除即可完整退回。
 */

/**
 * Phase 3: 使用 MediaRecorder 錄製輔導員廣東話原音，單流共用 FFT 視覺化。
 * 原始音訊只在記憶體停留至 onComplete 回傳 base64，絕不寫入持久儲存。
 */
export async function startGeminiAudioRecording({ onTick, onComplete, onError } = {}) {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
    const err = new Error("此瀏覽器不支援 MediaRecorder 原音錄製，請改用現代桌面／流動瀏覽器或文字輸入。");
    if (typeof onError === "function") onError(err);
    return;
  }

  // 避免錄進正在播放的案主合成語音
  if (typeof window !== "undefined" && window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
  clearAllSpeakingStates();

  let stream = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
  } catch (err) {
    const wrapped = new Error(err && err.name === "NotAllowedError"
      ? "未授權使用麥克風，請於瀏覽器網址列允許麥克風權限後再試。"
      : `無法啟動麥克風：${err?.message || "未知錯誤"}`);
    if (typeof onError === "function") onError(wrapped);
    return;
  }

  const supportedMime = pickSupportedAudioMimeType((candidate) =>
    typeof MediaRecorder.isTypeSupported === "function" && MediaRecorder.isTypeSupported(candidate)
  );

  let recorder;
  try {
    recorder = supportedMime ? new MediaRecorder(stream, { mimeType: supportedMime }) : new MediaRecorder(stream);
  } catch (err) {
    releaseAudioStream(stream);
    if (typeof onError === "function") onError(new Error(`無法初始化錄音器：${err?.message || err}`));
    return;
  }

  const chunks = [];
  state.mediaRecorder = recorder;
  state.audioStream = stream;
  state.fftOwnsStream = false;
  state.isRecording = true;
  state.recordingAborted = false;
  state.recordingStartedAt = Date.now();

  recorder.ondataavailable = (ev) => {
    if (ev && ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  recorder.onerror = (ev) => {
    clearRecordingTimer();
    const aborted = state.recordingAborted;
    state.isRecording = false;
    state.mediaRecorder = null;
    state.recordingAborted = false;
    stopVoiceFFT();
    releaseAudioStream(stream);
    if (state.audioStream === stream) state.audioStream = null;
    if (!aborted && typeof onError === "function") {
      onError(new Error(`錄音過程中發生錯誤：${ev?.error?.message || "未知裝置異常"}`));
    }
  };

  recorder.onstop = async () => {
    clearRecordingTimer();
    const aborted = state.recordingAborted;
    const durationMs = Math.max(0, Date.now() - (state.recordingStartedAt || Date.now()));
    state.isRecording = false;
    state.mediaRecorder = null;
    state.recordingAborted = false;

    stopVoiceFFT();
    releaseAudioStream(stream);
    if (state.audioStream === stream) state.audioStream = null;

    if (aborted) return;

    try {
      const rawMime = recorder.mimeType || supportedMime || (chunks[0] && chunks[0].type) || "audio/webm";
      const blob = new Blob(chunks, { type: rawMime });
      const check = validateAudioPayload({
        byteLength: blob.size,
        durationMs,
        mimeType: rawMime
      });
      if (!check.ok) {
        throw new Error(check.message);
      }
      const buffer = await blob.arrayBuffer();
      const base64 = arrayBufferToBase64(buffer);
      if (!base64) {
        throw new Error("音訊編碼失敗，請重試錄音。");
      }
      if (typeof onComplete === "function") {
        onComplete({
          base64,
          mimeType: check.mimeType,
          durationMs
        });
      }
    } catch (err) {
      if (typeof onError === "function") onError(err);
    }
  };

  clearRecordingTimer();
  state.recordingTimerId = setInterval(() => {
    const elapsed = Math.max(0, Date.now() - state.recordingStartedAt);
    if (typeof onTick === "function") onTick(elapsed);
    if (elapsed >= MAX_AUDIO_DURATION_MS) {
      finishGeminiAudioRecording();
    }
  }, 250);

  startVoiceFFT(stream);
  recorder.start(250);
}

export function finishGeminiAudioRecording() {
  state.recordingAborted = false;
  clearRecordingTimer();
  if (state.mediaRecorder && state.mediaRecorder.state !== "inactive") {
    try {
      state.mediaRecorder.stop();
    } catch (e) {}
  }
}

export function cancelGeminiAudioRecording() {
  state.recordingAborted = true;
  clearRecordingTimer();
  state.isRecording = false;
  if (state.mediaRecorder && state.mediaRecorder.state !== "inactive") {
    try {
      state.mediaRecorder.stop();
    } catch (e) {
      state.mediaRecorder = null;
      releaseAudioStream(state.audioStream);
      state.audioStream = null;
    }
  } else {
    state.mediaRecorder = null;
    releaseAudioStream(state.audioStream);
    state.audioStream = null;
  }
  stopVoiceFFT();
}

export function initVoiceRecognition(inputEl, { onAudioTurnReady } = {}) {
  const micBtn = document.getElementById("rp-voice-mic-btn");
  const waveHud = document.getElementById("rp-voice-wave-hud");
  const statusText = document.getElementById("rp-voice-status-text");
  const timerEl = document.getElementById("rp-voice-timer");
  const cancelBtn = document.getElementById("rp-voice-cancel-btn");
  const modeWebSpeechBtn = document.getElementById("rp-voice-mode-webspeech");
  const modeGeminiBtn = document.getElementById("rp-voice-mode-gemini");

  if (!micBtn || !statusText) return;

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const hasMediaRecorder = typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

  let recognition = null;
  let finalAccumulated = "";

  if (SpeechRecognition) {
    recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.lang = state.recognitionLang;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    state.recognition = recognition;
  } else {
    state.recognition = null;
  }

  let activeMode = VOICE_INPUT_MODES.WEB_SPEECH;

  const resetRecordingUI = () => {
    micBtn.classList.remove("recording");
    if (waveHud) waveHud.classList.remove("active");
    if (timerEl) {
      timerEl.hidden = true;
      timerEl.textContent = `00:00 / ${formatAudioDuration(MAX_AUDIO_DURATION_MS)}`;
    }
    if (cancelBtn) cancelBtn.hidden = true;
  };

  const applyModeUI = (overrideMessage = "", overrideColor = "") => {
    const resolved = resolveEffectiveVoiceInputMode({
      preferredMode: state.voiceInputMode,
      hasApiKey: !!state.apiKey,
      hasMediaRecorder,
      hasWebSpeech: !!SpeechRecognition
    });
    activeMode = resolved.effectiveMode;

    if (modeWebSpeechBtn) {
      const isWs = activeMode === VOICE_INPUT_MODES.WEB_SPEECH;
      modeWebSpeechBtn.classList.toggle("active", isWs);
      modeWebSpeechBtn.setAttribute("aria-pressed", isWs ? "true" : "false");
    }
    if (modeGeminiBtn) {
      const isGem = activeMode === VOICE_INPUT_MODES.GEMINI_AUDIO;
      const canEnableGemini = !!state.apiKey && hasMediaRecorder;
      modeGeminiBtn.classList.toggle("active", isGem);
      modeGeminiBtn.classList.toggle("locked", !canEnableGemini);
      modeGeminiBtn.setAttribute("aria-pressed", isGem ? "true" : "false");
      modeGeminiBtn.title = canEnableGemini
        ? "切換至 Gemini 原生音訊（捕捉語氣與停頓）"
        : "需先於「系統設定」配置 Google Gemini API 金鑰方可使用原生音訊";
    }

    const chromeBanner = document.getElementById("rp-chrome-stt-banner");
    if (chromeBanner) {
      chromeBanner.style.display = activeMode === VOICE_INPUT_MODES.GEMINI_AUDIO ? "none" : "flex";
    }

    const canRecordCurrentMode = activeMode === VOICE_INPUT_MODES.GEMINI_AUDIO
      ? (!!state.apiKey && hasMediaRecorder)
      : !!SpeechRecognition;

    micBtn.style.display = (canRecordCurrentMode || (!!state.apiKey && hasMediaRecorder)) ? "inline-flex" : "none";

    if (overrideMessage) {
      statusText.textContent = overrideMessage;
      statusText.style.color = overrideColor || "var(--text-muted)";
      return;
    }

    if (resolved.fallbackReason) {
      statusText.textContent = resolved.fallbackReason;
      statusText.style.color = "var(--accent-amber)";
      return;
    }

    if (activeMode === VOICE_INPUT_MODES.GEMINI_AUDIO) {
      statusText.textContent = "點擊麥克風錄製廣東話原音（最長 60 秒 · 即時評核語氣與同理溫度）";
      statusText.style.color = "var(--accent-cyan)";
    } else if (!SpeechRecognition) {
      statusText.textContent = state.apiKey && hasMediaRecorder
        ? "此瀏覽器不支援 Web Speech STT；可切換至「Gemini 原生音訊」或使用文字輸入。"
        : "您的瀏覽器不支援廣東話語音識別，請使用文字輸入。";
      statusText.style.color = "var(--text-muted)";
    } else {
      statusText.textContent = `點擊麥克風即可直接講話 (${state.recognitionLang})`;
      statusText.style.color = "var(--text-muted)";
    }
  };

  if (modeWebSpeechBtn) {
    modeWebSpeechBtn.addEventListener("click", () => {
      if (state.isRecording || state.isSubmitting) return;
      state.voiceInputMode = VOICE_INPUT_MODES.WEB_SPEECH;
      try { localStorage.setItem("rehab_voice_input_mode", state.voiceInputMode); } catch (e) {}
      applyModeUI();
    });
  }

  if (modeGeminiBtn) {
    modeGeminiBtn.addEventListener("click", () => {
      if (state.isRecording || state.isSubmitting) return;
      if (!state.apiKey) {
        applyModeUI(
          "Gemini 原生音訊需要 Google Gemini API 金鑰（可先於「系統設定」配置，目前維持瀏覽器模式）。",
          "var(--accent-amber)"
        );
        return;
      }
      if (!hasMediaRecorder) {
        applyModeUI("此瀏覽器不支援 MediaRecorder 原音錄製。", "var(--accent-amber)");
        return;
      }
      state.voiceInputMode = VOICE_INPUT_MODES.GEMINI_AUDIO;
      try { localStorage.setItem("rehab_voice_input_mode", state.voiceInputMode); } catch (e) {}
      applyModeUI();
    });
  }

  if (cancelBtn) {
    cancelBtn.addEventListener("click", () => {
      cancelGeminiAudioRecording();
      resetRecordingUI();
      statusText.textContent = "已取消本次錄音。點擊麥克風可重新錄製。";
      statusText.style.color = "var(--text-muted)";
    });
  }

  micBtn.addEventListener("click", () => {
    if (state.isSubmitting) return;

    if (activeMode === VOICE_INPUT_MODES.GEMINI_AUDIO) {
      if (state.isRecording) {
        statusText.textContent = "⏳ 正在處理並送出廣東話原音至 Gemini（分析對白與語氣中）...";
        statusText.style.color = "var(--accent-cyan)";
        finishGeminiAudioRecording();
      } else {
        resetRecordingUI();
        if (timerEl) {
          timerEl.hidden = false;
          timerEl.textContent = `00:00 / ${formatAudioDuration(MAX_AUDIO_DURATION_MS)}`;
        }
        if (cancelBtn) cancelBtn.hidden = false;
        micBtn.classList.add("recording");
        if (waveHud) waveHud.classList.add("active");
        statusText.textContent = "🎙️ 正在錄製廣東話原音（捕捉語氣、停頓與同理溫度）... 再點一次送出";
        statusText.style.color = "var(--accent-green)";

        startGeminiAudioRecording({
          onTick: (elapsedMs) => {
            if (timerEl) {
              timerEl.textContent = `${formatAudioDuration(elapsedMs)} / ${formatAudioDuration(MAX_AUDIO_DURATION_MS)}`;
            }
          },
          onComplete: async (audioPayload) => {
            resetRecordingUI();
            if (typeof onAudioTurnReady === "function") {
              await onAudioTurnReady(audioPayload);
              if (!state.isRecording && state.activeView === "roleplay") {
                applyModeUI();
              }
            }
          },
          onError: (err) => {
            resetRecordingUI();
            statusText.textContent = `⚠️ ${err?.message || "錄音失敗"}`;
            statusText.style.color = "var(--accent-rose)";
          }
        });
      }
      return;
    }

    if (!recognition) {
      statusText.textContent = state.apiKey && hasMediaRecorder
        ? "此瀏覽器不支援 Web Speech STT，請點擊上方「Gemini 原生音訊」按鈕錄音。"
        : "您的瀏覽器不支援廣東話語音識別，請使用文字輸入。";
      statusText.style.color = "var(--accent-amber)";
      return;
    }

    if (state.isRecording) {
      state.isRecording = false;
      recognition.stop();
    } else {
      try {
        finalAccumulated = inputEl && inputEl.value ? inputEl.value.trim() + " " : "";
        recognition.lang = state.recognitionLang;
        state.isRecording = true;
        recognition.start();
      } catch (err) {
        console.error(err);
        state.isRecording = false;
        resetRecordingUI();
        statusText.textContent = `語音識別未能啟動：${err?.message || "請重試或改用文字輸入"}`;
        statusText.style.color = "var(--accent-rose)";
      }
    }
  });

  if (recognition) {
    recognition.onstart = () => {
      state.isRecording = true;
      micBtn.classList.add("recording");
      if (waveHud) waveHud.classList.add("active");
      statusText.textContent = `🎙️ 正在連續錄音中 (${state.recognitionLang})... 請說話，再次點擊麥克風以結束`;
      statusText.style.color = "var(--accent-green)";
      startVoiceFFT();
    };

    recognition.onend = () => {
      // 若用戶未主動結束錄音（如僅思考停頓），自動無縫重新啟動錄音
      if (state.isRecording && activeMode === VOICE_INPUT_MODES.WEB_SPEECH) {
        try {
          recognition.lang = state.recognitionLang;
          recognition.start();
          return;
        } catch (e) {
          // Ignored if already started
        }
      }
      state.isRecording = false;
      resetRecordingUI();
      applyModeUI();
      stopVoiceFFT();
    };

    recognition.onerror = (e) => {
      if (e.error === "no-speech") {
        // 靜音超時不視為致命錯誤，若在錄音狀態則由 onend 自動重啟
        return;
      }
      console.error("Speech Recognition Error:", e);
      statusText.textContent = `語音出錯：${e.error === "not-allowed" ? "未授權麥克風" : e.error}`;
      statusText.style.color = "var(--accent-rose)";
      state.isRecording = false;
      resetRecordingUI();
      stopVoiceFFT();
    };

    recognition.onresult = (event) => {
      let currentInterim = "";
      let currentFinal = "";
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        const result = event.results[i];
        if (result.isFinal) {
          currentFinal += result[0].transcript;
        } else {
          currentInterim += result[0].transcript;
        }
      }
      if (currentFinal) {
        finalAccumulated += currentFinal;
      }
      if (inputEl) {
        inputEl.value = (finalAccumulated + currentInterim).trim();
      }

      statusText.textContent = `🎙️ 正在連續錄音中... (已捕捉語句)`;
      statusText.style.color = "var(--accent-green)";

      const speechToText = finalAccumulated + currentInterim;
      const simplifiedChars = /[这个么们来对说让还为没什从]/;
      if (simplifiedChars.test(speechToText) && state.recognitionLang !== "zh-CN") {
        statusText.textContent = `⚠️ 辨識結果疑似為普通話，建議切換至 yue-Hant-HK 或「Gemini 原生音訊」`;
        statusText.style.color = "var(--accent-amber)";
      }
    };
  }

  applyModeUI();
}

export function startVoiceFFT(existingStream = null) {
  const canvas = document.getElementById("voice-fft-canvas");
  const staticBars = document.getElementById("rp-static-wave-bars");
  if (!canvas) return;

  // Setup Canvas dimensions
  canvas.width = 180;
  canvas.height = 30;

  // Toggle visibility
  canvas.style.display = "block";
  if (staticBars) staticBars.style.display = "none";

  const ownsStream = !existingStream;
  const streamPromise = existingStream
    ? Promise.resolve(existingStream)
    : navigator.mediaDevices.getUserMedia({ audio: true, video: false });

  streamPromise
    .then(stream => {
      if (!state.isRecording) {
        if (ownsStream) releaseAudioStream(stream);
        return;
      }

      state.audioStream = stream;
      state.fftOwnsStream = ownsStream;

      // Initialize AudioContext if not active
      AudioSynth.initContext();
      const ctx = AudioSynth.ctx;
      if (!ctx || typeof ctx.createMediaStreamSource !== "function") {
        canvas.style.display = "none";
        if (staticBars) staticBars.style.display = "flex";
        return;
      }

      state.audioSource = ctx.createMediaStreamSource(stream);
      state.audioAnalyser = ctx.createAnalyser();
      state.audioAnalyser.fftSize = 256;

      state.audioSource.connect(state.audioAnalyser);

      const bufferLength = state.audioAnalyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);
      const canvasCtx = canvas.getContext("2d");

      function draw() {
        if (!state.isRecording || !state.audioAnalyser) return;
        state.fftAnimationId = requestAnimationFrame(draw);

        state.audioAnalyser.getByteFrequencyData(dataArray);

        const isLightTheme = document.documentElement.getAttribute("data-theme") === "light";
        canvasCtx.fillStyle = isLightTheme ? "rgba(241, 245, 249, 0.7)" : "rgba(10, 12, 18, 0.45)";
        canvasCtx.fillRect(0, 0, canvas.width, canvas.height);

        const barWidth = (canvas.width / bufferLength) * 1.5;
        let barHeight;
        let x = 0;

        for (let i = 0; i < bufferLength; i++) {
          barHeight = dataArray[i] / 8; // scaled

          // Glowing cyan to purple spectrum based on frequency index
          const hue = (i / bufferLength) * 120 + 180;
          canvasCtx.fillStyle = `hsla(${hue}, 100%, 60%, 0.95)`;

          canvasCtx.fillRect(x, canvas.height - barHeight, barWidth - 1.5, barHeight);

          // Micro top-glow tip
          canvasCtx.fillStyle = "#ffffff";
          canvasCtx.fillRect(x, canvas.height - barHeight - 1, barWidth - 1.5, 1);

          x += barWidth;
        }
      }

      draw();
    })
    .catch(err => {
      console.warn("Speech FFT capture rejected or unsupported:", err);
      canvas.style.display = "none";
      if (staticBars) staticBars.style.display = "flex";
    });
}

export function stopVoiceFFT() {
  if (state.fftAnimationId) {
    cancelAnimationFrame(state.fftAnimationId);
    state.fftAnimationId = null;
  }

  if (state.audioStream && state.fftOwnsStream) {
    releaseAudioStream(state.audioStream);
    state.audioStream = null;
  }
  state.fftOwnsStream = false;

  if (state.audioSource) {
    try { state.audioSource.disconnect(); } catch (e) {}
    state.audioSource = null;
  }

  if (state.audioAnalyser) {
    try { state.audioAnalyser.disconnect(); } catch (e) {}
    state.audioAnalyser = null;
  }

  const canvas = document.getElementById("voice-fft-canvas");
  const staticBars = document.getElementById("rp-static-wave-bars");
  if (canvas) {
    canvas.style.display = "none";
    const canvasCtx = canvas.getContext("2d");
    canvasCtx.clearRect(0, 0, canvas.width, canvas.height);
  }
  if (staticBars) {
    staticBars.style.display = "flex";
  }
}

// ==========================================================================
// Phase 6: Clinical SOAP Suggestions Drawer Control
// ==========================================================================
