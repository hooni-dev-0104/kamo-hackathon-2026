# 한 장의 여행
1. `npm ci` 후 `.env.example`을 `.env.local`로 복사하고 값을 직접 입력합니다.
2. `npm run dev`로 실행합니다. 키 없이도 `/?demo=1`에서 샘플을 볼 수 있습니다.
3. Vercel에 이 Next.js 프로젝트를 연결하고 `.env.example`에 있는 환경변수를 등록합니다.
4. Gemini 모델은 `GEMINI_MODEL`, OpenAI 호환 폴백은 `FALLBACK_BASE_URL`, `FALLBACK_API_KEY`, `FALLBACK_MODEL`로 설정합니다. 비전 지원 모델만 `FALLBACK_SUPPORTS_VISION=true`로 지정합니다.
5. `npm run build`를 확인한 후 Vercel Preview로 배포합니다. 서비스 롤 키는 사용하지 않습니다.
