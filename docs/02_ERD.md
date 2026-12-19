# Zest 데이터베이스 설계서 (ERD & Schema Specification)

- **프로젝트**: `Zest`
- **DBMS / ORM**: `PostgreSQL 18.3` / `Drizzle ORM (drizzle-orm/pg-core)` + `drizzle-kit`
- **문서 버전**: `v1.0`
- **단일 소스 운영 원칙 (SSOT)**:
  - 1주차 설계 확정 시점에는 **3장 상세 테이블 명세표**를 전체 제약(`ON DELETE`, `CHECK`, Partial Index)의 기준 문서로 삼고, 1장 Mermaid를 보조 자료로 활용합니다 *(PostgreSQL 전용 Partial Index·`CHECK` 식은 표와 Drizzle 스키마에서 관리)*.
  - **2주차 Drizzle 스키마 구현 이후부터는 `apps/api/src/db/schema/` Drizzle 코드를 단일 소스(SSOT)**로 관리합니다.

### 핵심 설계 원칙
1. **전체 기본키 `UUID`**: 단일 엔티티 PK는 `uuid DEFAULT gen_random_uuid()`를 사용하며, 접근 제어는 UUID에 의존하지 않고 모든 조회/수정 쿼리에서 소유권(`user_id`)을 명시 검증합니다.
2. **소셜 로그인 전용 (Google / GitHub, 1유저 1소셜 계정) 및 역할 분리**:
   - 인증은 Google·GitHub OAuth 2종만 사용하며, 서로 다른 소셜 계정 간 병합 없이 **1유저 1소셜 계정**(`oauth_accounts.user_id UNIQUE`)으로 운영합니다.
   - GitHub OAuth는 `user:email` 스코프로 `primary & verified` 이메일을 확보하며, Google 로그인 사용자도 `users.github_username` 입력으로 Public 레포지토리 PR·이슈 추출이 가능합니다 *(OAuth 본인 검증 여부는 `source_metadata.isVerifiedOwner`로 구분)*.
   - **관리자(`ADMIN`) 역할 분리**: `ADMIN`은 관리자 콘솔 업무(표준 태그 관리, AI 운영 로그, 신고 처리) 전용이며 개인 취업 준비 워크스페이스 기능과 분리합니다. 관리자도 동일한 소셜 로그인으로 인증하고 환경변수(`ADMIN_EMAILS`) 또는 DB 시드로 역할을 부여합니다.
3. **삭제 정책 구분 (활성 사용자 Soft Delete vs 회원 탈퇴 시 개인 데이터 파기)**:
   - **활성 사용자의 단건 삭제**: `experiences`, `job_postings`, `applications`, `posts`, `comments`는 `deleted_at` Soft Delete로 처리해 기존 자소서 출처(`[삭제된 경험]` 읽기 전용)와 관리자 신고 증거를 보존합니다.
   - **개인 공고·지원 건 연동 삭제**: `job_postings`와 1:1로 연결된 `applications`의 `deleted_at`을 동일 트랜잭션에서 함께 설정합니다. 삭제 요청을 시작한 도메인의 Service가 트랜잭션을 관리하고 상대 도메인은 동일 컨텍스트를 사용합니다. Soft Delete로 FK의 `ON DELETE CASCADE`는 실행되지 않으므로 상태 변경 이력과 자동·수동 전형 일정은 DB에 보존합니다. 공고 마감일 자체를 제거하는 경우의 자동 일정 물리 삭제는 별도 유스케이스입니다(`03_API_CONTRACT.md` 6장).
   - 삭제된 지원 건의 하위 일정·갭 분석·자소서·면접 등에는 상위 `applications.deleted_at IS NULL` 조회 조건을 적용합니다(접근 규약은 `03_API_CONTRACT.md` 2.1·6장). 동일 공개 공고를 재등록하면 새 개인 공고와 새 지원 건 ID를 생성하고 이전 하위 데이터를 승계하지 않습니다. 공개 원본 공고 및 독립 경험은 보존하며, 갭 분석·CL·INT 종속 데이터의 물리 보존·파기 세부 정책은 `OPEN-12`에서 관리합니다.
   - **회원 탈퇴 트랜잭션 (단일 트랜잭션 실행 순서)**:
     1. `oauth_accounts`, `refresh_tokens` **하드 삭제** → 탈퇴한 Google/GitHub 계정으로 동일 소셜 재가입 100% 허용
     2. 소유자 외 열람할 수 없는 개인 콘텐츠 **하드 삭제** (`RESTRICT` FK 준수 순서: `applications`[`CASCADE`로 `status_histories`, `schedules`, `gap_analyses`, `cover_letters`, `fact_checks`, `mock_interview_*` 연쇄 삭제] → `job_postings` → `experiences`[`CASCADE`로 `experience_tags` 삭제] → `certifications`)
     3. `users` Soft Delete(`deleted_at = now()`) + **전체 PII 익명화** (`email = 'deleted_' || id || '@deleted.local'`, `nickname = '탈퇴한 사용자'`, `github_username = NULL`, `ai_consent_at = NULL`, `ai_consent_version = NULL`)
     4. 타인에게 노출·감사 필요가 있는 커뮤니티 `posts`·`comments`·`reports` 및 `ai_usage_logs`만 보존
4. **Privacy by Design**: 개인 식별 위험이 있는 민감 정보(자격증 등록번호 등)는 수집·저장하지 않으며, AI 오류 로그(`ai_usage_logs.error_message`)는 사용자 원문·PII를 마스킹해 90일간만 보존합니다.
5. **JSONB = GraphQL = 공유 Zod 스키마 일치**: 모든 `jsonb` 컬럼의 내부 구조는 `packages/shared/src/ai-schemas.ts` 단일 Zod 스키마 및 GraphQL 타입과 100% 일치합니다.
6. **도메인 결합도 분리 (`P2` 범위 유동 대응)**: 커뮤니티 4테이블(`posts`, `comments`, `post_anonymous_maps`, `reports`)과 공개 공고 캐시(`external_job_postings`)는 핵심 워크스페이스 테이블과 느슨하게 결합해, `P2` 세부 기능이나 공공 API 연동 범위를 유동적으로 조정하더라도 Core 스키마에 영향이 없도록 설계합니다. `P0` 운영 도메인인 `ai_usage_logs`는 별도 절(3.7)로 독립 관리합니다.

