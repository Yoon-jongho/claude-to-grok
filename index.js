#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import OpenAI from "openai";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

// __dirname 설정 (ES 모듈용)
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Grok API 초기화
const apiKey = process.env.GROK_API_KEY;
if (!apiKey) {
  console.error("Error: GROK_API_KEY environment variable is required");
  process.exit(1);
}

const grok = new OpenAI({
  apiKey: apiKey,
  baseURL: "https://api.x.ai/v1",
});

// 이미지 다운로드 및 저장 함수
async function downloadAndSaveImage(imageUrl, filename) {
  try {
    const response = await fetch(imageUrl);
    if (!response.ok) {
      throw new Error(`Failed to download image: ${response.statusText}`);
    }

    const buffer = await response.arrayBuffer();
    const outputDir = path.join(__dirname, "generated_images");

    // 디렉토리가 없으면 생성 (이미 있다고 했지만 안전장치)
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    const filePath = path.join(outputDir, filename);
    fs.writeFileSync(filePath, Buffer.from(buffer));

    return filePath;
  } catch (error) {
    console.error(`Error saving image: ${error.message}`);
    throw error;
  }
}

// MCP 서버 생성
const server = new Server(
  {
    name: "grok-server",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// 사용 가능한 도구 목록
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "ask_grok",
        description:
          "Use Grok for search-integrated tasks, brainstorming, and reasoning. Grok has access to real-time web and X/Twitter data. Best for finding latest information, generating ideas, and optimization suggestions.",
        inputSchema: {
          type: "object",
          properties: {
            prompt: {
              type: "string",
              description: "The question or task for Grok",
            },
            context: {
              type: "string",
              description:
                "Optional: Additional context or code to analyze",
            },
            model: {
              type: "string",
              description:
                "Model to use: 'grok-4.3' (default, flagship) or 'grok-4.3-reasoning' (with extended reasoning)",
              enum: ["grok-4.3", "grok-4.3-reasoning"],
              default: "grok-4.3",
            },
          },
          required: ["prompt"],
        },
      },
      {
        name: "generate_video",
        description:
          "Generate videos using Grok's video generation model (grok-imagine-video). Creates short videos from text descriptions. Note: generation takes 1-3 minutes.",
        inputSchema: {
          type: "object",
          properties: {
            prompt: {
              type: "string",
              description: "Detailed description of the video to generate",
            },
            duration: {
              type: "number",
              description: "Video duration in seconds (1-15, default: 5)",
              minimum: 1,
              maximum: 15,
              default: 5,
            },
            aspect_ratio: {
              type: "string",
              description: "Aspect ratio (default: '16:9')",
              enum: ["16:9", "9:16", "1:1"],
              default: "16:9",
            },
            resolution: {
              type: "string",
              description: "Video resolution (default: '720p')",
              enum: ["480p", "720p"],
              default: "720p",
            },
          },
          required: ["prompt"],
        },
      },
      {
        name: "generate_image",
        description:
          "Generate new images from text prompts using Grok Imagine (grok-imagine-image-quality). Best for creating original artwork, illustrations, product mockups, and visual concepts from scratch.",
        inputSchema: {
          type: "object",
          properties: {
            prompt: {
              type: "string",
              description: "Detailed description of the image to generate",
            },
            n: {
              type: "number",
              description: "Number of images to generate (1-4, default: 1)",
              minimum: 1,
              maximum: 4,
              default: 1,
            },
          },
          required: ["prompt"],
        },
      },
      {
        name: "edit_image",
        description:
          "Edit or transform images using Grok Imagine (grok-imagine-image-quality). Accepts 1-3 source images and applies changes based on text description. Use for style transfer, adding/removing elements, scene composition, or combining multiple subjects.",
        inputSchema: {
          type: "object",
          properties: {
            prompt: {
              type: "string",
              description: "Description of the desired edit or transformation",
            },
            image_urls: {
              type: "array",
              description:
                "Array of 1-3 source image URLs or base64 data URIs (e.g. data:image/png;base64,...)",
              items: { type: "string" },
              minItems: 1,
              maxItems: 3,
            },
          },
          required: ["prompt", "image_urls"],
        },
      },
      {
        name: "image_to_video",
        description:
          "Animate a still image into a video using Grok Imagine (grok-imagine-video). The source image becomes the starting frame of the video. Best for adding motion to existing images, creating animated scenes, or bringing photos to life.",
        inputSchema: {
          type: "object",
          properties: {
            prompt: {
              type: "string",
              description: "Description of the motion or animation to apply to the image",
            },
            image_url: {
              type: "string",
              description: "URL of the source image to animate",
            },
            duration: {
              type: "number",
              description: "Video duration in seconds (1-15, default: 5)",
              minimum: 1,
              maximum: 15,
              default: 5,
            },
            aspect_ratio: {
              type: "string",
              description: "Aspect ratio (default: '16:9')",
              enum: ["16:9", "9:16", "1:1"],
              default: "16:9",
            },
          },
          required: ["prompt", "image_url"],
        },
      },
    ],
  };
});

