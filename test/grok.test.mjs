// claude-to-grok 테스트 — 실제 xAI API는 부르지 않는다 (fetch를 가짜로 바꿔 끼움)
// 실행: npm test  (= node --test test/)
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, readdir, mkdir, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { createGrokTools, GUIDE_TOPICS, readGuide } from "../lib/tools.js";
import { buildAskRequest, buildTools, parseResponse, formatAskResult, TEXT_MODELS, RESEARCH_MODEL } from "../lib/text.js";
import { buildImageRequest, buildImageEditRequest, buildVideoRequest, videoPromptWarnings, estimateVideoCost } from "../lib/imagine.js";
import { buildTtsRequest, groupBySpeaker } from "../lib/voice.js";
import { hintFor, probeMp4Duration, sniffImageExt, usd, isFileId } from "../lib/common.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const tmp = () => mkdtemp(join(tmpdir(), "grok-test-"));

// ---------- 가짜 데이터 ----------

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]);

/** mvhd(version 0) 하나만 든 가짜 MP4 */
function fakeMp4(seconds, timescale = 1000) {
  const box = Buffer.alloc(8 + 4 + 16);
  box.writeUInt32BE(box.length, 0);
  box.write("mvhd", 4, "ascii");
  box[8] = 0; // version
  box.writeUInt32BE(0, 12); // creation
  box.writeUInt32BE(0, 16); // modification
  box.writeUInt32BE(timescale, 20);
  box.writeUInt32BE(Math.round(seconds * timescale), 24);
  const head = Buffer.alloc(8);
  head.writeUInt32BE(8 + box.length, 0);
  head.write("moov", 4, "ascii");
  return Buffer.concat([Buffer.from("....ftypisom"), head, box]);
}

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });

/** 경로별 가짜 응답. routes: { "POST /responses": fn(body, opts) | object } */
function fakeFetch(routes) {
  const calls = [];
  const fn = async (url, opts = {}) => {
    const method = opts.method || "GET";
    const path = url.startsWith("https://api.x.ai/v1") ? url.slice("https://api.x.ai/v1".length) : url;
    let body = opts.body;
    if (typeof body === "string") body = JSON.parse(body);
    calls.push({ method, url, path, body, headers: opts.headers || {} });
    const key = Object.keys(routes).find((k) => {
      const [m, p] = k.split(" ");
      return m === method && (p.endsWith("*") ? path.startsWith(p.slice(0, -1)) : path === p);
    });
    if (!key) return json({ error: `no route for ${method} ${path}` }, 404);
    const r = routes[key];
    const out = typeof r === "function" ? await r(body, { calls, path, url }) : r;
    return out instanceof Response ? out : json(out);
  };
  fn.calls = calls;
  return fn;
}

async function setupDir() {
  const dir = await tmp();
  await copyFile(join(ROOT, "GROK_GUIDE.md"), join(dir, "GROK_GUIDE.md"));
  return dir;
}

const text = (res) => res.content.map((c) => c.text).join("\n");

// ============================================================
// 도구 목록
// ============================================================

test("도구 12개, 이름 중복 없음, 스키마·설명 있음", () => {
  const { tools } = createGrokTools({ apiKey: "k", baseDir: ROOT, fetchImpl: fakeFetch({}) });
  const names = tools.map((t) => t.name);
  assert.equal(names.length, 12);
  assert.equal(new Set(names).size, 12);
  for (const n of ["ask_grok", "grok_deep_research", "grok_prompt_guide", "generate_image", "edit_image", "generate_video", "image_to_video", "edit_video", "extend_video", "get_video", "text_to_speech", "transcribe_audio"]) {
    assert.ok(names.includes(n), n);
  }
  for (const t of tools) {
    assert.equal(t.inputSchema.type, "object", t.name);
    assert.ok(t.description.length > 40, t.name);
  }
});

test("모르는 도구 이름은 오류", async () => {
  const g = createGrokTools({ apiKey: "k", baseDir: ROOT, fetchImpl: fakeFetch({}) });
  await assert.rejects(() => g.call("nope", {}), /Unknown tool/);
});

// ============================================================
// 텍스트 요청
// ============================================================

test("ask 기본: grok-4.7, effort high 명시, 웹+X 검색, system→user", () => {
  const b = buildAskRequest({ prompt: "hi" });
  assert.equal(b.model, "grok-4.7");
  assert.deepEqual(b.reasoning, { effort: "high" });
  assert.deepEqual(b.tools.map((t) => t.type), ["web_search", "x_search"]);
  assert.equal(b.input[0].role, "system");
  assert.deepEqual(b.input[1], { role: "user", content: "hi" });
  assert.equal(b.store, undefined);
  assert.equal(b.temperature, undefined);
});

