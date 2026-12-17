# AGENTS.md — Zest 개발 및 AI 에이전트 작업 기준

> **Zest** 리포지토리에서 작업하는 모든 개발자와 AI 코딩 에이전트의 최상단 진입 문서입니다.  
> 각 규칙은 단 하나의 SSOT 문서에만 상세 정의되어 있으니, 작업 영역에 맞는 기준 문서를 먼저 확인하세요.

---

## 1. 프로젝트 및 확정 기술 스택

- **서비스**: `Zest` — IT 직군 특화 AI 취업 준비 통합 플랫폼 (`경험 자산화 → 공고 분석 → 역량 갭 진단 → 근거 기반 자소서 → 지원·일정 관리 → 직무별 AI 모의 면접 → 보완 루프`)
- **일정 / 인원**: `2026.12.09 ~ 2027.01.26` (7주) / 풀스택 5명
- **구현 범위 원칙**: `P0`(핵심 파이프라인) → `P1`(고도화) → `P2`(전체 구현하되 일정·외부 여건에 따라 세부 범위 유동 조정) 순으로 전체 범위를 구현합니다.

### 확정 기술 스택
| 영역 | 기술 | 핵심 운용 규칙 |
| :--- | :--- | :--- |
| **언어 / 모노레포** | `TypeScript` (`strict`) · `pnpm Workspace` · `Turborepo` | 루트에서 `--filter`로 대상 지정, 패키지 경계 준수 |
| **프론트엔드** | `Next.js` · `Tailwind CSS` | API 요청·응답은 `GraphQL Code Generator` 생성 타입만 사용 |
| **백엔드 / HTTP** | `NestJS` · `Express` 어댑터 | `Resolver/Controller` → 도메인 `Service` → `Repository` 계층 분리 |
| **일반 API / 스트리밍** | `GraphQL Code-First` (`POST /graphql`) · `REST + SSE` (`POST /api/stream/...`) | 목록 N+1은 요청 단위 `DataLoader` 적용, Express SSE 연결 종료 처리 필수 |
| **DB / 마이그레이션** | `PostgreSQL 18.3` · `Drizzle ORM` · `drizzle-kit` | 생성 SQL 검토 후 Git 커밋 및 PostgreSQL 검증 |
| **공유 검증 스키마** | `Zod` (`packages/shared/src/ai-schemas.ts`) | DB `jsonb` · GraphQL · AI 입출력 단일 스키마 유지 |
| **AI 모델** | `Claude Haiku 5.5` (`ANTHROPIC_MODEL`, 기본 `claude-haiku-5-5`) | Structured Output + 서버 Zod 검증, 모델 ID 하드코딩 금지 |
| **컨테이너 / CI** | `Docker` · `Docker Compose` | CI에서 앱별 `turbo prune <workspace> --docker` + 멀티 스테이지 이미지 빌드 |

### 모노레포 워크스페이스 구조
- `apps/web` — Next.js 페이지, Tailwind UI, GraphQL 연산 문서, Codegen 생성 타입, SSE 수신 처리
- `apps/api` — NestJS 도메인 모듈(Express 어댑터), Resolver·Controller, Service·Repository, DataLoader, 외부 API/AI 어댑터, `src/db/schema/` Drizzle 스키마·마이그레이션
- `packages/shared` — 웹·서버 공용 도메인 타입, 6직군 메타 상수(`Record<JobRoleCategory, ...>`), Zod 스키마(`src/ai-schemas.ts`)
- `packages/ui` — 버튼·공고 카드·상태 배지 등 공통 UI 컴포넌트

---

## 2. 문서별 단일 책임 (SSOT 라우팅 맵)

동일한 내용을 여러 문서에 중복 기재하지 않습니다. 변경이 생기면 **해당 책임을 가진 문서 단 한 곳**만 수정합니다.

| 우선순위 | 기준 소스 | 유일한 책임 (Single Responsibility) |
| :---: | :--- | :--- |
| **1** | **실제 스키마 코드** (`Drizzle` · `NestJS GraphQL` · `Codegen` · `Zod`) | 백엔드 초기화 이후 데이터·타입·입출력의 최우선 SSOT |
| **2** | [`docs/02_ERD.md`](./docs/02_ERD.md) | 테이블, 컬럼, `pgEnum`, 제약(`UNIQUE`/`CHECK`/`ON DELETE`/Partial Index), 삭제·탈퇴 트랜잭션 |
| **3** | [`docs/03_API_CONTRACT.md`](./docs/03_API_CONTRACT.md) | HTTP/SSE 엔드포인트, 권한 가드, 에러 코드, GraphQL SDL, 공유 Zod 명세, 리졸버 실행 규약 |
| **4** | [`docs/01_SPEC.md`](./docs/01_SPEC.md) | 기능 요구사항(P0~P2), 역할별 권한, 도메인 비즈니스 규칙, 실패 폴백, E2E 검증 시나리오, NFR |
| **5** | [`docs/04_DECISIONS.md`](./docs/04_DECISIONS.md) | 아직 확정되지 않은 **미결 항목(`OPEN`) 전용 백로그** *(확정 즉시 해당 SSOT에 반영 후 삭제)* |

---

## 3. 에이전트 필수 코딩 가드레일

