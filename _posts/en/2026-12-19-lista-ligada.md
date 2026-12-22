---
layout: post
title: "Linked list: what it is and how it works inside"
date: 2026-12-19 12:50:00 -0300
image: assets/images/posts/lista-ligada/capa.jpg
serie: estruturas-de-dados
parte: 2
author: eu
description: "What a linked list is, why inserting at the beginning is instant, why finding a position is slow, and when it is worth more than an array."
toc: true
---

In the [article about arrays]({{ site.baseurl }}/en/array-vs-array-dinamico/) we saw that keeping items side by side in memory makes access by index very fast, but it comes at a price: to insert or remove at the beginning or in the middle, every following item has to move one slot. The **linked list** makes the opposite trade. It gives up keeping items side by side and, in return, can insert and remove without shifting anything. In this article you will see how it works inside, how much each operation costs and when it is worth more than an array. The examples are still in Go.

## What a linked list is

A linked list is a sequence of **nodes**. Each node stores two things:

- the item's **value**;
- a **pointer** to the next node, that is, the memory address where the next node lives.

The first node is called the **head**, and the last one points to `nil`, which is the way of saying "that's the end".

![Three nodes at different memory addresses, each pointing to the address of the next one]({{ site.baseurl }}/assets/images/posts/lista-ligada/1-nos-na-memoria.svg)

The big difference from an array is in the drawing: the nodes are **not side by side**. Each one can be anywhere in memory, because it was created separately, at the moment it was needed. What keeps the list in order is not the position in memory but the pointers: 10 knows the next one is at address 1008, 20 knows the next one is at 3112, and 30 knows it is the last.

In Go, a node is a struct that points to another struct of the same type:

```go
type Node struct {
    Value int
    Next  *Node
}
```

And the list from the drawing looks like this:

```go
third := &Node{Value: 30}
second := &Node{Value: 20, Next: third}
head := &Node{Value: 10, Next: second}
```

Notice that the "list" itself is just the `head` pointer. Whoever has the head can reach every other node.

## Walking the list

To visit every item, you start at the head and keep following pointers until you reach `nil`:

```go
for current := head; current != nil; current = current.Next {
    fmt.Println(current.Value)
}
```

Output:

```text
10
20
30
```

This `for` is the heart of almost every piece of linked list code. It is worth reading slowly: it starts at `head`, stops when `current` is `nil` and, on each turn, jumps to the next node.

## The price: finding a position is slow

In an array, finding the item at index 3 was a calculation: start address + 3 × item size. In a linked list that calculation does not exist, because the nodes are scattered. The only way to reach position 3 is to leave the head and follow 3 pointers:

![To reach 40, at position 3, you have to go through 10, 20 and 30]({{ site.baseurl }}/assets/images/posts/lista-ligada/2-percorrer.svg)

```go
func at(head *Node, i int) *Node {
    current := head
    for j := 0; j < i && current != nil; j++ {
        current = current.Next
    }
    return current // nil if the list has fewer than i+1 items
}
```

Position 3 takes 3 steps; position 3 million takes 3 million steps. That is why access by position in a linked list is **O(n)**, not O(1) like in an array. It is the main drawback of a linked list.

## The advantage: inserting without shifting anything

### Inserting at the beginning

To put a new item at the beginning of an array, every item has to move one slot to the right. In a linked list, you just create a node that points to the current head, and that new node becomes the head:

![Before, the head points to 10. After, a new node with 5 points to 10 and becomes the head]({{ site.baseurl }}/assets/images/posts/lista-ligada/3-inserir-no-comeco.svg)

```go
func pushFront(head *Node, value int) *Node {
    return &Node{Value: value, Next: head}
}

head = pushFront(head, 5) // 5 -> 10 -> 20 -> 30
```

It does not matter whether the list has 3 or 3 million nodes: the work is always creating one node and setting one pointer. Inserting at the beginning is **O(1)**. Remember `numbers = append(numbers, ...)`? Something similar happens here: the function returns the new head, and you have to store it back in the variable.

### Inserting in the middle

If you already have the node that comes **before** the position where you want to insert, it is also just two pointer changes:

![30 goes in between 20 and 40: first 30 points to 40, then 20 points to 30]({{ site.baseurl }}/assets/images/posts/lista-ligada/4-inserir-no-meio.svg)

```go
func insertAfter(prev *Node, value int) {
    node := &Node{Value: value}
    node.Next = prev.Next // 1. the new node points to 40
    prev.Next = node      // 2. 20 points to the new node
}
```

The **order matters**. If you do step 2 first, 20 starts pointing to 30 and nobody keeps the address of 40 anymore. The rest of the list is lost. So the rule is: first link the new node to the rest of the list, then link the previous node to the new one.

In the step-by-step below you can see the whole operation, including the part where we **find** the previous node:

<div class="slides-frame"><iframe src="{{ site.baseurl }}/assets/slides/lista-ligada/inserir-no-meio.html" title="Step by step: inserting 30 after 20" loading="lazy" allowfullscreen></iframe></div>
<p class="slides-hint">Click the slide and use the arrows (or → on the keyboard) to move forward. <a href="{{ site.baseurl }}/assets/slides/lista-ligada/inserir-no-meio.html" target="_blank">Open full screen</a></p>

