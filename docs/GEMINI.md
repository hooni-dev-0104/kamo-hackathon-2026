# Gemini 연결 가이드

1. [Google AI Studio API 키 화면](https://aistudio.google.com/apikey)에 Google 계정으로 로그인하고 프로젝트를 선택하거나 생성한 뒤 키를 발급합니다.
2. 프로젝트 루트 `.env.local`에 `GEMINI_API_KEY`와 `GEMINI_MODEL`을 입력합니다. 기본 모델은 `gemini-3.5-flash-lite`입니다. 이미지 입력·구조화 출력을 지원하며, 입력한 키로 이미지+JSON 응답 성공을 확인했습니다. 최신 Hydrogen/3.8 Flash는 이번 검증에서503을 반환하여 실제 연결이 확인된 안정 버전 Flash-Lite를 선택했습니다. 무료 티어 여부와 한도는 계정/모델에 따라 다르므로 콘솔에서 확인합니다.
3. `npm run dev`를 재시작하고 JPEG/PNG/WebP 사진을 업로드합니다. `?demo=1`은 API를 호출하지 않는 데모이므로 실제 연결 검증 때는 제거합니다.
4. Vercel Settings → Environment Variables에 두 값을 등록합니다. Preview/Production 중 사용할 환경을 선택하고 다시 배포합니다. 로컬 `.env.local`은 업로드되지 않습니다.
5. 429/일시 장애 때는 폴백 모델을 시도하고, 최종 실패하면 샘플임을 명시한 캐시 코스로 전환합니다. 실제 사진 인식 성공과 샘플 표시를 구분하세요.

```dotenv
GEMINI_API_KEY=직접_입력
GEMINI_MODEL=gemini-3.5-flash-lite
```

키를 채팅이나 Git에 붙여넣지 마세요. `NEXT_PUBLIC_` 접두사도 붙이지 않습니다.

선택적 폴백: `FALLBACK_BASE_URL`은 `/v1`까지의 OpenAI 호환 API URL, `FALLBACK_API_KEY`, `FALLBACK_MODEL`을 설정합니다. 구조화 JSON 출력을 지원해야 합니다. 이미지 지원 모델일 때만 `FALLBACK_SUPPORTS_VISION=true`로 설정합니다. 텍스트 전용 폴백은 사진 분석에 사용하지 않습니다.

장소 주변 실제 검색과 경로 생성에는 별도로 `KAKAO_REST_KEY`가 필요하며, 지도에는 `NEXT_PUBLIC_KAKAO_JS_KEY`와 카카오 개발자 콘솔의 웹 도메인 등록이 필요합니다.

공식 문서: [키 발급](https://ai.google.dev/gemini-api/docs/api-key), [구조화 출력](https://ai.google.dev/gemini-api/docs/structured-output).