---

## 1. 전체 ERD 다이어그램 (Mermaid)

```mermaid
erDiagram
    USERS ||--o| OAUTH_ACCOUNTS : "links"
    USERS ||--o{ REFRESH_TOKENS : "sessions"
    USERS ||--o{ EXPERIENCES : "owns"
    USERS ||--o{ CERTIFICATIONS : "owns"
    USERS ||--o{ JOB_POSTINGS : "parses"
    USERS ||--o{ APPLICATIONS : "tracks"
    USERS ||--o{ APPLICATION_SCHEDULES : "calendar_of"
    USERS |o--o{ AI_USAGE_LOGS : "consumes"

    EXPERIENCES ||--o{ EXPERIENCE_TAGS : "tagged_with"
    TAGS ||--o{ EXPERIENCE_TAGS : "categorizes"

    EXTERNAL_JOB_POSTINGS |o--o{ JOB_POSTINGS : "imported_to"
    JOB_POSTINGS ||--|| APPLICATIONS : "initiates"

    APPLICATIONS ||--o{ APPLICATION_STATUS_HISTORIES : "transitions"
    APPLICATIONS ||--o{ APPLICATION_SCHEDULES : "schedules"
    APPLICATIONS ||--o| JOB_GAP_ANALYSES : "diagnosed_by"
    APPLICATIONS ||--o{ COVER_LETTERS : "contains"
    APPLICATIONS ||--o{ MOCK_INTERVIEW_SESSIONS : "practiced_in"

    COVER_LETTERS ||--o{ COVER_LETTER_EXPERIENCES : "cites"
    EXPERIENCES ||--o{ COVER_LETTER_EXPERIENCES : "grounds"
    COVER_LETTERS ||--o{ COVER_LETTER_FACT_CHECKS : "verified_by"

    MOCK_INTERVIEW_SESSIONS ||--o{ MOCK_INTERVIEW_MESSAGES : "turns"

    USERS ||--o{ POSTS : "writes"
    POSTS ||--o{ COMMENTS : "has"
    POSTS ||--o{ POST_ANONYMOUS_MAPS : "assigns_anon"
    USERS ||--o{ POST_ANONYMOUS_MAPS : "mapped_as"
    USERS ||--o{ REPORTS : "submits"
    POSTS |o--o{ REPORTS : "reported_post"
    COMMENTS |o--o{ REPORTS : "reported_comment"

    USERS {
        uuid id PK
        varchar email
        varchar nickname
        enum role
        enum preferred_category
        varchar github_username
        timestamptz ai_consent_at
        varchar ai_consent_version
        int daily_ai_quota_limit
        int daily_ai_quota_used
        date quota_reset_date
        timestamptz deleted_at
    }

    OAUTH_ACCOUNTS {
        uuid id PK
        uuid user_id FK
        enum provider
        varchar provider_account_id
        varchar provider_username
    }

    REFRESH_TOKENS {
        uuid id PK
        uuid user_id FK
        uuid family_id
        uuid replaced_by_id FK
        varchar token_hash UK
        timestamptz expires_at
        timestamptz revoked_at
    }

    EXPERIENCES {
        uuid id PK
        uuid user_id FK
        varchar title
        varchar role_title
        date period_start
        date period_end
        boolean is_ongoing
        jsonb tools_and_skills
        text situation
        text task
        text action
        text result
        enum source_type
        varchar source_url
        timestamptz deleted_at
    }

    TAGS {
        uuid id PK
        varchar name UK
        enum axis
        enum target_category
        boolean is_active
    }

    CERTIFICATIONS {
        uuid id PK
        uuid user_id FK
        varchar name
        varchar score_or_grade
        date acquired_at
        date expires_at
    }

    JOB_POSTINGS {
        uuid id PK
        uuid user_id FK
        uuid external_job_id FK
        varchar company_name
        varchar position_title
        enum role_category
        varchar source_url
        text raw_content
        jsonb qualifications
        jsonb preferred_qualifications
        timestamptz deadline_at
    }

    APPLICATIONS {
        uuid id PK
        uuid user_id FK
        uuid job_posting_id FK
        enum current_status
        timestamptz applied_at
        timestamptz closed_at
        timestamptz deleted_at
    }

    APPLICATION_SCHEDULES {
        uuid id PK
        uuid application_id FK
        uuid user_id FK
        enum schedule_type
        timestamptz scheduled_at
        timestamptz ends_at
        boolean is_auto_generated
        boolean is_completed
    }

    JOB_GAP_ANALYSES {
        uuid id PK
        uuid application_id FK
        int overall_fit_score
        jsonb radar_scores
        jsonb requirement_checks
        jsonb recommended_experiences
        varchar analysis_input_hash
    }

    COVER_LETTERS {
        uuid id PK
        uuid application_id FK
        int question_order
        text question_text
        int char_limit
        boolean include_spaces
        text content
        int next_citation_number
    }

    MOCK_INTERVIEW_SESSIONS {
        uuid id PK
        uuid application_id FK
        enum interviewer_persona
        enum status
        int current_turn
        int max_turns
        jsonb context_snapshot
        jsonb feedback_report
    }
```

---

## 2. PostgreSQL Enum 타입 정의 (`pgEnum`)

