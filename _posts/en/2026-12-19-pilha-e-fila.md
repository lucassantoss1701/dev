---
layout: post
title: "Stack and queue: two simple rules on top of arrays and linked lists"
date: 2026-12-19 12:55:00 -0300
image: assets/images/posts/pilha-e-fila/capa.jpg
serie: estruturas-de-dados
parte: 3
author: eu
description: "What stacks and queues are, why they are usage rules rather than new structures, and how to build each one with a slice, a linked list and a circular queue in Go."
toc: true
---

In the two previous articles we saw the two basic pieces: the [array]({{ site.baseurl }}/en/array-vs-array-dinamico/), with items side by side in memory, and the [linked list]({{ site.baseurl }}/en/lista-ligada/), with scattered nodes linked by pointers. Stacks and queues are not a third way of storing data. They are **usage rules**: they say where items go in and where they come out. That is why you can build both on top of an array or a linked list, and that is exactly what we are going to do. The examples are still in Go.

## Stack: the last one in is the first one out

Think of a stack of plates. You put a new plate **on top** and, when you need one, you also take it **from the top**. The plate at the bottom was the first to go in and will be the last to come out.

![A stack with 10, 20 and 30. 40 goes on top, and 30 is the first to leave]({{ site.baseurl }}/assets/images/posts/pilha-e-fila/1-pilha.svg)

This rule is called **LIFO**, *last in, first out*. A stack has three operations:

- **push**: puts an item on top;
- **pop**: takes the item from the top and returns it;
- **peek**: looks at the top item without taking it.

You use stacks all the time, even without noticing. An editor's **undo** (Ctrl+Z) undoes the last thing you did first. The browser's **back** button goes back to the last page you visited. And your program's execution itself uses a stack: each function call is pushed, and when the function finishes it is popped and the program returns to the caller. That stack is where the name of the *stack overflow* error comes from, when an infinite recursion pushes calls until nothing more fits.

### Stack with a slice

The most natural way to build a stack in Go is with a slice, using its **end** as the top. We already know adding at the end with `append` is amortized O(1), and taking from the end is just shrinking the length:

```go
type Stack struct {
    items []int
}

func (s *Stack) Push(v int) {
    s.items = append(s.items, v)
}

func (s *Stack) Pop() (int, bool) {
    if len(s.items) == 0 {
        return 0, false // empty stack
    }
    top := s.items[len(s.items)-1]
    s.items = s.items[:len(s.items)-1]
    return top, true
}

func (s *Stack) Peek() (int, bool) {
    if len(s.items) == 0 {
        return 0, false
    }
    return s.items[len(s.items)-1], true
}
```

Notice that no item is shifted: everything happens at the end of the slice. The returned `bool` tells you whether the stack was empty, since there is no top to return in that case.

```go
var s Stack
s.Push(10)
s.Push(20)
s.Push(30)

fmt.Println(s.Pop()) // 30 true
fmt.Println(s.Pop()) // 20 true
fmt.Println(s.Pop()) // 10 true
fmt.Println(s.Pop()) // 0 false
```

### Stack with a linked list

With a linked list, using the same `Node` type from the previous article, the top is the **head**. Pushing is inserting at the beginning and popping is removing the first node, the two O(1) operations we saw in the previous article:

```go
type LinkedStack struct {
    top *Node
}

func (s *LinkedStack) Push(v int) {
    s.top = &Node{Value: v, Next: s.top}
}

func (s *LinkedStack) Pop() (int, bool) {
    if s.top == nil {
        return 0, false
    }
    v := s.top.Value
    s.top = s.top.Next
    return v, true
}
```

Both versions are O(1). In practice, the slice version is usually faster for the same reasons as in the previous article: the items sit together in memory and there is no allocation per item. In Go, use the slice.

## Queue: the first one in is the first one out

