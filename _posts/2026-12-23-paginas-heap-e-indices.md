---
layout: post
title: "Páginas, heap e índices: como uma tabela fica guardada no disco"
date: 2026-12-23 10:00:00 -0300
image: assets/images/posts/paginas-e-indices/capa.jpg
serie: banco-de-dados-armazenamento
parte: 1
author: eu
categories: [ Banco de dados ]
tags: [ páginas, heap, índices, i/o, postgresql ]
description: "O que são páginas, o ctid, o heap e o índice no PostgreSQL, por que o banco lê o disco página por página e como medir quantas páginas uma consulta lê."
featured: false
toc: true
---

Quando você escreve `SELECT * FROM funcionarios WHERE id = 10`, o banco não vai até o disco buscar "a linha 10". O disco não sabe o que é uma linha. Ele só sabe entregar blocos de bytes. Entender como uma tabela é quebrada nesses blocos explica por que uma consulta leva 0,1 ms e outra, parecida, leva 1 segundo. Neste artigo você vai ver o que são páginas, o heap e os índices, e como medir quantas páginas cada consulta lê. Os exemplos rodam no PostgreSQL 16.

## A tabela de exemplo

Vamos criar uma tabela de funcionários com 1 milhão de linhas:

```sql
CREATE TABLE funcionarios (
    id         BIGINT GENERATED ALWAYS AS IDENTITY,
    nome       TEXT NOT NULL,
    cpf        TEXT NOT NULL,
    salario    INT  NOT NULL,
    nascimento DATE NOT NULL
);

INSERT INTO funcionarios (nome, cpf, salario, nascimento)
SELECT 'Funcionario ' || g,
       lpad((g::bigint * 7919 % 100000000000)::text, 11, '0'),
       3000 + (g::bigint * 37 % 20000),
       date '1970-01-01' + (g % 15000)
FROM generate_series(1, 1000000) g;

VACUUM ANALYZE funcionarios;
```

Repare que a tabela ainda **não tem nenhum índice**, nem chave primária. Vamos adicionar um mais à frente, para ver a diferença.

## Página: a unidade que o banco lê e grava

O banco divide cada tabela em blocos de tamanho fixo chamados **páginas**. No PostgreSQL, cada página tem **8 KB**. No MySQL (InnoDB), 16 KB. As linhas são colocadas dentro das páginas, uma depois da outra, até a página encher.

![Quatro páginas da tabela no disco, cada uma com três linhas identificadas por (página, posição)]({{ site.baseurl }}/assets/images/posts/paginas-e-indices/1-paginas.svg)

Dá para ver quantas páginas a tabela ocupa:

```sql
SHOW block_size;                                  -- 8192

SELECT pg_relation_size('funcionarios') / 8192 AS paginas,
       pg_size_pretty(pg_relation_size('funcionarios'));
```

```text
 paginas | pg_size_pretty
---------+----------------
    9346 | 73 MB
```

Um milhão de linhas em 9.346 páginas dá cerca de 107 linhas por página. Quanto maiores as linhas, menos cabem em cada página, e mais páginas a tabela precisa.

## O ctid: o endereço de cada linha

Para achar uma linha, o banco não usa o seu `id`. Ele usa um endereço interno. No PostgreSQL esse endereço se chama **ctid** e é um par: **(número da página, posição dentro da página)**.

```sql
SELECT ctid, id, nome FROM funcionarios ORDER BY id LIMIT 3;
```

```text
 ctid  | id |     nome
-------+----+---------------
 (0,1) |  1 | Funcionario 1
 (0,2) |  2 | Funcionario 2
 (0,3) |  3 | Funcionario 3
```

A linha de id 1 é a primeira posição da página 0. O `id` é um dado seu, que pode ser qualquer coisa. O ctid é onde a linha **está**, e é ele que o banco usa por dentro.

Outros bancos têm a mesma ideia com outro nome: no Oracle é o `ROWID`. No MySQL (InnoDB), quem faz esse papel é a própria chave primária, assunto do [próximo artigo]({{ site.baseurl }}/chave-primaria-e-indice-secundario/).

## I/O: o disco entrega páginas inteiras

A memória RAM deixa você ler um byte específico. O disco, não. Cada leitura no disco, chamada de **I/O** (*input/output*), traz pelo menos uma página inteira.

![O banco pede a linha (1,2) e recebe a página 1 inteira, com as linhas (1,1) e (1,3) junto]({{ site.baseurl }}/assets/images/posts/paginas-e-indices/2-io.svg)

Isso tem duas consequências:

- **Ler uma linha custa o mesmo que ler a página dela inteira.** As vizinhas vêm de graça, querendo ou não.
- **Todas as colunas vêm junto.** Em uma tabela guardada por linha, `SELECT nome` e `SELECT *` leem exatamente as mesmas páginas. A diferença entre eles está no que o banco monta e manda pela rede, não no que ele lê do disco.

Por isso, o número de páginas lidas é a principal medida de custo de uma consulta. Menos páginas, consulta mais rápida.

Um detalhe do PostgreSQL: ele guarda páginas em memória em dois lugares, no seu próprio cache (o `shared_buffers`) e no cache do sistema operacional. Uma página "lida" nem sempre veio do disco de verdade. Mas, mesmo vindo da memória, cada página tem um custo, porque o banco precisa percorrer o conteúdo dela.

## Heap: onde a tabela mora

O conjunto de páginas que guarda as linhas da tabela se chama **heap**. A palavra quer dizer "monte", e é uma boa descrição: as linhas ficam na ordem em que couberam, sem organização por nenhuma coluna.

