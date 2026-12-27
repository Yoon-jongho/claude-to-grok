// ============================================================
// lib/imagine.js — Grok Imagine 이미지·영상 도구
//
//   generate_image   grok-imagine-image-2.0 — 텍스트 → 이미지 (1~10장, 1k/2k, quality low/medium)
//   edit_image       grok-imagine-image-2.0 — 원본 1~5장 편집·합성
//   generate_video   grok-imagine-video-1.5 / 1.5-lite — 텍스트·이미지·레퍼런스·첫/끝 프레임·키프레임 → 영상(+오디오)
//   image_to_video   generate_video의 이미지→영상 단축형 (구버전 호환)
//   edit_video       grok-imagine-video — 기존 영상(≤8.7초) 수정
//   extend_video     grok-imagine-video — 기존 영상 뒤에 2~10초 이어 붙이기
//   get_video        request_id로 상태 확인·내려받기 (대기 시간이 길 때)
//
// 결과 URL은 임시라서 받는 즉시 로컬에 저장한다 (generated_images / generated_videos).
// grok-imagine-image-quality는 2026-11-02 은퇴 → 2.0 + quality로 대체 (xAI 마이그레이션 공지).
// ============================================================

import { join } from "path";
import {
  imageRef,
  uploadFile,
  describeSource,
  isUrl,
  isDataUri,
  isFileId,
  expandPath,
  resolveOutputDir,
  saveBuffer,
  sniffImageExt,
  probeMp4Duration,
  stamp,
  sleep,
  usd,
  requireString,
  oneOf,
  intIn,
} from "./common.js";

export const IMAGE_MODELS = ["grok-imagine-image-2.0", "grok-imagine-image"];
export const IMAGE_ASPECTS = [
  "auto", "1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "2:1", "1:2",
  "19.5:9", "9:19.5", "20:9", "9:20", "21:9", "5:2",
];
export const IMAGE_RESOLUTIONS = ["1k", "2k"];
export const IMAGE_QUALITIES = ["low", "medium", "auto"];

// 이미지 가격 (USD/장, 2026-10 pricing 페이지)
const IMAGE_PRICE = {
  "grok-imagine-image-2.0": { low: { "1k": 0.04, "2k": 0.06 }, medium: { "1k": 0.06, "2k": 0.08 } },
  "grok-imagine-image": { any: 0.02 },
};

