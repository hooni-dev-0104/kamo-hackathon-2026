# 네컷여행
1. `npm ci` 후 `.env.example`을 `.env.local`로 복사하고 값을 직접 입력합니다.
2. `npm run dev`로 실행합니다. 키 없이도 `/?demo=1`에서 샘플을 볼 수 있습니다.
3. Vercel에 이 Next.js 프로젝트를 연결하고 `.env.example`에 있는 환경변수를 등록합니다.
4. 기본 제공자는 `AI_PROVIDER=openai`, `OPENAI_API_KEY`, `OPENAI_MODEL=gpt-6.1-terra`로 설정합니다. Gemini는 `GEMINI_MODEL=gemini-3.5-flash-lite`와 기존 키가 있으면 실패 시 대체 호출합니다. 별도 OpenAI 호환 폴백은 `FALLBACK_BASE_URL`, `FALLBACK_API_KEY`, `FALLBACK_MODEL`로 설정합니다. 비전 지원 모델만 `FALLBACK_SUPPORTS_VISION=true`로 지정합니다.
5. `npm run build`를 확인한 후 Vercel Preview로 배포합니다. 서비스 롤 키는 사용하지 않습니다.

## Supabase 설정 순서
1. Supabase 프로젝트를 만들고 SQL Editor에서 `supabase/schema.sql` 전체를 한 번 실행합니다. 테이블 → RLS → 비공개 photos 버킷/정책 순서가 파일에 포함되어 있습니다. 이 작업에서 원격 SQL을 자동 실행하지 않습니다.
2. 프로젝트 URL과 anon 키를 `.env.local` 및 Vercel에 등록합니다. `service_role`은 쓰지 않습니다.
3. 로그인하지 않아도 코스를 저장할 수 있습니다. 비로그인 사진은 저장하지 않고, 로그인한 사용자의 사진만 사용자 폴더에 비공개 저장합니다. 공유 페이지는 사진 경로나 사용자 ID를 조회하지 않습니다.

Gemini 상세 연결: [가이드](docs/GEMINI.md). 원본 사진은 5MB 이하, 브라우저가 긴 변 1280px·전송 4MB 이하로 줄입니다.

## Google 로그인 설정
- Supabase Authentication → Providers → Google을 활성화하고 Google Cloud의 OAuth Client ID/Secret을 입력합니다.
- Google Cloud 승인된 리디렉션 URI에는 Supabase가 표시하는 `https://<project>.supabase.co/auth/v1/callback`을 등록합니다.
- Supabase URL Configuration의 Site URL은 배포 도메인, Redirect URLs에는 `http://localhost:3000/auth/callback` 및 사용할 Vercel 도메인의 `/auth/callback`을 추가합니다.
- Vercel Preview 도메인도 테스트할 정확한 주소를 등록합니다. 로그인 전 만든 익명 코스는 이후 계정으로 자동 귀속되지 않습니다.

모바일: 반응형 단일 열 화면과 웹앱 manifest를 제공합니다. 홈 화면 추가는 브라우저 지원에 따르며, 오프라인 기능은 제공하지 않습니다.

카카오 상세 연결: [지도·장소 검색·길찾기 가이드](docs/KAKAO.md).
검증 명령: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`. Gemini 연결은 `node --conditions=react-server --import tsx scripts/test-gemini.ts`, 사진 분석은 `node --import tsx scripts/test-analyze.ts <사진경로>`로 확인합니다.

## 이메일 로그인
첫 화면은 이메일·비밀번호 로그인입니다. 아래 회원가입 링크에서 계정을 만들 수 있고 Google 로그인·게스트 둘러보기도 유지됩니다. 회원가입은 확인 메일을 거치며 비밀번호 확인과 한국어 오류 안내를 제공합니다.
Supabase 기본 SMTP는 프로젝트 팀의 이메일에만 발송할 수 있어 일반 사용자 가입을 공개하려면 Authentication → Emails → SMTP Settings에서 외부 SMTP를 연결해야 합니다. 이메일 확인을 끄지 않습니다. 실제 메일 수신·가입 완료는 SMTP 연결 후 검증해야 합니다.

main 자동 배포 설정은 [CI/CD 안내](docs/CI-CD.md)를 참고하세요. 로컬 빌드·lint·44개 테스트 및 모바일360/390px 화면 검증을 통과했습니다.

## 여러 사진 · 국내/해외 일정
- 출발지·출발시간은 필수이며 사진은 최대4장을 개별 리사이즈 후 순서대로 분석합니다. 인식이 불확실한 사진은 후보 선택 또는 국가 범위와 장소 직접 입력으로 확인합니다.
- 희망1~7일을 최소 기간으로 받아 모든 선택 장소와 이동·체류 시간이 맞도록 최대14일까지 늘립니다. 연장 사유와 출발지 현지 시각 기준을 표시합니다.
- 국내만 선택하면 카카오 장소 검색·자동차 경로를 사용합니다. 해외만 선택하면 LLM 추천·예상 이동시간을 사용합니다. 국내·해외 혼합 또는 국가 미확인은 생성 전 차단합니다.
- 기존 저장 코스와 단일 place API 입력도 유지합니다. 새 입력은 `{ places, origin, departureTime, dayCount }`이며 결과의 `planning_source`, `day_count`, `requested_day_count`, `extension_reason`, `stops[].day`로 출처와 일차를 구분합니다.
- 모든 사진 장소가 포함됐는지, 시간 순서·첫 이동시간·구간 이동시간·사진 장소 체류시간을 서버에서 검증합니다. 실패 시 요청과 무관한 샘플임을 명시합니다.
- 여러 사진은 로그인한 사용자의 비공개 Storage 사용자/코스 폴더에 저장합니다. 공유 페이지에는 사진을 표시하지 않습니다.