// 도구 실행 핸들러
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    if (name === "ask_grok") {
      const { prompt, context, model = "grok-4.3" } = args;

      // 모델 선택
      const modelName = model === "grok-4.3-reasoning" ? "grok-4-fast-reasoning" : "grok-4.3";

      // 프롬프트 구성
      const messages = [
        {
          role: "system",
          content: "You are Grok, a helpful AI assistant with access to real-time information.",
        },
      ];

      if (context) {
        messages.push({
          role: "user",
          content: `Context:\n\`\`\`\n${context}\n\`\`\`\n\nTask: ${prompt}`,
        });
      } else {
        messages.push({
          role: "user",
          content: prompt,
        });
      }

      // Grok API 호출
      const completion = await grok.chat.completions.create({
        model: modelName,
        messages: messages,
        temperature: 0.7,
      });

      const response = completion.choices[0].message.content;

      return {
        content: [
          {
            type: "text",
            text: `[Grok ${model === "grok-4.3-reasoning" ? "4.3 (Reasoning)" : "4.3"}]\n\n${response}`,
          },
        ],
      };
    }

    if (name === "generate_video") {
      const { prompt, duration = 5, aspect_ratio = "16:9", resolution = "720p" } = args;

      const headers = {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`,
      };

      // 영상 생성 요청
      const genResponse = await fetch("https://api.x.ai/v1/videos/generations", {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: "grok-imagine-video",
          prompt,
          duration,
          aspect_ratio,
          resolution,
        }),
      });

      if (!genResponse.ok) {
        const err = await genResponse.text();
        throw new Error(`Video generation request failed: ${err}`);
      }

      const { request_id } = await genResponse.json();

      // 완료될 때까지 polling (최대 5분)
      const maxWait = 300000;
      const pollInterval = 5000;
      const startTime = Date.now();

      while (Date.now() - startTime < maxWait) {
        await new Promise((r) => setTimeout(r, pollInterval));

        const pollResponse = await fetch(
          `https://api.x.ai/v1/videos/generations/${request_id}`,
          { headers }
        );

        if (!pollResponse.ok) {
          throw new Error(`Polling failed: ${pollResponse.statusText}`);
        }

        const result = await pollResponse.json();

        if (result.status === "done") {
          const videoUrl = result.video?.url || result.url;
          return {
            content: [
              {
                type: "text",
                text: `[Grok Video Generation]\n\nPrompt: ${prompt}\nDuration: ${duration}s | Aspect ratio: ${aspect_ratio} | Resolution: ${resolution}\n\nVideo URL (temporary): ${videoUrl}`,
              },
            ],
          };
        }

        if (result.status === "failed") {
          throw new Error(`Video generation failed: ${result.error || "Unknown error"}`);
        }
      }

      throw new Error("Video generation timed out after 5 minutes");
    }

    if (name === "generate_image") {
      const {
        prompt,
        n = 1,
      } = args;

      // Grok 이미지 생성 API 호출
      const imageResponse = await grok.images.generate({
        model: "grok-imagine-image-quality",
        prompt: prompt,
        n: n,
      });

      // 생성된 이미지 URL들을 수집
      const imageUrls = imageResponse.data.map((img) => img.url);

      // 이미지 다운로드 및 저장
      const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
      const savedFiles = [];

      for (let i = 0; i < imageUrls.length; i++) {
        const filename = `grok_${timestamp}_${i + 1}.jpeg`;
        try {
          const filePath = await downloadAndSaveImage(imageUrls[i], filename);
          savedFiles.push({ url: imageUrls[i], path: filePath });
        } catch (error) {
          console.error(`Failed to save image ${i + 1}: ${error.message}`);
          savedFiles.push({ url: imageUrls[i], path: null, error: error.message });
        }
      }

      // 결과 구성
      const content = [
        {
          type: "text",
          text: `[Grok Image Generation]\n\nGenerated ${n} image${n > 1 ? "s" : ""} using grok-imagine-image-quality\n\nPrompt: ${prompt}\n\nSaved Images:`,
        },
      ];

      // 각 이미지 정보를 텍스트로 추가
      savedFiles.forEach((file, index) => {
        if (file.path) {
          content.push({
            type: "text",
            text: `\n${index + 1}. Saved to: ${file.path}\n   URL: ${file.url}`,
          });
        } else {
          content.push({
            type: "text",
            text: `\n${index + 1}. Failed to save (${file.error})\n   URL: ${file.url}`,
          });
        }
      });

      return {
        content: content,
      };
    }

    if (name === "edit_image") {
      const { prompt, image_urls } = args;

      const requestBody = {
        model: "grok-imagine-image-quality",
        prompt,
      };

      if (image_urls.length === 1) {
        requestBody.image = { url: image_urls[0], type: "image_url" };
      } else {
        requestBody.images = image_urls.map((url) => ({ url, type: "image_url" }));
      }

      const editResponse = await fetch("https://api.x.ai/v1/images/edits", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(requestBody),
      });

      if (!editResponse.ok) {
        const err = await editResponse.text();
        throw new Error(`Image edit request failed: ${err}`);
      }

      const editData = await editResponse.json();
      const resultUrls = editData.data.map((img) => img.url);

      const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
      const savedFiles = [];

      for (let i = 0; i < resultUrls.length; i++) {
        const filename = `grok_edit_${timestamp}_${i + 1}.jpeg`;
        try {
          const filePath = await downloadAndSaveImage(resultUrls[i], filename);
          savedFiles.push({ url: resultUrls[i], path: filePath });
        } catch (error) {
          savedFiles.push({ url: resultUrls[i], path: null, error: error.message });
        }
      }

      const content = [
        {
          type: "text",
          text: `[Grok Image Edit]\n\nPrompt: ${prompt}\nSource images: ${image_urls.length}\n\nEdited Images:`,
        },
      ];

      savedFiles.forEach((file, index) => {
        if (file.path) {
          content.push({
            type: "text",
            text: `\n${index + 1}. Saved to: ${file.path}\n   URL: ${file.url}`,
          });
        } else {
          content.push({
            type: "text",
            text: `\n${index + 1}. Failed to save (${file.error})\n   URL: ${file.url}`,
          });
        }
      });

      return { content };
    }

    if (name === "image_to_video") {
      const { prompt, image_url, duration = 5, aspect_ratio = "16:9" } = args;

      const headers = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      };

      const genResponse = await fetch("https://api.x.ai/v1/videos/generations", {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: "grok-imagine-video",
          prompt,
          image: { url: image_url },
          duration,
          aspect_ratio,
        }),
      });

      if (!genResponse.ok) {
        const err = await genResponse.text();
        throw new Error(`Image-to-video request failed: ${err}`);
      }

      const { request_id } = await genResponse.json();

      const maxWait = 300000;
      const pollInterval = 5000;
      const startTime = Date.now();

      while (Date.now() - startTime < maxWait) {
        await new Promise((r) => setTimeout(r, pollInterval));

        const pollResponse = await fetch(
          `https://api.x.ai/v1/videos/generations/${request_id}`,
          { headers }
        );

        if (!pollResponse.ok) {
          throw new Error(`Polling failed: ${pollResponse.statusText}`);
        }

        const result = await pollResponse.json();

        if (result.status === "done") {
          const videoUrl = result.video?.url || result.url;
          return {
            content: [
              {
                type: "text",
                text: `[Grok Image-to-Video]\n\nSource image: ${image_url}\nPrompt: ${prompt}\nDuration: ${duration}s | Aspect ratio: ${aspect_ratio}\n\nVideo URL (temporary): ${videoUrl}`,
              },
            ],
          };
        }

        if (result.status === "failed") {
          throw new Error(`Video generation failed: ${result.error || "Unknown error"}`);
        }
      }

      throw new Error("Image-to-video generation timed out after 5 minutes");
    }

    throw new Error(`Unknown tool: ${name}`);
  } catch (error) {
    return {
      content: [
        {
          type: "text",
          text: `Error calling Grok: ${error.message}`,
        },
      ],
      isError: true,
    };
  }
});

// 서버 시작
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Grok MCP server running");
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
