---
layout: post
title: "Lista ligada: o que é e como funciona por dentro"
date: 2026-12-19 12:50:00 -0300
image: assets/images/posts/lista-ligada/capa.jpg
serie: estruturas-de-dados
parte: 2
author: eu
categories: [ Estruturas de dados ]
tags: [ lista ligada, ponteiros, memória, complexidade ]
description: "Entenda o que é uma lista ligada, por que inserir no começo é instantâneo, por que achar uma posição é lento e quando ela vale mais que um array."
featured: false
toc: true
---

No [artigo sobre arrays]({{ site.baseurl }}{% post_url 2026-12-19-array-vs-array-dinamico %}) vimos que guardar os itens lado a lado na memória deixa o acesso por índice muito rápido, mas cobra um preço: para inserir ou remover no começo ou no meio, todos os itens seguintes precisam andar uma casa. A **lista ligada** faz a troca contrária. Ela abre mão dos itens lado a lado e, em troca, consegue inserir e remover sem deslocar nada. Neste artigo você vai ver como ela funciona por dentro, quanto custa cada operação e quando ela vale mais que um array. Os exemplos continuam em Go.

## O que é uma lista ligada

Uma lista ligada é uma sequência de **nós**. Cada nó guarda duas coisas:

- o **valor** do item;
- um **ponteiro** para o próximo nó, ou seja, o endereço de memória onde o próximo nó está.

O primeiro nó é chamado de **head** (cabeça), e o último aponta para `nil`, que é o jeito de dizer "acabou".

![Três nós em endereços diferentes da memória, cada um apontando para o endereço do próximo]({{ site.baseurl }}/assets/images/posts/lista-ligada/1-nos-na-memoria.svg)

A grande diferença para o array está no desenho: os nós **não ficam lado a lado**. Cada um pode estar em qualquer lugar da memória, porque foi criado separadamente, na hora em que foi preciso. O que mantém a ordem da lista não é a posição na memória, e sim os ponteiros: o 10 sabe que o próximo está no endereço 1008, o 20 sabe que o próximo está no 3112, e o 30 sabe que é o último.

Em Go, um nó é uma struct que aponta para outra struct do mesmo tipo:

```go
type No struct {
    Valor   int
    Proximo *No
}
```

E a lista do desenho fica assim:

```go
terceiro := &No{Valor: 30}
segundo := &No{Valor: 20, Proximo: terceiro}
head := &No{Valor: 10, Proximo: segundo}
```

Repare que a "lista" em si é só o ponteiro `head`. Quem tem o head consegue chegar em todos os outros nós.

## Percorrer a lista

Para visitar todos os itens, você começa no head e vai seguindo os ponteiros até chegar em `nil`:

```go
for atual := head; atual != nil; atual = atual.Proximo {
    fmt.Println(atual.Valor)
}
```

Saída:

```text
10
20
30
```

Esse `for` é o coração de quase todo código com lista ligada. Vale ler com calma: começa em `head`, para quando `atual` for `nil` e, a cada volta, pula para o próximo nó.

## O preço: achar uma posição é lento

No array, achar o item de índice 3 era uma conta: endereço inicial + 3 × tamanho do item. Na lista ligada essa conta não existe, porque os nós estão espalhados. A única forma de chegar na posição 3 é sair do head e seguir 3 ponteiros:

![Para chegar no 40, na posição 3, é preciso passar pelo 10, pelo 20 e pelo 30]({{ site.baseurl }}/assets/images/posts/lista-ligada/2-percorrer.svg)

```go
func posicao(head *No, i int) *No {
    atual := head
    for j := 0; j < i && atual != nil; j++ {
        atual = atual.Proximo
    }
    return atual // nil se a lista tiver menos de i+1 itens
}
```

Para a posição 3 são 3 passos; para a posição 3 milhões são 3 milhões de passos. Por isso o acesso por posição em uma lista ligada é **O(n)**, e não O(1) como no array. É a principal desvantagem da lista ligada.

## A vantagem: inserir sem deslocar nada

### Inserir no começo

Para colocar um item novo no começo de um array, todos os itens precisam andar uma casa para a direita. Na lista ligada, basta criar um nó que aponta para o head atual, e esse nó novo passa a ser o head:

![Antes, o head aponta para o 10. Depois, um nó novo com o 5 aponta para o 10 e vira o head]({{ site.baseurl }}/assets/images/posts/lista-ligada/3-inserir-no-comeco.svg)

```go
func inserirNoComeco(head *No, valor int) *No {
    return &No{Valor: valor, Proximo: head}
}

head = inserirNoComeco(head, 5) // 5 -> 10 -> 20 -> 30
```

