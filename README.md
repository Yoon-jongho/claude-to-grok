# Claude-to-Grok MCP Server

Claude에서 xAI Grok을 MCP(Model Context Protocol) 서버로 쓰는 Agent-to-Agent 통합 프로젝트 (v2.0.0)

## 🎯 프로젝트 목적

- **Claude**: 메인 AI (코딩, 디버깅, 파일 작업)
- **Grok**: 실시간 웹·X 검색, 멀티 에이전트 리서치, 이미지·영상 생성, 음성

## ✨ 도구 12개

| 분류 | 도구 | 모델 | 하는 일 |
|---|---|---|---|
| 텍스트 | `ask_grok` | grok-4.7 (기본) / 4.3 / build-0.1 / 4.6 | 실시간 웹·X 검색, 추론, 브레인스토밍, 코드 리뷰, 이미지 보고 답하기, JSON 구조화 출력 |
| | `grok_deep_research` | grok-4.20-multi-agent | 에이전트 4명 또는 16명이 검색·교차 확인 후 리포트 작성 |
| 가이드 | `grok_prompt_guide` | — (무료) | 공식 문서 기반 프롬프트·사용 가이드를 주제별로 반환 |
| 이미지 | `generate_image` | grok-imagine-image-2.0 | 텍스트 → 이미지 1~10장, 1k/2k, quality low/medium |
| | `edit_image` | grok-imagine-image-2.0 | 원본 1~5장 편집·스타일 변환·합성 |
| 영상 | `generate_video` | grok-imagine-video-1.5 / 1.5-lite | 텍스트·이미지·레퍼런스(14장)·보이스(3개)·첫/끝 프레임·키프레임 → 영상 + 오디오 |
| | `image_to_video` | grok-imagine-video-1.5 | 사진 한 장을 움직이는 영상으로 |
| | `edit_video` | grok-imagine-video | 기존 영상(≤8.7초) 수정 |
| | `extend_video` | grok-imagine-video | 기존 영상 뒤에 2~10초 이어 붙이기 |
| | `get_video` | — | 오래 걸린 영상 작업을 request_id로 받아오기 |
| 음성 | `text_to_speech` | Grok Voice TTS | 28개 보이스, 20개 언어, 말투 태그 |
| | `transcribe_audio` | grok-voice-transcribe-2.0 | 음성·영상 → 텍스트, 화자 분리 |

결과물(이미지·영상·음성)은 xAI의 임시 URL 대신 **로컬에 바로 저장**된다: `generated_images/`, `generated_videos/`, `generated_audio/`.

## 🆕 v2.0.0에서 바뀐 점

- **`ask_grok`이 진짜로 검색한다.** Chat Completions(Legacy) → **Responses API + `web_search`·`x_search` 서버 도구**. 예전 버전은 검색 도구를 켜지 않아 학습 데이터로만 답했다. 이제 답에 출처 URL이 붙는다.
- 모델 갱신: 기본 **grok-4.7** (500K, 추론 low~xhigh), grok-4.3(1M, 저가), grok-build-0.1(코딩).
- 검색 필터: 도메인 허용/제외, X 계정 허용/제외, 날짜 범위, 이미지·영상 이해, 검색 라운드 상한.
- 추론 강도, 코드 실행, 이미지 입력, JSON Schema 구조화 출력, `previous_response_id` 이어 묻기, 사용량·실제 비용 표시.
- **새 도구**: `grok_deep_research`, `grok_prompt_guide`, `edit_video`, `extend_video`, `get_video`, `text_to_speech`, `transcribe_audio`.
- 이미지: `grok-imagine-image-quality`가 **2026-11-02 은퇴** → `grok-imagine-image-2.0` + `quality`/`resolution`/`aspect_ratio`, 편집 원본 최대 5장, 로컬 파일 입력.
- 영상: 1.5-lite 추가, 1080p, 오디오 on/off, 레퍼런스·보이스·프레임 고정·키프레임, 결과 MP4 자동 저장. 상태 확인 주소 오류(`/videos/generations/{id}` → `/videos/{id}`) 수정.
- 코드를 `lib/`로 나누고 가짜 응답 테스트 40개를 붙였다 (`npm test`, API 호출 없음). `openai` 패키지 의존성 제거.

## 🛠 기술 스택

- **Runtime**: Node.js 20.12+ (내장 fetch·FormData·`process.loadEnvFile` 사용)
- **MCP SDK**: @modelcontextprotocol/sdk
- **AI API**: xAI API (`https://api.x.ai/v1` — Responses, Imagine, Voice, Files)

## 📦 설치

### 1. 준비

