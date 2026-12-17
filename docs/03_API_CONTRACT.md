# Zest API 및 스키마 계약서 (Agent SSOT — GraphQL SDL · SSE · Zod)

- **문서 버전**: `v1.0`
- **상위 기준**: [`docs/02_ERD.md`](./02_ERD.md) · [`docs/01_SPEC.md`](./01_SPEC.md) · 미결 항목 [`docs/04_DECISIONS.md`](./04_DECISIONS.md)
- **구현 기반**: `NestJS (Express 어댑터)` `GraphQL Code-First` + `apps/web` `GraphQL Code Generator` + `REST/SSE`
- **SSOT 전환 원칙**: 2주차 백엔드 초기화 이후부터는 실제 NestJS Code-First GraphQL 스키마·Codegen 산출물과 `packages/shared/src/ai-schemas.ts`가 최우선 단일 소스(SSOT)입니다.
- **미결 항목(`OPEN`) 주의**: `OPEN-01` ~ `OPEN-05`의 세부 임계값(질문 상한·타임아웃·수집 상한 등)은 서버 환경변수/설정 상수로 분리하며 스키마에 하드코딩하지 않습니다.
- **컨텍스트 조회 팁**: 작업 시 담당 도메인 SDL과 `2장(가드·에러)`, `4장(HTTP/SSE)`, `6장(리졸버 불변 규칙)` 위주로 부분 참조하세요.

---

## 1. 엔드포인트 및 전송 프로토콜

| 영역 | 메서드 / 경로 | 인증 / 헤더 | 용도 |
| :--- | :--- | :--- | :--- |
| **메인 GraphQL API** | `POST /graphql` | `Authorization: Bearer <accessToken>` *(선택/필수)* | 모든 CRUD · 조회 · 단건 AI 요청(비스트리밍) |
| **OAuth 로그인 시작** | `GET /auth/google`<br>`GET /auth/github` | Query: `?returnTo=/jobs/...` *(상대 경로만 허용)* | 소셜 인증 리다이렉트 (`1유저 1소셜 계정`, `github`은 `user:email` 스코프) |
| **OAuth 콜백** | `GET /auth/google/callback`<br>`GET /auth/github/callback` | OAuth `code`, `state` 검증 | 유저 조회/생성 → `HttpOnly` Refresh 쿠키 발급 → 프론트 `returnTo` 복귀 |
| **세션 갱신 / 종료** | `POST /auth/refresh`<br>`POST /auth/logout` | `Cookie: zest_rt=<token>` (`HttpOnly; Secure; SameSite=Lax; Path=/auth`) | Refresh Token 1:1 Rotation(`accessToken` JSON 반환) 및 `family_id` 폐기 |
| **자소서 초안 스트리밍** | `POST /api/stream/cover-letters/:id/draft` | `Authorization: Bearer <accessToken>`<br>`Accept: text/event-stream` | 근거 기반 자소서 초안 실시간 SSE 출력 (`FR-CL-02`, `P0`) |
| **모의면접 턴 스트리밍** | `POST /api/stream/mock-interviews/:sessionId/turn` | `Authorization: Bearer <accessToken>`<br>`Accept: text/event-stream` | 답변 저장 + 다음 면접관 꼬리질문 실시간 SSE 출력 (`FR-INT-01`, `P0`) |
| **일정 `.ics` 내보내기** | `GET /api/schedules/export.ics` | `Authorization: Bearer <accessToken>` (`fetch` Blob 다운로드) | `scheduled_at IS NOT NULL` 확정 일정만 `text/calendar` 반환 (`FR-APP-04`, `P2`) |

---

## 2. 권한 가드 및 표준 에러 계약

### 2.1 Resolver / Route 권한 가드

| 가드 | 허용 대상 | 필수 서버 검증 규칙 |
| :--- | :--- | :--- |
| `@public` | `GUEST`, `USER`, `ADMIN` | 인증 토큰이 있으면 `ctx.user` 주입(`isMine`, `importedApplicationId` 계산용), 없어도 통과 |
| `@requireAuth` | `USER`, `ADMIN` | 유효한 `accessToken` + `users.deleted_at IS NULL` 확인 (`me` 조회 전용) |
| `@requireUser` | `USER` 전용 | `ctx.user.role === 'USER'` 강제 (**`ADMIN` 접근 시 `FORBIDDEN`**) + 모든 쿼리에 `user_id = ctx.user.id` 조건 강제 |
| `@requireAdmin` | `ADMIN` 전용 | `ctx.user.role === 'ADMIN'` 강제 (`GUEST` → `UNAUTHENTICATED`, `USER` → `FORBIDDEN`) |
| `@requireAiConsent` | AI 동의 완료 `USER` | `@requireUser` + `users.ai_consent_at IS NOT NULL` + 최신 `ai_consent_version` 일치 확인 (불충족 시 `AI_CONSENT_REQUIRED`) |

### 2.2 표준 에러 응답 구조 및 에러 코드 (`GraphQLError.extensions`)

모든 비즈니스/검증 예외는 HTTP `200 OK`(GraphQL 표준) 내 `errors[].extensions`로 반환하며, SSE/REST 엔드포인트도 동일한 `code` 문자열을 사용합니다.

```json
{
  "errors": [
    {
      "message": "일일 AI 사용 한도(30회)를 모두 사용했습니다.",
      "path": ["runJobGapAnalysis"],
      "extensions": {
        "code": "AI_QUOTA_EXCEEDED",
        "quotaLimit": 30,
        "quotaUsed": 30,
        "quotaResetAt": "2026-12-14T15:00:00.000Z",
        "fieldErrors": null
      }
    }
  ],
  "data": null
}
```

| 에러 코드 (`extensions.code`) | 발생 조건 | 필수 `extensions` 부가 필드 / 클라이언트 대응 |
| :--- | :--- | :--- |
| `UNAUTHENTICATED` | 미인증 또는 `accessToken` 만료/유효하지 않음 | `POST /auth/refresh` 1회 시도 → 실패 시 현재 경로 저장 후 로그인 유도 |
| `FORBIDDEN` | 역할 불일치(`ADMIN`의 개인 워크스페이스 접근, `USER`의 관리자 접근, 타인 리소스 접근) | 권한 없음 안내 및 역할별 홈(`/dashboard` 또는 `/admin`) 리다이렉트 |
| `NOT_FOUND` | 미존재 ID 또는 `deleted_at IS NOT NULL` 리소스 | 목록 복귀 또는 빈 상태 안내 |
| `VALIDATION_ERROR` | Zod/DB `CHECK` 제약 위반(기간 역전, `scheduledAt` 없이 `endsAt` 단독 입력, 경험 0건 상태에서 갭 분석 요청 등) | `fieldErrors: Record<string, string>` 제공 → 필드별 인라인 오류 표시 |
| `CONFLICT` | 중복 제약 위반(동일 면접 턴 이중 제출 `409`, 중복 태그명, 이미 담아온 공개 공고, 이미 처리된 신고 재처리) | `existingId?: string` 포함 → 최신 상태 재조회 |
| `INVALID_STATE_TRANSITION` | 지원 현황 단방향 상태 머신 역행 또는 허용되지 않는 전이 요청 | 변경 불가 사유 토스트 표시 + 보드 상태 롤백 |
| `APPLICATION_CLOSED` | `ACCEPTED` / `REJECTED` / `WITHDRAWN` 종료 상태 지원 건 및 하위 공고·자소서 수정 시도 | 종료 잠금 안내 배지 표시 |
| `AI_CONSENT_REQUIRED` | `ai_consent_at IS NULL` 또는 약관 버전 불일치 상태에서 AI 기능 호출 | `requiredVersion: string` 제공 → 동의 모달 완료 후 원 요청 재실행 |
| `AI_QUOTA_EXCEEDED` | 일일 AI 쿼터(기본 30회, KST 자정 초기화) 초과 | `quotaLimit`, `quotaUsed`, `quotaResetAt` 제공 → 초기화 시각 안내 + 수동 작성 폴백 |
| `AI_UPSTREAM_ERROR` | 외부 LLM 타임아웃·429·Zod 구조화 파싱 실패 (쿼터 자동 복구 완료 상태) | 사용자 입력 보존 + 재시도 버튼 및 수동 입력 폴백 전환 |
| `SSRF_BLOCKED` | 공고 URL 추출 시 비허용 프로토콜(`http`/`https` 외) 또는 사설/루프백/메타데이터 IP 차단 | 공고 본문 직접 붙여넣기 탭 전환 |
| `URL_EXTRACTION_FAILED` | 외부 채용 사이트 403/404·타임아웃(`[OPEN-03]`)·CSR 빈 본문으로 텍스트 추출 실패 | 공고 본문 직접 붙여넣기 탭 전환 |
| `GITHUB_ACCESS_DENIED` | 비공개·미존재 레포, 해당 GitHub ID의 PR·이슈 활동 부족, GitHub API Rate Limit | 사유 안내 + AI STAR 인터뷰 또는 직접 작성 전환 |
| `DUPLICATE_REPORT` | 동일 게시글/댓글 중복 신고 또는 본인 작성 콘텐츠 신고 (`P2`) | 중복/본인 신고 불가 토스트 안내 |

