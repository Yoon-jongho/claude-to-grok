# Grok 프롬프트·사용 가이드

xAI 공식 문서(docs.x.ai, 2026-12 기준)를 정리했다. `grok_prompt_guide` 도구가 이 파일을 주제별로 잘라 돌려준다.
섹션 경계는 `<!-- guide:주제 -->` 주석이다. 주석을 지우거나 이름을 바꾸지 말 것.

표시 규칙: **[공식]** = xAI 문서에 적힌 내용, **[일반]** = 문서에는 없고 영상·이미지 프롬프트에서 흔히 쓰는 방법.

<!-- guide:overview -->
## 1. 어떤 도구를 쓰나

| 하고 싶은 일 | 도구 | 모델 |
|---|---|---|
| 최신 정보 검색, 커뮤니티 반응, 에러 해결, 브레인스토밍 | `ask_grok` | grok-4.7 (기본) |
| 빠르고 싼 조회, 1M 토큰 문서 | `ask_grok` model=grok-4.3 | grok-4.3 |
| 코딩 에이전트용 빠른 모델 | `ask_grok` model=grok-build-0.1 | grok-build-0.1 |
| 여러 출처를 모아 비교·종합한 리포트 | `grok_deep_research` | grok-4.20-multi-agent |
| 새 이미지 | `generate_image` | grok-imagine-image-2.0 |
| 기존 이미지 수정·합성 (1~5장) | `edit_image` | grok-imagine-image-2.0 |
| 텍스트·이미지·레퍼런스 → 영상(+소리) | `generate_video` | grok-imagine-video-1.5 / 1.5-lite |
| 사진 한 장을 움직이게 | `image_to_video` | grok-imagine-video-1.5 |
| 기존 영상 수정 (≤8.7초) | `edit_video` | grok-imagine-video |
| 기존 영상 뒤에 이어 붙이기 | `extend_video` | grok-imagine-video |
| 오래 걸린 영상 찾아오기 | `get_video` | — |
| 글 → 음성 | `text_to_speech` | Grok Voice TTS |
| 음성·영상 → 글 (화자 분리) | `transcribe_audio` | grok-voice-transcribe-2.0 |

### 텍스트 모델 비교 [공식]

| 모델 | 컨텍스트 | 입력 / 캐시 / 출력 (1M 토큰, ≤200K) | 추론 강도 | 메모 |
|---|---|---|---|---|
| grok-4.7 | 500K | $2.00 / $0.50 / $6.00 | low · medium · **high** · xhigh | 플래그십. 지식 기준 2026-05 |
| grok-4.6 | 500K | $2.00 / $0.50 / $6.00 | low · medium · **high** · xhigh | 이전 플래그십 |
| grok-4.3 | 1M | $1.25 / $0.20 / $2.50 | none · **low** · medium · high | 빠르고 쌈. 도구 호출·지시 이행이 강점 |
| grok-build-0.1 | 256K | $1.00 / $0.20 / $2.00 | (문서에 목록 없음) | 에이전트 코딩용. 구 grok-code-fast-1 |
| grok-4.20-multi-agent | 1M | $1.25 / $0.20 / $2.50 | low·medium = 4명, high·xhigh = 16명 | 멀티 에이전트 리서치 (베타) |

200K 토큰을 넘는 요청은 단가가 2배다. 굵은 글씨가 기본값.

### 바뀐 점 (v1 → v2)

- `ask_grok`이 **Responses API + 서버 검색 도구**로 바뀌었다. 예전 버전은 검색 도구를 켜지 않아 실제로는 실시간 검색을 하지 않았다.
- Chat Completions는 xAI 문서에서 Legacy로 분류됐다.
- `grok-imagine-image-quality`는 **2026-11-02 은퇴**. 이후 요청은 grok-imagine-image-2.0 quality=low로 처리된다. 이 서버는 처음부터 2.0을 쓴다.
- 영상 상태 확인 주소가 `GET /v1/videos/{request_id}`다. 예전 코드는 다른 주소를 썼다.

<!-- guide:text -->
## 2. 텍스트 (ask_grok)

### 요청 구조 [공식]

- 엔드포인트: `POST /v1/responses`. `input` 배열에 `system` → `user` 순서로 넣는다.
- 추론 강도는 `reasoning.effort`. **추론은 끌 수 없다** (grok-4.3만 `none` 허용).
- 추론 모델에서는 `presence_penalty`, `frequency_penalty`, `stop`을 보내면 오류가 난다. 이 서버는 보내지 않는다.
- 추론 모델은 오래 걸릴 수 있다. xAI는 요청당 900초 이상 대기를 권한다 (이 서버 기본 15분).
- `max_output_tokens`는 보이는 답만 제한한다. 추론 토큰은 따로 든다. `status: incomplete`면 잘린 것이다.

