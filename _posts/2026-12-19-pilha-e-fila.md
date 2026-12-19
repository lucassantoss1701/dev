---
layout: post
title: "Pilha e fila: duas regras simples em cima de arrays e listas ligadas"
date: 2026-12-19 12:55:00 -0300
image: assets/images/posts/pilha-e-fila/capa.jpg
serie: estruturas-de-dados
parte: 3
author: eu
categories: [ Estruturas de dados ]
tags: [ pilha, fila, fila circular, lifo, fifo, complexidade ]
description: "Entenda o que são pilha e fila, por que elas são regras de uso e não estruturas novas, e como montar cada uma com slice, lista ligada e fila circular em Go."
featured: false
toc: true
---

Nos dois artigos anteriores vimos as duas peças básicas: o [array]({{ site.baseurl }}/array-vs-array-dinamico/), com itens lado a lado na memória, e a [lista ligada]({{ site.baseurl }}/lista-ligada/), com nós espalhados ligados por ponteiros. Pilha e fila não são uma terceira forma de guardar dados. Elas são **regras de uso**: dizem por onde os itens entram e por onde saem. Por isso dá para montar as duas em cima de um array ou de uma lista ligada, e é exatamente isso que vamos fazer. Os exemplos continuam em Go.

## Pilha: o último que entra é o primeiro que sai

Pense em uma pilha de pratos. Você coloca um prato novo **em cima** e, quando precisa de um, também tira **de cima**. O prato de baixo foi o primeiro a entrar e vai ser o último a sair.

![Uma pilha com 10, 20 e 30. O 40 entra em cima, e o 30 é o primeiro a sair]({{ site.baseurl }}/assets/images/posts/pilha-e-fila/1-pilha.svg)

Essa regra se chama **LIFO**, do inglês *last in, first out*. Uma pilha tem três operações:

- **empilhar** (*push*): coloca um item no topo;
- **desempilhar** (*pop*): tira o item do topo e devolve;
- **topo** (*peek*): olha o item do topo sem tirar.

Você usa pilhas o tempo todo, mesmo sem perceber. O **desfazer** (Ctrl+Z) de um editor desfaz primeiro a última coisa que você fez. O botão **voltar** do navegador volta para a última página visitada. E a própria execução do seu programa usa uma pilha: cada chamada de função é empilhada, e quando a função termina ela é desempilhada e o programa volta para quem chamou. É dessa pilha que vem o nome do erro *stack overflow*, quando uma recursão infinita empilha chamadas até não caber mais.

### Pilha com slice

O jeito mais natural de montar uma pilha em Go é com um slice, usando o **fim** dele como topo. Adicionar no fim com `append` já sabemos que é O(1) amortizado, e tirar do fim é só diminuir o tamanho:

```go
type Pilha struct {
    itens []int
}

func (p *Pilha) Empilhar(v int) {
    p.itens = append(p.itens, v)
}

func (p *Pilha) Desempilhar() (int, bool) {
    if len(p.itens) == 0 {
        return 0, false // pilha vazia
    }
    topo := p.itens[len(p.itens)-1]
    p.itens = p.itens[:len(p.itens)-1]
    return topo, true
}

func (p *Pilha) Topo() (int, bool) {
    if len(p.itens) == 0 {
        return 0, false
    }
    return p.itens[len(p.itens)-1], true
}
```

Repare que nenhum item é deslocado: tudo acontece no fim do slice. O `bool` devolvido avisa se a pilha estava vazia, já que não existe topo para devolver nesse caso.

```go
var p Pilha
p.Empilhar(10)
p.Empilhar(20)
p.Empilhar(30)

fmt.Println(p.Desempilhar()) // 30 true
fmt.Println(p.Desempilhar()) // 20 true
fmt.Println(p.Desempilhar()) // 10 true
fmt.Println(p.Desempilhar()) // 0 false
```

### Pilha com lista ligada

Com lista ligada, usando o mesmo tipo `No` do artigo anterior, o topo é o **head**. Empilhar é inserir no começo e desempilhar é remover o primeiro nó, as duas operações O(1) que vimos no artigo anterior:

```go
type PilhaLigada struct {
    topo *No
}

func (p *PilhaLigada) Empilhar(v int) {
    p.topo = &No{Valor: v, Proximo: p.topo}
}

func (p *PilhaLigada) Desempilhar() (int, bool) {
    if p.topo == nil {
        return 0, false
    }
    v := p.topo.Valor
    p.topo = p.topo.Proximo
    return v, true
}
```

As duas versões são O(1). Na prática, a versão com slice costuma ser mais rápida pelos mesmos motivos do artigo anterior: os itens ficam juntos na memória e não há uma alocação para cada item. Em Go, use o slice.

