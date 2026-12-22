---
layout: post
title: "Array vs dynamic array: what they are and how they work inside"
serie: estruturas-de-dados
parte: 1
author: eu
image: assets/images/posts/arrays/capa.jpg
description: "What an array is, why access by index is so fast, and how a dynamic array manages to grow even though it is built on top of a fixed-size array."
toc: true
---

The array is the most basic data structure there is, and almost every other one is built on top of it. In this article you will see what an array is, why reading one of its positions is so fast, and how the **dynamic array** solves the biggest limitation of a plain array: its fixed size. The examples are in Go, where the dynamic array is called a **slice**.

## What an array is

An array is a sequence of items **of the same type**, stored **side by side in memory**, in a single contiguous block. Each item is identified by an **index**, which starts at 0.

![An array of 5 integers taking up contiguous memory positions, from address 1000 to 1016]({{ site.baseurl }}/assets/images/posts/arrays/1-memoria-contigua.svg)

In the drawing we have an array with 5 integers. Each integer takes 4 bytes, so if the first one is at address 1000, the second is at 1004, the third at 1008, and so on. There is no empty space between them, and the memory right before and after the array may be in use by other data in the program.

In Go, an array has its size written in the type itself:

```go
numbers := [5]int{10, 20, 30, 40, 50}

fmt.Println(numbers[3])   // 40
fmt.Println(len(numbers)) // 5
```

That `5` is part of the type `[5]int` and **never changes**. For Go, a `[5]int` and a `[6]int` are different types.

## Why access by index is so fast

Since the items sit side by side and all have the same size, the computer does not need to search for anything to find a position. It does a calculation:

![Calculating the address of the item at index 3: 1000 + 3 × 4 = 1012]({{ site.baseurl }}/assets/images/posts/arrays/2-acesso-por-indice.svg)

> **item address = start address + index × size of each item**

This calculation takes the same time for index 3 or for index 3 million. That is why we say access by index in an array is **O(1)**, meaning constant time. It is the main advantage of an array.

## The limitation: the size is fixed

The problem shows up when you want to add one more item. The memory block was reserved with room for exactly 5 items, and the position right after it may already be taken by other data.

![A full array with 5 items, and the number 60 with no room to fit]({{ site.baseurl }}/assets/images/posts/arrays/3-array-estatico-cheio.svg)

With a plain array, the only way out is to create a bigger array yourself and copy everything into it. Doing that by hand every time is tedious and easy to get wrong. That is exactly the work a dynamic array automates.

## What a dynamic array is

A dynamic array is **a plain array underneath**, plus a small piece of logic that takes care of growing for you. It keeps two numbers:

- **Length**: how many items you actually put in.
- **Capacity**: how many items fit in the reserved memory block.

![A dynamic array with length 3 and capacity 6, with 3 reserved positions still empty]({{ site.baseurl }}/assets/images/posts/arrays/4-tamanho-capacidade.svg)

While the length is smaller than the capacity, adding an item at the end is simple: it goes into the next free position and the length grows by 1.

### How it grows

When the dynamic array is full (length equal to capacity) and you add one more item, this happens:

![A full array with capacity 4 being copied into a new array with capacity 8, with the new item 50 at the end]({{ site.baseurl }}/assets/images/posts/arrays/5-crescimento.svg)

1. It reserves a new block, usually with **double** the capacity.
2. It copies all the old items into the new block.
3. It puts the new item at the end.
4. It frees the old block.

The growth factor varies between languages. Go doubles the capacity while the slice is small and switches to smaller steps once it gets large. The idea is always the same: grow proportionally, not one at a time.

In Go, the slice shows this directly: `len` is the length and `cap` is the capacity.

```go
numbers := make([]int, 0, 4) // length 0, capacity 4

for i := 1; i <= 5; i++ {
    numbers = append(numbers, i*10)
    fmt.Printf("len=%d cap=%d %v\n", len(numbers), cap(numbers), numbers)
}
```

Output:

```text
len=1 cap=4 [10]
len=2 cap=4 [10 20]
len=3 cap=4 [10 20 30]
len=4 cap=4 [10 20 30 40]
len=5 cap=8 [10 20 30 40 50]
```

Look at the last line: the slice was full (`len=4 cap=4`), so `append` created a new array with capacity 8, copied the 4 items and put 50 at the end, exactly like in the drawing. That is why the result of `append` always has to be stored back in the variable (`numbers = append(numbers, ...)`): after growing, the slice points to another memory block.

In the step-by-step below you can see each `append` happen, with `len` and `cap` changing:

<div class="slides-frame"><iframe src="{{ site.baseurl }}/assets/slides/arrays/append-crescendo.html" title="Step by step of append: the slice growing" loading="lazy" allowfullscreen></iframe></div>
<p class="slides-hint">Click the slide and use the arrows (or → on the keyboard) to move forward. <a href="{{ site.baseurl }}/assets/slides/arrays/append-crescendo.html" target="_blank">Open full screen</a></p>


### If copying is expensive, why is append considered fast?

Copying every item costs O(n), and that sounds bad. The trick is growing **proportionally**: since the capacity doubles each time, copies get rarer and rarer. To reach 1,000 items starting from capacity 1, the array grows only about 10 times (1, 2, 4, 8, ..., 1024).

If you add up all the copying work and divide it by the number of insertions, the result is a constant cost per insertion. This kind of analysis is called **amortized cost**, and that is why we say appending to a dynamic array is **amortized O(1)**: most insertions are instant, and every now and then one is slower.

## Comparing the two

