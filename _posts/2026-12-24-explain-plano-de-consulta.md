---
layout: post
title: "EXPLAIN: como ler o plano de uma consulta"
date: 2026-12-24 09:00:00 -0300
image: assets/images/posts/explain/capa.jpg
serie: banco-de-dados-indices
parte: 1
author: eu
categories: [ Banco de dados ]
tags: [ explain, índices, estatísticas, postgresql ]
description: "Como ler a saída do EXPLAIN no PostgreSQL: custo, linhas estimadas, a ordem dos passos, a diferença para o EXPLAIN ANALYZE e de onde vêm as estimativas do banco."
featured: false
toc: true
---

Quando você manda uma consulta, diz ao banco **o que** quer, não **como** buscar. Quem decide o caminho é uma parte do banco chamada **planejador** (*planner*): ele compara as opções, como ler a tabela inteira ou usar um índice, e escolhe a que parece mais barata. O `EXPLAIN` mostra essa decisão. Neste artigo você vai aprender a ler um plano, e o resto da série usa isso o tempo todo. Os exemplos rodam no PostgreSQL 16.

Se páginas, heap e índice ainda são novidade, comece por [este artigo]({{ site.baseurl }}/paginas-heap-e-indices/).

## A tabela da série

Todos os artigos desta série usam a mesma tabela, com 3 milhões de pedidos:

```sql
CREATE TABLE pedidos (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cliente_id INT         NOT NULL,
    email      TEXT        NOT NULL,
    status     TEXT        NOT NULL,
    valor      INT         NOT NULL,   -- em centavos
    criado_em  TIMESTAMPTZ NOT NULL
);

SELECT setseed(0.42);   -- para os valores aleatórios saírem iguais aos meus

INSERT INTO pedidos (cliente_id, email, status, valor, criado_em)
SELECT c,
       'cliente' || c || '@exemplo.com',
       CASE WHEN r < 0.95 THEN 'entregue'
            WHEN r < 0.99 THEN 'cancelado'
            ELSE 'pendente' END,
       (random() * 100000)::int,
       timestamptz '2024-01-01' + g * interval '20 seconds'
FROM (
    SELECT g, (random() * 50000)::int AS c, random() AS r
    FROM generate_series(1, 3000000) g
) s;

VACUUM ANALYZE pedidos;
```

O truque para criar muitas linhas é o `generate_series`, que devolve uma linha para cada número do intervalo. O `random()` devolve um número entre 0 e 1, e multiplicar por 100.000 dá um valor nessa faixa. São cerca de 50 mil clientes, com uns 60 pedidos cada, e a tabela ocupa 33.997 páginas (266 MB).

Por enquanto, o único índice é o da chave primária.

## O plano mais simples

```sql
EXPLAIN SELECT * FROM pedidos;
```

```text
 Seq Scan on pedidos  (cost=0.00..63996.70 rows=2999970 width=57)
```

O `EXPLAIN` **não roda a consulta**. Ele só mostra o plano, e por isso responde na hora mesmo que a consulta demore minutos.

![Cada parte da linha do EXPLAIN: o tipo de leitura, o custo até a primeira linha, o custo até a última, a estimativa de linhas e o tamanho médio da linha]({{ site.baseurl }}/assets/images/posts/explain/1-anatomia.svg)

- **Seq Scan**: o banco vai ler a tabela inteira, do começo ao fim.
- **cost=0.00..63996.70**: o custo até devolver a primeira linha e o custo até devolver a última.
- **rows**: quantas linhas ele **acha** que vão sair. É uma estimativa.
- **width**: o tamanho médio de cada linha, em bytes. Com `SELECT id`, cai de 57 para 8.

### Custo não é tempo

É comum ler o custo como milissegundos. Não é. Ele é uma nota, em uma unidade inventada em que ler uma página em sequência custa 1. Dá para refazer a conta deste plano:

```text
33.997 páginas  × 1    (seq_page_cost)   = 33.997
2.999.970 linhas × 0,01 (cpu_tuple_cost) = 29.999,7
                                           --------
                                           63.996,7
```

O custo serve para o banco comparar um plano com outro. Para saber o tempo, é preciso rodar a consulta.

## O primeiro número do custo

Compare duas ordenações:

```sql
EXPLAIN SELECT * FROM pedidos ORDER BY id;
```

```text
 Index Scan using pedidos_pkey on pedidos  (cost=0.43..111911.98 rows=2999970 width=57)
```

```sql
EXPLAIN SELECT * FROM pedidos ORDER BY valor;
```

```text
 Gather Merge  (cost=268075.95..559760.18 rows=2499976 width=57)
   Workers Planned: 2
   ->  Sort  (cost=267075.93..270200.90 rows=1249988 width=57)
         Sort Key: valor
         ->  Parallel Seq Scan on pedidos  (cost=0.00..46496.88 rows=1249988 width=57)
```

Na primeira, o custo inicial é 0,43. O índice da chave primária já está em ordem de `id`, então a primeira linha sai quase de graça.

Na segunda, é 268.075. Não há índice em `valor`, e para saber qual é o menor valor o banco precisa **ler e ordenar tudo antes** de devolver a primeira linha. Um primeiro número alto quer dizer isto: há muito trabalho antes de o resultado começar a sair.

## Leia de dentro para fora

O plano com várias linhas é uma árvore. Quem está mais para dentro roda primeiro e entrega as linhas para quem está em volta.