## Fila: o primeiro que entra é o primeiro que sai

Agora pense em uma fila de banco. Quem chega entra no **fim** da fila, e quem é atendido sai da **frente**. Quem chegou primeiro é atendido primeiro.

![Uma fila com 10, 20, 30 e 40. O 50 entra pelo fim, e o item da frente sai pelo outro lado]({{ site.baseurl }}/assets/images/posts/pilha-e-fila/2-fila.svg)

Essa regra se chama **FIFO**, do inglês *first in, first out*. As operações são:

- **enfileirar** (*enqueue*): coloca um item no fim;
- **desenfileirar** (*dequeue*): tira o item da frente e devolve;
- **frente** (*peek*): olha o item da frente sem tirar.

Filas aparecem sempre que algo precisa ser processado **na ordem em que chegou**: pedidos esperando um servidor, mensagens em um sistema de mensageria, documentos esperando a impressora, ou a busca em largura em um grafo, que visita os vizinhos na ordem em que foram descobertos.

A diferença para a pilha parece pequena, mas muda muito a implementação: os itens entram por uma ponta e saem pela **outra**.

### Fila com slice: o problema da frente

A primeira ideia é usar um slice, colocando no fim com `append` e tirando do começo:

```go
fila := []int{}
fila = append(fila, 10, 20, 30) // entram no fim

primeiro := fila[0] // olha a frente
fila = fila[1:]     // tira a frente

fmt.Println(primeiro, fila) // 10 [20 30]
```

Em muitas linguagens, tirar o primeiro item de um array desloca todos os outros uma casa para a esquerda, e isso é O(n) a cada desenfileirar. Em Go, o `fila[1:]` não copia nada: ele só faz o slice começar uma posição à frente, então é O(1). O custo é outro: as posições que ficaram para trás continuam ocupando memória no array de baixo, sem poder ser reaproveitadas, até o próximo crescimento copiar só os itens que ainda estão na fila.

Para uma fila pequena e de vida curta, como a de uma busca em largura, isso funciona bem e é o que muita gente usa em Go. Para uma fila que fica rodando por muito tempo, existem opções melhores.

### Fila com lista ligada

Com lista ligada, a solução é guardar **dois** ponteiros: um para a frente, por onde os itens saem, e outro para o fim, por onde eles entram.

![Lista ligada com 10, 20 e 30. A frente aponta para o 10, por onde os itens saem, e o fim aponta para o 30, por onde eles entram]({{ site.baseurl }}/assets/images/posts/pilha-e-fila/3-fila-lista-ligada.svg)

```go
type Fila struct {
    frente *No
    fim    *No
}

func (f *Fila) Enfileirar(v int) {
    novo := &No{Valor: v}
    if f.fim == nil { // fila vazia: o novo é a frente e o fim
        f.frente, f.fim = novo, novo
        return
    }
    f.fim.Proximo = novo
    f.fim = novo
}

func (f *Fila) Desenfileirar() (int, bool) {
    if f.frente == nil {
        return 0, false
    }
    v := f.frente.Valor
    f.frente = f.frente.Proximo
    if f.frente == nil { // a fila esvaziou
        f.fim = nil
    }
    return v, true
}
```

As duas operações são O(1) e nenhuma memória fica presa. Os dois `if` cuidam dos casos de borda: quando a fila está vazia, a frente e o fim são o mesmo nó; e quando o último item sai, os dois precisam voltar a ser `nil`.

### Fila circular

Existe um jeito de ter uma fila O(1) em cima de um **array**, sem deslocar nada e sem deixar memória presa: a **fila circular** (em inglês, *ring buffer*). A ideia é tratar o array como se o fim dele estivesse colado no começo. Em vez de mover os itens, você move dois números:

- **frente**: o índice do primeiro item da fila;
- **tamanho**: quantos itens a fila tem.

O próximo item entra na posição `(frente + tamanho) % capacidade`. O `%` (resto da divisão) é o que faz a mágica: quando a conta passa do último índice, ela volta para o começo do array.

![Array de 5 posições com 60, vazio, 30, 40 e 50. A frente está no índice 2, e o 60 entrou no índice 0 depois de dar a volta]({{ site.baseurl }}/assets/images/posts/pilha-e-fila/4-fila-circular.svg)

