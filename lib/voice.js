// ============================================================
// lib/voice.js — Grok Voice 도구
//
//   text_to_speech    POST /v1/tts — 28개 보이스, 20개 언어+auto, 말투 태그([pause], <whisper> …)
//   transcribe_audio  POST /v1/stt — grok-voice-transcribe-2.0, 화자 분리·단어 타임스탬프
// ============================================================

import { readFile, stat } from "fs/promises";
import { join, extname, basename } from "path";
import {
  expandPath,
  isUrl,
  resolveOutputDir,
  saveBuffer,
  stamp,
  requireString,
  oneOf,
  AUDIO_MIME,
} from "./common.js";

export const VOICES = {
  eve: "Energetic, upbeat; British accent (default)",
  ara: "Warm and friendly",
  rex: "Confident and clear",
  sal: "Smooth and balanced",
  leo: "Authoritative; British accent",
  carina: "Soft, empathetic; wellness, support",
  zagan: "Powerful, dramatic; characters, narration",
  helix: "Bold, energetic; commentary, podcasts",
  orion: "Rich, cinematic; narration, audiobooks",
  luna: "Gentle, nurturing; education, assistants",
  iris: "Friendly, upbeat; sales support",
  altair: "Elegant, premium; advertising, narration",
  zenith: "Sharp, focused; sales, advertising",
  perseus: "Strong, trustworthy; advertising, narration",
  helios: "Upbeat, versatile; assistant, wellness",
  lux: "Calm, wise; wellness, narration",
  kepler: "Inventive, charismatic; advertising, podcasts",
  rigel: "Precise, professional; Australian accent",
  cosmo: "Bright, curious; education, podcasts",
  celeste: "Compassionate, reassuring; support",
  ursa: "Warm, steadfast; assistant, podcasts",
  sirius: "Witty, playful; commentary, characters",
  lumen: "Warm, articulate; education, advertising",
  castor: "Down-to-earth, easygoing; sales, support",
  naksh: "Thoughtful, wise; Indian accent",
  atlas: "Confident, commanding; sales, assistant",
  aurora: "Serene, radiant; support, assistant",
  liora: "Calm, luminous; wellness, assistant",
};

export const TTS_CODECS = ["mp3", "wav", "pcm", "mulaw", "alaw"];
export const TTS_SAMPLE_RATES = [8000, 16000, 22050, 24000, 44100, 48000];
export const TTS_BIT_RATES = [32000, 64000, 96000, 128000, 192000];
const TTS_MAX_CHARS = 60000;
const TTS_USD_PER_CHAR = 15 / 1e6;
const STT_EXT = ["wav", "mp3", "ogg", "opus", "flac", "aac", "mp4", "m4a", "mkv"];
const STT_MAX_BYTES = 500 * 1024 * 1024;

// ------------------------------------------------------------
// 순수 함수
// ------------------------------------------------------------

export function buildTtsRequest(args = {}) {
  const text = requireString(args.text, "text");
  if (text.length > TTS_MAX_CHARS) throw new Error(`'text' is ${text.length} characters; the limit is ${TTS_MAX_CHARS}`);
  const body = { text, language: args.language || "auto" };
  body.voice_id = (args.voice || args.voice_id || "eve").toLowerCase();
  const codec = oneOf(args.codec ?? "mp3", TTS_CODECS, "codec");
  const fmt = { codec };
  if (args.sample_rate !== undefined) fmt.sample_rate = oneOf(Number(args.sample_rate), TTS_SAMPLE_RATES, "sample_rate");
  if (args.bit_rate !== undefined) {
    if (codec !== "mp3") throw new Error("'bit_rate' applies to mp3 only");
    fmt.bit_rate = oneOf(Number(args.bit_rate), TTS_BIT_RATES, "bit_rate");
  }
  if (Object.keys(fmt).length > 1 || codec !== "mp3") body.output_format = fmt;
  if (args.speed !== undefined) {
    const s = Number(args.speed);
    if (!(s >= 0.7 && s <= 1.5)) throw new Error("'speed' must be 0.7-1.5");
    body.speed = s;
  }
  if (args.text_normalization) body.text_normalization = true;
  if (args.replace) {
    if (typeof args.replace !== "object" || Array.isArray(args.replace)) throw new Error("'replace' must be an object {phrase: respelling}");
    const n = Object.keys(args.replace).length;
    if (n > 200) throw new Error(`'replace' accepts at most 200 entries (got ${n})`);
    body.replace = args.replace;
  }
  return body;
}