| Enum 명칭 | 허용 값 | 설명 |
| :--- | :--- | :--- |
| `user_role` | `USER`, `ADMIN` | 사용자 권한 역할 |
| `job_role_category` | `DEV`, `PM`, `DESIGN`, `DATA`, `QA`, `ETC` | IT 계열 6개 세부 직군 (`ETC`는 공고 기반 범용 IT 직군) |
| `oauth_provider` | `GOOGLE`, `GITHUB` | 소셜 로그인 제공자 |
| `competency_axis` | `PROBLEM_ANALYSIS`, `DOMAIN_DESIGN`, `EXECUTION_QUALITY`, `DATA_IMPACT`, `COLLAB_COMM`, `OWNERSHIP_GROWTH` | IT 전 직군 공통 6대 역량 레이더 축 |
| `experience_source_type` | `INTERVIEW_CHAT`, `GITHUB`, `PORTFOLIO_TEXT`, `MANUAL` | 경험 수집 출처 (`PORTFOLIO_TEXT`는 *P2*) |
| `application_status` | `INTERESTED`, `APPLIED`, `DOC_PASSED`, `INTERVIEW`, `ACCEPTED`, `REJECTED`, `WITHDRAWN` | 지원 현황 상태 머신 7상태 |
| `schedule_type` | `DOC_DEADLINE`, `CODING_TEST`, `ASSIGNMENT_PORTFOLIO`, `APTITUDE_TEST`, `FIRST_INTERVIEW`, `SECOND_INTERVIEW`, `RESULT_ANNOUNCEMENT`, `ETC` | IT 직군 전형 일정 유형 |
| `mock_interview_status` | `IN_PROGRESS`, `COMPLETED`, `ABANDONED` | AI 모의 면접 세션 상태 |
| `interview_message_role` | `INTERVIEWER`, `CANDIDATE` | 모의 면접 발화 주체 |
| `interview_input_mode` | `TEXT`, `VOICE` | 모의 면접 답변 입력 수단 |
| `post_category` | `FREE`, `QNA`, `REVIEW` | 커뮤니티 3종 카테고리 *(P2)* |
| `visibility_status` | `VISIBLE`, `HIDDEN` | 커뮤니티 게시글/댓글 노출 상태 *(P2)* |
| `report_target_type` | `POST`, `COMMENT` | 신고 대상 구분 *(P2)* |
| `report_status` | `PENDING`, `HIDDEN`, `DISMISSED` | 관리자 신고 처리 상태 *(P2)* |
| `ai_feature_type` | `STAR_CHAT`, `GITHUB_STAR`, `PORTFOLIO_STAR`, `TAGGING`, `JOB_PARSE`, `GAP_MATCH`, `DRAFT`, `FACT_CHECK`, `MOCK_INTERVIEW_TURN`, `MOCK_INTERVIEW_REPORT` | AI 호출 로깅 기능 구분 (`FACT_CHECK` *P1*, `PORTFOLIO_STAR` *P2*) |
| `ai_call_status` | `SUCCESS`, `RATE_LIMITED`, `TIMEOUT`, `ERROR` | 외부 LLM 호출 결과 상태 |

---

## 3. 도메인별 테이블 상세 명세

### 3.1 인증 및 사용자 도메인 (`users`, `oauth_accounts`, `refresh_tokens`)

#### `users`
| 컬럼명 | 타입 | Null | 기본값 / 제약 | 설명 |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | N | `PK`, `gen_random_uuid()` | 사용자 고유 ID |
| `email` | `varchar(255)` | N | **Partial Unique**: `UNIQUE(email) WHERE deleted_at IS NULL` | 소셜 인증 이메일 (GitHub은 `user:email` 스코프로 확보, 탈퇴 시 `deleted_<uuid>@deleted.local`로 익명화해 재가입 허용) |
| `nickname` | `varchar(50)` | N | - | 표시 이름 (탈퇴 시 `'탈퇴한 사용자'`로 익명화) |
| `role` | `user_role` | N | `'USER'` | `USER`(취업 준비 워크스페이스) 또는 `ADMIN`(관리자 콘솔 업무 전용, `ADMIN_EMAILS`/DB 시드 지정) |
| `preferred_category` | `job_role_category` | N | `'DEV'` | 희망 IT 직군 |
| `github_username` | `varchar(100)` | Y | - | Public 레포지토리 PR·이슈 추출용 기본 GitHub ID (Google 로그인 유저도 입력 가능, 탈퇴 시 `NULL`) |
| `ai_consent_at` | `timestamptz` | Y | - | 외부 AI 서비스 전송 동의 일시 (철회·탈퇴 시 `NULL`) |
| `ai_consent_version` | `varchar(20)` | Y | - | 동의 약관 버전 (예: `'v1.0'`) |
| `daily_ai_quota_limit` | `integer` | N | `30`, `CHECK (daily_ai_quota_limit >= 0)` | 일일 AI 호출 허용 한도 |
| `daily_ai_quota_used` | `integer` | N | `0`, `CHECK (daily_ai_quota_used >= 0)` | 당일 사용량 (원자적 증가, 실패 복구 시 `quota_reset_date` 일치 조건 필수) |
| `quota_reset_date` | `date` | N | `(now() AT TIME ZONE 'Asia/Seoul')::date` | KST 기준 쿼터 일자 (Lazy Reset) |
| `created_at` / `updated_at` | `timestamptz` | N | `now()` | 생성 / 수정 시각 |
| `deleted_at` | `timestamptz` | Y | - | 탈퇴 Soft Delete 시각 |

#### `oauth_accounts`
| 컬럼명 | 타입 | Null | 기본값 / 제약 | 설명 |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | N | `PK` | 소셜 연동 ID |
| `user_id` | `uuid` | N | `UNIQUE`, `FK -> users.id ON DELETE CASCADE` | 소유 사용자 (**1유저 1소셜 계정**, 계정 병합 미지원 · **회원 탈퇴 트랜잭션에서 명시적 하드 삭제** → 동일 소셜 재가입 허용) |
| `provider` | `oauth_provider` | N | `UNIQUE(provider, provider_account_id)` | `GOOGLE` / `GITHUB` |
| `provider_account_id` | `varchar(255)` | N | - | OAuth 제공자 고유 유저 ID |
| `provider_username` | `varchar(100)` | Y | - | GitHub `login` 등 외부 계정명 (`isVerifiedOwner` 판정 기준) |
| `created_at` | `timestamptz` | N | `now()` | 연동 일시 |

