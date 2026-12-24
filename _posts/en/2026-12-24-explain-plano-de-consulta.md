---
layout: post
title: "EXPLAIN: how to read a query plan"
date: 2026-12-24 09:00:00 -0300
image: assets/images/posts/explain/capa.jpg
serie: banco-de-dados-indices
parte: 1
author: eu
description: "How to read EXPLAIN output in PostgreSQL: cost, estimated rows, the order of the steps, how it differs from EXPLAIN ANALYZE, and where the database gets its estimates."
toc: true
---

When you send a query, you tell the database **what** you want, not **how** to get it. The part of the database that decides the path is called the **planner**: it compares the options, such as reading the whole table or using an index, and picks the one that looks cheapest. `EXPLAIN` shows that decision. In this article you will learn how to read a plan, and the rest of the series relies on it all the time. The examples run on PostgreSQL 16.

If pages, the heap and indexes are still new to you, start with [this article]({{ site.baseurl }}/en/paginas-heap-e-indices/).

## The table for this series

Every article in this series uses the same table, with 3 million orders:

```sql
CREATE TABLE orders (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    customer_id INT         NOT NULL,
    email       TEXT        NOT NULL,
    status      TEXT        NOT NULL,
    amount      INT         NOT NULL,   -- in cents
    created_at  TIMESTAMPTZ NOT NULL
);

SELECT setseed(0.42);   -- so your random values match mine

INSERT INTO orders (customer_id, email, status, amount, created_at)
SELECT c,
       'customer' || c || '@example.com',
       CASE WHEN r < 0.95 THEN 'delivered'
            WHEN r < 0.99 THEN 'cancelled'
            ELSE 'pending' END,
       (random() * 100000)::int,
       timestamptz '2024-01-01' + g * interval '20 seconds'
FROM (
    SELECT g, (random() * 50000)::int AS c, random() AS r
    FROM generate_series(1, 3000000) g
) s;

VACUUM ANALYZE orders;
```

The trick for creating many rows is `generate_series`, which returns one row for each number in the range. `random()` returns a number between 0 and 1, and multiplying it by 100,000 gives a value in that range. There are about 50 thousand customers, with some 60 orders each, and the table takes up 33,997 pages (266 MB).

For now, the only index is the primary key's.

## The simplest plan

```sql
EXPLAIN SELECT * FROM orders;
```

```text
 Seq Scan on orders  (cost=0.00..63996.70 rows=2999970 width=57)
```

`EXPLAIN` **does not run the query**. It only shows the plan, so it answers right away even if the query would take minutes.

![Each part of the EXPLAIN line: the kind of scan, the cost until the first row, the cost until the last, the row estimate and the average row size]({{ site.baseurl }}/assets/images/posts/explain/1-anatomia.en.svg)

- **Seq Scan**: the database will read the whole table, from start to end.
- **cost=0.00..63996.70**: the cost to return the first row and the cost to return the last one.
- **rows**: how many rows it **thinks** will come out. It is an estimate.
- **width**: the average size of each row, in bytes. With `SELECT id`, it drops from 57 to 8.

### Cost is not time

It is common to read the cost as milliseconds. It is not. It is a score, in a made-up unit where reading one page in sequence costs 1. You can redo the math for this plan:

```text
33,997 pages     × 1    (seq_page_cost)   = 33,997
2,999,970 rows   × 0.01 (cpu_tuple_cost) = 29,999.7
                                           --------
                                           63,996.7
```

The cost exists so the database can compare one plan with another. To know the time, you have to run the query.

## The first number in the cost

Compare two sorts:

```sql
EXPLAIN SELECT * FROM orders ORDER BY id;
```

```text
 Index Scan using orders_pkey on orders  (cost=0.43..111911.98 rows=2999970 width=57)
```

```sql
EXPLAIN SELECT * FROM orders ORDER BY amount;
```

```text
 Gather Merge  (cost=268075.95..559760.18 rows=2499976 width=57)
   Workers Planned: 2
   ->  Sort  (cost=267075.93..270200.90 rows=1249988 width=57)
         Sort Key: amount
         ->  Parallel Seq Scan on orders  (cost=0.00..46496.88 rows=1249988 width=57)
```

In the first, the startup cost is 0.43. The primary key index is already in `id` order, so the first row comes out almost for free.

In the second, it is 268,075. There is no index on `amount`, and to know which amount is the smallest the database has to **read and sort everything before** returning the first row. A high first number means exactly this: there is a lot of work before results start coming out.

## Read it from the inside out

A plan with several lines is a tree. The innermost step runs first and hands its rows to the step around it.

