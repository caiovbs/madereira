---
name: verify
description: Verifica uma mudança no madereira rodando o app de verdade, em ambiente descartável, e tentando quebrá-lo. Use antes de dar por pronta qualquer mudança em backend, frontend, migrations, Dockerfiles ou Compose; não para mudanças só de docs.
---

Rode tudo da raiz do repo, no Bash (Git Bash no Windows), com o Docker ligado.
Nunca use o banco de dev (`madeireira-db`, porta 5432): o smoke grava dados que a
API não apaga. Nada aqui fala com a AWS.

## 1. Rápido: sempre

```bash
bash .claude/skills/verify/quick.sh
```

Repete os jobs Backend e Frontend do CI. Se acusar porta em uso, peça ao usuário
para parar o processo; não o encerre.

## 2. Completo: se mudou Docker, `deploy/`, dependências, Node ou banco

Sobe as imagens de produção em http://localhost:8088:

```bash
bash .claude/skills/verify/full.sh up      # build, seed e smoke via Caddy
bash .claude/skills/verify/full.sh logs    # se algo falhar, antes do down
bash .claude/skills/verify/full.sh down    # sempre, ao terminar
```

## 3. Telas: só se o projeto já estiver rodando

Veja se a stack acima (porta 8088) ou o front de dev do usuário (porta 5173)
responde. Se nenhum responder, não suba nada só para isso: relate as telas como não
verificadas. No front de dev, só olhe; não grave dados.

Abra no navegador as telas afetadas (rotas em `frontend/src/routes.tsx`): dados na
tela, sem erro no console nem nas chamadas à API, e recarregar a rota não dá 404. O
fundo do mapa vem da internet. Na stack da porta 8088, entre com `admin` /
`madeireira`; no front de dev, peça ao usuário para entrar.

## 4. Tente quebrar o que mudou

Só na stack descartável do passo 2 (suba-a se a mudança mexe em regra de negócio),
nunca no banco de dev: a mesma ação duas vezes ao mesmo tempo, quantidade acima do
estoque, valores zerados, negativos ou enormes.

## 5. Relate

O que rodou e o que apareceu, com o placar do smoke; o que não foi verificado e por
quê. Se falhou, mostre o erro. Não afrouxe o smoke nem pule etapa para passar.