#### `refresh_tokens`
| 컬럼명 | 타입 | Null | 기본값 / 제약 | 설명 |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | N | `PK` | 토큰 레코드 ID |
| `user_id` | `uuid` | N | `FK -> users.id ON DELETE CASCADE`, `INDEX` | 사용자 ID (탈퇴 시 하드 삭제) |
| `family_id` | `uuid` | N | `INDEX` | Rotation 패밀리 ID (폐기 토큰 재사용 감지 시 패밀리 전체 무효화) |
| `replaced_by_id` | `uuid` | Y | `UNIQUE`, `FK -> refresh_tokens.id ON DELETE SET NULL` | 교체 발급된 후속 토큰 ID (1:1 Rotation, 미교체 시 `NULL`) |
| `token_hash` | `varchar(255)` | N | `UNIQUE` | HttpOnly 쿠키 Refresh Token SHA-256 해시 |
| `expires_at` | `timestamptz` | N | `INDEX` | 만료 시각 (만료 토큰 정기 정리 배치용 인덱스) |
| `revoked_at` | `timestamptz` | Y | - | 로그아웃·Rotation 폐기 시각 |
| `user_agent` | `varchar(255)` | Y | - | 접속 환경 |
| `created_at` | `timestamptz` | N | `now()` | 발급 시각 |

---

### 3.2 경험 자산 · 표준 태그 · 비민감 스펙 도메인 (`tags`, `experiences`, `experience_tags`, `certifications`)

#### `tags`
| 컬럼명 | 타입 | Null | 기본값 / 제약 | 설명 |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | N | `PK` | 태그 ID |
| `name` | `varchar(50)` | N | `UNIQUE` | 표준 태그명 |
| `axis` | `competency_axis` | N | `INDEX` | 귀속 IT 공통 6대 상위 역량 축 |
| `target_category` | `job_role_category` | Y | - | 특화 직군 힌트 (`NULL` = 전 직군 공통) |
| `description` | `varchar(255)` | Y | - | AI 태깅 프롬프트 기준 설명 |
| `is_active` | `boolean` | N | `true` | 비활성 시 신규 AI 태깅 후보 제외 |
| `display_order` | `integer` | N | `0` | UI 노출 순서 |
| `created_at` / `updated_at` | `timestamptz` | N | `now()` | 생성 / 수정 시각 |

#### `experiences`
| 컬럼명 | 타입 | Null | 기본값 / 제약 | 설명 |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | N | `PK` | 경험 ID |
| `user_id` | `uuid` | N | `FK -> users.id ON DELETE RESTRICT`, `INDEX` | 작성자 ID |
| `title` | `varchar(150)` | N | - | 경험 제목 |
| `role_title` | `varchar(100)` | Y | - | 담당 역할 |
| `period_start` / `period_end` | `date` | Y | `CHECK (period_end IS NULL OR period_start IS NULL OR period_start <= period_end)` | 진행 기간 |
| `is_ongoing` | `boolean` | N | `false`, `CHECK (NOT is_ongoing OR period_end IS NULL)` | 진행 중이면 `period_end`는 `NULL` |
| `tools_and_skills` | `jsonb` | N | `'[]'` | 활용 기술·도구 문자열 배열 |
| `situation` / `task` / `action` / `result` | `text` | N | - | S·T·A·R 본문 |
| `source_type` | `experience_source_type` | N | `'MANUAL'` | 서버 서명 `extractionToken` 검증 시에만 `INTERVIEW_CHAT`/`GITHUB`/`PORTFOLIO_TEXT`*(P2)* 부여 |
| `source_url` | `varchar(500)` | Y | Partial `INDEX(user_id, source_url) WHERE source_url IS NOT NULL AND deleted_at IS NULL` | GitHub 레포 URL 등 (활성 경험 대상 중복 추출 경고용) |
| `source_metadata` | `jsonb` | Y | - | `{ "githubAuthor": "susie", "isVerifiedOwner": true, "analyzedPrCount": 8, "analyzedIssueCount": 4 }` *(서버 토큰으로만 주입)* |
| `created_at` / `updated_at` | `timestamptz` | N | `now()` | 생성 / 수정 시각 (**`experience_tags` 매핑이 변경될 때도 `experiences.updated_at = now()` 함께 갱신**) |
| `deleted_at` | `timestamptz` | Y | Partial `INDEX(user_id) WHERE deleted_at IS NULL` | 단건 삭제 Soft Delete (회원 탈퇴 시 하드 삭제) |

#### `experience_tags`
| 컬럼명 | 타입 | Null | 기본값 / 제약 | 설명 |
| :--- | :--- | :---: | :--- | :--- |
| `experience_id` | `uuid` | N | `PK`, `FK -> experiences.id ON DELETE CASCADE` | 경험 ID |
| `tag_id` | `uuid` | N | `PK`, `FK -> tags.id ON DELETE RESTRICT` | 태그 ID |
| `is_ai_suggested` | `boolean` | N | `false` | AI 자동 추천 여부 |
| `created_at` | `timestamptz` | N | `now()` | 매핑 시각 |

#### `certifications` (비민감 스펙)
| 컬럼명 | 타입 | Null | 기본값 / 제약 | 설명 |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | N | `PK` | 스펙 ID |
| `user_id` | `uuid` | N | `FK -> users.id ON DELETE CASCADE`, `INDEX` | 소유 사용자 |
| `name` | `varchar(100)` | N | - | 자격증·어학 시험명 |
| `issuer` | `varchar(100)` | Y | - | 발급 기관 |
| `score_or_grade` | `varchar(50)` | Y | - | 등급 또는 점수 |
| `acquired_at` / `expires_at` | `date` | Y | `INDEX(user_id, expires_at)` | 취득일 / 만료일 |
| `created_at` / `updated_at` | `timestamptz` | N | `now()` | 생성 / 수정 시각 |

