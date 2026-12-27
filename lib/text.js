// ============================================================
// lib/text.js — Grok 텍스트 도구 (Responses API)
//
//   ask_grok            grok-4.7 / 4.3 / build-0.1 / 4.6 + 웹·X 검색, 코드 실행, 이미지 입력, 구조화 출력
//   grok_deep_research  grok-4.20-multi-agent (에이전트 4 또는 16개가 검색·교차 확인 후 종합)
//
// Chat Completions는 xAI 문서에서 Legacy로 분류됐고 서버 측 검색 도구를 쓰려면 Responses API가 필요하다.
// ============================================================

import { imageRef, usd, fmtInt, requireString, oneOf, intIn } from "./common.js";

export const TEXT_MODELS = {
  "grok-4.7": {
    efforts: ["low", "medium", "high", "xhigh"],
    defaultEffort: "high",
    note: "flagship, 500K context, $2/$6 per 1M (≤200K)",
  },
  "grok-4.3": {
    efforts: ["none", "low", "medium", "high", "xhigh"],
    defaultEffort: "low",
    note: "1M context, fast and cheap, $1.25/$2.50 per 1M",
  },
  "grok-build-0.1": {
    efforts: null, // 문서에 값 목록이 없다 — 지정하면 그대로 보낸다
    defaultEffort: null,
    note: "agentic coding model, 256K context, $1/$2 per 1M",
  },
  "grok-4.6": {
    efforts: ["low", "medium", "high", "xhigh"],
    defaultEffort: "high",
    note: "previous flagship (same price as 4.7)",
  },
};

export const DEFAULT_TEXT_MODEL = "grok-4.7";
export const RESEARCH_MODEL = "grok-4.20-multi-agent";
export const SEARCH_MODES = ["auto", "web", "x", "off"];
export const ALL_EFFORTS = ["none", "low", "medium", "high", "xhigh"];

export const DEFAULT_SYSTEM =
  "You are Grok, called as a research and ideation assistant by another AI agent (Claude). " +
  "Use web search and X search whenever the answer depends on current facts, versions, prices, people's opinions or recent events. " +
  "Answer in the language of the task. Lead with the answer, then supporting detail. " +
  "Separate verified facts from opinion or speculation, state dates for time-sensitive claims, and cite sources inline.";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// ------------------------------------------------------------
// 요청 만들기 (순수 함수 — 테스트 대상)
// ------------------------------------------------------------

function stripHandle(h) {
  return String(h).trim().replace(/^@/, "");
}

function list(v, name, max) {
  if (v === undefined || v === null) return undefined;
  if (!Array.isArray(v)) throw new Error(`'${name}' must be an array`);
  const out = v.map((x) => String(x).trim()).filter(Boolean);
  if (out.length > max) throw new Error(`'${name}' accepts at most ${max} entries (got ${out.length})`);
  return out.length ? out : undefined;
}

/** 검색·코드 실행 도구 배열 */
export function buildTools(args = {}) {
  const search = oneOf(args.search ?? "auto", SEARCH_MODES, "search");
  const useWeb = search === "auto" || search === "web";
  const useX = search === "auto" || search === "x";

  const allowedDomains = list(args.allowed_domains, "allowed_domains", 5);
  const excludedDomains = list(args.excluded_domains, "excluded_domains", 5);
  const allowedHandles = list(args.allowed_x_handles, "allowed_x_handles", 20)?.map(stripHandle);
  const excludedHandles = list(args.excluded_x_handles, "excluded_x_handles", 20)?.map(stripHandle);

  if (allowedDomains && excludedDomains) throw new Error("Use either allowed_domains or excluded_domains, not both");
  if (allowedHandles && excludedHandles) throw new Error("Use either allowed_x_handles or excluded_x_handles, not both");
  if ((allowedDomains || excludedDomains || args.enable_image_search) && !useWeb) {
    throw new Error("Domain filters and enable_image_search need search 'auto' or 'web'");
  }
  if ((allowedHandles || excludedHandles || args.from_date || args.to_date || args.enable_video_understanding) && !useX) {
    throw new Error("X handle/date filters and enable_video_understanding need search 'auto' or 'x'");
  }
  for (const k of ["from_date", "to_date"]) {
    if (args[k] !== undefined && !DATE_RE.test(String(args[k]))) {
      throw new Error(`'${k}' must be YYYY-MM-DD (full date-times are ignored by the API)`);
    }
  }
  if (args.from_date && args.to_date && args.to_date <= args.from_date) {
    throw new Error("'to_date' is exclusive and must be after 'from_date' (to search one day, set to_date to the next day)");
  }

  const tools = [];
  if (useWeb) {
    const t = { type: "web_search" };
    if (allowedDomains) t.filters = { allowed_domains: allowedDomains };
    if (excludedDomains) t.filters = { excluded_domains: excludedDomains };
    if (args.enable_image_understanding) t.enable_image_understanding = true;
    if (args.enable_image_search) t.enable_image_search = true;
    tools.push(t);
  }
  if (useX) {
    const t = { type: "x_search" };
    if (allowedHandles) t.allowed_x_handles = allowedHandles;
    if (excludedHandles) t.excluded_x_handles = excludedHandles;
    if (args.from_date) t.from_date = args.from_date;
    if (args.to_date) t.to_date = args.to_date;
    if (args.enable_image_understanding) t.enable_image_understanding = true;
    if (args.enable_video_understanding) t.enable_video_understanding = true;
    tools.push(t);
  }
  if (args.code_execution) tools.push({ type: "code_interpreter" });
  return tools;
}

