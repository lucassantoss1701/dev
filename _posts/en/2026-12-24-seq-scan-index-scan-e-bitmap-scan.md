---
layout: post
title: "Seq Scan, Index Scan and Bitmap Scan: how the database chooses"
date: 2026-12-24 09:05:00 -0300
image: assets/images/posts/tipos-de-scan/capa.jpg
serie: banco-de-dados-indices
parte: 2
author: eu
description: "The three paths PostgreSQL uses to find rows, why reading the whole table is sometimes the fastest, and how a bitmap combines two indexes in a single query."
toc: true
---

Creating an index does not force the database to use it. For the same column and the same index, PostgreSQL can choose three different paths, depending on **how many rows** the query returns. In this article you will see all three, what each one costs and why reading the whole table is sometimes the best option.

The examples use the `orders` table, with 3 million rows and 33,997 pages, created in the [previous article]({{ site.baseurl }}/en/explain-plano-de-consulta/), now with an index on `amount`:

```sql
CREATE INDEX orders_amount_idx ON orders (amount);
VACUUM ANALYZE orders;
```

![Seq Scan reads every page in order. Index Scan goes to the heap once per row. Bitmap Scan notes the pages first and goes through the heap once]({{ site.baseurl }}/assets/images/posts/tipos-de-scan/1-tres-caminhos.en.svg)

## Index Scan: few rows

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM orders WHERE id = 1000;
```

```text
 Index Scan using orders_pkey on orders (actual time=0.075..0.075 rows=1 loops=1)
   Index Cond: (id = 1000)
   Buffers: shared hit=4 read=3
 Execution Time: 0.103 ms
```

The database walks down the index tree, finds the row's address (the ctid) and goes to the heap to fetch it. If the condition matches more than one row, it repeats: back to the index, take the next address, go to the heap again. **One trip to the heap per row.**

For a few rows, this is the best path. With many, those trips add up, because each row may be on a different page. This is **random access**: the database jumps from one corner of the table to another, and may even come back to the same page several times.

## Seq Scan: almost every row

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM orders WHERE amount > 10000;
```

```text
 Seq Scan on orders (actual time=0.014..277.633 rows=2699224 loops=1)
   Filter: (amount > 10000)
   Rows Removed by Filter: 300776
   Buffers: shared hit=16132 read=17865
 Execution Time: 380.311 ms
```

The index on `amount` exists, but the database read the whole table. And it was right: the query returns 90% of the rows, so it would have to go through every heap page anyway. Using the index would only add work.

Reading in sequence is also cheaper per page, because the operating system notices the pattern and fetches the next ones ahead of time. PostgreSQL takes that into account: in the default configuration, a page read out of order (`random_page_cost`) costs 4 times a page read in sequence (`seq_page_cost`).

## Bitmap Scan: the middle ground

What if there are too many rows to fetch one by one, but too few to read everything?

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM orders WHERE amount > 99000;
```

```text
 Bitmap Heap Scan on orders (actual time=5.678..79.175 rows=29711 loops=1)
   Recheck Cond: (amount > 99000)
   Heap Blocks: exact=19855
   Buffers: shared hit=4572 read=15313
   ->  Bitmap Index Scan on orders_amount_idx (actual time=2.514..2.514 rows=29711 loops=1)
         Index Cond: (amount > 99000)
         Buffers: shared hit=6 read=24
 Execution Time: 80.637 ms
```

There are two steps:

1. **Bitmap Index Scan:** the database goes through the index, but **does not go to the heap**. It only notes where the rows are in an in-memory map of bits, organized by page.
2. **Bitmap Heap Scan:** with the map ready, it goes through the heap once, **in page order**, reading only the marked ones.

Each page is read only once, even if it has several rows we want. Here it was 29,711 rows in 19,855 pages.

`Recheck Cond` is there because the map can grow too large for the available memory (`work_mem`). When that happens, the database starts storing only the page, without saying which rows, and has to check the condition again on each of its rows. The `exact` in `Heap Blocks` says that was not needed here.

## The price of choosing wrong

PostgreSQL lets you turn each path off, which is great for studying. I asked for `amount > 50000`, half the table, and forced an Index Scan:

```sql
SET enable_seqscan = off;
SET enable_bitmapscan = off;

EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM orders WHERE amount > 50000;

RESET enable_seqscan;
RESET enable_bitmapscan;
```

| Path for 1.5 million rows | Pages read | Time |
|---|---|---|
| Bitmap Scan (what the database chose) | 35,369 | 376 ms |
| Index Scan (forced) | 1,499,739 | 4,041 ms |

The whole table has 33,997 pages, and the Index Scan made **1.5 million** page accesses: the same page was visited dozens of times, once for each row. "Using the index" was 10 times slower.

These `enable_*` options are for testing. Do not leave any of them off in production.

![A scale of how many rows the query returns: Index Scan for a few, Bitmap Scan in the middle and Seq Scan for almost everything]({{ site.baseurl }}/assets/images/posts/tipos-de-scan/3-escala.en.svg)

### Physical order counts too

There is no fixed percentage at which the database switches paths. One reason is how closely the order of the rows on disk follows the order of the index, the `correlation` we saw in [primary key and secondary index]({{ site.baseurl }}/en/chave-primaria-e-indice-secundario/).

In `orders`, ids were inserted in order, so neighboring ids are on the same page. `WHERE id < 100` returns 99 rows with an Index Scan and reads only 5 pages. Amounts, on the other hand, are scattered: `WHERE amount = 500` returns 38 rows, on 38 different pages, and the database prefers the bitmap even for that few.

## Combining two indexes

The bit map has another advantage: maps can be **combined**. With a second index:

```sql
CREATE INDEX orders_customer_idx ON orders (customer_id);
ANALYZE orders;

EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM orders WHERE amount > 99000 AND customer_id < 500;
```

```text
 Bitmap Heap Scan on orders (actual time=5.980..6.558 rows=302 loops=1)
   Recheck Cond: ((amount > 99000) AND (customer_id < 500))
   Heap Blocks: exact=301
   Buffers: shared hit=267 read=92
   ->  BitmapAnd (actual time=5.829..5.831 rows=0 loops=1)
         ->  Bitmap Index Scan on orders_amount_idx (actual time=2.535..2.536 rows=29711 loops=1)
               Index Cond: (amount > 99000)
         ->  Bitmap Index Scan on orders_customer_idx (actual time=2.250..2.250 rows=30156 loops=1)
               Index Cond: (customer_id < 500)
 Execution Time: 6.600 ms
```

![One bit map for each condition. In the AND result, only the pages present in both stay on]({{ site.baseurl }}/assets/images/posts/tipos-de-scan/2-bitmap-and.en.svg)

Each index alone returns about 30 thousand rows. The database built a map for each one, kept only what is in both and went to the heap for **302 rows**. With `OR` it does the same, but adds the maps together (`BitmapOr`).

The drawing is simplified: while it fits in memory, the map also stores the position of the row, not just the page.

It works well, but the database still has to read two indexes. If the two columns are always filtered together, a single index with both is usually better. That is the subject of part 4.

## LIMIT changes the math

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM orders WHERE amount > 99000 LIMIT 10;
```

```text
 Limit (actual time=0.010..0.218 rows=10 loops=1)
   Buffers: shared hit=6 read=2
   ->  Seq Scan on orders (actual time=0.009..0.215 rows=10 loops=1)
         Filter: (amount > 99000)
         Rows Removed by Filter: 631
 Execution Time: 0.227 ms
```

It is the same condition as before, but now with a Seq Scan, and in 0.2 ms. Since 1 in every 100 rows matches, reading the beginning of the table until it has 10 is enough: it took 8 pages. Seeing a Seq Scan in the plan is no reason to panic. Look at how many pages it read.

## Summary

- **Index Scan:** one trip to the heap per row. Great for a few rows.
- **Seq Scan:** reads the whole table in order. Better when the query returns a good part of it.
- **Bitmap Scan:** notes the pages using the index and goes through the heap once. It is the middle ground, and it lets indexes be combined with `AND` and `OR`.
- The choice depends on how many rows come out, how scattered they are on disk and the `LIMIT`.
- Forcing the index can be much worse: in the example, 1.5 million page accesses instead of 35 thousand.

In the next article, the other side: queries that return few rows, have an index on the column and **still the database does not use it**.
