---
layout: post
title: "Pages, heap and indexes: how a table is stored on disk"
date: 2026-12-23 10:00:00 -0300
image: assets/images/posts/paginas-e-indices/capa.jpg
serie: banco-de-dados-armazenamento
parte: 1
author: eu
description: "What pages, the ctid, the heap and an index are in PostgreSQL, why the database reads the disk page by page and how to measure how many pages a query reads."
toc: true
---

When you write `SELECT * FROM employees WHERE id = 10`, the database does not go to the disk to fetch "row 10". The disk does not know what a row is. It only knows how to hand back blocks of bytes. Understanding how a table is split into those blocks explains why one query takes 0.1 ms and another, similar one takes 1 second. In this article you will see what pages, the heap and indexes are, and how to measure how many pages each query reads. The examples run on PostgreSQL 16.

## The example table

Let's create an employees table with 1 million rows:

```sql
CREATE TABLE employees (
    id         BIGINT GENERATED ALWAYS AS IDENTITY,
    name       TEXT NOT NULL,
    ssn        TEXT NOT NULL,
    salary     INT  NOT NULL,
    birth_date DATE NOT NULL
);

INSERT INTO employees (name, ssn, salary, birth_date)
SELECT 'Employee ' || g,
       lpad((g::bigint * 7919 % 100000000000)::text, 11, '0'),
       3000 + (g::bigint * 37 % 20000),
       date '1970-01-01' + (g % 15000)
FROM generate_series(1, 1000000) g;

VACUUM ANALYZE employees;
```

Notice that the table **has no index** yet, not even a primary key. We will add one further on, to see the difference.

## Page: the unit the database reads and writes

The database splits each table into fixed-size blocks called **pages**. In PostgreSQL, each page is **8 KB**. In MySQL (InnoDB), 16 KB. Rows are placed inside pages, one after another, until the page is full.

![Four pages of the table on disk, each with three rows identified by (page, position)]({{ site.baseurl }}/assets/images/posts/paginas-e-indices/1-paginas.en.svg)

You can see how many pages the table takes:

```sql
SHOW block_size;                                  -- 8192

SELECT pg_relation_size('employees') / 8192 AS pages,
       pg_size_pretty(pg_relation_size('employees'));
```

```text
 pages | pg_size_pretty
-------+----------------
  9346 | 73 MB
```

One million rows in 9,346 pages is about 107 rows per page. The bigger the rows, the fewer fit in each page, and the more pages the table needs.

## The ctid: each row's address

To find a row, the database does not use your `id`. It uses an internal address. In PostgreSQL that address is called the **ctid**, and it is a pair: **(page number, position inside the page)**.

```sql
SELECT ctid, id, name FROM employees ORDER BY id LIMIT 3;
```

```text
 ctid  | id |    name
-------+----+------------
 (0,1) |  1 | Employee 1
 (0,2) |  2 | Employee 2
 (0,3) |  3 | Employee 3
```

The row with id 1 is the first position of page 0. The `id` is your data, and it could be anything. The ctid is where the row **is**, and it is what the database uses internally.

Other databases have the same idea under another name: in Oracle it is the `ROWID`. In MySQL (InnoDB), the primary key itself plays that role, which is the subject of the [next article]({{ site.baseurl }}/en/chave-primaria-e-indice-secundario/).

## I/O: the disk hands back whole pages

RAM lets you read one specific byte. The disk does not. Each disk read, called an **I/O** (*input/output*), brings back at least one whole page.

![The database asks for row (1,2) and gets the whole page 1, with rows (1,1) and (1,3) along with it]({{ site.baseurl }}/assets/images/posts/paginas-e-indices/2-io.en.svg)

That has two consequences:

- **Reading one row costs the same as reading its whole page.** The neighbors come for free, whether you want them or not.
- **Every column comes along.** In a table stored by row, `SELECT name` and `SELECT *` read exactly the same pages. The difference between them is in what the database assembles and sends over the network, not in what it reads from disk.

That is why the number of pages read is the main measure of a query's cost. Fewer pages, faster query.

A PostgreSQL detail: it keeps pages in memory in two places, its own cache (`shared_buffers`) and the operating system cache. A page that was "read" did not always really come from disk. But even when it comes from memory, each page has a cost, because the database has to walk through its contents.

## Heap: where the table lives

The set of pages holding the table's rows is called the **heap**. The word fits well: the rows sit wherever they fit, without being organized by any column.

