---
layout: post
title: "Atomicidade: ou acontece tudo, ou não acontece nada"
date: 2026-12-21 10:05:00 -0300
image: assets/images/posts/atomicidade/capa.jpg
serie: banco-de-dados-acid
parte: 2
author: eu
categories: [ Banco de dados ]
tags: [ atomicidade, transação, acid, rollback, wal ]
description: "Entenda o que é atomicidade, o que acontece quando o banco cai no meio de uma transação, como ele consegue desfazer tudo e o que essa garantia não cobre."
featured: false
toc: true
---

No [artigo anterior]({{ site.baseurl }}/transacao/) vimos que uma transação junta várias queries em uma única unidade de trabalho. A **atomicidade** é a garantia que faz essa unidade ser de verdade: ou todas as queries valem, ou nenhuma vale. Neste artigo você vai ver o que isso evita, como o banco consegue cumprir a promessa mesmo quando a energia cai e onde essa garantia termina.

## O que é atomicidade

O nome vem de "átomo", no sentido original da palavra: aquilo que **não pode ser dividido**. Uma transação atômica não tem meio-termo. Ela não pode ficar 50% feita.

Voltando à transferência de 100 da Ana para o Bruno, são dois `UPDATE`:

```sql
BEGIN;
UPDATE contas SET saldo = saldo - 100 WHERE id = 1;   -- tira da Ana
-- e se o servidor cair exatamente aqui?
UPDATE contas SET saldo = saldo + 100 WHERE id = 2;   -- soma no Bruno
COMMIT;
```

![Sem atomicidade, a queda no meio deixa Ana com 400 e Bruno com 200, e 100 somem. Com atomicidade, os saldos voltam para 500 e 200]({{ site.baseurl }}/assets/images/posts/atomicidade/1-tudo-ou-nada.svg)

Sem atomicidade, a Ana ficaria com 400, o Bruno continuaria com 200, e 100 teriam sumido. E o pior: nada no banco diria que algo deu errado. Só alguém somando os saldos descobriria.

Com atomicidade, a transação que não chegou ao `COMMIT` é desfeita por inteiro. A transferência não aconteceu, o que é ruim, mas é um estado **correto**: basta tentar de novo.

No passo a passo abaixo dá para ver os dois finais, com a queda e sem ela:

<div class="slides-frame"><iframe src="{{ site.baseurl }}/assets/slides/atomicidade/transferencia-com-falha.html" title="Passo a passo: uma transferência que falha no meio" loading="lazy" allowfullscreen></iframe></div>
<p class="slides-hint">Clique no slide e use as setas (ou → no teclado) para avançar. <a href="{{ site.baseurl }}/assets/slides/atomicidade/transferencia-com-falha.html" target="_blank">Abrir em tela cheia</a></p>

## Três jeitos de falhar

A garantia vale para qualquer motivo que impeça a transação de chegar ao fim.

**1. Um comando dá erro.** A Ana tenta transferir 600, mas só tem 500, e a tabela tem um `CHECK (saldo >= 0)`. Vamos somar no Bruno primeiro, para ver a mudança sendo desfeita:

```sql
BEGIN;
UPDATE contas SET saldo = saldo + 600 WHERE id = 2;   -- funciona, Bruno: 800
UPDATE contas SET saldo = saldo - 600 WHERE id = 1;   -- ERRO: viola o CHECK
COMMIT;

SELECT titular, saldo FROM contas ORDER BY id;
```

Resultado no PostgreSQL:

```text
 titular | saldo
---------+-------
 Ana     |   500
 Bruno   |   200
```

Os 600 do Bruno também foram desfeitos, mesmo tendo dado certo sozinhos.

**2. O seu programa desiste.** O código descobre no meio do caminho que a conta de destino está bloqueada e chama `ROLLBACK`. O efeito é o mesmo.

**3. Alguma coisa cai.** O programa trava, a rede some ou o servidor do banco desliga. Ninguém chega a pedir o `ROLLBACK`, e mesmo assim o banco desfaz a transação. Quando é só a conexão que cai, ele percebe e desfaz. Quando é o próprio banco que cai, ele resolve isso ao ligar de novo.

## Como o banco consegue desfazer

O terceiro caso é o mais curioso. Se a energia acabou, como o banco sabe, ao voltar, o que estava pela metade?

A resposta é que, antes de considerar uma mudança feita, ele a anota em um **diário** gravado em disco, o log de transações. No PostgreSQL ele se chama **WAL** (*write-ahead log*, "log escrito antes"). O `COMMIT` também é uma anotação nesse diário. Ao ligar de novo, o banco lê o diário e aplica uma regra simples:

![No diário, a transação T1 tem COMMIT e vale. A T2 não tem COMMIT por causa da queda, e é como se nunca tivesse existido]({{ site.baseurl }}/assets/images/posts/atomicidade/2-diario.svg)