Now think of a line at the bank. Whoever arrives joins the **back** of the line, and whoever is served leaves from the **front**. Whoever arrived first is served first.

![A queue with 10, 20, 30 and 40. 50 joins at the back, and the front item leaves from the other side]({{ site.baseurl }}/assets/images/posts/pilha-e-fila/2-fila.svg)

This rule is called **FIFO**, *first in, first out*. The operations are:

- **enqueue**: puts an item at the back;
- **dequeue**: takes the item from the front and returns it;
- **peek**: looks at the front item without taking it.

Queues show up whenever something has to be processed **in the order it arrived**: requests waiting for a server, messages in a messaging system, documents waiting for the printer, or breadth-first search in a graph, which visits neighbors in the order they were discovered.

The difference from a stack looks small, but it changes the implementation a lot: items go in at one end and come out at the **other**.

### Queue with a slice: the front problem

The first idea is to use a slice, adding at the end with `append` and taking from the beginning:

```go
queue := []int{}
queue = append(queue, 10, 20, 30) // join at the back

first := queue[0] // look at the front
queue = queue[1:] // take the front

fmt.Println(first, queue) // 10 [20 30]
```

In many languages, taking the first item out of an array shifts every other item one slot to the left, and that is O(n) on every dequeue. In Go, `queue[1:]` copies nothing: it just makes the slice start one position later, so it is O(1). The cost is something else: the positions left behind keep taking up memory in the underlying array and cannot be reused until the next growth copies only the items still in the queue.

For a small, short-lived queue, like the one in a breadth-first search, this works well and is what many people use in Go. For a queue that keeps running for a long time, there are better options.

### Queue with a linked list

With a linked list, the solution is to keep **two** pointers: one to the front, where items leave, and another to the back, where they join.

![A linked list with 10, 20 and 30. The front points to 10, where items leave, and the back points to 30, where they join]({{ site.baseurl }}/assets/images/posts/pilha-e-fila/3-fila-lista-ligada.svg)

```go
type Queue struct {
    front *Node
    back  *Node
}

func (q *Queue) Enqueue(v int) {
    node := &Node{Value: v}
    if q.back == nil { // empty queue: the new node is both front and back
        q.front, q.back = node, node
        return
    }
    q.back.Next = node
    q.back = node
}

func (q *Queue) Dequeue() (int, bool) {
    if q.front == nil {
        return 0, false
    }
    v := q.front.Value
    q.front = q.front.Next
    if q.front == nil { // the queue is now empty
        q.back = nil
    }
    return v, true
}
```

Both operations are O(1) and no memory gets stuck. The two `if`s handle the edge cases: when the queue is empty, the front and the back are the same node; and when the last item leaves, both have to go back to `nil`.

### Circular queue

There is a way to have an O(1) queue on top of an **array**, without shifting anything and without leaving memory stuck: the **circular queue** (also called a *ring buffer*). The idea is to treat the array as if its end were glued to its beginning. Instead of moving the items, you move two numbers:

- **front**: the index of the first item in the queue;
- **size**: how many items the queue has.

The next item goes into position `(front + size) % capacity`. The `%` (remainder of the division) is what does the trick: when the calculation goes past the last index, it wraps back to the beginning of the array.

![An array of 5 positions with 60, empty, 30, 40 and 50. The front is at index 2, and 60 went into index 0 after wrapping around]({{ site.baseurl }}/assets/images/posts/pilha-e-fila/4-fila-circular.svg)

```go
type CircularQueue struct {
    items []int
    front int // index of the first item
    size  int // how many items the queue has
}

func NewCircularQueue(capacity int) *CircularQueue {
    return &CircularQueue{items: make([]int, capacity)}
}

func (q *CircularQueue) Enqueue(v int) bool {
    if q.size == len(q.items) {
        return false // full queue
    }
    back := (q.front + q.size) % len(q.items)
    q.items[back] = v
    q.size++
    return true
}

func (q *CircularQueue) Dequeue() (int, bool) {
    if q.size == 0 {
        return 0, false // empty queue
    }
    v := q.items[q.front]
    q.front = (q.front + 1) % len(q.items)
    q.size--
    return v, true
}
```

