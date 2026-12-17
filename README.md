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
