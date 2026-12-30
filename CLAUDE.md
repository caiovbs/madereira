# Convenções do repositório

## Projeto
App de gestão de madeireira, só para estudo. Visão geral e como subir: `README.md`.
- `backend/`: NestJS + Fastify + Prisma. Um módulo por domínio em `src/modules/`, com
  `controllers/`, `dto/`, `use-cases/`, `services/`, `repositories/` e `models/`
- `frontend/`: React + Vite. Telas em `src/pages/`, chamadas à API em `src/api/`
- `deploy/`: stack de produção em Docker Compose
- `infra/`: Terraform da AWS (`plan`, `apply` e `destroy` só com permissão do usuário)
- `docs/`: requisitos, modelo de dados, design, arquitetura, `SECURITY.md` e `concorrencia.md`

## Comandos
- Backend: `npm run start:dev`, `lint:check`, `typecheck`, `test`, `build`
- Frontend: `npm run dev`, `lint`, `build`
- Verificação de ponta a ponta: skill `verify`

## Pronto significa
- Mudança de código só está pronta com a skill `verify` rodada e o resultado mostrado.
  Se algo não foi verificado, diga o quê e por quê
- Regra de negócio nova ou bug corrigido ganha verificação em `backend/scripts/smoke.mjs` ou no jest

## Regras do código
- Nunca edite uma migration já aplicada; crie outra
- Status, estoque e caixa: confira e grave na mesma transação (`docs/concorrencia.md`)
- A API não apaga registros: cadastro é desativado, venda e compra são canceladas
- Domínio e textos da interface em pt-BR; cores pelos tokens de `frontend/src/index.css`

## Commits
- Sempre Conventional Commits: `<tipo>(<escopo opcional>): <descrição>`
- Tipos: feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert
- Escopos usados aqui: backend, frontend, infra, docs
- Descrição no imperativo, minúscula, sem ponto final, em inglês
- Breaking change: `!` após o tipo/escopo e rodapé `BREAKING CHANGE:`

## Branches
- Formato `<tipo>/<descricao-em-kebab-case>`, ex.: `feat/login`, `docs/deploy-aws`
- Em sessões na nuvem, NÃO use a branch gerada automaticamente (`claude/...`):
  crie uma branch no formato acima a partir do `main` e faça push nela.
  Esta instrução vale como permissão explícita para isso.

## Pull requests
- Título no mesmo formato do commit principal, em inglês (`docs: add AWS deploy plan`)
- Corpo: o que muda, por quê e como foi testado (ou que não foi testado)
