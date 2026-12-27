// ============================================================
// lib/common.js — 공통 유틸
//   xAI HTTP 클라이언트 (오류 힌트 포함), 입력 파일 → data URI / file_id,
//   결과 저장 위치, 파일 형식 판별, 비용 표시
//
// 주의: MCP stdio 서버이므로 stdout(console.log)에 아무것도 쓰지 않는다.
// ============================================================

import { readFile, writeFile, mkdir, stat } from "fs/promises";
import { join, isAbsolute, extname, basename } from "path";
import { homedir } from "os";

export const API_BASE = "https://api.x.ai/v1";
export const TICKS_PER_USD = 1e10; // usage.cost_in_usd_ticks 단위 (1 USD = 10^10 ticks)

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const IMAGE_MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };
export const AUDIO_MIME = {
  wav: "audio/wav",
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
  opus: "audio/opus",
  flac: "audio/flac",
  aac: "audio/aac",
  m4a: "audio/mp4",
  mp4: "video/mp4",
  mkv: "video/x-matroska",
};

const MAX_IMAGE_BYTES = 20 * 1024 * 1024; // xAI 이미지 입력 한도 20 MiB

// ------------------------------------------------------------
// 오류 힌트
// ------------------------------------------------------------

export function hintFor(status, text = "", model) {
  if (status === 400 && /moderat|safety|policy|content|nsfw|blocked/i.test(text)) {
    return " Hint: the request may have been blocked by content moderation. Rephrase the prompt (no real people in compromising situations, no explicit content) and retry.";
  }
  if (status === 401) return " Hint: GROK_API_KEY is missing or invalid. Create a key at console.x.ai.";
  if (status === 403) return " Hint: the key's team has no access to this model/endpoint or has run out of prepaid credits. Check console.x.ai (Billing / API Keys).";
  if (status === 404) return ` Hint: model or resource not found${model ? ` ('${model}')` : ""}. Check the model name in grok_prompt_guide topic='overview'.`;
  if (status === 413) return " Hint: the uploaded file is too large.";
  if (status === 429) return " Hint: rate limit reached (Tier 0 limits are low for Imagine: ~300 RPM image, ~480 RPM video). Wait and retry.";
  if (status >= 500) return " Hint: xAI service error. Retry in a minute; check status.x.ai if it persists.";
  return "";
}

// ------------------------------------------------------------
// HTTP 클라이언트
// ------------------------------------------------------------

/**
 * @param {object} o
 * @param {string} o.apiKey
 * @param {Function} [o.fetchImpl]  테스트용 fetch 대체
 * @param {string} [o.baseUrl]
 */
export function createClient({ apiKey, fetchImpl = globalThis.fetch, baseUrl = API_BASE } = {}) {
  async function request(method, path, { json, form, timeoutMs, label = "xAI", raw = false, model } = {}) {
    const headers = { Authorization: `Bearer ${apiKey}` };
    let body;
    if (json !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(json);
    } else if (form) {
      body = form; // FormData — fetch가 boundary를 붙인다
    }
    const ctrl = timeoutMs ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    let res;
    try {
      res = await fetchImpl(`${baseUrl}${path}`, { method, headers, body, signal: ctrl?.signal });
    } catch (e) {
      if (e?.name === "AbortError") throw new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)} s`);
      throw new Error(`${label} network error: ${e?.message || e}`);
    } finally {
      if (timer) clearTimeout(timer);
    }
    if (!res.ok) {
      const t = await res.text().catch(() => "");
      throw new Error(`${label} API error ${res.status}: ${t.slice(0, 1500)}${hintFor(res.status, t, model ?? json?.model)}`);
    }
    if (raw) return res;
    const text = await res.text();
    if (!text) return {};
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(`${label}: unexpected non-JSON response: ${text.slice(0, 300)}`);
    }
  }

  return {
    request,
    get: (path, o) => request("GET", path, o),
    post: (path, json, o) => request("POST", path, { ...o, json }),
    postForm: (path, form, o) => request("POST", path, { ...o, form }),
    del: (path, o) => request("DELETE", path, o),
    /** 인증 헤더 없이 외부 URL을 내려받는다 (Imagine 결과 URL) */
    async download(url, label = "Download") {
      const res = await fetchImpl(url);
      if (!res.ok) throw new Error(`${label} failed: HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    },
  };
}

// ------------------------------------------------------------
// 경로
// ------------------------------------------------------------

export const isUrl = (s) => typeof s === "string" && /^https?:\/\//i.test(s);
export const isDataUri = (s) => typeof s === "string" && /^data:/i.test(s);
export const isFileId = (s) => typeof s === "string" && /^file[-_][A-Za-z0-9_-]+$/.test(s);