In the step-by-step below, the queue has capacity 5. We enqueue 10, 20 and 30, dequeue twice and then enqueue 40, 50 and 60. Look at 60: it does not fit after index 4, so the calculation makes the index wrap around and it goes into index 0, which was already free.

<div class="slides-frame"><iframe src="{{ site.baseurl }}/assets/slides/pilha-e-fila/fila-circular.html" title="Step by step of the circular queue" loading="lazy" allowfullscreen></iframe></div>
<p class="slides-hint">Click the slide and use the arrows (or → on the keyboard) to move forward. <a href="{{ site.baseurl }}/assets/slides/pilha-e-fila/fila-circular.html" target="_blank">Open full screen</a></p>

A circular queue has a fixed capacity, like a plain array. When it fills up, you can reject the new item, as in the code above, or create a bigger array and copy the items, like a dynamic array does.

It is widely used when the maximum size is known: audio, network and log buffers. And you have probably used one without knowing: a **buffered channel** in Go (`make(chan int, 5)`) stores its items in a circular queue internally.

## Comparing the implementations

| | Slice | Linked list | Circular queue |
|---|---|---|---|
| Stack: push and pop | Amortized O(1) | O(1) | — |
| Queue: enqueue | Amortized O(1) | O(1) | O(1) |
| Queue: dequeue | O(1) with `queue[1:]`, but the memory at the beginning gets stuck | O(1) | O(1) |
| Size | grows on its own | grows on its own | fixed, unless you implement growth |
| Memory | items together | one extra pointer and one allocation per item | items together, no waste |

In practice, in Go:

- for a **stack**, use a slice;
- for a small or temporary **queue**, a slice with `queue[1:]` does the job;
- for a long-running **queue**, use a circular queue, or a linked list when the size has no limit.

## Practice exercises

The two exercises below are from LeetCode. Try to solve them on your own first, using the link, and only then read the solution.

### Exercise 1: Valid Parentheses (stack)

