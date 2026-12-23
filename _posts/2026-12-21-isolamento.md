---
layout: post
title: "Isolamento: o que acontece quando duas transações rodam ao mesmo tempo"
date: 2026-12-21 10:10:00 -0300
image: assets/images/posts/isolamento/capa.jpg
serie: banco-de-dados-acid
parte: 3
author: eu
categories: [ Banco de dados ]
tags: [ isolamento, transação, acid, concorrência, locks, mvcc ]
description: "Dirty read, non-repeatable read, phantom read e lost update explicados com desenhos, os níveis de isolamento que evitam cada um e como PostgreSQL, MySQL, SQL Server e Oracle fazem isso."
featured: false
toc: true
---

A [atomicidade]({{ site.baseurl }}/atomicidade/) resolve o que acontece quando uma transação falha. O **isolamento** responde outra pergunta: uma transação em andamento pode enxergar as mudanças que outras estão fazendo ao mesmo tempo? Neste artigo você vai ver os quatro problemas que aparecem quando a resposta é "sim", os níveis de isolamento que evitam cada um e por que o mesmo nível se comporta de um jeito diferente em cada banco. Os exemplos foram testados no PostgreSQL 16 e no MySQL 8.0.

## Por que isolar

O jeito mais seguro de rodar transações seria uma de cada vez, em fila. Nenhuma atrapalharia a outra, mas o banco ficaria parado a maior parte do tempo, esperando. Um sistema de verdade tem centenas de transações rodando juntas.

O problema é que, quando duas mexem nos mesmos dados, a ordem em que os comandos se intercalam pode mudar o resultado. Cada nível de isolamento é um ponto de equilíbrio diferente entre **segurança** e **velocidade**.

Vamos continuar com a mesma tabela: Ana com 500 e Bruno com 200.

## Os quatro problemas

Nos desenhos, o tempo corre de cima para baixo e cada coluna é uma transação. Em vermelho está o momento em que algo dá errado.

### Dirty read (leitura suja)

Acontece quando uma transação lê um valor que outra alterou mas **ainda não confirmou**.

![A transação 2 muda o saldo para 900 sem COMMIT, a transação 1 lê 900, e a transação 2 faz ROLLBACK]({{ site.baseurl }}/assets/images/posts/isolamento/1-dirty-read.svg)

A transação 2 colocou o saldo em 900 e desistiu. Só que, antes disso, a transação 1 já tinha lido o 900 e pode ter aprovado um saque com base nele. Ela decidiu usando um valor que **nunca existiu** oficialmente.

### Non-repeatable read (leitura que não se repete)

Acontece quando uma transação lê a **mesma linha** duas vezes e encontra valores diferentes, porque outra transação alterou a linha e confirmou no intervalo.

![A transação 1 lê 500. A transação 2 muda para 400 e faz COMMIT. A transação 1 lê de novo e encontra 400]({{ site.baseurl }}/assets/images/posts/isolamento/2-non-repeatable-read.svg)

A diferença para o dirty read é que aqui o 400 é um valor legítimo, já confirmado. O problema é que ele mudou **no meio** do trabalho da transação 1. Pense em um relatório que mostra o saldo no topo da página e depois usa o mesmo saldo em uma conta no rodapé: os dois números não vão bater.

### Phantom read (leitura fantasma)

Acontece quando uma transação repete uma **busca por condição** e aparecem linhas que não estavam lá.

![A transação 1 conta 2 contas com saldo maior que 100. A transação 2 insere a Carla com 300. A transação 1 conta de novo e encontra 3]({{ site.baseurl }}/assets/images/posts/isolamento/3-phantom-read.svg)

Parece o mesmo problema do anterior, mas há uma diferença importante. No non-repeatable read, uma linha **que você já leu** mudou. Aqui, nenhuma das linhas lidas mudou: surgiu uma linha **nova** que atende à condição.

Isso muda a dificuldade de evitar. Dá para travar uma linha que existe. Travar uma linha que ainda não existe é bem mais difícil.

### Lost update (atualização perdida)

Acontece quando duas transações leem o mesmo valor, cada uma calcula o novo por conta própria, e a segunda **passa por cima** da primeira.

