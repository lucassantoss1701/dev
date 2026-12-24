---
layout: post
title: "Why the database ignores your index"
date: 2026-12-24 09:10:00 -0300
image: assets/images/posts/indice-ignorado/capa.jpg
serie: banco-de-dados-indices
parte: 3
author: eu
description: "Four reasons PostgreSQL reads the whole table even with an index on the column: a function on the column, LIKE with a leading wildcard, mismatched types and values that are too common. And how to fix each one."
toc: true
---

You created the index, the query returns few rows and `EXPLAIN` still shows a `Seq Scan`. Almost always the reason is in how the query was written. In this article you will see the four most common cases and how to fix each one.

The table is `orders`, created in [part 1]({{ site.baseurl }}/en/explain-plano-de-consulta/). The indexes we will use:

```sql
DROP INDEX IF EXISTS orders_amount_idx, orders_customer_idx;

CREATE INDEX orders_email_idx     ON orders (email);
CREATE INDEX orders_created_at_idx ON orders (created_at);
CREATE INDEX orders_status_idx    ON orders (status);
CREATE INDEX orders_customer_idx   ON orders (customer_id);
ANALYZE orders;
```

## 1. A function around the column

Searching for an email uses the index and reads 63 pages:

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM orders WHERE email = 'customer42@example.com';
```

```text
 Bitmap Heap Scan on orders (actual time=0.190..0.374 rows=60 loops=1)
   Buffers: shared hit=29 read=34
   ->  Bitmap Index Scan on orders_email_idx (actual time=0.024..0.025 rows=60 loops=1)
 Execution Time: 0.397 ms
```

Now the same search, ignoring case:

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM orders WHERE lower(email) = 'customer42@example.com';
```

```text
 Gather (actual time=26.182..357.169 rows=60 loops=1)
   Buffers: shared hit=16154 read=17843
   ->  Parallel Seq Scan on orders (actual time=11.426..347.711 rows=20 loops=3)
         Filter: (lower(email) = 'customer42@example.com'::text)
         Rows Removed by Filter: 999980
 Execution Time: 357.217 ms
```

The same 60 rows, now reading all 33,997 pages of the table.

![The index holds the email values. Searching by email finds the value. Searching by lower(email) asks for something that is not stored]({{ site.baseurl }}/assets/images/posts/indice-ignorado/1-expressao.en.svg)

The index holds the values of `email`, in order. The result of `lower(email)` is not stored anywhere, and the database does not assume the two are equivalent. All it can do is compute the function row by row.

The same goes for arithmetic. `WHERE customer_id + 1 = 43` reads the whole table, and `WHERE customer_id = 42` uses the index.

### Fix A: leave the column alone

The most common case is dates. Counting one day's orders like this reads the whole table and takes 125 ms:

```sql
SELECT count(*) FROM orders WHERE date(created_at) = '2025-03-10';
```

Written as a range, the column is left alone and the index works:

```sql
SELECT count(*) FROM orders
WHERE created_at >= '2025-03-10' AND created_at < '2025-03-11';
```

That is **16 pages** and 1.5 ms, with the same result.

### Fix B: an index on the expression

When the function really is needed, you can index its result:

```sql
CREATE INDEX orders_email_lower_idx ON orders (lower(email));
ANALYZE orders;
```

Now the query with `lower(email)` reads 63 pages and takes 0.17 ms. The expression in the query has to be the same as the one in the index.

## 2. LIKE with % at the start

The index is in alphabetical order, like a dictionary. Finding the words that **start** with "ca" is easy: they are together. The ones that **end** in "ca" are scattered across the entire dictionary.

![Names starting with b sit side by side in the index. Names ending in a are scattered]({{ site.baseurl }}/assets/images/posts/indice-ignorado/2-like.en.svg)

That is why `LIKE '%42@example.com'` has no way to take advantage of a B-tree. But look at what happens with a fixed start:

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM orders WHERE email LIKE 'customer42@%';
```

```text
 Gather (actual time=1.878..96.787 rows=60 loops=1)
   Buffers: shared hit=16147 read=17850
   ->  Parallel Seq Scan on orders (actual time=2.311..89.246 rows=20 loops=3)
         Filter: (email ~~ 'customer42@%'::text)
