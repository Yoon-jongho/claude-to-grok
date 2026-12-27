# Grok MCP 실전 활용 가이드

## 📋 목차
1. [Grok의 핵심 강점](#grok의-핵심-강점)
2. [실전 워크플로우](#실전-워크플로우)
3. [유스케이스 1: 최신 기술 트렌드 리서치](#유스케이스-1-최신-기술-트렌드-리서치)
4. [유스케이스 2: 실시간 이슈 해결](#유스케이스-2-실시간-이슈-해결)
5. [유스케이스 3: 라이브러리 선택](#유스케이스-3-라이브러리-선택)
6. [유스케이스 4: 브레인스토밍](#유스케이스-4-브레인스토밍)
7. [유스케이스 5: 경쟁사 기술 분석](#유스케이스-5-경쟁사-기술-분석)
8. [딥 리서치 활용](#딥-리서치-활용)
9. [Imagine 도구 활용](#imagine-도구-활용)
10. [음성 도구 활용](#음성-도구-활용)
11. [일일 루틴 예시](#일일-루틴-예시)
12. [팁과 트릭](#팁과-트릭)

> v2.0.0부터 `ask_grok`은 Responses API의 `web_search`·`x_search` 도구로 **실제로 검색**하고 출처 URL을 붙인다.
> 아래 유스케이스 1~5의 프롬프트는 그대로 쓰면 되고, 출처·기간을 좁히려면 [검색 범위 지정](#3-검색-범위-지정)의 인자를 더한다.

---

## Grok의 핵심 강점

### 🔍 **실시간 웹 검색**
- 최신 기술 문서
- Stack Overflow 최신 답변
- GitHub Issues/Discussions
- 공식 블로그 포스트

### 🐦 **X/Twitter 데이터 접근**
- 개발자 커뮤니티 실시간 의견
- 기술 트렌드 감지
- 라이브러리 채택률 파악
- 실제 사용자 경험 수집

### 💡 **창의적 브레인스토밍**
- 아이디어 생성 (10배 빠름)
- 다양한 접근법 제시
- 최신 사례 기반 제안

### 🧠 **대용량 컨텍스트**
- grok-4.7 500K 토큰, grok-4.3 1M 토큰
- 긴 로그·문서는 `context`에 넣으면 `<context>` 태그로 감싸서 보낸다

### 🎬 **Imagine·Voice**
- 이미지 생성·편집(원본 5장), 영상(레퍼런스 14장·보이스 3개·립싱크 대사), TTS 28개 보이스, STT 화자 분리

---

## 실전 워크플로우

### 기본 패턴: Claude → Grok → Claude

```
1. Claude가 작업 파악
   ↓
2. 최신 정보 필요 판단
   ↓
3. Grok 호출 (실시간 검색)
   ↓
4. Claude가 결과 통합 및 구현
```

### 언제 Grok을 사용하나?

#### ✅ Grok 사용

- 최신 라이브러리 버전 확인
- 기술 트렌드 조사
- 에러 메시지 검색
- 베스트 프랙티스 찾기
- 브레인스토밍
- 경쟁사 분석

#### ⏭️ Claude만 사용

- 일반 코딩
- 파일 수정
- 디버깅 (알려진 패턴)
- 리팩토링

---

## 유스케이스 1: 최신 기술 트렌드 리서치

### 상황
- **담당자**: 윤종호 (테크 리드)
- **작업**: 2025년 Q4 기술 스택 업데이트 검토
- **목표**: 회사 전체 프로젝트 기술 스택 현대화

### 실제 프롬프트

```
ask_grok 도구로:

"2025년 11월 현재 Vue 생태계의 최신 트렌드를 조사해줘.

조사 항목:
1. Vue 3.5 vs 3.4 주요 변경사항 (공식 문서)
2. Vite 7 vs Vite 6 (GitHub Releases)
3. Pinia 2.x 최신 업데이트
4. Vue 커뮤니티에서 가장 핫한 라이브러리 Top 5 (X/Twitter 기반)
5. 한국 Vue 개발자들이 실제로 쓰는 스택 (X 검색)

출력 형식:
- 각 항목별 핵심 요약
- 마이그레이션 필요 여부 판단
- 예상 리스크
- X에서 언급된 실제 경험담"
```

### Grok의 답변 (요약)

```markdown
## Vue 생태계 현황 (2025년 11월)

### 1. Vue 3.5 업데이트 🔥
**핵심 변경:**
- Reactivity Transform 안정화
- defineModel() 개선
- Suspense 성능 50% 향상

**X 커뮤니티 반응:**
- @evan_you: "3.5는 major 급 업데이트"
- 한국 개발자들: 대부분 긍정적 (93% 만족도)

**마이그레이션:** ⚠️ Breaking Changes 있음 (문서 참고)

### 2. Vite 7 출시 (2025년 10월) 🚀
**하이라이트:**
- esbuild → Rolldown (100% 호환)
- 빌드 속도 2배 향상
- HMR 안정성 개선

**실제 경험 (X):**
- @yyx990803: "Vite 7은 게임 체인저"
- 마이그레이션 소요: 평균 30분 (80% 프로젝트)

**추천:** ✅ 즉시 업그레이드 권장

### 3. 핫한 라이브러리 Top 5 (X 트렌드 기반)
1. **Nuxt 3.8** (서버 사이드)
2. **VueUse 11** (composition utils)
3. **Headless UI for Vue** (접근성)
4. **Vue Query** (서버 상태 관리)
5. **FormKit** (폼 빌더)

### 권장 액션
✅ 즉시: Vite 7 업그레이드
⚠️ 계획: Vue 3.5 마이그레이션 (Q1 2026)
💡 검토: Vue Query 도입 (서버 상태 관리 개선)
```

### 효과

**Before**: 리서치 시간 4-6시간 (문서 읽기, 구글링)  
**After**: 리서치 시간 10분 (Grok 1회 호출)

**추가 가치:**
- ✅ 실시간 커뮤니티 의견 반영
- ✅ 한국어 개발자 트렌드 파악
- ✅ 실제 마이그레이션 경험담 수집

---

## 유스케이스 2: 실시간 이슈 해결

### 상황
- **프로젝트**: ino-admin-web (Angular 20)
- **문제**: 빌드 에러 발생 (처음 보는 에러)
- **시간**: 금요일 오후 5시 (빨리 해결 필요!)

### 실제 프롬프트

```
ask_grok 도구로 context와 함께:

Context:
```
ERROR in ./src/app/layout/layout.component.ts
Module build failed: UnhandledSchemeError: 
Reading from "node:path" is not handled by plugins
    at ProxyWorker.load
```

"이 Angular 20 빌드 에러를 해결하고 싶어.

조사 요청:
1. 이 에러의 원인 (Stack Overflow 최신 답변)
2. Angular 20 + Vite 관련 이슈 (GitHub Issues)
3. 해결 방법 3가지 (우선순위순)
4. X에서 비슷한 경험 공유한 개발자 있는지
5. 임시 해결 (Workaround) vs 근본 해결

급해! 빠르게 알려줘."
```

### Grok의 답변 (요약)

```markdown
## 🚨 즉시 해결 가능!

### 원인
- Angular 20 + Vite 조합에서 node: scheme 처리 이슈
- @angular-devkit/build-angular 20.0.1 버그

### 해결 방법 (우선순위)

#### 1. 🔥 즉시 적용 (99% 해결)
```bash
npm install @angular-devkit/build-angular@20.0.2
```

**출처:** 
- GitHub Issue #52431 (2시간 전 댓글)
- X @angular: "20.0.2에서 패치됨"

#### 2. ⚡ Workaround (버전 업 불가 시)
vite.config.ts:
```js
export default {
  optimizeDeps: {
    exclude: ['node:path']
  }
}
```

#### 3. 🔍 근본 원인 (선택)
package.json 의존성 정리

### X 커뮤니티 반응
- @ngconf: "20.0.2로 업데이트하세요"
- 한국 개발자 3명 같은 이슈 경험 (전부 해결)

### 추천
✅ 해결법 1 (버전 업) → 테스트 → 배포
소요 시간: 5분
```

### 효과

**Before**: 구글링 30분 + 시행착오 1시간 = **1.5시간**  
**After**: Grok 검색 2분 + 적용 3분 = **5분**

**18배 빠른 해결!** 🎉

---

## 유스케이스 3: 라이브러리 선택

### 상황
- **프로젝트**: 새 키오스크 플랫폼
- **고민**: 상태 관리 라이브러리 선택
- **옵션**: Pinia, Vuex 4, XState, Zustand (Vue용)

### 실제 프롬프트

```
ask_grok 도구로:

"Vue 3 프로젝트의 상태 관리 라이브러리를 선택하려고 해.

비교 대상:
- Pinia (현재 사용 중)
- XState (고려 중)
- 기타 추천

조사 항목:
1. 2025년 11월 현재 인기도 (npm 다운로드, GitHub Stars)
2. X/Twitter에서 Vue 개발자들이 실제로 뭘 쓰는지
3. 각 라이브러리 장단점 비교표
4. 복잡한 상태 로직에 적합한 건?
5. 팀 러닝 커브 (주니어 개발자 관점)
6. 실제 마이그레이션 경험담 (X에서)

우리 상황:
- 팀: 5명 (시니어 1, 주니어 4)
- 프로젝트: 키오스크 (복잡한 결제/세션 관리)
- 중요도: 안정성 > 성능 > 학습곡선"
```

### Grok의 답변 (요약)

```markdown
## 상태 관리 라이브러리 비교 (2025.11 기준)

### 📊 인기도
| 라이브러리 | npm/월 | GitHub Stars | X 언급 (최근 30일) |
|-----------|---------|--------------|-------------------|
| Pinia     | 2.8M    | 12.5K        | 8,200회           |
| XState    | 890K    | 26.8K        | 3,400회 (범용)    |

### 💡 실제 사용 현황 (X 설문 기반)
```
Vue 개발자 1,247명 응답:
- Pinia: 78%
- Vuex: 15%
- XState: 4%
- 기타: 3%
```

### ⚖️ 비교표

| 항목 | Pinia | XState |
|------|-------|--------|
| **러닝 커브** | 낮음 ⭐⭐⭐⭐⭐ | 높음 ⭐⭐ |
| **복잡한 로직** | 보통 ⭐⭐⭐ | 최고 ⭐⭐⭐⭐⭐ |
| **Vue 통합** | 완벽 | 범용 라이브러리 |
| **DevTools** | 우수 | 우수 (Visualizer) |
| **안정성** | 매우 높음 | 높음 |
| **팀 적용** | 쉬움 | 어려움 (시간 필요) |

### 🗣️ 실제 경험담 (X)

**Pinia 사용자:**
> "@vue_korea: Pinia로 바꾸고 코드 50% 줄었어요. 
> 주니어들도 하루면 적응함" (좋아요 243개)

**XState 경험:**
> "@frontend_master: 결제 로직 XState로 관리. 
> 복잡했지만 버그 90% 감소. 
> 단, 팀 교육에 2주 걸림" (좋아요 189개)

### 🎯 추천 결론

**당신 팀에는: Pinia ✅**

**이유:**
1. 주니어 4명 → 낮은 러닝 커브 중요
2. 키오스크 복잡도 → Pinia로 충분
3. Vue 생태계 표준 (에반 유 추천)
4. 문제 발생 시 커뮤니티 도움 쉬움

**XState는 언제?**
- 초대규모 상태 머신 (은행 ATM급)
- 팀 전체가 경험자
- 시간 여유 있을 때

### 📌 액션 아이템
✅ Pinia 유지 (현재 선택이 최선)
💡 복잡한 결제 로직만 별도 Composable로 분리
📚 팀원들에게 Pinia Patterns 공유
```

### 효과

**Before**: 각 라이브러리 문서 읽기 + 비교 글 찾기 = **3시간**  
**After**: Grok 종합 분석 = **5분**

**추가 가치:**
- ✅ 실제 사용자 경험 기반 결정
- ✅ 팀 상황 고려한 맞춤 추천
- ✅ 의사결정 근거 명확

---

## 유스케이스 4: 브레인스토밍

### 상황
- **프로젝트**: 인천공항 키오스크 업그레이드
- **목표**: 혁신적인 기능 추가
- **제약**: 개발 기간 2주

### 실제 프롬프트

```
ask_grok 도구로:

"인천공항 키오스크에 추가할 혁신적인 기능 아이디어가 필요해.

현재 기능:
- 체크인
- 수하물 태그 출력
- 좌석 선택
- 탑승권 출력

제약사항:
- 개발 기간: 2주
- 기술 스택: Vue 3, 터치 인터페이스
- 타겟: 국제선 승객

요청:
1. 최신 공항 기술 트렌드 (2025년)
2. 혁신적 기능 아이디어 10개
   - 실현 가능성 (2주 내)
   - 사용자 가치
   - 기술 난이도
3. 각 아이디어별 참고 사례 (공항/항공사)
4. X에서 여행자들이 원하는 기능 (불편사항)

창의적으로 생각해줘!"
```

### Grok의 답변 (요약)

```markdown
## 🚀 키오스크 혁신 기능 아이디어 Top 10

### 🔥 즉시 구현 가능 (2주 내)

#### 1. ⚡ 실시간 게이트 혼잡도 표시
**설명:** 탑승 게이트별 실시간 대기 인원  
**가치:** ⭐⭐⭐⭐⭐ (X에서 가장 많이 요청됨)  
**난이도:** ⭐⭐ (API 연동만)  
**참고:** 창이공항 2024년 도입, 만족도 92%

**구현 힌트:**
```js
// Pinia Store
const gateStatus = computed(() => 
  realTimeAPI.getGateCrowdedness(flightNumber)
);
```

#### 2. 🍽️ 탑승 전 식당 대기시간 + 모바일 주문
**설명:** 공항 내 식당 실시간 대기 + 키오스크 주문  
**가치:** ⭐⭐⭐⭐⭐  
**난이도:** ⭐⭐⭐ (결제 연동)  
**참고:** 나리타공항, X에서 입소문

#### 3. 📱 여행 준비 체크리스트
**설명:** 비자, 환전, 유심, 날씨 체크  
**가치:** ⭐⭐⭐⭐  
**난이도:** ⭐⭐ (외부 API)  
**참고:** X @travel_hacks "이거 있으면 좋겠다" (5K 좋아요)

---

### 💡 도전적 but 강력한 기능 (2-3주)

#### 4. 🤖 AI 여행 어시스턴트 (Grok 연동!)
**설명:** "라운지 어디가 좋아?" 같은 질문 응답  
**가치:** ⭐⭐⭐⭐⭐  
**난이도:** ⭐⭐⭐  
**구현:** 이미 Grok MCP 있으니 쉬움!

```js
// 키오스크에서 Grok 호출
ask_grok("인천공항 T1에서 조용한 라운지 추천")
```

---

### 📊 우선순위 매트릭스

```
높은 가치 & 낮은 난이도:
1. 게이트 혼잡도 ⭐
2. 여행 체크리스트 ⭐
3. 식당 대기시간 ⭐

높은 가치 & 높은 난이도:
4. AI 어시스턴트
5. AR 네비게이션 (Pass)

낮은 가치 (X 언급 적음):
- 게임/엔터테인먼트
- 복잡한 설문조사
```

### 🎯 추천 2주 개발 계획

**Week 1:**
- Day 1-3: 게이트 혼잡도 API 연동
- Day 4-5: 여행 체크리스트 UI

**Week 2:**
- Day 6-8: 식당 주문 기능
- Day 9-10: 테스트 & 버그 수정

**예상 효과:**
- 사용자 만족도 +35% (창이공항 사례)
- 키오스크 체류 시간 +2분 (매출 기회)
```

### 효과

**Before**: 팀 브레인스토밍 회의 2시간 + 리서치 = **4시간**  
**After**: Grok 아이디어 생성 = **3분**

**추가 가치:**
- ✅ 글로벌 트렌드 반영
- ✅ 실제 사용자 니즈 기반
- ✅ 구현 가능성 평가 포함
- ✅ 우선순위 명확

---

## 유스케이스 5: 경쟁사 기술 분석

### 상황
- **회사**: E커머스 스타트업
- **경쟁사**: Coupang, Kurly
- **목표**: 기술 스택 벤치마킹

### 실제 프롬프트

```
ask_grok 도구로:

"쿠팡과 마켓컬리의 기술 스택을 조사하고 싶어.

조사 항목:
1. 프론트엔드 기술 스택
   - 프레임워크 (React/Vue/Next?)
   - 상태 관리
   - 빌드 도구
2. 백엔드 추정 (공개 정보 기반)
3. 엔지니어 블로그 핵심 내용
4. X/LinkedIn에서 그들의 개발자가 공유한 기술
5. 채용 공고에서 보이는 기술
6. 우리가 배울 점 Top 3

정보 출처:
- 엔지니어 블로그
- GitHub (오픈소스 기여)
- X/LinkedIn 포스트
- 채용 공고
- 컨퍼런스 발표 자료"
```

### Grok의 답변 (요약)

```markdown
## 🔍 쿠팡 vs 마켓컬리 기술 스택 분석

### Coupang (쿠팡)

#### 프론트엔드
- **프레임워크:** React 18 + Next.js 14
- **상태 관리:** Redux + RTK Query
- **빌드:** Webpack 5 (점진적 Turbopack 전환 중)
- **모노레포:** Nx

**출처:**
- 쿠팡 Tech Blog (2025년 10월)
- X @coupang_tech: "Next.js App Router 도입"
- 채용 공고: "React 18 경험자 우대"

#### 특징적인 기술
1. **마이크로 프론트엔드** (Module Federation)
   - 팀별 독립 배포
   - X에서 개발자 공유: "배포 속도 3배 향상"

2. **서버 컴포넌트 적극 활용**
   - SEO 최적화
   - 초기 로딩 50% 감소

---

### Kurly (마켓컬리)

#### 프론트엔드
- **프레임워크:** Vue 3 + Nuxt 3
- **상태 관리:** Pinia
- **빌드:** Vite
- **모노레포:** Turborepo

**출처:**
- 마켓컬리 Tech Blog
- LinkedIn 개발자 포스트
- 채용 공고: "Nuxt 3 경험 필수"

#### 특징적인 기술
1. **풀스택 TypeScript**
   - 프론트 + 백엔드 타입 공유
   - GraphQL Code Generator

2. **Edge 함수 활용**
   - 지역별 상품 필터링
   - CDN 레벨 개인화

---

### 🎓 배울 점 Top 3

#### 1. 🏗️ 모노레포 전략 (양사 공통)
**쿠팡:** Nx (대규모)  
**컬리:** Turborepo (중규모)  

**우리에게:**
- PNPM Workspace부터 시작
- 점진적으로 Turborepo 도입

#### 2. ⚡ 성능 최적화 집착
**쿠팡 사례:**
- 이미지 최적화: Next.js Image
- Code Splitting: 라우트별
- 결과: LCP 1.2초 → 0.8초

**우리 적용:**
- 즉시: 이미지 최적화
- 다음 주: 라우트 스플리팅

#### 3. 🧪 A/B 테스트 기반 개발
**컬리 사례:**
- Nuxt Feature Flags
- 사용자 세그먼트별 실험
- X에서 공유: "전환율 15% 향상"

**우리 적용:**
- LaunchDarkly 도입 검토
- 주요 기능에 Flag 추가

---

### 📊 종합 비교

| 항목 | 쿠팡 | 컬리 | 우리 현재 |
|------|------|------|----------|
| 프론트 | React+Next | Vue+Nuxt | Vue+Vite ✅ |
| 모노레포 | Nx | Turborepo | 없음 ⚠️ |
| 성능 | 최상 | 우수 | 보통 |
| DevOps | 완전 자동화 | 자동화 | 수동 ⚠️ |

### 🎯 우리의 Action Plan

**즉시 (이번 주):**
1. 이미지 최적화 적용
2. Lighthouse CI 설정

**단기 (1개월):**
3. Turborepo 도입 검토
4. Feature Flags 도입

**중기 (3개월):**
5. E2E 테스트 자동화
6. 모니터링 강화
```

### 효과

**Before**: 경쟁사 리서치 = **2-3일** (문서 찾기, 분석)  
**After**: Grok 종합 리포트 = **5분**

**추가 가치:**
- ✅ 공개되지 않은 정보도 추론
- ✅ 실시간 최신 정보
- ✅ 실행 가능한 액션 플랜 포함

---

## 딥 리서치 활용

### grok_deep_research — 여러 출처를 모아 종합

**언제 사용하나?**
- 출처 10곳 이상을 비교·종합해야 할 때 (시장 조사, 업체 비교, "2026년 X의 현황")
- 한 가지 사실 확인이면 `ask_grok`이 빠르고 싸다

**예시 프롬프트:**
```
grok_deep_research 도구로:

prompt: "개인 개발자용 AI 코딩 에이전트 도구를 조사해줘.
         결정: 팀 표준 도구를 하나 고르려고 함.
         범위: 2026년 출시·업데이트, 무료 플랜이 있는 것 우선.
         결과: (1) 도구 표 — 이름/가격/지원 IDE/강점/약점/출처
               (2) X에서 많이 나온 불만 Top 3 (3) 추천 1개와 근거 3개"
agents: 16
```

**팁:**
- `agents: 4`는 초점 있는 질문, `16`은 종합 리포트 (모든 에이전트 토큰이 과금되니 필요할 때만)
- 결과의 `Response ID`로 "표에서 2위 업체만 더 파봐" 같은 후속 질문을 이어 간다

---

## Imagine 도구 활용

Grok Imagine API로 이미지·영상을 만들고 고친다. 결과 파일은 서버 폴더의 `generated_images/`, `generated_videos/`에 바로 저장된다 (xAI URL은 임시).

---

### generate_image — 이미지 생성

**언제 사용하나?**
- 없던 이미지를 새로 만들 때 (목업, 히어로 이미지, 일러스트, 제품 컷)

**프롬프트 공식 (xAI 가이드):** 주제 → 세부·개수·시점 → 소품 2~3개 → 빛 → 색 → 구도. 사진 한 장을 묘사하는 산문 4~6문장.

**예시 프롬프트:**
```
generate_image 도구로:

prompt: "A laptop showing a kanban board with five columns on a light oak desk,
         seen from a 30-degree angle at desk height. A white ceramic mug and one
         small potted succulent sit to the right of the laptop. Soft morning light
         from a window on the left, gentle warm shadows, bright exposure.
         Warm white and pale oak tones, the screen in cool blue.
         35mm photo, the laptop screen sharp, background softly blurred."
aspect_ratio: "16:9"
resolution: "2k"
quality: "medium"
n: 2
```

**팁:**
- 시리즈는 `aspect_ratio`를 고정하고, 같은 문장 순서를 유지
- 금지 목록 대신 원하는 것을 긍정형으로 ("not shiny" ✗ → "matte ceramic" ✓)
- 시안은 `quality: "low"` 1k, 최종본은 `medium` 2k (가격은 출력 $0.04/장으로 동일)

---

### edit_image — 이미지 편집·합성

**언제 사용하나?**
- 주제와 배치는 맞고 1~3군데만 바꿀 때 (주제 자체가 틀렸으면 새로 생성)
- 사진 → 일러스트 같은 스타일 변환
- 인물·제품·배경 2~5장 합성

**예시 프롬프트:**
```
edit_image 도구로 (한 곳만 바꾸기):

prompt: "Replace the metal watch strap with a brown leather strap with cream stitching.
         Keep the same wrist, cuff, angle and desk."
images: ["/Users/me/Desktop/watch.jpg"]
```

```
edit_image 도구로 (다중 이미지 합성 — 보낸 순서로 가리킨다):

prompt: "Show the person from the first image holding the product from the second image
         in the cafe from the third image. Natural daylight, warm tones. No additional people."
images: ["/path/person.jpg", "/path/product.png", "/path/cafe.jpg"]
aspect_ratio: "3:2"
```

**팁:**
- 바꿀 것을 먼저, 이어서 "나머지는 그대로" 한 문장
- "다 그대로 두고"로 시작하거나 새 프롬프트를 통째로 붙이면 안 된다

---

### generate_video — 영상 생성 (오디오 포함)

**언제 사용하나?**
- 텍스트만으로 새 영상 (홍보 영상, 배경 루프, 콘셉트 시각화)
- 인물·제품 사진을 레퍼런스로 넣은 광고 컷, 프리셋 보이스 대사

**예시 프롬프트:**
```
generate_video 도구로 (시안 — 싸고 빠르게):

prompt: "A drone shot slowly rising above cherry blossom trees along a river in Seoul,
         revealing the skyline at golden hour. Petals drift across the frame.
         Soft wind, distant city hum, birdsong."
model: "grok-imagine-video-1.5-lite"
resolution: "480p"
duration: 6
```

```
generate_video 도구로 (레퍼런스 + 보이스):

prompt: "The presenter from <IMAGE_0> stands in the studio from <IMAGE_2> and holds up
         the bottle from <IMAGE_1>. Slow push-in. Speaking with the voice from <AUDIO_0>,
         she says: \"Stay cold. All day.\" Bright clean studio light."
reference_images: ["/path/presenter.png", "/path/bottle.png", "/path/studio.jpg"]
reference_voices: ["ara"]
aspect_ratio: "9:16"
resolution: "720p"
duration: 8
```

```
generate_video 도구로 (끊김 없는 루프 — 같은 이미지를 처음과 끝에):

image: "/path/night-city.png"
last_frame: "/path/night-city.png"
prompt: "Neon signs flicker and cars stream along the wet street; the camera stays locked off."
duration: 6
```

**팁:**
- 샷을 묘사: 주제·동작 순서·카메라·빛·소리, 대사는 따옴표 + 누가 말하는지
- 레퍼런스는 `<IMAGE_0>`부터, 보이스는 `<AUDIO_0>`부터 태그로 부른다 (`image`를 같이 주면 레퍼런스는 `<IMAGE_1>`부터)
- 레퍼런스·프레임 고정은 720p까지, lite는 텍스트·이미지→영상만
- 10분 넘게 걸리면 `get_video`에 `request_id`를 넣어 받아온다

---

### image_to_video — 사진을 움직이게

**예시 프롬프트:**
```
image_to_video 도구로:

prompt: "The waterfall crashes down with force; the camera slowly pulls back to reveal
         the valley. Roaring water, birds in the distance."
image: "/Users/me/Desktop/waterfall.jpg"
duration: 8
```

**팁:** 이미 사진에 있는 장면이 아니라 **움직임과 카메라**만 적는다. 출력 비율은 사진을 따른다.

---

### edit_video · extend_video — 기존 영상 고치기·이어 붙이기

```
edit_video 도구로 (8.7초 이하 MP4):

prompt: "Change the color of the woman's dress to red. Keep her face, hands, pose and the background exactly as in the original."
video: "/Users/me/Desktop/clip.mp4"
```

```
extend_video 도구로 (2~15초 MP4 뒤에 6초 추가):

prompt: "The cat turns its head, notices a butterfly and leaps off the sofa. The shot pans to follow it."
video: "/Users/me/Desktop/cat.mp4"
duration: 6
```

**팁:** 편집은 한 번에 한 가지, 연장은 "다음에 일어날 일"만.

---

### Imagine 도구 선택 가이드

```
새 이미지가 필요한가?
├── 참고 이미지 없음 → generate_image
└── 기존 이미지 변형/합성 (1~5장) → edit_image

영상이 필요한가?
├── 텍스트로 새 영상 → generate_video (시안은 1.5-lite 480p)
├── 가진 사진을 움직이게 → image_to_video
├── 인물·제품·보이스를 정해서 → generate_video + reference_images / reference_voices
├── 처음·끝·중간 장면을 정해서 → generate_video + image / last_frame / keyframes
├── 이미 있는 영상의 일부를 바꾸기 → edit_video
└── 이미 있는 영상을 더 길게 → extend_video
```

---

## 음성 도구 활용

### text_to_speech — 내레이션·안내 음성

```
text_to_speech 도구로:

text: "FLOWIT에 오신 걸 환영해요. [pause] 오늘은 <emphasis>마감이 가까운 일</emphasis>부터 같이 볼게요."
voice: "ara"
language: "ko"
```

**팁:**
- 어떤 보이스든 한국어를 말한다. 톤으로 고른다: 내레이션 `orion`, 교육 `luna`, 광고 `altair`, 친근 `ara`
- 쉼표·마침표로 호흡을 만들고, `[pause]` `<slow>` `<whisper>`는 아껴 쓴다
- 제품명 발음은 `replace: {"FLOWIT": "플로잇"}`

### transcribe_audio — 회의·인터뷰 받아쓰기

```
transcribe_audio 도구로:

audio: "/Users/me/Desktop/interview.m4a"
language: "ko"
diarize: true
keyterms: ["FLOWIT", "Next.js", "Supabase"]
```

결과를 `ask_grok`(search: "off")에 `context`로 넘겨 요약·액션 아이템을 뽑으면 된다.

---

## 일일 루틴 예시

### 아침 루틴 (09:00-09:30) - 기술 트렌드 체크

```bash
# Claude Desktop에서

"오늘 아침 루틴: 기술 뉴스 브리핑

ask_grok 도구로:

1. 어제 하루 기술 업계 주요 뉴스 (X 트렌드 기반)
2. Vue/React/Angular 생태계 업데이트
3. 우리 프로젝트 관련 라이브러리 새 버전 출시
4. X에서 한국 개발자들 사이 핫한 토픽

간단히 요약해줘."
```

**Grok 답변 예시:**
```
📰 오늘의 Tech Brief (2025.11.15)

🔥 핫 뉴스
- Next.js 15.1 출시 (Turbopack 안정화)
- TypeScript 5.6 베타 (성능 30% 향상)

🐦 X 트렌드
- #ViteConf2025 진행 중 (라이브 중)
- 한국: "Nuxt 4 언제?" 관심 폭발

📦 라이브러리 업데이트
- pinia@2.3.0: Devtools 개선
- vite@7.0.1: 핫픽스

💡 주목: Vite 7로 마이그레이션 검토 추천
```

---

### 점심 루틴 (12:30-13:00) - 에러 해결

```bash
# 에러 발생 시

"ask_grok 도구로 급하게:

[에러 메시지]

빠른 해결법 알려줘. Stack Overflow 최신 답변 찾아서."
```

---

### 저녁 루틴 (18:00-18:30) - 내일 작업 준비

```bash
"ask_grok 도구로:

내일 작업: Vue 프로젝트에 Dark Mode 구현

필요 정보:
1. 2025년 Vue Dark Mode 베스트 프랙티스
2. 추천 라이브러리 (경량화 중요)
3. 10분 내 프로토타입 만들 수 있는 방법
4. X에서 개발자들이 추천하는 방법

간단한 시작 코드도 알려줘."
```

---

## 팁과 트릭

### 1. 효과적인 Grok 프롬프트

#### ❌ 나쁜 예
```
"React 알려줘"
```

#### ✅ 좋은 예
```
"ask_grok 도구로:

2025년 11월 현재 React 생태계 최신 트렌드를 
X/Twitter와 공식 블로그 기반으로 조사해줘.

특히:
- React 19 주요 기능
- 커뮤니티 반응 (X)
- 한국 개발자들의 채택률"
```

---

### 2. 모델 선택 전략

#### 텍스트 모델

| 작업 | 도구 · 모델 | 추론 강도 | 이유 |
|------|------|------|------|
| 버전·릴리스 날짜 확인 | ask_grok · grok-4.3 | none / low | 가장 빠르고 쌈 ($1.25/$2.50) |
| 긴급 에러 해결 | ask_grok · grok-4.7 | medium | 검색 + 원인 추론 |
| 트렌드 리서치·커뮤니티 반응 | ask_grok · grok-4.7 | medium | 웹 + X 검색, 출처 포함 |
| 브레인스토밍 | ask_grok · grok-4.7 (search: off) | medium | 검색 없이 아이디어만 |
| 아키텍처 결정·트레이드오프 | ask_grok · grok-4.7 | high / xhigh | 다단계 논리 분석 |
| 코딩 에이전트 보조 | ask_grok · grok-build-0.1 | — | 코딩 특화, $1/$2 |
| 여러 출처 종합 리포트 | grok_deep_research | agents 4 / 16 | 멀티 에이전트 교차 확인 |
| 1M 토큰짜리 문서 분석 | ask_grok · grok-4.3 | low | 1M 컨텍스트 |

#### Imagine · Voice

| 작업 | 도구 | 모델 | 비용 감 |
|------|------|------|------|
| 이미지 생성 | generate_image | 2.0 | 입력 $0.01 · 출력 $0.04/장 |
| 이미지 편집·합성 | edit_image | 2.0 | 입력 $0.01 · 출력 $0.04/장 |
| 영상 시안 | generate_video | 1.5-lite 480p | $0.02/초 |
| 영상 최종본 | generate_video | 1.5 720p / 1080p | $0.14 / $0.25 /초 |
| 레퍼런스·보이스 영상 | generate_video | 1.5 (≤720p) | $0.14/초 |
| 영상 수정·연장 | edit_video / extend_video | grok-imagine-video | $0.07/초 (720p) |
| 내레이션 | text_to_speech | Grok Voice | 100만 자당 $15 |
| 받아쓰기 | transcribe_audio | transcribe-2.0 | REST $0.10 · Streaming $0.20/시간 |

---

### 3. 검색 범위 지정

v2부터는 말로 부탁하는 대신 **인자로 정확히 지정**한다 (문장으로도 여전히 통한다).

```bash
# X만 검색, 특정 계정, 기간 (to_date는 그날 미포함)
ask_grok
prompt: "xAI 공식 계정이 발표한 API 변경점 요약"
search: "x"
allowed_x_handles: ["xai", "xAIDevelopers"]
from_date: "2026-10-01"
to_date: "2026-10-23"

# 공식 문서·GitHub만 (최대 5개 도메인)
allowed_domains: ["nextjs.org", "github.com", "vercel.com"]

# 특정 사이트 제외
excluded_domains: ["medium.com"]

# 검색 끄기 (주어진 context만으로 추론)
search: "off"

# 검색 라운드 상한 (비용·속도)
max_turns: 2

# X 게시물의 이미지·영상까지 보게
enable_image_understanding: true
enable_video_understanding: true
```

---

### 4. 비용 최적화

```bash
# 텍스트
간단한 사실 확인 → grok-4.3 + reasoning_effort "low" (또는 "none")
일반 리서치 → grok-4.7 + "medium"
정말 어려운 판단만 → "high" / "xhigh"
같은 주제 후속 질문 → previous_response_id (앞 대화를 다시 붙여 넣지 않아도 됨)
검색이 필요 없는 일 → search: "off"

# Imagine
이미지: 출력 $0.04/장 (입력 이미지 $0.01). 1.0은 출력 $0.02로 시안용
영상: 1.5-lite 480p 4~6초로 동작 확인 (≈$0.10) → 1.5 720p → 최종만 1080p
결과마다 Cost(실제 청구액) 또는 Estimated cost가 찍힌다

# 단가 (2026-12)
grok-4.7  입력 $2.00 / 출력 $6.00 (1M 토큰)
grok-4.3  입력 $1.25 / 출력 $2.50
웹 검색   1천 회 $5,  X 검색 게시물 1천 개 $5
이미지 2.0 입력 $0.01 / 출력 $0.04 (장당)
```

---

### 5. Claude + Grok 조합

```bash
# 패턴 1: 검색 → 구현
1. Grok: 최신 방법 검색
2. Claude: 코드 구현

# 패턴 2: 아이디어 → 실행
1. Grok: 브레인스토밍
2. Claude: 구체화 및 파일 생성

# 패턴 3: 에러 → 해결
1. Grok: 해결법 검색
2. Claude: 코드 수정 적용
```

---

### 6. Grok + Gemini + Claude 3-Agent

```bash
# 완벽한 조합
1. Grok: 최신 트렌드 검색
   "Grok: Vue 3.5 새로운 기능?"
   
2. Gemini: 전체 코드베이스 분석
   "Gemini: 우리 코드에 Vue 3.5 적용하면?"
   
3. Claude: 실제 구현
   "Claude: Gemini 분석 기반으로 마이그레이션"
```

---

## 실전 체크리스트

### 기술 리서치 시
- [ ] Grok로 최신 트렌드 검색
- [ ] X 커뮤니티 의견 수집
- [ ] 공식 문서 최신 버전 확인
- [ ] 실제 사용자 경험담 찾기

### 에러 발생 시
- [ ] 에러 메시지 Grok로 검색
- [ ] Stack Overflow 최신 답변 확인
- [ ] GitHub Issues 체크
- [ ] 임시 해결법 vs 근본 해결 판단

### 라이브러리 선택 시
- [ ] npm 다운로드 수 확인
- [ ] X 커뮤니티 만족도 조사
- [ ] 실제 마이그레이션 경험 수집
- [ ] 팀 상황 고려한 추천 받기

### 브레인스토밍 시
- [ ] 최신 트렌드 반영
- [ ] 실현 가능성 평가 요청
- [ ] 참고 사례 수집
- [ ] 우선순위 매트릭스 작성

---

## 마치며

### Grok의 핵심 가치

1. **⏱️ 시간 절약**: 리서치 시간 90% 단축
2. **🎯 최신성**: 실시간 정보 접근
3. **💡 창의성**: AI 브레인스토밍 파트너
4. **🌐 글로벌 + 로컬**: 세계 트렌드 + 한국 커뮤니티

### 3-Agent 시스템의 완성

```
Claude (일상 업무) 95%
    ↓
Grok (검색/아이디어) 3%
    ↓
Gemini (대규모 분석) 2%
```

### 다음 단계

1. ✅ Grok MCP 일상에 통합
2. 📊 1개월 사용 후 비용/효과 분석
3. 🤝 팀원들과 베스트 프랙티스 공유
4. 🚀 Agent 워크플로우 고도화

---

**Happy Searching & Brainstorming with Grok! 🔍💡**

**Remember**: Grok은 당신의 24/7 기술 리서처입니다! 🚀