### 추론 강도 고르기

| 상황 | 권장 |
|---|---|
| 버전 확인, 짧은 사실 조회 | grok-4.3 + `none` 또는 `low` |
| 일반 리서치, 비교, 브레인스토밍 | grok-4.7 + `medium` |
| 설계 트레이드오프, 어려운 디버깅, 수학 | grok-4.7 + `high`(기본) 또는 `xhigh` |

[공식] 기본값에 맡기지 말고 매 요청마다 명시하라고 문서가 권한다. 이 서버는 지정하지 않으면 모델 기본값을 명시해서 보낸다.

### 프롬프트 쓰는 법

[공식] (xAI 코딩 모델 프롬프트 가이드)
- **필요한 맥락만 골라서** 준다. 관련 파일 경로, 프로젝트 구조, 의존성을 적고 무관한 내용은 뺀다.
- **목표를 구체적으로**. "에러 처리 개선해줘" 대신 "errors.ts의 코드 표를 참고해 db/query.ts의 쿼리 함수에 에러 처리와 코드를 넣어줘".
- 긴 맥락은 **XML 태그나 마크다운 제목으로 구역을 나눈다**. `context`를 넣으면 이 서버가 `<context>…</context><task>…</task>`로 감싼다.
- 실패하면 **무엇이 틀렸는지 짚어서** 다시 묻는다 ("메인 스레드에서 blocking I/O를 하고 있어. 별도 스레드 루프로 바꿔").
- 시스템 프롬프트는 과제·기대·예외 상황을 자세히 적을수록 결과가 좋아진다 (`system` 인자).

[일반]
- 시간 범위를 적는다: "2026-09 이후", "최근 2주".
- 원하는 출력 모양을 적는다: "표 1개 + 추천 1개", "상위 5개를 이유와 함께".
- 사실과 의견을 나눠 달라고 한다: "확인된 사실 / X 반응 / 추측을 구분해서".

### 이어서 묻기 [공식]

- 결과 끝의 `Response ID`를 `previous_response_id`로 넘기면 앞 대화를 서버가 기억한다 (30일 보관).
- 이미지가 든 요청은 서버 저장을 끄라고 문서가 권한다. 이 서버는 이미지가 있으면 `store: false`로 보낸다. 그 경우 이어 묻기가 안 되니 맥락을 다시 넣어야 한다.

### 이미지 보여주기 [공식]

- `images`에 로컬 경로·URL·data URI를 넣는다. JPG/PNG만, 장당 20 MB까지.
- 화면 캡처 → "이 화면의 UX 문제 5개", 차트 → "숫자를 표로 옮겨줘" 같은 용도.

### 구조화 출력 [공식]

- `json_schema`에 JSON Schema를 넣으면 답이 그 형식의 JSON으로 온다 (`text.format`, strict).
- 지원 타입: string, number, integer, boolean, null, enum, const, array, object, anyOf, `$ref`.
- `additionalProperties`는 기본 false. 문자열 format: date, date-time, email, uuid, uri 등.
- 검색 도구와 같이 쓸 수 있다: "최신 릴리스 3개를 {name, version, date, url} 배열로".

### 코드 실행 [공식]

- `code_execution: true` → 샌드박스 Python (numpy, pandas, scipy, matplotlib). 외부 네트워크 없음, 요청 사이에 상태가 남지 않는다.
- 정확한 계산이 필요할 때 켠다. 데이터 형식과 제약을 프롬프트에 적는다. 1천 회당 $5.

<!-- guide:search -->
## 3. 웹·X 검색

### 동작 [공식]

- `search: auto`(기본)면 web_search와 x_search를 둘 다 주고 **Grok이 필요할 때만** 호출한다. 부르지 않으면 비용이 없다.
- 출처는 본문에 `[[1]](url)` 형태로 달리고, 결과 끝에 `Sources`로 정리된다. `inline_citations: false`면 본문 링크를 뺀다.
- 비용: 웹 검색 1천 회당 $5, X 검색 게시물 1천 개당 $5 / 프로필 1천 개당 $10 + 토큰.

### 웹 검색 필터 [공식]

| 인자 | 뜻 | 한도 |
|---|---|---|
| `allowed_domains` | 이 도메인만 | 5개. excluded와 같이 못 씀 |
| `excluded_domains` | 이 도메인 제외 | 5개 |
| `enable_image_understanding` | 페이지 속 이미지도 본다 | 이미지 토큰 과금 |
| `enable_image_search` | 이미지를 찾아 답에 마크다운으로 넣는다 | — |

### X 검색 필터 [공식]