![Os passos do plano empilhados: Parallel Seq Scan embaixo, depois Sort, Gather Merge e Limit no topo, com uma seta de leitura de baixo para cima]({{ site.baseurl }}/assets/images/posts/explain/2-arvore.svg)

Com um `LIMIT 10` no fim da consulta anterior, a leitura fica assim:

1. **Parallel Seq Scan**: três processos (o principal e dois ajudantes, os *workers*) dividem a leitura da tabela.
2. **Sort**: cada um ordena a sua parte por `valor`.
3. **Gather Merge**: as três partes ordenadas viram uma só.
4. **Limit**: só as 10 primeiras linhas são devolvidas.

## EXPLAIN ANALYZE: rodar e medir

Com `ANALYZE`, o banco **roda a consulta de verdade** e põe o que aconteceu ao lado do que ele previa:

```sql
EXPLAIN ANALYZE SELECT * FROM pedidos WHERE valor > 99000;
```

```text
 Gather  (cost=1000.00..53861.34 rows=32395 width=57) (actual time=0.487..89.725 rows=29711 loops=1)
   Workers Planned: 2
   Workers Launched: 2
   ->  Parallel Seq Scan on pedidos  (cost=0.00..49621.84 rows=13498 width=57) (actual time=0.054..70.666 rows=9904 loops=3)
         Filter: (valor > 99000)
         Rows Removed by Filter: 990096
 Planning Time: 0.061 ms
 Execution Time: 91.037 ms
```

O segundo parêntese é o real: `actual time` está em milissegundos, e `rows` é a contagem verdadeira. Três coisas para olhar:

- **Estimado contra real.** Ele esperava 32.395 linhas e vieram 29.711. Está perto, então a decisão foi tomada com informação boa.
- **loops.** O passo de dentro rodou 3 vezes, uma por processo, e os números dele são a **média de cada vez**. O total é 9.904 × 3, perto de 29.711.
- **Rows Removed by Filter.** Cada processo jogou fora 990.096 linhas. O banco leu 3 milhões para aproveitar 30 mil, um sinal clássico de que falta um índice.

Acrescentando `BUFFERS`, como em `EXPLAIN (ANALYZE, BUFFERS)`, aparece também quantas páginas cada passo leu: `shared hit` para as que estavam no cache do PostgreSQL e `read` para as que vieram de fora dele. É a medida mais estável. O tempo muda conforme a máquina e o cache, e rodar a mesma consulta duas vezes costuma dar tempos bem diferentes. O número de páginas quase não muda.

> **Cuidado:** `EXPLAIN ANALYZE` em um `UPDATE` ou `DELETE` altera os dados de verdade. Rode dentro de uma transação e desfaça no fim: `BEGIN; EXPLAIN ANALYZE DELETE ...; ROLLBACK;`

## De onde vêm as estimativas

O planejador não conta as linhas antes de decidir. Ele usa **estatísticas**: um resumo de cada tabela, montado a partir de uma amostra, com o número de linhas, os valores mais comuns de cada coluna e como o resto se distribui.

```sql
SELECT most_common_vals, most_common_freqs
FROM pg_stats WHERE tablename = 'pedidos' AND attname = 'status';
```

```text
       most_common_vals        |        most_common_freqs
-------------------------------+---------------------------------
 {entregue,cancelado,pendente} | {0.94893336,0.0412,0.009866667}
```

É assim que ele sabe, sem ler a tabela, que `pendente` é cerca de 1% dos pedidos.

Quem atualiza as estatísticas é o comando `ANALYZE`. O PostgreSQL roda esse comando sozinho em segundo plano, pelo *autovacuum*, mas só **algum tempo depois** de muitas linhas mudarem. Logo após uma carga grande, elas estão velhas. Neste teste, com o autovacuum desligado, a tabela tinha 3 linhas quando rodei o `ANALYZE`, e depois inseri mais 2 milhões:

```text
-- antes do ANALYZE
 Seq Scan on eventos  (cost=0.00..11216.41 rows=32433 width=15) (actual ... rows=1999980 loops=1)

-- depois do ANALYZE
 Seq Scan on eventos  (cost=0.00..35811.00 rows=1999933 width=15) (actual ... rows=1999980 loops=1)
```

Antes, ele esperava 32 mil linhas e vieram 2 milhões, um erro de 60 vezes. Numa consulta simples isso não atrapalha, mas num `JOIN` um erro desses pode levar a um plano ruim. Terminou uma carga grande? Rode `ANALYZE` na tabela.

### Uma contagem aproximada de graça

`SELECT count(*)` lê a tabela ou um índice inteiro. Se um número aproximado resolve, como em "cerca de 3 milhões de pedidos", as estatísticas já têm a resposta:

```sql
SELECT reltuples::bigint FROM pg_class WHERE relname = 'pedidos';   -- 2999970
```

O valor real é 3.000.000.

## Resumo

- O `EXPLAIN` mostra o plano sem rodar a consulta. O `EXPLAIN ANALYZE` roda e mede.
- O **custo** é uma nota para comparar planos, não um tempo. O primeiro número é o trabalho antes da primeira linha. O segundo é o total.
- Leia o plano **de dentro para fora**.
- Compare as linhas estimadas com as reais. Uma diferença grande aponta para estatísticas velhas, e `ANALYZE` resolve.
- `Rows Removed by Filter` alto quer dizer que o banco leu muito para aproveitar pouco.
- Use `BUFFERS` para contar páginas, uma medida mais estável que o tempo.

No próximo artigo, os três caminhos que mais aparecem num plano: **Seq Scan, Index Scan e Bitmap Scan**, e como o banco escolhe entre eles.