1. **레이어 경계 및 N+1 방지**: `Resolver`/`Controller`는 입출력·가드만 담당하고 업무 로직·트랜잭션 경계는 `Service`, Drizzle 쿼리는 `Repository`에 둡니다. Resolver에서 DB를 직접 조회하지 않으며, 목록의 연관 데이터 N+1은 요청 단위 `DataLoader`로 묶어 조회합니다.
2. **인증 및 역할 분리** (`01_SPEC` 3·4.1, `03_API` 2.1·4.1): 인증은 Google·GitHub OAuth 2종(1유저 1소셜 계정)과 HttpOnly Refresh Token Rotation만 사용합니다. `USER`(취업 준비 워크스페이스 전용)와 `ADMIN`(관리자 콘솔 전용, `ADMIN_EMAILS`/DB 시드 부여)의 접근 영역을 NestJS 가드에서 엄격히 분리하세요.
3. **소유권 및 Soft Delete 조인 강제** (`02_ERD` 핵심원칙 1·3, `03_API` 6.6): 모든 개인 리소스 Repository 쿼리는 `user_id = ctx.user.id`를 강제합니다. 대시보드·일정·`.ics`·모의면접 조회는 반드시 `applications.deleted_at IS NULL` 조인을 강제하세요.
4. **삭제 및 탈퇴 무결성** (`02_ERD` 핵심원칙 3): 활성 사용자의 단건 삭제는 Soft Delete로 처리해 자소서 출처(`[삭제된 경험]`)와 신고 증거를 보존하고, 회원 탈퇴는 `02_ERD.md`의 4단계 단일 트랜잭션 순서를 정확히 따릅니다.
5. **공통 AI 파이프라인 강제** (`03_API` 6.1): 모든 AI 호출(`Claude Haiku 5.5`)은 단일 공통 Service 래퍼(`사전 동의 검증 → KST 자정 Lazy Reset 및 일일 30회 쿼터 원자적 차감 → LLM 호출 및 Zod 검증 → 실패 시 날짜 일치 조건 복구 → 원문·PII 마스킹 로그 기록`)를 통과해야 합니다.
6. **사용자 검수 · 폴백 · SSE 중단 보존** (`01_SPEC` 4·5, `03_API` 4.2·4.3): AI 생성 결과는 사용자 검수 없이 기존 데이터를 자동 덮어쓰지 않습니다. Express SSE 연결 중단·오류 시 클라이언트 원문과 수신된 부분 청크를 보존하고 서버 업스트림 호출을 정리합니다.
7. **도메인 불변식 준수** (`02_ERD` 3장, `03_API` 6장):
   - 경험 AI 출처는 서버 서명 `extractionToken` 검증 통과 시에만 부여하고, 태그 변경 시 `experiences.updated_at`을 함께 갱신합니다.
   - 자소서 출처 번호는 `cover_letters.next_citation_number` 단조 증가 규칙을 따르며 부분 편집 시 재번호하지 않습니다.
   - 지원 상태는 `03_API_CONTRACT.md` 6.3의 단방향 전이 매트릭스와 종료 잠금(`APPLICATION_CLOSED`)을 따릅니다.
   - 전형 일정은 일시 미정(`scheduled_at IS NULL`)을 허용하되, 캘린더·D-day·`.ics` 조회에서는 확정 일정만 필터링합니다.
8. **외부 URL 보안(SSRF 방어)** (`03_API` 6.7): 채용 공고 URL 추출은 `http`/`https` 제한, DNS 해석 IP 사설 대역 차단, 수동 리다이렉트 홉 재검증을 적용합니다.
9. **단일 타입·메타 관리**: 모든 `jsonb` 컬럼은 `packages/shared/src/ai-schemas.ts`와 100% 일치시키고, 6개 직군(`DEV`/`PM`/`DESIGN`/`DATA`/`QA`/`ETC`) 메타 정보도 `packages/shared` 단일 맵으로 관리합니다. `apps/web`에서 GraphQL 응답 타입을 수동 선언하지 말고 Codegen 산출물을 사용합니다.
10. **미결 상수 분리** (`04_DECISIONS`): `OPEN-01`~`05`의 임계값(질문 상한·타임아웃·수집 상한 등)은 코드/스키마에 하드코딩하지 않고 환경변수·설정 상수로 분리합니다.

---

## 4. 변경 검증 워크플로우

- **API 변경 시**: `packages/shared/src/ai-schemas.ts`(필요 시) → NestJS GraphQL Code-First 수정 → 스키마 생성 → `apps/web` GraphQL Codegen → `typecheck` · `lint` · `test`
- **DB 변경 시**: `apps/api/src/db/schema/` Drizzle 수정 → `drizzle-kit` SQL 생성·검토 → PostgreSQL 마이그레이션 테스트
- **미결 항목(`OPEN`) 확정 시**: 합의된 값을 해당 SSOT 문서(`01`·`02`·`03` 또는 `AGENTS.md`)에 직접 반영하고 `docs/04_DECISIONS.md`에서 해당 행을 삭제합니다.
- **실행 명령어**: `pnpm dev` / `pnpm build` / `pnpm lint` / `pnpm check-types` / `pnpm test` / `pnpm format` / `pnpm format:check` / `pnpm --filter web codegen` / `pnpm --filter api db:generate` / `pnpm --filter api db:migrate` / `pnpm --filter api db:seed` / `pnpm --filter api db:seed:reference` / `pnpm --filter api db:studio` / `pnpm --filter api test:e2e`
