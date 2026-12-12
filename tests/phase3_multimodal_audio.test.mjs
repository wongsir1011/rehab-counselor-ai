// RehabCounselor AI - Phase 3 Item 1: Gemini Native Multimodal Audio Tests
import test from "node:test";
import assert from "node:assert/strict";

// Ensure minimal localStorage polyfill exists before importing modules
if (typeof globalThis.localStorage === "undefined") {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(String(k), String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear()
  };
}

const {
  VOICE_INPUT_MODES,
  MAX_AUDIO_BYTES,
  normalizeVoiceInputMode,
  resolveEffectiveVoiceInputMode,
  pickSupportedAudioMimeType,
  normalizeAudioMimeType,
  validateAudioPayload,
  arrayBufferToBase64,
  formatAudioDuration,
  sanitizeVocalFeedback,
  renderVocalFeedbackCardHTML
} = await import("../src/core/multimodalAudio.js");

const { sanitizeSessionRecord } = await import("../src/utils/sanitize.js");
const { buildSessionReportMarkdown, buildSessionReportHTML } = await import("../src/utils/exportReport.js");
const { generateClientReplyFromAudio, getDailyUsage, setDailyCap } = await import("../src/services/geminiService.js");

test("Phase 3: voice input mode normalization and honest capability gating", () => {
  assert.equal(normalizeVoiceInputMode("gemini-audio"), VOICE_INPUT_MODES.GEMINI_AUDIO);
  assert.equal(normalizeVoiceInputMode("unexpected"), VOICE_INPUT_MODES.WEB_SPEECH);
  assert.equal(normalizeVoiceInputMode(null), VOICE_INPUT_MODES.WEB_SPEECH);

  // Never enables gemini-audio without API key
  const noKey = resolveEffectiveVoiceInputMode({
    preferredMode: "gemini-audio",
    hasApiKey: false,
    hasMediaRecorder: true,
    hasWebSpeech: true
  });
  assert.equal(noKey.effectiveMode, VOICE_INPUT_MODES.WEB_SPEECH);
  assert.match(noKey.fallbackReason, /金鑰/);

  // Never enables gemini-audio without MediaRecorder
  const noRecorder = resolveEffectiveVoiceInputMode({
    preferredMode: "gemini-audio",
    hasApiKey: true,
    hasMediaRecorder: false,
    hasWebSpeech: true
  });
  assert.equal(noRecorder.effectiveMode, VOICE_INPUT_MODES.WEB_SPEECH);
  assert.match(noRecorder.fallbackReason, /MediaRecorder/);

  // Enables gemini-audio cleanly when both key and MediaRecorder exist
  const ready = resolveEffectiveVoiceInputMode({
    preferredMode: "gemini-audio",
    hasApiKey: true,
    hasMediaRecorder: true,
    hasWebSpeech: false
  });
  assert.equal(ready.effectiveMode, VOICE_INPUT_MODES.GEMINI_AUDIO);
  assert.equal(ready.fallbackReason, "");
});

test("Phase 3: MIME picking, normalization, payload validation and duration formatting", () => {
  const chromePicked = pickSupportedAudioMimeType((m) => m === "audio/webm;codecs=opus" || m === "audio/webm");
  assert.equal(chromePicked, "audio/webm;codecs=opus");

  const safariPicked = pickSupportedAudioMimeType((m) => m === "audio/mp4");
  assert.equal(safariPicked, "audio/mp4");

  assert.equal(pickSupportedAudioMimeType(() => false), "");

  assert.equal(normalizeAudioMimeType("audio/webm;codecs=opus"), "audio/webm");
  assert.equal(normalizeAudioMimeType("audio/x-m4a"), "audio/mp4");
  assert.equal(normalizeAudioMimeType("audio/mp3"), "audio/mpeg");
  assert.equal(normalizeAudioMimeType("text/plain", null), null);

  assert.equal(validateAudioPayload({ byteLength: 500, durationMs: 250, mimeType: "audio/webm" }).code, "AUDIO_TOO_SHORT");
  assert.equal(validateAudioPayload({ byteLength: 64, durationMs: 1200, mimeType: "audio/webm" }).code, "AUDIO_EMPTY");
  assert.equal(validateAudioPayload({ byteLength: MAX_AUDIO_BYTES + 1, durationMs: 5000, mimeType: "audio/webm" }).code, "AUDIO_TOO_LARGE");
  assert.equal(validateAudioPayload({ byteLength: 1024, durationMs: 1200, mimeType: "application/pdf" }).code, "AUDIO_UNSUPPORTED_MIME");

  const ok = validateAudioPayload({ byteLength: 2048, durationMs: 2400, mimeType: "audio/webm;codecs=opus" });
  assert.equal(ok.ok, true);
  assert.equal(ok.mimeType, "audio/webm");

  assert.equal(formatAudioDuration(0), "00:00");
  assert.equal(formatAudioDuration(8400), "00:08");
  assert.equal(formatAudioDuration(60000), "01:00");
});

test("Phase 3: arrayBufferToBase64 encodes large buffers without call-stack overflow", () => {
  const bytes = new Uint8Array(65536);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = i % 251;
  }
  const b64 = arrayBufferToBase64(bytes.buffer);
  const decoded = Buffer.from(b64, "base64");
  assert.equal(decoded.length, bytes.length);
  assert.equal(decoded[0], 0);
  assert.equal(decoded[12345], 12345 % 251);
});

