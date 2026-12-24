---
layout: post
title: "Covering index: answering without going to the table"
date: 2026-12-24 09:20:00 -0300
image: assets/images/posts/indice-de-cobertura/capa.jpg
serie: banco-de-dados-indices
parte: 5
author: eu
description: "What an Index Only Scan is, how INCLUDE puts extra columns in the index, why VACUUM gets in the way, and when the gain is worth the space."
toc: true
---

Using an index has two steps: finding the entries in the index and fetching the rows from the heap. In most queries, the second is the expensive one. If the index already has **every** column the query asks for, that step can be skipped. In this article you will see how to build an index like that, how much you gain and what can spoil the result.

The table is `orders`, created in [part 1]({{ site.baseurl }}/en/explain-plano-de-consulta/), with an index only on `customer_id`:

```sql
DROP INDEX IF EXISTS orders_customer_amount_idx, orders_amount_idx;
CREATE INDEX orders_customer_idx ON orders (customer_id);
VACUUM ANALYZE orders;
```

## Index Scan and Index Only Scan

Let's read the orders of customers with an id below 500, about 30 thousand rows. First, only `customer_id`:

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT customer_id FROM orders WHERE customer_id < 500;
```

```text
 Index Only Scan using orders_customer_idx on orders (actual time=0.060..2.072 rows=30156 loops=1)
   Index Cond: (customer_id < 500)
   Heap Fetches: 0
   Buffers: shared hit=910 read=28
 Execution Time: 3.269 ms
```

The **Index Only Scan** answered using just the index. Now, with one more column:

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT customer_id, amount FROM orders WHERE customer_id < 500;
```

```text
 Bitmap Heap Scan on orders (actual time=4.894..75.768 rows=30156 loops=1)
   Recheck Cond: (customer_id < 500)
   Heap Blocks: exact=19998
   Buffers: shared hit=3934 read=16092
   ->  Bitmap Index Scan on orders_customer_idx (actual time=2.029..2.029 rows=30156 loops=1)
         Index Cond: (customer_id < 500)
 Execution Time: 77.014 ms
```

From 3 ms to 77 ms. The index found the rows in 2 ms, and the rest of the time went into fetching the `amount` from **19,998 pages** of the heap.

## INCLUDE: giving a column a ride

Since version 11, PostgreSQL lets you include columns in the index just to have them stored there:

```sql
CREATE INDEX orders_customer_inc_idx ON orders (customer_id) INCLUDE (amount);
VACUUM ANALYZE orders;
```

- `customer_id` is the **key column**: it defines the order of the index and is used for searching.
- `amount` is an **included** (*non-key*) column: it is stored in the leaves, does not affect the order and cannot be used to navigate the tree.

![With the index only on customer_id, the database finds the entry and goes to the heap for the amount. With INCLUDE, the amount is already in the index entry]({{ site.baseurl }}/assets/images/posts/indice-de-cobertura/1-include.en.svg)

The same query with `customer_id` and `amount`:

```text
 Index Only Scan using orders_customer_inc_idx on orders (actual time=0.012..3.747 rows=30156 loops=1)
   Index Cond: (customer_id < 500)
   Heap Fetches: 0
   Buffers: shared hit=913 read=82
 Execution Time: 5.197 ms
```

From 77 ms to **5 ms**, and from 20,026 to 995 pages. An index that has everything the query needs is called a **covering index**.

A **single** missing column is enough to lose the effect. With `SELECT customer_id, amount, status`, the database goes back to the heap and to the 20 thousand pages. It is one more reason not to use `SELECT *` out of habit.

### INCLUDE or composite index?

An index on `(customer_id, amount)`, like the one in the [previous article]({{ site.baseurl }}/en/indice-composto/), also covers this query. The difference is in what else you need:

- Going to **filter or sort** by `amount`? Put it in the key. With `INCLUDE`, a condition on `amount` is only checked entry by entry.
- Only want to **read** the `amount`? Use `INCLUDE`. It makes the intent clear and accepts types that a B-tree cannot sort.
- Is the index `UNIQUE`? Then `INCLUDE` is the way. `UNIQUE (email) INCLUDE (name)` guarantees the email does not repeat. `UNIQUE (email, name)` would only guarantee the pair.

## Heap Fetches and VACUUM

There is a PostgreSQL detail that explains why an Index Only Scan is sometimes not so "only". An `UPDATE` creates a new version of the row and leaves the old one in place, and each transaction may see a different version, as we saw in [isolation]({{ site.baseurl }}/en/isolamento/). The index does not know which versions your transaction can see. That information is in the heap.

To avoid going there every time, PostgreSQL keeps the **visibility map**. It says, for each heap page, whether all of its rows are visible to everyone.

![Pages marked 1 in the map need no trip to the heap. Those marked 0 changed since the last VACUUM and have to be checked]({{ site.baseurl }}/assets/images/posts/indice-de-cobertura/2-mapa-de-visibilidade.en.svg)

`VACUUM` is what marks the pages. Any write to the page unmarks it. See the effect of changing 6 thousand rows, with autovacuum turned off for the test:

```sql
ALTER TABLE orders SET (autovacuum_enabled = false);
UPDATE orders SET status = 'delivered' WHERE customer_id < 100;
```

```text
 Index Only Scan using orders_customer_inc_idx on orders (actual time=0.011..29.458 rows=30156 loops=1)
   Heap Fetches: 14127
   Buffers: shared hit=13584 read=65 dirtied=100
 Execution Time: 30.758 ms
```

The plan still says `Index Only Scan`, but `Heap Fetches` shows **14,127 trips to the heap**. After a `VACUUM`, it goes back to zero:

```sql
VACUUM orders;
ALTER TABLE orders RESET (autovacuum_enabled);
```

```text
   Heap Fetches: 0
   Buffers: shared hit=1040
 Execution Time: 4.202 ms
```

Day to day, autovacuum takes care of this. But in a table that changes all the time, the gain from a covering index is smaller than a test on an idle table makes it look.

## The price

| Index | Size |
|---|---|
| `(customer_id)` | 20 MB |
| `(customer_id) INCLUDE (amount)` | 64 MB |

The index became 3 times larger because of a 4-byte column. The reason is the compaction of repeated values: with 60 orders per customer, the simple index stores each `customer_id` only a few times. Indexes with `INCLUDE` do not have that compaction.

A larger index also competes for memory. If it no longer fits in the cache, part of the gain is lost to disk reads. And an `UPDATE` to `amount`, which before could get by without touching any index, now always touches this one.

So include one or two small columns, for a query that runs often and returns many rows. To fetch a single record, the trip to the heap costs one page, and the gain does not pay for the space.

## Summary

- Fetching the rows from the heap is usually the expensive part of using an index.
- An **Index Only Scan** happens when the index has every column the query uses.
- `INCLUDE` stores a column in the index for reading only. To filter or sort, it has to be in the key.
- `Heap Fetches` above zero means the database went to the heap anyway. `VACUUM` fixes that.
- The index grows, sometimes a lot. Use it for frequent queries that return many rows.

In the next article, how to **create an index in production** without stopping writes to the table.