**Link:** [LeetCode 20 - Valid Parentheses](https://leetcode.com/problems/valid-parentheses/) (easy)

**The problem:** you get a string with only the characters `(`, `)`, `[`, `]`, `{` and `}`. It is valid if every opening character is closed by the right type and in the right order.

Examples: `"([]{})"` is valid, `"(]"` is not, and neither is `"([)]"`, because `[` has to be closed before `(`.

**Why it trains stacks:** the last one opened has to be the first one closed. That is exactly the LIFO rule.

**The idea:** walk the string. Every opening character goes onto the stack. Every closing character has to match the **top** of the stack: if it matches, pop; if it does not match, or if the stack is empty, the string is invalid. At the end, the stack must be empty, otherwise something was left open.

```go
func isValid(s string) bool {
    pairs := map[rune]rune{')': '(', ']': '[', '}': '{'}
    var stack []rune

    for _, c := range s {
        opening, isClosing := pairs[c]
        if !isClosing {
            stack = append(stack, c) // opening: push
            continue
        }
        // closing: the top has to be the matching opening
        if len(stack) == 0 || stack[len(stack)-1] != opening {
            return false
        }
        stack = stack[:len(stack)-1] // matched: pop
    }
    return len(stack) == 0 // nothing can be left open
}
```

The `pairs` map says, for each closing character, which one opens it. If `c` is not in the map, it is an opening character.

Follow the algorithm with `"([]{})"`:

<div class="slides-frame"><iframe src="{{ site.baseurl }}/assets/slides/pilha-e-fila/parenteses-validos.html" title="Step by step of validating parentheses with a stack" loading="lazy" allowfullscreen></iframe></div>
<p class="slides-hint">Click the slide and use the arrows (or → on the keyboard) to move forward. <a href="{{ site.baseurl }}/assets/slides/pilha-e-fila/parenteses-validos.html" target="_blank">Open full screen</a></p>

And with `"([)]"`, which is invalid:

| Character | Action | Stack after |
|---|---|---|
| `(` | opening, push | `(` |
| `[` | opening, push | `( [` |
| `)` | closing, but the top is `[`, not `(` | invalid |

**Complexity:** O(n) time, because each character is seen once, and O(n) memory in the worst case, when every character is an opening one.

### Exercise 2: Implement Queue using Stacks (queue)

**Link:** [LeetCode 232 - Implement Queue using Stacks](https://leetcode.com/problems/implement-queue-using-stacks/) (easy)

**The problem:** implement a queue (`Push` adds to the back, `Pop` takes from the front, `Peek` looks at the front and `Empty` says whether it is empty) using only two stacks.

**Why it trains queues (and stacks):** you need to understand both rules well to turn one into the other. And the solution uses the same idea of **amortized cost** we saw in the dynamic array's `append`.

**The idea:** a stack reverses the order of the items. If you reverse twice, you are back to the original order. So we use:

- an **input** stack, where every `Push` goes;
- an **output** stack, where every `Pop` comes from.

When the output is empty and someone wants to take an item, we move **all** items from the input to the output. During that move the order is reversed, and the oldest item ends up on top of the output, which is exactly the one that should leave first.

```go
type MyQueue struct {
    in  []int // stack where items arrive
    out []int // stack where items leave
}

func Constructor() MyQueue {
    return MyQueue{}
}

func (q *MyQueue) Push(x int) {
    q.in = append(q.in, x)
}

// transfer only acts when the output is empty
func (q *MyQueue) transfer() {
    if len(q.out) > 0 {
        return
    }
    for len(q.in) > 0 {
        n := len(q.in)
        q.out = append(q.out, q.in[n-1]) // pop from input, push to output
        q.in = q.in[:n-1]
    }
}

func (q *MyQueue) Pop() int {
    q.transfer()
    n := len(q.out)
    v := q.out[n-1]
    q.out = q.out[:n-1]
    return v
}

func (q *MyQueue) Peek() int {
    q.transfer()
    return q.out[len(q.out)-1]
}

func (q *MyQueue) Empty() bool {
    return len(q.in) == 0 && len(q.out) == 0
}
```

Following `Push(1)`, `Push(2)`, `Pop()`, `Push(3)`, `Pop()`, `Pop()`:

| Operation | input (top on the right) | output (top on the right) | Returns |
|---|---|---|---|
| Push(1) | `1` | | |
| Push(2) | `1 2` | | |
| Pop() | | `2 1` → takes 1 → `2` | 1 |
| Push(3) | `3` | `2` | |
| Pop() | `3` | takes 2 → empty | 2 |
| Pop() | | `3` → takes 3 → empty | 3 |

The items leave in the order 1, 2, 3, the same order they came in.

**Complexity:** a `Pop` that has to transfer can cost O(n). But each item moves from input to output **only once** in its life. Adding up all the work and dividing by the number of operations, the cost is constant: **amortized O(1)**, the same reasoning as the `append` that doubles the capacity.

## Summary

- Stacks and queues are not new structures: they are rules about where items go in and come out.
- A **stack** is LIFO: items go in and out at the top. In Go, a slice using its end as the top does the job, with everything O(1).
- A **queue** is FIFO: items go in at the back and out at the front. Since the ends are different, the implementation needs more care.
- A queue with a slice and `queue[1:]` is simple and works for short queues, but it holds on to memory at the beginning of the array.
- A linked list with pointers to the front and the back does both operations in O(1).
- A **circular queue** uses a fixed array and indexes that wrap around with `%`. It is fast, wastes no memory and is what Go's buffered channels use internally.
