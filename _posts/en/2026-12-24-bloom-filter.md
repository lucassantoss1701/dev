---
layout: post
title: "Bloom filter: knowing it doesn't exist without searching"
date: 2026-12-24 09:30:00 -0300
image: assets/images/posts/bloom-filter/capa.jpg
serie: banco-de-dados-indices
parte: 7
author: eu
description: "How a row of bits answers whether an item does not exist without querying the database, with a Go implementation, the trade-off between space and error, and where databases use it."
toc: true
---

On a sign-up form, someone types a username and the screen says whether it is already taken. Each attempt becomes a database query, and many of them end in "not found". The **Bloom filter** is a small structure that fits in memory and answers a good part of those questions without going to the database. In this article you will see how it works, an implementation in Go and where databases use it.

## The problem

With an index on `username`, each search is already fast: a few pages. But it still goes over the network, takes up a connection and may need the disk. Multiplied by thousands of people typing, it becomes load.

One way out is to keep all the names in an in-memory cache, such as Redis. It works, but now there is a second copy of every name to pay for and keep up to date.

The Bloom filter starts from another idea: to say that a name **does not exist**, you do not need to store the names.

## How it works

It is a row of bits, all starting at 0, and a few hash functions. A hash function turns a text into a number, always the same one for the same text. Taking the remainder of the division by the size of the row, that number becomes a position.

**To add**, compute the item's positions and turn those bits on. The drawing uses 16 bits and two functions:

![Adding ana turns on bits 3 and 10. Adding bruno turns on bits 6 and 10, and 10 was already on]({{ site.baseurl }}/assets/images/posts/bloom-filter/1-adicionar.en.svg)

**To query**, compute the item's positions and look at the bits:

- If **any is 0**, the item was definitely never added. If it had been, the bit would be on.
- If **all are 1**, the item **may** exist. The bits may have been turned on by other items.

![Ana has both bits on and exists. Carla has one bit off, so she definitely does not exist. Davi has both turned on by other names: a false positive]({{ site.baseurl }}/assets/images/posts/bloom-filter/2-consultar.en.svg)

A wrong "maybe", like Davi's, is called a **false positive**. It does not give the user a wrong answer, only a trip to the database that was not needed. The opposite, saying that something that exists does not, **never happens**.

The sign-up flow becomes: check the filter. If it says "no", the name is free and you are done. If it says "maybe", ask the database. When saving, what guarantees there is no repetition is still the `UNIQUE` constraint, because two people can pick the same name at the same time.

## An implementation in Go

```go
type BloomFilter struct {
	bits  []uint64
	m     uint64 // number of bits
	k     uint64 // positions set per item
	seed1 maphash.Seed
	seed2 maphash.Seed
}

// New creates a filter for n items with false positive rate p (0.01 = 1%).
func New(n int, p float64) *BloomFilter {
	m := uint64(math.Ceil(-float64(n) * math.Log(p) / (math.Ln2 * math.Ln2)))
	k := uint64(math.Round(float64(m) / float64(n) * math.Ln2))
	return &BloomFilter{
		bits:  make([]uint64, (m+63)/64),
		m:     m,
		k:     k,
		seed1: maphash.MakeSeed(),
		seed2: maphash.MakeSeed(),
	}
}

func (b *BloomFilter) Add(item string) {
	h1, h2 := maphash.String(b.seed1, item), maphash.String(b.seed2, item)
	for i := uint64(0); i < b.k; i++ {
		pos := (h1 + i*h2) % b.m
		b.bits[pos/64] |= 1 << (pos % 64)
	}
}

// MayContain returns false when the item was definitely not added.
func (b *BloomFilter) MayContain(item string) bool {
	h1, h2 := maphash.String(b.seed1, item), maphash.String(b.seed2, item)
	for i := uint64(0); i < b.k; i++ {
		pos := (h1 + i*h2) % b.m
		if b.bits[pos/64]&(1<<(pos%64)) == 0 {
			return false
		}
	}
	return true
}
```

Instead of several hash functions, the code uses two and combines the results (`h1 + i*h2`) to generate as many positions as it needs, a common technique called *double hashing*. `New` computes the size and the number of positions with the classic Bloom filter formulas, from how many items you expect and how much error you accept.

`maphash` uses a seed that is only valid within the process. To save the filter to a file or share it between servers, switch to a fixed hash, such as `xxhash` or `murmur3`.

## How much space, how much error

I put 1 million names in the filter and queried another million that were not there:

| Requested error | Positions per item | Size | Measured false positives | False negatives |
|---|---|---|---|---|
| 10% | 3 | 585 KB | 10.1% | 0 |
| 1% | 7 | 1,170 KB | 1.0% | 0 |
| 0.1% | 10 | 1,755 KB | 0.1% | 0 |

With **1.2 MB**, the filter avoids 99% of the trips to the database for names that do not exist. That is about 10 bits per item, whether the name has 5 letters or 50. Each time the error drops 10x, it takes roughly 5 more bits per item.

## The limitations

- **It fills up.** I put 1 million names in a filter built for 100 thousand. Almost every bit ended up on, and false positives went to **99.5%**. It does not raise an error or become incorrect, it just stops helping. Size it with room to spare and rebuild it when it grows.
- **You cannot remove.** Turning off ana's bits would also turn off one of bruno's, and then the filter would say bruno does not exist. If removals are common, rebuild the filter from time to time or use a variation, such as the *counting Bloom filter*, which stores counters instead of bits.
- **It only answers "does it exist?".** It does not return the item, does not list and does not do range searches.
- **It has to keep up with the database.** Every new name has to go into the filter. A name that is in the database and not in the filter makes it wrongly answer "does not exist".

## Where databases use it

- **Cassandra and RocksDB:** these databases store data in several files on disk, and a key may be in any of them. Each file has a Bloom filter in memory, and a search only opens the ones that answer "maybe".
- **PostgreSQL:** offers the filter as an index. The `bloom` extension is for tables with many columns searched by equality in any combination. Starting with version 14, BRIN indexes, which store a summary per block of pages, can also use a Bloom filter as the summary.
- **Redis:** has ready-made commands, such as `BF.ADD` and `BF.EXISTS`, useful when several servers need the same filter.

## When it is worth it

It pays off when many searches end in **"does not exist"** and each search is expensive: a slow disk, a network call, an external service. If almost everything you look for exists, the filter answers "maybe" almost every time and you pay for both lookups. And, for a small table with an index, the database alone is usually enough.

## Summary

- The Bloom filter stores **bits**, not the items. That is why it is so small.
- "No" is certain. "Maybe" has to be confirmed in the database.
- With about 10 bits per item, the error is 1%.
- It fills up, does not accept removal and has to receive every new item.
- It is worth it when many searches are for things that do not exist.
