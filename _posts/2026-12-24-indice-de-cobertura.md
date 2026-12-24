---
layout: post
title: "Índice de cobertura: responder sem ir à tabela"
date: 2026-12-24 09:20:00 -0300
image: assets/images/posts/indice-de-cobertura/capa.jpg
serie: banco-de-dados-indices
parte: 5
author: eu
categories: [ Banco de dados ]
tags: [ índices, index only scan, include, vacuum, postgresql ]
description: "O que é um Index Only Scan, como o INCLUDE coloca colunas extras no índice, por que o VACUUM interfere nisso e quando o ganho compensa o espaço."
featured: false
toc: true
---

Usar um índice tem duas etapas: achar as entradas no índice e buscar as linhas no heap. Na maioria das consultas, a cara é a segunda. Se o índice já tiver **todas** as colunas que a consulta pede, dá para pular essa etapa. Neste artigo você vai ver como montar um índice assim, quanto se ganha e o que pode estragar o resultado.

A tabela é a `pedidos`, criada na [parte 1]({{ site.baseurl }}/explain-plano-de-consulta/), com um índice só em `cliente_id`:

```sql
DROP INDEX IF EXISTS pedidos_cliente_valor_idx, pedidos_valor_idx;
CREATE INDEX pedidos_cliente_idx ON pedidos (cliente_id);
VACUUM ANALYZE pedidos;
```

## Index Scan e Index Only Scan

Vamos ler os pedidos dos clientes de id menor que 500, cerca de 30 mil linhas. Primeiro, só o `cliente_id`:

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT cliente_id FROM pedidos WHERE cliente_id < 500;
```

```text
 Index Only Scan using pedidos_cliente_idx on pedidos (actual time=0.060..2.072 rows=30156 loops=1)
   Index Cond: (cliente_id < 500)
   Heap Fetches: 0
   Buffers: shared hit=910 read=28
 Execution Time: 3.269 ms
```

O **Index Only Scan** respondeu só com o índice. Agora, com mais uma coluna:

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT cliente_id, valor FROM pedidos WHERE cliente_id < 500;
```

```text
 Bitmap Heap Scan on pedidos (actual time=4.894..75.768 rows=30156 loops=1)
   Recheck Cond: (cliente_id < 500)
   Heap Blocks: exact=19998
   Buffers: shared hit=3934 read=16092
   ->  Bitmap Index Scan on pedidos_cliente_idx (actual time=2.029..2.029 rows=30156 loops=1)
         Index Cond: (cliente_id < 500)
 Execution Time: 77.014 ms
```

De 3 ms para 77 ms. O índice achou as linhas em 2 ms, e o resto do tempo foi para buscar o `valor` em **19.998 páginas** do heap.

## INCLUDE: levar uma coluna de carona

Desde a versão 11, o PostgreSQL permite incluir colunas no índice só para ficarem guardadas ali:

```sql
CREATE INDEX pedidos_cliente_inc_idx ON pedidos (cliente_id) INCLUDE (valor);
VACUUM ANALYZE pedidos;
```

- `cliente_id` é a **coluna-chave**: define a ordem do índice e serve para buscar.
- `valor` é uma coluna **incluída** (*non-key*): fica guardada nas folhas, não influencia a ordem e não serve para navegar na árvore.

![Com o índice só em cliente_id, o banco acha a entrada e vai ao heap buscar o valor. Com INCLUDE, o valor já está na entrada do índice]({{ site.baseurl }}/assets/images/posts/indice-de-cobertura/1-include.svg)

A mesma consulta com `cliente_id` e `valor`:

```text
 Index Only Scan using pedidos_cliente_inc_idx on pedidos (actual time=0.012..3.747 rows=30156 loops=1)
   Index Cond: (cliente_id < 500)
   Heap Fetches: 0
   Buffers: shared hit=913 read=82
 Execution Time: 5.197 ms
```

De 77 ms para **5 ms**, e de 20.026 para 995 páginas. Um índice que tem tudo de que a consulta precisa se chama **índice de cobertura** (*covering index*).

Basta **uma** coluna de fora para perder o efeito. Com `SELECT cliente_id, valor, status`, o banco volta ao heap e às 20 mil páginas. É mais um motivo para não usar `SELECT *` por hábito.

### INCLUDE ou índice composto?

