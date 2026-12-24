---
layout: post
title: "Creating an index in production without locking the table"
date: 2026-12-24 09:25:00 -0300
image: assets/images/posts/indice-em-producao/capa.jpg
serie: banco-de-dados-indices
parte: 6
author: eu
description: "Why CREATE INDEX blocks writes, how CREATE INDEX CONCURRENTLY avoids it, what to do when it fails, and how much each index weighs on your INSERTs."
toc: true
---

On your machine, creating an index is a command that takes a few seconds. In production, with the table receiving orders, that same command can leave the application stuck until it finishes. In this article you will see why that happens, how to avoid it with `CONCURRENTLY` and what to watch out for.

The table is `orders`, with 3 million rows, created in [part 1]({{ site.baseurl }}/en/explain-plano-de-consulta/).

## A regular CREATE INDEX blocks writes

While it builds the index, the database needs the table not to change. For that, it takes a lock that allows reading but not writing.

To see it, open two terminals. In the first:

```sql
CREATE INDEX orders_email_idx ON orders (email);   -- takes 2.6 s
```

In the second, right after:

```sql
INSERT INTO orders (customer_id, email, status, amount, created_at)
VALUES (1, 'test@example.com', 'pending', 100, now());
-- Time: 2180.412 ms

SELECT count(*) FROM orders WHERE id = 5;   -- answers normally
```

The `INSERT`, which would take 1 or 2 ms, waited more than 2 seconds. On a table with hundreds of millions of rows, the wait would be many minutes. Each blocked write holds a connection, the connections run out and the application goes down, even though reads are allowed.

![With a regular CREATE INDEX, the INSERT waits until the index is ready. With CONCURRENTLY, INSERTs keep going, and the build takes longer]({{ site.baseurl }}/assets/images/posts/indice-em-producao/1-trava.en.svg)

## CONCURRENTLY

```sql
DROP INDEX orders_email_idx;
CREATE INDEX CONCURRENTLY orders_email_idx ON orders (email);   -- takes 3.3 s
```

Repeating the test, the `INSERT` took **1.5 ms**. The build was about 30% slower, and on a table with a lot of activity the difference is larger.

The extra time comes from the database reading the table **twice**. The first scan builds the index. Meanwhile new rows come in, and the second scan picks up the ones that were missed.

![The CONCURRENTLY steps: wait, first scan, wait, second scan, wait and valid index. An error midway leaves an INVALID index]({{ site.baseurl }}/assets/images/posts/indice-em-producao/2-etapas.en.svg)

## What to watch out for

### A forgotten transaction holds everything up

Between one step and the next, the database waits for transactions that were already open to finish. In the test, I left a transaction with an `UPDATE` open for 8 seconds in another terminal. The index, which would take about 2 seconds, took **9.4**.

You can follow what it is doing:

```sql
SELECT phase, lockers_total, lockers_done
FROM pg_stat_progress_create_index;
```

```text
              phase               | lockers_total | lockers_done
----------------------------------+---------------+--------------
 waiting for writers before build |             1 |            0
```

A transaction open for hours leaves the command stuck for hours. It is one more reason to keep [transactions short]({{ site.baseurl }}/en/transacao/).

### It can fail and leave an invalid index behind

A regular `CREATE INDEX` that fails leaves no trace. With `CONCURRENTLY`, a half-built index stays behind. For example, when creating a unique index on a column with repeated values:

```sql
CREATE UNIQUE INDEX CONCURRENTLY orders_email_unique ON orders (email);
```

```text
ERROR:  could not create unique index "orders_email_unique"
DETAIL:  Key (email)=(customer3357@example.com) is duplicated.
```

The command failed, but the index exists:

```sql
SELECT indexrelid::regclass, indisvalid FROM pg_index WHERE NOT indisvalid;
```

```text
     indexrelid      | indisvalid
---------------------+------------
 orders_email_unique | f
```

Queries do not use an invalid index, but it takes up space and may still be updated on every write. Drop it and create it again, or use `REINDEX INDEX CONCURRENTLY` after fixing the cause:

```sql
DROP INDEX CONCURRENTLY orders_email_unique;
```

Careful with `CREATE INDEX CONCURRENTLY IF NOT EXISTS`: if an invalid index with that name was left behind, it counts as existing, and the command does nothing.

### It does not work inside a transaction

```text
ERROR:  CREATE INDEX CONCURRENTLY cannot run inside a transaction block
```

Many migration tools run each file inside a transaction. Look for the option to turn that off for that migration and leave the `CREATE INDEX CONCURRENTLY` alone in the file. In `goose`, widely used in Go, it is an annotation at the top:

```sql
-- +goose NO TRANSACTION

-- +goose Up
CREATE INDEX CONCURRENTLY orders_email_idx ON orders (email);

-- +goose Down
DROP INDEX CONCURRENTLY orders_email_idx;
```

When the table has just been created or nobody writes to it, a regular `CREATE INDEX` is better: faster and with none of these concerns.

## What it costs to have the index

Creating it is only the beginning. Every `INSERT` has to update all of the table's indexes. Inserting 500 thousand rows into a copy of the table:

| Indexes on the table | Time |
|---|---|
| none | 0.4 s |
| 1 | 1.2 s |
| 3 | 4.6 s |
| 5 | 5.6 s |

With 5 indexes, the same load took 13 times longer. So it is worth looking for the ones nobody uses. PostgreSQL counts how many times each one was read:

```sql
SELECT indexrelid::regclass AS index_name,
       idx_scan             AS times_used,
       pg_size_pretty(pg_relation_size(indexrelid)) AS size
FROM pg_stat_user_indexes
ORDER BY idx_scan, pg_relation_size(indexrelid) DESC;
```

Before dropping an index with zero uses, check three things:

- **Does it enforce a rule?** Primary key and `UNIQUE` indexes prevent repetition, even if no query uses them.
- **Since when has the count been running?** It may have been reset recently, and a monthly report only shows up once a month.
- **Is there a replica?** Each server counts its own usage. An index that is idle on the primary may be essential on the replica.

To drop one in production, use `DROP INDEX CONCURRENTLY`. A regular `DROP INDEX` is fast, but it takes a lock that blocks even reads. If it has to wait for a long query to finish, everything that arrives after it queues up behind it.

## Summary

- A regular `CREATE INDEX` allows reads, but **blocks writes** until it finishes.
- `CREATE INDEX CONCURRENTLY` does not block. In exchange, it takes longer and waits for open transactions.
- If it fails, an **INVALID** index is left behind, which has to be dropped or rebuilt.
- It does not run inside a transaction, so adjust your migration tool.
- Each index makes writes slower. Look for unused ones in `pg_stat_user_indexes`.

In the next article, closing the series, a structure that answers "**that does not exist**" without even querying the database: the Bloom filter.
