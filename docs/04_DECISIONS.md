# Zest 미결 항목 백로그 (Open Items)

> **SSOT 운영 규칙**  
> 이미 확정된 모든 설계·정책 결정은 [`docs/01_SPEC.md`](./01_SPEC.md), [`docs/02_ERD.md`](./02_ERD.md), [`docs/03_API_CONTRACT.md`](./03_API_CONTRACT.md)에 직접 반영되어 있으므로 본 문서에 중복 기록하지 않습니다.  
> 이 문서는 **구현 중 확정이 필요한 세부 임계값·시드 목록만 임시 관리**하며, 팀 합의가 끝나는 즉시 우측 `반영 대상 SSOT` 문서에 값을 기입하고 이 표에서 삭제합니다.

---

## 현재 미결 항목 (`OPEN-01` ~ `OPEN-06`)

| ID | 결정 시점 | 항목 | 결정할 세부 내용 (후보 기준) | 반영 대상 SSOT |
| :--- | :---: | :--- | :--- | :--- |
| `OPEN-01` | EXP 구현 전 | AI STAR 인터뷰 질문 상한 | 최대 후속 질문 턴 수(후보: `4턴`) 및 상한 도달 시 즉시 초안 생성 / 직접 작성 전환 규칙 | `docs/01_SPEC.md` (4.2)<br>`docs/03_API_CONTRACT.md` (3.2) |
| `OPEN-02` | 태그 시드 전 | 초기 표준 역량 태그 시드 & 추천 수 | 6대 역량 축별 초기 태그 목록(후보: 축당 3~4개, 총 18~24개) 및 경험당 AI 최대 추천 개수(후보: `4개`) | `docs/01_SPEC.md` (4.2)<br>`apps/api/src/db/seed` |
| `OPEN-03` | JOB 구현 전 | 공고 URL 추출 타임아웃 & 길이 상한 | 외부 공고 요청 타임아웃(후보: `5초`) 및 파싱 입력 본문 최대 글자 수 | `docs/01_SPEC.md` (4.3)<br>`docs/03_API_CONTRACT.md` (2.2) |
| `OPEN-04` | EXP 구현 전 | GitHub PR·이슈 수집 상한 & 인증 토큰 | 레포당 PR·이슈 최대 수집 건수(후보: 최근 각 `15건`) 및 서버 GitHub API 토큰 Rate Limit 운영 방식 | `docs/01_SPEC.md` (4.2)<br>`docs/03_API_CONTRACT.md` (3.2) |
| `OPEN-05` | GAP·INT 구현 전 | 갭 분석 6축 점수 · 면접 STAR 채점 프롬프트 | 갭 분석 6축 `0~100` 산출 프롬프트 기준 및 면접 피드백 STAR `1~5점` 세부 루브릭 | `docs/01_SPEC.md` (4.3·4.6)<br>`docs/03_API_CONTRACT.md` (3.6) |
| `OPEN-06` | 배포·CI 구성 전 | AWS 세부 배포·CI 인프라 및 공공 API 최종 공급처 | **확정**: AWS, 중간발표(2027-01-06)까지 EC2 + Docker Compose, DB는 RDS PostgreSQL 18.3, CI는 GitHub Actions / **미정**: 중간발표 이후 ECS Fargate 이전 여부, ECR 사용 여부, 공공 채용 API 최종 공급처 | `AGENTS.md` (1장)<br>배포/인프라 설정 |
