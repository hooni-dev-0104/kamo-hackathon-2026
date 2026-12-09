# 가입 확인 이메일

- 대상: Supabase **Authentication → Emails → Confirm sign up**
- 제목: **네컷여행 이메일 주소를 확인해 주세요**
- 본문: [`supabase/templates/confirmation.html`](../supabase/templates/confirmation.html) 전체 HTML

아이보리 배경, 흰 카드, 청록색 버튼으로 구성했습니다. 본문은 16px, 버튼 높이는 약56px이며, 최대560px 테이블이 좁은 화면에 맞춰 줄어듭니다. 외부 이미지·폰트·추적 요소 없이 인라인 스타일만 사용합니다.

## 인증 링크 유지

버튼과 대체 링크 모두 `{{ .ConfirmationURL }}`을 그대로 사용합니다. 이 변수에는 Supabase의 이메일 확인 요청과 리디렉션 정보가 포함됩니다. `{{ .RedirectTo }}`로 직접 교체하면 이메일 확인 단계를 건너뛰므로 바꾸지 않습니다. 앱에서 전달하는 `emailRedirectTo`와 Supabase의 허용 리디렉션 주소는 기존 로그인 구성대로 유지합니다.

이 변경은 메일 제목·본문만 대상으로 합니다. Confirm email, 토큰 만료 시간, 인증 제공자, URL 허용 목록 등 인증 설정은 바꾸지 않습니다.

## 확인 사항

- `{{ .ConfirmationURL }}` 세 군데(버튼 href·대체 링크 href·표시 주소)를 유지했는지 확인합니다.
- Supabase Preview에서 제목과 본문을 확인하고, 실제 가입 확인 메일에서 버튼과 대체 링크를 검증합니다.
- 다른 종류의 인증 메일(비밀번호 재설정, 이메일 변경 등)에 이 가입 문구를 그대로 적용하지 않습니다.
- 정적 HTML 구조·링크 변수·외부 자산 부재를 검증했습니다. 실제 발송, 받은편지함 렌더링, 링크 소비까지의 검증은 별도입니다.

공식 문서: [Supabase Email templates](https://supabase.com/docs/guides/auth/auth-email-templates).

2026-12-08: 사용자 SMTP 설정 후 Supabase Confirm sign up의 제목과 본문에 적용했습니다. 기본 영문 본문을 제거했고, 보조 링크 표시 문구는 ‘이메일 확인 링크 열기’로 바꿨습니다. 인증 주소용 {{ .ConfirmationURL }}은 href 두 곳에 유지합니다. 미리보기에서 변수는 실제 사용자 링크로 치환되지 않으며 실제 발송 때 치환됩니다.