```go
type FilaCircular struct {
    itens   []int
    frente  int // índice do primeiro item
    tamanho int // quantos itens a fila tem
}

func NovaFilaCircular(capacidade int) *FilaCircular {
    return &FilaCircular{itens: make([]int, capacidade)}
}

func (f *FilaCircular) Enfileirar(v int) bool {
    if f.tamanho == len(f.itens) {
        return false // fila cheia
    }
    fim := (f.frente + f.tamanho) % len(f.itens)
    f.itens[fim] = v
    f.tamanho++
    return true
}

func (f *FilaCircular) Desenfileirar() (int, bool) {
    if f.tamanho == 0 {
        return 0, false // fila vazia
    }
    v := f.itens[f.frente]
    f.frente = (f.frente + 1) % len(f.itens)
    f.tamanho--
    return v, true
}
```

No passo a passo abaixo, a fila tem capacidade 5. Enfileiramos 10, 20 e 30, desenfileiramos duas vezes e depois enfileiramos 40, 50 e 60. Repare no 60: ele não cabe depois do índice 4, então a conta faz o índice dar a volta e ele entra no índice 0, que já estava livre.

<div class="slides-frame"><iframe src="{{ site.baseurl }}/assets/slides/pilha-e-fila/fila-circular.html" title="Passo a passo da fila circular" loading="lazy" allowfullscreen></iframe></div>
<p class="slides-hint">Clique no slide e use as setas (ou → no teclado) para avançar. <a href="{{ site.baseurl }}/assets/slides/pilha-e-fila/fila-circular.html" target="_blank">Abrir em tela cheia</a></p>

A fila circular tem capacidade fixa, como o array comum. Quando ela enche, você pode recusar o item novo, como no código acima, ou criar um array maior e copiar os itens, como faz o array dinâmico.

Ela é muito usada quando o tamanho máximo é conhecido: buffers de áudio, de rede e de logs. E você provavelmente já usou uma sem saber: um **canal com buffer** em Go (`make(chan int, 5)`) guarda os itens em uma fila circular por dentro.

## Comparando as implementações

| | Slice | Lista ligada | Fila circular |
|---|---|---|---|
| Pilha: empilhar e desempilhar | O(1) amortizado | O(1) | — |
| Fila: enfileirar | O(1) amortizado | O(1) | O(1) |
| Fila: desenfileirar | O(1) com `fila[1:]`, mas a memória do começo fica presa | O(1) | O(1) |
| Tamanho | cresce sozinho | cresce sozinho | fixo, a não ser que você implemente o crescimento |
| Memória | itens juntos | um ponteiro extra e uma alocação por item | itens juntos, sem desperdício |

Na prática, em Go:

- para **pilha**, use um slice;
- para uma **fila** pequena ou temporária, um slice com `fila[1:]` resolve;
- para uma **fila** de longa duração, use uma fila circular, ou uma lista ligada quando o tamanho não tiver limite.

## Exercícios para praticar

Os dois exercícios abaixo são do LeetCode. Tente resolver sozinho primeiro, clicando no link, e só depois leia a resolução.

### Exercício 1: Valid Parentheses (pilha)