export const VIDEO_MODELS = {
  "grok-imagine-video-1.5": { price: { "480p": 0.08, "720p": 0.14, "1080p": 0.25 }, advanced: true },
  "grok-imagine-video-1.5-lite": { price: { "480p": 0.02, "720p": 0.03, "1080p": 0.14 }, advanced: false },
};
export const VIDEO_EDIT_MODEL = "grok-imagine-video";
const VIDEO_EDIT_PRICE = { "480p": 0.05, "720p": 0.07 };
export const VIDEO_ASPECTS = ["1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "21:9", "5:2"];
export const VIDEO_RESOLUTIONS = ["480p", "720p", "1080p"];
export const DEFAULT_VIDEO_MODEL = "grok-imagine-video-1.5";

// ------------------------------------------------------------
// 이미지 요청 (순수 함수)
// ------------------------------------------------------------

export function buildImageRequest(args = {}) {
  requireString(args.prompt, "prompt");
  const model = oneOf(args.model ?? IMAGE_MODELS[0], IMAGE_MODELS, "model");
  const body = { model, prompt: args.prompt, n: intIn(args.n ?? 1, 1, 10, "n"), response_format: "b64_json" };
  if (args.aspect_ratio) body.aspect_ratio = oneOf(args.aspect_ratio, IMAGE_ASPECTS, "aspect_ratio");
  if (args.resolution) body.resolution = oneOf(args.resolution, IMAGE_RESOLUTIONS, "resolution");
  if (args.quality) {
    oneOf(args.quality, IMAGE_QUALITIES, "quality");
    if (model !== "grok-imagine-image-2.0") throw new Error("'quality' is only supported by grok-imagine-image-2.0");
    body.quality = args.quality;
  }
  return body;
}

export function buildImageEditRequest(args = {}, refs = []) {
  requireString(args.prompt, "prompt");
  if (!refs.length) throw new Error("'images' needs 1-5 source images");
  if (refs.length > 5) throw new Error(`'images' accepts at most 5 source images (got ${refs.length})`);
  const model = oneOf(args.model ?? IMAGE_MODELS[0], IMAGE_MODELS, "model");
  const body = { model, prompt: args.prompt, response_format: "b64_json" };
  const shape = (r) => (r.file_id ? { file_id: r.file_id } : { type: "image_url", url: r.url });
  if (refs.length === 1) body.image = shape(refs[0]);
  else body.images = refs.map(shape);
  if (args.aspect_ratio) body.aspect_ratio = oneOf(args.aspect_ratio, IMAGE_ASPECTS, "aspect_ratio");
  if (args.resolution) body.resolution = oneOf(args.resolution, IMAGE_RESOLUTIONS, "resolution");
  if (args.quality) {
    oneOf(args.quality, IMAGE_QUALITIES, "quality");
    if (model !== "grok-imagine-image-2.0") throw new Error("'quality' is only supported by grok-imagine-image-2.0");
    body.quality = args.quality;
  }
  return body;
}

export function estimateImageCost(body, { edit = false } = {}) {
  const p = IMAGE_PRICE[body.model];
  if (!p) return null;
  const n = body.n ?? 1;
  if (p.any) return p.any * n;
  const q = body.quality === "medium" ? "medium" : body.quality === "low" ? "low" : edit ? "medium" : "low"; // auto: 생성 low, 편집 medium
  return p[q][body.resolution || "1k"] * n;
}

// ------------------------------------------------------------
// 영상 요청 (순수 함수)
// ------------------------------------------------------------

/**
 * @param {object} args 도구 인자
 * @param {object} refs imageRef()로 바꾼 입력 { image, last_frame, keyframes:[{ref,timestamp_s}], reference_images:[ref] }
 */
export function buildVideoRequest(args = {}, refs = {}) {
  const model = oneOf(args.model ?? DEFAULT_VIDEO_MODEL, Object.keys(VIDEO_MODELS), "model");
  const spec = VIDEO_MODELS[model];
  const duration = intIn(args.duration ?? 8, 1, 15, "duration");
  const resolution = oneOf(args.resolution ?? "720p", VIDEO_RESOLUTIONS, "resolution");

  const refImages = refs.reference_images || [];
  const voices = (args.reference_voices || []).map((v) => String(v).trim()).filter(Boolean);
  const keyframes = refs.keyframes || [];
  const hasPins = Boolean(refs.last_frame) || keyframes.length > 0;
  const referenceMode = refImages.length > 0 || voices.length > 0;

  if (!spec.advanced && (referenceMode || hasPins)) {
    throw new Error(
      `${model} supports text-to-video and image-to-video only. Use grok-imagine-video-1.5 for reference_images, reference_voices, last_frame or keyframes.`
    );
  }
  if (refImages.length > 14) throw new Error(`'reference_images' accepts at most 14 images (got ${refImages.length})`);
  if (voices.length > 3) throw new Error(`'reference_voices' accepts at most 3 voices (got ${voices.length})`);
  if (keyframes.length > 4) throw new Error(`'keyframes' accepts at most 4 entries (got ${keyframes.length})`);
  if ((referenceMode || hasPins) && resolution === "1080p") {
    throw new Error("Reference-to-video and pinned frames go up to 720p. Use resolution '720p' or '480p'.");
  }
  const slots = new Set();
  for (const k of keyframes) {
    const t = Number(k.timestamp_s);
    if (!Number.isFinite(t) || t <= 0 || t >= duration) {
      throw new Error(`keyframes timestamp_s must be > 0 and < duration (${duration}); got ${k.timestamp_s}`);
    }
    const slot = Math.round(t * 3); // 1/3초 격자
    if (slots.has(slot)) throw new Error(`keyframes at ${t}s collide on the 1/3-second grid; keep them at least 0.34 s apart`);
    slots.add(slot);
  }

  const hasVisualInput = Boolean(refs.image) || referenceMode || hasPins;
  if (!hasVisualInput) requireString(args.prompt, "prompt");

  const body = { model, duration, resolution };
  if (args.prompt) body.prompt = args.prompt;
  if (args.aspect_ratio) body.aspect_ratio = oneOf(args.aspect_ratio, VIDEO_ASPECTS, "aspect_ratio");
  else if (!refs.image) body.aspect_ratio = "16:9";
  if (args.generate_audio === false) body.generate_audio = false;
  if (refs.image) body.image = refs.image;
  if (refs.last_frame) body.last_frame = refs.last_frame;
  if (keyframes.length) body.keyframes = keyframes.map((k) => ({ image: k.ref, timestamp_s: Number(k.timestamp_s) }));
  if (refImages.length) body.reference_images = refImages;
  if (voices.length) body.reference_audios = voices.map((voice_id) => ({ voice_id }));
  return body;
}

/** 프롬프트에 <IMAGE_n>/<AUDIO_n> 태그가 빠졌을 때 알려 줄 문구 */
export function videoPromptWarnings(body) {
  const w = [];
  const prompt = body.prompt || "";
  const nRefs = body.reference_images?.length || 0;
  if (nRefs && !/<IMAGE_\d+>/.test(prompt)) {
    const first = body.image ? 1 : 0;
    w.push(
      `Tip: refer to reference images in the prompt as <IMAGE_${first}>…<IMAGE_${first + nRefs - 1}>` +
        (body.image ? " (the pinned first frame is <IMAGE_0>)." : ".")
    );
  }
  if (body.reference_audios?.length && !/<AUDIO_\d+>/.test(prompt)) {
    w.push(`Tip: assign voices with <AUDIO_0>…<AUDIO_${body.reference_audios.length - 1}>, e.g. "speaking with the voice from <AUDIO_0>".`);
  }
  if (body.image && body.aspect_ratio) w.push("Note: with a first-frame image the output keeps the image's aspect ratio; aspect_ratio is ignored.");
  return w;
}

export function estimateVideoCost(body) {
  const p = VIDEO_MODELS[body.model]?.price || (body.model === VIDEO_EDIT_MODEL ? VIDEO_EDIT_PRICE : null);
  if (!p || !body.duration || !p[body.resolution]) return null;
  return p[body.resolution] * body.duration;
}

export function videoMode(body) {
  if (body.reference_images || body.reference_audios) return "reference-to-video";
  if (body.keyframes) return "keyframes";
  if (body.last_frame) return body.image ? "first+last frame" : "last frame";
  if (body.image) return "image-to-video";
  return "text-to-video";
}

// ------------------------------------------------------------
// 핸들러
// ------------------------------------------------------------

export function createImagineHandlers({
  client,
  baseDir,
  now = () => new Date(),
  pollIntervalMs = 5000,
  videoTimeoutMs = 600000,
}) {
  const imagesDir = join(baseDir, "generated_images");
  const videosDir = join(baseDir, "generated_videos");

  async function saveImages(data, prefix, outputDir) {
    const dir = await resolveOutputDir(outputDir, imagesDir, baseDir);
    const ts = stamp(now);
    const saved = [];
    for (let i = 0; i < data.length; i++) {
      const d = data[i];
      try {
        let buf;
        if (d.b64_json) buf = Buffer.from(d.b64_json, "base64");
        else if (d.url) buf = await client.download(d.url, "Image download");
        else throw new Error("no image data in response");
        const ext = sniffImageExt(buf);
        const path = await saveBuffer(dir, `${prefix}_${ts}_${i + 1}.${ext}`, buf);
        saved.push({ path, moderated: d.respect_moderation === false });
      } catch (e) {
        saved.push({ error: e.message, url: d.url });
      }
    }
    return saved;
  }

  function imageResultText(title, body, saved, resp, extra = [], { edit = false } = {}) {
    const lines = [`[${title} | ${body.model}]`, ""];
    lines.push(`Prompt: ${body.prompt}`);
    const settings = [];
    if (body.n) settings.push(`n=${body.n}`);
    if (body.aspect_ratio) settings.push(`aspect ${body.aspect_ratio}`);
    settings.push(`resolution ${body.resolution || "1k"}`);
    if (body.model === "grok-imagine-image-2.0") settings.push(`quality ${body.quality || "auto"}`);
    lines.push(`Settings: ${settings.join(" | ")}`, ...extra, "", "Saved:");
    saved.forEach((s, i) => {
      if (s.path) lines.push(`${i + 1}. ${s.path}${s.moderated ? "  ⚠ flagged by moderation (may be blurred)" : ""}`);
      else lines.push(`${i + 1}. failed to save (${s.error})${s.url ? ` — temporary URL: ${s.url}` : ""}`);
    });
    const cost = usd(resp.usage?.cost_in_usd_ticks);
    const est = estimateImageCost(body, { edit });
    if (cost) lines.push("", `Cost: ${cost}`);
    else if (est !== null) lines.push("", `Estimated cost: ~$${est.toFixed(2)}`);
    return lines.join("\n");
  }

  async function generateImage(args = {}) {
    const body = buildImageRequest(args);
    const resp = await client.post("/images/generations", body, { label: "Imagine image", timeoutMs: 300000 });
    const saved = await saveImages(resp.data || [], "grok", args.outputDir);
    return { content: [{ type: "text", text: imageResultText("Grok Image", body, saved, resp) }] };
  }

  async function editImage(args = {}) {
    const sources = args.images ?? args.image_urls ?? (args.image ? [args.image] : []);
    if (!Array.isArray(sources) || !sources.length) throw new Error("'images' needs 1-5 source images (paths, URLs, data URIs or file_ids)");
    const refs = [];
    for (const s of sources) refs.push(await imageRef(s, { baseDir, what: "images[]" }));
    const body = buildImageEditRequest(args, refs);
    const resp = await client.post("/images/edits", body, { label: "Imagine edit", timeoutMs: 300000 });
    const saved = await saveImages(resp.data || [], "grok_edit", args.outputDir);
    const extra = [`Sources (${sources.length}, in order): ${sources.map(describeSource).join(" | ")}`];
    return { content: [{ type: "text", text: imageResultText("Grok Image Edit", body, saved, resp, extra, { edit: true }) }] };
  }

  // ---------- 영상 공통 ----------

  async function pollVideo(requestId, { timeoutMs = videoTimeoutMs } = {}) {
    const start = Date.now();
    for (;;) {
      const r = await client.get(`/videos/${encodeURIComponent(requestId)}`, { label: "Video status", timeoutMs: 60000 });
      if (r.status === "done") return r;
      if (r.status === "failed") {
        const code = r.error?.code ? `${r.error.code}: ` : "";
        throw new Error(`Video generation failed (${code}${r.error?.message || "unknown error"}). request_id=${requestId}`);
      }
      if (r.status === "expired") throw new Error(`Video request expired. request_id=${requestId}`);
      if (Date.now() - start + pollIntervalMs > timeoutMs) {
        const err = new Error(
          `Still rendering after ${Math.round(timeoutMs / 1000)} s. The job keeps running on xAI — call get_video with request_id='${requestId}' in a minute.`
        );
        err.pending = true;
        throw err;
      }
      await sleep(pollIntervalMs);
    }
  }

  async function saveVideo(result, prefix, outputDir, requestId) {
    const url = result.video?.url || result.url;
    if (!url) throw new Error(`Video done but no URL in response. request_id=${requestId}`);
    const dir = await resolveOutputDir(outputDir, videosDir, baseDir);
    try {
      const buf = await client.download(url, "Video download");
      const path = await saveBuffer(dir, `${prefix}_${stamp(now)}.mp4`, buf);
      return { path, url };
    } catch (e) {
      return { url, error: e.message };
    }
  }

  function videoResultText(title, body, result, saved, requestId, extra = []) {
    const lines = [`[${title} | ${result?.model || body.model}]`, ""];
    if (body.prompt) lines.push(`Prompt: ${body.prompt}`);
    const s = [`mode ${videoMode(body)}`];
    if (body.duration) s.push(`${body.duration}s`);
    if (body.resolution) s.push(body.resolution);
    if (body.aspect_ratio) s.push(body.aspect_ratio);
    if (body.generate_audio === false) s.push("silent");
    else if (body.model !== VIDEO_EDIT_MODEL) s.push("audio on");
    lines.push(`Settings: ${s.join(" | ")}`, ...extra);
    if (result?.video?.duration) lines.push(`Output duration: ${result.video.duration}s`);
    if (result?.video?.respect_moderation === false) lines.push("⚠ Flagged by moderation — the clip may be blocked or blurred.");
    lines.push("");
    if (saved?.path) lines.push(`Saved to: ${saved.path}`);
    if (saved?.error) lines.push(`Download failed (${saved.error}).`);
    if (saved?.url) lines.push(`Temporary URL: ${saved.url}`);
    const cost = usd(result?.usage?.cost_in_usd_ticks);
    const est = estimateVideoCost(body);
    if (cost) lines.push(`Cost: ${cost}`);
    else if (est !== null) lines.push(`Estimated cost: ~$${est.toFixed(2)}`);
    lines.push(`request_id: ${requestId}`);
    return lines.join("\n");
  }

  async function runVideoJob(path, body, { title, prefix, args, extra = [], cleanup }) {
    let requestId;
    let stillRunning = args.wait === false;
    try {
      const start = await client.post(path, body, { label: title, timeoutMs: 300000 });
      requestId = start.request_id;
      if (!requestId) throw new Error(`${title}: no request_id in response`);
      if (args.wait === false) {
        const est = estimateVideoCost(body);
        return {
          content: [
            {
              type: "text",
              text: [
                `[${title} | ${body.model}] submitted`,
                "",
                `request_id: ${requestId}`,
                `Mode: ${videoMode(body)}${est !== null ? ` | Estimated cost: ~$${est.toFixed(2)}` : ""}`,
                ...extra,
                "",
                "Call get_video with this request_id to check status and download the clip.",
              ].join("\n"),
            },
          ],
        };
      }
      let result;
      try {
        result = await pollVideo(requestId);
      } catch (e) {
        if (e.pending) stillRunning = true;
        throw e;
      }
      const saved = await saveVideo(result, prefix, args.outputDir, requestId);
      return { content: [{ type: "text", text: videoResultText(title, body, result, saved, requestId, extra) }] };
    } finally {
      // 작업이 아직 도는 중이면(제출만 했거나 대기 시간 초과) 업로드한 원본을 지우지 않는다
      if (cleanup && !stillRunning) await cleanup().catch(() => {});
    }
  }

  async function refOf(src, what) {
    return src ? imageRef(src, { baseDir, what }) : undefined;
  }

  async function generateVideo(args = {}) {
    const refs = {
      image: await refOf(args.image ?? args.image_url, "image"),
      last_frame: await refOf(args.last_frame, "last_frame"),
      keyframes: [],
      reference_images: [],
    };
    for (const k of args.keyframes || []) {
      if (!k || typeof k !== "object") throw new Error("keyframes entries must be {image, timestamp_s}");
      refs.keyframes.push({ ref: await refOf(k.image, "keyframes[].image"), timestamp_s: k.timestamp_s });
    }
    for (const r of args.reference_images || []) refs.reference_images.push(await refOf(r, "reference_images[]"));
    const body = buildVideoRequest(args, refs);
    const extra = videoPromptWarnings(body);
    return runVideoJob("/videos/generations", body, { title: "Grok Video", prefix: "grok_video", args, extra });
  }

  async function imageToVideo(args = {}) {
    if (!(args.image ?? args.image_url)) throw new Error("'image' is required (local path, https URL, data URI or file_id)");
    return generateVideo(args);
  }

  async function videoSource(src, { maxSeconds, minSeconds }) {
    requireString(src, "video");
    if (isUrl(src) || isDataUri(src)) return { ref: { url: src } };
    if (isFileId(src)) return { ref: { file_id: src } };
    const up = await uploadFile(client, src, { baseDir, what: "video", allowedExt: ["mp4"], mime: "video/mp4" });
    const dur = probeMp4Duration(up.buffer);
    if (dur !== null && dur > 0 && dur < 36000) {
      if (maxSeconds && dur > maxSeconds + 0.05) {
        await client.del(`/files/${up.fileId}`, { label: "Files delete" }).catch(() => {});
        throw new Error(`Source video is ${dur.toFixed(2)} s; the limit here is ${maxSeconds} s. Trim it first.`);
      }
      if (minSeconds && dur < minSeconds - 0.05) {
        await client.del(`/files/${up.fileId}`, { label: "Files delete" }).catch(() => {});
        throw new Error(`Source video is ${dur.toFixed(2)} s; it must be at least ${minSeconds} s.`);
      }
    }
    return {
      ref: { file_id: up.fileId },
      seconds: dur,
      cleanup: () => client.del(`/files/${up.fileId}`, { label: "Files delete" }),
      local: expandPath(src, baseDir),
    };
  }

  async function editVideo(args = {}) {
    requireString(args.prompt, "prompt");
    const src = await videoSource(args.video, { maxSeconds: 8.7 });
    const body = { model: VIDEO_EDIT_MODEL, prompt: args.prompt, video: src.ref };
    const extra = [`Source: ${src.local || describeSource(args.video)}${src.seconds ? ` (${src.seconds.toFixed(1)} s)` : ""}`];
    return runVideoJob("/videos/edits", body, { title: "Grok Video Edit", prefix: "grok_video_edit", args, extra, cleanup: src.cleanup });
  }

  async function extendVideo(args = {}) {
    requireString(args.prompt, "prompt");
    const duration = intIn(args.duration ?? 6, 2, 10, "duration");
    const src = await videoSource(args.video, { minSeconds: 2, maxSeconds: 15 });
    const body = { model: VIDEO_EDIT_MODEL, prompt: args.prompt, duration, video: src.ref };
    const extra = [
      `Source: ${src.local || describeSource(args.video)}${src.seconds ? ` (${src.seconds.toFixed(1)} s)` : ""}`,
      `Adds ${duration} s${src.seconds ? ` → about ${(src.seconds + duration).toFixed(1)} s total` : ""}`,
    ];
    return runVideoJob("/videos/extensions", body, { title: "Grok Video Extend", prefix: "grok_video_ext", args, extra, cleanup: src.cleanup });
  }

  async function getVideo(args = {}) {
    const requestId = requireString(args.request_id, "request_id");
    const r = await client.get(`/videos/${encodeURIComponent(requestId)}`, { label: "Video status", timeoutMs: 60000 });
    if (r.status === "done") {
      const saved = await saveVideo(r, "grok_video", args.outputDir, requestId);
      return { content: [{ type: "text", text: videoResultText("Grok Video", { model: r.model }, r, saved, requestId) }] };
    }
    if (r.status === "failed") {
      throw new Error(`Video generation failed (${r.error?.code ? `${r.error.code}: ` : ""}${r.error?.message || "unknown error"}). request_id=${requestId}`);
    }
    return {
      content: [{ type: "text", text: `[Grok Video] request_id ${requestId}: ${r.status || "pending"}. Try again in 30-60 s.` }],
    };
  }

  return {
    generate_image: generateImage,
    edit_image: editImage,
    generate_video: generateVideo,
    image_to_video: imageToVideo,
    edit_video: editVideo,
    extend_video: extendVideo,
    get_video: getVideo,
  };
}

// ------------------------------------------------------------
// 도구 정의
// ------------------------------------------------------------

const outputDirProp = {
  outputDir: { type: "string", description: "Optional absolute folder for the saved files (default: the server's generated_* folder)" },
};

export function imagineToolDefinitions() {
  return [
    {
      name: "generate_image",
      description: `Generate images with Grok Imagine Image 2.0 (grok-imagine-image-2.0). Saves files locally (temporary xAI URLs are not kept).

Options: n 1-10 · resolution 1k (default) / 2k · quality low (generation default via 'auto') / medium (finer detail) · aspect_ratio incl. 3:2, 21:9, 5:2, 9:19.5 or 'auto'.
Price per image: low 1k $0.04 / 2k $0.06 · medium 1k $0.06 / 2k $0.08. grok-imagine-image (1.0) is $0.02 for drafts.

Prompt recipe (official xAI guide), 4-6 sentences of prose describing ONE photograph:
1) Subject first: what it is, its form/state, what holds it, the setting
2) Key details + exact counts + viewpoint (e.g. "45-degree three-quarter view at counter height")
3) Art direction: color fields and 2-3 named props
4) Light: source, direction, hardness; ask for exposure bright enough to read the subject
5) Color: subject vs background as separate fields
6) Composition: crop and what stays sharp
Describe materials positively ("brushed steel with fine horizontal grain", not "not shiny"); keep avoid-lists short; don't ask for defects (dust, scratches). Lock aspect_ratio across a series. Pin quality='medium' + resolution='2k' when fine detail matters. More: grok_prompt_guide topic='image'.`,
      inputSchema: {
        type: "object",
        properties: {
          prompt: { type: "string", description: "Prose description of one image (English works best). Subject first." },
          n: { type: "integer", minimum: 1, maximum: 10, default: 1, description: "Number of images (1-10)" },
          aspect_ratio: { type: "string", enum: IMAGE_ASPECTS, description: "Aspect ratio (default 'auto' = model decides). 3:2 suits most photos." },
          resolution: { type: "string", enum: IMAGE_RESOLUTIONS, default: "1k", description: "Output resolution: 1k (default) or 2k" },
          quality: { type: "string", enum: IMAGE_QUALITIES, description: "grok-imagine-image-2.0 only: low | medium | auto (default auto = low for generation)" },
          model: { type: "string", enum: IMAGE_MODELS, default: IMAGE_MODELS[0], description: "grok-imagine-image-2.0 (default) or grok-imagine-image (1.0, cheapest)" },
          ...outputDirProp,
        },
        required: ["prompt"],
      },
    },
    {
      name: "edit_image",
      description: `Edit or combine images with Grok Imagine Image 2.0. 1 source = edit / style transfer; 2-5 sources = merge subjects, products and scenes (referenced in the order sent). Accepts local paths, https URLs, data URIs or Files API file_ids. Saves results locally.

Edit when the subject and layout are already right and 1-3 details must change; regenerate when the subject itself is wrong.
Edit prompt recipe: lead with the change, then ONE sentence that keeps the rest ("Replace the metal watch strap with brown leather with cream stitching; keep the same wrist, cuff, angle and desk.").
Avoid: opening with "keep everything", pasting a full new prompt (restages the scene), vague fixes like "more realistic" — point at the exact part instead.
Output aspect ratio follows the first image unless aspect_ratio is set. quality 'auto' uses medium for edits. More: grok_prompt_guide topic='image_edit'.`,
      inputSchema: {
        type: "object",
        properties: {
          prompt: { type: "string", description: "The change to make (lead with the change, then what stays the same)" },
          images: {
            type: "array",
            items: { type: "string" },
            minItems: 1,
            maxItems: 5,
            description: "1-5 source images: absolute local paths (png/jpg/webp ≤20 MB), https URLs, data URIs or file_ids",
          },
          image_urls: { type: "array", items: { type: "string" }, description: "Deprecated alias of 'images' (kept for older prompts)" },
          aspect_ratio: { type: "string", enum: IMAGE_ASPECTS, description: "Override output aspect ratio (default: first image's ratio)" },
          resolution: { type: "string", enum: IMAGE_RESOLUTIONS, description: "1k (default) or 2k" },
          quality: { type: "string", enum: IMAGE_QUALITIES, description: "low | medium | auto (default auto = medium for edits)" },
          model: { type: "string", enum: IMAGE_MODELS, default: IMAGE_MODELS[0] },
          ...outputDirProp,
        },
        required: ["prompt"],
      },
    },
    {
      name: "generate_video",
      description: `Generate a video WITH audio using Grok Imagine Video 1.5. Async: submits, polls every 5 s (up to 10 min), downloads the MP4 locally.

Models:
- grok-imagine-video-1.5 (default): best quality, native 1080p for text/image-to-video, lip-synced speech, up to 14 reference images, 3 preset voices, pinned first/last frame + up to 4 keyframes. $0.08 / $0.14 / $0.25 per second (480p/720p/1080p)
- grok-imagine-video-1.5-lite: cheapest ($0.02 / $0.03 / $0.14 per s), text/image-to-video only

Modes (picked from the inputs): text-to-video · image-to-video ('image' = first frame; output keeps its aspect ratio) · reference-to-video ('reference_images' and/or 'reference_voices'; ≤720p) · first+last frame ('last_frame', same image twice = seamless loop) · keyframes (≤4, timestamp_s inside the clip).
Duration 1-15 s (default 8). Audio is generated by default (generate_audio=false for silent).

Prompt tips: describe the shot — subject, action over time, camera movement, lighting, and sound. Put spoken lines in quotes and say who speaks. With references, name them by tag: "The person from <IMAGE_0> holds the bottle from <IMAGE_1>, speaking with the voice from <AUDIO_0>: '...'". Give each reference one role; keep the cast small. More: grok_prompt_guide topic='video' / 'video_reference'.`,
      inputSchema: {
        type: "object",
        properties: {
          prompt: { type: "string", description: "Shot description: subject, action, camera, lighting, sound, quoted dialogue. Optional when frames/references drive the clip." },
          model: { type: "string", enum: Object.keys(VIDEO_MODELS), default: DEFAULT_VIDEO_MODEL },
          duration: { type: "integer", minimum: 1, maximum: 15, default: 8, description: "Seconds (1-15, default 8)" },
          aspect_ratio: { type: "string", enum: VIDEO_ASPECTS, description: "Default 16:9. Ignored when 'image' is set (output matches the image)." },
          resolution: { type: "string", enum: VIDEO_RESOLUTIONS, default: "720p", description: "480p | 720p (default) | 1080p (text/image-to-video only)" },
          generate_audio: { type: "boolean", default: true, description: "Generate audio and lip-synced speech (default true)" },
          image: { type: "string", description: "First frame (image-to-video): local path, https URL, data URI or file_id" },
          last_frame: { type: "string", description: "1.5 only: pin the last frame (with 'image' = interpolate; same image = loop)" },
          keyframes: {
            type: "array",
            maxItems: 4,
            items: {
              type: "object",
              properties: {
                image: { type: "string", description: "Keyframe image (path/URL/data URI/file_id)" },
                timestamp_s: { type: "number", description: "Seconds, > 0 and < duration, on a 1/3 s grid" },
              },
              required: ["image", "timestamp_s"],
            },
            description: "1.5 only: up to 4 mid-clip keyframes",
          },
          reference_images: {
            type: "array",
            items: { type: "string" },
            maxItems: 14,
            description: "1.5 only: up to 14 reference images (characters, products, locations) — refer to them as <IMAGE_0>, <IMAGE_1>… (shifted by one when 'image' is set)",
          },
          reference_voices: {
            type: "array",
            items: { type: "string" },
            maxItems: 3,
            description: "1.5 only: up to 3 preset voice IDs (e.g. 'eve', 'leo', 'rex', 'ara' — full list in grok_prompt_guide topic='voice'); refer to them as <AUDIO_0>…",
          },
          wait: { type: "boolean", default: true, description: "false = submit and return request_id immediately (then use get_video)" },
          ...outputDirProp,
        },
      },
    },
    {
      name: "image_to_video",
      description: `Animate a still image into a video with audio (shortcut for generate_video with 'image'). The image becomes the first frame and the output keeps its aspect ratio. Default model grok-imagine-video-1.5 (native 1080p); use grok-imagine-video-1.5-lite for cheap drafts.

Prompt tips: describe only the motion and camera ("the waterfall crashes down; the camera slowly pulls back to reveal the valley; roaring water, birds"), not the scene that is already in the image. For a loop, use generate_video with the same image as image and last_frame.`,
      inputSchema: {
        type: "object",
        properties: {
          prompt: { type: "string", description: "Motion, camera movement and sound to add" },
          image: { type: "string", description: "Source image: local path, https URL, data URI or file_id" },
          image_url: { type: "string", description: "Deprecated alias of 'image'" },
          model: { type: "string", enum: Object.keys(VIDEO_MODELS), default: DEFAULT_VIDEO_MODEL },
          duration: { type: "integer", minimum: 1, maximum: 15, default: 8 },
          resolution: { type: "string", enum: VIDEO_RESOLUTIONS, default: "720p" },
          generate_audio: { type: "boolean", default: true },
          wait: { type: "boolean", default: true },
          ...outputDirProp,
        },
      },
    },
    {
      name: "edit_video",
      description: `Edit an existing video with a prompt (grok-imagine-video). Changes the requested element and keeps the rest close to the source. Source: MP4 (H.264/H.265/AV1) up to 8.7 s — local path (uploaded via Files API and deleted afterwards), https URL or file_id. Output keeps the source duration, aspect ratio and resolution (capped at 720p). $0.05/s (480p), $0.07/s (720p).

Prompt tips: one clear change per request, and name what must stay ("Change the woman's dress to red. Keep her face, hands, pose and the background exactly as in the original."). For several changes run separate edits.`,
      inputSchema: {
        type: "object",
        properties: {
          prompt: { type: "string", description: "The single change to make + what must stay the same" },
          video: { type: "string", description: "Source MP4 (≤8.7 s): absolute local path, https URL or file_id" },
          wait: { type: "boolean", default: true },
          ...outputDirProp,
        },
        required: ["prompt", "video"],
      },
    },
    {
      name: "extend_video",
      description: `Continue an existing video (grok-imagine-video): picks up from the last frame and appends 2-10 s (default 6). Source MP4 2-15 s — local path, https URL or file_id. Output = original + extension in one file, same aspect ratio/resolution (≤720p).

Prompt tips: describe what happens NEXT, not the existing scene ("The cat turns its head, notices a butterfly and leaps off the sofa"), add camera direction ("the shot pans to an over-the-shoulder view") and pacing ("calm, controlled").`,
      inputSchema: {
        type: "object",
        properties: {
          prompt: { type: "string", description: "What happens next" },
          video: { type: "string", description: "Source MP4 (2-15 s): absolute local path, https URL or file_id" },
          duration: { type: "integer", minimum: 2, maximum: 10, default: 6, description: "Seconds to add (2-10, default 6)" },
          wait: { type: "boolean", default: true },
          ...outputDirProp,
        },
        required: ["prompt", "video"],
      },
    },
    {
      name: "get_video",
      description: "Check a Grok video job by request_id (from generate_video / edit_video / extend_video with wait=false, or after a timeout). Downloads the MP4 when done.",
      inputSchema: {
        type: "object",
        properties: {
          request_id: { type: "string", description: "request_id returned by a video tool" },
          ...outputDirProp,
        },
        required: ["request_id"],
      },
    },
  ];
}
