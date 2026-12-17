# apps/api — AGENTS.md

> 상위 프로젝트 규칙과 SSOT 문서는 루트 [`AGENTS.md`](../../AGENTS.md)를 따릅니다.

## 백엔드 작업 규칙

- **ESM 전용**: `"type": "module"`, `moduleResolution: "nodenext"`입니다. 내부 상대 경로 import 끝에 `.js` 확장자를 반드시 붙이고, `__dirname` 대신 `import.meta.dirname`을 사용합니다.
- **런타임 · 어댑터**: 진입점은 `src/main.ts`, HTTP 어댑터는 Express(`@nestjs/platform-express`), 기본 포트는 `4000`입니다. 환경변수는 `src/env.ts`의 Zod 스키마로 검증합니다.
- **DB · 마이그레이션**: `src/db/db.module.ts`의 전역 토큰 `@Inject(DB)`로 Drizzle 인스턴스를 주입하며, 테이블 스키마는 `src/db/schema/`에 작성합니다. 스키마 변경 후 `pnpm --filter api db:generate`로 SQL을 생성·검토합니다.
- **계층 · DataLoader**: `Resolver`/`Controller` → `Service` → `Repository`로 분리합니다. 목록 N+1 방지용 `DataLoader`는 `src/common/loaders/loader.factory.ts`의 `create()`에 추가해 요청 단위로 생성되도록 합니다.
- **인증 · 에러**: 전역 `AuthGuard`(`src/common/auth/auth.guard.ts`)는 데코레이터 미지정 시 기본 `'user'`(`USER` 전용)로 동작합니다. 도메인 예외는 `src/common/app-error.ts`의 `AppError`와 `@zest/shared`의 `ErrorCode`를 사용합니다. REST/SSE 스트림 시작 전 HTTP 상태 매핑은 [`docs/03_API_CONTRACT.md`](../../docs/03_API_CONTRACT.md) 4.5절을 참고합니다.
- **GraphQL 스키마 동기화**: `apps/api/schema.gql`은 앱 부팅(`dev` 또는 `test:e2e`) 시 자동 생성됩니다. Resolver/Model을 변경하면 `schema.gql` 갱신 후 `pnpm --filter web codegen` 산출물을 함께 커밋합니다.
- **린트 · 테스트**: 린터는 `oxlint --type-aware`(`pnpm --filter api lint`), 테스트는 `vitest`(`vi.fn()` 사용, `pnpm --filter api test` / `pnpm --filter api test:e2e`)를 사용합니다.
