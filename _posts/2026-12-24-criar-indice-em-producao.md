---
layout: post
title: "Criar índice em produção sem travar a tabela"
date: 2026-12-24 09:25:00 -0300
image: assets/images/posts/indice-em-producao/capa.jpg
serie: banco-de-dados-indices
parte: 6
author: eu
categories: [ Banco de dados ]
tags: [ índices, create index concurrently, locks, produção, postgresql ]
description: "Por que o CREATE INDEX bloqueia as escritas, como o CREATE INDEX CONCURRENTLY evita isso, o que fazer quando ele falha e quanto cada índice pesa nos INSERTs."
featured: false
toc: true
---

Na sua máquina, criar um índice é um comando de poucos segundos. Em produção, com a tabela recebendo pedidos, esse mesmo comando pode deixar a aplicação parada até terminar. Neste artigo você vai ver por que isso acontece, como evitar com `CONCURRENTLY` e quais são os cuidados.

A tabela é a `pedidos`, de 3 milhões de linhas, criada na [parte 1]({{ site.baseurl }}/explain-plano-de-consulta/).

## O CREATE INDEX comum bloqueia as escritas

Enquanto constrói o índice, o banco precisa que a tabela não mude. Para isso, ele pega uma trava (*lock*) que deixa ler, mas não deixa escrever.

Para ver, abra dois terminais. No primeiro:

```sql
CREATE INDEX pedidos_email_idx ON pedidos (email);   -- leva 2,6 s
```

No segundo, logo em seguida:

```sql
INSERT INTO pedidos (cliente_id, email, status, valor, criado_em)
VALUES (1, 'teste@exemplo.com', 'pendente', 100, now());
-- Time: 2180.412 ms

SELECT count(*) FROM pedidos WHERE id = 5;   -- responde normalmente
```

O `INSERT`, que levaria 1 ou 2 ms, esperou mais de 2 segundos. Em uma tabela de centenas de milhões de linhas, a espera seria de muitos minutos. Cada escrita parada segura uma conexão, as conexões acabam e a aplicação cai, mesmo com as leituras liberadas.

![No CREATE INDEX comum, o INSERT espera até o índice ficar pronto. Com CONCURRENTLY, os INSERTs continuam, e a construção demora mais]({{ site.baseurl }}/assets/images/posts/indice-em-producao/1-trava.svg)

## CONCURRENTLY

```sql
DROP INDEX pedidos_email_idx;
CREATE INDEX CONCURRENTLY pedidos_email_idx ON pedidos (email);   -- leva 3,3 s
```

Repetindo o teste, o `INSERT` levou **1,5 ms**. A construção ficou cerca de 30% mais lenta, e em uma tabela com muito movimento a diferença é maior.

A demora vem de o banco ler a tabela **duas vezes**. A primeira leitura monta o índice. Enquanto isso entram linhas novas, e a segunda leitura pega as que faltaram.

![As etapas do CONCURRENTLY: espera, primeira leitura, espera, segunda leitura, espera e índice válido. Um erro no meio deixa um índice INVALID]({{ site.baseurl }}/assets/images/posts/indice-em-producao/2-etapas.svg)

## Os cuidados

### Uma transação esquecida segura tudo

Entre uma etapa e outra, o banco espera as transações que já estavam abertas terminarem. No teste, deixei uma transação com um `UPDATE` aberta por 8 segundos em outro terminal. O índice, que levaria perto de 2 segundos, levou **9,4**.

Dá para acompanhar o que ele está fazendo:

```sql
SELECT phase, lockers_total, lockers_done
FROM pg_stat_progress_create_index;
```

```text
              phase               | lockers_total | lockers_done
----------------------------------+---------------+--------------
 waiting for writers before build |             1 |            0
```

Uma transação aberta há horas deixa o comando parado por horas. É mais um motivo para manter as [transações curtas]({{ site.baseurl }}/transacao/).

### Ele pode falhar e deixar um índice inválido

Um `CREATE INDEX` comum que falha não deixa rastro. Com `CONCURRENTLY`, sobra um índice pela metade. Por exemplo, ao criar um índice único em uma coluna com valores repetidos:

```sql
CREATE UNIQUE INDEX CONCURRENTLY pedidos_email_unico ON pedidos (email);
```

```text
ERROR:  could not create unique index "pedidos_email_unico"
DETAIL:  Key (email)=(cliente3357@exemplo.com) is duplicated.
```

O comando deu erro, mas o índice existe:

```sql
SELECT indexrelid::regclass, indisvalid FROM pg_index WHERE NOT indisvalid;
```

```text
     indexrelid      | indisvalid
---------------------+------------
 pedidos_email_unico | f
```

As consultas não usam um índice inválido, mas ele ocupa espaço e pode continuar sendo atualizado a cada escrita. Apague e crie de novo, ou use `REINDEX INDEX CONCURRENTLY` depois de corrigir a causa:

```sql
DROP INDEX CONCURRENTLY pedidos_email_unico;
```

Cuidado com `CREATE INDEX CONCURRENTLY IF NOT EXISTS`: se sobrou um índice inválido com aquele nome, ele conta como existente, e o comando não faz nada.

### Não funciona dentro de uma transação

```text
ERROR:  CREATE INDEX CONCURRENTLY cannot run inside a transaction block
```

Muitas ferramentas de migração rodam cada arquivo dentro de uma transação. Procure a opção de desligar isso para aquela migração e deixe o `CREATE INDEX CONCURRENTLY` sozinho no arquivo. No `goose`, muito usado em Go, é uma anotação no topo:

```sql
-- +goose NO TRANSACTION

-- +goose Up
CREATE INDEX CONCURRENTLY pedidos_email_idx ON pedidos (email);

-- +goose Down
DROP INDEX CONCURRENTLY pedidos_email_idx;
```

Quando a tabela acabou de ser criada ou ninguém escreve nela, o `CREATE INDEX` comum é melhor: mais rápido e sem esses cuidados.

## Quanto custa ter o índice

Criar é só o começo. Todo `INSERT` precisa atualizar todos os índices da tabela. Inserindo 500 mil linhas em uma cópia da tabela:

| Índices na tabela | Tempo |
|---|---|
| nenhum | 0,4 s |
| 1 | 1,2 s |
| 3 | 4,6 s |
| 5 | 5,6 s |

Com 5 índices, a mesma carga levou 13 vezes mais. Por isso, vale procurar os que ninguém usa. O PostgreSQL conta quantas vezes cada um foi lido:

```sql
SELECT indexrelid::regclass AS indice,
       idx_scan             AS vezes_usado,
       pg_size_pretty(pg_relation_size(indexrelid)) AS tamanho
FROM pg_stat_user_indexes
ORDER BY idx_scan, pg_relation_size(indexrelid) DESC;
```

Antes de apagar um índice com zero uso, confira três coisas:

- **Ele garante uma regra?** Índices de chave primária e `UNIQUE` impedem repetição, mesmo que nenhuma consulta os use.
- **Desde quando a contagem está valendo?** Ela pode ter sido zerada há pouco tempo, e um relatório mensal só aparece uma vez por mês.
- **Existe uma réplica?** Cada servidor conta o próprio uso. Um índice parado no primário pode ser essencial na réplica.

Para apagar em produção, use `DROP INDEX CONCURRENTLY`. O `DROP INDEX` comum é rápido, mas pega uma trava que bloqueia até as leituras. Se ele precisar esperar uma consulta longa terminar, tudo que chegar depois entra na fila atrás dele.

## Resumo

- O `CREATE INDEX` comum deixa ler, mas **bloqueia as escritas** até terminar.
- `CREATE INDEX CONCURRENTLY` não bloqueia. Em troca, demora mais e espera as transações abertas.
- Se falhar, fica um índice **INVALID**, que precisa ser apagado ou refeito.
- Ele não roda dentro de uma transação, então ajuste a sua ferramenta de migração.
- Cada índice deixa as escritas mais lentas. Procure os que não são usados em `pg_stat_user_indexes`.

No próximo artigo, fechando a série, uma estrutura que responde "**isso não existe**" sem nem consultar o banco: o Bloom filter.
