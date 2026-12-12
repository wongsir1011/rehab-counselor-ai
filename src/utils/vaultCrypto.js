// RehabCounselor AI - Phase 3 Item 5: Web Crypto Encrypted Vault Backup (AES-256-GCM + PBKDF2)
// Zero external imports so it remains a pure leaf utility in the DAG.

export const ENCRYPTED_VAULT_FORMAT = "rehab-counselor-encrypted-vault";
export const ENCRYPTED_VAULT_VERSION = 1;
export const DEFAULT_PBKDF2_ITERATIONS = 250000;
export const MIN_PBKDF2_ITERATIONS = 10000;
export const MAX_PBKDF2_ITERATIONS = 2000000;
export const MIN_PASSPHRASE_LENGTH = 6;
export const MAX_PASSPHRASE_LENGTH = 128;

export function isWebCryptoAvailable() {
  const c = globalThis.crypto;
  return !!(c && typeof c.getRandomValues === "function" && c.subtle && typeof c.subtle.importKey === "function");
}

export function validatePassphrase(passphrase) {
  if (typeof passphrase !== "string" || !passphrase) {
    return { ok: false, message: "請輸入備份密碼。" };
  }
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
    return { ok: false, message: `密碼長度需至少 ${MIN_PASSPHRASE_LENGTH} 個字元。` };
  }
  if (passphrase.length > MAX_PASSPHRASE_LENGTH) {
    return { ok: false, message: `密碼長度不可超過 ${MAX_PASSPHRASE_LENGTH} 個字元。` };
  }
  return { ok: true, message: "" };
}

function uint8ToBase64(bytes) {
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

function base64ToUint8(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function isEncryptedVaultEnvelope(input) {
  let obj = input;
  if (typeof input === "string") {
    try {
      obj = JSON.parse(input);
    } catch (e) {
      return false;
    }
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return false;
  return (
    obj.format === ENCRYPTED_VAULT_FORMAT &&
    obj.algorithm === "AES-GCM" &&
    obj.kdf === "PBKDF2" &&
    typeof obj.salt === "string" && obj.salt.length > 0 &&
    typeof obj.iv === "string" && obj.iv.length > 0 &&
    typeof obj.ciphertext === "string" && obj.ciphertext.length > 0
  );
}

async function deriveAesGcmKey(passphrase, saltBytes, iterations, usages) {
  const enc = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    "raw",
    enc.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return globalThis.crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: saltBytes,
      iterations,
      hash: "SHA-256"
    },
    baseKey,
    {
      name: "AES-GCM",
      length: 256
    },
    false,
    usages
  );
}

/**
 * Encrypt plaintext backup JSON string into an authenticated AES-256-GCM + PBKDF2 envelope.
 */
export async function encryptBackupJSON(plaintextJson, passphrase, { iterations = DEFAULT_PBKDF2_ITERATIONS } = {}) {
  if (!isWebCryptoAvailable()) {
    throw new Error("此瀏覽器不支援 Web Crypto API，無法建立加密備份（請使用 HTTPS 或現代瀏覽器）。");
  }
  if (typeof plaintextJson !== "string" || !plaintextJson.trim()) {
    throw new Error("備份內容為空，無法加密。");
  }
  const passCheck = validatePassphrase(passphrase);
  if (!passCheck.ok) {
    throw new Error(passCheck.message);
  }

  const safeIterations = Number.isFinite(iterations)
    ? Math.min(MAX_PBKDF2_ITERATIONS, Math.max(MIN_PBKDF2_ITERATIONS, Math.round(iterations)))
    : DEFAULT_PBKDF2_ITERATIONS;

  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesGcmKey(passphrase, salt, safeIterations, ["encrypt"]);

  const encoded = new TextEncoder().encode(plaintextJson);
  const cipherBuffer = await globalThis.crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoded
  );

  const envelope = {
    format: ENCRYPTED_VAULT_FORMAT,
    version: ENCRYPTED_VAULT_VERSION,
    exportedAt: new Date().toISOString(),
    kdf: "PBKDF2",
    hash: "SHA-256",
    iterations: safeIterations,
    algorithm: "AES-GCM",
    keyLength: 256,
    salt: uint8ToBase64(salt),
    iv: uint8ToBase64(iv),
    ciphertext: uint8ToBase64(new Uint8Array(cipherBuffer))
  };

  return JSON.stringify(envelope, null, 2);
}

/**
 * Decrypt an AES-256-GCM + PBKDF2 encrypted vault envelope back to plaintext backup JSON string.
 */
export async function decryptBackupJSON(envelopeText, passphrase) {
  if (!isWebCryptoAvailable()) {
    throw new Error("此瀏覽器不支援 Web Crypto API，無法解密備份檔。");
  }
  const passCheck = validatePassphrase(passphrase);
  if (!passCheck.ok) {
    throw new Error(passCheck.message);
  }

  let envelope;
  try {
    envelope = typeof envelopeText === "string" ? JSON.parse(envelopeText) : envelopeText;
  } catch (e) {
    throw new Error("加密備份檔格式無效，無法解析 JSON。");
  }

  if (!isEncryptedVaultEnvelope(envelope)) {
    throw new Error("此檔案不是有效的 RehabCounselor 加密備份信封。");
  }

  const iterations = Number(envelope.iterations);
  if (!Number.isFinite(iterations) || iterations < MIN_PBKDF2_ITERATIONS || iterations > MAX_PBKDF2_ITERATIONS) {
    throw new Error("加密備份參數異常（iterations 超出安全允許範圍）。");
  }

  let saltBytes;
  let ivBytes;
  let cipherBytes;
  try {
    saltBytes = base64ToUint8(envelope.salt);
    ivBytes = base64ToUint8(envelope.iv);
    cipherBytes = base64ToUint8(envelope.ciphertext);
  } catch (e) {
    throw new Error("加密備份檔資料損毀（Base64 解碼失敗）。");
  }

  try {
    const key = await deriveAesGcmKey(passphrase, saltBytes, iterations, ["decrypt"]);
    const plainBuffer = await globalThis.crypto.subtle.decrypt(
      { name: "AES-GCM", iv: ivBytes },
      key,
      cipherBytes
    );
    return new TextDecoder().decode(plainBuffer);
  } catch (e) {
    const err = new Error("解密失敗：密碼不正確或加密備份檔已遭竄改。");
    err.code = "WRONG_PASSPHRASE";
    throw err;
  }
}