![As duas transações leem 500. A primeira grava 400, a segunda grava 450, e o saque de 100 some]({{ site.baseurl }}/assets/images/posts/isolamento/4-lost-update.svg)

A Ana sacou 100 em um caixa e pagou 50 em outro, ao mesmo tempo. O saldo deveria ser 350 e ficou 450. Nenhum comando deu erro, e o banco acabou de perder 100.

Este é o mais traiçoeiro dos quatro, porque nasce de um código que parece normal: ler, calcular no programa e gravar o resultado.

## Os níveis de isolamento

Os níveis foram criados para você escolher quais desses problemas aceita. Do mais solto para o mais rígido:

- **Read uncommitted:** não há isolamento na leitura. A transação enxerga até o que as outras não confirmaram.
- **Read committed:** cada comando só enxerga o que já foi confirmado **antes de ele começar**. Se você rodar o mesmo `SELECT` duas vezes, o segundo pode ver coisas novas.
- **Repeatable read:** uma linha que a transação já leu não muda para ela até o fim.
- **Snapshot:** a transação inteira enxerga uma **foto** do banco, tirada no começo dela. Nada do que os outros confirmarem depois aparece.
- **Serializable:** o resultado é o mesmo que se as transações tivessem rodado uma de cada vez, em alguma ordem.

Você escolhe o nível ao abrir a transação. No PostgreSQL:

```sql
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ;
```

E em Go:

```go
tx, err := db.BeginTx(ctx, &sql.TxOptions{
    Isolation: sql.LevelRepeatableRead,
})
```

### A tabela

Esta é a tabela que aparece em todo material sobre o assunto. "Pode" quer dizer que o nível permite o problema:

| Nível | Dirty read | Non-repeatable read | Phantom read | Lost update |
|---|---|---|---|---|
| Read uncommitted | Pode | Pode | Pode | Pode |
| Read committed | Não | Pode | Pode | Pode |
| Repeatable read | Não | Não | Pode | Não* |
| Snapshot | Não | Não | Não | Não |
| Serializable | Não | Não | Não | Não |

Leia essa tabela como a **teoria**. O padrão SQL define só quatro níveis, sem o snapshot, e só fala dos três problemas de leitura. A coluna de lost update vale para os modelos clássicos, e o asterisco está ali porque o MySQL foge dela, como veremos adiante.

### Como funciona a foto do snapshot

Para dar a cada transação a sua própria foto, o banco guarda **mais de uma versão** da mesma linha. A técnica se chama **MVCC** (*multiversion concurrency control*).

![O banco guarda a versão antiga da Ana com 500 e a nova com 400. A transação que começou antes lê 500, a que começou depois lê 400]({{ site.baseurl }}/assets/images/posts/isolamento/5-snapshot.svg)

O grande ganho é que **quem lê não trava quem escreve, e quem escreve não trava quem lê**. A transação 1 segue lendo a versão antiga enquanto a nova já está valendo para os outros. O preço é guardar versões antigas até que ninguém mais precise delas.

Onde essas versões antigas ficam depende do banco. No PostgreSQL, o `UPDATE` grava uma linha nova e a antiga continua na própria tabela, até o `VACUUM` limpá-la. No MySQL e no Oracle, a linha é alterada no lugar, e o valor antigo vai para o **undo log**. Uma transação que precisa da versão antiga pega a linha atual e desfaz as mudanças usando o undo. Por isso uma transação muito longa pesa nos dois casos: ela obriga o banco a guardar versões antigas por mais tempo, seja na tabela, seja no undo.

### Se o snapshot evita os quatro, para que o serializable?

Porque existe um quinto problema, que não está na tabela: o **write skew**. Um hospital exige pelo menos um médico de plantão. Ana e Bruno estão de plantão, e os dois pedem para sair ao mesmo tempo:

![Cada transação vê 2 médicos de plantão e tira um deles. As duas confirmam e ninguém fica de plantão]({{ site.baseurl }}/assets/images/posts/isolamento/6-write-skew.svg)

Cada transação olhou a sua foto, viu 2 médicos e concluiu que podia tirar um. Como cada uma alterou uma linha **diferente**, não houve conflito, e as duas confirmaram. Se tivessem rodado uma de cada vez, a segunda veria só 1 médico e não deixaria sair.