---

## 3. GraphQL 스키마 전체 정의 (SDL SSOT)

> **페이지네이션 규약**:
> - **대량/무한스크롤 목록**(`publicJobPostings`, `posts`[P2], `adminAiUsageLogs`, `adminUsers`, `adminReports`[P2]): 경량 커서 타입 `{ items: [T!]!, nextCursor: String, hasNextPage: Boolean! }` 사용 (`limit` 기본 20, 최대 50).
> - **개인 워크스페이스 보관함**(`experiences`, `applications`, `coverLetters`, `schedules`, `certifications`[P1], `mockInterviewSessions`, `tags`, `adminTags`): 필터링된 배열 `[T!]!` 직반환.

```graphql
scalar DateTime # ISO-8601 UTC 문자열 (예: "2026-12-14T06:30:00.000Z")
scalar Date     # YYYY-MM-DD 문자열 (예: "2026-12-14", KST 일자 기준)

directive @public on FIELD_DEFINITION
directive @requireAuth on FIELD_DEFINITION
directive @requireUser on FIELD_DEFINITION
directive @requireAdmin on FIELD_DEFINITION
directive @requireAiConsent on FIELD_DEFINITION

# ============================================================================
# 1. Enums (docs/02_ERD.md pgEnum 16종 1:1 매핑 + API 보조 Enum)
# ============================================================================

enum UserRole {
  USER
  ADMIN
}

enum JobRoleCategory {
  DEV
  PM
  DESIGN
  DATA
  QA
  ETC
}

enum OAuthProvider {
  GOOGLE
  GITHUB
}

enum CompetencyAxis {
  PROBLEM_ANALYSIS
  DOMAIN_DESIGN
  EXECUTION_QUALITY
  DATA_IMPACT
  COLLAB_COMM
  OWNERSHIP_GROWTH
}

enum ExperienceSourceType {
  INTERVIEW_CHAT
  GITHUB
  PORTFOLIO_TEXT # P2
  MANUAL
}

enum ApplicationStatus {
  INTERESTED
  APPLIED
  DOC_PASSED
  INTERVIEW
  ACCEPTED
  REJECTED
  WITHDRAWN
}

enum ScheduleType {
  DOC_DEADLINE
  CODING_TEST
  ASSIGNMENT_PORTFOLIO
  APTITUDE_TEST
  FIRST_INTERVIEW
  SECOND_INTERVIEW
  RESULT_ANNOUNCEMENT
  ETC
}

enum MockInterviewStatus {
  IN_PROGRESS
  COMPLETED
  ABANDONED
}

enum InterviewMessageRole {
  INTERVIEWER
  CANDIDATE
}

enum InterviewInputMode {
  TEXT
  VOICE # P1 Web Speech API
}

enum PostCategory { # P2
  FREE
  QNA
  REVIEW
}

enum VisibilityStatus { # P2
  VISIBLE
  HIDDEN
}

enum ReportTargetType { # P2
  POST
  COMMENT
}

enum ReportStatus { # P2
  PENDING
  HIDDEN
  DISMISSED
}

enum AiFeatureType {
  STAR_CHAT
  GITHUB_STAR
  PORTFOLIO_STAR # P2
  TAGGING
  JOB_PARSE
  GAP_MATCH
  DRAFT
  FACT_CHECK     # P1
  MOCK_INTERVIEW_TURN
  MOCK_INTERVIEW_REPORT
}

enum AiCallStatus {
  SUCCESS
  RATE_LIMITED
  TIMEOUT
  ERROR
}

# --- JSONB / API 보조 Enum ---

enum StarElement {
  SITUATION
  TASK
  ACTION
  RESULT
}

enum StarChatActor {
  USER
  ASSISTANT
}

enum RequirementType {
  REQUIRED
  PREFERRED
}

enum CitedContextSourceType {
  COVER_LETTER
  GAP_ANALYSIS
  EXPERIENCE
}

enum InterviewActionTargetType {
  EXPERIENCE
  COVER_LETTER
}

enum FactCheckWarningType { # P1
  UNVERIFIED_ROLE
  UNVERIFIED_SKILL
  EXAGGERATED_METRIC
  UNSUPPORTED_CLAIM
}

enum ReportHandleAction { # P2
  HIDDEN
  DISMISSED
}

# ============================================================================
# 2. Domain 1 — Auth & User (P0)
# ============================================================================

type OAuthAccount {
  provider: OAuthProvider!
  providerUsername: String
  createdAt: DateTime!
}

type User {
  id: ID!
  email: String!
  nickname: String!
  role: UserRole!
  preferredCategory: JobRoleCategory!
  githubUsername: String
  aiConsentAt: DateTime
  aiConsentVersion: String
  hasValidAiConsent: Boolean!      # 최신 약관 버전 동의 완료 여부
  dailyAiQuotaLimit: Int!
  dailyAiQuotaUsed: Int!           # KST Lazy Reset 판정 반영 실사용량
  remainingAiQuota: Int!           # max(0, limit - effectiveUsed)
  quotaResetDate: Date!            # Asia/Seoul 기준 현재 쿼터 일자
  quotaResetAt: DateTime!          # 다음 KST 00:00 초기화 시각(UTC ISO)
  oauthAccount: OAuthAccount
  createdAt: DateTime!
  updatedAt: DateTime!
}

input UpdateProfileInput {
  nickname: String
  preferredCategory: JobRoleCategory
  githubUsername: String           # 빈 문자열("") 또는 null 전달 시 NULL 초기화 허용
}

# ============================================================================
# 3. Domain 2 — Experience, Tag & Certification (P0 / P1 / P2)
# ============================================================================

type Tag {
  id: ID!
  name: String!
  axis: CompetencyAxis!
  targetCategory: JobRoleCategory  # null = 전 직군 공통
  description: String
  isActive: Boolean!
  displayOrder: Int!
}

type ExperienceTagMapping {
  tag: Tag!
  isAiSuggested: Boolean!
  createdAt: DateTime!
}

type ExperienceSourceMetadata {
  githubAuthor: String
  isVerifiedOwner: Boolean
  analyzedPrCount: Int
  analyzedIssueCount: Int
}

type Experience {
  id: ID!
  title: String!
  roleTitle: String
  periodStart: Date
  periodEnd: Date
  isOngoing: Boolean!
  toolsAndSkills: [String!]!
  situation: String!
  task: String!
  action: String!
  result: String!
  sourceType: ExperienceSourceType!
  sourceUrl: String
  sourceMetadata: ExperienceSourceMetadata
  tags: [ExperienceTagMapping!]!
  citedCoverLetterCount: Int!      # 활성 지원 건의 자소서 출처 참조 건수 (삭제 전 확인 안내용)
  isDeleted: Boolean!              # 일반 목록에서는 항상 false, 자소서 출처 조회 시 Soft Delete 여부 표시
  createdAt: DateTime!
  updatedAt: DateTime!
}

input ExperienceFilterInput {
  query: String                    # title, roleTitle, toolsAndSkills, STAR 본문 키워드 검색
  tagIds: [ID!]
  axis: CompetencyAxis
  sourceType: ExperienceSourceType
}

input ExperienceTagInput {
  tagId: ID!
  isAiSuggested: Boolean = false
}

input CreateExperienceInput {
  title: String!
  roleTitle: String
  periodStart: Date
  periodEnd: Date
  isOngoing: Boolean! = false
  toolsAndSkills: [String!]! = []
  situation: String!
  task: String!
  action: String!
  result: String!
  sourceUrl: String
  tags: [ExperienceTagInput!]! = []
  connectCoverLetterId: ID         # 자소서 작성 중 경험 추가(E2E-04) 시 해당 문항에 즉시 출처 연결
}

input UpdateExperienceInput {
  title: String
  roleTitle: String
  periodStart: Date
  periodEnd: Date
  isOngoing: Boolean
  toolsAndSkills: [String!]
  situation: String
  task: String
  action: String
  result: String
  sourceUrl: String
  tags: [ExperienceTagInput!]      # 변경 시 experiences.updated_at 동시 갱신 필수
}

type StarExperienceDraft {
  title: String!
  roleTitle: String
  toolsAndSkills: [String!]!
  situation: String!
  task: String!
  action: String!
  result: String!
}

input StarChatMessageInput {
  role: StarChatActor!
  content: String!
}

input StarInterviewChatInput {
  messages: [StarChatMessageInput!]!
  forceGenerateDraft: Boolean = false # 최대 질문 턴([OPEN-01]) 도달 또는 사용자 즉시 초안 요청 시 true
}

type StarInterviewChatPayload {
  isComplete: Boolean!
  nextQuestion: String             # isComplete == false 일 때 단일 후속 질문
  missingElements: [StarElement!]!
  draft: StarExperienceDraft       # isComplete == true 일 때 반환
  suggestedTags: [Tag!]!           # isActive == true 표준 태그만 포함
  extractionToken: String          # isComplete == true 일 때 서버 서명 토큰(INTERVIEW_CHAT)
  remainingAiQuota: Int!
}

input ExtractGithubExperienceInput {
  repoUrl: String!                 # PR·이슈 최대 수집 상한은 [OPEN-04]
  githubUsername: String           # 미입력 시 users.github_username -> GitHub OAuth username 순 적용
}

type ExtractGithubExperiencePayload {
  draft: StarExperienceDraft!
  suggestedTags: [Tag!]!
  sourceMetadata: ExperienceSourceMetadata!
  isDuplicateRepo: Boolean!        # 활성 경험 중 동일 (user_id, source_url) 존재 경고 플래그
  existingExperienceId: ID
  extractionToken: String!         # 서버 서명 토큰(GITHUB + sourceUrl + sourceMetadata)
  remainingAiQuota: Int!
}

input ExtractPortfolioExperienceInput { # P2
  rawText: String!
}

type ExtractPortfolioExperiencePayload { # P2
  draft: StarExperienceDraft!
  suggestedTags: [Tag!]!
  extractionToken: String!         # 서버 서명 토큰(PORTFOLIO_TEXT)
  remainingAiQuota: Int!
}

input SuggestExperienceTagsInput {
  title: String!
  roleTitle: String
  toolsAndSkills: [String!] = []
  situation: String!
  task: String!
  action: String!
  result: String!
}

type SuggestExperienceTagsPayload {
  suggestedTags: [Tag!]!
  remainingAiQuota: Int!
}

# --- Certifications (P1 — 비민감 자격·어학 스펙) ---

type Certification { # P1
  id: ID!
  name: String!
  issuer: String
  scoreOrGrade: String
  acquiredAt: Date
  expiresAt: Date
  daysUntilExpiry: Int             # expiresAt != null 일 때 KST 기준 남은 일수
  isExpiringSoon: Boolean!         # 만료일 30일 이내 여부 (대시보드 D-day 대상)
  createdAt: DateTime!
  updatedAt: DateTime!
}

input CreateCertificationInput { # P1
  name: String!
  issuer: String
  scoreOrGrade: String
  acquiredAt: Date
  expiresAt: Date
}

input UpdateCertificationInput { # P1
  name: String
  issuer: String
  scoreOrGrade: String
  acquiredAt: Date
  expiresAt: Date
}

# ============================================================================
# 4. Domain 3 — Public Job, Personal Job Posting & Gap Analysis (P0 / P2)
# ============================================================================

type PublicJobPosting {
  id: ID!
  sourceApi: String!               # MSIT | NARA_ILTER | CLEANEYE | WORK24 | ALIO | SEED
  externalId: String!
  companyName: String!
  title: String!
  roleCategory: JobRoleCategory
  location: String
  employmentType: String
  deadlineAt: DateTime
  originalUrl: String
  summaryText: String
  syncedAt: DateTime!
  importedApplicationId: ID        # 로그인 USER가 이미 내 지원함에 담은 경우 해당 Application ID
}

type PublicJobPostingConnection {
  items: [PublicJobPosting!]!
  nextCursor: String
  hasNextPage: Boolean!
}

input PublicJobPostingFilterInput {
  roleCategory: JobRoleCategory
  query: String
  sourceApi: String
  includeExpired: Boolean = false
  cursor: String
  limit: Int = 20
}

type JobPosting {
  id: ID!
  externalJobId: ID
  companyName: String!
  positionTitle: String!
  roleCategory: JobRoleCategory!
  sourceUrl: String
  rawContent: String!
  requiredSkills: [String!]!
  mainTasks: [String!]!
  qualifications: [String!]!
  preferredQualifications: [String!]!
  deadlineAt: DateTime
  createdAt: DateTime!
  updatedAt: DateTime!
}

type ExtractJobPostingUrlPayload {
  url: String!
  extractedText: String!
  characterCount: Int!
  isDuplicateUrl: Boolean!         # 활성 내 공고 중 동일 source_url 존재 여부
  existingApplicationId: ID
}

type JobPostingDraft {
  companyName: String!
  positionTitle: String!
  roleCategory: JobRoleCategory!
  requiredSkills: [String!]!
  mainTasks: [String!]!
  qualifications: [String!]!
  preferredQualifications: [String!]!
  deadlineAt: DateTime
}

type ParseJobPostingPayload {
  draft: JobPostingDraft!
  isDuplicateUrl: Boolean!
  existingApplicationId: ID
  remainingAiQuota: Int!
}

input CreateJobPostingInput {
  companyName: String!
  positionTitle: String!
  roleCategory: JobRoleCategory! = DEV
  sourceUrl: String
  rawContent: String!
  requiredSkills: [String!]! = []
  mainTasks: [String!]! = []
  qualifications: [String!]! = []
  preferredQualifications: [String!]! = []
  deadlineAt: DateTime
}

input UpdateJobPostingInput {
  companyName: String
  positionTitle: String
  roleCategory: JobRoleCategory
  sourceUrl: String
  rawContent: String
  requiredSkills: [String!]
  mainTasks: [String!]
  qualifications: [String!]
  preferredQualifications: [String!]
  deadlineAt: DateTime
}

type RadarAxisScore {
  axis: CompetencyAxis!
  requiredScore: Int!              # 0 ~ 100
  myScore: Int!                    # 0 ~ 100
}

type RequirementCheck {
  requirementType: RequirementType!
  requirementText: String!
  isMet: Boolean!
  evidenceSummary: String!
  relatedExperienceId: ID
  defenseGuide: String
}

type RecommendedExperience {
  experienceId: ID!
  experience: Experience!          # 조회 시 deleted_at IS NULL 경험만 필터링해 반환
  matchScore: Int!                 # 0 ~ 100
  reason: String!
}

type JobGapAnalysis {
  id: ID!
  applicationId: ID!
  overallFitScore: Int!            # 0 ~ 100
  radarScores: [RadarAxisScore!]!  # 6개 역량 축 고정
  requirementChecks: [RequirementCheck!]!
  recommendedExperiences: [RecommendedExperience!]!
  analysisInputHash: String!
  isStale: Boolean!                # 현재 경험·태그·스펙·공고 해시와 불일치 여부
  analyzedAt: DateTime!
  updatedAt: DateTime!
}

type RunJobGapAnalysisPayload {
  gapAnalysis: JobGapAnalysis!
  remainingAiQuota: Int!
}

# ============================================================================
# 5. Domain 4 — Cover Letter & Fact Check (P0 / P1)
# ============================================================================

type CoverLetterCitation {
  citationNumber: Int!             # 단조 증가 불변 번호 (전면 재생성 시에만 1..N 재번호)
  marker: String!                  # 예: "[출처: 경험1]"
  experienceId: ID!
  isExperienceDeleted: Boolean!    # true 시 UI에서 "[삭제된 경험]" 읽기 전용 표시
  experience: Experience!          # Soft Delete된 경험도 읽기 전용 스냅샷처럼 조회 허용
}

type FactCheckWarning { # P1
  targetSentence: String!
  warningType: FactCheckWarningType!
  reason: String!
  relatedExperienceId: ID
  suggestionGuide: String!
}

type CoverLetterFactCheck { # P1
  id: ID!
  coverLetterId: ID!
  checkedContentHash: String!
  isStale: Boolean!                # SHA-256(coverLetter.content) !== checkedContentHash
  isClean: Boolean!
  warnings: [FactCheckWarning!]!
  checkedAt: DateTime!
}

type CoverLetter {
  id: ID!
  applicationId: ID!
  questionOrder: Int!
  questionText: String!
  charLimit: Int!
  includeSpaces: Boolean!
  content: String!
  charCountWithSpaces: Int!
  charCountWithoutSpaces: Int!
  nextCitationNumber: Int!
  isAiDraft: Boolean!
  generationCount: Int!
  citedExperiences: [CoverLetterCitation!]!
  latestFactCheck: CoverLetterFactCheck # P1
  createdAt: DateTime!
  updatedAt: DateTime!
}

input CreateCoverLetterInput {
  questionText: String!
  questionOrder: Int               # 미지정 시 현재 지원 건 최대 순서 + 1 자동 부여
  charLimit: Int = 700
  includeSpaces: Boolean = true
  experienceIds: [ID!] = []
}

input UpdateCoverLetterInput {
  questionText: String
  questionOrder: Int
  charLimit: Int
  includeSpaces: Boolean
  content: String
  isAiDraft: Boolean
}

type GenerateCoverLetterDraftPayload {
  coverLetter: CoverLetter!
  remainingAiQuota: Int!
}

type RunCoverLetterFactCheckPayload { # P1
  factCheck: CoverLetterFactCheck!
  remainingAiQuota: Int!
}

# ============================================================================
# 6. Domain 5 — Application, Schedule & Dashboard (P0)
# ============================================================================

type ApplicationStatusHistory {
  id: ID!
  applicationId: ID!
  fromStatus: ApplicationStatus
  toStatus: ApplicationStatus!
  memo: String
  changedAt: DateTime!
}

type ApplicationSchedule {
  id: ID!
  applicationId: ID!
  companyName: String!             # 조인된 job_postings.company_name (캘린더 카드 표시용)
  positionTitle: String!           # 조인된 job_postings.position_title
  scheduleType: ScheduleType!
  title: String!
  scheduledAt: DateTime            # 일시 미정 일정은 null 허용
  endsAt: DateTime                 # scheduledAt == null 이면 반드시 null
  dDay: Int                        # scheduledAt != null 일 때 KST 일자 차이 (0 = D-Day, 음수 = 지남)
  locationOrLink: String
  memo: String
  isCompleted: Boolean!
  createdAt: DateTime!
  updatedAt: DateTime!
}

type Application {
  id: ID!
  currentStatus: ApplicationStatus!
  isClosed: Boolean!               # ACCEPTED | REJECTED | WITHDRAWN 여부
  appliedAt: DateTime
  closedAt: DateTime
  notes: String
  jobPosting: JobPosting!
  statusHistories: [ApplicationStatusHistory!]!
  schedules: [ApplicationSchedule!]!
  gapAnalysis: JobGapAnalysis
  coverLetters: [CoverLetter!]!
  coverLetterCount: Int!
  mockInterviewCount: Int!
  createdAt: DateTime!
  updatedAt: DateTime!
}

input ApplicationFilterInput {
  status: ApplicationStatus
  roleCategory: JobRoleCategory
  query: String                    # 기업명·포지션명 검색
}

type ApplicationStatusCount {
  status: ApplicationStatus!
  count: Int!
}

type ApplicationStats {
  totalCount: Int!
  activeCount: Int!                # 진행 4단계 합계
  closedCount: Int!                # 종료 3상태 합계
  byStatus: [ApplicationStatusCount!]! # 칸반·리스트 동일 소스 7단계 집계
}

input ScheduleFilterInput {
  from: DateTime
  to: DateTime
  applicationId: ID
  includeUndecided: Boolean = false
  includeCompleted: Boolean = true
}

input CreateScheduleInput {
  scheduleType: ScheduleType!
  title: String!
  scheduledAt: DateTime
  endsAt: DateTime
  locationOrLink: String
  memo: String
}

input UpdateScheduleInput {
  scheduleType: ScheduleType
  title: String
  scheduledAt: DateTime
  endsAt: DateTime
  locationOrLink: String
  memo: String
  isCompleted: Boolean
}

type DashboardSummary {
  applicationStats: ApplicationStats!
  upcomingSchedules: [ApplicationSchedule!]!  # scheduled_at IS NOT NULL 확정 임박 일정
  undecidedSchedules: [ApplicationSchedule!]! # scheduled_at IS NULL 일시 미정 일정 별도 분리
  expiringCertifications: [Certification!]!   # P1: 만료 30일 이내 스펙 (해당 항목 없으면 [])
}

# ============================================================================
# 7. Domain 6 — Mock Interview & Improvement Loop (P0 / P1)
# ============================================================================

type SnapshotJobPosting {
  companyName: String!
  positionTitle: String!
  roleCategory: JobRoleCategory!
  requiredSkills: [String!]!
  mainTasks: [String!]!
  qualifications: [String!]!
  preferredQualifications: [String!]!
}

type SnapshotGapSummary {
  overallFitScore: Int!
  weakRequirements: [String!]!
}

type SnapshotCoverLetter {
  coverLetterId: ID!
  questionOrder: Int!
  questionText: String!
  content: String!
}

type SnapshotExperience {
  experienceId: ID!
  title: String!
  roleTitle: String
  toolsAndSkills: [String!]!
  situation: String!
  task: String!
  action: String!
  result: String!
}

type InterviewContextSnapshot {
  jobPosting: SnapshotJobPosting!
  gapAnalysis: SnapshotGapSummary          # 갭 분석 미실행 상태에서 시작 시 null
  coverLetters: [SnapshotCoverLetter!]!    # 자소서 미작성 상태에서 시작 시 []
  experiences: [SnapshotExperience!]!
}

type CitedContext {
  sourceType: CitedContextSourceType!
  sourceId: ID
  excerpt: String!
}

type MockInterviewMessage {
  id: ID!
  sessionId: ID!
  turnNumber: Int!
  role: InterviewMessageRole!
  content: String!
  citedContext: CitedContext
  inputMode: InterviewInputMode!
  createdAt: DateTime!
}

type StarEvaluationScores {
  situation: Int!                  # 1 ~ 5 ([OPEN-05])
  task: Int!                       # 1 ~ 5
  action: Int!                     # 1 ~ 5
  result: Int!                     # 1 ~ 5
  overall: Float!                  # 1.0 ~ 5.0
}

type InterviewTurnFeedback {
  turnNumber: Int!
  questionSummary: String!
  answerAssessment: String!
  improvementTip: String!
}

type InterviewImprovementAction {
  targetType: InterviewActionTargetType!
  targetId: ID!                    # contextSnapshot에 실제 포함된 experienceId / coverLetterId만 허용
  targetTitle: String!
  suggestion: String!
  deepLinkPath: String!            # 예: "/experiences/<id>/edit" 또는 "/applications/<appId>/cover-letters/<clId>"
}

type MockInterviewFeedbackReport {
  overallComment: String!
  starScores: StarEvaluationScores!
  strengths: [String!]!
  improvements: [String!]!
  turnFeedbacks: [InterviewTurnFeedback!]!
  actionItems: [InterviewImprovementAction!]!
}

type MockInterviewSession {
  id: ID!
  applicationId: ID!
  interviewerPersona: JobRoleCategory!
  status: MockInterviewStatus!
  currentTurn: Int!                # 완료된 질문-답변 사이클 수 (0..maxTurns)
  maxTurns: Int!                   # 1..7 (기본 7)
  canFinish: Boolean!              # CANDIDATE 메시지 수 >= 1 여부
  needsReportRecovery: Boolean!    # status == COMPLETED && feedbackReport == null 여부
  contextSnapshot: InterviewContextSnapshot!
  feedbackReport: MockInterviewFeedbackReport
  messages: [MockInterviewMessage!]!
  startedAt: DateTime!
  completedAt: DateTime
}

input StartMockInterviewInput {
  applicationId: ID!
  selectedExperienceIds: [ID!]!    # 최소 1개 이상 필수
  selectedCoverLetterIds: [ID!] = []
  interviewerPersona: JobRoleCategory # 미지정 시 연결 공고의 roleCategory 적용
  maxTurns: Int = 7                # 1..7 범위 검증
}

type StartMockInterviewPayload {
  session: MockInterviewSession!
  firstQuestion: MockInterviewMessage!
  remainingAiQuota: Int!
}

type SubmitInterviewAnswerPayload {
  session: MockInterviewSession!
  candidateMessage: MockInterviewMessage!
  nextInterviewerMessage: MockInterviewMessage # turnNumber == maxTurns 도달 시 null
  isMaxTurnReached: Boolean!
  remainingAiQuota: Int!
}

type FinishMockInterviewPayload {
  session: MockInterviewSession!
  reportGenerated: Boolean!        # 리포트 LLM만 실패 시 COMPLETED는 유지되고 false 반환 가능
  remainingAiQuota: Int!
}

# ============================================================================
# 8. Domain 7 — Anonymous Community (P2) & Admin Console (P0 / P2)
# ============================================================================

# --- Anonymous Community (P2: 일반 타입에 authorId / 작성자 닉네임 절대 노출 금지) ---

type Comment { # P2
  id: ID!
  postId: ID!
  anonLabel: String!               # "글쓴이" | "익명1" | "익명2" ...
  content: String!                 # HIDDEN 또는 Soft Delete 시 서버에서 마스킹 문구로 치환
  visibility: VisibilityStatus!
  isDeleted: Boolean!
  isMine: Boolean!                 # 비회원은 항상 false
  createdAt: DateTime!
  updatedAt: DateTime!
}

type Post { # P2
  id: ID!
  category: PostCategory!
  title: String!                   # HIDDEN 시 마스킹 문구로 치환
  content: String!                 # HIDDEN 시 마스킹 문구로 치환
  visibility: VisibilityStatus!
  viewCount: Int!
  commentCount: Int!
  isMine: Boolean!
  comments: [Comment!]!            # 1-depth 평면 댓글 (created_at ASC)
  createdAt: DateTime!
  updatedAt: DateTime!
}

type PostConnection { # P2
  items: [Post!]!
  nextCursor: String
  hasNextPage: Boolean!
}

input CreatePostInput { # P2
  category: PostCategory!
  title: String!
  content: String!
}

input UpdatePostInput { # P2
  category: PostCategory
  title: String
  content: String
}

input CreateReportInput { # P2
  targetType: ReportTargetType!
  targetId: ID!                    # POST면 target_post_id, COMMENT면 target_comment_id에 매핑
  reason: String!
  detail: String
}

# --- Admin Console (P0: 태그 사전 · AI 운영 / P2: 커뮤니티 신고 처리) ---

type AdminTag {
  id: ID!
  name: String!
  axis: CompetencyAxis!
  targetCategory: JobRoleCategory
  description: String
  isActive: Boolean!
  displayOrder: Int!
  usageCount: Int!                 # 연결된 experience_tags 수
  createdAt: DateTime!
  updatedAt: DateTime!
}

input CreateTagInput {
  name: String!
  axis: CompetencyAxis!
  targetCategory: JobRoleCategory
  description: String
  displayOrder: Int = 0
}

input UpdateTagInput {
  name: String
  axis: CompetencyAxis
  targetCategory: JobRoleCategory
  description: String
  displayOrder: Int
}

type AiFeatureUsageStat {
  featureType: AiFeatureType!
  totalCalls: Int!
  successCount: Int!
  rateLimitedCount: Int!
  timeoutCount: Int!
  errorCount: Int!
  successRate: Float!
  avgLatencyMs: Float!
  totalTokensIn: Int!
  totalTokensOut: Int!
  totalFactCheckWarnings: Int      # P1: FACT_CHECK 탐지 경고 합계
}

type AdminAiUsageSummary {
  from: DateTime!
  to: DateTime!
  totalCalls: Int!
  successCount: Int!
  failureCount: Int!
  rateLimitedCount: Int!
  successRate: Float!
  avgLatencyMs: Float!
  byFeature: [AiFeatureUsageStat!]!
}

type AiUsageLog {
  id: ID!
  userId: ID
  featureType: AiFeatureType!
  modelName: String!               # 예: "claude-haiku-5-5"
  tokensIn: Int!
  tokensOut: Int!
  latencyMs: Int!
  status: AiCallStatus!
  httpStatusCode: Int
  warningCount: Int
  errorMessage: String             # 사용자 입력 원문·PII 마스킹 완료 문자열만 저장/노출
  createdAt: DateTime!
}

type AiUsageLogConnection {
  items: [AiUsageLog!]!
  nextCursor: String
  hasNextPage: Boolean!
}

input AdminAiUsageLogFilterInput {
  from: DateTime
  to: DateTime
  featureType: AiFeatureType
  status: AiCallStatus
  userId: ID
  cursor: String
  limit: Int = 20
}

type AdminUserQuota { # ADMIN은 개인 경험·자소서·지원 데이터 열람 불가, 쿼터 메타만 허용
  id: ID!
  email: String!
  nickname: String!
  role: UserRole!
  dailyAiQuotaLimit: Int!
  dailyAiQuotaUsed: Int!
  quotaResetDate: Date!
  createdAt: DateTime!
}

type AdminUserQuotaConnection {
  items: [AdminUserQuota!]!
  nextCursor: String
  hasNextPage: Boolean!
}

type AdminReport { # P2
  id: ID!
  targetType: ReportTargetType!
  targetPostId: ID
  targetCommentId: ID
  targetOriginalTitle: String      # POST일 때 블라인드 전 원문 제목 (관리자 검토 전용)
  targetOriginalContent: String!   # 블라인드 전 원문 본문 (관리자 검토 전용)
  targetAuthorId: ID!
  reporterId: ID!
  reason: String!
  detail: String
  status: ReportStatus!
  handledBy: ID
  adminNote: String
  handledAt: DateTime
  createdAt: DateTime!
}

type AdminReportConnection { # P2
  items: [AdminReport!]!
  nextCursor: String
  hasNextPage: Boolean!
}

# ============================================================================
# 9. Root Query & Mutation
# ============================================================================

type Query {
  # --- Auth & Common ---
  me: User! @requireAuth
  tags(onlyActive: Boolean = true, axis: CompetencyAxis, targetCategory: JobRoleCategory): [Tag!]! @public

  # --- Experience & Certification ---
  experiences(filter: ExperienceFilterInput): [Experience!]! @requireUser
  experience(id: ID!): Experience! @requireUser
  certifications: [Certification!]! @requireUser # P1

  # --- Job Posting & Gap Analysis ---
  publicJobPostings(filter: PublicJobPostingFilterInput): PublicJobPostingConnection! @public
  publicJobPosting(id: ID!): PublicJobPosting! @public
  jobGapAnalysis(applicationId: ID!): JobGapAnalysis @requireUser

  # --- Cover Letter ---
  coverLetters(applicationId: ID!): [CoverLetter!]! @requireUser
  coverLetter(id: ID!): CoverLetter! @requireUser

  # --- Application, Schedule & Dashboard ---
  applications(filter: ApplicationFilterInput): [Application!]! @requireUser
  application(id: ID!): Application! @requireUser
  applicationStats: ApplicationStats! @requireUser
  schedules(filter: ScheduleFilterInput): [ApplicationSchedule!]! @requireUser
  dashboardSummary: DashboardSummary! @requireUser

  # --- Mock Interview ---
  mockInterviewSessions(applicationId: ID!): [MockInterviewSession!]! @requireUser
  mockInterviewSession(id: ID!): MockInterviewSession! @requireUser

  # --- Community (P2) ---
  posts(category: PostCategory, query: String, cursor: String, limit: Int = 20): PostConnection! @public
  post(id: ID!): Post! @public

  # --- Admin Console ---
  adminTags(axis: CompetencyAxis, isActive: Boolean): [AdminTag!]! @requireAdmin
  adminAiUsageSummary(from: DateTime!, to: DateTime!): AdminAiUsageSummary! @requireAdmin
  adminAiUsageLogs(filter: AdminAiUsageLogFilterInput): AiUsageLogConnection! @requireAdmin
  adminUsers(query: String, cursor: String, limit: Int = 20): AdminUserQuotaConnection! @requireAdmin
  adminReports(status: ReportStatus = PENDING, cursor: String, limit: Int = 20): AdminReportConnection! @requireAdmin # P2
}

type Mutation {
  # --- Auth & User (P0) ---
  updateProfile(input: UpdateProfileInput!): User! @requireUser
  grantAiConsent(version: String!): User! @requireUser
  revokeAiConsent: User! @requireUser
  withdrawAccount: Boolean! @requireUser

  # --- Experience, AI Extraction & Certification ---
  createExperience(input: CreateExperienceInput!, extractionToken: String): Experience! @requireUser
  updateExperience(id: ID!, input: UpdateExperienceInput!): Experience! @requireUser
  deleteExperience(id: ID!): Boolean! @requireUser
  chatStarInterview(input: StarInterviewChatInput!): StarInterviewChatPayload! @requireAiConsent
  extractGithubExperience(input: ExtractGithubExperienceInput!): ExtractGithubExperiencePayload! @requireAiConsent
  extractPortfolioExperience(input: ExtractPortfolioExperienceInput!): ExtractPortfolioExperiencePayload! @requireAiConsent # P2
  suggestExperienceTags(input: SuggestExperienceTagsInput!): SuggestExperienceTagsPayload! @requireAiConsent
  createCertification(input: CreateCertificationInput!): Certification! @requireUser # P1
  updateCertification(id: ID!, input: UpdateCertificationInput!): Certification! @requireUser # P1
  deleteCertification(id: ID!): Boolean! @requireUser # P1

  # --- Job Posting & Gap Analysis (P0) ---
  importPublicJobPosting(externalJobId: ID!): Application! @requireUser
  extractJobPostingUrl(url: String!): ExtractJobPostingUrlPayload! @requireUser
  parseJobPosting(rawContent: String!, sourceUrl: String): ParseJobPostingPayload! @requireAiConsent
  createJobPosting(input: CreateJobPostingInput!): Application! @requireUser
  updateJobPosting(id: ID!, input: UpdateJobPostingInput!): JobPosting! @requireUser
  deleteJobPosting(id: ID!): Boolean! @requireUser
  runJobGapAnalysis(applicationId: ID!): RunJobGapAnalysisPayload! @requireAiConsent

  # --- Cover Letter & Fact Check (P0 / P1) ---
  createCoverLetter(applicationId: ID!, input: CreateCoverLetterInput!): CoverLetter! @requireUser
  updateCoverLetter(id: ID!, input: UpdateCoverLetterInput!): CoverLetter! @requireUser
  updateCoverLetterExperiences(id: ID!, experienceIds: [ID!]!): CoverLetter! @requireUser
  deleteCoverLetter(id: ID!): Boolean! @requireUser
  generateCoverLetterDraft(id: ID!, experienceIds: [ID!]!, isFullRegeneration: Boolean!): GenerateCoverLetterDraftPayload! @requireAiConsent # 비스트리밍 폴백/테스트용 (실시간은 SSE 사용)
  runCoverLetterFactCheck(id: ID!): RunCoverLetterFactCheckPayload! @requireAiConsent # P1

  # --- Application & Schedule (P0) ---
  transitionApplicationStatus(id: ID!, toStatus: ApplicationStatus!, memo: String): Application! @requireUser
  updateApplicationNotes(id: ID!, notes: String): Application! @requireUser
  deleteApplication(id: ID!): Boolean! @requireUser
  createSchedule(applicationId: ID!, input: CreateScheduleInput!): ApplicationSchedule! @requireUser
  updateSchedule(id: ID!, input: UpdateScheduleInput!): ApplicationSchedule! @requireUser
  deleteSchedule(id: ID!): Boolean! @requireUser

  # --- Mock Interview (P0) ---
  startMockInterview(input: StartMockInterviewInput!): StartMockInterviewPayload! @requireAiConsent
  submitInterviewAnswer(sessionId: ID!, turnNumber: Int!, content: String!, inputMode: InterviewInputMode = TEXT): SubmitInterviewAnswerPayload! @requireAiConsent # 비스트리밍 폴백/테스트용 (실시간은 SSE 사용)
  retryInterviewQuestion(sessionId: ID!): MockInterviewMessage! @requireAiConsent
  finishMockInterview(sessionId: ID!): FinishMockInterviewPayload! @requireAiConsent
  abandonMockInterview(sessionId: ID!): MockInterviewSession! @requireUser
  regenerateMockInterviewReport(sessionId: ID!): FinishMockInterviewPayload! @requireAiConsent

  # --- Community (P2) ---
  createPost(input: CreatePostInput!): Post! @requireUser
  updatePost(id: ID!, input: UpdatePostInput!): Post! @requireUser
  deletePost(id: ID!): Boolean! @requireUser
  createComment(postId: ID!, content: String!): Comment! @requireUser
  updateComment(id: ID!, content: String!): Comment! @requireUser
  deleteComment(id: ID!): Boolean! @requireUser
  createReport(input: CreateReportInput!): Boolean! @requireUser

  # --- Admin Console (P0 / P2) ---
  createTag(input: CreateTagInput!): AdminTag! @requireAdmin
  updateTag(id: ID!, input: UpdateTagInput!): AdminTag! @requireAdmin
  toggleTagActive(id: ID!, isActive: Boolean!): AdminTag! @requireAdmin
  adminUpdateUserQuota(userId: ID!, dailyAiQuotaLimit: Int!): AdminUserQuota! @requireAdmin
  adminHandleReport(reportId: ID!, action: ReportHandleAction!, adminNote: String): AdminReport! @requireAdmin # P2
}
```

