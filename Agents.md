# Repository Guidelines

## Economia de contexto e validação em segundo plano

- Salvo instrução explícita do usuário, esta regra vale para qualquer modelo principal, inclusive Astra e Sol. O principal decide, implementa, revisa os achados e integra as correções.
- Quando houver validação, delegue em segundo plano a **Luna com esforço xhigh** a execução de testes, lint, typecheck, build, export, E2E, capturas e comparação visual. Confirme a disponibilidade do modelo antes de delegar. Reutilize uma Luna por padrão. Use outra apenas para trabalho independente. A Luna encarregada executa diretamente, sem redelegar.
- Envie um resumo curto com escopo, caminhos, restrições, comandos e critérios de aceite. Evite copiar o histórico. Use dados fictícios e serviços locais isolados. Guarde artefatos e logs fora do Git em `.local/`. Retorne comandos, resultados, falhas acionáveis e caminhos das evidências.
- Continue o trabalho independente enquanto a validação roda. Evite repetir comandos ou ler logs inteiros. Após uma correção, peça à mesma Luna para repetir apenas o que foi afetado. Preserve as verificações obrigatórias e informe o que ficou sem validar.
- Se Luna xhigh ou a delegação estiver indisponível, avise e prossiga com o trabalho independente. Peça autorização antes de transferir a execução para outro modelo ou consumir o principal com essas rotinas.

## Project Mission & AI/Human Handoff

This repository is evolving from a public law-office website into a private, mobile-first legal productivity app. After an interruption, read `docs/ai/CURRENT_STATE.md` first; before product or architecture changes, read `docs/PLANO_EXECUCAO_MARCIA.md` and the relevant document linked there. The master plan is canonical for decisions, research and open work; the AI checkpoint is a short navigation aid. Update both when a milestone changes.

- Product north star: make Márcia's frequent legal-office tasks easy, fast, trustworthy and accessible. Validate screen order and language with Márcia.
- Current website is public marketing only. Do not put private clients, cases, court documents, credentials, finance or production data in the static site.
- The two supplied ZIPs contain sensitive legal/personal information. Never copy their contents into the repo, synthetic fixtures, prompts, screenshots, tests, logs or agent outputs. Use fabricated data only.
- All integrations and AI answers need traceable sources, timestamps, permissions and explicit error states. AI can propose; a lawyer confirms deadlines, legal conclusions, signatures and external publication.
- Every change to a feature that is exposed through MCP must preserve or update its MCP behavior too: tools, input/output contracts, scopes, authorization, confirmation rules, errors and tests. If the feature is intentionally unavailable through MCP, document that boundary. REST and MCP must reuse the same domain rules; never create a bypass around the app's tenant checks or role permissions.
- Research citations belong in `docs/plano/02_PESQUISA_EVIDENCIAS.md`, with direct source links, access date, supported claim and limitation. Recheck terms/API coverage before implementation.
- Keep root instructions short and stable in `Agents.md`. Path-specific rules belong in nested `AGENTS.md` files. Each `CLAUDE.md` imports the instructions for its directory so the tools share one source.
- For parallel work, assign non-overlapping folders and bounded outcomes. The primary agent reviews changes, resolves conflicts and owns integration.

## Project Structure & Module Organization

This repository is a pnpm TypeScript monorepo. The root `src/` and `dist/` are the existing public Vite/React marketing site; it remains separately deployed to the institutional Cloudflare Worker and must never receive authenticated client/case data or secrets. `apps/mobile/` is the private Expo/React Native web + Android + iOS app. `apps/api/` is the Cloudflare Worker/D1 backend. `packages/contracts/` contains shared Zod contracts. Plans and research live in `docs/`. Use the nested `AGENTS.md` before changing a package.

## Build, Test, and Development Commands

Use `.node-version`, the root `package.json` `packageManager`, `pnpm-lock.yaml`, and Expo's SDK compatibility matrix.

- `pnpm install --frozen-lockfile` installs the exact locked dependency set.
- `pnpm dev` starts Vite with hot reload on port 3000.
- `pnpm build` creates the production bundle in `dist/`.
- `pnpm preview` serves the public site build locally.
- `pnpm lint` and `pnpm test` validate the root public site.
- `pnpm --filter @marcia/contracts typecheck`, `pnpm --filter @marcia/api typecheck`/`build`, and `pnpm --filter @marcia/mobile typecheck`/`lint`/`export:web` validate product packages.
- API/mobile local auth and data setup are documented in their package READMEs. `.github/workflows/ci.yml` checks packages; institutional publication remains separate.

