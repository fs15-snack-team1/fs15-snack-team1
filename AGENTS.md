# AGENTS.md — Zest 개발 및 AI 에이전트 작업 기준

> **Zest** 리포지토리에서 작업하는 모든 개발자와 AI 코딩 에이전트의 최상단 진입 문서입니다.  
> 각 규칙은 단 하나의 SSOT 문서에만 상세 정의되어 있으니, 작업 영역에 맞는 기준 문서를 먼저 확인하세요.

---

## 1. 프로젝트 및 확정 기술 스택

- **서비스**: `Zest` — IT 직군 특화 AI 취업 준비 통합 플랫폼 (`경험 자산화 → 공고 분석 → 역량 갭 진단 → 근거 기반 자소서 → 지원·일정 관리 → 직무별 AI 모의 면접 → 보완 루프`)
- **일정 / 인원**: `2026.12.09 ~ 2027.01.26` (7주) / 풀스택 5명
- **구현 범위 원칙**: `P0`(핵심 파이프라인) → `P1`(고도화) → `P2`(전체 구현하되 일정·외부 여건에 따라 세부 범위 유동 조정) 순으로 전체 범위를 구현합니다.

### 확정 기술 스택
| 영역 | 기술 |
| :--- | :--- |
| **언어 / 모노레포** | `TypeScript` (`strict`) · `pnpm Workspace` · `Turborepo` |
| **프론트엔드** | `Next.js` · `Tailwind CSS` · `urql` · `GraphQL Code Generator` |
| **백엔드 / HTTP** | `NestJS` · `Express` 어댑터 |
| **일반 API / 스트리밍** | `GraphQL Code-First` (`POST /graphql`) · `REST + SSE` (`POST /api/stream/...`) |
| **DB / 마이그레이션** | `PostgreSQL 18.3` · `Drizzle ORM` · `drizzle-kit` |
| **공유 검증 스키마** | `Zod` (`packages/shared/src/ai-schemas.ts`) |
| **AI 모델** | `Claude Haiku 5.5` (`ANTHROPIC_MODEL`, 기본 `claude-haiku-5-5`, 하드코딩 금지) |
| **컨테이너 / CI** | `Docker` · `Docker Compose` *(로컬 DB용; `turbo prune` + 멀티 스테이지 이미지 빌드는 배포 단계 도입 예정이며 현재 CI는 포맷·린트·codegen·타입·빌드·테스트만 수행)* |

### 모노레포 워크스페이스 구조
- `apps/web` — Next.js 페이지, Tailwind UI, GraphQL 연산 문서, Codegen 생성 타입(`src/gql/`), SSE 수신 처리
- `apps/api` — NestJS 도메인 모듈(Express 어댑터), Resolver·Controller, Service·Repository, DataLoader, 외부 API/AI 어댑터, `src/db/schema/` Drizzle 스키마·마이그레이션
- `packages/shared` — 웹·서버 공용 에러 코드(`src/errors.ts`), AI/JSONB 공유 Zod 스키마(`src/ai-schemas.ts`)
- `packages/ui` — 버튼·공고 카드·상태 배지 등 공통 UI 컴포넌트 *(예정 — UI 담당자 생성 전까지 미생성; 임시 공통 UI는 `apps/web/src/components` 사용)*

---

## 2. 문서별 단일 책임 (SSOT 라우팅 맵)

동일한 내용을 여러 문서에 중복 기재하지 않습니다. 변경이 생기면 **해당 책임을 가진 문서 단 한 곳**만 수정합니다.

| 우선순위 | 기준 소스 | 유일한 책임 (Single Responsibility) |
| :---: | :--- | :--- |
| **1** | **실제 스키마 코드** (`Drizzle` · `NestJS GraphQL` · `Codegen` · `Zod`) | 백엔드 초기화 이후 데이터·타입·입출력의 최우선 SSOT |
| **2** | [`docs/02_ERD.md`](./docs/02_ERD.md) | 테이블, 컬럼, `pgEnum`, 제약(`UNIQUE`/`CHECK`/`ON DELETE`/Partial Index), 삭제·탈퇴 트랜잭션 |
| **3** | [`docs/03_API_CONTRACT.md`](./docs/03_API_CONTRACT.md) | HTTP/SSE 엔드포인트, 권한 가드, 에러 코드, 목표 GraphQL SDL 청사진, 공유 Zod 매핑, 리졸버 실행 규약 |
| **4** | [`docs/01_SPEC.md`](./docs/01_SPEC.md) | 기능 요구사항(P0~P2), 역할별 권한, 도메인 비즈니스 규칙, 실패 폴백, E2E 검증 시나리오, NFR |
| **5** | [`docs/04_DECISIONS.md`](./docs/04_DECISIONS.md) | 아직 확정되지 않은 **미결 항목(`OPEN`) 전용 백로그** *(확정 즉시 해당 SSOT에 반영 후 삭제)* |

