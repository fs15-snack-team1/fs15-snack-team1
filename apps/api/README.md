# api

Zest 백엔드 애플리케이션(NestJS + Express 어댑터 + Apollo GraphQL Code-First + Drizzle ORM)입니다.

- 전체 설치·환경변수·로컬 실행 방법은 루트 [README.md](../../README.md)를 참고하세요.
- 백엔드 작업 규칙은 [AGENTS.md](./AGENTS.md) 및 루트 [AGENTS.md](../../AGENTS.md)를 참고하세요.

## 주요 명령어 (레포지토리 루트 기준)

- `pnpm --filter api dev`: 개발 서버 실행 (기본 `http://localhost:4000/graphql`)
- `pnpm --filter api build`: NestJS 프로덕션 빌드 (`dist/`)
- `pnpm --filter api lint`: Oxlint 타입 인식 린트 검사
- `pnpm --filter api check-types`: TypeScript 타입 검사
- `pnpm --filter api test`: Vitest 단위 테스트 실행
- `pnpm --filter api test:e2e`: Vitest + Supertest E2E 테스트 실행
- `pnpm --filter api db:generate`: Drizzle 스키마 변경분 SQL 마이그레이션 생성
- `pnpm --filter api db:migrate`: PostgreSQL에 마이그레이션 적용
- `pnpm --filter api db:seed`: 개발용 테스트 계정 시드 투입
- `pnpm --filter api db:seed:reference`: 참조 데이터 시드 투입
- `pnpm --filter api db:studio`: Drizzle Studio 실행