Notice there are two different costs here. The insertion itself, the two pointer changes, is **O(1)**. But if you only know the position (for example, "insert at position 500"), you first have to walk there, and that is **O(n)**. A linked list is only really fast in the middle when you already have the right node in hand.

## Removing

Removing follows the same idea: instead of shifting items, you make the previous node **skip** the node that is leaving.

![20 now points straight to 40, and 30 is left out of the list]({{ site.baseurl }}/assets/images/posts/lista-ligada/5-remover.svg)

```go
func removeAfter(prev *Node) {
    if prev.Next == nil {
        return // there is no node after it
    }
    prev.Next = prev.Next.Next
}
```

And removing the first node is even simpler: `head = head.Next`.

The removed node still exists in memory for a while, but since nobody points to it anymore, Go's garbage collector notices it is no longer used and frees the space. In languages without a garbage collector, like C, you would have to free that memory yourself.

One important detail: to remove a node, you need the node **before** it, because it is the previous node's pointer that changes. In a list where each node only knows the next one, there is no way back.

## Doubly linked list

That "no way back" has a fix. In a **doubly linked list**, each node stores two pointers: one to the next node and one to the previous. And the list also keeps the **tail**, the last node.

![Three nodes, each with a pointer to the previous and to the next, with head on the first and tail on the last]({{ site.baseurl }}/assets/images/posts/lista-ligada/6-duplamente-ligada.svg)

With that:

- you can walk the list in both directions;
- adding or removing at the end becomes O(1), because the tail is already stored;
- with a node in hand, you can remove it in O(1), because it knows its own previous node.

The price is one extra pointer per node and more pointers to keep correct on every operation. Go's standard library has a ready-made doubly linked list in the `container/list` package:

```go
l := list.New()
l.PushBack(20)  // [20]
l.PushFront(10) // [10 20]
l.PushBack(30)  // [10 20 30]

for e := l.Front(); e != nil; e = e.Next() {
    fmt.Println(e.Value)
}
```

Output:

```text
10
20
30
```

## Comparing with the dynamic array

| Operation | Dynamic array | Linked list |
|---|---|---|
| Access by position | O(1) | O(n), walking node by node |
| Insert or remove at the beginning | O(n), shifting items | O(1) |
| Add at the end | Amortized O(1) | O(n) walking to the end, or O(1) keeping the tail |
| Insert or remove in the middle, with the right node in hand | O(n), shifting items | O(1), changing pointers |
| Search for a value | O(n) | O(n) |
| Memory | Items side by side, may have spare capacity | One extra pointer per item, and each node is allocated separately |

### Why, in practice, the array usually wins

Looking only at the table, the linked list seems to win several rows. In practice, the dynamic array is usually faster in most cases, for two reasons.

The first is the **CPU cache**. The processor does not read memory item by item: it brings whole blocks at once into a small, very fast memory, the cache. In an array, when you read an item, its neighbors come along, and the next access is almost free. In a linked list, each node may be somewhere else in memory, and each jump to the next node may mean a slow trip to main memory.

The second is **space**. In Go, a node with an `int` and a pointer takes 16 bytes to store 8 bytes of useful data, and each node is a separate allocation that the garbage collector has to track.

That is why, in Go, the everyday default is still the slice. The linked list shines in specific situations, such as when you keep direct references to nodes and often need to take items out of and put them into the middle. A classic example is the **LRU cache**, which combines a map (to find the node in O(1)) with a doubly linked list (to move the used item to the front in O(1)).

## When to use each one

- Use a **dynamic array** (slice) when you access items by position, often walk the whole collection or only add at the end. This is the most common case.
- Use a **linked list** when you insert and remove a lot at the beginning or in the middle, and you already have the node you will change in hand, without having to search for it.

Even when you do not use a linked list directly, understanding how it works pays off: it shows up inside several other structures, such as queues and some hash table implementations, and it is a favorite topic in technical interviews, precisely because it trains you to think in pointers.

## Practice exercises

The two exercises below are from LeetCode. Try to solve them on your own first, using the link, and only then read the solution. On LeetCode the node is called `ListNode`, with the fields `Val` and `Next`:

```go
type ListNode struct {
    Val  int
    Next *ListNode
}
```

### Exercise 1: Reverse Linked List

