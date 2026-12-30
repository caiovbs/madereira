# Otimização das imagens Docker

Registro de estudo: o que foi feito para reduzir a imagem da API de **818 MB para 339 MB** (−59%), por que cada passo funciona e o que deu errado no caminho.

Arquivos: [`backend/Dockerfile`](../backend/Dockerfile), [`backend/prisma/schema.prisma`](../backend/prisma/schema.prisma) e [`deploy/docker-compose.prod.yml`](../deploy/docker-compose.prod.yml).

## Resultado

| Passo | Tamanho em disco | Ganho | Comprimida (download) |
|---|---|---|---|
| 0. Inicial: `node:22-slim`, CLI do Prisma dentro | 818 MB | — | não medida |
| 1. Base Alpine | 730 MB | −88 MB | 167 MB |
| 2. Migrations em outra imagem | 498 MB | −232 MB | 114 MB |
| 3. Limpeza do `node_modules` | **339 MB** | −159 MB | **79 MB** |
| Depois: troca para o Node 24.24.0 | 336 MB | −3 MB | 78 MB |

Os passos 0 a 3 foram medidos com o Node 22, e os exemplos abaixo mostram as tags daquela época. A troca de versão está em [Versão do Node](#versão-do-node).

As outras imagens da stack: `migrate` com 443 MB (115 MB comprimida) e `web` com 31 MB (9 MB comprimida; era 93 MB com o Caddy, ver [Front](#front-de-caddy-para-nginx)).

**Como ler os números.** O "tamanho em disco" é a coluna `DISK USAGE` do `docker images`. Com o containerd, usado aqui, ela soma o conteúdo comprimido e o descompactado: 79 MB + 260 MB = 339 MB. Quem envia ou baixa a imagem de um registro transfere só a parte comprimida. Outra instalação do Docker pode mostrar um número diferente para a mesma imagem, então só compare medidas feitas na mesma máquina.

**Por que reduzir.** Deploy mais rápido, menos disco na VM e no registro, e menos pacotes que podem ter falhas de segurança. O tamanho da imagem não reduz, por si só, a RAM usada pela API.

## Conceitos necessários

- **Camada:** cada `RUN`, `COPY` ou `ADD` grava uma camada com as diferenças em relação à anterior. A imagem é a soma delas.
- **Camadas são imutáveis:** apagar um arquivo numa camada nova só o esconde. Os bytes continuam na camada antiga.
- **Multi-stage build:** um Dockerfile pode ter vários `FROM`. O que não for copiado para o estágio final fica fora da imagem.
- **Cache:** se a instrução e os arquivos dela não mudaram, o Docker reaproveita a camada. Por isso o `package.json` e o lockfile são copiados antes do código: mudar o código não refaz o `npm ci`.

O ponto de partida já usava multi-stage e essa ordem de cache. Os três passos abaixo vieram depois.

## Passo 1: base Alpine

```diff
-FROM node:22-slim
-RUN apt-get update && apt-get install -y --no-install-recommends openssl ...
+FROM node:22-alpine
+RUN apk add --no-cache openssl
```

A `slim` é baseada em Debian; a Alpine é uma distribuição mínima, cuja camada de sistema tem cerca de 9 MB.

**O cuidado:** o Debian usa a biblioteca C `glibc` e a Alpine usa a `musl`. Um binário nativo compilado para uma normalmente não roda na outra. O JavaScript não é afetado, mas a engine do Prisma é um binário nativo, então o schema precisa pedir a versão certa:

```prisma
binaryTargets = ["native", "linux-musl-openssl-3.0.x"]
```

- `native`: a máquina que roda o `prisma generate` (o Windows, no desenvolvimento).
- `linux-musl-openssl-3.0.x`: a imagem Alpine em x86-64. Numa instância ARM (ex.: `t4g.micro`) o alvo seria outro.

## Passo 2: migrations em outra imagem

Antes, o container da API aplicava as migrations ao subir:

```dockerfile
CMD ["sh", "-c", "npx prisma migrate deploy && exec node dist/main"]
```

Isso obrigava a imagem a carregar o CLI do Prisma, usado por alguns segundos em cada deploy. Agora o mesmo Dockerfile gera duas imagens, escolhidas com `--target`:

| Alvo | Conteúdo | Comportamento |
|---|---|---|
| `migrate` | CLI do Prisma + `prisma/` | aplica as migrations e termina |
| `runtime` (padrão) | API compilada + dependências de produção | fica rodando |

O Compose garante a ordem:

```yaml
api:
  depends_on:
    migrate:
      condition: service_completed_successfully
```

Se a migration falhar, a API não sobe. A separação também evita que várias réplicas da API tentem migrar o banco ao mesmo tempo.

**Efeito medido:** a camada do `node_modules` caiu de 375 MB para 195 MB. A imagem `migrate` ocupa espaço, mas compartilha com a API as camadas da base e só roda no deploy.

### A pegadinha do `npm prune`

`npm prune --omit=dev` **não** removeu o CLI, mesmo com ele em `devDependencies`. O `prisma` também é peer dependency opcional do `@prisma/client`, e por isso o lockfile o marca como `"devOptional": true`. Um pacote assim só sai quando os dois grupos são omitidos:

```dockerfile
npm prune --omit=dev --omit=optional --omit=peer
```

`--omit=optional` pode remover algo necessário em outros projetos. Aqui foi conferido no lockfile que não existe dependência opcional usada só em produção.

## Passo 3: limpeza do `node_modules`

Mesmo só com dependências de produção, sobravam arquivos que a API nunca abre:

| O que sai | Por que não faz falta |
|---|---|
| Runtimes WebAssembly, edge, `binary` e `client` do `@prisma/client` | a API usa o runtime `library`, com a engine nativa |
| Arquivos wasm e edge em `.prisma/client` | mesma razão |
| `*.map` | servem para depuração |
| `*.d.ts`, `*.d.mts`, `*.d.cts` | o TypeScript já foi compilado |
| `*.md` | documentação dos pacotes |

**Efeito medido:** a camada do `node_modules` caiu de 195 MB para 71 MB.

**Por que apagar funciona aqui:** a limpeza acontece no estágio `build`. O estágio final recebe o `node_modules` já limpo por `COPY --from=build`, então os arquivos apagados nunca entram em nenhuma camada dele.

**O risco:** a lista foi feita para o Prisma 6.19.3. Uma atualização pode renomear arquivos ou passar a precisar de algum deles. Depois de atualizar o Prisma, refaça o build e rode o smoke test contra a imagem. O CI builda as imagens, mas o smoke test dele não roda dentro delas, então não pegaria esse erro.

## O que não funcionou

**Apagar npm e yarn da base.** O ganho foi zero, porque eles estão numa camada da imagem base do Node. Dá para repetir a experiência:

```bash
printf 'FROM madereira-api:local\nUSER root\nRUN rm -rf /usr/local/lib/node_modules /opt/yarn*\n' | docker build -t teste-camadas -
docker images   # as duas imagens aparecem com o mesmo tamanho
docker rmi teste-camadas
```

É a mesma razão pela qual um segredo copiado numa camada e apagado na seguinte continua dentro da imagem.

## Ajuste relacionado: `init: true`

Não muda o tamanho, mas entrou junto. O primeiro processo de um container (PID 1) é tratado de forma especial pelo Linux: sem um tratador próprio, ele ignora o `SIGTERM`, o sinal que o `docker stop` envia. O Docker espera e depois mata o processo à força. Com `init: true`, um processo mínimo assume o PID 1 e repassa o sinal ao Node.

Medido com um processo Node simples na mesma imagem:

| | Código de saída | Significado |
|---|---|---|
| Sem init | 137 | morto por `SIGKILL` |
| Com init | 143 | encerrado pelo `SIGTERM` |

**Limite atual:** a API encerra rápido, mas ainda não de forma graciosa. Ela não chama `app.enableShutdownHooks()`, então o NestJS não executa o `onModuleDestroy` (que desconecta o Prisma) ao receber o sinal, e requisições em andamento podem ser cortadas.

## Versão do Node

As imagens passaram do Node 22 para o **24.24.0**. O motivo foi suporte e segurança, não tamanho: a linha 22 deixa de receber correções em abril de 2027 e a 24, em abril de 2028.

A versão agora é exata (`node:24.24.0-alpine`, em vez de `node:22-alpine`):

- **Vantagem:** CI, imagens e quem usa o `.nvmrc` rodam a mesma versão, e a troca aparece num commit. Com a tag genérica, o Docker reaproveita a base já baixada: a imagem local tinha ficado na 22.23.5 quando a 22.24.0, com correções de segurança, já existia.
- **Custo:** nada se atualiza sozinho. A cada versão de segurança é preciso mudar três lugares: `.nvmrc`, `backend/Dockerfile` e `frontend/Dockerfile`.

A tag exata fixa o Node, mas não o sistema: ela pode ser republicada com uma Alpine mais nova. `docker build --pull` busca a publicação atual.

**Por que não o Node 26:** ele teve uma falha crítica no `JSON.parse()` ([CVE-2026-143945](https://nodejs.org/en/blog/vulnerability/december-2026-json-parse-vulnerability)), corrigida na 26.15.1. As linhas 22 e 24 não foram afetadas. A versão corrigida seria uma opção, mas o Prisma 6 e o NestJS 11 não foram testados nela aqui.

## Front: de Caddy para Nginx

Troca feita como estudo em 30/12/2026. Medido na mesma stack local, com 50 pedidos simultâneos:

| | Caddy 2 | Nginx, 1ª versão | Nginx, final |
|---|---|---|---|
| Imagem (comprimida) | 93,1 MB (25,1) | 30,6 MB (8,6) | **31,1 MB (8,9)** |
| Memória ociosa / após a carga (limite: 64 MB) | 31 / 60 MB | 5 / 5 MB | **5 / 5 MB** |
| JS principal: pedidos por segundo | 262 | 160 | **691** |
| JS principal: bytes enviados | 243 KB | 273 KB | **230 KB** |
| `/api/health`: pedidos por segundo | 1667 | 2476 | **2510** |
| Usuário do processo | `root` | `nginx` | `nginx` |

A vazão é de uma execução cada, num computador de desenvolvimento: serve para comparar, não para prever a VM.

O que a troca ensinou:

- **Comprimir no build:** a 1ª versão perdia do Caddy porque recomprimia o JS a cada pedido. Com o `.gz` pronto (`gzip_static`), custa 0,5 MB de imagem.
- **IP da API:** o Nginx resolve o nome uma vez, na partida. Com `resolver` e `server ... resolve`, acompanhou a API recriada com outro IP, sem reiniciar.
- **Prefixo:** a barra final em `proxy_pass http://api/;` é o que tira o `/api`.
- **Sem root:** exige porta acima de 1024 (8080) e PID e temporários em `/tmp`.
- **Arquivo que falta em `/assets`:** agora é 404. A configuração do Caddy devolvia o `index.html` com cache de um ano no lugar.
- **O que se perdeu:** certificado HTTPS automático e compressão zstd.

## O que sobrou na imagem

Dos 258 MB descompactados (Node 24):

| Parte | Tamanho |
|---|---|
| Base `node:24.24.0-alpine` (o binário do Node é a maior parte) | ~182 MB |
| `node_modules` | 71 MB |
| Código da API (`dist`) | 4 MB |
| `openssl` | 1 MB |

O código e as dependências já são a menor parte. Para ir além seria preciso trocar a base, por exemplo por uma distroless, que não tem shell nem gerenciador de pacotes. Isso dificulta entrar no container para investigar problemas e exigiria reavaliar o alvo da engine do Prisma. Não foi testado.

## Como verificar

```bash
# Build dos dois alvos
docker build -t madereira-api:local ./backend
docker build --target migrate -t madereira-migrate:local ./backend

# Tamanho total e por camada
docker images
docker history madereira-api:local

# Quanto cada pasta ocupa
docker run --rm --entrypoint sh madereira-api:local -c "du -sm /app/* /usr/local/bin/node"
```

Reduzir só vale se a aplicação continuar funcionando. Após os três passos, e de novo com o Node 24, a stack completa foi testada localmente: as 2 migrations foram aplicadas, o seed rodou e o smoke test passou (62 de 62 verificações) pelo proxy do Caddy, com os serviços de mapa simulados.

## Resumo

1. Meça antes e depois, um passo de cada vez, e olhe as camadas para achar o maior pedaço.
2. Tire da imagem o que só serve para build ou deploy.
3. Apague no estágio de build, nunca numa camada posterior da imagem final.
4. Ao trocar a base, confira os binários nativos.
5. Teste a imagem final, não só o código.
