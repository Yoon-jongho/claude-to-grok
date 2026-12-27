// ============================================================
// lib/tools.js — 도구 묶음 팩토리
//
// index.js에서 createGrokTools()로 만든 뒤 tools는 ListTools에, handlers는 CallTool에 붙인다.
// 가이드 원문은 GROK_GUIDE.md에 있고, grok_prompt_guide가 그 파일을 주제별로 잘라 돌려준다.
// ============================================================

import { readFile } from "fs/promises";
import { join } from "path";
import { createClient } from "./common.js";
import { textToolDefinitions, createTextHandlers } from "./text.js";
import { imagineToolDefinitions, createImagineHandlers } from "./imagine.js";
import { voiceToolDefinitions, createVoiceHandlers } from "./voice.js";

export const GUIDE_TOPICS = [
  "overview",
  "text",
  "search",
  "research",
  "image",
  "image_edit",
  "video",
  "video_reference",
  "video_edit",
  "voice",
  "limits",
  "all",
];

export function guideToolDefinition() {
  return {
    name: "grok_prompt_guide",
    description: `Return sections of the Grok prompt & usage guide (no API call, free). Read it before writing prompts you are unsure about.

Topics: overview (which tool / model to use), text (models, reasoning effort, context layout, follow-ups, structured output), search (web/X filters, dates, citations), research (multi-agent), image (generation prompt recipe + examples), image_edit (edit vs regenerate, multi-image), video (modes, settings, shot prompts, audio/dialogue), video_reference (<IMAGE_n>/<AUDIO_n> tags, pinned frames, keyframes, loops), video_edit (edit / extend), voice (TTS voices, speech tags, STT), limits (prices, rate limits, retirements, URL expiry), all.`,
    inputSchema: {
      type: "object",
      properties: {
        topic: { type: "string", enum: GUIDE_TOPICS, default: "overview", description: "Guide section to return." },
      },
    },
  };
}

export async function readGuide(baseDir, topic = "overview") {
  if (!GUIDE_TOPICS.includes(topic)) throw new Error(`topic must be one of: ${GUIDE_TOPICS.join(", ")}`);
  const path = join(baseDir, "GROK_GUIDE.md");
  let doc;
  try {
    doc = await readFile(path, "utf8");
  } catch {
    throw new Error(`GROK_GUIDE.md not found at ${path}`);
  }
  if (topic === "all") return doc;
  const marker = `<!-- guide:${topic} -->`;
  const start = doc.indexOf(marker);
  if (start < 0) throw new Error(`Section '${topic}' is missing from GROK_GUIDE.md`);
  const next = doc.indexOf("<!-- guide:", start + marker.length);
  return doc.slice(start + marker.length, next < 0 ? undefined : next).trim();
}

/**
 * @param {object} deps
 * @param {string} deps.apiKey
 * @param {string} deps.baseDir           서버 디렉터리 (generated_*, GROK_GUIDE.md 기준)
 * @param {Function} [deps.fetchImpl]     테스트용 fetch 대체
 * @param {Function} [deps.now]
 * @param {number} [deps.pollIntervalMs]  영상 상태 확인 간격 (기본 5초)
 * @param {number} [deps.videoTimeoutMs]  영상 대기 한도 (기본 10분)
 * @param {number} [deps.textTimeoutMs]   텍스트 요청 한도 (기본 15분 — xAI 권장 900초 이상)
 */
export function createGrokTools({
  apiKey,
  baseDir,
  fetchImpl = globalThis.fetch,
  now = () => new Date(),
  pollIntervalMs = 5000,
  videoTimeoutMs = 600000,
  textTimeoutMs = 900000,
} = {}) {
  const client = createClient({ apiKey, fetchImpl });

  const handlers = {
    ...createTextHandlers({ client, baseDir, timeoutMs: textTimeoutMs }),
    ...createImagineHandlers({ client, baseDir, now, pollIntervalMs, videoTimeoutMs }),
    ...createVoiceHandlers({ client, baseDir, now }),
    async grok_prompt_guide(args = {}) {
      const topic = args.topic || "overview";
      const text = await readGuide(baseDir, topic);
      return { content: [{ type: "text", text: topic === "all" ? text : `[Grok guide: ${topic}]\n\n${text}` }] };
    },
  };

  const tools = [
    ...textToolDefinitions(),
    guideToolDefinition(),
    ...imagineToolDefinitions(),
    ...voiceToolDefinitions(),
  ];

  async function call(name, args = {}) {
    const h = handlers[name];
    if (!h) throw new Error(`Unknown tool: ${name}`);
    return h(args || {});
  }

  return { tools, handlers, call };
}