---

## 4. 비-GraphQL HTTP / SSE 엔드포인트 정밀 규약

### 4.1 OAuth 및 세션 토큰 Rotation (`/auth/*`)
- **OAuth 시작**: `GET /auth/{google|github}?returnTo=/jobs/123`
  - `returnTo`는 `/`로 시작하고 `//`로 시작하지 않는 내부 상대 경로만 허용(Open Redirect 차단).
- **OAuth 콜백**: `GET /auth/{google|github}/callback`
  - `oauth_accounts(provider, provider_account_id)` 조회 → 신규 시 `users` + `oauth_accounts` 생성 (`ADMIN_EMAILS` 일치 시 `role = 'ADMIN'`, 그 외 `'USER'`).
  - `refresh_tokens`에 SHA-256 해시 저장 후 `Set-Cookie: zest_rt=<rawToken>; HttpOnly; Secure; SameSite=Lax; Path=/auth; Max-Age=1209600` 발급 → 프론트 콜백/복귀 URL로 리다이렉트.
- **`POST /auth/refresh`**:
  - `zest_rt` 쿠키 SHA-256 조회 → 존재하지 않거나 만료 시 `401`.
  - **재사용 탐지**: 이미 `revoked_at IS NOT NULL`인 토큰이 제시되면 탈취로 간주하고 동일 `family_id`의 모든 토큰을 `revoked_at = now()`로 즉시 폐기 + 쿠키 삭제 + `401`.
  - 정상 시 기존 토큰 `revoked_at = now()` + 신규 토큰 레코드 발급(`replaced_by_id` 연결) + 신규 `zest_rt` 쿠키 세팅 + `{ "accessToken": "<jwt>", "expiresIn": 900 }` 반환.