Without an index, the only way to find a row is to read the whole heap, from start to finish. PostgreSQL shows this with `EXPLAIN (ANALYZE, BUFFERS)`, which runs the query and counts the pages read:

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM employees WHERE id = 1000000;
```

```text
 Gather (actual time=13.353..16.211 rows=1 loops=1)
   Workers Planned: 2
   Workers Launched: 2
   Buffers: shared hit=9346
   ->  Parallel Seq Scan on employees (actual time=11.839..11.839 rows=0 loops=3)
         Filter: (id = 1000000)
         Rows Removed by Filter: 333333
         Buffers: shared hit=9346
 Execution Time: 16.224 ms
```

To return **1 row**, the database read all **9,346 pages** of the table. `Seq Scan` is the sequential read of the heap, and `Parallel` means it split the work among 3 processes to finish faster. Even so, it looked at a million rows and threw away all but one.

`shared hit` means the pages were already in PostgreSQL's cache. When a page has to come from outside the cache, it shows up as `read`.

## Index: a shortcut to the right page

An **index** is another structure, separate from the heap, that stores only the indexed column, in order, plus each row's ctid. With it, the database finds out which page the row is on and goes straight there.

![The index on id is sorted and stores each row's ctid. The database finds 40 in the index and goes straight to page 1 of the heap]({{ site.baseurl }}/assets/images/posts/paginas-e-indices/3-indice.en.svg)

The drawing is simplified: in practice the index is not a list but a **B-tree**, a tree in which each level narrows the search down to the right leaf. It deserves an article of its own. For now, what matters is that finding a value in the tree takes reading only a few pages, even with millions of rows.

```sql
CREATE INDEX ON employees (id);

EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM employees WHERE id = 1000000;
```

```text
 Index Scan using employees_id_idx on employees (actual time=0.040..0.040 rows=1 loops=1)
   Index Cond: (id = 1000000)
   Buffers: shared hit=4 read=3
 Execution Time: 0.080 ms
```

From 9,346 pages to **7**, and from 16 ms to 0.08 ms.

![Without an index, the database reads 9,346 pages. With an index, it walks down the index tree and reads one heap page]({{ site.baseurl }}/assets/images/posts/paginas-e-indices/4-com-e-sem-indice.en.svg)

### When it does not even need the heap

If the query asks **only** for columns that are in the index, the database does not even visit the heap:

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT id FROM employees WHERE id = 1000000;
```

```text
 Index Only Scan using employees_id_idx on employees (actual time=0.007..0.008 rows=1 loops=1)
   Index Cond: (id = 1000000)
   Heap Fetches: 0
   Buffers: shared hit=4
```

The `Index Only Scan` answered by reading 4 pages, all from the index. That is one of the reasons to avoid `SELECT *` when you only need a few columns: it rules out this shortcut.

## An index is pages too

An index is not magic. It also lives on disk, is also split into pages and also costs I/O to read.

```sql
SELECT pg_relation_size('employees_id_idx') / 8192 AS index_pages;
```

```text
 index_pages
-------------
        2745
```

This index takes 2,745 pages, almost a third of the table's size. And there is a cost on writes: every `INSERT`, `UPDATE` or `DELETE` has to keep all of the table's indexes up to date.

In PostgreSQL that cost shows up even where you would not expect it. An `UPDATE` does not change the row in place: it writes a **new version** of the row, with a new ctid.

```sql
SELECT ctid FROM employees WHERE id = 5;                -- (0,5)
UPDATE employees SET salary = salary + 1 WHERE id = 5;
SELECT ctid FROM employees WHERE id = 5;                -- (9345,86)
```

The row changed address: page 0 was full, so the new version ended up on the last page. Since indexes store ctids, every index on the table gets a new entry pointing to the new address, even though you only changed the salary. PostgreSQL avoids this work in one case: when the changed column is not in any index and the new version fits on the same page. That optimization is called **HOT** (*heap-only tuple*).

So a good index is one that gets used. Each one speeds up some reads and makes every write a little more expensive.

## Summary

- The database stores tables in fixed-size **pages**: 8 KB in PostgreSQL, 16 KB in MySQL.
- Each row has an internal address. In PostgreSQL it is the **ctid**: (page, position).
- Each **I/O** brings back at least one whole page, with all its rows and columns. The number of pages read is a query's cost.
- The **heap** is the set of pages with the table's rows, in no order. Without an index, finding a row means reading the whole heap.
- An **index** stores the indexed column and each row's ctid. It takes the database straight to the right page.
- Indexes also take up pages and make writes more expensive.
- `EXPLAIN (ANALYZE, BUFFERS)` shows how many pages each query read.

In the next article, the difference between a **primary key and a secondary index**, and why, in some databases, the table itself is an index.
