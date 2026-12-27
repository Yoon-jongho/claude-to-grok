#!/usr/bin/env node
// ============================================================
// claude-to-grok MCP 서버 (v2.0.0)
//
// 도구 12개 — 정의·핸들러는 lib/ 아래에 있다
//   텍스트   ask_grok, grok_deep_research                     (lib/text.js)
//   가이드   grok_prompt_guide                                (lib/tools.js + GROK_GUIDE.md)
//   이미지   generate_image, edit_image                       (lib/imagine.js)
//   영상     generate_video, image_to_video, edit_video, extend_video, get_video
//   음성     text_to_speech, transcribe_audio                 (lib/voice.js)
//
// 주의: MCP stdio 서버이므로 stdout(console.log)에 아무것도 쓰지 않는다.
// ============================================================

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { createGrokTools } from "./lib/tools.js";

const VERSION = "2.0.0";
const __dirname = dirname(fileURLToPath(import.meta.url));

// .env가 있으면 읽는다 (Node 20.12+ 내장, 의존성 없음). 환경변수가 이미 있으면 그쪽이 우선
const envPath = join(__dirname, ".env");
if (existsSync(envPath) && typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(envPath);
  } catch (e) {
    console.error(`Warning: could not read .env (${e.message})`);
  }
}

const apiKey = process.env.GROK_API_KEY || process.env.XAI_API_KEY;
if (!apiKey) {
  console.error("Error: GROK_API_KEY (or XAI_API_KEY) environment variable is required");
  process.exit(1);
}

const num = (v, d) => (v && Number.isFinite(Number(v)) ? Number(v) : d);

const grok = createGrokTools({
  apiKey,
  baseDir: __dirname,
  videoTimeoutMs: num(process.env.GROK_VIDEO_TIMEOUT_MS, 600000),
  textTimeoutMs: num(process.env.GROK_TEXT_TIMEOUT_MS, 900000),
});

const server = new Server({ name: "grok-server", version: VERSION }, { capabilities: { tools: {} } });

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: grok.tools }));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  try {
    return await grok.call(name, args);
  } catch (error) {
    return {
      content: [{ type: "text", text: `Error calling Grok (${name}): ${error.message}` }],
      isError: true,
    };
  }
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(`Grok MCP server running (v${VERSION}, ${grok.tools.length} tools)`);
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
