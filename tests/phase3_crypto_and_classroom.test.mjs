// RehabCounselor AI - Phase 3 Items 5 & 6: Web Crypto Encrypted Vault & Classroom Tools Tests
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const {
  ENCRYPTED_VAULT_FORMAT,
  isWebCryptoAvailable,
  validatePassphrase,
  isEncryptedVaultEnvelope,
  encryptBackupJSON,
  decryptBackupJSON
} = await import("../src/utils/vaultCrypto.js");

const {
  DEFAULT_DISCUSSION_PRESETS,
  formatCountdown,
  createDiscussionTimerState,
  tickDiscussionTimer,
  resolveFacilitatorAnswerState
} = await import("../src/core/classroomTools.js");

test("Phase 3 Item 5: validatePassphrase enforces bounds cleanly", () => {
  assert.equal(isWebCryptoAvailable(), true);
  assert.equal(validatePassphrase("").ok, false);
  assert.equal(validatePassphrase("12345").ok, false);
  assert.equal(validatePassphrase("a".repeat(129)).ok, false);
  assert.equal(validatePassphrase("RehabSafe2026").ok, true);
});

test("Phase 3 Item 5: AES-256-GCM + PBKDF2 round-trip encryption, uniqueness, tamper & wrong-passphrase protection", async () => {
  const sampleBackup = JSON.stringify({
    app: "RehabCounselor AI",
    version: "2.2.0",
    sessions: [{ id: "s_1", caseName: "機密個案陳生", history: [{ role: "user", text: "你好陳生" }] }],
    customCases: [],
    practiceAttempts: []
  });

  // Using 15000 iterations inside unit test keeps runtime fast while exercising full PBKDF2 + AES-GCM path
  const enc1 = await encryptBackupJSON(sampleBackup, "StrongPass!99", { iterations: 15000 });
  const enc2 = await encryptBackupJSON(sampleBackup, "StrongPass!99", { iterations: 15000 });

  assert.equal(isEncryptedVaultEnvelope(enc1), true);
  assert.equal(isEncryptedVaultEnvelope(sampleBackup), false);

  const parsed1 = JSON.parse(enc1);
  const parsed2 = JSON.parse(enc2);
  assert.equal(parsed1.format, ENCRYPTED_VAULT_FORMAT);
  assert.equal(parsed1.algorithm, "AES-GCM");
  assert.equal(parsed1.kdf, "PBKDF2");
  assert.notEqual(parsed1.salt, parsed2.salt);
  assert.notEqual(parsed1.iv, parsed2.iv);
  assert.notEqual(parsed1.ciphertext, parsed2.ciphertext);
  assert.doesNotMatch(enc1, /機密個案陳生/);

  const decrypted = await decryptBackupJSON(enc1, "StrongPass!99");
  assert.equal(decrypted, sampleBackup);

  // Wrong passphrase fails with WRONG_PASSPHRASE
  await assert.rejects(
    () => decryptBackupJSON(enc1, "WrongPass!00"),
    (err) => err.code === "WRONG_PASSPHRASE"
  );

  // Tampered ciphertext fails integrity tag verification
  const tampered = { ...parsed1, ciphertext: "AA" + parsed1.ciphertext.slice(2) };
  await assert.rejects(
    () => decryptBackupJSON(JSON.stringify(tampered), "StrongPass!99"),
    (err) => err.code === "WRONG_PASSPHRASE"
  );

  // Rejects abusive PBKDF2 iteration count
  const dosEnvelope = { ...parsed1, iterations: 99999999 };
  await assert.rejects(
    () => decryptBackupJSON(JSON.stringify(dosEnvelope), "StrongPass!99"),
    /iterations/
  );
});

test("Phase 3 Item 6: classroom timer state machine & facilitator answer-reveal logic", () => {
  assert.deepEqual(DEFAULT_DISCUSSION_PRESETS, [60, 180, 300]);
  assert.equal(formatCountdown(-5), "00:00");
  assert.equal(formatCountdown(65), "01:05");
  assert.equal(formatCountdown(180), "03:00");

  let timer = createDiscussionTimerState(2);
  assert.equal(timer.remainingSec, 2);
  assert.equal(timer.running, false);

  // Not running -> tick is no-op
  assert.equal(tickDiscussionTimer(timer).remainingSec, 2);

  timer = { ...timer, running: true };
  timer = tickDiscussionTimer(timer);
  assert.equal(timer.remainingSec, 1);
  assert.equal(timer.running, true);
  assert.equal(timer.finished, false);

  timer = tickDiscussionTimer(timer);
  assert.equal(timer.remainingSec, 0);
  assert.equal(timer.running, false);
  assert.equal(timer.finished, true);

  // Hide-answers mode keeps answer & explanation concealed after selection until revealed
  const hiddenSelected = resolveFacilitatorAnswerState({ hideAnswersMode: true, selectedIdx: 1, revealed: false });
  assert.equal(hiddenSelected.showCorrectHighlight, false);
  assert.equal(hiddenSelected.showExplanation, false);
  assert.equal(hiddenSelected.showRevealButton, true);
  assert.equal(hiddenSelected.selectionRecordedOnly, true);

  const revealedState = resolveFacilitatorAnswerState({ hideAnswersMode: true, selectedIdx: 1, revealed: true });
  assert.equal(revealedState.showCorrectHighlight, true);
  assert.equal(revealedState.showExplanation, true);
  assert.equal(revealedState.showRevealButton, false);

  const immediateMode = resolveFacilitatorAnswerState({ hideAnswersMode: false, selectedIdx: 0, revealed: false });
  assert.equal(immediateMode.showCorrectHighlight, true);
  assert.equal(immediateMode.showExplanation, true);
  assert.equal(immediateMode.showRevealButton, false);
});

test("Phase 3 Item 6: index.css provides tablet landscape split-pane & mobile single-column rules", () => {
  const css = fs.readFileSync(path.join(ROOT, "index.css"), "utf8");
  assert.match(css, /@media\s*\(max-width:\s*1180px\)\s*and\s*\(min-width:\s*769px\)/);
  assert.match(css, /100dvh/);
  assert.match(css, /\.co-projector-fullscreen-mode/);
});