| 인자 | 뜻 | 형식 |
|---|---|---|
| `allowed_x_handles` / `excluded_x_handles` | 특정 계정만 / 제외 | @ 없이, 20개까지, 둘 중 하나만 |
| `from_date` | 이 날짜부터 (포함, UTC 0시) | `YYYY-MM-DD` |
| `to_date` | 이 날짜 전까지 (**제외**) | 하루만 보려면 다음 날 |
| `enable_video_understanding` | 게시물 영상도 본다 | X만 |
| `max_turns` | 검색 라운드 상한 | 비용·속도 조절 |

날짜에 시간을 붙이면 적용되지 않는다. Grok은 키워드 검색(X 고급 연산자 지원), 의미 검색, 사용자 검색, 스레드 조회를 알아서 고른다.

### 검색 프롬프트 예

```
ask_grok
prompt: "Next.js 16.1에서 바뀐 캐싱 동작과, 업그레이드한 개발자들이 X에서 겪은 문제를 정리해줘.
         공식 변경점 / 실제 사례 / 우회 방법 표로."
allowed_domains: ["nextjs.org", "github.com", "vercel.com"]   # 웹은 공식 출처만
from_date: "2026-09-01"                                       # X는 9월 이후
reasoning_effort: "medium"
```

```
ask_grok
prompt: "어제 하루 동안 xAI 공식 계정이 발표한 API 변경점만 요약해줘"
search: "x"
allowed_x_handles: ["xai", "xAIDevelopers"]
from_date: "2026-10-22"
to_date: "2026-10-23"
```

<!-- guide:research -->
## 4. 딥 리서치 (grok_deep_research)

[공식]
- grok-4.20-multi-agent(베타): 여러 에이전트가 동시에 검색·분석하고 리더 에이전트가 최종 답을 쓴다.
- `agents: 4` = 초점 있는 질문, `agents: 16` = 여러 측면을 다루는 종합 리포트. 많을수록 깊지만 토큰·시간이 는다.
- 모든 에이전트의 토큰과 검색 호출이 과금된다. 단순한 질문은 ask_grok이 싸다.
- 함수 호출(클라이언트 도구), `max_output_tokens`는 안 된다. `previous_response_id`로 이어 묻기는 된다.

[일반] 프롬프트에 넣을 것
1. 질문 하나 (무엇을 결정하려는지)
2. 범위: 지역, 기간, 선호 출처, 제외 출처
3. 결과 모양: 섹션 목록, 비교 표의 열, "추천 1개 + 이유 3개"

```
grok_deep_research
prompt: "개인 개발자용 AI 코딩 에이전트 도구를 조사해줘.
         결정: 팀 표준 도구를 하나 고르려 함.
         범위: 2026년 출시·업데이트, 무료 플랜이 있는 것 우선.
         결과: (1) 도구 표 — 이름/가격/지원 IDE/강점/약점/출처 (2) X에서 많이 나온 불만 Top 3 (3) 추천 1개와 근거"
agents: 16
```

<!-- guide:image -->
## 5. 이미지 생성 (generate_image)

### 설정 [공식]

| 인자 | 값 | 메모 |
|---|---|---|
| `n` | 1~10 | 같은 프롬프트로 여러 장 |
| `aspect_ratio` | auto, 1:1, 16:9, 9:16, 4:3, 3:4, 3:2, 2:3, 2:1, 1:2, 19.5:9, 9:19.5, 20:9, 9:20, 21:9, 5:2 | 사진은 3:2가 무난. 시리즈는 비율을 고정 |
| `resolution` | 1k (기본), 2k | |
| `quality` | low, medium, auto (기본) | auto = 생성 low / 편집 medium. 세부를 살려야 하면 medium + 2k |

가격(장당): grok-imagine-image-2.0 입력 $0.01 · 출력 $0.04. 구형 grok-imagine-image(1.0)는 입력 $0.002 · 출력 $0.02 (시안용).

### 가장 중요한 것: 주제부터 [공식]

결과가 맞았는지의 기준은 "그림 속 주제가 프롬프트의 주제와 같은가"다. 색감·필름 질감은 그다음이다.
분위기·필름 종류·금지 목록으로 시작하면 주제가 대충 그려진 연출 사진이 나온다.

첫 문장에 넣을 것: **주제 · 그 상태나 형태 · 무엇이 받치고 있나 · 장소**.
그다음 누가 봐도 가리킬 수 있게 묘사한다:
- **핵심 요소를 이름으로, 그림 속 형태 그대로**: "결이 보이는 두꺼운 능직", "가장자리가 옅은 진한 호박색 커피", "주름진 문고판 책등"
- **개수**: "머그잔 2개, 펼친 노트 1권, 허리 위로 보이는 사람 1명"
- **시점**: "카운터 높이에서 45도 비스듬히", "바로 위에서". 주제 문단과 구도 문단에 같은 말로 두 번 적는다.

### 프롬프트 순서 [공식]

