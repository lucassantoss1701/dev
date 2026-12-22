---
layout: post
title: "Transação: o que é e por que o banco de dados precisa dela"
date: 2026-12-21 10:00:00 -0300
image: assets/images/posts/transacao/capa.jpg
serie: banco-de-dados-acid
parte: 1
author: eu
categories: [ Banco de dados ]
tags: [ transação, acid, commit, rollback, sql ]
description: "Entenda o que é uma transação, o que fazem BEGIN, COMMIT e ROLLBACK, por que até um comando sozinho é uma transação e o que significa ACID."
featured: false
toc: true
---

Quase tudo que um sistema faz de importante no banco de dados precisa de mais de um comando. Transferir dinheiro, fechar um pedido, cadastrar um cliente com endereço: são várias leituras e escritas que só fazem sentido juntas. A **transação** é o jeito de dizer isso ao banco. Neste artigo você vai ver o que é uma transação, como ela começa e termina e o que significa a sigla ACID, que guia o resto desta série. Os exemplos são em SQL, testados no PostgreSQL, e em Go.

## O que é uma transação

Uma transação é uma **coleção de queries tratada como uma única unidade de trabalho**.

O exemplo clássico é uma transferência. A Ana tem 500, o Bruno tem 200, e a Ana quer mandar 100 para o Bruno. Para uma pessoa, isso é uma ação só. Para o banco, são pelo menos três comandos:

1. ler o saldo da Ana, para saber se ela tem os 100;
2. tirar 100 da conta da Ana;
3. somar 100 na conta do Bruno.

![Antes, Ana tem 500 e Bruno tem 200. Uma transação com três comandos, entre BEGIN e COMMIT, leva para Ana com 400 e Bruno com 300. O total continua 700]({{ site.baseurl }}/assets/images/posts/transacao/1-transferencia.svg)

Repare no total: 700 antes e 700 depois. No meio do caminho, entre o passo 2 e o passo 3, existe um momento em que o total é 600. Os 100 já saíram da Ana e ainda não chegaram no Bruno. A transação existe para que esse meio do caminho nunca vire o resultado final e, de preferência, para que ninguém de fora o veja.

## Como ela começa e como termina

Vamos criar uma tabela para acompanhar:

```sql
CREATE TABLE contas (
    id      INT PRIMARY KEY,
    titular TEXT NOT NULL,
    saldo   INT NOT NULL CHECK (saldo >= 0)
);

INSERT INTO contas VALUES (1, 'Ana', 500), (2, 'Bruno', 200);
```

E a transferência fica assim:

```sql
BEGIN;

SELECT saldo FROM contas WHERE id = 1;                -- 500, dá para transferir
UPDATE contas SET saldo = saldo - 100 WHERE id = 1;   -- Ana: 400
UPDATE contas SET saldo = saldo + 100 WHERE id = 2;   -- Bruno: 300

COMMIT;
```

São três palavras para guardar:

- **BEGIN** abre a transação. Tudo que vier depois faz parte dela.
- **COMMIT** fecha a transação dizendo "deu certo, pode valer". As mudanças viram definitivas.
- **ROLLBACK** fecha a transação dizendo "desiste". Todas as mudanças feitas desde o `BEGIN` são desfeitas.

![Depois do BEGIN, os comandos fazem mudanças provisórias. O COMMIT torna tudo definitivo e o ROLLBACK desfaz tudo]({{ site.baseurl }}/assets/images/posts/transacao/2-ciclo-de-vida.svg)

Enquanto a transação está aberta, as mudanças são **provisórias**. Quem está dentro dela já enxerga o saldo novo. Na maioria dos bancos, quem está fora continua enxergando o antigo até o `COMMIT`. Dá para ver o `ROLLBACK` funcionando:

```sql
BEGIN;
UPDATE contas SET saldo = 0 WHERE id = 1;
SELECT saldo FROM contas WHERE id = 1;   -- 0, dentro da transação
ROLLBACK;

SELECT saldo FROM contas WHERE id = 1;   -- 500, como se nada tivesse acontecido
```

## Um comando sozinho também é uma transação

Se você nunca escreveu `BEGIN`, já usava transações mesmo assim. Quando você roda um `UPDATE` solto, o banco abre uma transação só para ele e faz o `COMMIT` no fim. Esse comportamento se chama **autocommit**, e é o padrão no PostgreSQL, no MySQL e no SQL Server.

