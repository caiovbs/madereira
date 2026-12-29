# Segurança

> Retrato do código em 29/12/2026. Projeto de estudo: roda só na máquina do desenvolvedor, sem usuários nem dados reais. O deploy na AWS é um plano ([deploy-aws.md](deploy-aws.md)).
> Descreve o que **existe**. As escolhas do projeto estão em [Decisões](#decisões).

## O que proteger

| Ativo | Onde está |
|---|---|
| Dados pessoais: nome, telefone, endereço e documento (CPF/CNPJ) de clientes; nome e telefone de funcionários | tabelas `cliente` e `funcionario`, sem criptografia de coluna |
| Integridade de estoque e caixa | `produto`, `movimento_estoque`, `lancamento_financeiro` |
| Senha do banco | `backend/.env` e `deploy/.env`, ambos fora do git |

## Por onde se entra

| Entrada | Desenvolvimento | Stack de produção (`deploy/`) |
|---|---|---|
| Web | Vite na porta 5173 | Caddy, HTTP, única porta publicada (`WEB_PORT`, padrão 80) |
| API | porta 3000, em todas as interfaces (`0.0.0.0`) | só pelo proxy `/api/*` |
| Swagger (`/docs`) | aberto | alcançável por `/api/docs` |
| Postgres | porta 5432 só em `127.0.0.1`, com senha pública no repo | sem porta publicada |

A API também faz chamadas de saída: ver [Dados que saem](#dados-que-saem).

## Threat model

| # | Ameaça | Hoje | Situação |
|---|---|---|---|
| 1 | Alguém com acesso à rede lê ou altera qualquer dado | **Nenhuma autenticação:** não há guard, login nem sessão. O RNF-S1 prevê um login único | **Aberto**, a resolver antes do deploy (decisão 2) |
| 2 | Uma página maliciosa aberta no navegador chama a API local | O CORS só libera as origens de `CORS_ORIGINS` (padrão `http://localhost:5173`; nenhuma na stack de produção), então outra origem não lê respostas nem envia JSON. Um formulário HTML simples ainda consegue gravar: a API aceita `application/x-www-form-urlencoded` e não confere a origem | Mitigado em parte |
| 3 | Interceptação do tráfego | HTTP puro. O plano de deploy limita as portas 22 e 80 ao IP do usuário, o que reduz quem acessa, mas não cifra | Aceito por enquanto (decisão 3) |
| 4 | Erro interno revela detalhes | Em erro 500, `AllExceptionsFilter` devolve só uma mensagem genérica; o detalhe fica no log | Mitigado |
| 5 | Banco de dev acessado pela rede local | `docker-compose.yml` publica a 5432 só em `127.0.0.1`. Containers criados antes disso precisam ser recriados | Mitigado |
| 6 | Excesso de requisições, inclusive nos serviços gratuitos de mapas | Sem rate limit. Só o Nominatim tem intervalo mínimo entre chamadas | **Aberto** |
| 7 | Dependência vulnerável | O CI não roda `npm audit`. Em 29/12/2026, `npm audit --omit=dev` dava 0 alertas no frontend e 10 no backend, que só saem com versão major (`@fastify/static` 10 e Prisma). Nenhum parece explorável aqui | Mitigado em parte |
| 8 | SQL injection | Acesso pelo Prisma; os dois `$queryRaw` usam template parametrizado | Mitigado |
| 9 | Entrada inválida ou campos extras | `ValidationPipe` global com `whitelist`; limites de valor nos DTOs | Mitigado |
| 10 | XSS | React escapa o texto; não há `dangerouslySetInnerHTML`. Sem Content-Security-Policy | Mitigado em parte |
| 11 | Requisições simultâneas corrompem estoque ou caixa | Troca de status e baixa condicionais na mesma transação ([concorrencia.md](concorrencia.md)), cobertas pelo smoke test | Mitigado |
| 12 | Fuga do container da API | Roda como usuário `node`, sem o CLI do Prisma na imagem. O Caddy usa o usuário padrão da imagem | Mitigado em parte |
| 13 | Segredo publicado no repositório, que é público | `.env` no `.gitignore` e no `.dockerignore` do backend; o Compose de produção não sobe sem `DB_PASSWORD`. Sem varredura de segredos no CI | Mitigado em parte |

## Dados que saem

A Rota do dia envia, por padrão, para serviços públicos e gratuitos:

- **Nominatim e Photon:** o texto do endereço da entrega, sem nome, telefone ou documento.
- **OSRM:** as coordenadas da madeireira e das paradas.
- **Tiles do OpenStreetMap:** o navegador pede as imagens da área mostrada no mapa.

Os três primeiros podem apontar para servidores próprios ou para o mock (`NOMINATIM_URL`, `PHOTON_URL`, `OSRM_URL`). O smoke test usa o mock no CI e na skill `verify`.

## Ao mudar código

Práticas que o código já segue e que devem ser mantidas:

- Segredo só em `.env`. Os `.env.example` levam apenas valores de exemplo.
- Todo corpo de requisição passa por um DTO com `class-validator`, com limite máximo nos números.
- SQL cru só com `$queryRaw` em template, nunca com string concatenada ou `$queryRawUnsafe`.
- Mudança de status, estoque ou caixa confere e grava na mesma transação.
- Na stack de produção, só o `web` publica porta.

## Decisões

Tomadas em 29/12/2026:

1. **Só dados fictícios neste primeiro momento**, em qualquer ambiente, inclusive na AWS. Antes de usar dados reais, é preciso ter login e HTTPS.
2. **O login (RNF-S1) entra antes do deploy na AWS.**
3. **HTTP é aceito enquanto o acesso for só pelo IP do usuário**, no security group. É uma exceção ao RNF-A3 e acaba se o acesso for aberto ou se entrarem dados reais.
