---
layout: post
title: "Índice composto: por que a ordem das colunas importa"
date: 2026-12-24 09:15:00 -0300
image: assets/images/posts/indice-composto/capa.jpg
serie: banco-de-dados-indices
parte: 4
author: eu
categories: [ Banco de dados ]
tags: [ índices, índice composto, postgresql ]
description: "Como funciona um índice com mais de uma coluna, quais consultas ele atende, por que a ordem das colunas muda o custo e quando é melhor ter dois índices separados."
featured: false
toc: true
---

Quase toda consulta de verdade filtra por mais de uma coluna: os pedidos de um cliente acima de um valor, as mensagens de uma conversa em ordem de data. Você pode criar um índice para cada coluna ou um só com as duas. Neste artigo você vai ver a diferença, e por que um índice em `(a, b)` não é a mesma coisa que um em `(b, a)`.

A tabela é a `pedidos`, criada na [parte 1]({{ site.baseurl }}/explain-plano-de-consulta/). A consulta do artigo são os pedidos do cliente 42 acima de R$ 900,00 (o valor está em centavos).

## Com dois índices separados

```sql
DROP INDEX IF EXISTS pedidos_email_idx, pedidos_criado_em_idx, pedidos_status_idx,
    pedidos_email_lower_idx, pedidos_email_like_idx, pedidos_pendentes_idx;

CREATE INDEX IF NOT EXISTS pedidos_cliente_idx ON pedidos (cliente_id);
CREATE INDEX pedidos_valor_idx ON pedidos (valor);
VACUUM ANALYZE pedidos;

EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM pedidos WHERE cliente_id = 42 AND valor > 90000;
```

```text
 Bitmap Heap Scan on pedidos (actual time=0.031..0.171 rows=7 loops=1)
   Recheck Cond: (cliente_id = 42)
   Filter: (valor > 90000)
   Rows Removed by Filter: 53
   Heap Blocks: exact=60
   Buffers: shared hit=59 read=4
   ->  Bitmap Index Scan on pedidos_cliente_idx (actual time=0.018..0.018 rows=60 loops=1)
         Index Cond: (cliente_id = 42)
 Execution Time: 0.202 ms
```

O banco usou **só um** dos índices. Pelo cliente ele chega a 60 linhas, e buscar essas 60 e descartar as que não servem é mais barato que ler também o índice de `valor`, onde 300 mil linhas passam de 90.000. O preço foram 53 linhas buscadas no heap para nada (`Rows Removed by Filter`).

Quando nenhuma das duas condições filtra bem sozinha, ele combina os dois índices com um `BitmapAnd`, como vimos na [parte 2]({{ site.baseurl }}/seq-scan-index-scan-e-bitmap-scan/).

## Com um índice composto

```sql
DROP INDEX pedidos_cliente_idx, pedidos_valor_idx;
CREATE INDEX pedidos_cliente_valor_idx ON pedidos (cliente_id, valor);
VACUUM ANALYZE pedidos;
```

A mesma consulta:

```text
 Index Scan using pedidos_cliente_valor_idx on pedidos (actual time=0.039..0.047 rows=7 loops=1)
   Index Cond: ((cliente_id = 42) AND (valor > 90000))
   Buffers: shared hit=7 read=3
 Execution Time: 0.062 ms
```

De 63 para **10 páginas**. As duas condições estão no `Index Cond`: o índice resolveu tudo e o banco só foi ao heap buscar as 7 linhas que interessam.

## A regra da esquerda para a direita

Um índice composto fica ordenado pela primeira coluna e, dentro de cada valor dela, pela segunda. É como uma lista telefônica: por sobrenome e, dentro de cada sobrenome, por nome.

![No índice (cliente_id, valor), as entradas do cliente 42 formam um bloco só. As entradas com valor 500 ficam espalhadas]({{ site.baseurl }}/assets/images/posts/indice-composto/1-ordem.svg)

Achar todos os "Silva" é fácil. Achar todas as pessoas chamadas "Ana" exige ler a lista inteira, porque há uma Ana em cada sobrenome. No índice é igual:

| Condição | Usa o índice `(cliente_id, valor)`? | Páginas |
|---|---|---|
| `cliente_id = 42 AND valor > 90000` | sim, as duas colunas | 10 |
| `cliente_id = 42` | sim, só a primeira | 63 |
| `valor = 500` | não, Seq Scan | 33.997 |
| `cliente_id = 42 OR valor = 500` | não, Seq Scan | 33.997 |

O índice composto **substitui** o de `cliente_id` sozinho, porque atende as mesmas buscas. Ter os dois geralmente é desperdício. Mas ele não substitui o de `valor`.