Não importa se a lista tem 3 ou 3 milhões de nós: o trabalho é sempre criar um nó e ajustar um ponteiro. Inserir no começo é **O(1)**. Lembra do `numeros = append(numeros, ...)`? Aqui acontece algo parecido: a função devolve o novo head, e você precisa guardá-lo de volta na variável.

### Inserir no meio

Se você já tem em mãos o nó que vem **antes** da posição onde quer inserir, também são só dois ajustes de ponteiro:

![O 30 entra entre o 20 e o 40: primeiro o 30 aponta para o 40, depois o 20 aponta para o 30]({{ site.baseurl }}/assets/images/posts/lista-ligada/4-inserir-no-meio.svg)

```go
func inserirDepois(anterior *No, valor int) {
    novo := &No{Valor: valor}
    novo.Proximo = anterior.Proximo // 1. o novo aponta para o 40
    anterior.Proximo = novo         // 2. o 20 aponta para o novo
}
```

A **ordem importa**. Se você fizer o passo 2 primeiro, o 20 passa a apontar para o 30 e ninguém mais guarda o endereço do 40. O resto da lista se perde. Por isso a regra é: primeiro ligue o nó novo no resto da lista, depois ligue o anterior no nó novo.

No passo a passo abaixo dá para ver a operação completa, incluindo a parte de **achar** o nó anterior:

<div class="slides-frame"><iframe src="{{ site.baseurl }}/assets/slides/lista-ligada/inserir-no-meio.html" title="Passo a passo: inserir o 30 depois do 20" loading="lazy" allowfullscreen></iframe></div>
<p class="slides-hint">Clique no slide e use as setas (ou → no teclado) para avançar. <a href="{{ site.baseurl }}/assets/slides/lista-ligada/inserir-no-meio.html" target="_blank">Abrir em tela cheia</a></p>

Repare que existem dois custos diferentes aqui. A inserção em si, os dois ajustes de ponteiro, é **O(1)**. Mas, se você só sabe a posição (por exemplo, "insira na posição 500"), antes precisa andar até lá, e isso é **O(n)**. A lista ligada só é realmente rápida no meio quando você já está com o nó certo em mãos.

## Remover

Remover segue a mesma ideia: em vez de deslocar itens, você faz o nó anterior **pular** o nó que vai sair.

![O 20 passa a apontar direto para o 40, e o 30 fica fora da lista]({{ site.baseurl }}/assets/images/posts/lista-ligada/5-remover.svg)

```go
func removerDepois(anterior *No) {
    if anterior.Proximo == nil {
        return // não há nó depois dele
    }
    anterior.Proximo = anterior.Proximo.Proximo
}
```

E remover o primeiro nó é ainda mais simples: `head = head.Proximo`.

O nó removido continua existindo na memória por um tempo, mas, como ninguém mais aponta para ele, o coletor de lixo do Go percebe que ele não é mais usado e libera o espaço. Em linguagens sem coletor de lixo, como C, você mesmo precisaria liberar essa memória.

Um detalhe importante: para remover um nó, você precisa do nó **anterior** a ele, porque é o ponteiro do anterior que muda. Em uma lista em que cada nó só conhece o próximo, não existe caminho de volta.

## Lista duplamente ligada

Esse "não existe caminho de volta" tem solução. Na **lista duplamente ligada**, cada nó guarda dois ponteiros: um para o próximo e outro para o anterior. E a lista passa a guardar também o **tail**, o último nó.

![Três nós, cada um com ponteiro para o anterior e para o próximo, com head no primeiro e tail no último]({{ site.baseurl }}/assets/images/posts/lista-ligada/6-duplamente-ligada.svg)

Com isso:

- dá para percorrer a lista nos dois sentidos;
- adicionar ou remover no fim fica O(1), porque o tail já está guardado;
- tendo um nó em mãos, dá para removê-lo em O(1), porque ele mesmo sabe quem é o anterior.

O preço é um ponteiro a mais por nó e mais ponteiros para manter certos a cada operação. A biblioteca padrão do Go tem uma lista duplamente ligada pronta, no pacote `container/list`:

```go
l := list.New()
l.PushBack(20)  // [20]
l.PushFront(10) // [10 20]
l.PushBack(30)  // [10 20 30]

for e := l.Front(); e != nil; e = e.Next() {
    fmt.Println(e.Value)
}
```

Saída:

```text
10
20
30
```

## Comparando com o array dinâmico

