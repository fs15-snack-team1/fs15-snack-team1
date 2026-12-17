# web

Zest 프론트엔드 애플리케이션(Next.js App Router + Tailwind CSS v4 + urql + GraphQL Code Generator)입니다.

- 전체 설치·환경변수·로컬 실행 방법은 루트 [README.md](../../README.md)를 참고하세요.
- 프론트엔드 작업 규칙은 [AGENTS.md](./AGENTS.md) 및 루트 [AGENTS.md](../../AGENTS.md)를 참고하세요.

## 주요 명령어 (레포지토리 루트 기준)

- `pnpm --filter web dev`: 개발 서버 실행 (`http://localhost:3000`)
- `pnpm --filter web build`: Next.js 프로덕션 빌드 (`.next/`)
- `pnpm --filter web lint`: ESLint 검사
- `pnpm --filter web check-types`: `next typegen` 및 TypeScript 타입 검사
- `pnpm --filter web codegen`: `apps/api/schema.gql` 기준 `src/gql/` 타입 생성