- **`POST /auth/logout`**:
  - 현재 `family_id` 전체 `revoked_at = now()` 폐기 + `zest_rt` 쿠키 삭제 → `204 No Content`.

### 4.2 자소서 초안 SSE 스트리밍 (`POST /api/stream/cover-letters/:id/draft`)
- **가드 / 연결 관리**: `@requireAiConsent` + 소유권 검증 + 종료 지원 건(`APPLICATION_CLOSED`) 차단 + AI 쿼터 래퍼(`AiFeatureType = DRAFT`). NestJS Express 어댑터에서 클라이언트 연결 종료(`req.on('close')`) 감지 시 업스트림 LLM 스트림을 중단(`AbortController`)하고 미완성 본문 저장을 방지합니다.
- **Request JSON**:
  ```json
  { "experienceIds": ["uuid-1", "uuid-2"], "isFullRegeneration": false }
  ```
- **SSE 이벤트 프레임 순서**:
  1. `event: meta` — 출처 번호 매핑 확정 정보 (`isFullRegeneration: true`일 때만 `1..N` 재할당, `false`는 기존 번호 유지 + 신규만 `next_citation_number` 발급)
     ```json
     { "citations": [{ "experienceId": "uuid-1", "citationNumber": 1, "marker": "[출처: 경험1]" }] }
     ```
  2. `event: chunk` *(N회 반복)* — 실시간 생성 텍스트 델타
     ```json
     { "delta": "백엔드 아키텍처를 설계하며 " }
     ```
  3. `event: done` — DB 저장(`cover_letters.content`, `is_ai_draft = true`, `generation_count + 1`, `cover_letter_experiences`) 완료 후 최종 스냅샷
     ```json
     { "coverLetterId": "uuid", "content": "...", "nextCitationNumber": 3, "generationCount": 1, "remainingAiQuota": 29 }
     ```
  4. `event: error` *(스트리밍 중 장애 발생 시)* — 서버는 미완성 본문으로 기존 DB `content`를 덮어쓰지 않고 쿼터를 복구하며, 클라이언트는 이미 수신한 `chunk` 버퍼를 에디터에 유지
     ```json
     { "code": "AI_UPSTREAM_ERROR", "message": "초안 생성이 중단되었습니다. 수신된 내용을 편집하거나 재시도할 수 있습니다." }
     ```