---

### 3.3 공고 · 지원 현황 · 전형 일정 도메인 (`external_job_postings`, `job_postings`, `applications`, `application_status_histories`, `application_schedules`)

#### `external_job_postings` *(공개 채용 공고 캐시 — 공공 API / SEED, 연동 범위 유동)*
| 컬럼명 | 타입 | Null | 기본값 / 제약 | 설명 |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | N | `PK` | 외부 공고 캐시 ID |
| `source_api` | `varchar(50)` | N | `UNIQUE(source_api, external_id)` | 공개 공고 소스: `MSIT`, `NARA_ILTER`, `CLEANEYE`, `WORK24`, 선택 `ALIO`, 내부 시드/큐레이션 `SEED` |
| `external_id` | `varchar(150)` | N | - | 원본 API 공고 식별번호 (시드 공고는 자체 식별자) |
| `company_name` / `title` | `varchar` | N | `INDEX(title)` | 기관명 / 공고 제목 |
| `role_category` | `job_role_category` | Y | `INDEX(role_category, deadline_at)` | 정규화된 직무 분류 (비회원 공개 공고 직군 필터·마감순 정렬용) |
| `location` / `employment_type` | `varchar` | Y | - | 근무 지역 / 고용 형태 |
| `deadline_at` | `timestamptz` | Y | `INDEX` | 접수 마감 일시 |
| `original_url` / `summary_text` | `varchar` / `text` | Y | - | 원문 링크 / 요약 본문 |
| `raw_payload` | `jsonb` | Y | - | 원본 XML/JSON 변환 페이로드 |
| `synced_at` | `timestamptz` | N | `now()` | 최근 배치 동기화 시각 |

#### `job_postings`
| 컬럼명 | 타입 | Null | 기본값 / 제약 | 설명 |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | N | `PK` | 내 공고 ID |
| `user_id` | `uuid` | N | `FK -> users.id ON DELETE RESTRICT`, Partial `INDEX(user_id, source_url) WHERE source_url IS NOT NULL AND deleted_at IS NULL` | 등록 사용자 (활성 공고 대상 중복 체크) |
| `external_job_id` | `uuid` | Y | `FK -> external_job_postings.id ON DELETE SET NULL`, **Partial Unique**: `UNIQUE(user_id, external_job_id) WHERE external_job_id IS NOT NULL AND deleted_at IS NULL` | 공공 피드 담기 원본 참조 (지원 종료 상태도 삭제 전까지 유일성 적용) |
| `company_name` / `position_title` | `varchar(150)` | N | - | 기업명 / 포지션명 |
| `role_category` | `job_role_category` | N | `'DEV'` | 직무 분류 (`DEV`/`PM`/`DESIGN`/`DATA`/`QA`/`ETC`) |
| `source_url` / `raw_content` | `varchar(500)` / `text` | Y / N | - | 참고 링크 / 공고 원문 텍스트 |
| `required_skills` / `main_tasks` / `qualifications` / `preferred_qualifications` | `jsonb` | N | `'[]'` | 구조화 파싱 배열 (`updateJobPosting` 수정 가능) |
| `deadline_at` | `timestamptz` | Y | - | 서류 마감 일시 |
| `created_at` / `updated_at` | `timestamptz` | N | `now()` | 생성 / 수정 시각 (`updated_at`은 갭 분석 해시 입력에 포함) |
| `deleted_at` | `timestamptz` | Y | - | Soft Delete (회원 탈퇴 시 하드 삭제) |

#### `applications`
| 컬럼명 | 타입 | Null | 기본값 / 제약 | 설명 |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | N | `PK` | 지원 건 ID |
| `user_id` | `uuid` | N | `FK -> users.id ON DELETE RESTRICT` | 지원자 ID |
| `job_posting_id` | `uuid` | N | `UNIQUE`, `FK -> job_postings.id ON DELETE RESTRICT` | 연결 공고 (1:1) |
| `current_status` | `application_status` | N | `'INTERESTED'` | 현재 지원 단계 |
| `applied_at` / `closed_at` | `timestamptz` | Y | - | 지원 완료 / 종료 확정 시각 (종료 상태 정정 시 `closed_at = NULL`, 전이 규약은 `03_API_CONTRACT.md` 6장) |
| `notes` | `text` | Y | - | 메모 |
| `created_at` / `updated_at` | `timestamptz` | N | `now()` | 생성 / 수정 시각 |
| `deleted_at` | `timestamptz` | Y | - | Soft Delete (개인 공고 연동 삭제 및 하위 데이터 보존·조회 조건은 핵심 설계 원칙 3) |
| **인덱스** | - | - | `INDEX(user_id, current_status)` / Partial `INDEX(user_id) WHERE deleted_at IS NULL` | 칸반 보드·대시보드 고속 조회 |

#### `application_status_histories`
| 컬럼명 | 타입 | Null | 기본값 / 제약 | 설명 |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | N | `PK` | 이력 ID |
| `application_id` | `uuid` | N | `FK -> applications.id ON DELETE CASCADE`, `INDEX` | 지원 건 ID |
| `from_status` | `application_status` | Y | - | 이전 상태 (최초 생성 시 `NULL`) |
| `to_status` | `application_status` | N | - | 변경 상태 (최초 `INTERESTED`, 종료 상태 정정도 기존 이력을 유지하고 새 행으로 추가) |
| `memo` | `text` | Y | - | 회고/메모 |
| `changed_at` | `timestamptz` | N | `now()` | 전이 시각 (`now()`는 트랜잭션 시작 시각 기준이며, 정정 대상 이력 식별은 `03_API_CONTRACT.md` 6장 3번 참조) |