![The plan steps stacked: Parallel Seq Scan at the bottom, then Sort, Gather Merge and Limit at the top, with an arrow showing the bottom-up reading order]({{ site.baseurl }}/assets/images/posts/explain/2-arvore.en.svg)

With a `LIMIT 10` at the end of the previous query, it reads like this:

1. **Parallel Seq Scan**: three processes (the main one and two helpers, the *workers*) split the reading of the table.
2. **Sort**: each one sorts its share by `amount`.
3. **Gather Merge**: the three sorted parts become one.
4. **Limit**: only the first 10 rows are returned.

## EXPLAIN ANALYZE: run and measure

With `ANALYZE`, the database **really runs the query** and puts what happened next to what it predicted:

```sql
EXPLAIN ANALYZE SELECT * FROM orders WHERE amount > 99000;
```

```text
 Gather  (cost=1000.00..53861.34 rows=32395 width=57) (actual time=0.487..89.725 rows=29711 loops=1)
   Workers Planned: 2
   Workers Launched: 2
   ->  Parallel Seq Scan on orders  (cost=0.00..49621.84 rows=13498 width=57) (actual time=0.054..70.666 rows=9904 loops=3)
         Filter: (amount > 99000)
         Rows Removed by Filter: 990096
 Planning Time: 0.061 ms
 Execution Time: 91.037 ms
```

The second set of parentheses is what really happened: `actual time` is in milliseconds, and `rows` is the true count. Three things to look at:

- **Estimated versus actual.** It expected 32,395 rows and got 29,711. That is close, so the decision was based on good information.
- **loops.** The inner step ran 3 times, once per process, and its numbers are the **average of each run**. The total is 9,904 × 3, close to 29,711.
- **Rows Removed by Filter.** Each process threw away 990,096 rows. The database read 3 million to use 30 thousand, a classic sign that an index is missing.

If you add `BUFFERS`, as in `EXPLAIN (ANALYZE, BUFFERS)`, it also shows how many pages each step read: `shared hit` for those already in PostgreSQL's cache and `read` for those that came from outside it. It is the most stable measure. Time changes with the machine and the cache, and running the same query twice often gives quite different times. The number of pages barely changes.

> **Careful:** `EXPLAIN ANALYZE` on an `UPDATE` or `DELETE` really changes the data. Run it inside a transaction and undo it at the end: `BEGIN; EXPLAIN ANALYZE DELETE ...; ROLLBACK;`

## Where the estimates come from

The planner does not count rows before deciding. It uses **statistics**: a summary of each table, built from a sample, with the number of rows, the most common values of each column and how the rest is distributed.

```sql
SELECT most_common_vals, most_common_freqs
FROM pg_stats WHERE tablename = 'orders' AND attname = 'status';
```

```text
       most_common_vals        |        most_common_freqs
-------------------------------+---------------------------------
 {delivered,cancelled,pending} | {0.94893336,0.0412,0.009866667}
```

That is how it knows, without reading the table, that `pending` is about 1% of the orders.

The command that updates the statistics is `ANALYZE`. PostgreSQL runs it on its own in the background, through *autovacuum*, but only **some time after** many rows change. Right after a big load, the statistics are stale. In this test, with autovacuum turned off, the table had 3 rows when I ran `ANALYZE`, and then I inserted 2 million more:

```text
-- before ANALYZE
 Seq Scan on events  (cost=0.00..11216.41 rows=32433 width=15) (actual ... rows=1999980 loops=1)

-- after ANALYZE
 Seq Scan on events  (cost=0.00..35811.00 rows=1999933 width=15) (actual ... rows=1999980 loops=1)
```

Before, it expected 32 thousand rows and got 2 million, a 60x error. In a simple query that does no harm, but in a `JOIN` an error like that can lead to a bad plan. Finished a big load? Run `ANALYZE` on the table.

### An approximate count for free

`SELECT count(*)` reads the whole table or a whole index. If an approximate number is enough, as in "about 3 million orders", the statistics already have the answer:

```sql
SELECT reltuples::bigint FROM pg_class WHERE relname = 'orders';   -- 2999970
```

The real value is 3,000,000.

## Summary

- `EXPLAIN` shows the plan without running the query. `EXPLAIN ANALYZE` runs it and measures.
- The **cost** is a score for comparing plans, not a time. The first number is the work before the first row. The second is the total.
- Read the plan **from the inside out**.
- Compare estimated rows with actual rows. A big gap points to stale statistics, and `ANALYZE` fixes that.
- A high `Rows Removed by Filter` means the database read a lot to use a little.
- Use `BUFFERS` to count pages, a more stable measure than time.

In the next article, the three paths that show up most in a plan: **Seq Scan, Index Scan and Bitmap Scan**, and how the database chooses between them.
