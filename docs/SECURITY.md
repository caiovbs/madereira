# Segurança

> Retrato do código em 29/12/2026. Projeto de estudo: roda só na máquina do desenvolvedor, sem usuários nem dados reais. O deploy na AWS é um plano ([deploy-aws.md](deploy-aws.md)).
> Descreve o que **existe**. As escolhas do projeto estão em [Decisões](#decisões).

## O que proteger

| Ativo | Onde está |
|---|---|
| Dados pessoais: nome, telefone, endereço e documento (CPF/CNPJ) de clientes; nome e telefone de funcionários | tabelas `cliente` e `funcionario`, sem criptografia de coluna |
| Integridade de estoque e caixa | `produto`, `movimento_estoque`, `lancamento_financeiro` |
| Senha do banco, hash da senha do login e `JWT_SECRET` | `backend/.env` e `deploy/.env`, ambos fora do git |

## Por onde se entra

| Entrada | Desenvolvimento | Stack de produção (`deploy/`) |
|---|---|---|
| Web | Vite na porta 5173 | Nginx, HTTP, única porta publicada (`WEB_PORT`, padrão 80) |
| API | porta 3000, só nesta máquina (`HOST` abre para a rede) | só pelo proxy `/api/*` |
| Swagger (`/docs`) | aberto | desligado (`NODE_ENV=production`) |
| Postgres | porta 5432 só em `127.0.0.1`, com senha pública no repo | sem porta publicada |

A API também faz chamadas de saída: ver [Dados que saem](#dados-que-saem).

## Threat model

| # | Ameaça | Hoje | Situação |
|---|---|---|---|
| 1 | Alguém com acesso à rede lê ou altera qualquer dado | Login único: toda rota exige token, exceto `POST /auth/login` e `GET /health` (e o Swagger em desenvolvimento). Um teste percorre todas as rotas dos módulos para garantir isso. O login público do `.env.example` é recusado em produção e, em desenvolvimento, a API só escuta nesta máquina | Mitigado |
| 2 | Uma página maliciosa aberta no navegador chama a API local | O token vai no cabeçalho `Authorization`, que outra origem não consegue ler nem enviar: o navegador barra no preflight. O CORS só libera as origens de `CORS_ORIGINS` (padrão `http://localhost:5173`; nenhuma na stack de produção), e a API recusa corpo que não seja JSON | Mitigado |
| 3 | Interceptação do tráfego | HTTP puro. O Terraform abre só a porta 80 e só para o IP do usuário, o que reduz quem acessa, mas não cifra: a senha e o token passam legíveis | Aceito por enquanto (decisão 3) |
| 4 | Erro interno revela detalhes | Em erro 500, `AllExceptionsFilter` devolve só uma mensagem genérica; o detalhe fica no log | Mitigado |
| 5 | Banco de dev acessado pela rede local | `docker-compose.yml` publica a 5432 só em `127.0.0.1`. Containers criados antes disso precisam ser recriados | Mitigado |
| 6 | Excesso de requisições: tentativa de senha em massa ou abuso dos serviços gratuitos de mapas | Login limitado a 5 tentativas por minuto e Rota do dia a 30, com contagem em memória, que zera ao reiniciar a API. É por IP em desenvolvimento e um limite só para todos em produção (ver [Login](#login)). As outras rotas não têm limite, mas exigem login | Mitigado em parte |
| 7 | Dependência vulnerável | O CI não roda `npm audit`. Em 29/12/2026, `npm audit --omit=dev` dava 0 alertas no frontend e 4 no backend, todos do CLI do Prisma, que não vai na imagem da API (só na `migrate`) e só sai com versão major | Mitigado em parte |
| 8 | SQL injection | Acesso pelo Prisma; os dois `$queryRaw` usam template parametrizado | Mitigado |
| 9 | Entrada inválida ou campos extras | `ValidationPipe` global com `whitelist`; limites de valor nos DTOs | Mitigado |
| 10 | XSS | React escapa o texto; não há `dangerouslySetInnerHTML`, e o único HTML montado à mão (pinos do mapa) recebe só constantes e números. Sem Content-Security-Policy. Um script injetado conseguiria ler o token, que fica no `localStorage` | Mitigado em parte |
| 11 | Requisições simultâneas corrompem estoque ou caixa | Troca de status e baixa condicionais na mesma transação ([concorrencia.md](concorrencia.md)), cobertas pelo smoke test | Mitigado |
| 12 | Fuga do container | A API roda como usuário `node`, sem o CLI do Prisma na imagem, e o Nginx como `nginx`. Migrations rodam como `node`; o Postgres segue a imagem oficial. Sem `read_only` nem `cap_drop` no Compose | Mitigado em parte |
| 13 | Segredo publicado no repositório, que é público | `.env` no `.gitignore` e no `.dockerignore` do backend; o Compose de produção não sobe sem `DB_PASSWORD` e as variáveis do login. O login do `backend/.env.example` é público e a API o recusa em produção. Sem varredura de segredos no CI | Mitigado em parte |
| 14 | Dado pessoal no log | Em erro inesperado, a mensagem original vai para o log da API, e a do Prisma pode incluir os valores da consulta. Senha e token não são registrados | Aceito com dados fictícios |
| 15 | Imagem publicada adulterada ou com segredo | O CI publica no GHCR só a partir do `main` e com os testes verdes; só o job `Publish` pode escrever pacotes, com o token temporário do GitHub, e ele não executa código do repositório. As ações que buildam e transportam as imagens estão presas a um commit. O CI falha se houver `.env` numa imagem. Sem assinatura nem varredura de vulnerabilidades das imagens | Mitigado em parte |
| 16 | Acesso indevido à VM ou às credenciais dela | Sem SSH: terminal só pelo SSM, com a conta da AWS. IMDSv2 com limite 1, então os containers não alcançam as credenciais. A senha do banco e o `JWT_SECRET` são sorteados na VM; o `user_data` e o estado do Terraform levam só o hash da senha do login. Testado na AWS em 30/12/2026 | Mitigado |

## Login

- **Um usuário só** (RNF-S1), em variáveis de ambiente: `AUTH_USER`, `AUTH_PASSWORD_HASH` e `JWT_SECRET`, geradas por [`gerar-login.mjs`](../backend/scripts/gerar-login.mjs). Sem elas a API não sobe.
- **Senha** guardada só como hash scrypt com sal.
- **Sessão** de 8 horas, sem renovação. "Sair" apaga o token do navegador, mas não o invalida no servidor; para encerrar todas as sessões, inclusive depois de trocar o usuário ou a senha, troque o `JWT_SECRET`.
- **Limite atrás do proxy:** em produção a API vê o IP do proxy, então os limites do login e da Rota do dia são um só para todos. Alguém com acesso à rede poderia esgotar o do login e impedir a entrada por um minuto. Reconhecer o IP real exige o `trustProxy` do Fastify; antes de ligá-lo, reveja os alertas do `npm audit`, porque alguns dependem dele.

## Dados que saem

A Rota do dia envia, por padrão, para serviços públicos e gratuitos:

- **Nominatim e Photon:** o texto do endereço da entrega, sem nome, telefone ou documento.
- **OSRM:** as coordenadas da madeireira e das paradas.
- **Tiles do OpenStreetMap:** o navegador pede as imagens da área mostrada no mapa.
- **Google Maps:** só ao clicar em "Abrir no Google Maps", as coordenadas da madeireira e das paradas.

Nominatim, Photon e OSRM podem apontar para servidores próprios ou para o mock (`NOMINATIM_URL`, `PHOTON_URL`, `OSRM_URL`). O smoke test usa o mock no CI e na skill `verify`.

## Revisões

**29/12/2026, branch `feat/login`:** leitura independente do código e ataques à stack de produção descartável (caminhos e métodos alternativos, token sem assinatura ou com segredo vazio), além do que o `auth.spec.ts` já cobre. Nenhuma falha alta ou média. Três melhorias menores, corrigidas na mesma branch:

1. Nest, `fastify` e `@fastify/static` atualizados, o que levou o `npm audit` do backend de 10 para 4 alertas.
2. Em desenvolvimento, a API deixou de escutar em todas as interfaces.
3. Em produção, a API não sobe com o hash ou o `JWT_SECRET` do `.env.example`.

## Ao mudar código

Práticas que o código já segue e que devem ser mantidas:

- Rota nova já nasce protegida. `@Public()` é exceção e precisa entrar na lista de `auth.spec.ts`.
- Segredo só em `.env`. Os `.env.example` levam apenas valores de exemplo; se o login de exemplo mudar, mude também a lista em `config/auth.ts`.
- Todo corpo de requisição passa por um DTO com `class-validator`, com limite máximo nos números.
- SQL cru só com `$queryRaw` em template, nunca com string concatenada ou `$queryRawUnsafe`.
- Mudança de status, estoque ou caixa confere e grava na mesma transação.
- Na stack de produção, só o `web` publica porta.

## Decisões

Tomadas em 29/12/2026:

1. **Só dados fictícios neste primeiro momento**, em qualquer ambiente, inclusive na AWS. Antes de usar dados reais, é preciso ter login e HTTPS.
2. **O login (RNF-S1) entra antes do deploy na AWS.** Implementado.
3. **HTTP é aceito enquanto o acesso for só pelo IP do usuário**, no security group. É uma exceção ao RNF-A3 e acaba se o acesso for aberto ou se entrarem dados reais.