#### `application_schedules`
| 컬럼명 | 타입 | Null | 기본값 / 제약 | 설명 |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | N | `PK` | 일정 ID |
| `application_id` | `uuid` | N | `FK -> applications.id ON DELETE CASCADE`, `INDEX`, **Partial Unique** (`uq_application_auto_deadline`): `UNIQUE(application_id) WHERE is_auto_generated = TRUE AND schedule_type = 'DOC_DEADLINE'` | 지원 건 ID (자동 마감 일정 최대 1건, 수동 서류 마감 일정은 유일성 적용 제외. **대시보드·캘린더·`.ics` 조회 시 항상 `JOIN applications ... AND applications.deleted_at IS NULL` 필수**) |
| `user_id` | `uuid` | N | `FK -> users.id ON DELETE CASCADE`, `INDEX(user_id, scheduled_at)` | 캘린더 고속 조회용 (서비스 계층에서 `applications.user_id` 일치 강제) |
| `schedule_type` | `schedule_type` | N | - | 전형 일정 유형 |
| `title` | `varchar(150)` | N | - | 일정 제목 |
| `scheduled_at` / `ends_at` | `timestamptz` | Y / Y | `CHECK (ends_at IS NULL OR (scheduled_at IS NOT NULL AND scheduled_at <= ends_at))` | 시작 / 종료 일시 (일시 미정 일정은 `scheduled_at IS NULL` 허용; 월간 캘린더·D-day·`.ics` 내보내기는 `scheduled_at IS NOT NULL` 필터링 후 미정 일정 별도 표시) |
| `location_or_link` / `memo` | `varchar(500)` / `text` | Y | - | 장소·링크 / 메모 |
| `is_auto_generated` | `boolean` | N | `false`, `CHECK (NOT is_auto_generated OR (schedule_type = 'DOC_DEADLINE' AND scheduled_at IS NOT NULL))` (`chk_auto_deadline`) | 공고 마감일 연동 자동 일정 여부. 자동 일정은 `DOC_DEADLINE` 및 시작 일시 필수. 수동 일정은 `false` (수동 서류 마감 일정 포함) |
| `is_completed` | `boolean` | N | `false` | 완료 여부 |
| `created_at` / `updated_at` | `timestamptz` | N | `now()` | 생성 / 수정 시각 |

---

### 3.4 역량 갭 분석 · 근거 자소서 · 환각 점검 도메인 (`job_gap_analyses`, `cover_letters`, `cover_letter_experiences`, `cover_letter_fact_checks`)

#### `job_gap_analyses`
| 컬럼명 | 타입 | Null | 기본값 / 제약 | 설명 |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | N | `PK` | 갭 분석 ID |
| `application_id` | `uuid` | N | `UNIQUE`, `FK -> applications.id ON DELETE CASCADE` | 지원 건당 최신 분석 1건 캐시 |
| `overall_fit_score` | `integer` | N | `CHECK (overall_fit_score BETWEEN 0 AND 100)` | 종합 적합도 (`0~100`) |
| `radar_scores` | `jsonb` | N | `JobGapAnalysisResultSchema` 일치 | `[{ "axis": "PROBLEM_ANALYSIS", "requiredScore": 85, "myScore": 80 }]` |
| `requirement_checks` | `jsonb` | N | `JobGapAnalysisResultSchema` 일치 | `[{ "requirementType": "REQUIRED"\|"PREFERRED", "requirementText": "...", "isMet": true, "evidenceSummary": "...", "relatedExperienceId": "uuid\|null", "defenseGuide": "...\|null" }]` |
| `recommended_experiences` | `jsonb` | N | `JobGapAnalysisResultSchema` 일치 | `[{ "experienceId": "uuid", "matchScore": 92, "reason": "..." }]` *(조회 시 `deleted_at IS NULL` 필터링)* |
| `analysis_input_hash` | `varchar(64)` | N | - | **구체 산출 공식**: `SHA-256(정렬된 활성 경험 (id, updated_at)[] + 해당 사용자 경험에 연결된 experience_tags JOIN tags (tag_id, axis)[] + 정렬된 스펙 (id, updated_at)[] + job_postings.updated_at)` *(무관한 신규 태그 추가 시 대량 stale 방지)* |
| `analyzed_at` / `updated_at` | `timestamptz` | N | `now()` | 분석 시각 |

#### `cover_letters`
| 컬럼명 | 타입 | Null | 기본값 / 제약 | 설명 |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | N | `PK` | 자소서 문항 ID |
| `application_id` | `uuid` | N | `FK -> applications.id ON DELETE CASCADE`, `UNIQUE(application_id, question_order)` | 소속 지원 건 + 문항 순서 유일성 |
| `question_order` | `integer` | N | `1`, `CHECK (question_order >= 1)` | 문항 탭 순서 |
| `question_text` | `text` | N | - | 문항 질문 |
| `char_limit` | `integer` | N | `700`, `CHECK (char_limit > 0)` | 목표 글자수 |
| `include_spaces` | `boolean` | N | `true` | 공백 포함 여부 |
| `content` | `text` | N | `''` | 자소서 답변 본문 (`[출처: 경험N]` 마커를 단일 소스로 파싱) |
| `next_citation_number` | `integer` | N | `1`, `CHECK (next_citation_number >= 1)` | 출처 번호 단조 증가 카운터 (`UPDATE ... RETURNING`으로 원자적 발급해 끝번호 삭제 후 재사용·동시성 충돌 방지, AI 초안 전면 재생성 시 `N + 1`로 재설정) |
| `is_ai_draft` | `boolean` | N | `false` | `AI 초안` 배지 플래그 (AI 초안 생성(SSE / `generateCoverLetterDraft`) 시 `true`로 설정) |
| `generation_count` | `integer` | N | `0` | 생성/재생성 횟수 |
| `created_at` / `updated_at` | `timestamptz` | N | `now()` | 생성 / 수정 시각 |