### 4.3 모의면접 턴 SSE 스트리밍 (`POST /api/stream/mock-interviews/:sessionId/turn`)
- **가드 / 연결 관리**: `@requireAiConsent` + 세션 소유권(`applications.deleted_at IS NULL`) + `status === 'IN_PROGRESS'` 검증. Express 연결 종료 감지 시 업스트림 스트림 중단 및 미완료 질문 저장 방지(`CANDIDATE` 답변은 Step A에서 이미 커밋 보존).
- **Request JSON**:
  - 일반 답변 제출: `{ "turnNumber": 1, "content": "답변 내용...", "inputMode": "TEXT" }`
  - 질문 생성 실패 후 재시도 폴백: `{ "retryNextQuestion": true }` (`CANDIDATE(currentTurn)`가 이미 저장되어 있고 `INTERVIEWER(currentTurn + 1)`만 누락된 경우 중복 저장 없이 질문만 재생성)
- **처리 규칙 & SSE 이벤트 프레임**:
  - `(session_id, turn_number, 'CANDIDATE')` 중복 제출 시 즉시 HTTP `409` (`{ "code": "CONFLICT" }`).
  - **Step A**: `CANDIDATE` 메시지 INSERT 및 `current_turn = turnNumber` 커밋 (이후 AI 호출이 실패해도 사용자 답변은 영구 보존).
  - **Step B (`turnNumber === maxTurns` 마지막 턴인 경우)**: AI 쿼터 차감 없이 즉시 `event: done` 반환 (`nextInterviewerMessage: null, isMaxTurnReached: true`).
  - **Step C (`turnNumber < maxTurns`인 경우)**: AI 쿼터 차감(`MOCK_INTERVIEW_TURN`) → `event: chunk` (`{ "delta": "..." }`) 스트리밍 → 완료 시 `INTERVIEWER(turnNumber + 1)` 및 `cited_context` INSERT → `event: done`:
    ```json
    {
      "currentTurn": 1,
      "isMaxTurnReached": false,
      "candidateMessage": { "id": "uuid-c1", "turnNumber": 1, "role": "CANDIDATE" },
      "nextInterviewerMessage": {
        "id": "uuid-i2",
        "turnNumber": 2,
        "role": "INTERVIEWER",
        "content": "방금 말씀하신 캐싱 구조에서...",
        "citedContext": { "sourceType": "COVER_LETTER", "sourceId": "uuid-cl", "excerpt": "응답 속도를 개선했습니다" }
      },
      "remainingAiQuota": 28
    }
    ```

