---
layout: post
title: "Seq Scan, Index Scan e Bitmap Scan: como o banco escolhe"
date: 2026-12-24 09:05:00 -0300
image: assets/images/posts/tipos-de-scan/capa.jpg
serie: banco-de-dados-indices
parte: 2
author: eu
categories: [ Banco de dados ]
tags: [ índices, seq scan, index scan, bitmap scan, postgresql ]
description: "Os três caminhos que o PostgreSQL usa para achar linhas, por que ler a tabela inteira às vezes é o mais rápido e como o bitmap junta dois índices numa consulta só."
featured: false
toc: true
---

Criar um índice não obriga o banco a usá-lo. Para a mesma coluna e o mesmo índice, o PostgreSQL pode escolher três caminhos diferentes, dependendo de **quantas linhas** a consulta traz. Neste artigo você vai ver os três, o que cada um custa e por que ler a tabela inteira às vezes é a melhor opção.

Os exemplos usam a tabela `pedidos`, de 3 milhões de linhas e 33.997 páginas, criada no [artigo anterior]({{ site.baseurl }}/explain-plano-de-consulta/), agora com um índice em `valor`:

```sql
CREATE INDEX pedidos_valor_idx ON pedidos (valor);
VACUUM ANALYZE pedidos;
```

![Seq Scan lê todas as páginas em ordem. Index Scan vai ao heap uma vez por linha. Bitmap Scan anota as páginas primeiro e passa pelo heap uma vez]({{ site.baseurl }}/assets/images/posts/tipos-de-scan/1-tres-caminhos.svg)

## Index Scan: poucas linhas

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM pedidos WHERE id = 1000;
```

```text
 Index Scan using pedidos_pkey on pedidos (actual time=0.075..0.075 rows=1 loops=1)
   Index Cond: (id = 1000)
   Buffers: shared hit=4 read=3
 Execution Time: 0.103 ms
```

O banco desce a árvore do índice, acha o endereço da linha (o ctid) e vai ao heap buscá-la. Se a condição traz mais de uma linha, ele repete: volta ao índice, pega o próximo endereço, vai ao heap de novo. **Uma ida ao heap para cada linha.**

Para poucas linhas, é o melhor caminho. Com muitas, essas idas pesam, porque cada linha pode estar em uma página diferente. É um **acesso aleatório**: o banco pula de um canto para outro da tabela, e pode até voltar várias vezes à mesma página.

## Seq Scan: quase todas as linhas

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM pedidos WHERE valor > 10000;
```

```text
 Seq Scan on pedidos (actual time=0.014..277.633 rows=2699224 loops=1)
   Filter: (valor > 10000)
   Rows Removed by Filter: 300776
   Buffers: shared hit=16132 read=17865
 Execution Time: 380.311 ms
```

O índice em `valor` existe, mas o banco leu a tabela inteira. E fez certo: a consulta traz 90% das linhas, então ele teria que passar por todas as páginas do heap de qualquer jeito. Usar o índice só acrescentaria trabalho.

Ler em sequência também é mais barato por página, porque o sistema operacional percebe o padrão e já traz as próximas. O PostgreSQL leva isso em conta: na configuração padrão, uma página fora de ordem (`random_page_cost`) custa 4 vezes uma página em sequência (`seq_page_cost`).

## Bitmap Scan: o meio do caminho

E quando são linhas demais para ir de uma em uma, mas de menos para ler tudo?

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM pedidos WHERE valor > 99000;
```

```text
 Bitmap Heap Scan on pedidos (actual time=5.678..79.175 rows=29711 loops=1)
   Recheck Cond: (valor > 99000)
   Heap Blocks: exact=19855
   Buffers: shared hit=4572 read=15313
   ->  Bitmap Index Scan on pedidos_valor_idx (actual time=2.514..2.514 rows=29711 loops=1)
         Index Cond: (valor > 99000)
         Buffers: shared hit=6 read=24
 Execution Time: 80.637 ms
```

São dois passos:

1. **Bitmap Index Scan:** o banco percorre o índice, mas **não vai ao heap**. Só anota onde estão as linhas em um mapa de bits na memória, organizado por página.
2. **Bitmap Heap Scan:** com o mapa pronto, passa pelo heap uma vez, **em ordem de página**, lendo só as marcadas.

Cada página é lida uma única vez, mesmo que tenha várias linhas que interessam. Aqui foram 29.711 linhas em 19.855 páginas.

O `Recheck Cond` aparece porque o mapa pode ficar grande demais para a memória disponível (`work_mem`). Quando isso acontece, o banco passa a guardar só a página, sem dizer quais linhas, e precisa conferir a condição de novo em cada linha dela. O `exact` em `Heap Blocks` diz que aqui não foi preciso.

## Quanto custa escolher errado

O PostgreSQL deixa desligar cada caminho, o que é ótimo para estudar. Pedi `valor > 50000`, metade da tabela, e forcei o Index Scan:

```sql
SET enable_seqscan = off;
SET enable_bitmapscan = off;

EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM pedidos WHERE valor > 50000;

RESET enable_seqscan;
RESET enable_bitmapscan;
```

| Caminho para 1,5 milhão de linhas | Páginas lidas | Tempo |
|---|---|---|
| Bitmap Scan (o que o banco escolheu) | 35.369 | 376 ms |
| Index Scan (forçado) | 1.499.739 | 4.041 ms |

A tabela inteira tem 33.997 páginas, e o Index Scan acessou **1,5 milhão**: a mesma página foi visitada dezenas de vezes, uma para cada linha. "Usar o índice" saiu 10 vezes mais lento.

Essas opções `enable_*` servem para testar. Não deixe nenhuma desligada em produção.

![Uma escala de quantas linhas a consulta traz: Index Scan para poucas, Bitmap Scan no meio e Seq Scan para quase tudo]({{ site.baseurl }}/assets/images/posts/tipos-de-scan/3-escala.svg)

### A ordem física também conta

Não existe uma porcentagem fixa em que o banco troca de caminho. Um dos motivos é o quanto a ordem das linhas no disco acompanha a do índice, a `correlation` que vimos em [chave primária e índice secundário]({{ site.baseurl }}/chave-primaria-e-indice-secundario/).

Em `pedidos`, os ids foram inseridos em ordem, então ids vizinhos estão na mesma página. `WHERE id < 100` traz 99 linhas com um Index Scan e lê só 5 páginas. Já os valores estão espalhados: `WHERE valor = 500` traz 38 linhas, em 38 páginas diferentes, e o banco prefere o bitmap mesmo para tão pouco.

## Juntando dois índices

O mapa de bits tem outra vantagem: dá para **combinar** mapas. Com um segundo índice:

```sql
CREATE INDEX pedidos_cliente_idx ON pedidos (cliente_id);
ANALYZE pedidos;

EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM pedidos WHERE valor > 99000 AND cliente_id < 500;
```

```text
 Bitmap Heap Scan on pedidos (actual time=5.980..6.558 rows=302 loops=1)
   Recheck Cond: ((valor > 99000) AND (cliente_id < 500))
   Heap Blocks: exact=301
   Buffers: shared hit=267 read=92
   ->  BitmapAnd (actual time=5.829..5.831 rows=0 loops=1)
         ->  Bitmap Index Scan on pedidos_valor_idx (actual time=2.535..2.536 rows=29711 loops=1)
               Index Cond: (valor > 99000)
         ->  Bitmap Index Scan on pedidos_cliente_idx (actual time=2.250..2.250 rows=30156 loops=1)
               Index Cond: (cliente_id < 500)
 Execution Time: 6.600 ms
```

![Um mapa de bits para cada condição. No resultado do AND, só ficam ligadas as páginas presentes nos dois]({{ site.baseurl }}/assets/images/posts/tipos-de-scan/2-bitmap-and.svg)

Cada índice sozinho traz cerca de 30 mil linhas. O banco montou um mapa para cada um, ficou só com o que aparece nos dois e foi ao heap buscar **302 linhas**. Com `OR` ele faz o mesmo, mas soma os mapas (`BitmapOr`).

O desenho simplifica: enquanto cabe na memória, o mapa guarda também a posição da linha, não só a página.

Funciona bem, mas o banco ainda precisa ler dois índices. Se as duas colunas são sempre filtradas juntas, um índice só com as duas costuma ser melhor. É o assunto da parte 4.

## O LIMIT muda a conta

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM pedidos WHERE valor > 99000 LIMIT 10;
```

```text
 Limit (actual time=0.010..0.218 rows=10 loops=1)
   Buffers: shared hit=6 read=2
   ->  Seq Scan on pedidos (actual time=0.009..0.215 rows=10 loops=1)
         Filter: (valor > 99000)
         Rows Removed by Filter: 631
 Execution Time: 0.227 ms
```

É a mesma condição de antes, mas agora com Seq Scan, e em 0,2 ms. Como 1 em cada 100 linhas serve, basta ler o começo da tabela até juntar 10: foram 8 páginas. Ver um Seq Scan no plano não é motivo para susto. Olhe quantas páginas ele leu.

## Resumo

- **Index Scan:** uma ida ao heap por linha. Ótimo para poucas linhas.
- **Seq Scan:** lê a tabela toda em ordem. Melhor quando a consulta traz boa parte dela.
- **Bitmap Scan:** anota as páginas pelo índice e passa pelo heap uma vez. É o meio do caminho, e permite combinar índices com `AND` e `OR`.
- A escolha depende de quantas linhas saem, de como elas estão espalhadas no disco e do `LIMIT`.
- Forçar o índice pode ser bem pior: no exemplo, 1,5 milhão de acessos a páginas em vez de 35 mil.

No próximo artigo, o outro lado: consultas que trazem poucas linhas, têm índice na coluna e **mesmo assim o banco não usa**.