export function composeUserText({ prompt, context }) {
  if (!context) return prompt;
  // xAI 코딩 모델 가이드: 긴 컨텍스트는 XML 태그로 구역을 나누면 잘 쓴다
  return `<context>\n${context}\n</context>\n\n<task>\n${prompt}\n</task>`;
}

/**
 * ask_grok 요청 본문
 * @param {object} args 도구 인자
 * @param {object} [o]
 * @param {Array<{url?:string,file_id?:string}>} [o.images] imageRef() 결과
 * @param {string} [o.modelOverride]
 */
export function buildAskRequest(args = {}, { images = [], modelOverride, effortOverride } = {}) {
  requireString(args.prompt, "prompt");
  const model = modelOverride || args.model || DEFAULT_TEXT_MODEL;
  const spec = TEXT_MODELS[model];
  if (!modelOverride && !spec) throw new Error(`'model' must be one of: ${Object.keys(TEXT_MODELS).join(", ")}`);

  let effort = effortOverride ?? args.reasoning_effort;
  if (effort !== undefined) {
    oneOf(effort, ALL_EFFORTS, "reasoning_effort");
    if (spec?.efforts && !spec.efforts.includes(effort)) {
      throw new Error(`${model} accepts reasoning_effort ${spec.efforts.join(" / ")} (got '${effort}')`);
    }
  } else if (spec?.defaultEffort) {
    effort = spec.defaultEffort; // 기본값에 맡기지 말고 매번 명시 (xAI best practices)
  }

  const body = { model, input: [] };
  const followUp = Boolean(args.previous_response_id);
  if (followUp) body.previous_response_id = args.previous_response_id;
  if (args.system || !followUp) {
    body.input.push({ role: "system", content: args.system || DEFAULT_SYSTEM });
  }

  const userText = composeUserText(args);
  if (images.length) {
    body.input.push({
      role: "user",
      content: [
        ...images.map((img) => {
          if (!img.url) throw new Error("ask_grok images: use a local path, https URL or data URI (file_id is not supported for image understanding)");
          if (/^data:image\/webp/i.test(img.url)) throw new Error("ask_grok images: only JPG/PNG are supported for image understanding (convert webp first)");
          return { type: "input_image", image_url: img.url, detail: "high" };
        }),
        { type: "input_text", text: userText },
      ],
    });
  } else {
    body.input.push({ role: "user", content: userText });
  }

  if (effort) body.reasoning = { effort };

  const tools = buildTools(args);
  if (tools.length) body.tools = tools;
  if (args.max_turns !== undefined) body.max_turns = intIn(args.max_turns, 1, 20, "max_turns");

  if (args.json_schema) {
    if (typeof args.json_schema !== "object" || Array.isArray(args.json_schema)) {
      throw new Error("'json_schema' must be a JSON Schema object");
    }
    body.text = {
      format: {
        type: "json_schema",
        name: args.schema_name || "result",
        schema: args.json_schema,
        strict: true,
      },
    };
  }

  if (args.inline_citations === false) body.include = ["no_inline_citations"];
  if (args.max_output_tokens !== undefined) {
    body.max_output_tokens = intIn(args.max_output_tokens, 16, 1000000, "max_output_tokens");
  }

  // 이미지가 든 요청은 서버 저장을 끄라고 문서가 권한다
  if (images.length) body.store = false;
  else if (args.store === false) body.store = false;

  return body;
}