```

It also read everything, and this is a PostgreSQL gotcha. A regular index follows the sorting rules of the database's language (the *collation*), where accents, upper case and punctuation have their own rules. `LIKE` compares character by character. Since the two orders may not match, the database does not risk it. With the `C` collation, which sorts by byte, the regular index would work.

The fix is an index made for this:

```sql
CREATE INDEX orders_email_like_idx ON orders (email text_pattern_ops);
```

```text
 Index Scan using orders_email_like_idx on orders (actual time=0.126..0.299 rows=60 loops=1)
   Index Cond: ((email ~>=~ 'customer42@'::text) AND (email ~<~ 'customer42A'::text))
   Filter: (email ~~ 'customer42@%'::text)
   Buffers: shared hit=58 read=5
```

Look at the `Index Cond`: the database turned the `LIKE` into a range, "from `customer42@` up to, but not including, `customer42A`".

For searching in the **middle** of the text (`LIKE '%term%'`), a B-tree is no use. PostgreSQL has the `pg_trgm` extension, which indexes three-letter pieces of each text, and *full-text search*, made for words.

## 3. Different types

```sql
SELECT * FROM orders WHERE customer_id = 42::numeric;
```

```text
   ->  Parallel Seq Scan on orders (actual time=8.200..147.964 rows=20 loops=3)
         Filter: ((customer_id)::numeric = '42'::numeric)
```

Look at the `Filter`: to compare an integer with a `numeric`, the database converted **the column**. It is the same problem as the function, except nobody wrote the function.

Nobody types `42::numeric` by hand. This usually comes from the program, when it sends the parameter with a type different from the column's. In the plan, look for a conversion (`::`) around the column name and send the parameter with the right type.

## 4. The value is too common

Here the query is well written, and the database is right to ignore the index. `status` has three values, very uneven:

| status | rows | plan | time |
|---|---|---|---|
| `delivered` | 2,850,077 (95%) | Seq Scan | 431 ms |
| `pending` | 29,756 (1%) | Index Scan | 131 ms |

The column, the index and the query are the same. Only the value changes. For `delivered`, what we saw in the [previous article]({{ site.baseurl }}/en/seq-scan-index-scan-e-bitmap-scan/) applies: if almost everything matters, reading everything is cheaper. The database knows the share of each value from the statistics.

The index on `status` ends up holding 95% of entries that will never be used. If you only look for pending orders, index only the pending ones:

```sql
CREATE INDEX orders_pending_idx ON orders (created_at)
WHERE status = 'pending';
```

This is a **partial index**. It takes up **672 kB**, against 20 MB for the index on `status`, and only gets a new entry when the order is pending. A screen showing the oldest pending orders uses it directly, already sorted:

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM orders
WHERE status = 'pending'
ORDER BY created_at LIMIT 20;
```

```text
 Limit (actual time=0.092..0.239 rows=20 loops=1)
   Buffers: shared hit=6 read=6
   ->  Index Scan using orders_pending_idx on orders (actual time=0.091..0.236 rows=20 loops=1)
 Execution Time: 0.252 ms
```

The query has to repeat the index's condition (`status = 'pending'`), otherwise the database cannot use it.

## What if the query is right?

If none of this applies, compare estimated rows with actual rows in `EXPLAIN ANALYZE`. A big gap points to stale statistics, and `ANALYZE` fixes that, as we saw in [part 1]({{ site.baseurl }}/en/explain-plano-de-consulta/).

Other databases let you force an index with a *hint* in the query itself. PostgreSQL does not have that out of the box, only through the `pg_hint_plan` extension. A fixed hint also ages badly: it stays in force after the data changes and the path stops being good.

## Summary

- The index holds the column's value. A **function, arithmetic or conversion** around it prevents its use.
- Leave the column alone on one side of the comparison, or create an **index on the expression**.
- `LIKE 'abc%'` can use an index, but in PostgreSQL it usually needs `text_pattern_ops`. `LIKE '%abc'` does not use a B-tree.
- For very common values, reading the table really is better. If only the rare ones matter, use a **partial index**.

In the next article, indexes with more than one column, and why **column order** changes everything.