#### `cover_letter_experiences`
| 컬럼명 | 타입 | Null | 기본값 / 제약 | 설명 |
| :--- | :--- | :---: | :--- | :--- |
| `cover_letter_id` | `uuid` | N | `PK`, `FK -> cover_letters.id ON DELETE CASCADE` | 자소서 문항 ID |
| `experience_id` | `uuid` | N | `PK`, `FK -> experiences.id ON DELETE RESTRICT` | 근거 경험 ID |
| `citation_number` | `integer` | N | `UNIQUE(cover_letter_id, citation_number)`, `CHECK (citation_number >= 1)` | **번호 불변 규칙**: `cover_letters.next_citation_number`에서 단조 증가 발급하여 편집 중 끝번호를 포함한 어떤 경험을 삭제·추가해도 기존 번호를 절대 재사용·재배열하지 않음 (AI 초안 전면 재생성 시에만 `1..N` 재번호) |

#### `cover_letter_fact_checks` (`P1`)
| 컬럼명 | 타입 | Null | 기본값 / 제약 | 설명 |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | N | `PK` | 점검 결과 ID |
| `cover_letter_id` | `uuid` | N | `FK -> cover_letters.id ON DELETE CASCADE`, `INDEX` | 대상 자소서 문항 |
| `checked_content_hash` | `varchar(64)` | N | - | 점검 시점 `cover_letters.content` SHA-256 해시 |
| `is_clean` | `boolean` | N | - | 경고 0건 여부 |
| `warnings` | `jsonb` | N | `'[]'` | `FactCheckWarningSchema[]` 일치 |
| `checked_at` | `timestamptz` | N | `now()` | 점검 실행 시각 |

---

### 3.5 직무별 AI 모의 면접 도메인 (`mock_interview_sessions`, `mock_interview_messages`)

#### `mock_interview_sessions`
| 컬럼명 | 타입 | Null | 기본값 / 제약 | 설명 |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | N | `PK` | 면접 세션 ID |
| `application_id` | `uuid` | N | `FK -> applications.id ON DELETE CASCADE`, `INDEX` | 연결 지원 건 (조회 시 `applications.deleted_at IS NULL` 조인 강제) |
| `interviewer_persona` | `job_role_category` | N | - | 6직군 면접관 페르소나 (`DEV`/`PM`/`DESIGN`/`DATA`/`QA`/`ETC`) |
| `status` | `mock_interview_status` | N | `'IN_PROGRESS'` | `IN_PROGRESS` / `COMPLETED` / `ABANDONED` |
| `current_turn` | `integer` | N | `0`, `CHECK (current_turn >= 0 AND current_turn <= max_turns)` | 완료된 질문-답변 사이클 수 *(리포트 생성 가능 여부는 `CANDIDATE` 메시지 개수로 판정)* |
| `max_turns` | `integer` | N | `7`, `CHECK (max_turns BETWEEN 1 AND 7)` | 최대 턴 하드 리밋 |
| `context_snapshot` | `jsonb` | N | `InterviewContextSnapshotSchema` 일치 | 세션 시작 시점 공고·갭·선택 자소서·선택 경험 고정 스냅샷 (자소서·갭 분석 미보유 시 빈 배열·`null` 허용) |
| `feedback_report` | `jsonb` | Y | `MockInterviewFeedbackReportSchema` 일치 | 종료 후 종합 리포트 JSON (리포트가 저장되기 전에는 `NULL`, `COMPLETED` 상태에서 생성 중·실패 구분 및 복구 판정은 `03_API_CONTRACT.md` 6장 11번 참조, 생성 상태 저장 구조는 `OPEN-20`에서 결정) |
| `started_at` / `completed_at` | `timestamptz` | N / Y | `now()` / - | 시작 / 종료 시각 |

#### `mock_interview_messages`
| 컬럼명 | 타입 | Null | 기본값 / 제약 | 설명 |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | N | `PK` | 메시지 ID |
| `session_id` | `uuid` | N | `FK -> mock_interview_sessions.id ON DELETE CASCADE`, `INDEX(session_id, created_at)` | 소속 세션 |
| `turn_number` | `integer` | N | `CHECK (turn_number >= 1)` | 턴 번호 (`1..max_turns`) |
| `role` | `interview_message_role` | N | `UNIQUE(session_id, turn_number, role)` | `INTERVIEWER` / `CANDIDATE` (이중 제출 충돌 → `409 CONFLICT`) |
| `content` | `text` | N | - | 질문 또는 답변 텍스트 |
| `cited_context` | `jsonb` | Y | `CitedContextSchema` 일치 | `{ "sourceType": "COVER_LETTER"\|"GAP_ANALYSIS"\|"EXPERIENCE", "sourceId": "uuid\|null", "excerpt": "..." }` |
| `input_mode` | `interview_input_mode` | N | `'TEXT'` | `TEXT` / `VOICE` |
| `created_at` | `timestamptz` | N | `now()` | 발화 시각 |

---

### 3.6 익명 커뮤니티 도메인 *(P2 — 세부 범위 유동)*

#### `posts`
| 컬럼명 | 타입 | Null | 기본값 / 제약 | 설명 |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | N | `PK` | 게시글 ID |
| `author_id` | `uuid` | N | `FK -> users.id ON DELETE RESTRICT`, `INDEX` | 작성자 ID (익명 노출, 관리자는 신고 검토 시 확인) |
| `category` | `post_category` | N | `INDEX` | 게시판 3종 (`FREE` / `QNA` / `REVIEW`) |
| `title` | `varchar(200)` | N | - | 게시글 제목 |
| `content` | `text` | N | - | 게시글 본문 |
| `visibility` | `visibility_status` | N | `'VISIBLE'` | 노출 상태 (`HIDDEN` 시 일반 화면 블라인드 마스킹) |
| `next_anon_number` | `integer` | N | `1` | 댓글 익명 번호 경쟁 조건 방지 카운터 (`UPDATE ... RETURNING`으로 원자적 할당) |
| `view_count` / `comment_count` | `integer` | N | `0` | 조회수 / 댓글 수 |
| `created_at` / `updated_at` | `timestamptz` | N | `now()` | 생성 / 수정 시각 |
| `deleted_at` | `timestamptz` | Y | - | Soft Delete 시각 (신고 증거 보존) |

