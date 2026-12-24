---
layout: post
title: "Primary key and secondary index: when the table is the index itself"
date: 2026-12-23 10:05:00 -0300
image: assets/images/posts/chave-primaria/capa.jpg
serie: banco-de-dados-armazenamento
parte: 2
author: eu
description: "The difference between a heap table and a table organized by its primary key, why row order changes the cost of a range search, and why a random UUID as the key weighs on writes."
toc: true
---

In the [previous article]({{ site.baseurl }}/en/paginas-heap-e-indices/) we saw that, in PostgreSQL, the table is a **heap**, with rows in no order, and that an index is a separate structure that points to them. Not every database works like that. In some, the table is stored **inside** the primary key index, already in order. That difference changes the cost of searches, of inserts and even the choice of your key's type. In this article you will see both models and what each one implies, with examples running on PostgreSQL.

## A primary key is more than "a unique value"

Everyone learns that the primary key is the column that identifies each row: it cannot repeat and cannot be null. That is true in every database. The difference is in what happens **on disk** when you declare one.

![On the left, a heap table with rows out of order and a separate index pointing to them. On the right, a table organized by the key, where the index leaves hold the whole rows]({{ site.baseurl }}/assets/images/posts/chave-primaria/1-heap-e-clustered.en.svg)

### Heap table: the PostgreSQL model

In PostgreSQL, declaring a primary key creates a unique index on it, and that is all. The table is still a heap: rows sit wherever they fit, in the order they arrived. The primary key is an index like any other, which stores the value and the row's ctid.

That is why people say that, in PostgreSQL, **every index is secondary**: none of them decides where rows live.

### Table organized by the key: the MySQL model

In MySQL with InnoDB, the table **is** the primary key index. The tree's leaves do not store an address: they store the whole row, in key order. This model is called a **clustered index**. Oracle calls it an **IOT**, *index-organized table*, a name that describes the idea well.

In InnoDB every table is organized this way. If you do not declare a primary key, it uses the first `UNIQUE` index whose columns are all `NOT NULL`. If there is none, it creates a hidden key just for this.

Other databases let you choose. In SQL Server, the primary key becomes a clustered index by default, but you can change that. In Oracle, the default is a heap, and an IOT is optional.

## The advantage: range searches

With rows stored in key order, rows with neighboring keys end up on the same pages. A search like `WHERE id BETWEEN 1000 AND 1999` reads a few consecutive pages.

In a heap, the same 1,000 rows may be scattered across 1,000 different pages. You can see this in PostgreSQL by creating a table with the rows inserted out of order:

```sql
CREATE TABLE orders (id BIGINT, customer TEXT, amount INT, notes TEXT);

INSERT INTO orders
SELECT g, 'Customer ' || g, g % 1000, repeat('x', 60)
FROM generate_series(1, 1000000) g
ORDER BY random();                  -- insert in random order

CREATE INDEX orders_id_idx ON orders (id);
VACUUM ANALYZE orders;
```

PostgreSQL keeps a statistic that says how much the table's physical order follows a column's order. It goes from -1 to 1, and close to 0 means "no relation":

```sql
SELECT correlation FROM pg_stats
WHERE tablename = 'orders' AND attname = 'id';   -- 0.0049
```

Now the range search:

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM orders WHERE id BETWEEN 1000 AND 1999;
```

```text
 Index Scan using orders_id_idx on orders (actual time=0.010..1.036 rows=1000 loops=1)
   Index Cond: ((id >= 1000) AND (id <= 1999))
   Buffers: shared hit=1002 read=4
```

It took **1,006 pages** to bring back 1,000 rows: practically one page per row.

PostgreSQL has a command that rewrites the whole table in the order of an index, `CLUSTER`:

```sql
CLUSTER orders USING orders_id_idx;
ANALYZE orders;
-- correlation is now 1
```

And the same query:

```text
 Index Scan using orders_id_idx on orders (actual time=0.008..0.159 rows=1000 loops=1)
   Index Cond: ((id >= 1000) AND (id <= 1999))
   Buffers: shared hit=2 read=20
```

![Before CLUSTER, the 1,000 rows are scattered and the search reads 1,006 pages. After it, they sit together and the search reads 22]({{ site.baseurl }}/assets/images/posts/chave-primaria/2-busca-por-faixa.en.svg)

From 1,006 down to **22 pages**. That is the gain a table organized by its key has all the time.

But in PostgreSQL, `CLUSTER` is a **one-time** reorganization. Rows inserted or changed afterwards go back to landing wherever there is room, and the order fades over time. On top of that, the command locks the whole table while it runs. It is for tables that change little, not a real clustered index.

## The price: keeping the order on writes

Storing rows in order means every new row has to go **in the right place**. If the key is sequential, the right place is always the end: the last page, which is already in memory. If the key is random, each new row lands on a different page, and when the page is full the database has to split it in two.

![With a sequential key, each new key goes into the last page. With a random UUID, each key lands on a different page, and full pages have to be split]({{ site.baseurl }}/assets/images/posts/chave-primaria/3-uuid.en.svg)

That is why a **random UUID** (version 4, the most common one) is an expensive choice for a primary key. In MySQL, the effect is on the whole table, because the table is the index. In PostgreSQL, the table is still a heap, but the key's index suffers the same way. Inserting 2 million rows into two tables, one with a sequential `BIGINT` and another with a random UUID:

```sql
CREATE TABLE t_seq  (id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, v INT);
CREATE TABLE t_uuid (id UUID DEFAULT gen_random_uuid() PRIMARY KEY, v INT);

