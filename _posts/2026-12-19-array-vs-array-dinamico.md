---
layout: post
title: "Array x array dinâmico: o que são e como funcionam por dentro"
serie: estruturas-de-dados
parte: 1
author: eu
categories: [ Estruturas de dados ]
tags: [ array, array dinâmico, memória, complexidade ]
image: assets/images/posts/arrays/capa.jpg
description: "Entenda o que é um array, por que o acesso por índice é tão rápido e como um array dinâmico consegue crescer mesmo sendo construído sobre um array de tamanho fixo."
featured: true
toc: true
---

O array é a estrutura de dados mais básica que existe, e quase todas as outras são construídas em cima dele. Neste artigo você vai ver o que é um array, por que ler uma posição dele é tão rápido e como o **array dinâmico** resolve a maior limitação do array comum: o tamanho fixo. Os exemplos são em Go, onde o array dinâmico se chama **slice**.

## O que é um array

Um array é uma sequência de itens **do mesmo tipo**, guardados **lado a lado na memória**, em um único bloco contínuo. Cada item é identificado por um **índice**, que começa em 0.

![Array de 5 inteiros ocupando posições contíguas da memória, dos endereços 1000 a 1016]({{ site.baseurl }}/assets/images/posts/arrays/1-memoria-contigua.svg)

No desenho, temos um array com 5 números inteiros. Cada inteiro ocupa 4 bytes, então se o primeiro está no endereço 1000, o segundo está no 1004, o terceiro no 1008, e assim por diante. Não há espaço vazio entre eles, e antes e depois do array a memória pode estar sendo usada por outros dados do programa.

Em Go, um array tem o tamanho escrito no próprio tipo:

```go
numeros := [5]int{10, 20, 30, 40, 50}

fmt.Println(numeros[3])  // 40
fmt.Println(len(numeros)) // 5
```

Esse `5` faz parte do tipo `[5]int` e **não muda mais**. Um `[5]int` e um `[6]int` são tipos diferentes para o Go.

## Por que o acesso por índice é tão rápido

Como os itens estão lado a lado e todos têm o mesmo tamanho, o computador não precisa procurar nada para achar uma posição. Ele faz uma conta:

![Cálculo do endereço do item de índice 3: 1000 + 3 × 4 = 1012]({{ site.baseurl }}/assets/images/posts/arrays/2-acesso-por-indice.svg)

> **endereço do item = endereço inicial + índice × tamanho de cada item**

Essa conta leva o mesmo tempo para o índice 3 ou para o índice 3 milhões. Por isso dizemos que o acesso por índice em um array é **O(1)**, ou seja, tempo constante. É a principal vantagem do array.

## A limitação: o tamanho é fixo

O problema aparece quando você quer adicionar um item a mais. O bloco de memória foi reservado com espaço para exatamente 5 itens, e a posição logo depois dele pode já estar ocupada por outro dado.

![Array cheio com 5 itens, e o número 60 sem espaço para entrar]({{ site.baseurl }}/assets/images/posts/arrays/3-array-estatico-cheio.svg)

Com um array comum, a única saída é você mesmo criar um array maior e copiar tudo para ele. Fazer isso à mão toda vez é trabalhoso e fácil de errar. É exatamente esse trabalho que o array dinâmico automatiza.

## O que é um array dinâmico

Um array dinâmico é **um array comum por baixo**, mais uma pequena lógica que cuida do crescimento para você. Ele guarda dois números:

- **Tamanho (length)**: quantos itens você realmente colocou.
- **Capacidade (capacity)**: quantos itens cabem no bloco de memória reservado.

![Array dinâmico com tamanho 3 e capacidade 6, com 3 posições reservadas ainda vazias]({{ site.baseurl }}/assets/images/posts/arrays/4-tamanho-capacidade.svg)

Enquanto o tamanho é menor que a capacidade, adicionar um item no fim é simples: ele vai para a próxima posição livre e o tamanho aumenta em 1.

### Como ele cresce

Quando o array dinâmico está cheio (tamanho igual à capacidade) e você adiciona mais um item, acontece o seguinte:

![Array cheio de capacidade 4 sendo copiado para um novo array de capacidade 8, com o novo item 50 no fim]({{ site.baseurl }}/assets/images/posts/arrays/5-crescimento.svg)

1. Ele reserva um bloco novo, normalmente com o **dobro** da capacidade.
2. Copia todos os itens antigos para o bloco novo.
3. Coloca o novo item no fim.
4. Libera o bloco antigo.

