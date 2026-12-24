---
layout: post
title: "Row and column storage: the same data, two ways to store it"
date: 2026-12-23 10:10:00 -0300
image: assets/images/posts/linha-e-coluna/capa.jpg
serie: banco-de-dados-armazenamento
parte: 3
author: eu
description: "How a row store and a column store keep the same table, why one is better for transactions and the other for reports, and what happens with SELECT * in each one."
toc: true
---

In the two previous articles, pages always held **whole rows**: an employee's id, name, SSN and salary, side by side. That is how PostgreSQL, MySQL, SQL Server and most databases you use day to day work. But there is another way to store the same table: **column by column**. In this article you will see both models, why each one is better for a kind of query, and why `SELECT *` is the worst thing you can ask of a column store.

## Two ways to store the same table

Think of the employees table with 4 columns. The data is the same. What changes is **what sits next to what** inside each disk block.

![The same table stored by row, with each block holding whole rows, and by column, with one block for ids, another for names, another for SSNs and another for salaries]({{ site.baseurl }}/assets/images/posts/linha-e-coluna/1-linha-e-coluna.en.svg)

- **By row** (*row store*): each block holds complete rows, one after another. That is what we have seen so far.
- **By column** (*column store*, or **columnar** database): each column is stored separately. All the ids together, then all the names, then all the salaries.

To rebuild a row, the column store has to know that the 3rd name, the 3rd SSN and the 3rd salary belong to the same employee. It does that by storing every column's values in the same order, or by storing each value together with the row's identifier.

Remember what we saw in the [first article]({{ site.baseurl }}/en/paginas-heap-e-indices/): the disk hands back whole blocks. The question that decides everything is: when the database reads a block, how much of what came along will it actually use?

## Summing a column: the column store shines

A typical report query reads many rows but few columns:

```sql
SELECT sum(salary) FROM employees;
```

![By row, the database reads whole pages and uses only the salary. By column, it reads only the salary block]({{ site.baseurl }}/assets/images/posts/linha-e-coluna/2-soma.en.svg)

**By row**, there is no way to read only the salary. Each page brings whole rows, and the database discards the name, the SSN and the birth date after reading them. On PostgreSQL, with the 1-million-row table from the first article:

```text
 Finalize Aggregate (actual time=37.818..41.179 rows=1 loops=1)
   Buffers: shared hit=9346
   ->  Gather (actual time=37.698..41.170 rows=3 loops=1)
         ->  Partial Aggregate (actual time=35.803..35.804 rows=1 loops=3)
               ->  Parallel Seq Scan on employees (actual time=0.006..17.546 rows=333333 loops=3)
```

All 9,346 pages, the whole 73 MB, to sum one column of integers.

**By column**, the database goes straight to the salary block and ignores the rest. To get an idea of the difference, I exported the same table to **Parquet**, a columnar file format widely used in data analysis, and looked at how much each column takes:

| Column | Size in Parquet |
|---|---|
| id | 4.0 MB |
| name | 4.9 MB |
| ssn | 7.0 MB |
| salary | 2.6 MB |
| birth_date | 2.3 MB |
| **whole file** | **21 MB** |

To sum the salaries, a columnar reader reads about **2.6 MB**, against 73 MB in PostgreSQL: almost 30 times less data. And since a column's values all have the same type and sit one after another, the processor can add them up very fast.

## Compression: similar values together

Notice that the whole Parquet file is 21 MB, against 73 MB for the table in PostgreSQL. Part of the difference is that PostgreSQL stores control information in every row, but most of it comes from **compression**.

Compression algorithms work by finding repetition. In a column block, the values have the same type and tend to repeat: many employees with the same salary, many similar dates, many "São Paulo" in a city column. The database can store "5000, repeated 3 times" instead of "5000, 5000, 5000", or replace each repeated text with a small number.

In a row block, neighboring values have different types: an id, a name, an SSN, a date. There is little repetition to exploit, and compression gets much less out of it.

## Fetching a whole row: the column store suffers

Now the opposite case, typical of a transactional system: fetching **one** employee with all their data.

```sql
SELECT * FROM employees WHERE id = 2;
```

![By row, one read brings the whole row. By column, it takes one read per column, and the row is rebuilt piece by piece]({{ site.baseurl }}/assets/images/posts/linha-e-coluna/3-select-estrela.en.svg)

**By row**, once you find the page, you find everything: every column is there. Asking for more columns costs nothing extra.

**By column**, each column lives somewhere else. The database finds the id, figures out the row's position and has to fetch the name from one block, the SSN from another, the salary from another. With 4 columns that is 4 reads. A 50-column table, which is common in analytics systems, turns into 50 reads to rebuild one row.

That is why `SELECT *`, which in a row store is only a bit wasteful, is the worst possible query in a column store. There, always ask only for the columns you are going to use.

## Writes: the column store's weak spot

Inserting a row into a row store means writing one contiguous chunk to a page. In a column store, the same row has to be broken up and written to **one place per column**. With compression it gets worse: changing a value in the middle of a compressed block may require rewriting the whole block.

That is why column stores prefer to receive data **in large batches**, and many keep recent writes in a row format, merging everything into column blocks later. Updating and deleting individual rows is usually slow or quite limited.

## Which one to use

Each model was built for one kind of work:

| | By row | By column |
|---|---|---|
| Typical use | **OLTP**: the day-to-day system, with many small transactions | **OLAP**: reports and analysis over lots of data |
| Read or write a whole row | fast | slow: one read per column |
| Aggregate one column over millions of rows | reads the whole table | reads only that column |
| `SELECT *` | tolerable | the worst case |
| Compression | low | high |
| Row-by-row `INSERT`, `UPDATE` and `DELETE` | fast | slow |
| Examples | PostgreSQL, MySQL, SQL Server, Oracle | ClickHouse, DuckDB, BigQuery, Redshift, Snowflake |

In practice, many systems use both. The row store serves the application, and the data is copied periodically to a column store, where the reports run. That is the case of *data warehouses* and *data lakes*: data that barely changes and is analyzed all the time.

You can also mix them inside a single database. In MySQL, each table can use a different storage engine. In PostgreSQL, since version 12, each table can use a different *table access method*, and extensions like Citus offer columnar tables with `CREATE TABLE ... USING columnar`. Joining a row table with a columnar one in the same query works, but each one plays against the other's strengths.

And it is worth remembering that a row store **with indexes** answers many report queries very well. The comparison in this article is without indexes, to isolate the effect of how data sits on disk.

## Summary

- **By row**, each block holds whole rows. **By column**, each column is stored separately.
- Summing or filtering a few columns over many rows is much cheaper by column: in the example, 2.6 MB instead of 73 MB.
- Values from the same column sitting together compress much better.
- Fetching a whole row is cheap by row and expensive by column, which needs one read per column. In a column store, avoid `SELECT *`.
- Column stores are slow for row-by-row writes and prefer to receive data in batches.
- By row for the transactional system (OLTP), by column for reports and analysis (OLAP).