O nível snapshot deixa isso passar. O serializable não: no PostgreSQL, a segunda transação recebe um erro ao confirmar e precisa tentar de novo.

## Pessimista e otimista

Existem duas estratégias para cumprir essas garantias, e elas explicam quase todas as diferenças entre os bancos.

![No modelo pessimista, T1 trava a linha e T2 espera. No otimista, as duas leem sem travar e T2 recebe um erro ao gravar]({{ site.baseurl }}/assets/images/posts/isolamento/7-pessimista-otimista.svg)

**Modelo pessimista:** parte do princípio de que vai haver conflito, então **trava antes**. As travas (*locks*) podem ser de uma linha, de uma página ou da tabela inteira. Quem chegar depois espera. É simples de entender, mas tem custos: transações paradas na fila e o risco de **deadlock**, quando duas ficam esperando uma pela outra e o banco precisa derrubar uma delas.

**Modelo otimista:** parte do princípio de que conflito é raro, então **ninguém trava na leitura**. O banco acompanha o que cada transação leu e alterou e, se houver conflito, derruba uma delas com um erro. Ninguém espera, mas o programa precisa estar pronto para **tentar de novo**.

| | Pessimista | Otimista |
|---|---|---|
| Quando descobre o conflito | Antes, ao pedir a trava | Depois, ao gravar ou confirmar |
| O que acontece com a segunda transação | Espera | Recebe um erro e recomeça |
| Funciona melhor quando | Muitas transações disputam as mesmas linhas | Conflitos são raros |
| Custo principal | Filas e deadlocks | Trabalho refeito |

Mesmo nos bancos otimistas, duas transações nunca **gravam** a mesma linha ao mesmo tempo. Quem altera uma linha a trava até o fim da transação, em qualquer nível.

### Repeatable read com travas

No modelo pessimista, o repeatable read funciona travando **cada linha que a transação lê**, até ela terminar. Ninguém consegue alterar essas linhas, então a leitura sempre se repete.

Isso explica duas coisas. A primeira é o "Pode" do phantom read na tabela: a transação trava as linhas que leu, mas não tem como travar uma linha que ainda não existe. A segunda é o custo. Se a transação ler 1 milhão de linhas, são muitas travas para manter, e todo mundo que quiser alterar uma delas espera. O banco pode até trocar as travas de linha por uma da tabela inteira para economizar memória, e aí a fila cresce ainda mais.

## Cada banco implementa do seu jeito

Aqui está a parte que mais confunde: o **nome** do nível é o mesmo, mas o comportamento muda.

| Banco | Nível padrão | O que muda na prática |
|---|---|---|
| **PostgreSQL** | Read committed | Read uncommitted funciona como read committed, então dirty read nunca acontece. Repeatable read é um snapshot, por isso não tem phantom read. Serializable é otimista. |
| **MySQL (InnoDB)** | Repeatable read | Um `SELECT` comum lê de um snapshot, mas o `UPDATE` age sobre o valor mais recente. Por isso, **o lost update ainda acontece** em repeatable read. Serializable é pessimista: todo `SELECT` dentro da transação passa a travar. |
| **SQL Server** | Read committed | Usa travas por padrão, até na leitura. Tem snapshot como um nível separado, que precisa ser habilitado no banco. No Azure SQL, o read committed já vem usando versões em vez de travas. |
| **Oracle** | Read committed | Só oferece read committed e serializable, além de um modo só de leitura. O serializable dele é, na prática, um snapshot, e deixa passar o write skew. |

O caso do MySQL merece atenção. Rodando o lost update do desenho lá em cima em repeatable read, nos dois bancos:

- no **PostgreSQL**, o segundo `UPDATE` falhou com `could not serialize access due to concurrent update`, e nada foi perdido;
- no **MySQL**, os dois `COMMIT` passaram e o saldo final foi 450. O saque sumiu.

Por isso, "uso repeatable read" não quer dizer muita coisa sem dizer **em qual banco**. Antes de confiar em um nível, vale ler a página de isolamento da documentação do seu.

## Como evitar o lost update na prática

