---
layout: post
title: "Durability: what guarantees that a COMMIT survives a crash"
date: 2026-12-22 10:10:00 -0300
image: assets/images/posts/durabilidade/capa.jpg
serie: banco-de-dados-acid
parte: 5
author: eu
description: "How databases guarantee that a committed transaction is not lost: WAL, checkpoint, the operating system cache, fsync and the settings that trade a little safety for speed in PostgreSQL, MySQL and Redis."
toc: true
---

The three previous properties are about what happens **before and during** a transaction. **Durability** is about afterwards: when `COMMIT` returns OK, the change is stored and will stay there, even if the power goes out one second later.

The key point is `COMMIT`. Before it, losing the transaction in a crash is acceptable, and [atomicity]({{ site.baseurl }}/en/atomicidade/) takes care of that by undoing everything. After it, the database has promised your program that the change exists. If it disappears, the program has already shown "transfer complete" to someone, and there is no going back.

## Memory is fast, disk is safe

A database works with two kinds of storage:

- **Memory (RAM):** very fast, but it loses everything when the power goes out. It is **volatile**.
- **Disk (SSD or HDD):** much slower, but it keeps the data without power. It is **non-volatile**.

Being durable means that, when `COMMIT` returns, the change is already in non-volatile storage. The hard part is doing that without making the database slow, because writing to disk on every change is expensive.

## WAL: write little, fast and at the end of the file

A transaction can change rows spread across several tables and indexes, each at a different spot on the disk. Writing all of that in the right place on every `COMMIT` would be slow.