| Operação | Array dinâmico | Lista ligada |
|---|---|---|
| Acessar por posição | O(1) | O(n), andando nó por nó |
| Inserir ou remover no começo | O(n), deslocando itens | O(1) |
| Adicionar no fim | O(1) amortizado | O(n) andando até o fim, ou O(1) guardando o tail |
| Inserir ou remover no meio, já tendo o nó certo | O(n), deslocando itens | O(1), ajustando ponteiros |
| Buscar um valor | O(n) | O(n) |
| Memória | Itens lado a lado, pode sobrar capacidade | Um ponteiro extra por item, e cada nó é alocado separadamente |

### Por que, na prática, o array costuma ganhar

Olhando só a tabela, a lista ligada parece ganhar em várias linhas. Na prática, o array dinâmico costuma ser mais rápido na maioria dos casos, por dois motivos.

O primeiro é o **cache do processador**. O processador não lê a memória item por item: ele traz blocos inteiros de uma vez para uma memória pequena e muito rápida, o cache. Em um array, ao ler um item, os vizinhos já vêm juntos, e o próximo acesso é quase de graça. Em uma lista ligada, cada nó pode estar em um lugar diferente da memória, e cada salto para o próximo nó pode significar uma ida lenta até a memória principal.

O segundo é o **espaço**. Em Go, um nó com um `int` e um ponteiro ocupa 16 bytes para guardar 8 bytes de dado útil, e cada nó é uma alocação separada que o coletor de lixo precisa acompanhar.

Por isso, em Go, o padrão do dia a dia continua sendo o slice. A lista ligada brilha em situações específicas, como quando você guarda referências diretas para os nós e precisa tirar e colocar itens do meio com frequência. Um exemplo clássico é o **cache LRU**, que combina um mapa (para achar o nó em O(1)) com uma lista duplamente ligada (para mover o item usado para a frente em O(1)).

## Quando usar cada um

- Use um **array dinâmico** (slice) quando você acessa itens por posição, percorre a coleção inteira com frequência ou só adiciona no fim. É o caso mais comum.
- Use uma **lista ligada** quando você insere e remove muito no começo ou no meio, e já tem em mãos o nó onde vai mexer, sem precisar procurar.

Mesmo quando você não usa uma lista ligada diretamente, entender como ela funciona compensa: ela aparece por dentro de várias outras estruturas, como filas e algumas implementações de tabela hash, e é um dos temas preferidos de entrevistas técnicas, justamente porque treina a pensar em ponteiros.

## Exercícios para praticar

Os dois exercícios abaixo são do LeetCode. Tente resolver sozinho primeiro, clicando no link, e só depois leia a resolução. No LeetCode o nó se chama `ListNode`, com os campos `Val` e `Next`:

```go
type ListNode struct {
    Val  int
    Next *ListNode
}
```

### Exercício 1: Reverse Linked List