- a transação tem um `COMMIT` no diário? A mudança vale;
- não tem? É como se ela nunca tivesse existido.

É por isso que não há meio-termo: tudo depende de **uma única anotação**, que ou está lá, ou não está.

O jeito de "fazer sumir" as mudanças varia de banco para banco:

- **PostgreSQL:** um `UPDATE` não apaga a linha antiga, ele grava uma versão nova ao lado. Se a transação é desfeita, a versão nova é simplesmente ignorada, e uma limpeza posterior, o `VACUUM`, libera o espaço. Por isso o `ROLLBACK` no PostgreSQL é quase instantâneo.
- **MySQL (InnoDB) e Oracle:** a linha é alterada no lugar, e o valor antigo vai para uma área chamada **undo**. Desfazer significa pegar os valores antigos de lá e colocá-los de volta. Aqui, desfazer uma transação que alterou milhões de linhas pode demorar bastante.

## O que a atomicidade não faz

"Tudo ou nada" é uma garantia forte, mas é fácil esperar dela mais do que ela promete.

### Ela não sabe se o seu código está certo

Imagine que alguém passe o id de uma conta que não existe:

```sql
BEGIN;
UPDATE contas SET saldo = saldo - 100 WHERE id = 1;    -- UPDATE 1
UPDATE contas SET saldo = saldo + 100 WHERE id = 99;   -- UPDATE 0
COMMIT;
```

Para o banco, um `UPDATE` que não encontra nenhuma linha **não é um erro**. Os dois comandos rodaram, o `COMMIT` valeu, e os 100 da Ana sumiram. A transação foi perfeitamente atômica e perfeitamente errada.

Em Go, a proteção é conferir quantas linhas mudaram:

```go
res, err := tx.ExecContext(ctx,
    `UPDATE contas SET saldo = saldo + $1 WHERE id = $2`, valor, para)
if err != nil {
    return err
}
linhas, err := res.RowsAffected()
if err != nil {
    return err
}
if linhas != 1 {
    return fmt.Errorf("conta %d não existe", para) // o defer faz o Rollback
}
```

### Ela só cobre o que está no banco

Se no meio da transação o seu programa enviou um e-mail ou chamou a API de um parceiro, o `ROLLBACK` não traz isso de volta. O mais seguro é gravar no banco primeiro, fazer o `COMMIT` e só depois avisar o mundo.

### Um erro no meio nem sempre desfaz tudo sozinho

Esse detalhe muda entre os bancos. Quando um comando falha dentro de uma transação:

- o **PostgreSQL** marca a transação inteira como perdida. Qualquer comando seguinte é recusado, e mesmo que você mande `COMMIT`, ele faz `ROLLBACK`;
- o **MySQL**, na maioria dos erros, desfaz **só aquele comando** e deixa a transação aberta. Se o seu código ignorar o erro e mandar `COMMIT`, o que deu certo antes é gravado.

Ou seja: no MySQL, aquele exemplo dos 600 terminaria com o Bruno em 800 se ninguém olhasse o erro. A regra que funciona em todos é a mesma: **deu erro em qualquer comando, faça `ROLLBACK`**. É o que o `defer tx.Rollback()` com `return err` já garante no nosso código em Go.

## Teste você mesmo

O jeito mais convincente de entender é derrubar o banco no meio. Com Docker, suba um PostgreSQL:

```bash
docker run --name acid -e POSTGRES_PASSWORD=senha -d postgres
docker exec -it acid psql -U postgres
```

Crie a tabela `contas` do [artigo anterior]({{ site.baseurl }}/transacao/), abra uma transação e **não** faça o `COMMIT`:

```sql
BEGIN;
UPDATE contas SET saldo = saldo - 100 WHERE id = 1;
SELECT saldo FROM contas WHERE id = 1;   -- 400
```

Em outro terminal, mate o banco à força e ligue de novo:

```bash
docker kill acid
docker start acid
docker exec -it acid psql -U postgres -c "SELECT * FROM contas ORDER BY id"
```

A Ana está de volta com 500. Agora repita, desta vez com o `COMMIT` antes do `docker kill`: o 400 continua lá. Essa segunda parte já é a **durabilidade**, o D do ACID.

## Resumo

- Atomicidade é a garantia de tudo ou nada: ou todas as queries da transação valem, ou nenhuma vale.
- Ela cobre erro em um comando, `ROLLBACK` pedido pelo programa e queda do servidor.
- O banco consegue isso anotando as mudanças em um diário. Sem um `COMMIT` anotado, a transação não existiu.
- Ela não corrige lógica errada: confira quantas linhas cada `UPDATE` alterou.
- Ela não desfaz o que saiu do banco, como e-mails e chamadas a outras APIs.
- Deu erro em qualquer comando, faça `ROLLBACK`.

Até aqui, só havia uma transação rodando. No próximo artigo, várias rodam **ao mesmo tempo**, mexendo nas mesmas linhas, e aí entra o **isolamento**.