O `OR` é o caso que mais surpreende. As linhas com `valor = 500` podem ser de qualquer cliente, e para achá-las o banco teria que ler tudo. Se vai ler tudo, a outra metade da condição não ajuda.

> A partir do PostgreSQL 18, o banco consegue, em alguns casos, usar o índice mesmo sem a primeira coluna, pulando de valor em valor dela (*skip scan*). Só compensa quando a primeira coluna tem **poucos valores diferentes**. Com 50 mil clientes, a regra acima continua valendo.

## Qual coluna vem primeiro

As duas ordens atendem a consulta com `AND`. Mas veja a mesma busca com o índice invertido, em `(valor, cliente_id)`:

```text
 Index Scan using pedidos_valor_cliente_idx on pedidos (actual time=0.189..7.606 rows=7 loops=1)
   Index Cond: ((valor > 90000) AND (cliente_id = 42))
   Buffers: shared hit=7 read=821
 Execution Time: 7.627 ms
```

![Com cliente_id primeiro, o banco vai direto ao bloco do cliente e lê 10 páginas. Com valor primeiro, percorre todos os valores acima de 90000 e lê 828]({{ site.baseurl }}/assets/images/posts/indice-composto/2-igualdade-primeiro.svg)

São **828 páginas** em vez de 10. O `Index Cond` mostra as duas condições nos dois casos, então só o `BUFFERS` revela a diferença. Com `valor` na frente, o banco vai até 90.000 e percorre **todas** as entradas dali em diante, de todos os clientes, procurando o 42.

Daí vem a regra prática: **primeiro as colunas comparadas com `=`, depois a que usa faixa** (`>`, `<`, `BETWEEN`). A igualdade leva a um bloco só, e a faixa escolhe um pedaço dentro dele.

## O índice também entrega ordenado

Dentro de cada cliente, os valores já estão em ordem. Os 5 maiores pedidos do cliente 42 saem sem ordenar nada:

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM pedidos WHERE cliente_id = 42 ORDER BY valor DESC LIMIT 5;
```

```text
 Limit (actual time=0.011..0.017 rows=5 loops=1)
   Buffers: shared hit=8
   ->  Index Scan Backward using pedidos_cliente_valor_idx on pedidos (actual time=0.011..0.016 rows=5 loops=1)
         Index Cond: (cliente_id = 42)
 Execution Time: 0.027 ms
```

Não há passo de `Sort`. O banco foi até o fim do bloco do cliente 42 e leu 5 entradas de trás para a frente. É o índice ideal para telas do tipo "os últimos 20 pedidos deste cliente": `(cliente_id, criado_em)`.

## E as consultas só pela segunda coluna?

Se elas também são frequentes, crie um índice separado para a segunda coluna e mantenha o composto:

```sql
CREATE INDEX pedidos_valor_idx ON pedidos (valor);
ANALYZE pedidos;
```

Agora `valor = 500` lê 41 páginas. E até o `OR` se resolve, com 104 páginas: o banco usa o composto para o cliente, o outro para o valor, e soma os dois mapas.

```text
 Bitmap Heap Scan on pedidos (actual time=0.199..0.310 rows=98 loops=1)
   Recheck Cond: ((cliente_id = 42) OR (valor = 500))
   ->  BitmapOr (actual time=0.181..0.182 rows=0 loops=1)
         ->  Bitmap Index Scan on pedidos_cliente_valor_idx (actual time=0.114..0.114 rows=60 loops=1)
         ->  Bitmap Index Scan on pedidos_valor_idx (actual time=0.065..0.065 rows=38 loops=1)
 Execution Time: 0.341 ms
```

O preço é o de sempre: mais espaço e escritas mais lentas. O composto ocupa 64 MB, e o de `valor`, 22 MB. A diferença não vem só da coluna a mais. Quando um valor se repete, o PostgreSQL o guarda uma vez só, com a lista de linhas. Os pares cliente e valor quase nunca se repetem, então não há o que economizar.

## Resumo

- O índice composto é ordenado pela **primeira coluna** e, dentro dela, pela segunda.
- `(a, b)` atende buscas por `a` e por `a AND b`. Não atende bem buscas só por `b`, nem `a OR b`.
- Colunas com **igualdade primeiro**, faixa depois. No exemplo, 10 páginas contra 828.
- A segunda coluna também serve para o `ORDER BY`, sem precisar ordenar.
- Se a segunda coluna também é buscada sozinha, ela precisa do próprio índice.

No próximo artigo, como colocar no índice uma coluna que **não serve para buscar**, só para evitar a ida ao heap.
