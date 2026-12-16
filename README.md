# fs15-zest-team1

## 요구 사항
- Node.js 22+, pnpm
- Docker Desktop (실행 중이어야 함)

## 시작하기
```bash
pnpm install
cp apps/api/.env.example apps/api/.env
docker compose up -d
pnpm --filter api db:push
pnpm dev
```
- web: http://localhost:3000
- api: http://localhost:4000
- DB 보기: `pnpm --filter api db:studio`