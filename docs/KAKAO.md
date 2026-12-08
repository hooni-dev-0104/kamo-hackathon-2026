# 카카오 연결

1. [카카오 Developers](https://developers.kakao.com/)에서 앱을 생성하거나 기존 앱을 선택합니다.
2. 앱 설정 → 앱 → 플랫폼 키에서 REST API 키와 JavaScript 키를 확인합니다. 키 값을 채팅이나 Git에 붙여넣지 않습니다.
3. `.env.local`에 두 값을 직접 입력합니다.

```dotenv
KAKAO_REST_KEY=직접_입력
NEXT_PUBLIC_KAKAO_JS_KEY=직접_입력
```

4. JavaScript 키의 JavaScript SDK 도메인에 `http://localhost:3000` 및 사용할 Vercel 주소(경로 없이 origin)를 등록합니다. 휴대폰에서 로컬 IP로 접속하면 그 IP 주소와 포트도 등록합니다.
5. REST API 키의 활성 상태와 서비스 정보를 확인합니다. REST 키는 장소 검색·자동차 길찾기용이며 서버에서만 사용합니다. JS 키는 브라우저 지도용으로 도메인 제한을 적용합니다. Admin 키는 사용하지 않습니다.
6. `npm run dev`를 재시작합니다. Vercel에서도 쓰려면 동일한 환경변수를 해당 Preview 환경에 직접 등록하고 재배포합니다.
7. 앱의 Google 로그인과 카카오 지도는 별개입니다. 카카오 로그인·OAuth Redirect URI는 이 앱의 지도 기능에 필요하지 않습니다.

지도 미리보기 대신 실제 지도가 뜨고, 타임라인에 카카오 길찾기 자동차 시간/거리가 표시되면 연동된 것입니다. API 실패 시 직선거리 추정 표시가 나옵니다. 서비스별 사용량·무료 한도는 개발자 콘솔에서 확인합니다.

공식 문서: [웹 지도 키·도메인 설정](https://apis.map.kakao.com/web/guide/), [로컬 API](https://developers.kakao.com/docs/ko/local/dev-guide), [길찾기 설정](https://developers.kakaomobility.com/en/guide/navi-api/start).