// ------------------------------------------------------------
// 응답 해석 (순수 함수)
// ------------------------------------------------------------

function citationUrl(c) {
  if (!c) return null;
  if (typeof c === "string") return c;
  return c.url || c.source || null;
}

export function parseResponse(resp = {}) {
  const texts = [];
  const cited = [];
  const toolCalls = {};
  for (const item of resp.output || []) {
    if (item.type === "message") {
      for (const c of item.content || []) {
        if (c.type === "output_text" && c.text) {
          texts.push(c.text);
          for (const a of c.annotations || []) {
            if (a.type === "url_citation" && a.url) cited.push({ n: a.title, url: a.url });
          }
        }
      }
    } else if (item.type && item.type !== "reasoning") {
      const name = item.name || item.type;
      toolCalls[name] = (toolCalls[name] || 0) + 1;
    }
  }
  const text = texts.join("\n\n") || resp.output_text || "";

  const seen = new Set();
  const citedUnique = [];
  for (const c of cited) {
    if (seen.has(c.url)) continue;
    seen.add(c.url);
    citedUnique.push(c);
  }
  const consulted = [];
  for (const c of resp.citations || []) {
    const url = citationUrl(c);
    if (url && !seen.has(url)) {
      seen.add(url);
      consulted.push(url);
    }
  }

  const u = resp.usage || {};
  return {
    id: resp.id,
    model: resp.model,
    status: resp.status,
    incomplete: resp.status === "incomplete" ? resp.incomplete_details?.reason || "incomplete" : null,
    text,
    cited: citedUnique,
    consulted,
    toolCalls,
    usage: {
      input: u.input_tokens,
      cached: u.input_tokens_details?.cached_tokens,
      output: u.output_tokens,
      reasoning: u.output_tokens_details?.reasoning_tokens ?? u.reasoning_tokens,
      tools: u.server_side_tool_usage_details || u.server_side_tool_usage || null,
      cost: usd(u.cost_in_usd_ticks),
    },
  };
}

export function formatAskResult(parsed, { label, effort, toolTypes = [], stored = true, maxConsulted = 10 } = {}) {
  const head = [`[${label || "Grok"} ${parsed.model || ""}`.trim()];
  if (effort) head.push(`reasoning: ${effort}`);
  if (toolTypes.length) head.push(`tools: ${toolTypes.join(", ")}`);
  const lines = [`${head.join(" | ")}]`, ""];

  if (parsed.incomplete) {
    lines.push(`⚠ Response incomplete (${parsed.incomplete}). Raise max_output_tokens or split the task.`, "");
  }
  lines.push(parsed.text || "(empty response)");

  if (parsed.cited.length || parsed.consulted.length) {
    lines.push("", "---", "Sources:");
    parsed.cited.forEach((c, i) => lines.push(`[${c.n || i + 1}] ${c.url}`));
    if (parsed.consulted.length) {
      const shown = parsed.consulted.slice(0, maxConsulted);
      lines.push(`Also consulted (${parsed.consulted.length}):`);
      shown.forEach((u) => lines.push(`- ${u}`));
      if (parsed.consulted.length > shown.length) lines.push(`- ... ${parsed.consulted.length - shown.length} more`);
    }
  }

  const u = parsed.usage;
  const parts = [];
  if (u.input !== undefined) parts.push(`input ${fmtInt(u.input)}${u.cached ? ` (cached ${fmtInt(u.cached)})` : ""}`);
  if (u.output !== undefined) parts.push(`output ${fmtInt(u.output)}${u.reasoning ? ` (reasoning ${fmtInt(u.reasoning)})` : ""}`);
  if (u.tools && typeof u.tools === "object") {
    for (const [k, v] of Object.entries(u.tools)) if (v) parts.push(`${k} ${fmtInt(v)}`);
  } else if (Object.keys(parsed.toolCalls).length) {
    for (const [k, v] of Object.entries(parsed.toolCalls)) parts.push(`${k} ×${v}`);
  }
  if (u.cost) parts.push(`cost ${u.cost}`);
  if (parts.length) lines.push("", `Usage: ${parts.join(" · ")}`);
  if (parsed.id) {
    lines.push(
      stored
        ? `Response ID: ${parsed.id} (pass as previous_response_id to continue; kept 30 days)`
        : `Response ID: ${parsed.id} (not stored — follow-ups need the full context again)`
    );
  }
  return lines.join("\n");
}

