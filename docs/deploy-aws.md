# Deploy na AWS (free tier, para estudo)

> **Status:** testado na AWS em 30/12/2026: `apply`, login pelo navegador e `destroy`. Entre um uso e outro, só o alerta de gasto fica na conta.
> **Objetivo:** subir o projeto numa única VM da AWS via IaC (Terraform), sem custo, só para estudo — ninguém vai usar.

## Requisito de custo

- **Nenhum real do bolso.** O teto absoluto são os **US$ 100 de créditos** do plano Free da AWS (conta da nova experiência, `us-east-2`), válidos até **24/05/2027**. Nunca ultrapassar, nunca fazer upgrade para o plano pago.
- **Gastar o mínimo possível desses créditos:**
  - preferir o que é grátis (GitHub Actions, GHCR, CodeDeploy para EC2, cotas sempre gratuitas);
  - rodar `terraform destroy` ao fim de cada sessão de estudo;
  - evitar serviços com custo fixo por hora: NAT Gateway, ALB, Elastic IP ocioso, RDS ligado à toa.
- **Antes de criar ou alterar qualquer recurso:** estimar o custo em créditos (por mês e até 24/05/2027) e revisar o `terraform plan`.
- **Referência de ritmo:** US$ 100 em 6 meses ≈ US$ 16/mês. Os alertas do AWS Budgets devem avisar bem antes disso.

## Free tier desta conta

A conta é do modelo novo (a partir de 15/07/2025): em vez de horas grátis, há **US$ 100 em créditos**, e a VM desconta deles. No plano Free não há cobrança: ao acabar os créditos ou o prazo, os recursos param. As 750 horas grátis por mês são do modelo antigo e **não valem aqui**.

| Uso | Créditos (estimativa) |
|---|---|
| Sessão de 4 h | US$ 0,07 |
| 20 h por mês | US$ 0,33 por mês |
| Ligada direto | US$ 12 por mês |
| Destruída | zero |