#### `post_anonymous_maps`
| 컬럼명 | 타입 | Null | 기본값 / 제약 | 설명 |
| :--- | :--- | :---: | :--- | :--- |
| `post_id` | `uuid` | N | `PK`, `FK -> posts.id ON DELETE CASCADE` | 게시글 ID |
| `user_id` | `uuid` | N | `PK`, `FK -> users.id ON DELETE RESTRICT` | 참여 사용자 ID |
| `anon_number` | `integer` | N | `UNIQUE(post_id, anon_number)` | 게시글 단위 익명 번호 (글 작성 시 작성자 `0`번[`글쓴이`] 사전 삽입, 댓글러는 `1..N`[`익명N`]) |
| `created_at` | `timestamptz` | N | `now()` | 매핑 시각 |

#### `comments`
| 컬럼명 | 타입 | Null | 기본값 / 제약 | 설명 |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | N | `PK` | 댓글 ID |
| `post_id` | `uuid` | N | `FK -> posts.id ON DELETE CASCADE`, `INDEX` | 소속 게시글 ID |
| `author_id` | `uuid` | N | `FK -> users.id ON DELETE RESTRICT` | 작성자 ID |
| `anon_label` | `varchar(20)` | N | - | 화면 표시 익명 라벨 (`'글쓴이'`, `'익명1'`, `'익명2'`...) |
| `content` | `text` | N | - | 댓글 본문 |
| `visibility` | `visibility_status` | N | `'VISIBLE'` | 노출 상태 (`HIDDEN` 시 블라인드 마스킹) |
| `created_at` / `updated_at` | `timestamptz` | N | `now()` | 생성 / 수정 시각 |
| `deleted_at` | `timestamptz` | Y | - | Soft Delete 시각 |

#### `reports`
| 컬럼명 | 타입 | Null | 기본값 / 제약 | 설명 |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | N | `PK` | 신고 ID |
| `reporter_id` | `uuid` | N | `FK -> users.id ON DELETE RESTRICT` | 신고자 ID |
| `target_type` | `report_target_type` | N | - | 신고 대상 구분 (`POST` / `COMMENT`) |
| `target_post_id` | `uuid` | Y | `FK -> posts.id ON DELETE CASCADE` | 신고 대상 게시글 ID (`target_type='POST'`일 때만 NOT NULL) |
| `target_comment_id` | `uuid` | Y | `FK -> comments.id ON DELETE CASCADE` | 신고 대상 댓글 ID (`target_type='COMMENT'`일 때만 NOT NULL) |
| `reason` | `varchar(100)` | N | - | 신고 사유 카테고리 |
| `detail` | `text` | Y | - | 상세 사유 |
| `status` | `report_status` | N | `'PENDING'`, `INDEX` | 처리 상태 (`PENDING` / `HIDDEN` / `DISMISSED`) |
| `handled_by` | `uuid` | Y | `FK -> users.id ON DELETE SET NULL` | 처리 관리자 ID |
| `admin_note` | `text` | Y | - | 관리자 처리 메모 |
| `handled_at` | `timestamptz` | Y | - | 처리 완료 시각 |
| `created_at` | `timestamptz` | N | `now()` | 접수 시각 |

**`reports` 대상 정합성 CHECK 제약 및 중복 신고 방지 Partial Unique 인덱스**
```sql
-- 1. target_type에 따라 target_post_id / target_comment_id 중 정확히 하나만 존재하도록 강제
ALTER TABLE reports
  ADD CONSTRAINT chk_reports_target_integrity CHECK (
    (target_type = 'POST' AND target_post_id IS NOT NULL AND target_comment_id IS NULL)
    OR
    (target_type = 'COMMENT' AND target_comment_id IS NOT NULL AND target_post_id IS NULL)
  );

-- 2. 동일 사용자의 동일 게시글/댓글 중복 신고 차단 (Partial Unique Index)
CREATE UNIQUE INDEX uq_reports_reporter_post
  ON reports (reporter_id, target_post_id)
  WHERE target_post_id IS NOT NULL;

CREATE UNIQUE INDEX uq_reports_reporter_comment
  ON reports (reporter_id, target_comment_id)
  WHERE target_comment_id IS NOT NULL;
```

---

### 3.7 AI 거버넌스 및 운영 로그 도메인 *(P0 Core)*

#### `ai_usage_logs`
| 컬럼명 | 타입 | Null | 기본값 / 제약 | 설명 |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | N | `PK` | 로그 ID |
| `user_id` | `uuid` | Y | `FK -> users.id ON DELETE SET NULL`, `INDEX(user_id, created_at)` | 호출 사용자 |
| `feature_type` | `ai_feature_type` | N | `INDEX(feature_type, created_at)` | 호출 AI 기능 구분 |
| `model_name` | `varchar(100)` | N | - | 모델명 (예: `claude-haiku-5-5`) |
| `tokens_in` / `tokens_out` | `integer` | N | `0` | 입력 / 출력 토큰 수 |
| `latency_ms` | `integer` | N | - | 소요 시간(ms) |
| `status` | `ai_call_status` | N | `INDEX(status, created_at)` | `SUCCESS` / `RATE_LIMITED` / `TIMEOUT` / `ERROR` |
| `http_status_code` | `integer` | Y | - | 업스트림 응답 코드 |
| `warning_count` | `integer` | Y | - | `FACT_CHECK` 탐지 경고 수 |
| `error_message` | `text` | Y | - | 오류 코드·요약 (**사용자 원문 마스킹 필수**, 90일 보존) |
| `created_at` | `timestamptz` | N | `now()` | 기록 시각 |
