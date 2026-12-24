---
layout: post
title: "Chave primária e índice secundário: quando a tabela é o próprio índice"
date: 2026-12-23 10:05:00 -0300
image: assets/images/posts/chave-primaria/capa.jpg
serie: banco-de-dados-armazenamento
parte: 2
author: eu
categories: [ Banco de dados ]
tags: [ chave primária, índice, clustered index, uuid, postgresql, mysql ]
description: "A diferença entre uma tabela heap e uma tabela organizada pela chave primária, por que a ordem das linhas muda o custo de uma busca por faixa e por que UUID aleatório como chave pesa nas escritas."
featured: false
toc: true
---

No [artigo anterior]({{ site.baseurl }}/paginas-heap-e-indices/) vimos que, no PostgreSQL, a tabela é um **heap**, com as linhas em ordem nenhuma, e que um índice é uma estrutura separada que aponta para elas. Nem todo banco funciona assim. Em alguns, a tabela é guardada **dentro** do índice da chave primária, já em ordem. Essa diferença muda o custo de buscas, de inserções e até a escolha do tipo da sua chave. Neste artigo você vai ver os dois modelos e o que cada um implica, com exemplos rodando no PostgreSQL.

## Chave primária é mais que "valor único"

Todo mundo aprende que a chave primária é a coluna que identifica cada linha: não pode repetir e não pode ser nula. Isso é verdade em todos os bancos. A diferença está no que acontece **no disco** quando você declara uma.

![À esquerda, uma tabela heap com as linhas fora de ordem e um índice separado apontando para elas. À direita, uma tabela organizada pela chave, em que as folhas do índice guardam as linhas inteiras]({{ site.baseurl }}/assets/images/posts/chave-primaria/1-heap-e-clustered.svg)

### Tabela heap: o modelo do PostgreSQL

No PostgreSQL, declarar uma chave primária cria um índice único em cima dela, e só. A tabela continua sendo um heap: as linhas ficam onde couberam, na ordem em que chegaram. A chave primária é um índice como qualquer outro, que guarda o valor e o ctid da linha.

Por isso se diz que, no PostgreSQL, **todos os índices são secundários**: nenhum deles decide onde as linhas ficam.

### Tabela organizada pela chave: o modelo do MySQL

No MySQL com InnoDB, a tabela **é** o índice da chave primária. As folhas da árvore não guardam um endereço: guardam a linha inteira, em ordem de chave. Esse modelo se chama **clustered index** (índice clusterizado). O Oracle o chama de **IOT**, *index-organized table*, um nome que descreve bem a ideia.

No InnoDB toda tabela é organizada assim. Se você não declarar uma chave primária, ele usa o primeiro índice `UNIQUE` com colunas `NOT NULL`. Se não houver nenhum, cria uma chave escondida só para isso.

Outros bancos deixam você escolher. No SQL Server, a chave primária vira clustered index por padrão, mas dá para mudar. No Oracle, o padrão é o heap, e a IOT é opcional.

## A vantagem: buscas por faixa

Com as linhas guardadas em ordem de chave, as linhas com chaves vizinhas ficam nas mesmas páginas. Uma busca como `WHERE id BETWEEN 1000 AND 1999` lê poucas páginas seguidas.

Em um heap, as mesmas 1.000 linhas podem estar espalhadas por 1.000 páginas diferentes. Dá para ver isso no PostgreSQL criando uma tabela com as linhas inseridas fora de ordem:

```sql
CREATE TABLE pedidos (id BIGINT, cliente TEXT, valor INT, obs TEXT);

INSERT INTO pedidos
SELECT g, 'Cliente ' || g, g % 1000, repeat('x', 60)
FROM generate_series(1, 1000000) g
ORDER BY random();                  -- insere em ordem aleatória

CREATE INDEX pedidos_id_idx ON pedidos (id);
VACUUM ANALYZE pedidos;
```

O PostgreSQL guarda uma estatística que diz o quanto a ordem física da tabela acompanha a ordem de uma coluna. Ela vai de -1 a 1, e perto de 0 quer dizer "nenhuma relação":

