---
layout: post
title: "Consistency: when the data and the reads tell the same story"
date: 2026-12-22 10:00:00 -0300
image: assets/images/posts/consistencia/capa.jpg
serie: banco-de-dados-acid
parte: 4
author: eu
description: "The two meanings of consistency in databases: data that does not contradict itself, guaranteed by constraints and transactions, and reads that see what was just written, even with replicas."
toc: true
---

[Atomicity]({{ site.baseurl }}/en/atomicidade/) guarantees that a transaction happens completely or not at all, and [isolation]({{ site.baseurl }}/en/isolamento/) controls what a transaction sees of the others. **Consistency** is the goal those two help reach: the data in the database has to make sense.

The word shows up in two different contexts, and it is worth separating them from the start:

1. **Data consistency:** what is stored does not contradict itself. This is the "C" in ACID.
2. **Read consistency:** after something is written, whoever reads sees the new value. This problem appears when the database has more than one copy of the data.

## Data consistency

### An example: photos and likes

Imagine a social network with two tables. `photos` stores each photo and how many likes it has. `likes` stores who liked what, one row per like.

Storing the total on the photo itself is common: showing "5 likes" on the screen is much faster than counting the rows in `likes` every time. The price is that the same information now exists in **two places**, and they have to agree.

Here is a state where they do not agree:

![The photos table says photo 1 has 5 likes, but the likes table only has 2 rows for it. And there is a like for photo 4, which no longer exists]({{ site.baseurl }}/assets/images/posts/consistencia/1-fotos-e-curtidas.svg)

There are two problems here:

- photo 1 says it has 5 likes, but only 2 exist;
- there is a like on photo 4, which was already deleted. It is a row pointing to something that does not exist, an **orphan row**.

No statement failed to get here. Each `INSERT`, `UPDATE` and `DELETE` worked on its own. The data became **inconsistent** because nobody enforced the rules that tie one table to the other.

### Who defines what "consistent" means

The database does not guess that `photos.likes` should equal the number of rows in `likes`. Whoever knows the business rules is whoever models the database, and that person has to write them down.

There are two places for that: in the database itself, with **constraints**, and in the application, using **transactions**.

### Rules in the database: constraints

A constraint is a rule the database checks on every write. If the statement breaks the rule, it is refused with an error, and nothing is written.

```sql
CREATE TABLE photos (
    id     BIGINT PRIMARY KEY,
    url    TEXT   NOT NULL,
    likes  INT    NOT NULL DEFAULT 0 CHECK (likes >= 0)
);

CREATE TABLE likes (
    username  TEXT   NOT NULL,
    photo_id  BIGINT NOT NULL REFERENCES photos (id) ON DELETE CASCADE,
    PRIMARY KEY (username, photo_id)
);
```

Each line there solves one kind of mess:

- **`PRIMARY KEY`** prevents two photos with the same id. In `likes`, the key `(username, photo_id)` prevents the same person from liking the same photo twice.
- **`NOT NULL`** prevents a photo without an address.
- **`CHECK (likes >= 0)`** prevents a negative counter.
- **`REFERENCES photos (id)`** is the **foreign key**. It prevents a like on a photo that does not exist. This is what is called **referential integrity**.
- **`ON DELETE CASCADE`** says what to do when the photo is deleted: delete its likes along with it. Without it, deleting the photo would be refused while it still had likes.

With these two tables, the like on photo 4 in the drawing simply could not exist.

### Rules in the application: transactions

The rule "the counter equals the number of likes" does not fit in a simple constraint. It depends on two writes happening together: inserting the like and adding 1 to the counter.

This is where atomicity and isolation come in:

```go
func like(ctx context.Context, db *sql.DB, username string, photoID int64) error {
    tx, err := db.BeginTx(ctx, nil)
    if err != nil {
        return err
    }
    defer tx.Rollback()

    _, err = tx.ExecContext(ctx,
        `INSERT INTO likes (username, photo_id) VALUES ($1, $2)`, username, photoID)
    if err != nil {
        var pgErr *pgconn.PgError
        if errors.As(err, &pgErr) && pgErr.Code == "23505" {
            return nil // already liked: do nothing
        }
        return err
    }

    _, err = tx.ExecContext(ctx,
        `UPDATE photos SET likes = likes + 1 WHERE id = $1`, photoID)
    if err != nil {
        return err
    }
    return tx.Commit()
}
```

Three details make this code keep the data consistent:

- **Both writes are in the same transaction.** If the program crashes between the `INSERT` and the `UPDATE`, atomicity undoes the `INSERT`. Without the transaction, there would be one more like than the counter shows.
- **The `UPDATE` adds in the database itself** (`likes = likes + 1`), instead of reading the number, adding in Go and writing it back. Reading and writing separately is the road to the [lost update]({{ site.baseurl }}/en/isolamento/#lost-update): two likes at the same time and one of them is lost.
- **A repeated like becomes an expected error.** Code `23505` is PostgreSQL's duplicate key error. What prevents the double like is the constraint, and the code only decides what to do when it fires.

### Corrupted data does not fix itself

If an inconsistency is already stored, nothing in the database will fix it over time. The wrong counter will keep showing 5 until someone fixes it.

That is why it pays to put the rule in place **before** the data comes in. When the damage is done, the fix is a routine that recalculates the value from the source of truth:

```sql
UPDATE photos p
SET likes = (SELECT count(*) FROM likes l WHERE l.photo_id = p.id);
```

On a large table, run this little by little, in batches of ids, so you do not lock the whole table at once.

## Read consistency

The second meaning of the word is not about what is stored, but about what whoever reads can **see**. The expected rule is simple: after a `COMMIT` returns OK, the next read should bring the new value.

With a single database server, this happens naturally. The problem shows up when there are **replicas**.

### Why replicas exist

Many systems read much more than they write. A common way to handle the load is to have a **primary** server, which receives every write, and one or more **replicas**, which receive a copy of everything and serve the reads.

Copying from the primary to the replica takes time. It can be 1 millisecond or, at a bad moment, several seconds. And during that gap this happens:

![The program writes 400 to the primary and right after reads from the replica, which still shows 500]({{ site.baseurl }}/assets/images/posts/consistencia/2-replica-atrasada.svg)

The data is right. The primary has 400, and the replica will have it too in a moment. But the read happened **too early** and brought back the old value. Move one step at a time:

<div class="slides-frame"><iframe src="{{ site.baseurl }}/assets/slides/consistencia/replica-atrasada.html" title="Step by step: reading from the replica right after writing" loading="lazy" allowfullscreen></iframe></div>
<p class="slides-hint">Click the slide and use the arrows (or → on the keyboard) to move forward. <a href="{{ site.baseurl }}/assets/slides/consistencia/replica-atrasada.html" target="_blank">Open full screen</a></p>

### Eventual consistency

This behavior has a name: **eventual consistency**. If writes stop, at some point every copy will show the same value. There is no guarantee of when.

For many things, that is acceptable. If someone else's like counter shows up 1 second late, nobody notices. But for the balance you just moved, seeing the old value is alarming and can lead to wrong decisions.

Notice that eventual consistency only applies to **late reads**. It does nothing for the inconsistent data from the first part: a counter written wrong will arrive wrong at every replica.

### Synchronous and asynchronous replication

The delay depends on how the primary sends changes to the replica:

![In synchronous replication, COMMIT only returns after the replica confirms. In asynchronous, COMMIT returns right away and the replica receives the change later]({{ site.baseurl }}/assets/images/posts/consistencia/3-sincrona-assincrona.svg)

- **Synchronous:** `COMMIT` only returns after the replica confirms it received the change. Reading from the replica is safe, but every write gets slower, and if the replica goes down the primary is left waiting.
- **Asynchronous:** `COMMIT` returns as soon as the primary has written, and the replica receives the change later. It is fast, but a read from the replica may be stale.

Most databases use asynchronous replication by default. In PostgreSQL, synchronous replication is turned on with the `synchronous_standby_names` setting.

Even with synchronous replication there is a detail: in PostgreSQL, by default (`synchronous_commit = on`), the primary waits for the replica to **write** the change to disk, but not to **apply** it. To guarantee that a read on the replica already sees the new value, the setting has to be `remote_apply`, which is the slowest.

### How to read what you just wrote

The most common solution is simple: **read from the primary right after writing**. The rest of the reads keep going to the replicas.

```go
type DB struct {
    Primary *sql.DB
    Replica *sql.DB
}

func (d *DB) Withdraw(ctx context.Context, owner string, amount int) (int, error) {
    var balance int
    err := d.Primary.QueryRowContext(ctx,
        `UPDATE accounts SET balance = balance - $1 WHERE owner = $2 RETURNING balance`,
        amount, owner).Scan(&balance)
    return balance, err // the new balance comes from the primary, in the same response
}

func (d *DB) Statement(ctx context.Context, owner string) (*sql.Rows, error) {
    // a screen that tolerates a few seconds of delay can read from the replica
    return d.Replica.QueryContext(ctx,
        `SELECT created_at, amount FROM movements WHERE owner = $1 ORDER BY created_at DESC`, owner)
}
```

`RETURNING` returns the already updated balance in the `UPDATE`'s own response, without a second query. When the next screen also needs the new value, a common strategy is to flag the user for a few seconds after a write and send their reads to the primary during that window.

This problem is not exclusive to relational databases. MongoDB, Cassandra, DynamoDB and other NoSQL databases also replicate, and all of them offer some way to choose between reading fast from any copy and reading the most recent value.

## The "C" in ACID and the "C" in CAP

If you have heard of the **CAP theorem**, it also has a "C" for consistency. The two are not the same thing.

- The **C in ACID** is data consistency: the business rules still hold after each transaction.
- The **C in CAP** is closer to read consistency: every copy answers as if it were a single one, always with the most recent value.

When someone says a database "is not consistent", it is worth asking which of the two they mean.

## Summary

- Consistency has two meanings: data that does not contradict itself and reads that see what has already been written.
- Whoever models the database defines what consistent means. The database only enforces the rules that were written down.
- Constraints (`PRIMARY KEY`, `NOT NULL`, `CHECK`, `UNIQUE`, foreign key) block invalid data at the door.
- Rules involving more than one write depend on transactions: atomicity prevents half-done work, and isolation keeps one write from overwriting another.
- Data written wrong does not fix itself. You need a repair routine.
- Asynchronous replicas can return stale values for a while. That is eventual consistency.
- To read what you just wrote, read from the primary.

In the next and last article of the series, [durability]({{ site.baseurl }}/en/durabilidade/): what guarantees that a confirmed `COMMIT` is still there after the power goes out.