**Link:** [LeetCode 20 - Valid Parentheses](https://leetcode.com/problems/valid-parentheses/) (fácil)

**O problema:** você recebe uma string só com os caracteres `(`, `)`, `[`, `]`, `{` e `}`. Ela é válida se cada caractere que abre for fechado pelo tipo certo e na ordem certa.

Exemplos: `"([]{})"` é válida, `"(]"` não é e `"([)]"` também não, porque o `[` precisa ser fechado antes do `(`.

**Por que ele treina pilha:** o último que abriu precisa ser o primeiro a fechar. Isso é exatamente a regra LIFO.

**A ideia:** percorrer a string. Cada caractere que abre vai para a pilha. Cada caractere que fecha precisa combinar com o **topo** da pilha: se combinar, desempilha; se não combinar, ou se a pilha estiver vazia, a string é inválida. No fim, a pilha precisa estar vazia, senão sobrou alguém aberto.

```go
func isValid(s string) bool {
    pares := map[rune]rune{')': '(', ']': '[', '}': '{'}
    var pilha []rune

    for _, c := range s {
        abertura, ehFechamento := pares[c]
        if !ehFechamento {
            pilha = append(pilha, c) // abre: empilha
            continue
        }
        // fecha: o topo precisa ser a abertura correspondente
        if len(pilha) == 0 || pilha[len(pilha)-1] != abertura {
            return false
        }
        pilha = pilha[:len(pilha)-1] // combinou: desempilha
    }
    return len(pilha) == 0 // não pode sobrar ninguém aberto
}
```

O mapa `pares` diz, para cada caractere que fecha, qual é o que abre. Se `c` não está no mapa, ele é de abertura.

Acompanhe o algoritmo com `"([]{})"`:

<div class="slides-frame"><iframe src="{{ site.baseurl }}/assets/slides/pilha-e-fila/parenteses-validos.html" title="Passo a passo da validação de parênteses com uma pilha" loading="lazy" allowfullscreen></iframe></div>
<p class="slides-hint">Clique no slide e use as setas (ou → no teclado) para avançar. <a href="{{ site.baseurl }}/assets/slides/pilha-e-fila/parenteses-validos.html" target="_blank">Abrir em tela cheia</a></p>

E com `"([)]"`, que é inválida:

| Caractere | Ação | Pilha depois |
|---|---|---|
| `(` | abre, empilha | `(` |
| `[` | abre, empilha | `( [` |
| `)` | fecha, mas o topo é `[`, e não `(` | inválida |

**Complexidade:** O(n) de tempo, porque cada caractere é visto uma vez, e O(n) de memória no pior caso, quando todos os caracteres são de abertura.

### Exercício 2: Implement Queue using Stacks (fila)

**Link:** [LeetCode 232 - Implement Queue using Stacks](https://leetcode.com/problems/implement-queue-using-stacks/) (fácil)

**O problema:** implementar uma fila (`Push` coloca no fim, `Pop` tira da frente, `Peek` olha a frente e `Empty` diz se está vazia) usando apenas duas pilhas.

**Por que ele treina fila (e pilha):** é preciso entender bem as duas regras para transformar uma na outra. E a solução usa a mesma ideia de **custo amortizado** que vimos no `append` do array dinâmico.

**A ideia:** uma pilha inverte a ordem dos itens. Se você inverter duas vezes, volta à ordem original. Então usamos:

- uma pilha de **entrada**, onde todo `Push` empilha;
- uma pilha de **saída**, de onde todo `Pop` desempilha.

Quando a saída está vazia e alguém quer tirar um item, passamos **todos** os itens da entrada para a saída. Nessa passagem a ordem se inverte, e o item mais antigo fica no topo da saída, que é exatamente quem deve sair primeiro.

```go
type MyQueue struct {
    entrada []int // pilha onde os itens chegam
    saida   []int // pilha de onde os itens saem
}

func Constructor() MyQueue {
    return MyQueue{}
}

func (q *MyQueue) Push(x int) {
    q.entrada = append(q.entrada, x)
}

// transferir só age quando a saída está vazia
func (q *MyQueue) transferir() {
    if len(q.saida) > 0 {
        return
    }
    for len(q.entrada) > 0 {
        n := len(q.entrada)
        q.saida = append(q.saida, q.entrada[n-1]) // desempilha da entrada, empilha na saída
        q.entrada = q.entrada[:n-1]
    }
}

func (q *MyQueue) Pop() int {
    q.transferir()
    n := len(q.saida)
    v := q.saida[n-1]
    q.saida = q.saida[:n-1]
    return v
}

func (q *MyQueue) Peek() int {
    q.transferir()
    return q.saida[len(q.saida)-1]
}

func (q *MyQueue) Empty() bool {
    return len(q.entrada) == 0 && len(q.saida) == 0
}
```

Acompanhando `Push(1)`, `Push(2)`, `Pop()`, `Push(3)`, `Pop()`, `Pop()`:

| Operação | entrada (topo à direita) | saída (topo à direita) | Devolve |
|---|---|---|---|
| Push(1) | `1` | | |
| Push(2) | `1 2` | | |
| Pop() | | `2 1` → tira o 1 → `2` | 1 |
| Push(3) | `3` | `2` | |
| Pop() | `3` | tira o 2 → vazia | 2 |
| Pop() | | `3` → tira o 3 → vazia | 3 |

Os itens saem na ordem 1, 2, 3, a mesma em que entraram.

**Complexidade:** um `Pop` que precisa transferir pode custar O(n). Mas cada item passa da entrada para a saída **uma única vez** na vida. Somando todo o trabalho e dividindo pelo número de operações, o custo é constante: **O(1) amortizado**, o mesmo raciocínio do `append` que dobra a capacidade.

## Resumo

- Pilha e fila não são estruturas novas: são regras sobre por onde os itens entram e saem.
- A **pilha** é LIFO: entra e sai pelo topo. Em Go, um slice usando o fim como topo resolve, com tudo O(1).
- A **fila** é FIFO: entra pelo fim e sai pela frente. Como as pontas são diferentes, a implementação exige mais cuidado.
- Uma fila com slice e `fila[1:]` é simples e serve para filas curtas, mas segura memória no começo do array.
- A lista ligada com ponteiros para a frente e para o fim faz as duas operações em O(1).
- A **fila circular** usa um array fixo e índices que dão a volta com `%`. É rápida, não desperdiça memória e é o que os canais com buffer do Go usam por dentro.