test("context는 <context>/<task> 태그로 감싼다", () => {
  const b = buildAskRequest({ prompt: "개선점?", context: "const a = 1" });
  assert.match(b.input[1].content, /^<context>\nconst a = 1\n<\/context>\n\n<task>\n개선점\?\n<\/task>$/);
});

test("모델별 reasoning_effort 검증", () => {
  assert.throws(() => buildAskRequest({ prompt: "x", reasoning_effort: "none" }), /grok-4.7 accepts/);
  assert.deepEqual(buildAskRequest({ prompt: "x", model: "grok-4.3", reasoning_effort: "none" }).reasoning, { effort: "none" });
  assert.deepEqual(buildAskRequest({ prompt: "x", model: "grok-4.3" }).reasoning, { effort: "low" });
  assert.equal(buildAskRequest({ prompt: "x", model: "grok-build-0.1" }).reasoning, undefined);
  assert.throws(() => buildAskRequest({ prompt: "x", model: "grok-3" }), /'model' must be one of/);
  assert.throws(() => buildAskRequest({ prompt: "" }), /'prompt' is required/);
  assert.deepEqual(Object.keys(TEXT_MODELS), ["grok-4.7", "grok-4.3", "grok-build-0.1", "grok-4.6"]);
});

test("검색 필터: 도메인·핸들·날짜", () => {
  const t = buildTools({ allowed_domains: ["github.com"], allowed_x_handles: ["@xai", "SpaceX"], from_date: "2026-09-01", to_date: "2026-10-01", max_turns: 2 });
  assert.deepEqual(t[0], { type: "web_search", filters: { allowed_domains: ["github.com"] } });
  assert.deepEqual(t[1], { type: "x_search", allowed_x_handles: ["xai", "SpaceX"], from_date: "2026-09-01", to_date: "2026-10-01" });
  assert.throws(() => buildTools({ allowed_domains: ["a.com"], excluded_domains: ["b.com"] }), /either allowed_domains or excluded_domains/);
  assert.throws(() => buildTools({ allowed_domains: ["a", "b", "c", "d", "e", "f"] }), /at most 5/);
  assert.throws(() => buildTools({ from_date: "2026-09-01T00:00" }), /YYYY-MM-DD/);
  assert.throws(() => buildTools({ from_date: "2026-09-02", to_date: "2026-09-02" }), /exclusive/);
  assert.throws(() => buildTools({ search: "x", allowed_domains: ["a.com"] }), /need search 'auto' or 'web'/);
  assert.throws(() => buildTools({ search: "web", allowed_x_handles: ["a"] }), /need search 'auto' or 'x'/);
  assert.deepEqual(buildTools({ search: "off" }), []);
  assert.deepEqual(buildTools({ search: "off", code_execution: true }), [{ type: "code_interpreter" }]);
  assert.deepEqual(buildTools({ search: "web", enable_image_search: true, enable_image_understanding: true })[0], {
    type: "web_search",
    enable_image_understanding: true,
    enable_image_search: true,
  });
  assert.throws(() => buildTools({ search: "google" }), /'search' must be one of/);
});

test("max_turns·구조화 출력·인라인 인용 끄기·max_output_tokens", () => {
  const schema = { type: "object", properties: { a: { type: "string" } }, required: ["a"] };
  const b = buildAskRequest({ prompt: "x", json_schema: schema, schema_name: "res", inline_citations: false, max_turns: 3, max_output_tokens: 2000 });
  assert.deepEqual(b.text, { format: { type: "json_schema", name: "res", schema, strict: true } });
  assert.deepEqual(b.include, ["no_inline_citations"]);
  assert.equal(b.max_turns, 3);
  assert.equal(b.max_output_tokens, 2000);
  assert.throws(() => buildAskRequest({ prompt: "x", json_schema: [] }), /JSON Schema object/);
});

test("이미지 입력은 input_image + store:false, webp·file_id는 거절", () => {
  const b = buildAskRequest({ prompt: "뭐가 보여?" }, { images: [{ url: "https://x/y.png" }] });
  assert.equal(b.store, false);
  assert.deepEqual(b.input[1].content[0], { type: "input_image", image_url: "https://x/y.png", detail: "high" });
  assert.deepEqual(b.input[1].content[1], { type: "input_text", text: "뭐가 보여?" });
  assert.throws(() => buildAskRequest({ prompt: "x" }, { images: [{ url: "data:image/webp;base64,AAA" }] }), /JPG\/PNG/);
  assert.throws(() => buildAskRequest({ prompt: "x" }, { images: [{ file_id: "file_1" }] }), /file_id is not supported/);
});

test("previous_response_id면 system을 다시 보내지 않는다 (명시하면 보냄)", () => {
  const b = buildAskRequest({ prompt: "이어서", previous_response_id: "resp_1" });
  assert.equal(b.previous_response_id, "resp_1");
  assert.equal(b.input.length, 1);
  assert.equal(b.input[0].role, "user");
  const c = buildAskRequest({ prompt: "이어서", previous_response_id: "resp_1", system: "S" });
  assert.equal(c.input[0].content, "S");
});

