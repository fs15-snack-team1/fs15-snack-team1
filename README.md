# fs15-zest-team1

## 요구 사항

- Node.js 24
- pnpm 12.29.0 (`packageManager`로 고정, `corepack enable` 권장)
- Docker Desktop (실행 중이어야 함)

## 시작하기

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
# apps/api/.env 의 JWT_ACCESS_SECRET 을 아래 값으로 교체
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
docker compose up -d
# DB가 뜰 때까지 몇 초 기다린 뒤 진행
pnpm --filter api db:migrate
pnpm --filter api db:seed
pnpm dev
```

- web: http://localhost:3000
- api: http://localhost:4000/graphql
- DB 보기: `pnpm --filter api db:studio`

## 인증 테스트 (개발용)

seed 계정

- USER: `00000000-0000-4000-8000-000000000001`
- ADMIN: `00000000-0000-4000-8000-000000000002`

1. 토큰 발급

```graphql
query {
  devToken(userId: "00000000-0000-4000-8000-000000000001", role: "USER")
}
```

2. 헤더에 `Authorization: Bearer <토큰>` 추가 후

```graphql
query {
  me {
    id
    email
    nickname
  }
}
```

## 개발 가이드

### DataLoader (목록 N+1 방지)

- 목록의 연관 필드는 DataLoader로 조회해요.
- loader는 `apps/api/src/common/loaders/loader.factory.ts`의 `create()`에 추가해요. 요청마다 새로 생성되니 직접 `new` 하지 마세요.
- resolver에서는 `@Context() ctx: GqlContext`로 받아 `ctx.loaders.xxx.load(id)`로 써요. 예시는 `userById`를 참고하세요.

### GraphQL 스키마 변경 시

- `apps/api/schema.gql`은 빌드가 아니라 NestJS 앱 부팅(`pnpm dev` 또는 `pnpm --filter api test:e2e`) 시 자동 갱신돼요.
- 백엔드 Resolver나 Model을 수정하면 `schema.gql`을 갱신한 뒤 `pnpm --filter web codegen`을 실행해 `apps/api/schema.gql`과 `apps/web/src/gql/` 변경분을 함께 커밋해요. (CI에서 `codegen` 후 `git diff --exit-code`로 동기화를 검사해요.)

### 문서 읽는 순서

1. [AGENTS.md](./AGENTS.md) — 최상위 작업 기준, SSOT 라우팅 맵, 변경 검증 워크플로우
2. [docs/01_SPEC.md](./docs/01_SPEC.md) — 기능 요구사항(`P0`~`P2`), 역할별 권한, 비즈니스 규칙, 폴백 표
3. [docs/02_ERD.md](./docs/02_ERD.md) — DB 테이블·컬럼·제약 명세, 삭제·탈퇴 트랜잭션
4. [docs/03_API_CONTRACT.md](./docs/03_API_CONTRACT.md) — REST/SSE 규약, 에러 코드, 목표 GraphQL SDL 청사진, 리졸버 불변 규칙
5. [docs/04_DECISIONS.md](./docs/04_DECISIONS.md) — 팀 회의에서 확정할 미결 항목(`OPEN`) 백로그

### 현재 구현 현황 및 권장 구현 순서

- **현재 완료**: `users` 스키마·시드, `@zest/shared` 에러 코드 14종(`src/errors.ts`) 및 AI 공유 Zod 스키마(`src/ai-schemas.ts`), JWT 전역 `AuthGuard`, 요청 단위 `DataLoader` 팩토리, `health`/`devToken`/`me`, `urql` + Codegen 파이프라인.
- **목표 일정**: 중간 발표 `2027.01.06` / 최종 `2027.01.26` (`P0` → `P1` → `P2` 전체 구현).
- **Wave 0 (기반 정비)**: 문서·지침 정합화, 공통 설정·CI 정비.
- **Wave 1 (공통 코어)**: OAuth(`/auth/*`), AI 동의 및 단일 AI 쿼터·로깅 서비스 래퍼, 표준 역량 태그(`tags`).
- **Wave 2 (데이터 입력 줄기 — 병렬 가능)**:
  - 트랙 A: 경험 자산화(`EXP` — 직접 등록·태그·AI STAR 인터뷰·GitHub 추출)
  - 트랙 B: 공개 공고(`SEED` 시드 우선)·개인 공고·지원 상태 머신·전형 일정(`JOB`/`APP`)
- **Wave 3 (AI 핵심 파이프라인 — 병렬 가능)**: 역량 갭 분석(`GAP`), 근거 자소서 SSE(`CL`), 모의면접 SSE(`INT`), 관리자 AI 운영 대시보드(`ADM`).
- **Wave 4 (고도화 및 확장 — 병렬 가능)**: `P1`(자격증 스펙 및 대시보드 D-day 합류, 자소서 환각·과장 점검, 음성 입력 보조) 및 `P2`(포트폴리오 텍스트 추출, `.ics` 내보내기, 공공 채용 API 연동, 익명 커뮤니티·신고 관리).