INSERT INTO t_seq  (v) SELECT g FROM generate_series(1, 2000000) g;  -- 2.3 s
INSERT INTO t_uuid (v) SELECT g FROM generate_series(1, 2000000) g;  -- 7.6 s

SELECT pg_size_pretty(pg_relation_size('t_seq_pkey')),    -- 43 MB
       pg_size_pretty(pg_relation_size('t_uuid_pkey'));   -- 76 MB
```

The insert got more than 3 times slower and the index almost doubled. Part of that is size (a UUID takes 16 bytes, a `BIGINT` takes 8). The rest comes from pages split in the middle, which are left with spare room.

There is a second effect, which only shows up when the index no longer fits in the database's memory (`shared_buffers`, 128 MB by default). With 5 million rows in each table, the UUID index was already 192 MB. Inserting 100 thousand more rows:

| | Pages fetched from outside the cache | Time |
|---|---|---|
| Sequential `BIGINT` | 7 | 0.17 s |
| Random UUID | 36,620 | 1.06 s |

With the sequential key, the current page is always in the cache. With the random one, the database has to bring in a page to write a single key, evicts another from the cache to make room and, right after, may need exactly the one that left.

Reads feel it too. In many systems, what gets read most is what was just created: the order someone just placed, the message that just arrived. With keys in creation order, those rows are on the same index pages, which are already in memory. If access really is random, as in a URL shortener, key order only helps with writes.

If you need UUIDs, for example to generate the key in the application without asking the database, use **version 7**. It starts with the time it was generated, so new keys are always larger than old ones and go to the end of the index, like a sequence. PostgreSQL 18 has the `uuidv7()` function, and in Go the `github.com/google/uuid` package generates this version:

```go
id, err := uuid.NewV7()
if err != nil {
    return err
}

_, err = db.ExecContext(ctx,
    `INSERT INTO orders (id, customer, amount) VALUES ($1, $2, $3)`, id, customer, amount)
```

## Secondary index: two different paths

A secondary index is any index that does not organize the table. For example, an index on `email` to find a user by email. The search starts there, but what it returns differs between the two models.

![In PostgreSQL, every index points straight to the row in the heap. In MySQL, the secondary index stores the primary key, and a second lookup in the primary index is needed to reach the row]({{ site.baseurl }}/assets/images/posts/chave-primaria/4-indice-secundario.en.svg)

- **In PostgreSQL**, the index on `email` stores the ctid. Once it finds the email, it knows the row's page. One index search and one heap read.
- **In MySQL**, the index on `email` stores the row's **primary key**. Once it finds the email, it still has to look up that key in the primary index to reach the row. That is two tree searches.

Each model pays in a different place:

| | PostgreSQL (heap) | MySQL InnoDB (clustered) |
|---|---|---|
| The secondary index stores | the row's ctid | the primary key |
| Search by secondary index | index + 1 heap page | secondary index + primary index |
| Search a range of the primary key | scattered pages, except right after a `CLUSTER` | consecutive pages |
| Row moves (`UPDATE`, page split) | every index needs the new ctid, except with HOT | secondary indexes do not change: the key is the same |
| Large primary key (UUID, text) | weighs only on the key's index | weighs on **every** index, since they store the key |

The last row is easy to forget. In MySQL, every secondary index carries a copy of the primary key. A 16-byte key instead of an 8-byte one makes every index on the table bigger.

## Summary

- In a **heap** (PostgreSQL), rows stay in the order they arrived, and every index, including the primary key's, is a separate structure.
- In a table **organized by the key** (MySQL InnoDB, IOT in Oracle, clustered index in SQL Server), the table itself is the primary key index, and rows are kept in order.
- Rows in order make range searches much cheaper: in the example, 22 pages instead of 1,006.
- PostgreSQL's `CLUSTER` sorts the table once, but the order is not kept afterwards.
- A random key makes each insert land on a different page. Prefer a sequential key or UUID version 7.
- In PostgreSQL, a secondary index leads straight to the row. In MySQL, it leads to the primary key, which leads to the row.

In the next article, the last piece of how data is stored on disk: keeping the table **by row or by column**.