const RESPONSE = {
  id: "resp_abc",
  model: "grok-4.7",
  status: "completed",
  output: [
    { type: "reasoning", encrypted_content: "xxx" },
    { type: "web_search_call", id: "ws1" },
    { type: "custom_tool_call", name: "x_keyword_search" },
    {
      type: "message",
      role: "assistant",
      content: [
        {
          type: "output_text",
          text: "Next.js 16.1이 나왔다 [[1]](https://nextjs.org/blog). 반응은 좋다 [[2]](https://x.com/a/status/1).",
          annotations: [
            { type: "url_citation", url: "https://nextjs.org/blog", start_index: 18, end_index: 45, title: "1" },
            { type: "url_citation", url: "https://x.com/a/status/1", start_index: 60, end_index: 90, title: "2" },
            { type: "url_citation", url: "https://nextjs.org/blog", start_index: 95, end_index: 99, title: "1" },
          ],
        },
      ],
    },
  ],
  citations: ["https://nextjs.org/blog", "https://github.com/vercel/next.js/releases", "https://x.com/a/status/1"],
  usage: {
    input_tokens: 1200,
    input_tokens_details: { cached_tokens: 200 },
    output_tokens: 800,
    output_tokens_details: { reasoning_tokens: 500 },
    server_side_tool_usage_details: { web_search_calls: 1, x_search_calls: 1, x_posts_fetched: 12 },
    cost_in_usd_ticks: 123456789,
  },
};