**Link:** [LeetCode 206 - Reverse Linked List](https://leetcode.com/problems/reverse-linked-list/) (fácil)

**O problema:** você recebe o head de uma lista ligada e precisa devolver a lista invertida.

Exemplo: `1 -> 2 -> 3 -> 4` vira `4 -> 3 -> 2 -> 1`.

**Por que ele treina lista ligada:** não é preciso criar nenhum nó novo nem mover nenhum valor. Basta virar a seta de cada nó para o nó de trás. É o exercício perfeito para treinar a ordem certa de mexer nos ponteiros, a mesma preocupação que tivemos ao inserir no meio.

**A ideia:** andar pela lista com três ponteiros.

- `anterior` é o nó de trás, para onde a seta do nó atual vai apontar. Começa em `nil`, porque o primeiro nó vai virar o último.
- `atual` é o nó cuja seta estamos virando.
- `proximo` guarda o resto da lista **antes** de virar a seta. Sem ele, ao virar a seta do `atual`, perderíamos o caminho para os nós seguintes.

```go
func reverseList(head *ListNode) *ListNode {
    var anterior *ListNode
    atual := head

    for atual != nil {
        proximo := atual.Next // guarda o resto da lista
        atual.Next = anterior // vira a seta para trás
        anterior = atual      // os dois andam uma casa
        atual = proximo
    }
    return anterior // o antigo último nó é o novo head
}
```

Acompanhando com `1 -> 2 -> 3`:

| Volta | atual | proximo | depois de virar a seta | anterior no fim da volta |
|---|---|---|---|---|
| início | 1 | | | nil |
| 1 | 1 | 2 | `1 -> nil` | 1 |
| 2 | 2 | 3 | `2 -> 1 -> nil` | 2 |
| 3 | 3 | nil | `3 -> 2 -> 1 -> nil` | 3 |

Quando `atual` chega em `nil`, o laço termina e `anterior` aponta para o 3, que é o novo head.

E aqui o algoritmo inteiro com `1 -> 2 -> 3 -> 4`. Avance um passo de cada vez e acompanhe os três ponteiros:

<div class="slides-frame"><iframe src="{{ site.baseurl }}/assets/slides/lista-ligada/inverter-lista.html" title="Passo a passo do algoritmo de inverter a lista" loading="lazy" allowfullscreen></iframe></div>
<p class="slides-hint">Clique no slide e use as setas (ou → no teclado) para avançar. <a href="{{ site.baseurl }}/assets/slides/lista-ligada/inverter-lista.html" target="_blank">Abrir em tela cheia</a></p>

**Complexidade:** O(n) de tempo, porque cada nó é visitado uma vez, e O(1) de memória extra, porque só usamos três ponteiros.

### Exercício 2: Merge Two Sorted Lists

**Link:** [LeetCode 21 - Merge Two Sorted Lists](https://leetcode.com/problems/merge-two-sorted-lists/) (fácil)

**O problema:** você recebe duas listas ligadas, cada uma já em ordem crescente, e precisa juntá-las em uma única lista também em ordem crescente.

Exemplo: `1 -> 2 -> 4` e `1 -> 3 -> 4` viram `1 -> 1 -> 2 -> 3 -> 4 -> 4`.

**Por que ele treina lista ligada:** com arrays, você criaria um array novo e copiaria os valores para ele. Com listas ligadas, dá para montar o resultado **reaproveitando os nós que já existem**, só religando os ponteiros. Nenhum nó novo é necessário.

**A ideia:** olhar o primeiro nó de cada lista, pegar o menor, pendurar no fim do resultado e avançar naquela lista. Repetir até uma das listas acabar e, no fim, pendurar o que sobrou da outra, que já está em ordem.

Existe um truque que deixa o código bem mais simples: começar o resultado com um **nó falso** (em inglês, *dummy node*). Sem ele, o primeiro nó do resultado precisaria de um tratamento especial, porque ainda não existe um "fim" onde pendurá-lo. Com o nó falso, sempre existe um fim, e no final basta devolver o que vem depois dele.

```go
func mergeTwoLists(list1 *ListNode, list2 *ListNode) *ListNode {
    inicio := &ListNode{} // nó falso, só para ter onde pendurar o primeiro
    fim := inicio

    for list1 != nil && list2 != nil {
        if list1.Val <= list2.Val {
            fim.Next = list1    // pendura o nó da lista 1
            list1 = list1.Next
        } else {
            fim.Next = list2    // pendura o nó da lista 2
            list2 = list2.Next
        }
        fim = fim.Next
    }

    // uma das listas acabou: o resto da outra já está em ordem
    if list1 != nil {
        fim.Next = list1
    } else {
        fim.Next = list2
    }
    return inicio.Next // pula o nó falso
}
```

Acompanhando com `1 -> 2 -> 4` e `1 -> 3 -> 4`:

| Passo | list1 aponta para | list2 aponta para | menor | resultado até aqui |
|---|---|---|---|---|
| 1 | 1 | 1 | 1 (da list1, no empate) | `1` |
| 2 | 2 | 1 | 1 (da list2) | `1 -> 1` |
| 3 | 2 | 3 | 2 | `1 -> 1 -> 2` |
| 4 | 4 | 3 | 3 | `1 -> 1 -> 2 -> 3` |
| 5 | 4 | 4 | 4 (da list1, no empate) | `1 -> 1 -> 2 -> 3 -> 4` |
| fim | nil | 4 | sobra da list2 | `1 -> 1 -> 2 -> 3 -> 4 -> 4` |

**Complexidade:** O(n + m) de tempo, sendo `n` e `m` os tamanhos das duas listas, e O(1) de memória extra, porque os nós são reaproveitados.

**A lição:** o nó falso é um truque que aparece em muitos problemas de lista ligada. Sempre que o primeiro nó do resultado exigir um `if` especial, vale perguntar se um nó falso no começo não resolve.

## Resumo

- Uma lista ligada é uma sequência de nós espalhados pela memória, em que cada nó guarda o seu valor e um ponteiro para o próximo.
- Achar uma posição custa O(n), porque é preciso andar nó por nó a partir do head.
- Inserir ou remover no começo custa O(1). No meio também, desde que você já tenha o nó anterior em mãos.
- Ao mexer nos ponteiros, a ordem importa: primeiro ligue o nó novo no resto da lista, depois ligue o anterior nele.
- A lista duplamente ligada guarda também o anterior e o tail, e com isso consegue mexer no fim e remover um nó qualquer em O(1).
- Na prática, o slice costuma ser mais rápido por causa do cache e do menor gasto de memória. A lista ligada vale quando inserir e remover no meio é a operação principal.

No próximo artigo, vamos usar essas duas peças, array e lista ligada, para montar **pilhas e filas**.