// ------------------------------------------------------------
// 도구 정의
// ------------------------------------------------------------

const searchProps = {
  search: {
    type: "string",
    enum: SEARCH_MODES,
    default: "auto",
    description:
      "Server-side search tools. 'auto' (default): web_search + x_search available, Grok decides when to call them. 'web' / 'x': only one. 'off': no search (pure reasoning, code review, brainstorming from given context). Cost: web $5 per 1k calls, X $5 per 1k posts fetched — only charged when used.",
  },
  allowed_domains: { type: "array", items: { type: "string" }, maxItems: 5, description: "Web search: only these domains (max 5), e.g. ['github.com','nextjs.org']. Not with excluded_domains." },
  excluded_domains: { type: "array", items: { type: "string" }, maxItems: 5, description: "Web search: never these domains (max 5)." },
  allowed_x_handles: { type: "array", items: { type: "string" }, maxItems: 20, description: "X search: only posts from these handles (no @, max 20). Not with excluded_x_handles." },
  excluded_x_handles: { type: "array", items: { type: "string" }, maxItems: 20, description: "X search: skip these handles (max 20)." },
  from_date: { type: "string", description: "X search: posts from this date (YYYY-MM-DD, inclusive, UTC)." },
  to_date: { type: "string", description: "X search: posts before this date (YYYY-MM-DD, exclusive). For a single day use the next day." },
  enable_image_understanding: { type: "boolean", description: "Let search tools look at images found on pages / in X posts (billed as image tokens)." },
  enable_video_understanding: { type: "boolean", description: "X search: let Grok watch videos in posts." },
  enable_image_search: { type: "boolean", description: "Web search: let Grok find images and embed them as Markdown." },
  max_turns: { type: "integer", minimum: 1, maximum: 20, description: "Cap on agentic search rounds (cost/latency control)." },
};

