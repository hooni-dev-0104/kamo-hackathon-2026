# 검증 기록 — 2026-12-08

- `npm run build`: 성공. Next.js 16.5.1, Webpack, 모든 페이지/API/Proxy 빌드.
- `npm run lint`, `npm run typecheck`: 성공.
- `npm test`: 39개 통과. 이미지 구조·GPS·업로드 제한·지연 스트림, 후보 외 장소 거부, 방문 순서, 429 폴백, 스키마 재시도, 경로 성공/실패/좌표 제한, 데모 API, 저장 입력 검증 포함.
- 실제 Gemini: `gemini-3.5-flash-lite` 이미지+JSON 요청 성공. `/api/analyze`에 테스트용 픽셀을 전송했을 때 confidence 0, 위치 미확인 응답 확인. 장소 인식 정확도 평가는 별도 실제 여행 사진이 필요함.
- 브라우저: 390×844 모바일 화면, 가로 넘침 없음(본문375px), 부산 샘플 전환, 지도 미리보기, SSR 공유 페이지, 링크 복사, 미설정 내 여행 안내 확인. 관찰한 콘솔 오류 없음. 참조 이미지가 없어 시각적 일치 점수는 부여하지 않음.
- Vercel Preview: READY. 홈 데모 및 `/c/demo-busan` 모두 HTTP200, 코스/타임라인 렌더링 확인.
- Preview URL: https://kamo-hackathon-2026-5fz8n5j2e-hoonis-projects-1ccfd37e.vercel.app

## 외부 설정 후 추가 검증

- Kakao 실연동: 해운대 주변 후보31개/4개 카테고리 검색, 자동차6구간 모두 카카오 응답 성공(377개 경로 좌표), 모바일 실제 지도/번호 핀 표시 확인. 전체 `/api/course`는 HTTP200, isDemo=false,5개 stop과281개 경로 좌표로 성공(약26초).
- Supabase URL/anon 키 미설정: 실제 SQL 실행, OAuth 로그인, DB 저장/RLS, Storage 업로드는 미검증. 사용자 요청대로 SQL은 자동 실행하지 않았음.
- Gemini·Kakao 키는 로컬에만 설정됨. Vercel에는 환경변수를 직접 등록하고 재배포해야 함. Preview에는 비밀 값을 업로드하지 않았음.
- OpenAI 호환 폴백은 모의 요청으로 검증했고 실제 공급자 키는 미설정.
- 각 기능 단위 로컬 빌드와 통합 빌드를 수행했으며, Vercel은 기본 프로젝트/API 통합/최종 통합 네 차례 배포를 검증함. 7개 단계 각각에 별도 배포를 생성하지는 않았음.