Um índice em `(cliente_id, valor)`, como o do [artigo anterior]({{ site.baseurl }}/indice-composto/), também cobre essa consulta. A diferença está no que mais você precisa:

- Vai **filtrar ou ordenar** por `valor`? Coloque na chave. Com `INCLUDE`, uma condição em `valor` só é conferida entrada por entrada.
- Só quer **ler** o `valor`? Use `INCLUDE`. Ele deixa clara a intenção e aceita tipos que uma B-tree não sabe ordenar.
- O índice é `UNIQUE`? Aí o `INCLUDE` é o caminho. `UNIQUE (email) INCLUDE (nome)` garante que o e-mail não se repete. `UNIQUE (email, nome)` garantiria só o par.

## Heap Fetches e o VACUUM

Há um detalhe do PostgreSQL que explica por que um Index Only Scan às vezes não é tão "only". Um `UPDATE` cria uma versão nova da linha e deixa a antiga no lugar, e cada transação pode enxergar uma versão diferente, como vimos em [isolamento]({{ site.baseurl }}/isolamento/). O índice não sabe quais versões a sua transação pode ver. Essa informação está no heap.

Para não ir até lá sempre, o PostgreSQL mantém o **mapa de visibilidade** (*visibility map*). Ele diz, para cada página do heap, se todas as linhas dela são visíveis para todo mundo.

![Páginas marcadas com 1 no mapa dispensam a ida ao heap. As marcadas com 0 mudaram desde o último VACUUM e precisam ser conferidas]({{ site.baseurl }}/assets/images/posts/indice-de-cobertura/2-mapa-de-visibilidade.svg)

Quem marca as páginas é o `VACUUM`. Qualquer escrita na página desmarca. Veja o efeito de alterar 6 mil linhas, com o autovacuum desligado para o teste:

```sql
ALTER TABLE pedidos SET (autovacuum_enabled = false);
UPDATE pedidos SET status = 'entregue' WHERE cliente_id < 100;
```

```text
 Index Only Scan using pedidos_cliente_inc_idx on pedidos (actual time=0.011..29.458 rows=30156 loops=1)
   Heap Fetches: 14127
   Buffers: shared hit=13584 read=65 dirtied=100
 Execution Time: 30.758 ms
```

O plano ainda diz `Index Only Scan`, mas o `Heap Fetches` mostra **14.127 idas ao heap**. Depois de um `VACUUM`, volta a zero:

```sql
VACUUM pedidos;
ALTER TABLE pedidos RESET (autovacuum_enabled);
```

```text
   Heap Fetches: 0
   Buffers: shared hit=1040
 Execution Time: 4.202 ms
```

No dia a dia o autovacuum cuida disso. Mas em uma tabela que muda o tempo todo, o ganho do índice de cobertura é menor do que o teste em uma tabela parada faz parecer.

## O preço

| Índice | Tamanho |
|---|---|
| `(cliente_id)` | 20 MB |
| `(cliente_id) INCLUDE (valor)` | 64 MB |

O índice ficou 3 vezes maior por causa de uma coluna de 4 bytes. O motivo é a compactação de valores repetidos: com 60 pedidos por cliente, o índice simples guarda cada `cliente_id` poucas vezes. Índices com `INCLUDE` não têm essa compactação.

Um índice maior também disputa espaço na memória. Se ele deixa de caber no cache, parte do ganho some em leituras de disco. E um `UPDATE` em `valor`, que antes podia passar sem tocar em nenhum índice, agora sempre mexe neste.

Por isso, inclua uma ou duas colunas pequenas, para uma consulta que roda muito e traz muitas linhas. Para buscar um registro só, a ida ao heap custa uma página, e o ganho não paga o espaço.

## Resumo

- Buscar as linhas no heap costuma ser a parte cara de usar um índice.
- O **Index Only Scan** acontece quando o índice tem todas as colunas que a consulta usa.
- `INCLUDE` guarda uma coluna no índice só para leitura. Para filtrar ou ordenar, ela precisa estar na chave.
- `Heap Fetches` maior que zero quer dizer que o banco foi ao heap mesmo assim. O `VACUUM` resolve.
- O índice cresce, às vezes muito. Use para consultas frequentes que trazem muitas linhas.

No próximo artigo, como **criar um índice em produção** sem parar as escritas da tabela.