export function expandPath(p, baseDir) {
  if (p === "~") return homedir();
  if (p.startsWith("~/")) return join(homedir(), p.slice(2));
  if (isAbsolute(p)) return p;
  return join(baseDir, p.replace(/^\.\//, ""));
}

async function statFile(path, what) {
  try {
    const s = await stat(path);
    if (!s.isFile()) throw new Error("not a file");
    return s;
  } catch {
    throw new Error(`${what} not found: ${path}. Use an absolute path (or ~/...), an https URL, or a Files API file_id.`);
  }
}

export async function resolveOutputDir(dir, fallback, baseDir) {
  const target = dir ? expandPath(dir, baseDir) : fallback;
  await mkdir(target, { recursive: true });
  return target;
}

export function stamp(now = () => new Date()) {
  return now().toISOString().replace(/[:.]/g, "-");
}

// ------------------------------------------------------------
// 입력 변환
// ------------------------------------------------------------

/**
 * 이미지 입력(로컬 경로 / URL / data URI / file_id) → { url } 또는 { file_id }
 */
export async function imageRef(src, { baseDir, what = "Image" } = {}) {
  if (!src || typeof src !== "string") throw new Error(`${what}: expected a path, https URL, data URI or file_id`);
  if (isUrl(src) || isDataUri(src)) return { url: src };
  if (isFileId(src)) return { file_id: src };
  const path = expandPath(src, baseDir);
  const s = await statFile(path, what);
  const ext = extname(path).slice(1).toLowerCase();
  const mime = IMAGE_MIME[ext];
  if (!mime) throw new Error(`${what}: unsupported format '.${ext}' (use png, jpg, jpeg or webp): ${path}`);
  if (s.size > MAX_IMAGE_BYTES) throw new Error(`${what}: ${path} is ${(s.size / 1048576).toFixed(1)} MB; the limit is 20 MB`);
  const b64 = (await readFile(path)).toString("base64");
  return { url: `data:${mime};base64,${b64}` };
}

/** 입력 경로를 사람이 읽을 이름으로 (data URI는 줄여서) */
export function describeSource(src) {
  if (isDataUri(src)) return `data URI (${Math.round(src.length / 1024)} KB)`;
  if (isUrl(src)) return src.length > 120 ? `${src.slice(0, 117)}...` : src;
  return src;
}

/**
 * 로컬 파일을 Files API로 올리고 file_id를 돌려준다.
 * 영상 편집·연장처럼 큰 입력은 data URI 대신 이 방식을 쓴다.
 */
export async function uploadFile(client, src, { baseDir, what = "File", allowedExt, mime } = {}) {
  const path = expandPath(src, baseDir);
  await statFile(path, what);
  const ext = extname(path).slice(1).toLowerCase();
  if (allowedExt && !allowedExt.includes(ext)) {
    throw new Error(`${what}: unsupported format '.${ext}' (allowed: ${allowedExt.join(", ")}): ${path}`);
  }
  const buf = await readFile(path);
  const form = new FormData();
  form.append("purpose", "assistants");
  form.append("file", new Blob([buf], { type: mime || AUDIO_MIME[ext] || "application/octet-stream" }), basename(path));
  const res = await client.postForm("/files", form, { label: "Files upload", timeoutMs: 300000 });
  if (!res.id) throw new Error("Files upload: response has no id");
  return { fileId: res.id, path, buffer: buf };
}

// ------------------------------------------------------------
// 형식 판별
// ------------------------------------------------------------

export function sniffImageExt(buf) {
  if (!buf || buf.length < 12) return "jpg";
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "png";
  if (buf[0] === 0xff && buf[1] === 0xd8) return "jpg";
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "webp";
  return "jpg";
}

/** MP4/MOV의 mvhd 박스에서 길이(초)를 읽는다. 못 읽으면 null */
export function probeMp4Duration(buf) {
  if (!buf) return null;
  const idx = buf.indexOf("mvhd", 0, "ascii");
  if (idx < 4) return null;
  const v = idx + 4; // version(1) + flags(3)
  if (v + 4 > buf.length) return null;
  const version = buf[v];
  try {
    if (version === 1) {
      const timescale = buf.readUInt32BE(v + 4 + 16);
      const duration = Number(buf.readBigUInt64BE(v + 4 + 20));
      return timescale ? duration / timescale : null;
    }
    const timescale = buf.readUInt32BE(v + 4 + 8);
    const duration = buf.readUInt32BE(v + 4 + 12);
    return timescale ? duration / timescale : null;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------
// 표시
// ------------------------------------------------------------

export function usd(ticks) {
  if (ticks === undefined || ticks === null || Number.isNaN(Number(ticks))) return null;
  const v = Number(ticks) / TICKS_PER_USD;
  return v < 1 ? `$${v.toFixed(4)}` : `$${v.toFixed(3)}`;
}

export const fmtInt = (n) => (typeof n === "number" ? n.toLocaleString("en-US") : String(n));

export async function saveBuffer(dir, filename, buf) {
  const path = join(dir, filename);
  await writeFile(path, buf);
  return path;
}

export function requireString(v, name) {
  if (typeof v !== "string" || !v.trim()) throw new Error(`'${name}' is required`);
  return v;
}

export function oneOf(v, list, name) {
  if (v === undefined || v === null) return v;
  if (!list.includes(v)) throw new Error(`'${name}' must be one of: ${list.join(", ")} (got '${v}')`);
  return v;
}

export function intIn(v, min, max, name) {
  if (v === undefined || v === null) return v;
  const n = Number(v);
  if (!Number.isFinite(n) || Math.round(n) !== n || n < min || n > max) {
    throw new Error(`'${name}' must be an integer from ${min} to ${max} (got ${v})`);
  }
  return n;
}