시리즈의 모든 프롬프트를 같은 순서로 쓴다.
1. **주제** — 무엇인지, 형태, 받침, 장소
2. **세부와 초점** — 핵심 요소·재질·개수·카메라 각도를 한 덩어리로
3. **아트 디렉션** — 색 면과 이름 붙은 소품 2~3개 (오크 카운터, 흰 타일, 리넨 행주, 황동 숟가락 1개)
4. **빛** — 광원, 방향, 세기. 하이라이트와 그림자가 어떻게 보이는지. 주제가 읽힐 만큼 밝게
5. **색** — 주제 색과 배경 색을 따로
6. **구도** — 크롭, 프레임이 자르는 곳, 초점이 맞는 곳. 장면은 하나

지시문("코트를 더 어둡게")이 아니라 **사진 한 장을 묘사하는 산문**으로 쓴다. 단독 이미지는 4~6문장이면 된다.

### 원하는 것을 말하기 [공식]

- 재질은 긍정형으로: "가는 가로결의 브러시드 스틸" (O) / "반짝이지 않게" (X — 그릴 게 없다)
- 금지 목록은 짧게. 길면 무시되거나 오히려 그 물건이 나온다. 개수나 특정 물건일 때만 쓰고 원하는 것과 짝지어라: "받침 접시 위 스테인리스 숟가락 1개".
- 물건은 정확한 이름으로. 접시·그릇·법랑 프라이팬은 다르다. 구분이 중요하면 그 물건을 그 물건이게 하는 특징을 적는다.
- 질감은 한 번만, 물리적으로. 반복하면 엉뚱한 표면에 칠해진다.
- 밝은 빛을 요청: "밝고 선명한 강한 햇빛 + 플래시, 질감 있는 따뜻한 그림자". "살짝 어둡게", "그림자 뭉개기"는 그림 전체를 어둡게 만든다.
- 결함은 요청하지 않는다. 색수차·먼지·스크래치를 쓰면 결함으로 그려진다.

### 잘 됐는지 확인 [공식]

원래 프롬프트와 대조한다: 주제가 맞나 · 이름 붙인 요소가 다 보이나 · 개수가 맞나 · 물건이 맞나 · 주제가 보일 만큼 밝나.
배경이 맞아도 주제가 틀리면 실패다. 프롬프트를 이미지와 함께 저장하고, 다음엔 **틀린 부분만** 바꾼다.

### 예시 [공식 예시를 옮김]

```
White leather low-top sneakers with gum rubber soles, seen from a low three-quarter angle
on pale gray concrete against a warm off-white wall. The laces are loosely tied with soft creases,
and one shoe sits slightly ahead of the other. Hard morning sun from the right with soft fill,
crisp shadows on the concrete. 50mm product photo, cropped just above the heel tabs, both shoes sharp.
```

```
A woman in her sixties with short silver hair and reading glasses pushed up on her head laughs
while potting a small olive tree at a wooden workbench, hands dusted with soil, sleeves rolled up.
Terracotta pots and a steel trowel sit beside her. Soft warm window light from the left.
35mm eye-level photo framed from the waist up, her face in sharp focus.
```

```
A vegetarian Greek salad in a cream ceramic bowl, seen from a slight overhead angle: cucumber,
tomato, red onion, irregular feta crumbles and Kalamata olives glossy with olive oil and oregano.
The bowl sits on butter-yellow linen over terracotta, a warm pita at the right edge and a fork
on the rim. Hard summer sun with on-camera flash, bright and vivid. 35mm, the food filling the frame.
```

### 글자가 들어가는 이미지 [일반]

xAI 문서에는 글자 렌더링 지침이 없다. 배너·로고처럼 글자가 중요하면 Gemini(Nano Banana Pro) 도구가 더 안정적일 수 있다. Grok으로 할 때는 넣을 문구를 따옴표로 정확히 적고 짧게 유지한다.

<!-- guide:image_edit -->
## 6. 이미지 편집 (edit_image)

### 생성할까 편집할까 [공식]

- **생성**: 아직 그림이 없거나, 주제 자체가 틀렸을 때 (다른 물건, 빠진 핵심 요소, 틀린 개수)
- **편집**: 주제와 배치는 맞고 1~3개 세부만 바꿀 때

### 편집 프롬프트 [공식]

1. **바꿀 것을 먼저** 쓴다.
2. 이어서 **한 문장**으로 같은 주제·각도·크롭·소품 배치를 유지하라고 쓴다.

예: "Replace the metal watch strap with a brown leather strap with cream stitching. Keep the same wrist, cuff, angle and desk."

흔한 실수:
- "다 그대로 두고"로 시작 → 거의 안 바뀐다
- 새 프롬프트를 통째로 붙임 → 장면이 다시 연출돼 주제가 흔들리고 소품이 복제된다 (접시가 팬이 되는 식)
- "더 사실적으로" 반복 → 엉뚱한 곳에 질감이 생긴다. 고칠 부분을 콕 집어라: "가죽 끈이 휘는 곳에 주름이 보이게"