test("응답 해석: 본문·인용(중복 제거)·참고 출처·사용량·비용", () => {
  const p = parseResponse(RESPONSE);
  assert.match(p.text, /Next.js 16.1/);
  assert.deepEqual(p.cited.map((c) => c.url), ["https://nextjs.org/blog", "https://x.com/a/status/1"]);
  assert.deepEqual(p.consulted, ["https://github.com/vercel/next.js/releases"]);
  assert.equal(p.usage.reasoning, 500);
  assert.equal(p.usage.cost, "$0.0123");
  assert.equal(p.toolCalls.web_search_call, 1);
  assert.equal(p.toolCalls.x_keyword_search, 1);
  const out = formatAskResult(p, { label: "Grok", effort: "high", toolTypes: ["web_search", "x_search"] });
  assert.match(out, /^\[Grok grok-4.7 \| reasoning: high \| tools: web_search, x_search\]/);
  assert.match(out, /Sources:\n\[1\] https:\/\/nextjs.org\/blog\n\[2\] https:\/\/x.com\/a\/status\/1\nAlso consulted \(1\):/);
  assert.match(out, /Usage: input 1,200 \(cached 200\) · output 800 \(reasoning 500\) · web_search_calls 1 · x_search_calls 1 · x_posts_fetched 12 · cost \$0.0123/);
  assert.match(out, /Response ID: resp_abc \(pass as previous_response_id/);
});

test("응답 해석: incomplete 경고, citations가 객체여도 처리", () => {
  const p = parseResponse({ status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output_text: "부분", citations: [{ url: "https://a" }] });
  assert.equal(p.text, "부분");
  assert.deepEqual(p.consulted, ["https://a"]);
  assert.match(formatAskResult(p), /Response incomplete \(max_output_tokens\)/);
});

test("ask_grok 핸들러: /v1/responses POST, 인증 헤더, 로컬 이미지는 data URI", async () => {
  const dir = await setupDir();
  await writeFile(join(dir, "shot.png"), PNG);
  const f = fakeFetch({ "POST /responses": RESPONSE });
  const g = createGrokTools({ apiKey: "KEY", baseDir: dir, fetchImpl: f });
  const r = await g.call("ask_grok", { prompt: "이 화면 문제점", images: [join(dir, "shot.png")], search: "off", reasoning_effort: "low" });
  const call = f.calls[0];
  assert.equal(call.url, "https://api.x.ai/v1/responses");
  assert.equal(call.headers.Authorization, "Bearer KEY");
  assert.match(call.body.input[1].content[0].image_url, /^data:image\/png;base64,/);
  assert.equal(call.body.tools, undefined);
  assert.equal(call.body.store, false);
  assert.match(text(r), /not stored/);
});

test("ask_grok: 없는 이미지 경로는 친절한 오류", async () => {
  const dir = await setupDir();
  const g = createGrokTools({ apiKey: "k", baseDir: dir, fetchImpl: fakeFetch({}) });
  await assert.rejects(() => g.call("ask_grok", { prompt: "x", images: ["/no/such.png"] }), /not found: \/no\/such.png/);
});

test("API 오류는 상태 코드별 힌트를 붙인다", async () => {
  const f = fakeFetch({ "POST /responses": () => json({ error: "Too many requests" }, 429) });
  const g = createGrokTools({ apiKey: "k", baseDir: ROOT, fetchImpl: f });
  await assert.rejects(() => g.call("ask_grok", { prompt: "x" }), /API error 429.*rate limit/s);
  assert.match(hintFor(401), /GROK_API_KEY/);
  assert.match(hintFor(400, "Content moderation rejected"), /moderation/);
  assert.match(hintFor(404, "", "grok-9"), /grok-9/);
});

test("grok_deep_research: multi-agent 모델, 16명 = effort high, 4명 = low", async () => {
  const f = fakeFetch({ "POST /responses": RESPONSE });
  const g = createGrokTools({ apiKey: "k", baseDir: ROOT, fetchImpl: f });
  await g.call("grok_deep_research", { prompt: "시장 조사", agents: 16 });
  assert.equal(f.calls[0].body.model, RESEARCH_MODEL);
  assert.deepEqual(f.calls[0].body.reasoning, { effort: "high" });
  assert.equal(f.calls[0].body.max_output_tokens, undefined);
  await g.call("grok_deep_research", { prompt: "시장 조사" });
  assert.deepEqual(f.calls[1].body.reasoning, { effort: "low" });
  await assert.rejects(() => g.call("grok_deep_research", { prompt: "x", agents: 8 }), /4 or 16/);
});

// ============================================================
// 이미지
// ============================================================

test("이미지 요청: b64_json, 기본 n=1, quality는 2.0만", () => {
  const b = buildImageRequest({ prompt: "cat", aspect_ratio: "3:2", resolution: "2k", quality: "medium", n: 3 });
  assert.deepEqual(b, { model: "grok-imagine-image-2.0", prompt: "cat", n: 3, response_format: "b64_json", aspect_ratio: "3:2", resolution: "2k", quality: "medium" });
  assert.throws(() => buildImageRequest({ prompt: "cat", model: "grok-imagine-image", quality: "low" }), /only supported by grok-imagine-image-2.0/);
  assert.throws(() => buildImageRequest({ prompt: "cat", n: 11 }), /1 to 10/);
  assert.throws(() => buildImageRequest({ prompt: "cat", aspect_ratio: "7:3" }), /aspect_ratio/);
  assert.throws(() => buildImageRequest({ prompt: "cat", model: "grok-imagine-image-quality" }), /'model' must be one of/);
});

test("generate_image: base64를 파일로 저장 (확장자 판별), 비용 표시", async () => {
  const dir = await setupDir();
  const f = fakeFetch({
    "POST /images/generations": {
      data: [{ b64_json: PNG.toString("base64") }, { b64_json: JPG.toString("base64"), respect_moderation: false }],
      usage: { cost_in_usd_ticks: 800000000 },
    },
  });
  const g = createGrokTools({ apiKey: "k", baseDir: dir, fetchImpl: f, now: () => new Date("2026-10-23T08:00:00Z") });
  const r = await g.call("generate_image", { prompt: "a cat", n: 2 });
  const files = (await readdir(join(dir, "generated_images"))).sort();
  assert.deepEqual(files, ["grok_2026-10-23T08-00-00-000Z_1.png", "grok_2026-10-23T08-00-00-000Z_2.jpg"]);
  assert.match(text(r), /flagged by moderation/);
  assert.match(text(r), /Cost: \$0.0800/);
  assert.match(text(r), /quality auto/);
});

test("generate_image: b64가 없고 URL만 오면 내려받는다, outputDir 지정", async () => {
  const dir = await setupDir();
  const out = join(dir, "out");
  const f = fakeFetch({
    "POST /images/generations": { data: [{ url: "https://imgen.x.ai/a.jpg" }] },
    "GET https://imgen.x.ai/a.jpg": () => new Response(JPG),
  });
  const g = createGrokTools({ apiKey: "k", baseDir: dir, fetchImpl: f });
  const r = await g.call("generate_image", { prompt: "a", outputDir: out });
  assert.equal((await readdir(out)).length, 1);
  assert.match(text(r), /Estimated cost: ~\$0.04/);
});

test("edit 요청: 1장은 image, 여러 장은 images, file_id 혼합, 5장 초과 거절", () => {
  const one = buildImageEditRequest({ prompt: "sketch" }, [{ url: "https://a" }]);
  assert.deepEqual(one.image, { type: "image_url", url: "https://a" });
  const many = buildImageEditRequest({ prompt: "merge", aspect_ratio: "3:2" }, [{ url: "https://a" }, { file_id: "file_9" }]);
  assert.deepEqual(many.images, [{ type: "image_url", url: "https://a" }, { file_id: "file_9" }]);
  assert.equal(many.aspect_ratio, "3:2");
  assert.throws(() => buildImageEditRequest({ prompt: "x" }, Array(6).fill({ url: "https://a" })), /at most 5/);
  assert.throws(() => buildImageEditRequest({ prompt: "x" }, []), /1-5/);
});

test("edit_image 핸들러: 로컬 파일 → data URI, image_urls 별칭", async () => {
  const dir = await setupDir();
  await writeFile(join(dir, "a.jpg"), JPG);
  const f = fakeFetch({ "POST /images/edits": { data: [{ b64_json: JPG.toString("base64") }] } });
  const g = createGrokTools({ apiKey: "k", baseDir: dir, fetchImpl: f });
  const r = await g.call("edit_image", { prompt: "pencil sketch", image_urls: [join(dir, "a.jpg")] });
  assert.match(f.calls[0].body.image.url, /^data:image\/jpeg;base64,/);
  assert.match(text(r), /Sources \(1, in order\): \//);
  assert.match(text(r), /Estimated cost: ~\$0.06/); // auto = 편집은 medium
  await assert.rejects(() => g.call("edit_image", { prompt: "x", images: [join(dir, "a.gif")] }), /not found/);
});

// ============================================================
// 영상
// ============================================================

test("영상 요청 기본값: 1.5, 8초, 720p, 16:9, 오디오 기본(필드 생략)", () => {
  const b = buildVideoRequest({ prompt: "drone shot" });
  assert.deepEqual(b, { model: "grok-imagine-video-1.5", duration: 8, resolution: "720p", prompt: "drone shot", aspect_ratio: "16:9" });
  assert.equal(estimateVideoCost(b).toFixed(2), "1.12");
  const silent = buildVideoRequest({ prompt: "x", generate_audio: false, model: "grok-imagine-video-1.5-lite", resolution: "480p", duration: 5 });
  assert.equal(silent.generate_audio, false);
  assert.equal(estimateVideoCost(silent).toFixed(2), "0.10");
  assert.throws(() => buildVideoRequest({}), /'prompt' is required/);
  assert.throws(() => buildVideoRequest({ prompt: "x", duration: 16 }), /1 to 15/);
});

test("영상 요청: 이미지→영상은 aspect_ratio를 보내지 않고 prompt 없어도 됨", () => {
  const b = buildVideoRequest({}, { image: { url: "https://a.png" } });
  assert.equal(b.aspect_ratio, undefined);
  assert.deepEqual(b.image, { url: "https://a.png" });
  assert.equal(b.prompt, undefined);
});

test("영상 요청: lite는 레퍼런스·프레임 고정 불가, 레퍼런스는 720p까지", () => {
  assert.throws(
    () => buildVideoRequest({ prompt: "x", model: "grok-imagine-video-1.5-lite", reference_voices: ["eve"] }),
    /text-to-video and image-to-video only/
  );
  assert.throws(() => buildVideoRequest({ prompt: "x", model: "grok-imagine-video-1.5-lite" }, { last_frame: { url: "u" } }), /only/);
  assert.throws(() => buildVideoRequest({ prompt: "x", resolution: "1080p" }, { reference_images: [{ url: "u" }] }), /up to 720p/);
  assert.throws(() => buildVideoRequest({ prompt: "x", reference_voices: ["a", "b", "c", "d"] }), /at most 3/);
  assert.throws(() => buildVideoRequest({ prompt: "x" }, { reference_images: Array(15).fill({ url: "u" }) }), /at most 14/);
});

test("영상 요청: 레퍼런스·보이스·키프레임 형태", () => {
  const b = buildVideoRequest(
    { prompt: "The person from <IMAGE_1> waves", reference_voices: ["Eve"], duration: 12 },
    {
      image: { url: "https://first" },
      reference_images: [{ url: "https://p" }, { file_id: "file_2" }],
      keyframes: [{ ref: { url: "https://k1" }, timestamp_s: 3 }, { ref: { url: "https://k2" }, timestamp_s: 6 }],
      last_frame: { url: "https://first" },
    }
  );
  assert.deepEqual(b.reference_images, [{ url: "https://p" }, { file_id: "file_2" }]);
  assert.deepEqual(b.reference_audios, [{ voice_id: "Eve" }]);
  assert.deepEqual(b.keyframes, [{ image: { url: "https://k1" }, timestamp_s: 3 }, { image: { url: "https://k2" }, timestamp_s: 6 }]);
  const w = videoPromptWarnings(b);
  assert.ok(w.some((x) => /<AUDIO_0>/.test(x)));
  assert.ok(!w.some((x) => /reference images in the prompt/.test(x)));
  const w2 = videoPromptWarnings(buildVideoRequest({ prompt: "no tags" }, { image: { url: "f" }, reference_images: [{ url: "p" }] }));
  assert.ok(w2.some((x) => /<IMAGE_1>…<IMAGE_1>.*pinned first frame is <IMAGE_0>/.test(x)));
});

test("영상 요청: 키프레임 시각 검증 (범위, 1/3초 격자 충돌, 4개 한도)", () => {
  const k = (t) => ({ ref: { url: "u" }, timestamp_s: t });
  assert.throws(() => buildVideoRequest({ prompt: "x", duration: 6 }, { keyframes: [k(6)] }), /< duration/);
  assert.throws(() => buildVideoRequest({ prompt: "x" }, { keyframes: [k(0)] }), /> 0/);
  assert.throws(() => buildVideoRequest({ prompt: "x" }, { keyframes: [k(2), k(2.1)] }), /collide/);
  assert.throws(() => buildVideoRequest({ prompt: "x", duration: 15 }, { keyframes: [k(1), k(2), k(3), k(4), k(5)] }), /at most 4/);
  assert.doesNotThrow(() => buildVideoRequest({ prompt: "x" }, { keyframes: [k(2), k(2.34)] }));
});

function videoRoutes({ pendingTimes = 1, fail = false } = {}) {
  let polls = 0;
  return {
    "POST /videos/generations": { request_id: "req_1" },
    "POST /videos/edits": { request_id: "req_e" },
    "POST /videos/extensions": { request_id: "req_x" },
    "POST /files": { id: "file_up1" },
    "DELETE /files/*": { deleted: true },
    "GET /videos/*": () => {
      polls++;
      if (fail) return json({ status: "failed", error: { code: "invalid_argument", message: "bad image" } });
      if (polls <= pendingTimes) return json({ status: "pending" }, 202);
      return json({ status: "done", model: "grok-imagine-video-1.5", video: { url: "https://vidgen.x.ai/v.mp4", duration: 8, respect_moderation: true }, usage: { cost_in_usd_ticks: 11200000000 } });
    },
    "GET https://vidgen.x.ai/v.mp4": () => new Response(fakeMp4(8)),
  };
}

test("generate_video: 제출 → /v1/videos/{id} 폴링 → MP4 저장", async () => {
  const dir = await setupDir();
  const f = fakeFetch(videoRoutes({ pendingTimes: 2 }));
  const g = createGrokTools({ apiKey: "k", baseDir: dir, fetchImpl: f, pollIntervalMs: 1 });
  const r = await g.call("generate_video", { prompt: "drone shot over Seoul" });
  const polls = f.calls.filter((c) => c.method === "GET" && c.path.startsWith("/videos/"));
  assert.equal(polls.length, 3);
  assert.equal(polls[0].path, "/videos/req_1");
  const files = await readdir(join(dir, "generated_videos"));
  assert.equal(files.length, 1);
  assert.match(files[0], /^grok_video_.*\.mp4$/);
  assert.match(text(r), /mode text-to-video \| 8s \| 720p \| 16:9 \| audio on/);
  assert.match(text(r), /Cost: \$1.120/);
  assert.match(text(r), /request_id: req_1/);
});

test("generate_video: 실패 상태는 오류 코드와 request_id를 보여준다", async () => {
  const f = fakeFetch(videoRoutes({ fail: true }));
  const g = createGrokTools({ apiKey: "k", baseDir: await setupDir(), fetchImpl: f, pollIntervalMs: 1 });
  await assert.rejects(() => g.call("generate_video", { prompt: "x" }), /invalid_argument: bad image.*req_1/);
});

test("generate_video: 대기 한도 초과 → get_video 안내, wait=false → 바로 request_id", async () => {
  const dir = await setupDir();
  const f = fakeFetch(videoRoutes({ pendingTimes: 1000 }));
  const g = createGrokTools({ apiKey: "k", baseDir: dir, fetchImpl: f, pollIntervalMs: 5, videoTimeoutMs: 20 });
  await assert.rejects(() => g.call("generate_video", { prompt: "x" }), /get_video with request_id='req_1'/);
  const r = await g.call("generate_video", { prompt: "x", wait: false, model: "grok-imagine-video-1.5-lite", duration: 5, resolution: "480p" });
  assert.match(text(r), /submitted/);
  assert.match(text(r), /Estimated cost: ~\$0.10/);
});

test("get_video: pending이면 상태만, done이면 저장", async () => {
  const dir = await setupDir();
  const f = fakeFetch(videoRoutes({ pendingTimes: 1 }));
  const g = createGrokTools({ apiKey: "k", baseDir: dir, fetchImpl: f });
  assert.match(text(await g.call("get_video", { request_id: "req_1" })), /pending/);
  assert.match(text(await g.call("get_video", { request_id: "req_1" })), /Saved to: .*generated_videos/);
});

test("image_to_video: image 필수, image_url 별칭, 로컬 이미지 → data URI", async () => {
  const dir = await setupDir();
  await writeFile(join(dir, "still.png"), PNG);
  const f = fakeFetch(videoRoutes({ pendingTimes: 0 }));
  const g = createGrokTools({ apiKey: "k", baseDir: dir, fetchImpl: f, pollIntervalMs: 1 });
  await assert.rejects(() => g.call("image_to_video", { prompt: "x" }), /'image' is required/);
  const r = await g.call("image_to_video", { prompt: "waves crash", image_url: join(dir, "still.png") });
  const post = f.calls.find((c) => c.method === "POST");
  assert.match(post.body.image.url, /^data:image\/png;base64,/);
  assert.equal(post.body.aspect_ratio, undefined);
  assert.match(text(r), /mode image-to-video/);
});

test("edit_video: 로컬 MP4 → Files 업로드 → file_id로 편집 → 업로드 파일 삭제", async () => {
  const dir = await setupDir();
  await writeFile(join(dir, "clip.mp4"), fakeMp4(6));
  const f = fakeFetch(videoRoutes({ pendingTimes: 0 }));
  const g = createGrokTools({ apiKey: "k", baseDir: dir, fetchImpl: f, pollIntervalMs: 1 });
  const r = await g.call("edit_video", { prompt: "make the dress red; keep everything else", video: join(dir, "clip.mp4") });
  const up = f.calls.find((c) => c.path === "/files" && c.method === "POST");
  assert.ok(up.body instanceof FormData);
  assert.equal(up.body.get("purpose"), "assistants");
  const edit = f.calls.find((c) => c.path === "/videos/edits");
  assert.deepEqual(edit.body, { model: "grok-imagine-video", prompt: "make the dress red; keep everything else", video: { file_id: "file_up1" } });
  assert.ok(f.calls.some((c) => c.method === "DELETE" && c.path === "/files/file_up1"));
  assert.match(text(r), /\(6.0 s\)/);
});

test("edit_video: 8.7초 넘는 원본은 올린 뒤 바로 지우고 거절, URL은 그대로 전달", async () => {
  const dir = await setupDir();
  await writeFile(join(dir, "long.mp4"), fakeMp4(12));
  const f = fakeFetch(videoRoutes({ pendingTimes: 0 }));
  const g = createGrokTools({ apiKey: "k", baseDir: dir, fetchImpl: f, pollIntervalMs: 1 });
  await assert.rejects(() => g.call("edit_video", { prompt: "x", video: join(dir, "long.mp4") }), /12.00 s; the limit here is 8.7 s/);
  assert.ok(f.calls.some((c) => c.method === "DELETE"));
  await g.call("edit_video", { prompt: "x", video: "https://cdn.example.com/a.mp4" });
  assert.deepEqual(f.calls.find((c) => c.path === "/videos/edits").body.video, { url: "https://cdn.example.com/a.mp4" });
  await assert.rejects(() => g.call("edit_video", { prompt: "x", video: join(dir, "a.mov") }), /not found/);
});

test("extend_video: duration 2~10 (기본 6), 원본 최소 2초", async () => {
  const dir = await setupDir();
  await writeFile(join(dir, "clip.mp4"), fakeMp4(10));
  await writeFile(join(dir, "tiny.mp4"), fakeMp4(1));
  const f = fakeFetch(videoRoutes({ pendingTimes: 0 }));
  const g = createGrokTools({ apiKey: "k", baseDir: dir, fetchImpl: f, pollIntervalMs: 1 });
  const r = await g.call("extend_video", { prompt: "the cat leaps off", video: join(dir, "clip.mp4") });
  const ext = f.calls.find((c) => c.path === "/videos/extensions");
  assert.equal(ext.body.duration, 6);
  assert.match(text(r), /about 16.0 s total/);
  await assert.rejects(() => g.call("extend_video", { prompt: "x", video: join(dir, "clip.mp4"), duration: 11 }), /2 to 10/);
  await assert.rejects(() => g.call("extend_video", { prompt: "x", video: join(dir, "tiny.mp4") }), /at least 2 s/);
});

// ============================================================
// 음성
// ============================================================

test("TTS 요청: 기본 eve/auto/mp3, 형식·속도 검증", () => {
  assert.deepEqual(buildTtsRequest({ text: "안녕" }), { text: "안녕", language: "auto", voice_id: "eve" });
  const b = buildTtsRequest({ text: "hi", voice: "Leo", language: "ko", codec: "wav", sample_rate: 44100, speed: 1.2, text_normalization: true });
  assert.deepEqual(b, { text: "hi", language: "ko", voice_id: "leo", output_format: { codec: "wav", sample_rate: 44100 }, speed: 1.2, text_normalization: true });
  assert.throws(() => buildTtsRequest({ text: "x", speed: 2 }), /0.7-1.5/);
  assert.throws(() => buildTtsRequest({ text: "x", codec: "wav", bit_rate: 128000 }), /mp3 only/);
  assert.throws(() => buildTtsRequest({ text: "x".repeat(60001) }), /limit is 60000/);
  assert.throws(() => buildTtsRequest({ text: "x", codec: "ogg" }), /'codec' must be one of/);
});

test("text_to_speech 핸들러: 바이너리 오디오 저장", async () => {
  const dir = await setupDir();
  const f = fakeFetch({ "POST /tts": () => new Response(Buffer.from("ID3fakeaudio"), { headers: { "content-type": "audio/mpeg" } }) });
  const g = createGrokTools({ apiKey: "k", baseDir: dir, fetchImpl: f });
  const r = await g.call("text_to_speech", { text: "FLOWIT에 오신 걸 환영해요 [pause] 시작해 볼까요?", language: "ko", filename: "welcome.mp3" });
  assert.equal(await readFile(join(dir, "generated_audio", "welcome.mp3"), "utf8"), "ID3fakeaudio");
  assert.match(text(r), /voice eve \| language ko/);
});

test("transcribe_audio: multipart 필드, 파일은 마지막, 화자별 줄", async () => {
  const dir = await setupDir();
  await writeFile(join(dir, "meet.m4a"), Buffer.from("audio"));
  const f = fakeFetch({
    "POST /stt": {
      text: "안녕하세요 반갑습니다",
      language: "ko",
      duration: 3.4,
      words: [
        { text: "안녕하세요", start: 0.2, end: 0.9, speaker: 0 },
        { text: "반갑습니다", start: 1.5, end: 2.4, speaker: 1 },
        { text: ".", start: 2.4, end: 2.5, speaker: 1 },
      ],
    },
  });
  const g = createGrokTools({ apiKey: "k", baseDir: dir, fetchImpl: f });
  const r = await g.call("transcribe_audio", { audio: join(dir, "meet.m4a"), language: "ko", diarize: true, keyterms: ["FLOWIT"], save_json: true });
  const form = f.calls[0].body;
  const keys = [...form.keys()];
  assert.equal(keys[keys.length - 1], "file");
  assert.equal(form.get("diarize"), "true");
  assert.equal(form.get("keyterm"), "FLOWIT");
  assert.match(text(r), /\[00:00.2 S0\] 안녕하세요\n\[00:01.5 S1\] 반갑습니다\./);
  assert.match(text(r), /Full JSON/);
  await assert.rejects(() => g.call("transcribe_audio", { audio: join(dir, "meet.m4a"), format: true }), /requires 'language'/);
  await assert.rejects(() => g.call("transcribe_audio", { audio: "/nope.mp3" }), /not found/);
});

test("groupBySpeaker: 화자 없으면 시간만", () => {
  assert.deepEqual(groupBySpeaker([{ text: "a", start: 61.25, end: 62 }, { text: "b", start: 62, end: 63 }]), ["[01:01.3] a b"]);
});

// ============================================================
// 가이드·유틸
// ============================================================

test("가이드: 모든 주제 섹션이 있고 비어 있지 않다", async () => {
  for (const t of GUIDE_TOPICS.filter((x) => x !== "all")) {
    const s = await readGuide(ROOT, t);
    assert.ok(s.length > 200, `${t} too short`);
    assert.ok(!s.includes("<!-- guide:"), `${t} leaks next marker`);
  }
  const all = await readGuide(ROOT, "all");
  assert.match(all, /^# Grok 프롬프트·사용 가이드/);
  await assert.rejects(() => readGuide(ROOT, "nope"), /topic must be one of/);
});

test("grok_prompt_guide 도구는 API를 부르지 않는다", async () => {
  const f = fakeFetch({});
  const g = createGrokTools({ apiKey: "k", baseDir: ROOT, fetchImpl: f });
  const r = await g.call("grok_prompt_guide", { topic: "video_reference" });
  assert.match(text(r), /^\[Grok guide: video_reference\]/);
  assert.match(text(r), /<IMAGE_0>/);
  assert.equal(f.calls.length, 0);
});

test("유틸: MP4 길이, 이미지 형식, 비용 표시, file_id 판별", () => {
  assert.equal(probeMp4Duration(fakeMp4(8.5)), 8.5);
  assert.equal(probeMp4Duration(Buffer.from("no box here")), null);
  assert.equal(sniffImageExt(PNG), "png");
  assert.equal(sniffImageExt(JPG), "jpg");
  assert.equal(sniffImageExt(Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 ")])), "webp");
  assert.equal(usd(400000000), "$0.0400");
  assert.equal(usd(11200000000), "$1.120");
  assert.equal(usd(undefined), null);
  assert.ok(isFileId("file_7de029f4-eb66-42ee-87f8-b2a9d9e7466a"));
  assert.ok(!isFileId("/Users/a/file_x.png"));
});