## Coding Style & Naming Conventions

Follow the existing two-space indentation, double quotes, semicolons, and trailing commas. Use PascalCase for React component files and exports (`PracticeAreas.tsx`), `use-` prefixed kebab-case for hooks (`use-mobile.tsx`), and camelCase for variables and helpers. Prefer the `@/` alias for imports from `src`. Compose styling with Tailwind utilities and existing design tokens in `src/index.css` and `tailwind.config.ts`; reuse `src/components/ui` primitives before adding new controls. Run `pnpm lint` before submitting changes.

## Testing Guidelines

Vitest runs in jsdom with Testing Library matchers configured by `src/test/setup.ts`. Name tests `*.test.ts(x)` or `*.spec.ts(x)` anywhere under `src`. Add focused tests for new behavior, especially routing, interactions, and conditional rendering. No coverage threshold is configured, so prioritize meaningful assertions over snapshots or coverage-only tests.

## Commit & Pull Request Guidelines

Recent history uses short imperative summaries, sometimes with Conventional Commit prefixes such as `fix:` and `ci:`. Prefer `type: concise description` (for example, `fix: preserve route on page refresh`) and keep each commit focused. Pull requests should explain the user-visible change, list verification commands, link relevant issues, and include before/after screenshots for visual work. For code changes, run the appropriate checks before requesting review and report exact commands/results; never claim a test ran if it did not. The planned CI/E2E gates are in `docs/plano/04_SEGURANCA_CI_TESTES_OPERACAO.md`.

## Versionamento e publicação

- Não publique alterações diretamente de uma árvore de trabalho sem commit. Antes de cada publicação, confira branch e `git status`, conclua a revisão e as validações previstas, crie um commit descritivo e envie-o (`push`) para a branch remota correspondente.
- Publique a partir do commit enviado e confirme o SHA remoto e o resultado da CI. Se a publicação falhar, registre o estado e a causa antes de tentar novamente.
- Para alterações locais ainda em andamento, não faça `push` nem publicação sem pedido explícito; mantenha-as identificáveis por commits pequenos e coerentes.

## Design System & UX (app `apps/mobile`)

- Em fluxos de negócio, procure inconsistências também nas telas equivalentes. Tarefas e compromissos compartilham a busca de vínculo. Mostre sugestões após digitação e exija seleção explícita. Prefira busca por texto para listas extensas e controles compactos para poucas escolhas fixas.
- Mantenha credenciais, agendamentos automáticos e diagnósticos em Configurações. Nas telas de trabalho, exponha só a ação necessária, seu resultado e como resolver falhas. Consulte as integrações sob demanda.
- Use the [Clearpath review](docs/plano/12_REESTRUTURACAO_VISUAL_LOVABLE.md) and its screen captures for the app's composition, spacing, controls, navigation and motion. Use the public institutional site for the office's official logo, wine/gold/cream palette and editorial identity. Preserve existing app flows and backend behavior when porting a reference interaction.
- Every UI change must record the Clearpath/Lovable screen and comparable desktop/mobile evidence. Apply the institutional identity through app tokens and assets. Follow the execution and acceptance checklist in plan 12.
- Tokens live only in `apps/mobile/src/theme.ts` (`colors`, `styles`); screens must not hardcode colors, radii or shadows — add a token instead. Why: one source keeps the marsala/gold identity consistent with the public site.
- Surfaces: cream canvas, white cards (1px line border, radius 16, soft shadow); controls use 1–1.5px borders, radius 10; focus shows a 2px gold-dark border. Why: heavy borders read as unfinished admin UI.
- Hierarchy: one primary wine action per app header, with gold for focus, selected navigation and official-source actions. Use serif for headings and dashboard figures, sans for controls and content.
- Touch targets ≥48pt, WCAG 2.2 AA contrast, labels/hints in Portuguese, explicit loading/empty/error/success states, drafts never lost silently. Why: accessibility and trust.
- Guided tour must never block work: masks are pointer-transparent and every step offers "Experimentar agora", which hides the mask and leaves a resume chip. Why: users must be able to fill the highlighted field.
- Court/DJEN data always shows source and check time and never implies a confirmed deadline. Why: legal safety.
