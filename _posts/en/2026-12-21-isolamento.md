---
layout: post
title: "Isolation: what happens when two transactions run at the same time"
date: 2026-12-21 10:10:00 -0300
image: assets/images/posts/isolamento/capa.jpg
serie: banco-de-dados-acid
parte: 3
author: eu
description: "Dirty read, non-repeatable read, phantom read and lost update explained with drawings, the isolation levels that prevent each one, and how PostgreSQL, MySQL, SQL Server and Oracle do it."
toc: true
---

[Atomicity]({{ site.baseurl }}/en/atomicidade/) solves what happens when a transaction fails. **Isolation** answers a different question: can a running transaction see the changes other transactions are making at the same time? In this article you will see the four problems that appear when the answer is "yes", the isolation levels that prevent each one, and why the same level behaves differently in each database. The examples were tested on PostgreSQL 16 and MySQL 8.0.

## Why isolate

The safest way to run transactions would be one at a time, in a queue. None would get in the way of another, but the database would sit idle most of the time, waiting. A real system has hundreds of transactions running together.

The problem is that, when two of them touch the same data, the order in which their statements interleave can change the result. Each isolation level is a different balance point between **safety** and **speed**.

Let's keep using the same table: Ana with 500 and Bruno with 200.

## The four problems

In the drawings, time flows from top to bottom and each column is a transaction. The moment something goes wrong is in red.

### Dirty read

It happens when a transaction reads a value that another one changed but **has not committed yet**.

![Transaction 2 changes the balance to 900 without COMMIT, transaction 1 reads 900, and transaction 2 does a ROLLBACK]({{ site.baseurl }}/assets/images/posts/isolamento/1-dirty-read.svg)

Transaction 2 set the balance to 900 and gave up. But before that, transaction 1 had already read 900 and may have approved a withdrawal based on it. It made a decision using a value that **never officially existed**.

### Non-repeatable read

It happens when a transaction reads the **same row** twice and finds different values, because another transaction changed the row and committed in between.

![Transaction 1 reads 500. Transaction 2 changes it to 400 and commits. Transaction 1 reads again and finds 400]({{ site.baseurl }}/assets/images/posts/isolamento/2-non-repeatable-read.svg)

The difference from the dirty read is that here 400 is a legitimate, already committed value. The problem is that it changed **in the middle** of transaction 1's work. Think of a report that shows the balance at the top of the page and then uses the same balance in a calculation at the bottom: the two numbers will not match.

### Phantom read

It happens when a transaction repeats a **search by condition** and rows show up that were not there before.

![Transaction 1 counts 2 accounts with a balance over 100. Transaction 2 inserts Carla with 300. Transaction 1 counts again and finds 3]({{ site.baseurl }}/assets/images/posts/isolamento/3-phantom-read.svg)

It looks like the same problem as the previous one, but there is an important difference. In a non-repeatable read, a row **you already read** changed. Here, none of the rows read changed: a **new** row appeared that matches the condition.

That changes how hard it is to prevent. You can lock a row that exists. Locking a row that does not exist yet is much harder.

### Lost update

It happens when two transactions read the same value, each one calculates the new value on its own, and the second one **overwrites** the first.

![Both transactions read 500. The first writes 400, the second writes 450, and the 100 withdrawal disappears]({{ site.baseurl }}/assets/images/posts/isolamento/4-lost-update.svg)

Ana withdrew 100 at one ATM and paid 50 at another, at the same time. The balance should be 350 and ended up 450. No statement failed, and the bank just lost 100.

This is the trickiest of the four, because it comes from code that looks normal: read, calculate in the program and write the result.

## The isolation levels

The levels were created so you can choose which of these problems you accept. From the loosest to the strictest:

- **Read uncommitted:** there is no isolation on reads. The transaction sees even what others have not committed.
- **Read committed:** each statement only sees what was committed **before it started**. If you run the same `SELECT` twice, the second one may see new things.
- **Repeatable read:** a row the transaction has already read does not change for it until the end.
- **Snapshot:** the whole transaction sees a **picture** of the database, taken when it started. Nothing others commit afterwards shows up.
- **Serializable:** the result is the same as if the transactions had run one at a time, in some order.

You choose the level when you open the transaction. In PostgreSQL:

```sql
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ;
```

And in Go:

```go
tx, err := db.BeginTx(ctx, &sql.TxOptions{
    Isolation: sql.LevelRepeatableRead,
})
```

### The table

This is the table that shows up in every material on the subject. "Yes" means the level allows the problem:

| Level | Dirty read | Non-repeatable read | Phantom read | Lost update |
|---|---|---|---|---|
| Read uncommitted | Yes | Yes | Yes | Yes |
| Read committed | No | Yes | Yes | Yes |
| Repeatable read | No | No | Yes | No* |
| Snapshot | No | No | No | No |
| Serializable | No | No | No | No |

Read this table as the **theory**. The SQL standard defines only four levels, without snapshot, and only talks about the three read problems. The lost update column holds for the classic models, and the asterisk is there because MySQL breaks it, as we will see further on.

### How the snapshot picture works

To give each transaction its own picture, the database keeps **more than one version** of the same row. The technique is called **MVCC** (*multiversion concurrency control*).

![The database keeps Ana's old version with 500 and the new one with 400. The transaction that started before reads 500, the one that started after reads 400]({{ site.baseurl }}/assets/images/posts/isolamento/5-snapshot.svg)

The big win is that **readers do not block writers, and writers do not block readers**. Transaction 1 keeps reading the old version while the new one is already in effect for everyone else. The price is keeping old versions until nobody needs them anymore.

Where those old versions live depends on the database. In PostgreSQL, `UPDATE` writes a new row and the old one stays in the table itself, until `VACUUM` cleans it up. In MySQL and Oracle, the row is changed in place, and the old value goes to the **undo log**. A transaction that needs the old version takes the current row and rolls back the changes using the undo. That is why a very long transaction is costly in both cases: it forces the database to keep old versions longer, either in the table or in the undo.

### If snapshot prevents all four, why serializable?

Because there is a fifth problem, which is not in the table: **write skew**. A hospital requires at least one doctor on call. Ana and Bruno are on call, and both ask to leave at the same time:

![Each transaction sees 2 doctors on call and removes one of them. Both commit and nobody is left on call]({{ site.baseurl }}/assets/images/posts/isolamento/6-write-skew.svg)

Each transaction looked at its own picture, saw 2 doctors and concluded it could remove one. Since each one changed a **different** row, there was no conflict, and both committed. Had they run one at a time, the second would see only 1 doctor and would not allow leaving.

The snapshot level lets this through. Serializable does not: in PostgreSQL, the second transaction gets an error when committing and has to try again.

## Pessimistic and optimistic

There are two strategies to deliver these guarantees, and they explain almost every difference between databases.

![In the pessimistic model, T1 locks the row and T2 waits. In the optimistic one, both read without locking and T2 gets an error when writing]({{ site.baseurl }}/assets/images/posts/isolamento/7-pessimista-otimista.svg)

**Pessimistic model:** assumes there will be a conflict, so it **locks first**. Locks can be on a row, a page or the whole table. Whoever comes later waits. It is simple to understand, but it has costs: transactions stuck in line and the risk of a **deadlock**, when two of them wait on each other and the database has to kill one.

**Optimistic model:** assumes conflicts are rare, so **nobody locks on reads**. The database tracks what each transaction read and changed and, if there is a conflict, kills one of them with an error. Nobody waits, but the program has to be ready to **try again**.

| | Pessimistic | Optimistic |
|---|---|---|
| When it finds the conflict | Before, when asking for the lock | After, when writing or committing |
| What happens to the second transaction | It waits | It gets an error and starts over |
| Works best when | Many transactions compete for the same rows | Conflicts are rare |
| Main cost | Queues and deadlocks | Redone work |

Even in optimistic databases, two transactions never **write** the same row at the same time. Whoever changes a row locks it until the end of the transaction, at any level.

### Repeatable read with locks

In the pessimistic model, repeatable read works by locking **every row the transaction reads**, until it ends. Nobody can change those rows, so the read always repeats.

That explains two things. The first is the "Yes" for phantom read in the table: the transaction locks the rows it read, but it has no way to lock a row that does not exist yet. The second is the cost. If the transaction reads 1 million rows, that is a lot of locks to keep, and everyone who wants to change one of them waits. The database may even swap the row locks for a lock on the whole table to save memory, and then the line grows even longer.

## Each database does it its own way

Here is the most confusing part: the level's **name** is the same, but the behavior changes.

| Database | Default level | What changes in practice |
|---|---|---|
| **PostgreSQL** | Read committed | Read uncommitted works like read committed, so a dirty read never happens. Repeatable read is a snapshot, so there is no phantom read. Serializable is optimistic. |
| **MySQL (InnoDB)** | Repeatable read | A plain `SELECT` reads from a snapshot, but `UPDATE` acts on the most recent value. That is why **lost update still happens** in repeatable read. Serializable is pessimistic: every `SELECT` inside the transaction starts locking. |
| **SQL Server** | Read committed | Uses locks by default, even for reads. It has snapshot as a separate level, which has to be enabled on the database. On Azure SQL, read committed already uses versions instead of locks. |
| **Oracle** | Read committed | Only offers read committed and serializable, plus a read-only mode. Its serializable is, in practice, a snapshot, and lets write skew through. |

The MySQL case deserves attention. Running the lost update from the drawing above in repeatable read, on both databases:

- on **PostgreSQL**, the second `UPDATE` failed with `could not serialize access due to concurrent update`, and nothing was lost;
- on **MySQL**, both `COMMIT`s went through and the final balance was 450. The withdrawal vanished.

That is why "I use repeatable read" does not mean much without saying **on which database**. Before trusting a level, it is worth reading the isolation page in your database's documentation.

## How to avoid the lost update in practice

The code below is the most common way to fall into the lost update: it reads the balance, calculates in the program and writes. If two withdrawals run together in read committed, one of them is lost. There are three ways to fix it.

```go
var balance int
err := tx.QueryRowContext(ctx,
    `SELECT balance FROM accounts WHERE id = $1`, id).Scan(&balance)
// ...
_, err = tx.ExecContext(ctx,
    `UPDATE accounts SET balance = $1 WHERE id = $2`, balance-amount, id)
```

### Fix 1: let the database do the math

```sql
UPDATE accounts SET balance = balance - 100 WHERE id = 1;
```

`balance - 100` is calculated on the current value, with the row already locked. If another transaction is changing the same row, this one waits and then uses the new value. It is the simplest fix, and it should be the first option whenever the calculation fits in an `UPDATE`.

### Fix 2: lock on read (pessimistic)

When there is a rule in the middle that has to run in the program, lock the row right at the `SELECT`:

```sql
BEGIN;
SELECT balance FROM accounts WHERE id = 1 FOR UPDATE; -- the second transaction waits here
-- the program applies the rules and calculates the new balance
UPDATE accounts SET balance = 400 WHERE id = 1;
COMMIT;
```

When the second transaction stops waiting, it already reads 400, not 500.

### Fix 3: raise the level and retry (optimistic)

In PostgreSQL, with repeatable read or serializable, the database detects the conflict and returns the error code `40001`. It is up to the program to repeat the **whole** transaction, starting from the read:

```go
func withRetry(ctx context.Context, db *sql.DB, fn func(*sql.Tx) error) error {
    const max = 5
    var err error
    for i := 0; i < max; i++ {
        err = run(ctx, db, fn)

        var pgErr *pgconn.PgError
        if errors.As(err, &pgErr) && pgErr.Code == "40001" {
            continue // there was a conflict: try again with a fresh picture
        }
        return err // it worked, or it is a different kind of error
    }
    return fmt.Errorf("gave up after %d attempts: %w", max, err)
}

func run(ctx context.Context, db *sql.DB, fn func(*sql.Tx) error) error {
    tx, err := db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelSerializable})
    if err != nil {
        return err
    }
    defer tx.Rollback()

    if err := fn(tx); err != nil {
        return err
    }
    return tx.Commit()
}
```

`pgconn` comes from the [pgx](https://github.com/jackc/pgx) driver. Repeating only the `UPDATE` does not help: the value that was read is already stale, and it is exactly what caused the conflict.

## Which level to use

- **Read committed** is the default in most databases and works for most day-to-day work, as long as you handle the lost update with a direct `UPDATE` or `FOR UPDATE`.
- **Repeatable read or snapshot** is the choice for reports and for any transaction that reads several times and needs everything to match.
- **Serializable** is for rules that depend on several rows at once, like the on-call one. Use it together with retries.
- **Read uncommitted** is almost never worth it. In PostgreSQL, it does not even really exist.

## Summary

- Isolation defines how much a transaction sees of what the others are doing.
- **Dirty read:** reading what has not been committed yet. **Non-repeatable read:** the same row changes between two reads. **Phantom read:** new rows appear in a repeated search. **Lost update:** one write overwrites the other.
- The higher the level, the fewer problems and the higher the cost, in waiting or in redone work.
- The pessimistic model locks first and makes others wait. The optimistic one checks later and makes others start over.
- The same level name behaves differently in each database. PostgreSQL's repeatable read prevents the lost update, and MySQL's does not.

In the next article, [consistency]({{ site.baseurl }}/en/consistencia/): what keeps the data in the database from contradicting itself, and why a read right after a write can bring back the old value.