The way out that almost every database uses is the same journal that showed up in the [atomicity]({{ site.baseurl }}/en/atomicidade/#how-the-database-manages-to-undo) article: the **WAL** (*write-ahead log*). In MySQL it is called the **redo log**.

![The changed pages stay in memory. On COMMIT, only the WAL is written to disk. The table files are updated later, at the checkpoint]({{ site.baseurl }}/assets/images/posts/durabilidade/1-wal.svg)

The flow is this:

1. The changed rows change **in memory**, in the pages the database keeps cached.
2. Each change also becomes a record in the WAL: something like "in the accounts table, Ana's row went from 500 to 400". It is a small description of the change, not the whole page.
3. On `COMMIT`, the database makes sure the WAL is **on disk** and only then returns OK.
4. The tables and indexes on disk are updated **later**, at a calmer pace. That moment is called a **checkpoint**. In PostgreSQL, by default it happens every 5 minutes or when the WAL has piled up too much.

Writing the WAL is fast for two reasons: the records are small and they always go to the **end of the file**, one after another. Writing sequentially is much cheaper than jumping to several spots on the disk.

### After a crash

If the server goes down before the checkpoint, the tables on disk are out of date. That is fine: when it starts again, the database reads the WAL from the last checkpoint and **replays** every change that has a `COMMIT`. The ones without it are discarded, as you saw in atomicity.

That is how the same structure serves both properties: the WAL guarantees that what was committed comes back (durability) and that what was not committed disappears (atomicity).

One side effect: if the database went a long time without a checkpoint, there is a lot of WAL to replay, and starting again can take a while.

### The cost of a checkpoint

The checkpoint is the moment when every page changed in memory has to go to disk. If there are many, the disk gets busy and queries running at the same time get slower. It is one of the explanations for that query that takes 1 ms almost always and, every now and then, 50 ms for no apparent reason.

The WAL cannot grow forever: after a checkpoint, everything before it is already in the tables and can be discarded. How much WAL the database accumulates before forcing a checkpoint is a trade-off:

- **Small WAL:** frequent checkpoints, each with little work, and fast recovery after a crash.
- **Large WAL:** rare, heavier checkpoints, and more WAL to replay if the server goes down.

In PostgreSQL, this is controlled by `max_wal_size` (1 GB by default) and `checkpoint_timeout` (5 minutes). To avoid overloading the disk all at once, it spreads the page writes over the interval until the next checkpoint, controlled by `checkpoint_completion_target` (0.9 by default, that is, 90% of the interval).

## The operating system lies

So far, "writing to disk" looked like a single thing. It is not. When a program asks to write to a file with the `write()` call, the operating system (OS) usually does **not** write to disk right away:

![The database calls write(), the OS keeps the data in its memory cache and says it was written. The disk only gets it when the OS decides. A crash in that window loses what the database thought was saved]({{ site.baseurl }}/assets/images/posts/durabilidade/2-cache-do-so.svg)

The OS keeps the data in its own cache, in memory, answers "written" and takes it to disk when it sees fit, sometimes seconds later. For most programs this is great: everything gets faster. For a database it is a problem: `COMMIT` could return OK with the WAL still in memory.

The fix is the **`fsync()`** call. It asks the OS to take everything pending for that file to disk and **only returns when it is done**. The database calls `fsync()` on the WAL before answering the `COMMIT`.

Move one step at a time and compare the same `COMMIT` without and with `fsync`:

<div class="slides-frame"><iframe src="{{ site.baseurl }}/assets/slides/durabilidade/commit-e-queda.html" title="Step by step: a COMMIT without and with fsync during a power failure" loading="lazy" allowfullscreen></iframe></div>
<p class="slides-hint">Click the slide and use the arrows (or → on the keyboard) to move forward. <a href="{{ site.baseurl }}/assets/slides/durabilidade/commit-e-queda.html" target="_blank">Open full screen</a></p>

The cost is that `fsync()` is slow compared to a write to memory. On a typical SSD, each call takes from tens of microseconds to a few milliseconds. If every `COMMIT` waited for its own `fsync()`, the database would be limited to a few thousand transactions per second.

### Group commit

To spread that cost, databases do **group commit**: when several transactions `COMMIT` at almost the same time, all their records go to the WAL and a single `fsync()` confirms the whole group. Each transaction waits a little, but the database does many more `COMMIT`s per second.

### The disk has a cache too

There is one more layer: many disks have internal memory and can answer "written" before actually writing. Server disks usually have a capacitor or battery that gives them time to flush that cache if the power goes out. Consumer disks do not always. That is why the PostgreSQL documentation has a whole section on hardware reliability.

## Trading durability for speed

Full durability has a price, and not all data is worth that price. An access log or a view count can lose the last second in a rare crash without real harm. That is why databases let you choose.

### PostgreSQL: `synchronous_commit`

With `synchronous_commit = off`, `COMMIT` returns **before** the WAL `fsync()`. A background process writes the WAL right after.

- In a crash, transactions from the last moments may disappear. The documentation talks about up to **3 times `wal_writer_delay`**, which by default is 200 ms, so about 600 ms.
- The data **is never corrupted** or left half done. A lost transaction disappears entirely, as if it never happened.

The best part is that you can choose **per transaction**. The withdrawal keeps the full guarantee, and only the access log gives it up:

```go
func logAccess(ctx context.Context, db *sql.DB, username, page string) error {
    tx, err := db.BeginTx(ctx, nil)
    if err != nil {
        return err
    }
    defer tx.Rollback()

    // only this transaction: COMMIT does not wait for the fsync
    if _, err := tx.ExecContext(ctx, `SET LOCAL synchronous_commit = off`); err != nil {
        return err
    }
    _, err = tx.ExecContext(ctx,
        `INSERT INTO accesses (username, page, at) VALUES ($1, $2, now())`, username, page)
    if err != nil {
        return err
    }
    return tx.Commit()
}
```

`SET LOCAL` only lasts until the end of the transaction. Other connections and transactions keep the default, which is `on`.

There is also the `fsync = off` setting, which turns off `fsync` for everything. It is much more dangerous: a crash can leave the database **corrupted**. It only makes sense in disposable environments, like a test database.

### MySQL: `innodb_flush_log_at_trx_commit`

In MySQL (InnoDB), the choice is made with this setting:

- **`1` (default):** on every `COMMIT`, writes the redo log and calls `fsync`. Fully durable.
- **`2`:** on every `COMMIT`, writes the redo log to the OS cache, and the `fsync` happens once per second. If only MySQL goes down, nothing is lost, because the OS is still up and takes the data to disk. If the whole server goes down, it can lose up to about 1 second.
- **`0`:** writes and calls `fsync` once per second. Even a crash of MySQL alone can lose the last second.

### Redis: snapshots and AOF

Redis keeps everything in memory, and durability is optional. It offers two mechanisms, which can be used together:

- **RDB (snapshot):** from time to time, Redis writes a full picture of the data to disk, in the background. It is compact and fast to load, but a crash loses everything since the last snapshot, which can be minutes.
- **AOF (*append-only file*):** each write command is recorded at the end of a file, similar to a WAL. How durable it is depends on `appendfsync`:
  - `always`: `fsync` on every write. The safest and the slowest.
  - `everysec` (default): `fsync` once per second. Loses at most about 1 second.
  - `no`: lets the OS decide. The fastest and the one that can lose the most.

That makes Redis an **eventually durable** database in its most common settings: what you write reaches the disk, just not at the instant of the OK.

## One disk is not enough

All of this protects against power failures and server crashes. It does not protect against **the disk breaking** or the whole server disappearing. For that, durability needs more than one machine:

- **Replicas**, like the ones in the [consistency]({{ site.baseurl }}/en/consistencia/) article. With synchronous replication, `COMMIT` only returns when the change is on two servers.
- **Backups**, ideally with the WAL archived too, so you can restore the database to an exact moment.

## Is it worth worrying about?

Crashes are rare. A well-run server can go years without shutting down suddenly. But the database you use will run millions of transactions during those years, and a single crash at the wrong moment is enough for a confirmed transfer to disappear.

The defaults of relational databases are durable for a reason. Change them only when you know exactly what you could lose, and preferably only for the data that can take the loss.

## Summary

- Durability: after `COMMIT` returns OK, the change survives crashes.
- The database writes only the **WAL** to disk, which is small and sequential. The tables are updated later, at the **checkpoint**.
- After a crash, the database rereads the WAL and replays what had a `COMMIT`.
- The operating system caches writes. **`fsync()`** forces them to disk, and the database only answers the `COMMIT` after it.
- **Group commit** splits the cost of one `fsync` among several transactions.
- You can trade a little durability for speed: `synchronous_commit` in PostgreSQL, `innodb_flush_log_at_trx_commit` in MySQL, `appendfsync` in Redis.
- Against losing the disk or the server, only replicas and backups help.

With that, the four letters of ACID are complete. If you want to go through the series again from the start, it begins at [what a transaction is]({{ site.baseurl }}/en/transacao/).