| Operation | Array | Dynamic array |
|---|---|---|
| Read or change by index | O(1) | O(1) |
| Add at the end | Not possible (fixed size) | Amortized O(1) |
| Insert or remove in the middle | O(n), shifting items | O(n), shifting items |
| Size | Fixed, set at creation | Grows as needed |
| Memory | Exactly what was asked for | May have reserved space left empty |

Notice that inserting **in the middle** is slow in both: to open space at position 2, every item in the following positions has to move one slot to the right.

## When to use each one

- Use a **fixed-size array** when you know exactly how many items you will have and want the minimum memory, for example the 7 days of the week or the pixels of an image with a known size.
- Use a **dynamic array** when the number of items changes over time, which is the most common case. That is why, in Go, you use slices (`[]int`) day to day and arrays (`[5]int`) only in specific cases.

## Practice exercises

Now it is time to write some code. The two exercises below are from LeetCode. Try to solve them on your own first, using the link, and only then read the solution.

### Exercise 1: Remove Duplicates from Sorted Array (array)

**Link:** [LeetCode 26 - Remove Duplicates from Sorted Array](https://leetcode.com/problems/remove-duplicates-from-sorted-array/) (easy)

**The problem:** you get a **sorted** array of integers with repeated numbers. You need to leave each number appearing only once, **in the array itself**, without creating another one, and return how many unique numbers are left (`k`). Only the first `k` positions matter.

Example: `[0, 0, 1, 1, 1, 2, 2, 3, 3, 4]` becomes `[0, 1, 2, 3, 4, ...]` and the answer is `k = 5`.

**Why it trains arrays:** the problem forbids using another array. You work inside the same memory block, reading and writing by index, which is exactly the O(1) operation we saw above.

**The idea:** use two indexes walking through the same array.

- `i` reads each number, from left to right.
- `k` marks the next position where a **new** number should be written.

Since the array is sorted, repeated numbers sit together. You only need to compare the current number with the last one written: if it is different, it is new, so we write it to `nums[k]` and move `k` forward.

```go
func removeDuplicates(nums []int) int {
    if len(nums) == 0 {
        return 0
    }

    k := 1 // the first number is always unique
    for i := 1; i < len(nums); i++ {
        if nums[i] != nums[k-1] { // different from the last unique written?
            nums[k] = nums[i]     // write it to the next free position
            k++
        }
    }
    return k
}
```

Following along with `[1, 1, 2]`:

| i | nums[i] | last unique (nums[k-1]) | action | array | k |
|---|---|---|---|---|---|
| start | | | | `[1, 1, 2]` | 1 |
| 1 | 1 | 1 | equal, skip | `[1, 1, 2]` | 1 |
| 2 | 2 | 1 | different, write to [1] | `[1, 2, 2]` | 2 |

Answer: `k = 2`, and the first two positions are `[1, 2]`.

And here is the whole algorithm on a bigger array, `[1, 1, 2, 3, 3, 4]`. Move one step at a time and follow the indexes `i` and `k`:

<div class="slides-frame"><iframe src="{{ site.baseurl }}/assets/slides/arrays/remover-duplicados.html" title="Step by step of the remove duplicates algorithm" loading="lazy" allowfullscreen></iframe></div>
<p class="slides-hint">Click the slide and use the arrows (or → on the keyboard) to move forward. <a href="{{ site.baseurl }}/assets/slides/arrays/remover-duplicados.html" target="_blank">Open full screen</a></p>


**Complexity:** O(n) time, because each item is read once, and O(1) extra memory, because we only use two variables.

### Exercise 2: Concatenation of Array (dynamic array)

**Link:** [LeetCode 1929 - Concatenation of Array](https://leetcode.com/problems/concatenation-of-array/) (easy)

**The problem:** given an array `nums` of length `n`, return an array `ans` of length `2n` that is `nums` followed by `nums` again.

Example: `[1, 2, 1]` becomes `[1, 2, 1, 1, 2, 1]`.

**Why it trains dynamic arrays:** here we **create** a new slice, and there are two ways to do it. Comparing them shows in practice the cost of growing that we saw in the drawing.

**Way 1: let `append` grow on its own**

```go
func getConcatenation(nums []int) []int {
    var ans []int              // len=0, cap=0
    ans = append(ans, nums...) // grows to fit n items
    ans = append(ans, nums...) // full again: grows and copies everything
    return ans
}
```

It works, but the second `append` finds the slice full, so Go has to reserve a bigger block and **copy** the items that were already there. It is exactly the step-by-step from the growth drawing.

**Way 2: reserve the right size from the start**

We already know the answer will have exactly `2n` items. So we can create the slice with that length and just fill it by index:

```go
func getConcatenation(nums []int) []int {
    n := len(nums)
    ans := make([]int, 2*n) // a single block, already at the final size

    for i, v := range nums {
        ans[i] = v   // first half
        ans[i+n] = v // second half
    }
    return ans
}
```

This way there is **a single** memory reservation and no extra copy. Both ways are O(n), but the second one avoids unnecessary work.

**The lesson:** use `append` freely when you do not know how many items you will have. When you do know, create the slice with `make([]T, length)` or `make([]T, 0, capacity)` and keep it from having to grow halfway through.

## Summary

- An array stores items of the same type side by side in memory, which lets you access any position in O(1).
- A plain array has a fixed size and cannot grow.
- A dynamic array is a plain array plus tracking of **length** and **capacity**. When it fills up, it copies everything into a bigger block.
- Since it grows proportionally, adding at the end costs amortized O(1).
- When you already know the final size, reserving the capacity with `make` avoids unnecessary copies.