### 여러 장 합성 [공식]

- 원본 2~5장. 프롬프트에서는 **보낸 순서**로 가리킨다 ("first image", "second image").
- 출력 비율은 첫 이미지를 따른다. `aspect_ratio`로 바꿀 수 있다.
- 공식 예: "Show all subjects sitting together on the grass in a sunny park. Casual relaxed mood, natural daylight, warm tones. No additional people or animals." (`aspect_ratio: 3:2`)

### 스타일 변환 [공식]

원본 1장 + 목표 미감: "Render this as a pencil sketch with detailed shading", 유화, 팝아트, 애니메이션, 수채화 등.
결과를 다시 원본으로 넣어 여러 번 이어 편집할 수 있다.

### 입력 형식

로컬 경로(png/jpg/webp, 20 MB까지), https URL, data URI, Files API `file_id`를 섞어 쓸 수 있다. 편집의 quality 기본(auto)은 medium이다.

<!-- guide:video -->
## 7. 영상 생성 (generate_video, image_to_video)

### 모델 [공식]

| 모델 | 할 수 있는 것 | 초당 가격 480p / 720p / 1080p |
|---|---|---|
| grok-imagine-video-1.5 (기본) | 텍스트·이미지→영상 네이티브 1080p, 립싱크 대사, 레퍼런스 이미지 14장, 프리셋 보이스 3개, 첫/끝 프레임, 키프레임 4개 | $0.08 / $0.14 / $0.25 |
| grok-imagine-video-1.5-lite | 텍스트·이미지→영상, 립싱크 대사, 1080p(720p 업스케일) | $0.02 / $0.03 / $0.14 |
| grok-imagine-video | 편집·연장 전용 (이 서버의 edit_video, extend_video) | $0.05 / $0.07 / — |

문서 권장: 단순한 영상은 lite, 레퍼런스·보이스·프레임 고정·네이티브 1080p가 필요하면 1.5.
예: 1.5 720p 8초 ≈ $1.12, lite 720p 8초 ≈ $0.24. 영상의 이미지 입력(레퍼런스 등)은 장당 $0.01.

### 설정 [공식]

| 인자 | 값 |
|---|---|
| `duration` | 1~15초 (API 기본 8) |
| `aspect_ratio` | 1:1, 16:9(기본), 9:16, 4:3, 3:4, 3:2, 2:3, 21:9, 5:2. 이미지→영상은 무시되고 이미지 비율을 따른다 |
| `resolution` | 480p, 720p(이 서버 기본), 1080p (레퍼런스·프레임 고정은 720p까지) |
| `generate_audio` | 기본 켜짐 (1.5·lite는 립싱크 대사). false면 무음 |

요청은 비동기다: 제출 → `request_id` → 상태 확인(`pending` / `done` / `failed` / `expired`) → 내려받기.
이 서버는 5초마다 확인하고 10분까지 기다린 뒤 MP4를 `generated_videos/`에 저장한다. 더 걸리면 `get_video`로 이어 받는다.

### 모드 (입력으로 자동 결정) [공식]

| 모드 | 넣는 것 |
|---|---|
| 텍스트→영상 | `prompt` |
| 이미지→영상 | `prompt` + `image` (첫 프레임) |
| 레퍼런스→영상 | `prompt` + `reference_images` / `reference_voices` |
| 첫·끝 프레임 | `last_frame` (+ `image`, `prompt` 선택) |
| 키프레임 | `keyframes` (+ `image`, `last_frame`, `prompt` 선택) |

1.5의 텍스트→영상은 내부적으로 첫 프레임을 먼저 그린 뒤 움직인다.

### 프롬프트 [공식]

- 텍스트→영상: **샷을 묘사한다 — 카메라 움직임, 조명, 소리까지.**
- 이미지→영상: 이미 그림에 있는 장면이 아니라 **움직임과 카메라**를 적는다. 공식 예: "Make the water crash down and slowly pan out the camera."
- 편집: **그대로 둘 것을 명시**한다 (video_edit 참고).

### 샷 프롬프트 짜는 법 [일반]

공식 문서가 짧아서 일반적인 영상 프롬프트 구성을 덧붙인다. 한 샷을 이 순서로 2~5문장:
1. **주제와 장소** — 누가/무엇이, 어디서 (첫 프레임이 될 그림)
2. **시간에 따른 동작** — "먼저 …, 그다음 …, 마지막에 …" (15초 안에 2~3개 동작이 적당)
3. **카메라** — 고정(locked-off), 천천히 밀고 들어가기(slow push-in), 뒤로 빠지기(pull back), 좌우 패닝, 위로 올라가는 드론 샷, 핸드헬드, 360° 회전
4. **빛과 분위기** — 골든아워, 네온, 흐린 날 부드러운 빛, 역광
5. **소리** — 환경음("빗소리, 멀리 지나가는 차"), 효과음, 음악 분위기
6. **대사** — 따옴표로, 누가 말하는지와 말투까지: `The barista smiles and says, "Your latte is ready!" in a cheerful voice.`