O fator de crescimento varia entre linguagens. O Go dobra a capacidade enquanto o slice é pequeno e passa a crescer em passos menores quando ele fica grande. A ideia é sempre a mesma: crescer proporcionalmente, e não de um em um.

No Go, o slice mostra isso direto: `len` é o tamanho e `cap` é a capacidade.

```go
numeros := make([]int, 0, 4) // tamanho 0, capacidade 4

for i := 1; i <= 5; i++ {
    numeros = append(numeros, i*10)
    fmt.Printf("len=%d cap=%d %v\n", len(numeros), cap(numeros), numeros)
}
```

Saída:

```text
len=1 cap=4 [10]
len=2 cap=4 [10 20]
len=3 cap=4 [10 20 30]
len=4 cap=4 [10 20 30 40]
len=5 cap=8 [10 20 30 40 50]
```

Repare na última linha: o slice estava cheio (`len=4 cap=4`), então o `append` criou um array novo com capacidade 8, copiou os 4 itens e colocou o 50 no fim, exatamente como no desenho. Por isso o resultado do `append` sempre precisa ser guardado de volta na variável (`numeros = append(numeros, ...)`): depois de crescer, o slice aponta para outro bloco de memória.

No passo a passo abaixo dá para ver cada `append` acontecendo, com `len` e `cap` mudando:

<div class="slides-frame"><iframe src="{{ site.baseurl }}/assets/slides/arrays/append-crescendo.html" title="Passo a passo do append: o slice crescendo" loading="lazy" allowfullscreen></iframe></div>
<p class="slides-hint">Clique no slide e use as setas (ou → no teclado) para avançar. <a href="{{ site.baseurl }}/assets/slides/arrays/append-crescendo.html" target="_blank">Abrir em tela cheia</a></p>


### Se copiar é caro, por que o append é considerado rápido?

Copiar todos os itens custa O(n), e isso parece ruim. O segredo está em crescer **proporcionalmente**: como a capacidade dobra a cada vez, as cópias ficam cada vez mais raras. Para chegar a 1.000 itens a partir da capacidade 1, o array cresce só cerca de 10 vezes (1, 2, 4, 8, ..., 1024).

Se você somar todo o trabalho de cópia e dividir pelo número de inserções, o resultado é um custo constante por inserção. Esse tipo de análise se chama **custo amortizado**, e por isso dizemos que o `append` de um array dinâmico é **O(1) amortizado**: a maioria das inserções é instantânea, e de vez em quando uma é mais lenta.

## Comparando os dois

| Operação | Array | Array dinâmico |
|---|---|---|
| Ler ou alterar por índice | O(1) | O(1) |
| Adicionar no fim | Não dá (tamanho fixo) | O(1) amortizado |
| Inserir ou remover no meio | O(n), deslocando itens | O(n), deslocando itens |
| Tamanho | Fixo, definido na criação | Cresce conforme a necessidade |
| Memória | Exatamente o que foi pedido | Pode sobrar espaço reservado e vazio |

Repare que inserir **no meio** é lento nos dois: para abrir espaço na posição 2, todos os itens das posições seguintes precisam andar uma casa para a direita.

## Quando usar cada um

- Use um **array de tamanho fixo** quando você sabe exatamente quantos itens vai ter e quer o mínimo de memória, por exemplo os 7 dias da semana ou os pixels de uma imagem de tamanho conhecido.
- Use um **array dinâmico** quando a quantidade de itens muda com o tempo, o que é o caso mais comum no dia a dia. É por isso que, em Go, você usa slices (`[]int`) no dia a dia e arrays (`[5]int`) só em casos específicos.

## Exercícios para praticar

Agora é hora de colocar a mão no código. Os dois exercícios abaixo são do LeetCode. Tente resolver sozinho primeiro, clicando no link, e só depois leia a resolução.

### Exercício 1: Remove Duplicates from Sorted Array (array)