- Node.js 20.12 이상
- xAI API 키 ([console.x.ai](https://console.x.ai) → API Keys). 선불 크레딧이 있어야 호출된다.

### 2. 클론·설치

```bash
git clone https://github.com/Yoon-jongho/claude-to-grok.git
cd claude-to-grok
npm install
```

### 3. API 키

셋 중 하나:

```bash
# (a) 셸 환경변수
echo 'export GROK_API_KEY="xai-..."' >> ~/.zshrc && source ~/.zshrc

# (b) 서버 폴더의 .env (git에 안 올라감)
cp .env.example .env   # 그리고 GROK_API_KEY= 뒤에 키 입력

# (c) MCP 설정의 env (아래 4·5번)
```

`XAI_API_KEY`라는 이름도 받는다.

### 4. Claude Desktop

`~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "claude-to-grok": {
      "command": "/Users/YOUR_USERNAME/.nvm/versions/node/v22.14.0/bin/node",
      "args": ["/ABSOLUTE_PATH/claude-to-grok/index.js"],
      "env": { "GROK_API_KEY": "your-api-key-here" }
    }
  }
}
```

### 5. Claude Code

```bash
claude mcp add claude-to-grok --env GROK_API_KEY=your-api-key-here -- \
  /Users/YOUR_USERNAME/.nvm/versions/node/v22.14.0/bin/node /ABSOLUTE_PATH/claude-to-grok/index.js
```

### 6. 재시작

Claude Desktop은 완전히 종료(`Cmd+Q`) 후 다시 열기. Claude Code는 세션을 새로 시작.

### 선택 환경변수

| 변수 | 기본 | 뜻 |
|---|---|---|
| `GROK_TEXT_TIMEOUT_MS` | 900000 (15분) | 텍스트 요청 대기 한도 (xAI 권장 900초 이상) |
| `GROK_VIDEO_TIMEOUT_MS` | 600000 (10분) | 영상 완료 대기 한도. 넘으면 `get_video`로 이어 받기 |

## 🚀 사용 예시

### 검색 (ask_grok)

```
ask_grok
prompt: "Next.js 16.1 업그레이드 시 깨지는 부분과 X에서 개발자들이 겪은 문제를 표로"
allowed_domains: ["nextjs.org", "github.com"]
from_date: "2026-09-01"
reasoning_effort: "medium"
```

```
ask_grok
prompt: "이 화면의 UX 문제 5개와 고칠 방법"
images: ["/Users/me/Desktop/screen.png"]
search: "off"
```

```
ask_grok
prompt: "최신 Node.js LTS 3개 버전을 배열로"
json_schema: { "type": "object", "properties": { "releases": { "type": "array", "items": { "type": "object",
  "properties": { "version": {"type":"string"}, "date": {"type":"string","format":"date"}, "url": {"type":"string"} },
  "required": ["version","date","url"] } } }, "required": ["releases"] }
model: "grok-4.3"
```

결과 끝에 `Sources`, 사용량(`Usage: input · output (reasoning) · 검색 횟수 · cost`), `Response ID`가 붙는다. 이어 물으려면 `previous_response_id`에 그 ID를 넣는다.

### 딥 리서치

```
grok_deep_research
prompt: "2026년 AI 코딩 에이전트 도구 비교: 표(이름/가격/지원 IDE/강점/약점/출처)와 추천 1개"
agents: 16
```

### 이미지

```
generate_image
prompt: "A matte white ceramic mug of black coffee on a light oak desk next to an open notebook,
         seen from a 45-degree three-quarter view at desk height. Soft morning window light from the left,
         warm shadows. 35mm photo, the mug sharp and the notebook slightly soft."
aspect_ratio: "3:2"
resolution: "2k"
quality: "medium"
```

```
edit_image
prompt: "Replace the metal watch strap with brown leather with cream stitching. Keep the same wrist, cuff, angle and desk."
images: ["/Users/me/Desktop/watch.jpg"]
```

### 영상

```
generate_video
prompt: "A drone shot slowly rising above cherry blossoms along a river in Seoul at golden hour,
         petals drifting in the breeze, soft wind and distant city hum"
model: "grok-imagine-video-1.5-lite"     # 시안은 lite 480p로 싸게
resolution: "480p"
duration: 6
```

```
generate_video
prompt: "The presenter from <IMAGE_0> holds the bottle from <IMAGE_1> and says, speaking with the voice from <AUDIO_0>:
         \"Stay cold. All day.\" Slow push-in, bright studio light."
reference_images: ["/path/presenter.png", "/path/bottle.png"]
reference_voices: ["ara"]
aspect_ratio: "9:16"
duration: 8
```

### 음성

```
text_to_speech
text: "FLOWIT에 오신 걸 환영해요. [pause] <slow>오늘 할 일부터</slow> 같이 정리해 볼까요?"
voice: "ara"
language: "ko"
```

```
transcribe_audio
audio: "/Users/me/Desktop/meeting.m4a"
language: "ko"
diarize: true
keyterms: ["FLOWIT", "Supabase"]
```

더 많은 시나리오는 [USECASES.md](./USECASES.md), 프롬프트 작성법은 [GROK_GUIDE.md](./GROK_GUIDE.md) (또는 `grok_prompt_guide` 도구).

## 📊 모델·가격 (2026-12, xAI pricing)

### 텍스트 (1M 토큰당, 200K 이하)

| 모델 | 컨텍스트 | 입력 / 캐시 / 출력 | 추론 강도 (기본) |
|---|---|---|---|
| grok-4.7 | 500K | $2.00 / $0.50 / $6.00 | low · medium · **high** · xhigh |
| grok-4.3 | 1M | $1.25 / $0.20 / $2.50 | none · **low** · medium · high |
| grok-build-0.1 | 256K | $1.00 / $0.20 / $2.00 | — |
| grok-4.6 | 500K | $2.00 / $0.50 / $6.00 | low · medium · **high** · xhigh |
| grok-4.20-multi-agent | 1M | $1.25 / $0.20 / $2.50 (전 에이전트 합산) | 4명 / 16명 |

200K 토큰 초과 요청은 2배. 검색 도구: 웹 1천 회 $5, X 게시물 1천 개 $5, 코드 실행 1천 회 $5 (Grok이 실제로 부를 때만).

### 이미지 (장당)

| 모델 | 입력 | 출력 |
|---|---|---|
| grok-imagine-image-2.0 | $0.01 | $0.04 |
| grok-imagine-image (1.0) | $0.002 | $0.02 |

### 영상 (초당)

| | 480p | 720p | 1080p |
|---|---|---|---|
| grok-imagine-video-1.5 | $0.08 | $0.14 | $0.25 |
| grok-imagine-video-1.5-lite | $0.02 | $0.03 | $0.14 |
| grok-imagine-video (편집·연장) | $0.05 | $0.07 | — |

### 음성

| 항목 | 가격 |
|---|---|
| TTS | 100만 자당 $15 |
| STT (REST) | $0.10/시간 |
| STT (Streaming) | $0.20/시간 |
| Realtime Voice 3.0 | $0.08/분 ($4.80/시간) |

## 🧪 테스트

```bash
npm test
```

가짜 응답으로 요청 형태·검증·저장·출력 형식을 확인한다 (40개, 실제 API 호출·비용 없음).

## 🗂 구조

```
index.js            MCP 서버 (도구 목록·호출 연결, .env 읽기)
lib/common.js       HTTP 클라이언트·오류 힌트, 입력 파일 변환, 저장, 비용 표시
lib/text.js         ask_grok, grok_deep_research (Responses API)
lib/imagine.js      이미지·영상 도구
lib/voice.js        TTS, STT
lib/tools.js        도구 묶음 팩토리, grok_prompt_guide
GROK_GUIDE.md       프롬프트·사용 가이드 (<!-- guide:주제 --> 단위)
test/grok.test.mjs  node:test
```

## 🆚 Multi-Agent 구성에서의 역할

| 작업 | Agent | 이유 |
|---|---|---|
| 일반 코딩·파일 작업 | Claude | 빠르고 정확 |
| 전체 코드베이스 분석 | Gemini | 1M 컨텍스트 |
| 최신 정보·버전·에러 검색 | **Grok** `ask_grok` | 실시간 웹·X 검색 + 출처 |
| 커뮤니티 반응·트렌드 | **Grok** `ask_grok` search=x | X 검색 (계정·날짜 필터) |
| 여러 출처 종합 리포트 | **Grok** `grok_deep_research` | 멀티 에이전트 |
| 레퍼런스·보이스가 있는 영상 | **Grok** `generate_video` | 레퍼런스 14장 + 립싱크 |
| 글자가 중요한 배너·로고 | Gemini | 텍스트 렌더링 |

## 🔒 보안

- API 키는 환경변수, MCP 설정의 `env`, 또는 서버 폴더의 `.env`에만 둔다. `.env`는 `.gitignore`에 들어 있다.
- 코드·커밋·이슈에 키를 넣지 않는다. 노출되면 console.x.ai에서 바로 폐기하고 새로 만든다.
- `edit_video`·`extend_video`의 로컬 원본은 xAI Files API에 올렸다가 작업이 끝나면 지운다.

## 🔗 참고 자료

- [xAI 문서](https://docs.x.ai) · [모델](https://docs.x.ai/developers/models) · [가격](https://docs.x.ai/developers/pricing) · [릴리스 노트](https://docs.x.ai/developers/release-notes)
- [Responses API](https://docs.x.ai/developers/model-capabilities/text/generate-text) · [추론](https://docs.x.ai/developers/model-capabilities/text/reasoning) · [도구](https://docs.x.ai/developers/tools/overview)
- [이미지 프롬프트 가이드](https://docs.x.ai/developers/model-capabilities/images/prompting-guide) · [영상 개요](https://docs.x.ai/developers/model-capabilities/video/overview)
- [TTS](https://docs.x.ai/developers/model-capabilities/audio/text-to-speech) · [STT](https://docs.x.ai/developers/model-capabilities/audio/speech-to-text)
- [MCP 공식 문서](https://modelcontextprotocol.io)
- 관련 프로젝트: [claude-to-gemini](https://github.com/Yoon-jongho/claude-to-gemini)

## 📝 라이선스

MIT License — [LICENSE](LICENSE)

---

**프로젝트 구성:** 🤖 Claude (메인) + 🔍 Grok (검색·영상·음성) + 🧠 Gemini (분석·디자인)