```
A drone shot slowly rising above cherry blossom trees in full bloom along a river in Seoul,
revealing the city skyline at golden hour. Petals drift across the frame in a light breeze.
The camera keeps rising and tilts down toward the river. Soft wind, distant city hum, birdsong.
```

```
Vertical 9:16 product shot: a matte black water bottle stands on a wet granite rock by a mountain stream.
The camera does a slow 180-degree orbit as water droplets slide down the bottle.
Morning mist, cool blue light with a warm rim light from the sunrise behind.
Sound of rushing water; at the end a calm female voice says, "Stay cold. All day."
```

### 비용 아끼는 순서 [일반]

1. lite 480p 4~6초로 구도·동작 확인 (≈ $0.10)
2. 마음에 들면 같은 프롬프트로 1.5 720p
3. 최종본만 1080p

<!-- guide:video_reference -->
## 8. 레퍼런스·프레임 고정 (grok-imagine-video-1.5 전용)

### 레퍼런스 이미지 [공식]

- `reference_images` 최대 14장. 인물·제품·장소를 공급하되 **첫 프레임을 고정하지는 않는다**.
- 프롬프트에서 **`<IMAGE_0>`, `<IMAGE_1>`…** (0부터) 태그로 가리킨다.
- `image`(첫 프레임)를 같이 주면 그 이미지가 `<IMAGE_0>`이 되고 레퍼런스는 `<IMAGE_1>`부터다.
- 레퍼런스 모드는 720p까지, 1.5에서 최대 15초.

공식 예:
```
The person from <IMAGE_0> presents the product from <IMAGE_1> on the set from <IMAGE_2>,
speaking with the voice from <AUDIO_0>. A second speaker with the voice from <AUDIO_1> replies.
```
```
slow zoom in on the white fashion runway stage. then, the model from <IMAGE_0> walks in from
the back of the shot and walks out onto the front of the stage. they wear the shirt from <IMAGE_1>
and black flared jeans.
```

### 보이스 [공식]

- `reference_voices` 최대 3개 (프리셋 보이스 ID, 대소문자 무관). 목록은 voice 섹션 참고. 모르는 ID면 400과 함께 가능한 목록이 온다.
- 프롬프트에서 **`<AUDIO_0>`~`<AUDIO_2>`**로 가리키고 인물에게 배정한다: "speaking with the voice from <AUDIO_0>".
- 대화는 줄마다 인물 이름을 붙이면 좋다. 직접 녹음한 목소리는 신뢰 파트너에게만 열려 있다.

### 첫·끝 프레임과 키프레임 [공식]

| 넣는 것 | 결과 |
|---|---|
| `image` + `last_frame` | 처음과 끝을 고정하고 사이를 보간 |
| `last_frame`만 | 시작은 모델이 만들고 그 이미지로 끝난다 |
| 같은 이미지를 `image`와 `last_frame`에 | **끊김 없는 루프** |
| `keyframes` (최대 4개) | 중간 시점 고정. `timestamp_s`는 0보다 크고 duration보다 작게, 1/3초 격자라 0.34초 이상 띄울 것 |

공식 예 (참나무의 사계절): `image` = 봄, 키프레임 3초 여름 · 6초 가을 · 9초 겨울, `last_frame` = 봄, duration 12.
프롬프트: "A locked-off time-lapse of a single oak across one full year, ending where it began."

### 잘 쓰는 법 [공식]

- 레퍼런스마다 **역할 하나와 장면 속 고정 위치**를 준다.
- 레퍼런스가 많으면 **등장인물은 적게, 소품은 정지 상태로**.
- 고정 프레임들은 **같은 장면을 공유할 때** 잘 된다. 한 장을 생성하고 나머지는 edit_image로 필요한 부분만 바꿔 만든다.
- 프레임 사이 움직임·카메라를 지시하려면 프롬프트를 쓰고, 프레임이 끌고 가게 하려면 프롬프트를 비운다.

<!-- guide:video_edit -->
## 9. 영상 편집·연장 (edit_video, extend_video)

### 편집 [공식]

- 원본: MP4 (H.264, H.265, AV1), **8.7초까지**. 출력은 원본과 같은 길이·비율·해상도(720p 상한).
- duration, aspect_ratio, resolution은 받지 않는다.
- **한 번에 한 가지 변경**, 그리고 **그대로 둘 것을 명시**한다.
- 공식 예: "Change the color of the woman's dress to red. Keep everything else exactly as in the original, including her face, hands, pose, and the background."
- 여러 군데를 바꾸려면 같은 원본으로 편집을 따로 여러 번 돌린다.