O código abaixo é o jeito mais comum de cair no lost update: ele lê o saldo, calcula no programa e grava. Se dois saques rodarem juntos em read committed, um deles se perde. Existem três formas de resolver.

```go
var saldo int
err := tx.QueryRowContext(ctx,
    `SELECT saldo FROM contas WHERE id = $1`, id).Scan(&saldo)
// ...
_, err = tx.ExecContext(ctx,
    `UPDATE contas SET saldo = $1 WHERE id = $2`, saldo-valor, id)
```

### Solução 1: deixar o banco fazer a conta

```sql
UPDATE contas SET saldo = saldo - 100 WHERE id = 1;
```

O `saldo - 100` é calculado sobre o valor atual, com a linha já travada. Se outra transação estiver alterando a mesma linha, esta espera e depois usa o valor novo. É a solução mais simples, e deve ser a primeira opção sempre que a conta couber em um `UPDATE`.

### Solução 2: travar na leitura (pessimista)

Quando existe uma regra no meio, que precisa rodar no programa, trave a linha já no `SELECT`:

```sql
BEGIN;
SELECT saldo FROM contas WHERE id = 1 FOR UPDATE;   -- a segunda transação espera aqui
-- o programa aplica as regras e calcula o saldo novo
UPDATE contas SET saldo = 400 WHERE id = 1;
COMMIT;
```

Quando a segunda transação sai da espera, ela já lê 400, e não 500.

### Solução 3: subir o nível e tentar de novo (otimista)

No PostgreSQL, com repeatable read ou serializable, o banco detecta o conflito e devolve o erro de código `40001`. Cabe ao programa repetir a transação **inteira**, desde a leitura:

```go
func comRetentativa(ctx context.Context, db *sql.DB, fn func(*sql.Tx) error) error {
    const maximo = 5
    var err error
    for i := 0; i < maximo; i++ {
        err = executar(ctx, db, fn)

        var pgErr *pgconn.PgError
        if errors.As(err, &pgErr) && pgErr.Code == "40001" {
            continue // houve conflito: tenta de novo com uma foto nova
        }
        return err // deu certo, ou é um erro de outro tipo
    }
    return fmt.Errorf("desisti depois de %d tentativas: %w", maximo, err)
}

func executar(ctx context.Context, db *sql.DB, fn func(*sql.Tx) error) error {
    tx, err := db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelSerializable})
    if err != nil {
        return err
    }
    defer tx.Rollback()

    if err := fn(tx); err != nil {
        return err
    }
    return tx.Commit()
}
```

O `pgconn` vem do driver [pgx](https://github.com/jackc/pgx). Não adianta repetir só o `UPDATE`: o valor lido já está velho, e é justamente ele que causou o conflito.

## Qual nível usar

- **Read committed** é o padrão da maioria dos bancos e serve para boa parte do dia a dia, desde que você cuide do lost update com um `UPDATE` direto ou `FOR UPDATE`.
- **Repeatable read ou snapshot** é a escolha para relatórios e para qualquer transação que lê várias vezes e precisa que tudo combine.
- **Serializable** é para regras que dependem de várias linhas ao mesmo tempo, como a do plantão. Use junto com a retentativa.
- **Read uncommitted** quase nunca vale a pena. No PostgreSQL, ele nem existe de verdade.

## Resumo

- Isolamento define o quanto uma transação enxerga do que as outras estão fazendo.
- **Dirty read:** ler o que ainda não foi confirmado. **Non-repeatable read:** a mesma linha muda entre duas leituras. **Phantom read:** surgem linhas novas em uma busca repetida. **Lost update:** uma gravação passa por cima da outra.
- Quanto mais alto o nível, menos problemas e mais custo, em espera ou em trabalho refeito.
- O modelo pessimista trava antes e faz esperar. O otimista confere depois e faz recomeçar.
- O mesmo nome de nível se comporta de um jeito em cada banco. O repeatable read do PostgreSQL evita o lost update, e o do MySQL não.

No próximo artigo, a [consistência]({{ site.baseurl }}/consistencia/): o que faz os dados do banco não se contradizerem, e por que uma leitura logo depois de gravar pode trazer o valor antigo.
