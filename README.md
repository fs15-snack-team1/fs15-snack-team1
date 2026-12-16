# fs15-zest-team1

## 요구 사항
- Node.js 24+, pnpm
- Docker Desktop (실행 중이어야 함)

## 시작하기
```bash
pnpm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
# apps/api/.env 의 JWT_ACCESS_SECRET 을 아래 값으로 교체
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
docker compose up -d
pnpm --filter api db:migrate
pnpm dev
```
- web: http://localhost:3000
- api: http://localhost:4000
- DB 보기: `pnpm --filter api db:studio`