test("Phase 3: sanitizeVocalFeedback, sanitizeSessionRecord & XSS-safe rendering/exports", () => {
  assert.equal(sanitizeVocalFeedback(null), null);
  assert.equal(sanitizeVocalFeedback({}), null);

  const rawVf = {
    tone: "<b>溫和同理</b>",
    pace: "節奏適中\n有留白",
    empathyWarmth: "高度接納",
    observation: "<img src=x onerror=alert(1)>聲音平穩，能給案主思考空間。".repeat(8),
    extraEvil: "drop-me"
  };
  const cleanVf = sanitizeVocalFeedback(rawVf);
  assert.ok(cleanVf);
  assert.equal("extraEvil" in cleanVf, false);
  assert.ok(cleanVf.observation.length <= 260);

  const cardHtml = renderVocalFeedbackCardHTML(rawVf);
  assert.doesNotMatch(cardHtml, /<img|<b\b/i);
  assert.match(cardHtml, /&lt;b&gt;溫和同理&lt;\/b&gt;/);

  const sanitizedSession = sanitizeSessionRecord({
    id: "sess_audio_1",
    caseName: "阿強",
    history: [
      { role: "user", text: "我聽到你壓力好大。", inputMode: "audio", audioDurationSec: 9.4, rawAudioBase64: "MUST_DROP" },
      { role: "model", text: "係呀，好難頂。", coachHint: "同理反映準確。", vocalFeedback: rawVf }
    ],
    report: null
  });
  assert.equal(sanitizedSession.history[0].inputMode, "audio");
  assert.equal(sanitizedSession.history[0].audioDurationSec, 9);
  assert.equal("rawAudioBase64" in sanitizedSession.history[0], false);
  assert.equal(sanitizedSession.history[1].vocalFeedback.empathyWarmth, "高度接納");

  const md = buildSessionReportMarkdown(null, sanitizedSession);
  assert.match(md, /［原音輸入 00:09］/);
  assert.match(md, /\[AI 聲學語氣評核\]/);

  const html = buildSessionReportHTML(null, sanitizedSession);
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(html, /<img\s+src=x/i);
  assert.match(html, /badge-audio">原音 00:09/);
  assert.match(html, /AI 聲學語氣評核/);
});

test("Phase 3: generateClientReplyFromAudio sends single-turn inlineData via x-goog-api-key and enforces strict schema", async () => {
  localStorage.clear();
  setDailyCap(200);

  const mockCase = {
    id: "case_01",
    name: "阿強",
    age: 42,
    gender: "男",
    health_condition: "腰椎間盤突出術後",
    previous_job: "地盤工頭",
    family: "與太太同住",
    welfare: "停工傷病津貼",
    emotional_state: "焦慮無力"
  };

  // Offline without key must fail loudly with OFFLINE_AUDIO_REQUIRES_KEY and zero usage
  await assert.rejects(
    () => generateClientReplyFromAudio("", "gemini-3.5-flash-lite", mockCase, [], { base64: "AAAA", mimeType: "audio/webm" }),
    (err) => err.code === "OFFLINE_AUDIO_REQUIRES_KEY"
  );
  assert.equal(getDailyUsage().used, 0);

  const originalFetch = globalThis.fetch;
  let capturedUrl = "";
  let capturedHeaders = null;
  let capturedBody = null;

  try {
    globalThis.fetch = async (url, init) => {
      capturedUrl = url;
      capturedHeaders = init.headers;
      capturedBody = JSON.parse(init.body);
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      transcript: "強哥，我聽到你腰傷之後對屋企開支好擔心。",
                      vocalFeedback: {
                        tone: "溫和接納",
                        pace: "語速適中，留有停頓",
                        empathyWarmth: "具同理溫度",
                        observation: "聲音沉穩不催促，配合開放式反映有效承接案主不安。"
                      },
                      reply: "係啊，日日望住啲帳單都唔知點算好。",
                      coachHint: "能以柔和語調反映情緒，建議繼續探索佢最看重嘅家庭價值。",
                      icfClues: [{ domain: "personal_factors", text: "看重家庭經濟與照顧責任" }]
                    })
                  }
                ]
              }
            }
          ]
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const res = await generateClientReplyFromAudio(
      "test-secret-key",
      "gemini-3.5-flash-lite",
      mockCase,
      [],
      { base64: "UklGRgAAAABXQVZFZm10IBAAAAABAAEA", mimeType: "audio/webm;codecs=opus" }
    );

    assert.doesNotMatch(capturedUrl, /test-secret-key/);
    assert.equal(capturedHeaders["x-goog-api-key"], "test-secret-key");

    const userParts = capturedBody.contents[capturedBody.contents.length - 1].parts;
    assert.ok(userParts.some((p) => p.inlineData && p.inlineData.mimeType === "audio/webm" && p.inlineData.data.length > 0));
    assert.deepEqual(
      capturedBody.generationConfig.responseSchema.required,
      ["transcript", "vocalFeedback", "reply", "coachHint"]
    );

    assert.equal(res.transcript, "強哥，我聽到你腰傷之後對屋企開支好擔心。");
    assert.equal(res.vocalFeedback.tone, "溫和接納");
    assert.equal(res.reply, "係啊，日日望住啲帳單都唔知點算好。");
    assert.equal(res.icfClues.length, 1);
    assert.equal(getDailyUsage().used, 1);

    // Incomplete payload must fail loudly without fabricating transcript/reply
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ transcript: "", reply: "你好", coachHint: "繼續" }) }] } }]
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );

    await assert.rejects(
      () => generateClientReplyFromAudio(
        "test-secret-key",
        "gemini-3.5-flash-lite",
        mockCase,
        [],
        { base64: "UklGRgAAAABXQVZFZm10IBAAAAABAAEA", mimeType: "audio/webm" }
      ),
      /transcript/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
