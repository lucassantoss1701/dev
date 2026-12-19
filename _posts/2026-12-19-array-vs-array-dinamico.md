---
layout: post
title: "Array x array dinâmico: o que são e como funcionam por dentro"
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

## Resumo

- Um array guarda itens do mesmo tipo lado a lado na memória, e isso permite acessar qualquer posição em O(1).
- O array comum tem tamanho fixo e não consegue crescer.
- O array dinâmico é um array comum mais o controle de **tamanho** e **capacidade**. Quando enche, ele copia tudo para um bloco maior.
- Como ele cresce proporcionalmente, adicionar no fim custa O(1) amortizado.