---

## 3. 에이전트 필수 코딩 가드레일

1. **레이어 경계 및 N+1 방지**: `Resolver`/`Controller`는 입출력·가드만 담당하고 업무 로직·트랜잭션 경계는 `Service`, Drizzle 쿼리는 `Repository`에 둡니다. Resolver에서 DB를 직접 조회하지 않으며, 목록의 연관 데이터 N+1은 요청 단위 `DataLoader`(`apps/api/src/common/loaders/loader.factory.ts`)로 묶어 조회합니다.
2. **인증·역할·소유권 격리**: 데코레이터 미지정 시 기본 가드 규칙은 `USER` 전용입니다. OAuth·Refresh Token Rotation과 `USER`/`ADMIN` 격리는 [`docs/01_SPEC.md`](./docs/01_SPEC.md)(3·4.1)와 [`docs/03_API_CONTRACT.md`](./docs/03_API_CONTRACT.md)(2.1·4.1)를 따릅니다. 모든 개인 리소스 Repository 쿼리는 `user_id = ctx.user.id`를, 대시보드·일정·`.ics`·모의면접 조회는 `applications.deleted_at IS NULL` 조인을 강제합니다.
3. **삭제 및 탈퇴 무결성**: 활성 사용자 단건 삭제(Soft Delete)와 회원 탈퇴 4단계 단일 트랜잭션 순서는 구현 전 [`docs/02_ERD.md`](./docs/02_ERD.md) 핵심원칙 3 원문을 직접 확인해 따릅니다.
4. **AI 파이프라인·사용자 검수·SSE**: 모든 AI 호출은 사전 동의·일일 쿼터·Zod 검증·실패 복구·마스킹 로그를 거치는 단일 공통 Service 래퍼를 통과해야 하며, 생성 결과로 기존 데이터를 자동 덮어쓰지 않습니다. 상세 규칙과 SSE 중단·에러 처리는 [`docs/03_API_CONTRACT.md`](./docs/03_API_CONTRACT.md)(4.2·4.3·4.5·6.1)와 [`docs/01_SPEC.md`](./docs/01_SPEC.md)(5장)를 따릅니다.
5. **도메인 불변식 및 SSRF 방어**: `extractionToken`, 지원 상태 전이·종료 잠금, 자소서 출처 번호·문항 순서 변경, 갭 분석 stale 해시, SSRF 방어 등 세부 규약은 요약에 의존하지 말고 구현 전 [`docs/03_API_CONTRACT.md`](./docs/03_API_CONTRACT.md) 6장 원문을 직접 확인합니다.
6. **단일 타입 관리**: DB `jsonb` · LLM 입출력 · GraphQL 타입은 [`packages/shared/src/ai-schemas.ts`](./packages/shared/src/ai-schemas.ts)를 단일 소스로 유지하고, `apps/web`에서 GraphQL 응답 타입을 수동 선언하지 말고 `apps/web/src/gql/` Codegen 산출물만 사용합니다.
7. **미결 상수 분리**: [`docs/04_DECISIONS.md`](./docs/04_DECISIONS.md)에 남아 있는 미결 임계값은 하드코딩하지 않고 환경변수·설정 상수로 분리합니다.

---

## 4. 변경 검증 워크플로우

- **API 변경 시**: `packages/shared/src/ai-schemas.ts`(필요 시) → NestJS GraphQL Code-First 수정 → 스키마 생성 → `apps/web` GraphQL Codegen → `typecheck` · `lint` · `test`
- **DB 변경 시**: `apps/api/src/db/schema/` Drizzle 수정 → `drizzle-kit` SQL 생성·검토 → PostgreSQL 마이그레이션 테스트
- **미결 항목(`OPEN`) 확정 시**: 합의된 값을 해당 SSOT 문서(`01`·`02`·`03` 또는 `AGENTS.md`)에 직접 반영하고 `docs/04_DECISIONS.md`에서 해당 행을 삭제합니다.
- **실행 명령어**: `pnpm dev` / `pnpm build` / `pnpm lint` / `pnpm check-types` / `pnpm test` / `pnpm format` / `pnpm format:check` / `pnpm --filter web codegen` / `pnpm --filter api db:generate` / `pnpm --filter api db:migrate` / `pnpm --filter api db:seed` / `pnpm --filter api db:seed:reference` / `pnpm --filter api db:studio` / `pnpm --filter api test:e2e`