### 연장 [공식]

- 원본: MP4 2~15초. `duration`은 **덧붙일 길이**(2~10초, 기본 6). 10초 원본 + 5초 = 15초 영상 하나.
- 원본의 마지막 프레임에서 이어진다. 비율·해상도는 원본(720p 상한).
- 프롬프트는 **다음에 일어날 일**을 쓴다: "The cat turns its head, notices a butterfly, and leaps off."
- 카메라 지시: "The shot pans to an over the shoulder perspective." 템포: "Calm controlled scene."

로컬 파일은 이 서버가 Files API로 올리고 작업이 끝나면 지운다. 길이가 한도를 넘으면 올리기 전에 알려준다.

<!-- guide:voice -->
## 10. 음성 (text_to_speech, transcribe_audio)

### TTS 보이스 28개 [공식]

어떤 보이스든 모든 지원 언어를 말한다.

| 보이스 | 톤 / 용도 | 보이스 | 톤 / 용도 |
|---|---|---|---|
| eve (기본) | 에너지, 밝음, 영국 억양 | leo | 권위, 영국 억양 |
| ara | 따뜻, 친근 | rex | 자신감, 또렷 |
| sal | 부드럽고 균형 | orion | 풍부, 시네마틱 — 내레이션·오디오북 |
| luna | 온화 — 교육·어시스턴트 | iris | 친근, 밝음 — 세일즈 |
| altair | 우아, 프리미엄 — 광고 | zenith | 날카로움 — 세일즈·광고 |
| perseus | 단단, 신뢰 — 광고·내레이션 | helios | 밝고 다재 — 어시스턴트 |
| lux | 차분, 지혜 — 웰니스 | kepler | 창의, 카리스마 — 광고·팟캐스트 |
| rigel | 정확, 전문 — 호주 억양 | cosmo | 밝음, 호기심 — 교육 |
| celeste | 공감, 안심 — 고객지원 | ursa | 따뜻, 꾸준 — 팟캐스트 |
| sirius | 재치, 장난 — 해설·캐릭터 | lumen | 따뜻, 또박또박 — 교육·광고 |
| castor | 소탈 — 세일즈·지원 | naksh | 사려 깊음 — 인도 억양 |
| atlas | 자신감, 지휘 — 세일즈 | aurora | 고요, 밝음 — 지원 |
| liora | 차분 — 웰니스 | carina | 부드러움, 공감 — 웰니스 |
| zagan | 힘, 극적 — 캐릭터·내레이션 | helix | 대담, 에너지 — 해설·팟캐스트 |

언어: en, ko, ja, zh, fr, de, es-ES, es-MX, pt-BR, pt-PT, it, ru, tr, vi, id, hi, bn, ar-EG/SA/AE, 또는 `auto`.

### 말투 태그 [공식]

- 그 자리에 넣는 태그: `[pause]` `[long-pause]` `[hum-tune]` `[laugh]` `[chuckle]` `[giggle]` `[cry]` `[tsk]` `[tongue-click]` `[lip-smack]` `[breath]` `[inhale]` `[exhale]` `[sigh]`
- 감싸는 태그: `<soft>` `<whisper>` `<loud>` `<build-intensity>` `<decrease-intensity>` `<higher-pitch>` `<lower-pitch>` `<slow>` `<fast>` `<sing-song>` `<singing>` `<emphasis>`
- 예: `So I walked in and [pause] there it was. <whisper>It was a secret.</whisper>`

### 잘 쓰는 법 [공식]

- 쉼표·물음표·느낌표로 속도와 톤을 만든다. 긴 글은 문단으로 나눈다.
- 인라인 태그는 표현이 자연스럽게 나올 자리에, 문장부호와 함께.
- 감싸는 태그는 단어가 아니라 **구절 전체**를. 겹쳐 쓰기는 아껴서: `<slow><soft>…</soft></slow>`.
- 발음 교정은 `replace`: `{"nginx": "/ˈɛndʒɪn ˈɛks/"}` 또는 철자 바꾸기. 200개까지, 단어 경계 기준.
- 형식: 웹 mp3 24 kHz · 후반작업 wav 44.1 kHz 이상 · 전화 mulaw/alaw 8 kHz.
- 비용 100만 자당 $15, 한 번에 6만 자.

### STT [공식]

- grok-voice-transcribe-2.0, 25개 언어. 파일(500 MB까지) 또는 URL.
- `diarize` 화자 분리, `language` 지정 시 정확도↑ (`format`에 필수), `format` 숫자·통화를 글자로, `keyterms` 고유명사 최대 100개, `filler_words` 군말 유지.
- 비용: REST $0.10/시간, Streaming $0.20/시간.

### Realtime Voice API [공식]