### 4.4 전형 일정 `.ics` 내보내기 (`GET /api/schedules/export.ics`, P2)
- **Query Params**: `?applicationId=<uuid>&from=<iso>&to=<iso>` *(전부 선택)*
- **필수 필터**: `WHERE s.user_id = currentUser.id AND a.deleted_at IS NULL AND s.scheduled_at IS NOT NULL` (일시 미정 일정 절대 포함 금지).
- **고정 `UID` 규약**: 각 `VEVENT`는 수정 후 재내보내기 시 외부 캘린더에서 중복 생성되지 않도록 일정 ID 기반 불변 `UID`(예: `<schedule.id>@zest`)를 유지합니다.
- **응답**: `Content-Type: text/calendar; charset=utf-8`, `Content-Disposition: attachment; filename="zest-schedules.ics"`.

### 4.5 스트림 시작 전 에러 HTTP 상태 매핑 (REST / SSE 공통)
SSE 스트림을 열기 전(가드·검증 단계)에 실패하면 일반 HTTP 응답으로 반환하며, 바디는 `{ "code": "...", "message": "..." }` 형식을 따릅니다.

| HTTP 상태 | 에러 코드 (`code`) |
| :---: | :--- |
| `400` | `VALIDATION_ERROR` |
| `401` | `UNAUTHENTICATED` |
| `403` | `FORBIDDEN`, `AI_CONSENT_REQUIRED`, `APPLICATION_CLOSED` |
| `404` | `NOT_FOUND` |
| `409` | `CONFLICT` |
| `429` | `AI_QUOTA_EXCEEDED` |
| `502` | `AI_UPSTREAM_ERROR` |

