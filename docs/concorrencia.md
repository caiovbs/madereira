# Concorrência: a race condition no estoque

Registro de estudo: como vendas simultâneas deixavam o estoque negativo, como isso foi corrigido e como explicar o caso numa entrevista.

Arquivos: [`fechar-venda.use-case.ts`](../backend/src/modules/vendas/use-cases/fechar-venda/fechar-venda.use-case.ts), [`receber-compra.use-case.ts`](../backend/src/modules/compras/use-cases/receber-compra/receber-compra.use-case.ts), [`venda.repository.ts`](../backend/src/modules/vendas/repositories/venda.repository.ts) e [`smoke.mjs`](../backend/scripts/smoke.mjs).

## O problema

O código lia o estoque, validava e só depois abria a transação para dar baixa. Entre a leitura e a escrita havia uma janela (*check-then-act*):

| Momento | Venda A (8 peças) | Venda B (8 peças) | Venda C (8 peças) | Estoque |
|---|---|---|---|---|
| 1 | lê 10, passa | lê 10, passa | lê 10, passa | 10 |
| 2 | baixa 8 | | | 2 |
| 3 | | baixa 8 | | −6 |
| 4 | | | baixa 8 | **−14** |

O mesmo erro aparecia em outros pontos, todos reproduzidos pela API:

| Ação em paralelo | O que acontecia |
|---|---|
| Receber a mesma compra 5x | Estoque somado 5 vezes e 5 lançamentos |
| Fechar a mesma venda 5x | Uma passava e as outras podiam dar 500 |
| Cancelar durante o fechamento ou o recebimento | As duas ações passavam |
| Editar durante o fechamento | Itens, estoque e caixa diferentes entre si |
| Realizar o mesmo lançamento 5x | Todas respondiam 201; o valor não duplicava |

## A solução

### Baixa de estoque: checar e gravar numa operação só

```sql
UPDATE produto SET qtd_atual = qtd_atual - 8
WHERE id = 1 AND qtd_atual >= 8;   -- 0 linhas = estoque insuficiente
```

O primeiro `UPDATE` trava a linha e os outros esperam. Depois do commit, o Postgres reavalia o `WHERE` com o valor novo: 2 >= 8 é falso, nenhuma linha muda, e a aplicação faz rollback e responde 422.

A trava sozinha não basta, porque só coloca as requisições em fila. Sem a condição no `WHERE`, as três vendas esperariam a vez e dariam baixa do mesmo jeito.

O SQL acima está simplificado. No Prisma, é um `updateMany` com `qtdAtual: { gte: solicitado }`, conferindo o `count` devolvido.

### Status: a mesma ideia

Fechar, receber, cancelar e realizar lançamento trocam o status com o status atual no `WHERE`. Só uma requisição encontra a venda ainda em `orcamento`; as outras recebem 422.

### Edição: `SELECT ... FOR UPDATE`

A edição lê a venda, calcula o total e só então grava. A trava precisa começar na leitura, senão a venda poderia ser fechada no meio do cálculo.

### Deadlock: ordem fixa

Se uma venda trava o produto A e depois o B, e outra trava o B e depois o A, uma espera a outra. Por isso os produtos são sempre atualizados em ordem de id, nas vendas e nas compras.

## Lock otimista x pessimista

| | Otimista | Pessimista |
|---|---|---|
| **Ideia** | "Provavelmente ninguém vai mexer" | "Alguém pode mexer, então eu travo" |
| **Como** | Coluna de versão, conferida ao gravar | Lock na linha (`UPDATE` ou `FOR UPDATE`) |
| **No conflito** | Falha; a aplicação tenta de novo ou avisa | O segundo espera a vez |
| **Melhor quando** | Conflitos são raros | Conflitos são frequentes |
| **Custo** | Novas tentativas | Espera e risco de deadlock |
| **Exemplo** | Duas pessoas editando o mesmo cadastro | Vendas disputando o mesmo estoque |

O otimista seria assim:

```sql
UPDATE produto SET qtd_atual = 2, versao = 6
WHERE id = 1 AND versao = 5;   -- 0 linhas = alguém mudou antes; ler e tentar de novo
```

Aqui foi usado o **pessimista**, porque várias vendas podem disputar o mesmo produto: implícito no `UPDATE` e explícito no `FOR UPDATE` da edição.

**Condição no `WHERE` não é lock otimista?** Parece, porque os dois conferem se alguma linha mudou. A diferença é a pergunta feita ao banco:

- **Otimista:** "a linha mudou desde que eu li?" Qualquer mudança é conflito, mesmo que ainda haja estoque.
- **UPDATE condicional:** "ainda há saldo suficiente?" Não depende de uma leitura anterior, então não precisa tentar de novo.

O nome exato da técnica é **UPDATE condicional atômico**, que se apoia no lock de linha do banco.

## Como foi testado

O `smoke.mjs` dispara requisições em paralelo com `Promise.all` e confere as respostas, o estoque e os lançamentos. As verificações foram escritas antes da correção: das 29 novas, 23 falhavam. Depois, todas passaram (91 de 91 no total).

Teste de corrida depende do momento em que cada requisição chega, então passar uma vez não prova que o problema acabou. O que garante o resultado é a regra estar no banco; o teste serve para pegar uma regressão.

**Armadilha no Windows:** com o Postgres publicado só em `127.0.0.1`, usar `localhost` na `DATABASE_URL` fazia cada conexão nova levar cerca de 2 s. Isso estourava a espera do Prisma por uma transação e gerava 500 de vez em quando. Com `127.0.0.1` na URL, o erro não se repetiu.

## Como contar numa entrevista

> Num projeto de estudo de gestão de estoque, encontrei uma race condition no fechamento de venda. O código lia o estoque, validava, e só depois abria a transação para dar baixa. Com três vendas de 8 peças ao mesmo tempo e estoque 10, as três passavam na validação, e o estoque terminava em −14.
>
> Havia dois caminhos: lock otimista, que não trava nada e detecta o conflito na hora de gravar, ou lock pessimista, que trava a linha e faz os outros esperarem. Escolhi o pessimista, porque várias vendas podem disputar o mesmo produto, e o otimista geraria muitas novas tentativas.
>
> Na baixa de estoque, usei o lock implícito do UPDATE, com a condição de saldo no WHERE: se nenhuma linha mudou, faltou estoque, e faço rollback. Na edição da venda, usei `SELECT FOR UPDATE`, porque precisava ler e calcular o total antes de gravar.
>
> Antes de corrigir, escrevi testes com requisições em paralelo e vi que falhavam. Depois da correção, passaram.

Perguntas prováveis:

- **"Só colocar tudo numa transação não resolvia?"** Não. No nível padrão do Postgres, *Read Committed*, um `SELECT` comum não trava a linha, então duas transações ainda leem o mesmo saldo.
- **"Por que não `SELECT FOR UPDATE` em tudo?"** Também funcionaria. Para a baixa, o UPDATE condicional faz o mesmo com um comando a menos.
- **"E com várias instâncias da API?"** Continua funcionando, porque a trava está no banco. Um mutex na memória do Node só protegeria uma instância.
- **"E deadlock?"** Os produtos são sempre atualizados na mesma ordem.

Um detalhe que vale contar: o fechamento duplicado parecia protegido, mas por acaso. O `UNIQUE` em `Entrega.vendaId` fazia a segunda tentativa falhar com 500. Outra correção, a de não criar entrega para retirada, removeria essa proteção, então a corrida foi corrigida junto.