Sem índice, a única forma de achar uma linha é ler o heap inteiro, do começo ao fim. O PostgreSQL mostra isso com `EXPLAIN (ANALYZE, BUFFERS)`, que roda a consulta e conta as páginas lidas:

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM funcionarios WHERE id = 1000000;
```

```text
 Gather (actual time=13.353..16.211 rows=1 loops=1)
   Workers Planned: 2
   Workers Launched: 2
   Buffers: shared hit=9346
   ->  Parallel Seq Scan on funcionarios (actual time=11.839..11.839 rows=0 loops=3)
         Filter: (id = 1000000)
         Rows Removed by Filter: 333333
         Buffers: shared hit=9346
 Execution Time: 16.224 ms
```

Para devolver **1 linha**, o banco leu as **9.346 páginas** da tabela. O `Seq Scan` é a leitura sequencial do heap, e o `Parallel` indica que ele dividiu o trabalho entre 3 processos para terminar mais rápido. Mesmo assim, olhou um milhão de linhas e jogou fora todas menos uma.

O `shared hit` quer dizer que as páginas já estavam no cache do PostgreSQL. Quando a página precisa vir de fora do cache, aparece como `read`.

## Índice: um atalho para a página certa

Um **índice** é outra estrutura, separada do heap, que guarda só a coluna indexada, em ordem, e o ctid de cada linha. Com ele, o banco descobre em qual página a linha está e vai direto nela.

![O índice em id está ordenado e guarda o ctid de cada linha. O banco acha o 40 no índice e vai direto para a página 1 do heap]({{ site.baseurl }}/assets/images/posts/paginas-e-indices/3-indice.svg)

O desenho é simplificado: na prática o índice não é uma lista, e sim uma **B-tree**, uma árvore em que cada nível estreita a busca até a folha certa. Ela merece um artigo próprio. Por agora, o que importa é que achar um valor na árvore exige ler poucas páginas, mesmo com milhões de linhas.

```sql
CREATE INDEX ON funcionarios (id);

EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM funcionarios WHERE id = 1000000;
```

```text
 Index Scan using funcionarios_id_idx on funcionarios (actual time=0.040..0.040 rows=1 loops=1)
   Index Cond: (id = 1000000)
   Buffers: shared hit=4 read=3
 Execution Time: 0.080 ms
```

De 9.346 páginas para **7**, e de 16 ms para 0,08 ms.

![Sem índice, o banco lê as 9.346 páginas. Com índice, desce a árvore do índice e lê uma página do heap]({{ site.baseurl }}/assets/images/posts/paginas-e-indices/4-com-e-sem-indice.svg)

### Quando nem precisa ir ao heap

Se a consulta pede **só** colunas que estão no índice, o banco nem visita o heap:

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT id FROM funcionarios WHERE id = 1000000;
```

```text
 Index Only Scan using funcionarios_id_idx on funcionarios (actual time=0.007..0.008 rows=1 loops=1)
   Index Cond: (id = 1000000)
   Heap Fetches: 0
   Buffers: shared hit=4
```

O `Index Only Scan` respondeu lendo 4 páginas, todas do índice. Esse é um dos motivos para evitar o `SELECT *` quando você só precisa de algumas colunas: ele impede esse atalho.

## Índice também é página

Um índice não é mágica. Ele também fica no disco, também é dividido em páginas e também custa I/O para ser lido.

```sql
SELECT pg_relation_size('funcionarios_id_idx') / 8192 AS paginas_indice;
```

```text
 paginas_indice
----------------
           2745
```

Esse índice ocupa 2.745 páginas, quase um terço do tamanho da tabela. E há um custo na escrita: cada `INSERT`, `UPDATE` ou `DELETE` precisa manter todos os índices da tabela em dia.

No PostgreSQL esse custo aparece até onde não se espera. Um `UPDATE` não altera a linha no lugar: ele grava uma **versão nova** da linha, com um ctid novo.

```sql
SELECT ctid FROM funcionarios WHERE id = 5;                  -- (0,5)
UPDATE funcionarios SET salario = salario + 1 WHERE id = 5;
SELECT ctid FROM funcionarios WHERE id = 5;                  -- (9345,86)
```

A linha mudou de endereço: a página 0 estava cheia, então a versão nova foi parar na última página. Como os índices guardam ctids, cada índice da tabela ganha uma entrada nova apontando para o endereço novo, mesmo que você só tenha alterado o salário. O PostgreSQL evita esse trabalho em um caso: quando a coluna alterada não está em nenhum índice e a versão nova cabe na mesma página. Essa otimização se chama **HOT** (*heap-only tuple*).

Por isso, índice bom é índice usado. Cada um acelera algumas leituras e deixa todas as escritas um pouco mais caras.

## Resumo

- O banco guarda as tabelas em **páginas** de tamanho fixo: 8 KB no PostgreSQL, 16 KB no MySQL.
- Cada linha tem um endereço interno. No PostgreSQL é o **ctid**: (página, posição).
- Cada **I/O** traz pelo menos uma página inteira, com todas as linhas e colunas dela. O número de páginas lidas é o custo de uma consulta.
- O **heap** é o conjunto de páginas com as linhas da tabela, sem ordem. Sem índice, achar uma linha exige ler o heap inteiro.
- O **índice** guarda a coluna indexada e o ctid de cada linha. Ele leva o banco direto à página certa.
- Índices também ocupam páginas e deixam as escritas mais caras.
- `EXPLAIN (ANALYZE, BUFFERS)` mostra quantas páginas cada consulta leu.

No próximo artigo, a diferença entre **chave primária e índice secundário**, e por que, em alguns bancos, a própria tabela é um índice.