Isso importa quando um comando mexe em muitas linhas:

```sql
UPDATE contas SET saldo = saldo + 10;
```

Se a tabela tiver 1 milhão de contas e o servidor cair na metade, você não fica com 500 mil contas atualizadas e 500 mil não. O comando inteiro é uma transação, então ele vale por completo ou não vale.

O `BEGIN` explícito serve para esticar essa mesma garantia por **vários** comandos.

## Transação só de leitura

Uma transação não precisa alterar nada. Imagine um relatório que faz duas consultas: uma soma o total de vendas e outra lista as vendas uma por uma. Se alguém registrar uma venda entre as duas, a lista não vai bater com o total.

Colocar as duas consultas na mesma transação, com o nível de isolamento certo, faz as duas enxergarem o banco **no mesmo instante**. No PostgreSQL:

```sql
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT SUM(saldo) FROM contas;
SELECT titular, saldo FROM contas;
COMMIT;
```

O que quer dizer esse `REPEATABLE READ` é assunto da parte 3 desta série.

## Transação em Go

No Go, o pacote `database/sql` tem os mesmos três momentos: `BeginTx`, `Commit` e `Rollback`.

```go
func transferir(ctx context.Context, db *sql.DB, de, para, valor int) error {
    tx, err := db.BeginTx(ctx, nil) // BEGIN
    if err != nil {
        return err
    }
    defer tx.Rollback() // se o Commit já aconteceu, não faz nada

    _, err = tx.ExecContext(ctx,
        `UPDATE contas SET saldo = saldo - $1 WHERE id = $2`, valor, de)
    if err != nil {
        return err
    }

    _, err = tx.ExecContext(ctx,
        `UPDATE contas SET saldo = saldo + $1 WHERE id = $2`, valor, para)
    if err != nil {
        return err
    }

    return tx.Commit() // COMMIT
}
```

Dois cuidados com esse código:

- O `defer tx.Rollback()` cobre todos os `return err` de uma vez. Se a função sair antes do `Commit`, a transação é desfeita. Se o `Commit` já rodou, o `Rollback` só devolve um erro que podemos ignorar.
- Todos os comandos usam **`tx`**, não `db`. Um `db.ExecContext` no meio da função pegaria outra conexão e rodaria **fora** da transação. É um erro fácil de cometer e difícil de perceber, porque o código funciona normalmente até o dia em que algo falha.

Repare que não há um `SELECT` para conferir o saldo. Quem protege é o `CHECK (saldo >= 0)` da tabela: se a Ana não tiver o valor, o primeiro `UPDATE` dá erro e nada acontece.

## Mantenha a transação curta

Uma transação aberta segura recursos do banco: uma conexão, as travas das linhas que ela alterou e versões antigas de dados que não podem ser limpas. Por isso, não deixe uma transação aberta enquanto o programa chama uma API externa, envia um e-mail ou espera o usuário clicar em algo. Faça esse trabalho antes ou depois, e deixe entre o `BEGIN` e o `COMMIT` só o que precisa do banco.

## O que é ACID

ACID é a sigla das quatro garantias que se espera de uma transação:

| Letra | Garantia | A pergunta que ela responde |
|---|---|---|
| **A** | Atomicidade | E se algo falhar no meio? |
| **C** | Consistência | Os dados continuam respeitando as regras? |
| **I** | Isolamento | E se outra transação rodar ao mesmo tempo? |
| **D** | Durabilidade | Depois do `COMMIT`, e se faltar energia? |

Cada uma cobre um tipo de problema diferente, e cada uma tem um artigo nesta série: a [atomicidade]({{ site.baseurl }}/atomicidade/), o [isolamento]({{ site.baseurl }}/isolamento/), a [consistência]({{ site.baseurl }}/consistencia/) e a [durabilidade]({{ site.baseurl }}/durabilidade/).

## Resumo

- Uma transação é uma coleção de queries tratada como uma única unidade de trabalho.
- `BEGIN` abre, `COMMIT` torna tudo definitivo e `ROLLBACK` desfaz tudo.
- Um comando solto também é uma transação, por causa do autocommit.
- Transações só de leitura também são úteis, para várias consultas enxergarem o mesmo instante do banco.
- Em Go, use `defer tx.Rollback()` e rode todos os comandos pelo `tx`.
- Transação boa é transação curta.

No próximo artigo, vamos derrubar o banco no meio de uma transferência e ver o que a **atomicidade** faz.
