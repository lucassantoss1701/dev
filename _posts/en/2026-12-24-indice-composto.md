---
layout: post
title: "Composite index: why column order matters"
date: 2026-12-24 09:15:00 -0300
image: assets/images/posts/indice-composto/capa.jpg
serie: banco-de-dados-indices
parte: 4
author: eu
description: "How an index with more than one column works, which queries it serves, why column order changes the cost, and when two separate indexes are the better choice."
toc: true
---

Almost every real query filters by more than one column: a customer's orders above some amount, a conversation's messages in date order. You can create one index per column or a single one with both. In this article you will see the difference, and why an index on `(a, b)` is not the same thing as one on `(b, a)`.

The table is `orders`, created in [part 1]({{ site.baseurl }}/en/explain-plano-de-consulta/). The query for this article is customer 42's orders above 900.00 (the amount is in cents).

## With two separate indexes

```sql
DROP INDEX IF EXISTS orders_email_idx, orders_created_at_idx, orders_status_idx,
    orders_email_lower_idx, orders_email_like_idx, orders_pending_idx;

CREATE INDEX IF NOT EXISTS orders_customer_idx ON orders (customer_id);
CREATE INDEX orders_amount_idx ON orders (amount);
VACUUM ANALYZE orders;

EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM orders WHERE customer_id = 42 AND amount > 90000;
```

```text
 Bitmap Heap Scan on orders (actual time=0.031..0.171 rows=7 loops=1)
   Recheck Cond: (customer_id = 42)
   Filter: (amount > 90000)
   Rows Removed by Filter: 53
   Heap Blocks: exact=60
   Buffers: shared hit=59 read=4
   ->  Bitmap Index Scan on orders_customer_idx (actual time=0.018..0.018 rows=60 loops=1)
         Index Cond: (customer_id = 42)
 Execution Time: 0.202 ms
```

The database used **only one** of the indexes. Through the customer it gets to 60 rows, and fetching those 60 and discarding the ones that do not match is cheaper than also reading the index on `amount`, where 300 thousand rows are above 90,000. The price was 53 rows fetched from the heap for nothing (`Rows Removed by Filter`).

When neither condition filters well on its own, it combines the two indexes with a `BitmapAnd`, as we saw in [part 2]({{ site.baseurl }}/en/seq-scan-index-scan-e-bitmap-scan/).

## With a composite index

```sql
DROP INDEX orders_customer_idx, orders_amount_idx;
CREATE INDEX orders_customer_amount_idx ON orders (customer_id, amount);
VACUUM ANALYZE orders;
```

The same query:

```text
 Index Scan using orders_customer_amount_idx on orders (actual time=0.039..0.047 rows=7 loops=1)
   Index Cond: ((customer_id = 42) AND (amount > 90000))
   Buffers: shared hit=7 read=3
 Execution Time: 0.062 ms
```

From 63 to **10 pages**. Both conditions are in the `Index Cond`: the index resolved everything, and the database only went to the heap for the 7 rows we want.

## The left-to-right rule

A composite index is sorted by the first column and, within each of its values, by the second. It is like a phone book: by last name and, within each last name, by first name.

