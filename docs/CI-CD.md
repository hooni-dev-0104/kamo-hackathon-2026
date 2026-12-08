# main 자동 배포

`.github/workflows/deploy.yml`은 `main`에 push하면 린트·테스트·빌드를 검사한 다음 기존 Vercel 프로젝트에 프로덕션 배포합니다. Actions의 **Run workflow**로 수동 실행할 수도 있으며, 수동 실행도 `main`에서만 허용합니다.

## 한 번만 설정할 항목

1. [Vercel 토큰 설정](https://vercel.com/account/settings/tokens)에서 `hooni's projects` 팀에 필요한 범위로 토큰을 발급합니다. 만료 기간을 지정하고 만료 전에 교체합니다.
2. GitHub 저장소 **Settings → Environments → New environment**에서 `production` 환경을 만듭니다.
3. 해당 환경의 **Deployment branches and tags**를 **Selected branches and tags**로 설정하고 `main` 브랜치만 허용합니다. `main` 변경은 보호 브랜치 규칙과 코드 검토를 통해 관리하세요.
4. **Settings → Secrets and variables → Actions → New repository secret**에서 이름을 `VERCEL_TOKEN`으로 지정하고 토큰을 직접 입력합니다. 이미 저장한 repository secret은 production 환경에서도 사용할 수 있습니다. 토큰을 채팅·Git·워크플로 파일에 붙여넣지 마세요.
5. [Actions](https://github.com/hooni-dev-0104/kamo-hackathon-2026/actions)에서 실행 결과를 확인합니다. Vercel 프로젝트/팀 ID는 비밀 값이 아니므로 워크플로에 고정했습니다.

자동 배포 요청에 맞춰 별도의 수동 승인 단계는 추가하지 않았습니다. 이미 환경에 승인 규칙이 있다면 그 규칙에 따라 대기합니다. 비밀 값이 없는 경우 명확한 오류를 내고 배포 전에 중단합니다.

## 실행 순서

`npm ci` → `npm run lint` → `npm test` → `npm run build` → `vercel pull --environment=production` → `vercel build --prod` → `vercel deploy --prebuilt --prod`.

첫 빌드는 외부 배포 자격 증명 없이 애플리케이션을 검증합니다. 두 번째 빌드는 Vercel의 프로덕션 설정과 공개 환경변수를 적용해 `.vercel/output`을 생성합니다. `--prebuilt`는 이 출력물을 배포합니다. 두 빌드 중 하나라도 실패하면 배포하지 않습니다. 실행끼리 겹쳐 배포하지 않도록 concurrency를 설정했고, 진행 중인 배포를 새 push가 강제로 취소하지 않습니다.

기존 Vercel Production 환경의 Gemini·Kakao·Supabase 설정을 사용합니다. 서버 전용 Secret은 GitHub에 중복 등록하지 않습니다. `.vercel` 파일이나 환경파일을 Actions artifact로 업로드하지 않습니다. Vercel Git 자동 배포도 같은 저장소에 연결하면 중복 배포가 생길 수 있으므로 배포 경로는 하나로 관리하세요.

## 고정 버전과 검증

- `actions/checkout` v7.0.1: `3d3c42e5aac5ba805825da76410c181273ba90b1`
- `actions/setup-node` v7.2.0: `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce`
- Vercel CLI: `68.7.0`; Node.js: `22`

2026-12-08에 각 공식 GitHub 릴리스와 npm registry에서 버전을 확인했습니다. 해당 CLI를 실행해 버전을 확인했고, 격리된 설정 디렉터리와 가짜 테스트 토큰으로 `VERCEL_TOKEN` 환경변수를 읽는 것까지 확인했습니다. 실제 토큰을 사용한 GitHub Actions 배포는 사용자 Secret 등록 후 첫 실행에서 확인해야 합니다.

공식 문서: [Vercel CLI 인증 환경변수](https://vercel.com/docs/cli/global-options#token), [CI/CD 배포](https://vercel.com/docs/deployments/configure-a-build), [GitHub Actions 보안](https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions).