- **Grok Voice 3.0** (신규) — WebSocket 기반 Speech-to-Speech API. Grok Voice 2.0은 Deprecated.
- 비용: $0.08/분 ($4.80/시간).
- 지원 기능: Function calling, Web search, X search, Collections, Remote MCP tools.
- 제한: 팀당 10 CST(동시 세션), 세션 최대 120분.

<!-- guide:limits -->
## 11. 비용·한도·주의

### 가격 요약 (2026-12 pricing 페이지)

| 항목 | 가격 |
|---|---|
| grok-4.7 / 4.6 | 입력 $2 · 캐시 $0.50 · 출력 $6 (1M 토큰, 200K 초과 시 2배) |
| grok-4.3 | $1.25 · $0.20 · $2.50 |
| grok-build-0.1 | $1.00 · $0.20 · $2.00 |
| 웹 검색 / 코드 실행 | 1천 회당 $5 |
| X 검색 | 게시물 1천 개당 $5, 프로필 1천 개당 $10 |
| 이미지 2.0 | 입력 $0.01 · 출력 $0.04 (장당) |
| 이미지 1.0 | 입력 $0.002 · 출력 $0.02 (장당) |
| 영상 1.5 | $0.08 / $0.14 / $0.25 (초당, 480/720/1080p) |
| 영상 1.5-lite | $0.02 / $0.03 / $0.14 |
| 영상 편집·연장 | $0.05 / $0.07 |
| TTS | 100만 자당 $15 |
| STT | REST $0.10/시간, Streaming $0.20/시간 |
| Realtime Voice (3.0) | $0.08/분 ($4.80/시간) |

결과의 `Cost`는 xAI가 돌려준 실제 금액(`usage.cost_in_usd_ticks`, 1 USD = 10^10 ticks)이고, 없으면 `Estimated cost`로 표의 단가를 곱해 보여준다.

### 속도 제한 (Tier 0, 콘솔 기준)

| 모델 | 분당 요청 | 초당 요청 | 분당 토큰 |
|---|---|---|---|
| grok-4.7 | 7,200 | 150 | 50M |
| grok-build-0.1 | 1,800 | 37 | 10M |
| 이미지 | 300 | 6 | — |
| 영상 | 480 | 10 | — |
| TTS | — | 50 | — |
| STT | — | 10 | — |
| Realtime Voice | — | — | 10 CST (동시 세션) |

누적 결제 $50부터 Tier 1로 오른다.

### 주의

- **결과 URL은 임시**다. 이 서버는 받는 즉시 로컬에 저장한다 (`generated_images/`, `generated_videos/`, `generated_audio/`).
- 생성물은 콘텐츠 정책 검토를 받는다. 응답의 `respect_moderation: false`면 결과가 가려졌을 수 있다.
- 은퇴: `grok-imagine-image-quality`(별칭 `grok-imagine-image-pro`) **2026-11-02** → 2.0 low로 자동 전환. grok-3·grok-4-fast·grok-4-1-fast 계열은 2026-05-15에 은퇴해 grok-4.3으로 넘어갔고, grok-code-fast-1은 grok-build-0.1로 넘어갔다. **Grok Voice 2.0**은 Deprecated → Voice 3.0으로 전환.
- 추론 모델 요청은 수 분 걸릴 수 있다. 영상은 1~5분이 보통이다.
- API 키는 `GROK_API_KEY`(또는 `XAI_API_KEY`) 환경변수나 서버 폴더의 `.env`에만 둔다. 코드·커밋에 넣지 않는다.

## 참고 자료

- 모델·가격: https://docs.x.ai/developers/models · https://docs.x.ai/developers/pricing
- Grok 4.7: https://docs.x.ai/developers/grok-4-7
- 추론: https://docs.x.ai/developers/model-capabilities/text/reasoning
- 텍스트 생성(Responses API): https://docs.x.ai/developers/model-capabilities/text/generate-text
- 구조화 출력: https://docs.x.ai/developers/model-capabilities/text/structured-outputs
- 멀티 에이전트: https://docs.x.ai/developers/model-capabilities/text/multi-agent
- 도구: https://docs.x.ai/developers/tools/overview · web-search · x-search · code-execution · citations
- 이미지: https://docs.x.ai/developers/model-capabilities/images/generation · editing · multi-image-editing · prompting-guide
- 영상: https://docs.x.ai/developers/model-capabilities/video/overview · generation · image-to-video · reference-to-video · editing · extension
- 음성: https://docs.x.ai/developers/model-capabilities/audio/text-to-speech · speech-to-text
- 코딩 프롬프트: https://docs.x.ai/docs/guides/grok-code-prompt-engineering
- 은퇴 공지: https://docs.x.ai/developers/migration/imagine-image-quality-nov-2 · https://docs.x.ai/developers/migration/may-15-retirement
