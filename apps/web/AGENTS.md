<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Zest 프론트엔드 규칙

> 상위 프로젝트 규칙과 SSOT 문서는 루트 [`AGENTS.md`](../../AGENTS.md)를 따릅니다.

- **Next.js 16 설정**: `next.config.ts`에 `cacheComponents: true`와 `partialPrefetching: true`가 활성화되어 있습니다. 서버 컴포넌트에서 동적 데이터에 접근할 때 `<Suspense>` 경계 규칙을 준수합니다.
- **스타일링**: Tailwind CSS v4 CSS-first 방식을 사용합니다(`tailwind.config.js` 없음). 디자인 토큰은 `src/app/globals.css`의 `@theme inline`에서 관리합니다.
- **GraphQL 클라이언트 · 타입**: `src/lib/urql.tsx`의 `urql`을 사용하며, GraphQL 응답 타입은 수동 선언하지 말고 `pnpm --filter web codegen`으로 생성된 `src/gql/` 산출물만 사용합니다.
- **공통 UI**: `packages/ui`는 예정 상태(미생성)이므로 생성 전까지 공통 컴포넌트는 `src/components/`에 둡니다.