---

## 5. 공유 Zod 스키마 명세 (`packages/shared/src/ai-schemas.ts`)

DB `jsonb` 컬럼 · LLM Structured Output · GraphQL Object 타입은 아래 Zod 스키마와 **100% 동일한 필드명·타입**을 유지해야 합니다.

```typescript
import { z } from 'zod';

export const CompetencyAxisSchema = z.enum([
  'PROBLEM_ANALYSIS',
  'DOMAIN_DESIGN',
  'EXECUTION_QUALITY',
  'DATA_IMPACT',
  'COLLAB_COMM',
  'OWNERSHIP_GROWTH',
]);

export const JobRoleCategorySchema = z.enum(['DEV', 'PM', 'DESIGN', 'DATA', 'QA', 'ETC']);

// 1. experiences.tools_and_skills & source_metadata
export const ToolsAndSkillsSchema = z.array(z.string().min(1).max(50)).max(30);

export const ExperienceSourceMetadataSchema = z.object({
  githubAuthor: z.string().optional(),
  isVerifiedOwner: z.boolean().optional(),
  analyzedPrCount: z.number().int().nonnegative().optional(),
  analyzedIssueCount: z.number().int().nonnegative().optional(),
});

// 2. job_gap_analyses (radar_scores, requirement_checks, recommended_experiences)
export const RadarAxisScoreSchema = z.object({
  axis: CompetencyAxisSchema,
  requiredScore: z.number().int().min(0).max(100),
  myScore: z.number().int().min(0).max(100),
});

export const RequirementCheckSchema = z.object({
  requirementType: z.enum(['REQUIRED', 'PREFERRED']),
  requirementText: z.string().min(1),
  isMet: z.boolean(),
  evidenceSummary: z.string().min(1),
  relatedExperienceId: z.string().uuid().nullable(),
  defenseGuide: z.string().nullable(),
});

export const RecommendedExperienceItemSchema = z.object({
  experienceId: z.string().uuid(),
  matchScore: z.number().int().min(0).max(100),
  reason: z.string().min(1),
});

export const JobGapAnalysisResultSchema = z.object({
  overallFitScore: z.number().int().min(0).max(100),
  radarScores: z.array(RadarAxisScoreSchema).length(6),
  requirementChecks: z.array(RequirementCheckSchema),
  recommendedExperiences: z.array(RecommendedExperienceItemSchema),
});

// 3. cover_letter_fact_checks.warnings (P1)
export const FactCheckWarningSchema = z.object({
  targetSentence: z.string().min(1),
  warningType: z.enum([
    'UNVERIFIED_ROLE',
    'UNVERIFIED_SKILL',
    'EXAGGERATED_METRIC',
    'UNSUPPORTED_CLAIM',
  ]),
  reason: z.string().min(1),
  relatedExperienceId: z.string().uuid().nullable(),
  suggestionGuide: z.string().min(1),
});

// 4. mock_interview_sessions.context_snapshot
export const InterviewContextSnapshotSchema = z.object({
  jobPosting: z.object({
    companyName: z.string(),
    positionTitle: z.string(),
    roleCategory: JobRoleCategorySchema,
    requiredSkills: z.array(z.string()),
    mainTasks: z.array(z.string()),
    qualifications: z.array(z.string()),
    preferredQualifications: z.array(z.string()),
  }),
  gapAnalysis: z
    .object({
      overallFitScore: z.number().int().min(0).max(100),
      weakRequirements: z.array(z.string()),
    })
    .nullable(),
  coverLetters: z.array(
    z.object({
      coverLetterId: z.string().uuid(),
      questionOrder: z.number().int().min(1),
      questionText: z.string(),
      content: z.string(),
    }),
  ),
  experiences: z
    .array(
      z.object({
        experienceId: z.string().uuid(),
        title: z.string(),
        roleTitle: z.string().nullable(),
        toolsAndSkills: z.array(z.string()),
        situation: z.string(),
        task: z.string(),
        action: z.string(),
        result: z.string(),
      }),
    )
    .min(1),
});

// 5. mock_interview_messages.cited_context
export const CitedContextSchema = z.object({
  sourceType: z.enum(['COVER_LETTER', 'GAP_ANALYSIS', 'EXPERIENCE']),
  sourceId: z.string().uuid().nullable(),
  excerpt: z.string().min(1),
});

// 6. mock_interview_sessions.feedback_report
export const MockInterviewFeedbackReportSchema = z.object({
  overallComment: z.string().min(1),
  starScores: z.object({
    situation: z.number().int().min(1).max(5),
    task: z.number().int().min(1).max(5),
    action: z.number().int().min(1).max(5),
    result: z.number().int().min(1).max(5),
    overall: z.number().min(1).max(5),
  }),
  strengths: z.array(z.string()),
  improvements: z.array(z.string()),
  turnFeedbacks: z.array(
    z.object({
      turnNumber: z.number().int().min(1),
      questionSummary: z.string(),
      answerAssessment: z.string(),
      improvementTip: z.string(),
    }),
  ),
  actionItems: z.array(
    z.object({
      targetType: z.enum(['EXPERIENCE', 'COVER_LETTER']),
      targetId: z.string().uuid(),
      targetTitle: z.string(),
      suggestion: z.string(),
      deepLinkPath: z.string(),
    }),
  ),
});
```

