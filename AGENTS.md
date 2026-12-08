# 프로젝트: 사진 한 장으로 여행 코스 만들기 (해커톤, 마감 1일)

## 서비스
사용자가 여행지 사진을 올리면 → 장소 인식 → 하루 여행 코스(이동수단, 주변 맛집/볼거리, 기념품)를 생성해 지도와 타임라인으로 보여준다. 로그인한 사용자는 코스를 저장하고, 공유 링크(/c/[id])로 공개할 수 있다.

## 스택
- Next.js (App Router, TypeScript), Tailwind, 모바일 우선 UI, 한국어 UI
- Supabase (Auth, Postgres, Storage), Vercel 배포
- LLM: Gemini API 무료 티어(비전 포함). 모델 ID는 환경변수 GEMINI_MODEL로 분리
- 폴백 LLM: Groq 또는 OpenRouter (OpenAI 호환 엔드포인트, 환경변수로 base URL/모델/키 분리)
- 장소 검색/지도: 카카오 로컬 REST API + 카카오맵 JS SDK
- 길찾기: 카카오모빌리티 길찾기 API (자동차). 대중교통은 LLM 제안으로 대체

## 규칙
- 모든 LLM 호출은 lib/llm.ts 한 곳을 통해서만 한다 (Gemini 우선, 429/오류 시 폴백).
- LLM 출력은 반드시 JSON 스키마로 강제하고 zod로 검증한다. 실패 시 1회 재시도.
- API 키는 코드에 하드코딩하지 않는다. .env.local 과 .env.example(키 이름만)로 관리하고, 서버 전용 키는 클라이언트에 노출하지 않는다.
- 사용자 사진은 Supabase Storage에 비공개로 저장한다. 공유 페이지에는 사진을 노출하지 않고 장소 정보와 코스만 공개한다.
- 데모 안정성: 샘플 사진 3장의 결과를 data/samples/*.json 에 캐시해 두고, ?demo=1 이거나 모든 API가 실패하면 캐시 결과를 보여준다.
- 시간이 부족하다. 동작하는 최소 구현을 우선하고, 불필요한 추상화·테스트 프레임워크는 만들지 않는다.
- 각 작업 끝에 npm run build 가 통과해야 한다.

## 공통 타입 (lib/types.ts)
PlaceGuess { name, region, lat?, lng?, confidence(0-1), reason }
CourseStop { time, type('transport'|'food'|'sight'|'souvenir'|'cafe'), name, address, lat, lng, description, transport_to_next? }
Course { title, place: PlaceGuess, summary, stops: CourseStop[], transport_overview }
