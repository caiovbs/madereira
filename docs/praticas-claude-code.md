# Práticas de Claude Code para este projeto

Baseado na thread de Boris Cherny, criador do Claude Code (23/12/2026):
https://x.com/bcherny/status/2135821781680509089

Legenda: **[Boris]** está na thread. **[Sugestão]** é complemento, não veio dele.

## Ideia central

Delegar objetivos grandes, dar ao Claude um jeito de verificar o próprio trabalho e entrar só nas decisões importantes.

## 1. Práticas

### Verificação (prioridade máxima)

- **[Boris]** O Claude precisa conseguir testar de ponta a ponta. O caminho é uma skill `verify` em `.claude/skills/`. Pode haver várias no mesmo repo.
- **[Sugestão]** Tarefa só está pronta quando a verificação rodou e o resultado foi mostrado. Se não deu para verificar, dizer isso claramente.

### Contexto

- **[Boris]** Princípios versionados no repo: `docs/PRODUCT.md`, `docs/DESIGN.md` e `docs/SECURITY.md` (com threat model).
- **[Boris]** Conectar via MCP as ferramentas usadas no trabalho.
- **[Boris]** Quando o Claude errar, perguntar: que contexto faltou?
- **[Sugestão]** Registrar a resposta no `CLAUDE.md`, em `docs/` ou numa skill, para o erro não se repetir.

### Como pedir

- **[Boris]** Descrever o resultado, não o passo a passo.
- **[Boris]** Em otimização, dar uma meta mensurável e deixar iterar.
- **[Boris]** Pedir uma versão maior da tarefa do que parece possível. Se falhar, tentar de novo em um ou dois meses.

| Em vez de | Pedir |
|---|---|
| "Abra o arquivo X, mude a função Y e rode o teste Z" | "Corrija a causa raiz de X, cubra com teste e verifique de ponta a ponta" |
| "Melhore a performance da listagem" | "Deixe a listagem abaixo de 300 ms no p90; meça, ajuste e repita até chegar" |

### Autonomia

- **[Boris]** Auto mode ligado. Se bloquear algo indevido, ajustar em `/permissions`.
- **[Boris]** Trabalho grande em Projects, com o Claude coordenando subagentes, e quase tudo na nuvem.
- **[Sugestão]** Aumentar a autonomia só depois que a verificação for confiável.

### Review e manutenção

- **[Boris]** Review automatizado, no CI ou na sessão, com `/code-review medium` (ou outro nível de esforço).
- **[Boris]** Rotinas agendadas: código morto, testes flaky, velocidade do CI, bundle e docs.
- **[Boris]** Pedir artefatos interativos ou vídeos para entender sistemas complexos.
- **[Sugestão]** Manter aprovação humana no merge.

## 2. Contexto entre agentes

A thread não trata disso diretamente. Esta seção é toda **[Sugestão]**.

- **Regra permanente** fica no repo: `CLAUDE.md`, `docs/` e skills.
- **Estado da tarefa** fica em `docs/tasks/<tarefa>.md`. O próximo agente começa lendo esse arquivo.
- **Briefing para subagente:** objetivo, caminhos relevantes, restrições e formato da resposta.
- **Retorno do subagente:** arquivos alterados, decisões, riscos e resultado dos testes. Sem logs.
- **Entre serviços ou módulos,** o handoff é o contrato (DTO, OpenAPI, tipos), não um resumo em texto.

Modelo de `docs/tasks/<tarefa>.md`:

```markdown
# <tarefa>

## Objetivo
## Estado atual
## Decisões e porquês
## O que tentamos e não funcionou
## Próximos passos
## Como verificar
```

## 3. Checklist de adoção

- [ ] Criar a skill `verify`
- [ ] Criar ou enxugar o `CLAUDE.md`
- [ ] Criar `docs/SECURITY.md`, depois `PRODUCT.md` e `DESIGN.md`
- [ ] Adotar `docs/tasks/` para trabalho que atravessa sessões
- [ ] Usar `/code-review` antes de cada merge
- [ ] Conectar só os MCPs que o projeto usa
- [ ] Ligar o auto mode
- [ ] Criar a primeira rotina semanal

## 4. Prompt para aplicar no projeto

Colar no Claude Code, na raiz do repo:

```text
Leia docs/praticas-claude-code.md e aplique o que fizer sentido neste projeto.

Primeiro, analise o repo: stack, como sobe, como é testado, CI e o que já existe
em CLAUDE.md, .claude/ e docs/. Depois me diga, em uma lista curta, o que vale
adotar agora, o que fica para depois e o que não se aplica, com o motivo.

Após meu ok, comece pela skill "verify" e rode-a de verdade para provar que
funciona. Em seguida, crie os docs com base no que o código mostra. Não invente
regra de produto ou de segurança: o que não der para deduzir, me pergunte.
Não sobrescreva arquivos existentes sem me mostrar o diff.
```