export function textToolDefinitions() {
  return [
    {
      name: "ask_grok",
      description: `Ask Grok (xAI) — real-time web + X (Twitter) search, reasoning, brainstorming, code review. Uses the Responses API with server-side search tools, so answers come with source URLs.

Models:
- grok-4.7 (default): flagship, 500K context, reasoning low/medium/high(default)/xhigh
- grok-4.3: 1M context, fastest and cheapest; reasoning none/low(default)/medium/high
- grok-build-0.1: agentic coding model, 256K context
- grok-4.6: previous flagship

When to use: latest versions/releases, error messages seen in the wild, community opinion on X, competitor research, trend scans, idea generation. Search is 'auto' by default (Grok decides). Set search='off' for pure reasoning over given context.

Prompt tips: state the goal, scope and time window explicitly ("since 2026-09", "Korean developers on X"); paste code/logs in 'context' (wrapped in <context> tags automatically); ask for a specific output shape (table, ranked list, 3 options + recommendation). Use reasoning_effort='low' for quick lookups, 'xhigh' for hard trade-offs. More: grok_prompt_guide topic='text' / 'search'.`,
      inputSchema: {
        type: "object",
        properties: {
          prompt: { type: "string", description: "The question or task for Grok" },
          context: { type: "string", description: "Optional: code, logs, documents or notes to analyze (sent inside <context> tags)" },
          model: { type: "string", enum: Object.keys(TEXT_MODELS), default: DEFAULT_TEXT_MODEL, description: "Text model (see description)" },
          reasoning_effort: {
            type: "string",
            enum: ALL_EFFORTS,
            description: "Reasoning depth. grok-4.7/4.6: low|medium|high|xhigh (default high). grok-4.3: none|low|medium|high (default low). Lower = faster and cheaper.",
          },
          system: { type: "string", description: "Optional: replace the default system prompt (role, tone, output rules)" },
          ...searchProps,
          code_execution: { type: "boolean", description: "Give Grok a sandboxed Python interpreter (numpy, pandas, scipy, matplotlib) for exact calculations. $5 per 1k calls." },
          images: {
            type: "array",
            items: { type: "string" },
            maxItems: 10,
            description: "Images for Grok to look at: absolute local paths (png/jpg, ≤20 MB), https URLs or data URIs. Requests with images are not stored server-side.",
          },
          json_schema: { type: "object", description: "Optional JSON Schema — the answer will be strict JSON matching it (structured outputs). Works together with search." },
          schema_name: { type: "string", description: "Name for json_schema (default 'result')" },
          previous_response_id: { type: "string", description: "Continue a previous ask_grok conversation (Response ID from an earlier result)" },
          inline_citations: { type: "boolean", default: true, description: "Inline [[1]](url) citation links in the text (default true)" },
          max_output_tokens: { type: "integer", description: "Cap on the visible answer (reasoning tokens are not counted)" },
          store: { type: "boolean", default: true, description: "Store the response for 30 days so previous_response_id works (default true)" },
        },
        required: ["prompt"],
      },
    },
    {
      name: "grok_deep_research",
      description: `Deep multi-agent research with grok-4.20-multi-agent (beta): 4 or 16 Grok agents search the web and X in parallel, cross-check, and a leader agent writes the final report with sources.

Use for broad questions that need many sources and synthesis (market scans, "state of X in 2026", comparing many vendors, collecting community sentiment). For a single fact, ask_grok is faster and cheaper.

- agents=4 (default): focused questions. agents=16: comprehensive reports (slower, all agents' tokens are billed).
- Price: $1.25 / $2.50 per 1M tokens across all agents + search calls. Takes 1-5 minutes.
- No function calling, no max_output_tokens. Follow-ups via previous_response_id.

Prompt tips: give the research question, the decision it supports, scope (regions, dates, sources to prefer), and the report shape you want (sections, comparison table, top-N with reasons).`,
      inputSchema: {
        type: "object",
        properties: {
          prompt: { type: "string", description: "The research question and desired report shape" },
          context: { type: "string", description: "Optional background (our product, constraints, what we already know)" },
          agents: { type: "integer", enum: [4, 16], default: 4, description: "Number of agents: 4 (focused) or 16 (comprehensive)" },
          ...searchProps,
          code_execution: { type: "boolean", description: "Allow Python execution for calculations" },
          previous_response_id: { type: "string", description: "Continue an earlier research session" },
          inline_citations: { type: "boolean", default: true, description: "Inline [[1]](url) citations (default true)" },
        },
        required: ["prompt"],
      },
    },
  ];
}

// ------------------------------------------------------------
// 핸들러
// ------------------------------------------------------------

export function createTextHandlers({ client, baseDir, timeoutMs = 900000 }) {
  async function askGrok(args = {}) {
    const imgs = [];
    for (const src of args.images || []) imgs.push(await imageRef(src, { baseDir, what: "images[]" }));
    const body = buildAskRequest(args, { images: imgs });
    const resp = await client.post("/responses", body, { label: "Grok Responses", timeoutMs });
    const parsed = parseResponse(resp);
    return {
      content: [
        {
          type: "text",
          text: formatAskResult(parsed, {
            label: "Grok",
            effort: body.reasoning?.effort,
            toolTypes: (body.tools || []).map((t) => t.type),
            stored: body.store !== false,
          }),
        },
      ],
    };
  }

  async function deepResearch(args = {}) {
    const agents = args.agents ?? 4;
    if (![4, 16].includes(Number(agents))) throw new Error("'agents' must be 4 or 16");
    const effort = Number(agents) === 16 ? "high" : "low";
    const body = buildAskRequest(
      { ...args, json_schema: undefined, max_output_tokens: undefined, images: undefined },
      { modelOverride: RESEARCH_MODEL, effortOverride: effort }
    );
    const resp = await client.post("/responses", body, { label: "Grok multi-agent", timeoutMs: Math.max(timeoutMs, 1800000) });
    const parsed = parseResponse(resp);
    return {
      content: [
        {
          type: "text",
          text: formatAskResult(parsed, {
            label: `Grok deep research (${agents} agents)`,
            toolTypes: (body.tools || []).map((t) => t.type),
            stored: body.store !== false,
            maxConsulted: 20,
          }),
        },
      ],
    };
  }

  return { ask_grok: askGrok, grok_deep_research: deepResearch };
}