---

## 6. 리졸버 핵심 불변 규칙 (Resolver Invariants)

1. **공통 AI 호출 파이프라인 (모든 `@requireAiConsent` 오퍼레이션 & SSE)**:
   - `todayKst = (now() AT TIME ZONE 'Asia/Seoul')::date` 기준 단일 원자적 UPDATE로 Lazy Reset 및 쿼터 차감:
     ```sql
     UPDATE users
     SET daily_ai_quota_used = CASE WHEN quota_reset_date < $todayKst THEN 1 ELSE daily_ai_quota_used + 1 END,
         quota_reset_date = $todayKst,
         updated_at = now()
     WHERE id = $userId
       AND deleted_at IS NULL
       AND (quota_reset_date < $todayKst OR daily_ai_quota_used < daily_ai_quota_limit)
     RETURNING daily_ai_quota_limit - daily_ai_quota_used AS remaining_quota, quota_reset_date;
     ```
   - `0 rows` 반환 시 `AI_QUOTA_EXCEEDED` 발생.
   - 외부 LLM 실패(429·타임아웃·Zod 검증 실패) 시 **반드시 `WHERE id = $userId AND quota_reset_date = $chargedDate AND daily_ai_quota_used > 0` 조건으로 `-1` 복구** 후 `ai_usage_logs` 기록(`error_message` 내 사용자 원문·이메일·토큰 마스킹 필수).
2. **`extractionToken` 서명 검증 (`createExperience`)**:
   - AI 추출(`chatStarInterview`, `extractGithubExperience`, `extractPortfolioExperience`) 성공 시 서버 비밀키로 서명된 단기 토큰(TTL 1시간, payload: `{ sub: userId, sourceType, sourceUrl, sourceMetadata }`) 발급.
   - `createExperience`는 `extractionToken`이 없거나 `MANUAL` 입력이면 `source_type = 'MANUAL'`, `source_metadata = NULL`로 강제하고, 서명 또는 `sub` 불일치 토큰이 전달되면 `VALIDATION_ERROR` 반환.
3. **지원 상태 단방향 전이 매트릭스 (`transitionApplicationStatus`)**:
   - 진행 순서 가중치: `INTERESTED(1) < APPLIED(2) < DOC_PASSED(3) < INTERVIEW(4)`.
   - 허용 전이:
     - 현재 상태가 `ACCEPTED` / `REJECTED` / `WITHDRAWN`이면 모든 전이·편집을 `APPLICATION_CLOSED`로 차단.
     - 진행 단계 간 전이는 `order(toStatus) > order(fromStatus)`인 정방향 전이만 허용(역행 및 동일 상태 전이는 `INVALID_STATE_TRANSITION`).
     - 종료 전이: `WITHDRAWN`은 모든 진행 단계(`1..4`)에서 허용, `REJECTED`는 `APPLIED` 이상(`2..4`)에서 허용, `ACCEPTED`는 `DOC_PASSED` 이상(`3..4`)에서 허용.
   - `APPLIED` 이상 최초 진입 시 `applied_at = COALESCE(applied_at, now())`, 종료 3상태 진입 시 `closed_at = now()` 설정 + `application_status_histories` INSERT.
4. **자소서 출처 번호 단조 증가 (`updateCoverLetterExperiences` / `generateCoverLetterDraft`)**:
   - 부분 추가 시 기존 `(cover_letter_id, experience_id)`의 `citation_number`는 절대 변경하지 않으며, 신규 경험만 `UPDATE cover_letters SET next_citation_number = next_citation_number + $newCount WHERE id = $id RETURNING next_citation_number`로 원자적 번호 할당.
   - `isFullRegeneration = true`일 때만 `cover_letter_experiences`를 `1..N`으로 재구성하고 `next_citation_number = N + 1`로 재설정. 재번호는 기존 출처 매핑을 `DELETE`한 뒤 `1..N`으로 `INSERT`하며, `UPDATE`로 재번호하지 않습니다.
   - **문항 순서 변경 (`updateCoverLetter.questionOrder`)**: `UNIQUE(application_id, question_order)` 충돌을 피하기 위해 한 트랜잭션에서 대상 문항들을 임시값으로 1차 `UPDATE`한 뒤 최종값으로 2차 `UPDATE`합니다. 임시값은 `CHECK (question_order >= 1)`을 지키도록 양수 오프셋(예: 현재 최대값 + 1000)을 사용합니다.
5. **갭 분석 Stale 해시 (`analysis_input_hash`)**:
   - `SHA-256(JSON.stringify({ experiences: sortedActiveExpIdUpdatedAt, expTags: sortedUserExpTagIdAxis, certifications: sortedCertIdUpdatedAt, jobPostingUpdatedAt }))`.
   - `updateExperience`에서 태그만 바뀌어도 `experiences.updated_at = now()`를 함께 갱신해 `isStale: true`가 즉시 반영되도록 보장.
6. **Soft Delete 유령 데이터 차단 & 커뮤니티 서버 마스킹**:
   - `schedules`, `dashboardSummary`, `.ics`, `mockInterviewSessions`, `mockInterviewSession` 조회는 모두 `INNER JOIN applications a ON ... AND a.deleted_at IS NULL` 필수.
   - `deleteJobPosting` / `deleteApplication`은 `job_postings`와 1:1 연결된 `applications`를 한 트랜잭션에서 함께 Soft Delete합니다.
   - P2 커뮤니티의 일반 조회(`posts`, `post`)는 `author_id`를 절대 직렬화하지 않으며, `visibility = 'HIDDEN'` 또는 댓글 `deleted_at IS NOT NULL`일 때 DB 원문 대신 마스킹 문자열을 반환.
7. **SSRF 방어 (`extractJobPostingUrl`)**:
   - `http:`/`https:` 외 스킴 차단 → 호스트 DNS 해석 IP 전수 검사(`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.169.254/32`, `0.0.0.0/8`, `::1`, `fc00::/7`, `fe80::/10` 차단) → 리다이렉트 자동 추적 비활성(`redirect: 'manual'`) 후 매 홉마다 동일 DNS/IP 재검증(최대 3홉).
8. **N+1 방지 (`DataLoader`) & 멱등 저장**:
   - `experiences.tags`, `applications.schedules`, `coverLetters.citedExperiences` 등 목록 조회 내 연관 필드 Resolver에는 요청 단위 `DataLoader`를 적용합니다.
   - `importPublicJobPosting` 등 지원 건·서류 마감 일정 생성 트랜잭션은 동일 요청 재전송 시에도 지원 건과 `DOC_DEADLINE` 일정이 중복 생성되지 않도록 고유 제약·트랜잭션으로 멱등성을 보장합니다.