**Link:** [LeetCode 206 - Reverse Linked List](https://leetcode.com/problems/reverse-linked-list/) (easy)

**The problem:** you get the head of a linked list and need to return the list reversed.

Example: `1 -> 2 -> 3 -> 4` becomes `4 -> 3 -> 2 -> 1`.

**Why it trains linked lists:** you do not need to create any new node or move any value. You just turn each node's arrow toward the node behind it. It is the perfect exercise for practicing the right order of changing pointers, the same concern we had when inserting in the middle.

**The idea:** walk the list with three pointers.

- `prev` is the node behind, where the current node's arrow will point. It starts as `nil`, because the first node will become the last.
- `current` is the node whose arrow we are turning.
- `next` stores the rest of the list **before** turning the arrow. Without it, when we turn `current`'s arrow, we would lose the path to the following nodes.

```go
func reverseList(head *ListNode) *ListNode {
    var prev *ListNode
    current := head

    for current != nil {
        next := current.Next // store the rest of the list
        current.Next = prev  // turn the arrow backward
        prev = current       // both move one slot
        current = next
    }
    return prev // the old last node is the new head
}
```

Following along with `1 -> 2 -> 3`:

| Turn | current | next | after turning the arrow | prev at the end of the turn |
|---|---|---|---|---|
| start | 1 | | | nil |
| 1 | 1 | 2 | `1 -> nil` | 1 |
| 2 | 2 | 3 | `2 -> 1 -> nil` | 2 |
| 3 | 3 | nil | `3 -> 2 -> 1 -> nil` | 3 |

When `current` reaches `nil`, the loop ends and `prev` points to 3, which is the new head.

And here is the whole algorithm with `1 -> 2 -> 3 -> 4`. Move one step at a time and follow the three pointers:

<div class="slides-frame"><iframe src="{{ site.baseurl }}/assets/slides/lista-ligada/inverter-lista.html" title="Step by step of the reverse list algorithm" loading="lazy" allowfullscreen></iframe></div>
<p class="slides-hint">Click the slide and use the arrows (or → on the keyboard) to move forward. <a href="{{ site.baseurl }}/assets/slides/lista-ligada/inverter-lista.html" target="_blank">Open full screen</a></p>

**Complexity:** O(n) time, because each node is visited once, and O(1) extra memory, because we only use three pointers.

### Exercise 2: Merge Two Sorted Lists

**Link:** [LeetCode 21 - Merge Two Sorted Lists](https://leetcode.com/problems/merge-two-sorted-lists/) (easy)

**The problem:** you get two linked lists, each already in ascending order, and need to join them into a single list that is also in ascending order.

Example: `1 -> 2 -> 4` and `1 -> 3 -> 4` become `1 -> 1 -> 2 -> 3 -> 4 -> 4`.

**Why it trains linked lists:** with arrays, you would create a new array and copy the values into it. With linked lists, you can build the result **reusing the nodes that already exist**, just relinking the pointers. No new node is needed.

**The idea:** look at the first node of each list, take the smaller one, hang it at the end of the result and move forward in that list. Repeat until one of the lists runs out and, at the end, hang what is left of the other one, which is already in order.

There is a trick that makes the code much simpler: start the result with a **dummy node**. Without it, the first node of the result would need special handling, because there is no "end" to hang it on yet. With the dummy node there is always an end, and at the finish you just return what comes after it.

```go
func mergeTwoLists(list1 *ListNode, list2 *ListNode) *ListNode {
    dummy := &ListNode{} // fake node, just so there is somewhere to hang the first one
    tail := dummy

    for list1 != nil && list2 != nil {
        if list1.Val <= list2.Val {
            tail.Next = list1 // hang the node from list 1
            list1 = list1.Next
        } else {
            tail.Next = list2 // hang the node from list 2
            list2 = list2.Next
        }
        tail = tail.Next
    }

    // one of the lists ran out: the rest of the other is already in order
    if list1 != nil {
        tail.Next = list1
    } else {
        tail.Next = list2
    }
    return dummy.Next // skip the dummy node
}
```

Following along with `1 -> 2 -> 4` and `1 -> 3 -> 4`:

| Step | list1 points to | list2 points to | smaller | result so far |
|---|---|---|---|---|
| 1 | 1 | 1 | 1 (from list1, on a tie) | `1` |
| 2 | 2 | 1 | 1 (from list2) | `1 -> 1` |
| 3 | 2 | 3 | 2 | `1 -> 1 -> 2` |
| 4 | 4 | 3 | 3 | `1 -> 1 -> 2 -> 3` |
| 5 | 4 | 4 | 4 (from list1, on a tie) | `1 -> 1 -> 2 -> 3 -> 4` |
| end | nil | 4 | rest of list2 | `1 -> 1 -> 2 -> 3 -> 4 -> 4` |

**Complexity:** O(n + m) time, where `n` and `m` are the lengths of the two lists, and O(1) extra memory, because the nodes are reused.

**The lesson:** the dummy node is a trick that shows up in many linked list problems. Whenever the first node of the result needs a special `if`, it is worth asking whether a dummy node at the beginning solves it.

## Summary

- A linked list is a sequence of nodes scattered across memory, where each node stores its value and a pointer to the next one.
- Finding a position costs O(n), because you have to walk node by node from the head.
- Inserting or removing at the beginning costs O(1). In the middle too, as long as you already have the previous node in hand.
- When changing pointers, the order matters: first link the new node to the rest of the list, then link the previous node to it.
- A doubly linked list also stores the previous node and the tail, and with that it can change the end and remove any node in O(1).
- In practice, the slice is usually faster because of the cache and lower memory use. A linked list is worth it when inserting and removing in the middle is the main operation.

In the next article, we will use these two pieces, array and linked list, to build **stacks and queues**.
