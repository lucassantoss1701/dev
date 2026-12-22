---
layout: post
title: "Transaction: what it is and why the database needs it"
date: 2026-12-21 10:00:00 -0300
image: assets/images/posts/transacao/capa.jpg
serie: banco-de-dados-acid
parte: 1
author: eu
description: "What a transaction is, what BEGIN, COMMIT and ROLLBACK do, why even a single statement is a transaction and what ACID means."
toc: true
---

Almost everything important a system does in the database takes more than one statement. Transferring money, closing an order, registering a customer with an address: they are several reads and writes that only make sense together. A **transaction** is how you tell the database that. In this article you will see what a transaction is, how it starts and ends and what the acronym ACID means, which guides the rest of this series. The examples are in SQL, tested on PostgreSQL, and in Go.

## What a transaction is

A transaction is a **collection of queries treated as a single unit of work**.

The classic example is a transfer. Ana has 500, Bruno has 200, and Ana wants to send 100 to Bruno. For a person, this is a single action. For the database, it is at least three statements:

1. read Ana's balance, to know whether she has the 100;
2. take 100 out of Ana's account;
3. add 100 to Bruno's account.

![Before, Ana has 500 and Bruno has 200. A transaction with three statements, between BEGIN and COMMIT, leads to Ana with 400 and Bruno with 300. The total is still 700]({{ site.baseurl }}/assets/images/posts/transacao/1-transferencia.svg)

Look at the total: 700 before and 700 after. Halfway through, between step 2 and step 3, there is a moment when the total is 600. The 100 has already left Ana and has not yet reached Bruno. The transaction exists so that this halfway point never becomes the final result and, ideally, so that nobody outside ever sees it.

## How it starts and how it ends

Let's create a table to follow along:

```sql
CREATE TABLE accounts (
    id      INT PRIMARY KEY,
    owner   TEXT NOT NULL,
    balance INT NOT NULL CHECK (balance >= 0)
);

INSERT INTO accounts VALUES (1, 'Ana', 500), (2, 'Bruno', 200);
```

And the transfer looks like this:

```sql
BEGIN;

SELECT balance FROM accounts WHERE id = 1;                -- 500, enough to transfer
UPDATE accounts SET balance = balance - 100 WHERE id = 1; -- Ana: 400
UPDATE accounts SET balance = balance + 100 WHERE id = 2; -- Bruno: 300

COMMIT;
```

There are three words to remember:

- **BEGIN** opens the transaction. Everything after it is part of it.
- **COMMIT** closes the transaction saying "it worked, make it count". The changes become permanent.
- **ROLLBACK** closes the transaction saying "give up". Every change made since `BEGIN` is undone.

![After BEGIN, the statements make provisional changes. COMMIT makes everything permanent and ROLLBACK undoes everything]({{ site.baseurl }}/assets/images/posts/transacao/2-ciclo-de-vida.svg)

While the transaction is open, the changes are **provisional**. Whoever is inside it already sees the new balance. In most databases, whoever is outside keeps seeing the old one until `COMMIT`. You can see `ROLLBACK` at work:

```sql
BEGIN;
UPDATE accounts SET balance = 0 WHERE id = 1;
SELECT balance FROM accounts WHERE id = 1;   -- 0, inside the transaction
ROLLBACK;

SELECT balance FROM accounts WHERE id = 1;   -- 500, as if nothing happened
```

## A single statement is also a transaction

If you have never written `BEGIN`, you were using transactions anyway. When you run a standalone `UPDATE`, the database opens a transaction just for it and runs `COMMIT` at the end. This behavior is called **autocommit**, and it is the default in PostgreSQL, MySQL and SQL Server.

This matters when a statement touches many rows:

```sql
UPDATE accounts SET balance = balance + 10;
```

If the table has 1 million accounts and the server goes down halfway, you do not end up with 500 thousand accounts updated and 500 thousand not. The whole statement is a transaction, so it either counts completely or does not count at all.

An explicit `BEGIN` is for stretching that same guarantee across **several** statements.

## Read-only transaction

A transaction does not have to change anything. Imagine a report that runs two queries: one sums the total sales and the other lists the sales one by one. If someone records a sale between the two, the list will not match the total.

Putting both queries in the same transaction, with the right isolation level, makes them both see the database **at the same instant**. In PostgreSQL:

```sql
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT SUM(balance) FROM accounts;
SELECT owner, balance FROM accounts;
COMMIT;
```

What that `REPEATABLE READ` means is the subject of part 3 of this series.

## Transactions in Go

In Go, the `database/sql` package has the same three moments: `BeginTx`, `Commit` and `Rollback`.

```go
func transfer(ctx context.Context, db *sql.DB, from, to, amount int) error {
    tx, err := db.BeginTx(ctx, nil) // BEGIN
    if err != nil {
        return err
    }
    defer tx.Rollback() // does nothing if Commit already happened

    _, err = tx.ExecContext(ctx,
        `UPDATE accounts SET balance = balance - $1 WHERE id = $2`, amount, from)
    if err != nil {
        return err
    }

    _, err = tx.ExecContext(ctx,
        `UPDATE accounts SET balance = balance + $1 WHERE id = $2`, amount, to)
    if err != nil {
        return err
    }

    return tx.Commit() // COMMIT
}
```

Two things to watch in this code:

- `defer tx.Rollback()` covers every `return err` at once. If the function returns before `Commit`, the transaction is undone. If `Commit` already ran, `Rollback` just returns an error we can ignore.
- Every statement uses **`tx`**, not `db`. A `db.ExecContext` in the middle of the function would take another connection and run **outside** the transaction. It is an easy mistake to make and a hard one to notice, because the code works normally until the day something fails.

Notice there is no `SELECT` to check the balance. What protects it is the table's `CHECK (balance >= 0)`: if Ana does not have the amount, the first `UPDATE` fails and nothing happens.

## Keep the transaction short

An open transaction holds database resources: a connection, the locks on the rows it changed and old versions of data that cannot be cleaned up. So do not leave a transaction open while the program calls an external API, sends an email or waits for the user to click something. Do that work before or after, and keep between `BEGIN` and `COMMIT` only what needs the database.

## What ACID is

ACID is the acronym for the four guarantees expected from a transaction:

| Letter | Guarantee | The question it answers |
|---|---|---|
| **A** | Atomicity | What if something fails halfway? |
| **C** | Consistency | Does the data still follow the rules? |
| **I** | Isolation | What if another transaction runs at the same time? |
| **D** | Durability | After `COMMIT`, what if the power goes out? |

Each one covers a different kind of problem, and each one has an article in this series: [atomicity]({{ site.baseurl }}/en/atomicidade/), [isolation]({{ site.baseurl }}/en/isolamento/), [consistency]({{ site.baseurl }}/en/consistencia/) and [durability]({{ site.baseurl }}/en/durabilidade/).

## Summary

- A transaction is a collection of queries treated as a single unit of work.
- `BEGIN` opens it, `COMMIT` makes everything permanent and `ROLLBACK` undoes everything.
- A standalone statement is also a transaction, because of autocommit.
- Read-only transactions are useful too, so that several queries see the same instant of the database.
- In Go, use `defer tx.Rollback()` and run every statement through `tx`.
- A good transaction is a short transaction.

In the next article, we will crash the database in the middle of a transfer and see what **atomicity** does.