![In the (customer_id, amount) index, customer 42's entries form a single block. Entries with amount 500 are scattered]({{ site.baseurl }}/assets/images/posts/indice-composto/1-ordem.en.svg)

Finding every "Smith" is easy. Finding everyone called "Anna" means reading the whole book, because there is an Anna under each last name. The index works the same way:

| Condition | Uses the `(customer_id, amount)` index? | Pages |
|---|---|---|
| `customer_id = 42 AND amount > 90000` | yes, both columns | 10 |
| `customer_id = 42` | yes, only the first | 63 |
| `amount = 500` | no, Seq Scan | 33,997 |
| `customer_id = 42 OR amount = 500` | no, Seq Scan | 33,997 |

The composite index **replaces** the one on `customer_id` alone, because it serves the same searches. Having both is usually a waste. But it does not replace the one on `amount`.

`OR` is the case that surprises people most. The rows with `amount = 500` can belong to any customer, and to find them the database would have to read everything. If it is going to read everything, the other half of the condition does not help.

> Starting with PostgreSQL 18, the database can, in some cases, use the index even without the first column, jumping from one of its values to the next (*skip scan*). It only pays off when the first column has **few distinct values**. With 50 thousand customers, the rule above still holds.

## Which column comes first

Both orders serve the query with `AND`. But look at the same search with the index reversed, on `(amount, customer_id)`:

```text
 Index Scan using orders_amount_customer_idx on orders (actual time=0.189..7.606 rows=7 loops=1)
   Index Cond: ((amount > 90000) AND (customer_id = 42))
   Buffers: shared hit=7 read=821
 Execution Time: 7.627 ms
```

![With customer_id first, the database goes straight to the customer's block and reads 10 pages. With amount first, it goes through every amount above 90000 and reads 828]({{ site.baseurl }}/assets/images/posts/indice-composto/2-igualdade-primeiro.en.svg)

That is **828 pages** instead of 10. The `Index Cond` shows both conditions in both cases, so only `BUFFERS` reveals the difference. With `amount` in front, the database goes to 90,000 and walks through **every** entry from there on, for every customer, looking for 42.

Hence the rule of thumb: **first the columns compared with `=`, then the one that uses a range** (`>`, `<`, `BETWEEN`). Equality leads to a single block, and the range picks a slice of it.

## The index also returns rows in order

Within each customer, amounts are already sorted. Customer 42's 5 largest orders come out without sorting anything:

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM orders WHERE customer_id = 42 ORDER BY amount DESC LIMIT 5;
```

```text
 Limit (actual time=0.011..0.017 rows=5 loops=1)
   Buffers: shared hit=8
   ->  Index Scan Backward using orders_customer_amount_idx on orders (actual time=0.011..0.016 rows=5 loops=1)
         Index Cond: (customer_id = 42)
 Execution Time: 0.027 ms
```

There is no `Sort` step. The database went to the end of customer 42's block and read 5 entries backwards. This is the ideal index for screens like "this customer's last 20 orders": `(customer_id, created_at)`.

## What about queries on the second column alone?

If those are frequent too, create a separate index for the second column and keep the composite one:

```sql
CREATE INDEX orders_amount_idx ON orders (amount);
ANALYZE orders;
```

Now `amount = 500` reads 41 pages. Even the `OR` is solved, with 104 pages: the database uses the composite index for the customer, the other one for the amount, and adds the two maps together.

```text
 Bitmap Heap Scan on orders (actual time=0.199..0.310 rows=98 loops=1)
   Recheck Cond: ((customer_id = 42) OR (amount = 500))
   ->  BitmapOr (actual time=0.181..0.182 rows=0 loops=1)
         ->  Bitmap Index Scan on orders_customer_amount_idx (actual time=0.114..0.114 rows=60 loops=1)
         ->  Bitmap Index Scan on orders_amount_idx (actual time=0.065..0.065 rows=38 loops=1)
 Execution Time: 0.341 ms
```

The price is the usual one: more space and slower writes. The composite index takes up 64 MB, and the one on `amount`, 22 MB. The difference is not only the extra column. When a value repeats, PostgreSQL stores it just once, with the list of rows. Customer and amount pairs almost never repeat, so there is nothing to save.

## Summary

- A composite index is sorted by the **first column** and, within it, by the second.
- `(a, b)` serves searches by `a` and by `a AND b`. It does not serve searches by `b` alone well, nor `a OR b`.
- **Equality columns first**, range after. In the example, 10 pages against 828.
- The second column also works for `ORDER BY`, with no sorting needed.
- If the second column is also searched on its own, it needs its own index.

In the next article, how to put a column in the index that **is not there for searching**, only to avoid the trip to the heap.