Por hora: `t3.micro` US$ 0,0104, IPv4 público US$ 0,005 e disco de 10 GB cerca de US$ 0,001. Preços oficiais de `us-east-2`, conferidos em 30/12/2026 nas páginas da AWS de [EC2](https://aws.amazon.com/ec2/pricing/on-demand/), [EBS](https://aws.amazon.com/ebs/pricing/) (US$ 0,08 por GB/mês) e [VPC](https://aws.amazon.com/vpc/pricing/).

## Desenho

Dois diretórios, cada um com o seu estado local:

| Diretório | O que cria | Quando |
|---|---|---|
| [`infra/app`](../infra/app) | rede própria, firewall, permissão do SSM e a VM | a cada uso: `apply` e `destroy` |
| [`infra/alerta`](../infra/alerta) | alerta por e-mail em US$ 1 e US$ 5 no mês | uma vez; fica, porque o custo aparece com horas de atraso |

- **A VM se monta sozinha** ([`iniciar.sh.tftpl`](../infra/app/iniciar.sh.tftpl)): instala o Docker do Ubuntu, sorteia a senha do banco e o `JWT_SECRET`, baixa as imagens do GHCR e sobe o Compose. O Postgres roda nela, em container; RDS custaria outra máquina por hora.
- **Desligamento automático:** 4 horas depois de cada partida (`horas_ligada`), a VM se desliga e **é apagada com o disco**. A rede e as permissões, que são gratuitas, ficam até o `destroy`.
- **Acesso:** só a porta 80 e só para o seu IP, sem HTTPS. Só dados fictícios ([SECURITY.md](SECURITY.md#decisões)). Não há porta 22 nem chave SSH: o terminal é pelo SSM.
- **Alerta sem os créditos:** por padrão o orçamento desconta os créditos, veria sempre zero e nunca avisaria; `include_credit = false` corrige isso.
- Sem Elastic IP, snapshots, RDS, NAT Gateway ou load balancer (tudo isso custa).

## Containers

Implementados e testados localmente (build, migrations, seed e smoke test passando pelo proxy do Nginx). Ver também [Imagens publicadas](#imagens-publicadas).

| Arquivo | O que faz |
|---|---|
| [`backend/Dockerfile`](../backend/Dockerfile) | `node:24.24.0-alpine`, com dois alvos. **`runtime`** (padrão): só a API (`node dist/main`), sem o CLI do Prisma, como usuário `node`, com healthcheck em `/health`; o `node_modules` passa por `npm prune --omit=dev --omit=optional --omit=peer` e por uma limpeza dos runtimes do Prisma que não usamos, source maps, `.d.ts` e markdown. **`migrate`**: só o CLI do Prisma (versão do lockfile) + `prisma/`, roda `prisma migrate deploy` e sai. |
| [`frontend/Dockerfile`](../frontend/Dockerfile) | Build do Vite com `VITE_API_URL=/api` e imagem final `nginx:1.30.9-alpine-slim`, sem root, com o build já comprimido em `/srv`. |
| [`frontend/nginx.conf`](../frontend/nginx.conf) | Embutido na imagem do front. Faz proxy de `/api/*` para `api:3000` (tirando o prefixo), fallback de SPA para `index.html`, gzip e cache longo em `/assets/*`. Não emite certificado: HTTPS exigiria o certbot ou outro proxy na frente. |
| [`deploy/docker-compose.prod.yml`](../deploy/docker-compose.prod.yml) | `db` (Postgres 16 alpine, sem porta exposta, ajustado para pouca RAM), `migrate` (roda uma vez e sai), `api` (sobe só depois do `migrate` terminar com sucesso; `init: true` para desligar limpo) e `web`. Só a porta do `web` é publicada (`WEB_PORT`, padrão 80). Tem limites de memória e espera o banco/API ficarem saudáveis. |
| [`deploy/.env.example`](../deploy/.env.example) | `DB_PASSWORD` e o login (`AUTH_USER`, `AUTH_PASSWORD_HASH`, `JWT_SECRET`), obrigatórios, `WEB_PORT`, `API_IMAGE`/`MIGRATE_IMAGE`/`WEB_IMAGE` (para usar imagens de um registro no lugar do build local) e as opcionais da Rota do dia. |

Medido localmente com a stack rodando: cerca de 140 MB de RAM no total (db ~60, api ~60, web ~23), folgado para a `t3.micro`.

### Otimização da imagem da API (medida)

| Passo | API | Ganho |
|---|---|---|
| Inicial (`node:22-slim`, CLI do Prisma dentro) | 818 MB | — |
| Base `node:22-alpine` + `binaryTargets` musl do Prisma | 730 MB | −88 MB |
| Migrations no alvo `migrate` (CLI do Prisma fora do runtime) | 498 MB | −232 MB |
| Limpeza de runtimes do Prisma, source maps, `.d.ts` e markdown | **339 MB** | −159 MB |
| Troca para o Node 24.24.0 | 336 MB | −3 MB |

A imagem `migrate` tem 443 MB, mas reaproveita a camada base `node:24.24.0-alpine` da API. Agora o maior pedaço da API é a própria base (~182 MB descompactados). O porquê de cada passo, o que não funcionou e como medir estão em [Otimização das imagens Docker](otimizacao-imagens-docker.md).

## Imagens publicadas

O [CI](../.github/workflows/ci.yml) builda as três imagens em todo PR, sobe a stack com elas e roda o smoke test. No `main`, com todos os jobs verdes, o job `Publish` envia **as mesmas imagens testadas** ao GHCR: `ghcr.io/caiovbs/madereira-api`, `-migrate` e `-web`.

- **Tags:** `sha-<commit>` identifica a versão; `latest` aponta para a última publicada.
- **Voltar atrás:** ponha a tag `sha-` anterior nas três variáveis do `deploy/.env` e repita `pull` e `up`. As migrations não voltam: confira se a versão antiga funciona com o banco atual.
- **Públicas:** pacotes novos podem nascer privados. É preciso torná-los públicos uma vez, na página de cada um no GitHub, para a VM baixar sem senha. Não dá para voltar a privado.
- **Por que não o ECR:** o privado cobra por GB guardado, o que sairia dos créditos. O GHCR é gratuito para imagens públicas.
- **Só x86 (`amd64`)**, como a `t3.micro`. Uma instância ARM exigiria buildar também para ela.

## Uso

Todo comando abaixo, menos o `init`, fala com a AWS. No PowerShell:

```powershell
# Uma vez: login na AWS, alerta de gasto e variáveis
aws login --profile madereira
terraform -chdir=infra/alerta init
terraform -chdir=infra/alerta apply -var "email=voce@exemplo.com"
Copy-Item infra/app/terraform.tfvars.example infra/app/terraform.tfvars
node backend/scripts/gerar-login.mjs meu-usuario   # copie o usuário e o hash para o terraform.tfvars
terraform -chdir=infra/app init

# Ligar (o app responde uns 7 minutos depois)
terraform -chdir=infra/app apply -var "meu_ip=$(curl.exe -s https://checkip.amazonaws.com)/32"

# Dados de teste
$env:API_URL = "$(terraform -chdir=infra/app output -raw url)/api"
$env:API_USER = 'meu-usuario'; $env:API_PASSWORD = 'minha-senha'
node backend/scripts/seed.mjs

# Desligar e apagar tudo, menos o alerta
terraform -chdir=infra/app destroy -var "meu_ip=127.0.0.1/32"
```

- **Confirme o e-mail do alerta:** depois do `apply` de `infra/alerta`, a AWS manda um pedido de verificação, que pode cair no spam e vale 12 horas. Sem isso, nenhum aviso é enviado. O estado aparece em *Budgets*, no console.
- **IP mudou?** Repita o `apply`: só a regra do firewall muda.
- **O app não respondeu?** Abra o terminal com o comando de `terraform -chdir=infra/app output -raw terminal` (exige o [Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html)) e veja `/var/log/cloud-init-output.log`.
- **A VM se apagou sozinha?** `apply` cria outra; `destroy` remove o resto.
- **Nunca apague o `terraform.tfstate`** com recursos criados: o Terraform esqueceria deles. Ele não vai para o git.

## Testes sem AWS

- `terraform -chdir=infra/app test` usa a AWS simulada e confere acesso, tamanho da VM e desligamento. O job `Terraform` do CI roda isso, `fmt` e `validate` em todo PR.
- Em 30/12/2026, o script da VM rodou num container Ubuntu 24.04 com systemd: app no ar em 43 s, seed, reinício mantendo os dados e desligamento automático. Só o swap ficou de fora.

## Primeiro uso na AWS (30/12/2026)

- **Tempos:** `apply` em 26 s, app respondendo cerca de 7 min depois e `destroy` em 37 s. A VM ficou uns 25 min no ar, menos de US$ 0,01 em créditos pela estimativa.
- **A conta aceitou tudo:** VM, rede, permissão do SSM e alerta. O provider aceita a credencial do `aws login`.
- **Acesso:** login certo no navegador; sem login ou com senha errada, 401; Swagger desligado; portas 22, 3000 e 5432 fechadas. Um celular que saía por outro IP não conseguiu entrar.
- **Depois do `destroy`:** nenhum disco, snapshot, IP, placa de rede ou VPC do projeto; a VM aparece como `terminated` por um tempo, sem custo.
- **Ainda não testado:** o desligamento sozinho depois de 4 h, o terminal pelo SSM e o seed na VM.

## Próximos passos

- Opcional: deploy pelo GitHub Actions com OIDC, sem chave guardada.

## Fontes

- [AWS Builder Center — The $0 AWS account in 2026](https://builder.aws.com/content/3Kkt4kNiDSUnO3n6db2weSNubzE/the-dollar0-aws-account-in-2026-free-plan-credits-guardrails)
- [AWS — EC2 Free Tier usage](https://docs.aws.amazon.com/pt_br/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html)
- [AWS Free Tier — Compute](https://aws.amazon.com/free/compute)
- [AWS — Legacy Free Tier FAQs](https://aws.amazon.com/free/legacy/free-tier-faqs)
- [AWS — 750 horas grátis de IPv4 público (2024)](https://aws.amazon.com/fr/about-aws/whats-new/2024/02/aws-free-tier-750-hours-free-public-ipv4-addresses/)