```sql
SELECT correlation FROM pg_stats
WHERE tablename = 'pedidos' AND attname = 'id';   -- 0.0049
```

Agora a busca por faixa:

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM pedidos WHERE id BETWEEN 1000 AND 1999;
```

```text
 Index Scan using pedidos_id_idx on pedidos (actual time=0.010..1.036 rows=1000 loops=1)
   Index Cond: ((id >= 1000) AND (id <= 1999))
   Buffers: shared hit=1002 read=4
```

Foram **1.006 páginas** para trazer 1.000 linhas: praticamente uma página por linha.

O PostgreSQL tem um comando que reescreve a tabela inteira na ordem de um índice, o `CLUSTER`:

```sql
CLUSTER pedidos USING pedidos_id_idx;
ANALYZE pedidos;
-- correlation agora é 1
```

E a mesma consulta:

```text
 Index Scan using pedidos_id_idx on pedidos (actual time=0.008..0.159 rows=1000 loops=1)
   Index Cond: ((id >= 1000) AND (id <= 1999))
   Buffers: shared hit=2 read=20
```

![Antes do CLUSTER, as 1.000 linhas estão espalhadas e a busca lê 1.006 páginas. Depois, elas estão juntas e a busca lê 22]({{ site.baseurl }}/assets/images/posts/chave-primaria/2-busca-por-faixa.svg)

De 1.006 para **22 páginas**. É esse ganho que uma tabela organizada pela chave tem o tempo todo.

Só que, no PostgreSQL, o `CLUSTER` é uma arrumação **única**. As linhas inseridas ou alteradas depois voltam a cair onde houver espaço, e a ordem se perde aos poucos. Além disso, o comando trava a tabela inteira enquanto roda. Ele serve para tabelas que mudam pouco, não como um clustered index de verdade.

## O preço: manter a ordem nas escritas

Guardar as linhas em ordem significa que toda linha nova precisa entrar **no lugar certo**. Se a chave é sequencial, o lugar certo é sempre o fim: a última página, que já está na memória. Se a chave é aleatória, cada linha nova cai numa página diferente, e quando a página está cheia o banco precisa dividi-la em duas.

![Com chave sequencial, cada chave nova entra na última página. Com UUID aleatório, cada chave cai numa página diferente, e as páginas cheias precisam ser divididas]({{ site.baseurl }}/assets/images/posts/chave-primaria/3-uuid.svg)

É por isso que um **UUID aleatório** (a versão 4, a mais comum) é uma escolha cara como chave primária. No MySQL, o efeito é na tabela inteira, porque a tabela é o índice. No PostgreSQL, a tabela continua sendo um heap, mas o índice da chave sofre do mesmo jeito. Inserindo 2 milhões de linhas em duas tabelas, uma com `BIGINT` sequencial e outra com UUID aleatório:

```sql
CREATE TABLE t_seq  (id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, v INT);
CREATE TABLE t_uuid (id UUID DEFAULT gen_random_uuid() PRIMARY KEY, v INT);

INSERT INTO t_seq  (v) SELECT g FROM generate_series(1, 2000000) g;  -- 2,3 s
INSERT INTO t_uuid (v) SELECT g FROM generate_series(1, 2000000) g;  -- 7,6 s

SELECT pg_size_pretty(pg_relation_size('t_seq_pkey')),    -- 43 MB
       pg_size_pretty(pg_relation_size('t_uuid_pkey'));   -- 76 MB