const fmtTime = (s) => {
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${(s - m * 60).toFixed(1).padStart(4, "0")}`;
};

/** words[] (speaker 포함) → 화자별 줄 */
export function groupBySpeaker(words = []) {
  const lines = [];
  let cur = null;
  for (const w of words) {
    const sp = w.speaker ?? null;
    if (!cur || cur.speaker !== sp) {
      cur = { speaker: sp, start: w.start, end: w.end, text: w.text };
      lines.push(cur);
    } else {
      cur.text += /^[,.!?;:%)]/.test(w.text) ? w.text : ` ${w.text}`;
      cur.end = w.end;
    }
  }
  return lines.map((l) => `[${fmtTime(l.start ?? 0)}${l.speaker !== null ? ` S${l.speaker}` : ""}] ${l.text}`);
}

// ------------------------------------------------------------
// 핸들러
// ------------------------------------------------------------

export function createVoiceHandlers({ client, baseDir, now = () => new Date() }) {
  const audioDir = join(baseDir, "generated_audio");

  async function textToSpeech(args = {}) {
    const body = buildTtsRequest(args);
    const res = await client.request("POST", "/tts", { json: body, raw: true, label: "Grok TTS", timeoutMs: 900000 });
    const buf = Buffer.from(await res.arrayBuffer());
    const codec = body.output_format?.codec || "mp3";
    const dir = await resolveOutputDir(args.outputDir, audioDir, baseDir);
    const name = args.filename ? basename(args.filename).replace(/\.[^.]+$/, "") : `grok_tts_${stamp(now)}`;
    const path = await saveBuffer(dir, `${name}.${codec}`, buf);
    const est = body.text.length * TTS_USD_PER_CHAR;
    const lines = [
      `[Grok TTS | voice ${body.voice_id} | language ${body.language}]`,
      "",
      `Saved to: ${path} (${(buf.length / 1024).toFixed(1)} KB, ${codec}${body.output_format?.sample_rate ? ` ${body.output_format.sample_rate} Hz` : ""})`,
      `Characters: ${body.text.length.toLocaleString("en-US")} · Estimated cost: ~$${est < 0.01 ? est.toFixed(4) : est.toFixed(3)}`,
    ];
    if (!VOICES[body.voice_id]) lines.push(`Note: '${body.voice_id}' is not a built-in voice (custom voice?).`);
    return { content: [{ type: "text", text: lines.join("\n") }] };
  }

  async function transcribeAudio(args = {}) {
    const src = requireString(args.audio, "audio");
    const form = new FormData();
    form.append("model", args.model || "grok-voice-transcribe-2.0");
    if (args.language) form.append("language", args.language);
    if (args.diarize) form.append("diarize", "true");
    if (args.format) {
      if (!args.language) throw new Error("'format' (numbers/currency to written form) requires 'language'");
      form.append("format", "true");
    }
    if (args.filler_words) form.append("filler_words", "true");
    if ((args.keyterms || []).length > 100) throw new Error("'keyterms' accepts at most 100 terms");
    for (const k of args.keyterms || []) {
      const t = String(k).trim();
      if (t.length > 50) throw new Error(`keyterm too long (max 50 chars): ${t}`);
      form.append("keyterm", t);
    }

    let label = src;
    if (isUrl(src)) {
      form.append("url", src);
    } else {
      const path = expandPath(src, baseDir);
      let s;
      try {
        s = await stat(path);
      } catch {
        throw new Error(`Audio file not found: ${path}`);
      }
      if (s.size > STT_MAX_BYTES) throw new Error(`Audio file is ${(s.size / 1048576).toFixed(0)} MB; the limit is 500 MB`);
      const ext = extname(path).slice(1).toLowerCase();
      if (!STT_EXT.includes(ext)) throw new Error(`Unsupported audio format '.${ext}' (use ${STT_EXT.join(", ")})`);
      form.append("file", new Blob([await readFile(path)], { type: AUDIO_MIME[ext] || "application/octet-stream" }), basename(path));
      label = path;
    }

    const r = await client.postForm("/stt", form, { label: "Grok STT", timeoutMs: 900000 });
    const lines = [
      `[Grok STT | ${args.model || "grok-voice-transcribe-2.0"}]`,
      "",
      `Source: ${label}`,
      `Language: ${r.language || args.language || "?"} · Duration: ${r.duration !== undefined ? `${Number(r.duration).toFixed(1)} s` : "?"}`,
      "",
    ];
    if (args.diarize && Array.isArray(r.words) && r.words.length) {
      lines.push(...groupBySpeaker(r.words));
    } else {
      lines.push(r.text || "(no speech detected)");
    }
    if (args.save_json) {
      const dir = await resolveOutputDir(args.outputDir, audioDir, baseDir);
      const path = await saveBuffer(dir, `grok_stt_${stamp(now)}.json`, Buffer.from(JSON.stringify(r, null, 2)));
      lines.push("", `Full JSON (word timestamps): ${path}`);
    }
    return { content: [{ type: "text", text: lines.join("\n") }] };
  }

  return { text_to_speech: textToSpeech, transcribe_audio: transcribeAudio };
}

// ------------------------------------------------------------
// 도구 정의
// ------------------------------------------------------------

export function voiceToolDefinitions() {
  return [
    {
      name: "text_to_speech",
      description: `Text to speech with Grok Voice (POST /v1/tts). 28 voices, any voice speaks any language (Korean 'ko', English 'en', Japanese 'ja', … or 'auto'). Saves MP3 (default) / WAV / PCM locally. $15 per 1M characters, up to 60,000 characters per call.

Voices (pick by tone): eve (default, upbeat, British) · ara (warm) · rex (confident) · sal (smooth) · leo (authoritative) · orion (cinematic narration) · luna (gentle, education) · altair (premium ads) · kepler (charismatic podcasts) · celeste (reassuring support) · sirius (witty) · atlas (commanding) … full list: grok_prompt_guide topic='voice'.

Expression tags inside text: inline [pause] [long-pause] [laugh] [chuckle] [sigh] [breath]; wrapping <whisper>…</whisper> <soft> <loud> <slow> <fast> <emphasis> <higher-pitch> <lower-pitch> <sing-song>. Use natural punctuation for pacing, wrap whole phrases (not single words), combine tags sparingly. Formats: web → mp3 24 kHz, post-production → wav 44.1/48 kHz, telephony → mulaw/alaw 8 kHz.`,
      inputSchema: {
        type: "object",
        properties: {
          text: { type: "string", description: "Text to speak (≤60,000 chars), may include speech tags" },
          voice: { type: "string", description: "Voice ID (default 'eve'); built-in list in description, or a custom voice ID" },
          language: { type: "string", description: "BCP-47 code ('ko', 'en', 'ja', 'pt-BR', …) or 'auto' (default)" },
          codec: { type: "string", enum: TTS_CODECS, default: "mp3" },
          sample_rate: { type: "integer", enum: TTS_SAMPLE_RATES, description: "Default 24000" },
          bit_rate: { type: "integer", enum: TTS_BIT_RATES, description: "MP3 only (default 128000)" },
          speed: { type: "number", minimum: 0.7, maximum: 1.5, description: "0.7-1.5 (default 1.0)" },
          text_normalization: { type: "boolean", description: "Speak numbers, abbreviations and symbols as words" },
          replace: { type: "object", description: "Pronunciation map {phrase: respelling or IPA}, e.g. {\"FLOWIT\": \"flow it\"}" },
          filename: { type: "string", description: "Optional file name (without folder)" },
          outputDir: { type: "string", description: "Optional absolute output folder (default generated_audio/)" },
        },
        required: ["text"],
      },
    },
    {
      name: "transcribe_audio",
      description: `Speech to text with Grok Voice Transcribe 2.0 (POST /v1/stt). Local file (wav, mp3, ogg, opus, flac, aac, m4a, mp4, mkv; ≤500 MB) or https URL. 25 languages. $0.10 per hour of audio.

Options: diarize (speaker labels per line), language (improves accuracy; required for format), format (spoken numbers/currency → written), keyterms (names and jargon to bias toward, ≤100), filler_words (keep 'um/uh'), save_json (word-level timestamps to a file).`,
      inputSchema: {
        type: "object",
        properties: {
          audio: { type: "string", description: "Absolute local path or https URL of the audio/video file" },
          language: { type: "string", description: "Language code such as 'ko' or 'en'" },
          diarize: { type: "boolean", description: "Label speakers (S0, S1, …)" },
          format: { type: "boolean", description: "Write numbers and currency in written form (needs language)" },
          keyterms: { type: "array", items: { type: "string" }, maxItems: 100, description: "Terms to recognize (product names, people, jargon)" },
          filler_words: { type: "boolean", description: "Keep filler words" },
          save_json: { type: "boolean", description: "Save the full JSON with word timestamps" },
          outputDir: { type: "string", description: "Optional absolute folder for save_json" },
        },
        required: ["audio"],
      },
    },
  ];
}
