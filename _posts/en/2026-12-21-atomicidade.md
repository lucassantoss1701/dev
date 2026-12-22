---
layout: post
title: "Atomicity: either everything happens, or nothing does"
date: 2026-12-21 10:05:00 -0300
image: assets/images/posts/atomicidade/capa.jpg
serie: banco-de-dados-acid
parte: 2
author: eu
description: "What atomicity is, what happens when the database goes down in the middle of a transaction, how it manages to undo everything and what this guarantee does not cover."
toc: true
---

In the [previous article]({{ site.baseurl }}/en/transacao/) we saw that a transaction groups several queries into a single unit of work. **Atomicity** is the guarantee that makes that unit real: either every query counts, or none does. In this article you will see what it prevents, how the database keeps the promise even when the power goes out and where this guarantee ends.

## What atomicity is

The name comes from "atom", in the original sense of the word: something that **cannot be divided**. An atomic transaction has no middle ground. It cannot be 50% done.

Going back to Ana's transfer of 100 to Bruno, there are two `UPDATE`s:

```sql
BEGIN;
UPDATE accounts SET balance = balance - 100 WHERE id = 1; -- take from Ana
-- what if the server goes down right here?
UPDATE accounts SET balance = balance + 100 WHERE id = 2; -- add to Bruno
COMMIT;
```

![Without atomicity, the crash in the middle leaves Ana with 400 and Bruno with 200, and 100 disappears. With atomicity, the balances go back to 500 and 200]({{ site.baseurl }}/assets/images/posts/atomicidade/1-tudo-ou-nada.svg)

Without atomicity, Ana would end up with 400, Bruno would still have 200, and 100 would have vanished. Worse: nothing in the database would say something went wrong. Only someone adding up the balances would find out.

With atomicity, a transaction that did not reach `COMMIT` is undone completely. The transfer did not happen, which is bad, but it is a **correct** state: you just try again.

In the step-by-step below you can see both endings, with the crash and without it:

<div class="slides-frame"><iframe src="{{ site.baseurl }}/assets/slides/atomicidade/transferencia-com-falha.html" title="Step by step: a transfer that fails halfway" loading="lazy" allowfullscreen></iframe></div>
<p class="slides-hint">Click the slide and use the arrows (or → on the keyboard) to move forward. <a href="{{ site.baseurl }}/assets/slides/atomicidade/transferencia-com-falha.html" target="_blank">Open full screen</a></p>

## Three ways to fail

The guarantee holds for any reason that keeps the transaction from reaching the end.

**1. A statement fails.** Ana tries to transfer 600, but only has 500, and the table has a `CHECK (balance >= 0)`. Let's add to Bruno first, to see the change being undone:

```sql
BEGIN;
UPDATE accounts SET balance = balance + 600 WHERE id = 2; -- works, Bruno: 800
UPDATE accounts SET balance = balance - 600 WHERE id = 1; -- ERROR: violates the CHECK
COMMIT;

SELECT owner, balance FROM accounts ORDER BY id;
```

Result on PostgreSQL:

```text
 owner | balance
-------+---------
 Ana   |     500
 Bruno |     200
```

Bruno's 600 was undone too, even though that statement had worked on its own.

**2. Your program gives up.** The code finds out halfway that the destination account is blocked and calls `ROLLBACK`. The effect is the same.

**3. Something goes down.** The program crashes, the network drops or the database server shuts off. Nobody gets to ask for `ROLLBACK`, and the database undoes the transaction anyway. When only the connection drops, it notices and undoes it. When the database itself goes down, it sorts this out when it starts again.

## How the database manages to undo

The third case is the most interesting one. If the power went out, how does the database know, when it comes back, what was half done?

The answer is that, before it considers a change done, it writes it down in a **journal** stored on disk, the transaction log. In PostgreSQL it is called the **WAL** (*write-ahead log*). `COMMIT` is also an entry in that journal. When it starts again, the database reads the journal and applies a simple rule:

![In the journal, transaction T1 has a COMMIT and counts. T2 has no COMMIT because of the crash, and it is as if it never existed]({{ site.baseurl }}/assets/images/posts/atomicidade/2-diario.svg)

- does the transaction have a `COMMIT` in the journal? The change counts;
- it doesn't? It is as if it never existed.

That is why there is no middle ground: everything depends on **a single entry**, which is either there or not.

The way changes are "made to disappear" varies from database to database:

- **PostgreSQL:** an `UPDATE` does not erase the old row, it writes a new version next to it. If the transaction is undone, the new version is simply ignored, and a later cleanup, `VACUUM`, frees the space. That is why `ROLLBACK` in PostgreSQL is almost instant.
- **MySQL (InnoDB) and Oracle:** the row is changed in place, and the old value goes to an area called **undo**. Undoing means taking the old values from there and putting them back. Here, undoing a transaction that changed millions of rows can take quite a while.

## What atomicity does not do

"All or nothing" is a strong guarantee, but it is easy to expect more from it than it promises.

### It does not know whether your code is right

Imagine someone passes the id of an account that does not exist:

```sql
BEGIN;
UPDATE accounts SET balance = balance - 100 WHERE id = 1;  -- UPDATE 1
UPDATE accounts SET balance = balance + 100 WHERE id = 99; -- UPDATE 0
COMMIT;
```

For the database, an `UPDATE` that finds no rows **is not an error**. Both statements ran, the `COMMIT` counted, and Ana's 100 vanished. The transaction was perfectly atomic and perfectly wrong.

In Go, the protection is checking how many rows changed:

```go
res, err := tx.ExecContext(ctx,
    `UPDATE accounts SET balance = balance + $1 WHERE id = $2`, amount, to)
if err != nil {
    return err
}
rows, err := res.RowsAffected()
if err != nil {
    return err
}
if rows != 1 {
    return fmt.Errorf("account %d does not exist", to) // the defer runs Rollback
}
```

### It only covers what is in the database

If, in the middle of the transaction, your program sent an email or called a partner's API, `ROLLBACK` does not bring that back. The safest way is to write to the database first, `COMMIT`, and only then tell the world.

### An error halfway does not always undo everything on its own

This detail changes between databases. When a statement fails inside a transaction:

- **PostgreSQL** marks the whole transaction as lost. Any following statement is refused, and even if you send `COMMIT`, it does a `ROLLBACK`;
- **MySQL**, for most errors, undoes **only that statement** and leaves the transaction open. If your code ignores the error and sends `COMMIT`, whatever worked before is saved.

In other words: on MySQL, that 600 example would end with Bruno at 800 if nobody looked at the error. The rule that works everywhere is the same: **if any statement fails, `ROLLBACK`**. That is what `defer tx.Rollback()` with `return err` already guarantees in our Go code.

## Summary

- Atomicity is the all-or-nothing guarantee: either every query in the transaction counts, or none does.
- It covers a failing statement, a `ROLLBACK` requested by the program and a server crash.
- The database achieves this by writing changes to a journal. Without a recorded `COMMIT`, the transaction never existed.
- It does not fix wrong logic: check how many rows each `UPDATE` changed.
- It does not undo what left the database, like emails and calls to other APIs.
- If any statement fails, `ROLLBACK`.

So far, only one transaction was running. In the next article, several run **at the same time**, touching the same rows, and that is where **isolation** comes in.