```

A inserção ficou mais de 3 vezes mais lenta e o índice quase dobrou. Parte disso é o tamanho (um UUID ocupa 16 bytes, um `BIGINT` ocupa 8). O resto vem das páginas divididas no meio, que ficam com espaço sobrando.

Há um segundo efeito, que só aparece quando o índice não cabe mais na memória do banco (o `shared_buffers`, 128 MB por padrão). Com 5 milhões de linhas em cada tabela, o índice de UUID já tinha 192 MB. Inserindo mais 100 mil linhas:

| | Páginas buscadas fora do cache | Tempo |
|---|---|---|
| `BIGINT` sequencial | 7 | 0,17 s |
| UUID aleatório | 36.620 | 1,06 s |

Com a chave sequencial, a página da vez está sempre no cache. Com a aleatória, o banco precisa trazer uma página para gravar uma única chave, tira outra do cache para abrir espaço e, logo depois, pode precisar justamente da que saiu.

As leituras também sentem. Em muitos sistemas, o mais consultado é o que acabou de ser criado: o pedido que a pessoa acabou de fazer, a mensagem que acabou de chegar. Com chave em ordem de criação, essas linhas estão nas mesmas páginas do índice, que já estão na memória. Se o acesso é mesmo ao acaso, como em um encurtador de links, a ordem da chave ajuda só na escrita.

Se você precisa de UUID, por exemplo para gerar a chave na aplicação sem consultar o banco, use a **versão 7**. Ela começa com o horário em que foi gerada, então chaves novas são sempre maiores que as antigas e entram no fim do índice, como uma sequência. O PostgreSQL 18 tem a função `uuidv7()`, e em Go o pacote `github.com/google/uuid` gera essa versão:

```go
id, err := uuid.NewV7()
if err != nil {
    return err
}

_, err = db.ExecContext(ctx,
    `INSERT INTO pedidos (id, cliente, valor) VALUES ($1, $2, $3)`, id, cliente, valor)
```

## Índice secundário: dois caminhos diferentes

Um índice secundário é qualquer índice que não organiza a tabela. Por exemplo, um índice em `email` para achar um usuário pelo e-mail. A busca começa nele, mas o que ele devolve muda de um modelo para o outro.

![No PostgreSQL, todo índice aponta direto para a linha no heap. No MySQL, o índice secundário guarda a chave primária, e é preciso uma segunda busca no índice primário para chegar à linha]({{ site.baseurl }}/assets/images/posts/chave-primaria/4-indice-secundario.svg)

- **No PostgreSQL**, o índice em `email` guarda o ctid. Achou o e-mail, sabe a página da linha. Uma busca no índice e uma leitura no heap.
- **No MySQL**, o índice em `email` guarda a **chave primária** da linha. Achou o e-mail, ainda precisa buscar essa chave no índice primário para chegar à linha. São duas buscas em árvore.

Cada modelo paga em um lugar diferente:

| | PostgreSQL (heap) | MySQL InnoDB (clustered) |
|---|---|---|
| O índice secundário guarda | o ctid da linha | a chave primária |
| Buscar por índice secundário | índice + 1 página do heap | índice secundário + índice primário |
| Buscar uma faixa da chave primária | páginas espalhadas, a não ser logo após um `CLUSTER` | páginas seguidas |
| Linha muda de lugar (`UPDATE`, página dividida) | todos os índices precisam do ctid novo, a não ser no HOT | os secundários não mudam: a chave continua a mesma |
| Chave primária grande (UUID, texto) | pesa só no índice da chave | pesa em **todos** os índices, que guardam a chave |

A última linha é fácil de esquecer. No MySQL, cada índice secundário carrega uma cópia da chave primária. Uma chave de 16 bytes em vez de 8 aumenta todos os índices da tabela.

## Resumo

- No **heap** (PostgreSQL), as linhas ficam na ordem em que chegaram, e todos os índices, inclusive o da chave primária, são estruturas separadas.
- Numa tabela **organizada pela chave** (MySQL InnoDB, IOT no Oracle, clustered index no SQL Server), a própria tabela é o índice da chave primária, e as linhas ficam em ordem.
- Linhas em ordem deixam buscas por faixa muito mais baratas: no exemplo, 22 páginas em vez de 1.006.
- O `CLUSTER` do PostgreSQL ordena a tabela uma vez, mas a ordem não é mantida depois.
- Chave aleatória obriga cada inserção a cair numa página diferente. Prefira chave sequencial ou UUID versão 7.
- No PostgreSQL, o índice secundário leva direto à linha. No MySQL, ele leva à chave primária, que leva à linha.

No próximo artigo, a última peça de como os dados ficam no disco: guardar a tabela **por linha ou por coluna**.