**Link:** [LeetCode 26 - Remove Duplicates from Sorted Array](https://leetcode.com/problems/remove-duplicates-from-sorted-array/) (fácil)

**O problema:** você recebe um array de inteiros **ordenado**, com números repetidos. Precisa deixar cada número aparecer uma única vez, **no próprio array**, sem criar outro, e devolver quantos números únicos sobraram (`k`). Só as `k` primeiras posições importam.

Exemplo: `[0, 0, 1, 1, 1, 2, 2, 3, 3, 4]` vira `[0, 1, 2, 3, 4, ...]` e a resposta é `k = 5`.

**Por que ele treina array:** o enunciado proíbe usar outro array. Você trabalha dentro do mesmo bloco de memória, lendo e escrevendo por índice, que é justamente a operação O(1) que vimos lá em cima.

**A ideia:** usar dois índices andando pelo mesmo array.

- `i` lê cada número, da esquerda para a direita.
- `k` marca a próxima posição onde um número **novo** deve ser escrito.

Como o array está ordenado, os repetidos ficam juntos. Basta comparar o número atual com o último que foi escrito: se for diferente, ele é novo, então escrevemos em `nums[k]` e avançamos `k`.

```go
func removeDuplicates(nums []int) int {
    if len(nums) == 0 {
        return 0
    }

    k := 1 // o primeiro número sempre é único
    for i := 1; i < len(nums); i++ {
        if nums[i] != nums[k-1] { // diferente do último único escrito?
            nums[k] = nums[i]     // escreve na próxima posição livre
            k++
        }
    }
    return k
}
```

Acompanhando com `[1, 1, 2]`:

| i | nums[i] | último único (nums[k-1]) | ação | array | k |
|---|---|---|---|---|---|
| início | | | | `[1, 1, 2]` | 1 |
| 1 | 1 | 1 | igual, ignora | `[1, 1, 2]` | 1 |
| 2 | 2 | 1 | diferente, escreve em [1] | `[1, 2, 2]` | 2 |

Resposta: `k = 2`, e as duas primeiras posições são `[1, 2]`.

E aqui o algoritmo inteiro em um array maior, `[1, 1, 2, 3, 3, 4]`. Avance um passo de cada vez e acompanhe os índices `i` e `k`:

<div class="slides-frame"><iframe src="{{ site.baseurl }}/assets/slides/arrays/remover-duplicados.html" title="Passo a passo do algoritmo de remover duplicados" loading="lazy" allowfullscreen></iframe></div>
<p class="slides-hint">Clique no slide e use as setas (ou → no teclado) para avançar. <a href="{{ site.baseurl }}/assets/slides/arrays/remover-duplicados.html" target="_blank">Abrir em tela cheia</a></p>


**Complexidade:** O(n) de tempo, porque cada item é lido uma vez, e O(1) de memória extra, porque só usamos duas variáveis.

### Exercício 2: Concatenation of Array (array dinâmico)

**Link:** [LeetCode 1929 - Concatenation of Array](https://leetcode.com/problems/concatenation-of-array/) (fácil)

**O problema:** dado um array `nums` de tamanho `n`, devolva um array `ans` de tamanho `2n` que seja `nums` seguido de `nums` de novo.

Exemplo: `[1, 2, 1]` vira `[1, 2, 1, 1, 2, 1]`.

**Por que ele treina array dinâmico:** aqui a gente **cria** um slice novo, e dá para fazer isso de dois jeitos. Comparar os dois mostra na prática o custo de crescer que vimos no desenho.

**Jeito 1: deixar o `append` crescer sozinho**

```go
func getConcatenation(nums []int) []int {
    var ans []int              // len=0, cap=0
    ans = append(ans, nums...) // cresce para caber n itens
    ans = append(ans, nums...) // cheio de novo: cresce e copia tudo
    return ans
}
```

Funciona, mas o segundo `append` encontra o slice cheio, então o Go precisa reservar um bloco maior e **copiar** os itens que já estavam lá. É exatamente o passo a passo do desenho de crescimento.

**Jeito 2: reservar o tamanho certo desde o começo**

Nós já sabemos que a resposta terá exatamente `2n` itens. Então podemos criar o slice com esse tamanho e só preencher por índice:

```go
func getConcatenation(nums []int) []int {
    n := len(nums)
    ans := make([]int, 2*n) // um único bloco, já do tamanho final

    for i, v := range nums {
        ans[i] = v   // primeira metade
        ans[i+n] = v // segunda metade
    }
    return ans
}
```

Assim acontece **uma única** reserva de memória e nenhuma cópia extra. Os dois jeitos são O(n), mas o segundo evita trabalho desnecessário.

**A lição:** use `append` livremente quando você não sabe quantos itens vai ter. Quando sabe, crie o slice com `make([]T, tamanho)` ou `make([]T, 0, capacidade)` e evite que ele precise crescer no meio do caminho.

## Resumo

- Um array guarda itens do mesmo tipo lado a lado na memória, e isso permite acessar qualquer posição em O(1).
- O array comum tem tamanho fixo e não consegue crescer.
- O array dinâmico é um array comum mais o controle de **tamanho** e **capacidade**. Quando enche, ele copia tudo para um bloco maior.
- Como ele cresce proporcionalmente, adicionar no fim custa O(1) amortizado.
- Quando você já sabe o tamanho final, reservar a capacidade com `make` evita cópias desnecessárias.
