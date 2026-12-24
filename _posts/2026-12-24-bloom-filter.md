---
layout: post
title: "Bloom filter: saber que não existe sem procurar"
date: 2026-12-24 09:30:00 -0300
image: assets/images/posts/bloom-filter/capa.jpg
serie: banco-de-dados-indices
parte: 7
author: eu
categories: [ Banco de dados ]
tags: [ bloom filter, hash, índices, go ]
description: "Como uma fileira de bits responde se um item não existe sem consultar o banco, com implementação em Go, a conta entre espaço e erro e onde os bancos de dados usam."
featured: false
toc: true
---

Em um cadastro, a pessoa digita um nome de usuário e a tela avisa se ele já está em uso. Cada tentativa vira uma consulta ao banco, e muitas delas terminam em "não achei". O **Bloom filter** é uma estrutura pequena, que cabe na memória, e responde boa parte dessas perguntas sem ir ao banco. Neste artigo você vai ver como ele funciona, uma implementação em Go e onde os bancos de dados o usam.

## O problema

Com um índice em `usuario`, cada busca já é rápida: poucas páginas. Mas ela ainda passa pela rede, ocupa uma conexão e pode precisar de disco. Multiplicado por milhares de pessoas digitando, vira carga.

Uma saída é guardar todos os nomes em um cache na memória, como o Redis. Funciona, mas agora existe uma segunda cópia de todos os nomes para pagar e manter em dia.

O Bloom filter parte de outra ideia: para dizer que um nome **não existe**, não é preciso guardar os nomes.

## Como funciona

Ele é uma fileira de bits, todos começando em 0, e algumas funções de hash. Uma função de hash transforma um texto em um número, sempre o mesmo para o mesmo texto. Com o resto da divisão pelo tamanho da fileira, esse número vira uma posição.

**Para adicionar**, calcule as posições do item e ligue esses bits. No desenho são 16 bits e duas funções:

![Adicionar ana liga os bits 3 e 10. Adicionar bruno liga os bits 6 e 10, e o 10 já estava ligado]({{ site.baseurl }}/assets/images/posts/bloom-filter/1-adicionar.svg)

**Para consultar**, calcule as posições do item e olhe os bits:

- Se **algum está em 0**, o item com certeza nunca foi adicionado. Se tivesse sido, o bit estaria ligado.
- Se **todos estão em 1**, o item **talvez** exista. Os bits podem ter sido ligados por outros itens.

![Ana tem os dois bits ligados e existe. Carla tem um bit desligado, então com certeza não existe. Davi tem os dois ligados por outros nomes: um falso positivo]({{ site.baseurl }}/assets/images/posts/bloom-filter/2-consultar.svg)

O "talvez" errado, como o do Davi, se chama **falso positivo**. Ele não gera uma resposta errada para o usuário, só uma ida ao banco que não era necessária. O contrário, dizer que não existe algo que existe, **nunca acontece**.

O fluxo do cadastro fica assim: consulte o filtro. Se ele disser "não", o nome está livre e acabou. Se disser "talvez", pergunte ao banco. Na hora de gravar, quem garante que não há repetição continua sendo a constraint `UNIQUE`, porque duas pessoas podem escolher o mesmo nome ao mesmo tempo.

## Uma implementação em Go

```go
type BloomFilter struct {
	bits  []uint64
	m     uint64 // quantidade de bits
	k     uint64 // posições marcadas por item
	seed1 maphash.Seed
	seed2 maphash.Seed
}

// Novo cria um filtro para n itens com taxa de falso positivo p (0.01 = 1%).
func Novo(n int, p float64) *BloomFilter {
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

func (b *BloomFilter) Adicionar(item string) {
	h1, h2 := maphash.String(b.seed1, item), maphash.String(b.seed2, item)
	for i := uint64(0); i < b.k; i++ {
		pos := (h1 + i*h2) % b.m
		b.bits[pos/64] |= 1 << (pos % 64)
	}
}

// TalvezTenha devolve false quando o item com certeza não foi adicionado.
func (b *BloomFilter) TalvezTenha(item string) bool {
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

Em vez de várias funções de hash, o código usa duas e combina os resultados (`h1 + i*h2`) para gerar quantas posições precisar, uma técnica comum que se chama *double hashing*. O `Novo` calcula o tamanho e o número de posições pelas fórmulas clássicas do Bloom filter, a partir de quantos itens você espera e de quanto erro aceita.

O `maphash` usa uma semente que só vale dentro do processo. Para salvar o filtro em arquivo ou dividir entre servidores, troque por um hash fixo, como o `xxhash` ou o `murmur3`.

## Quanto espaço, quanto erro

Coloquei 1 milhão de nomes no filtro e consultei outro milhão, que não estava lá:

| Erro pedido | Posições por item | Tamanho | Falsos positivos medidos | Falsos negativos |
|---|---|---|---|---|
| 10% | 3 | 585 KB | 10,1% | 0 |
| 1% | 7 | 1.170 KB | 1,0% | 0 |
| 0,1% | 10 | 1.755 KB | 0,1% | 0 |

Com **1,2 MB**, o filtro evita 99% das idas ao banco por nomes que não existem. São cerca de 10 bits por item, não importa se o nome tem 5 ou 50 letras. Cada vez que o erro cai 10 vezes, são mais 5 bits por item, mais ou menos.

## As limitações

- **Ele enche.** Coloquei 1 milhão de nomes em um filtro feito para 100 mil. Quase todos os bits ficaram ligados, e os falsos positivos foram a **99,5%**. Ele não dá erro nem fica incorreto, só para de ajudar. Dimensione com folga e refaça quando crescer.
- **Não dá para remover.** Desligar os bits da ana desligaria também um do bruno, e aí o filtro diria que o bruno não existe. Se remoções são comuns, refaça o filtro de tempos em tempos ou use uma variação, como o *counting Bloom filter*, que guarda contadores em vez de bits.
- **Só responde "existe?".** Ele não devolve o item, não lista e não faz busca por faixa.
- **Precisa acompanhar o banco.** Todo nome novo precisa entrar no filtro. Um nome que está no banco e não no filtro faz ele responder "não existe" errado.

## Onde os bancos usam

- **Cassandra e RocksDB:** esses bancos guardam os dados em vários arquivos no disco, e uma chave pode estar em qualquer um. Cada arquivo tem um Bloom filter na memória, e a busca só abre os que respondem "talvez".
- **PostgreSQL:** oferece o filtro como índice. A extensão `bloom` serve para tabelas com muitas colunas buscadas por igualdade em qualquer combinação. A partir da versão 14, os índices BRIN, que guardam um resumo por bloco de páginas, também podem usar um Bloom filter como resumo.
- **Redis:** tem comandos prontos, como `BF.ADD` e `BF.EXISTS`, úteis quando vários servidores precisam do mesmo filtro.

## Quando vale a pena

Ele compensa quando muitas buscas terminam em **"não existe"** e cada busca é cara: um disco lento, uma chamada pela rede, um serviço externo. Se quase tudo que você procura existe, o filtro responde "talvez" quase sempre e você paga as duas consultas. E, para uma tabela pequena com um índice, o banco sozinho costuma bastar.

## Resumo

- O Bloom filter guarda **bits**, não os itens. Por isso é tão pequeno.
- "Não" é certeza. "Talvez" precisa ser confirmado no banco.
- Com cerca de 10 bits por item, o erro fica em 1%.
- Ele enche, não aceita remoção e precisa receber todo item novo.
- Vale a pena quando muitas buscas são por coisas que não existem.
