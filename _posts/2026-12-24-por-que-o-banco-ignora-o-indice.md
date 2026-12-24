---
layout: post
title: "Por que o banco ignora o seu índice"
date: 2026-12-24 09:10:00 -0300
image: assets/images/posts/indice-ignorado/capa.jpg
serie: banco-de-dados-indices
parte: 3
author: eu
categories: [ Banco de dados ]
tags: [ índices, like, índice de expressão, índice parcial, postgresql ]
description: "Quatro motivos para o PostgreSQL ler a tabela inteira mesmo com um índice na coluna: função na coluna, LIKE com curinga no começo, tipos diferentes e valores comuns demais. E como resolver cada um."
featured: false
toc: true
---

Você criou o índice, a consulta traz poucas linhas e o `EXPLAIN` continua mostrando um `Seq Scan`. Quase sempre o motivo está em como a consulta foi escrita. Neste artigo você vai ver os quatro casos mais comuns e como resolver cada um.

A tabela é a `pedidos`, criada na [parte 1]({{ site.baseurl }}/explain-plano-de-consulta/). Os índices que vamos usar:

```sql
DROP INDEX IF EXISTS pedidos_valor_idx, pedidos_cliente_idx;

CREATE INDEX pedidos_email_idx     ON pedidos (email);
CREATE INDEX pedidos_criado_em_idx ON pedidos (criado_em);
CREATE INDEX pedidos_status_idx    ON pedidos (status);
CREATE INDEX pedidos_cliente_idx   ON pedidos (cliente_id);
ANALYZE pedidos;
```

## 1. Uma função em volta da coluna

Buscar um e-mail usa o índice e lê 63 páginas:

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM pedidos WHERE email = 'cliente42@exemplo.com';
```

```text
 Bitmap Heap Scan on pedidos (actual time=0.190..0.374 rows=60 loops=1)
   Buffers: shared hit=29 read=34
   ->  Bitmap Index Scan on pedidos_email_idx (actual time=0.024..0.025 rows=60 loops=1)
 Execution Time: 0.397 ms
```

Agora a mesma busca sem diferenciar maiúsculas:

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM pedidos WHERE lower(email) = 'cliente42@exemplo.com';
```

```text
 Gather (actual time=26.182..357.169 rows=60 loops=1)
   Buffers: shared hit=16154 read=17843
   ->  Parallel Seq Scan on pedidos (actual time=11.426..347.711 rows=20 loops=3)
         Filter: (lower(email) = 'cliente42@exemplo.com'::text)
         Rows Removed by Filter: 999980
 Execution Time: 357.217 ms
```

As mesmas 60 linhas, agora lendo as 33.997 páginas da tabela.

![O índice guarda os valores de email. A busca por email encontra o valor. A busca por lower(email) pede algo que não está guardado]({{ site.baseurl }}/assets/images/posts/indice-ignorado/1-expressao.svg)

O índice guarda os valores de `email`, em ordem. O resultado de `lower(email)` não está guardado em lugar nenhum, e o banco não supõe que os dois sejam equivalentes. Só resta calcular a função linha por linha.

O mesmo vale para contas. `WHERE cliente_id + 1 = 43` lê a tabela inteira, e `WHERE cliente_id = 42` usa o índice.

### Solução A: deixar a coluna sozinha

O caso mais comum é o de datas. Contar os pedidos de um dia assim lê a tabela toda e leva 125 ms:

```sql
SELECT count(*) FROM pedidos WHERE date(criado_em) = '2025-03-10';
```

Escrito como um intervalo, a coluna fica livre e o índice serve:

```sql
SELECT count(*) FROM pedidos
WHERE criado_em >= '2025-03-10' AND criado_em < '2025-03-11';
```

São **16 páginas** e 1,5 ms, com o mesmo resultado.

### Solução B: um índice na expressão

Quando a função é mesmo necessária, dá para indexar o resultado dela:

```sql
CREATE INDEX pedidos_email_lower_idx ON pedidos (lower(email));
ANALYZE pedidos;
```

Agora a consulta com `lower(email)` lê 63 páginas e leva 0,17 ms. A expressão da consulta precisa ser a mesma do índice.

## 2. LIKE com % no começo

O índice está em ordem alfabética, como um dicionário. É fácil achar as palavras que **começam** com "ca": elas estão juntas. Já as que **terminam** com "ca" estão espalhadas pelo dicionário inteiro.

![Os nomes que começam com b estão lado a lado no índice. Os que terminam com a estão espalhados]({{ site.baseurl }}/assets/images/posts/indice-ignorado/2-like.svg)

Por isso `LIKE '%42@exemplo.com'` não tem como aproveitar uma B-tree. Mas veja o que acontece com o começo fixo:

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM pedidos WHERE email LIKE 'cliente42@%';
```

```text
 Gather (actual time=1.878..96.787 rows=60 loops=1)
   Buffers: shared hit=16147 read=17850
   ->  Parallel Seq Scan on pedidos (actual time=2.311..89.246 rows=20 loops=3)
         Filter: (email ~~ 'cliente42@%'::text)
```

Também leu tudo, e essa é uma pegadinha do PostgreSQL. O índice comum segue as regras de ordenação do idioma do banco (o *collation*), em que acentos, maiúsculas e pontuação têm regras próprias. O `LIKE` compara caractere por caractere. Como as duas ordens podem não bater, o banco não arrisca. Com o collation `C`, que ordena por byte, o índice comum funcionaria.

A solução é um índice feito para isso:

```sql
CREATE INDEX pedidos_email_like_idx ON pedidos (email text_pattern_ops);
```

```text
 Index Scan using pedidos_email_like_idx on pedidos (actual time=0.126..0.299 rows=60 loops=1)
   Index Cond: ((email ~>=~ 'cliente42@'::text) AND (email ~<~ 'cliente42A'::text))
   Filter: (email ~~ 'cliente42@%'::text)
   Buffers: shared hit=58 read=5
```

Repare no `Index Cond`: o banco transformou o `LIKE` em um intervalo, "a partir de `cliente42@` e antes de `cliente42A`".

Para procurar no **meio** do texto (`LIKE '%termo%'`), a B-tree não serve. O PostgreSQL tem a extensão `pg_trgm`, que indexa pedaços de três letras de cada texto, e a busca textual (*full-text search*), feita para palavras.

## 3. Tipos diferentes

```sql
SELECT * FROM pedidos WHERE cliente_id = 42::numeric;
```

```text
   ->  Parallel Seq Scan on pedidos (actual time=8.200..147.964 rows=20 loops=3)
         Filter: ((cliente_id)::numeric = '42'::numeric)
```

Veja o `Filter`: para comparar um inteiro com um `numeric`, o banco converteu **a coluna**. É o mesmo problema da função, só que ninguém escreveu a função.

Ninguém escreve `42::numeric` à mão. Isso costuma vir do programa, quando ele envia o parâmetro com um tipo diferente do da coluna. No plano, procure uma conversão (`::`) em volta do nome da coluna e envie o parâmetro com o tipo certo.

## 4. O valor é comum demais

Aqui a consulta está bem escrita, e o banco tem razão em ignorar o índice. O `status` tem três valores, muito desiguais:

| status | linhas | plano | tempo |
|---|---|---|---|
| `entregue` | 2.850.077 (95%) | Seq Scan | 431 ms |
| `pendente` | 29.756 (1%) | Index Scan | 131 ms |

A coluna, o índice e a consulta são os mesmos. Muda só o valor. Para `entregue`, vale o que vimos no [artigo anterior]({{ site.baseurl }}/seq-scan-index-scan-e-bitmap-scan/): se quase tudo interessa, ler tudo é mais barato. O banco sabe a proporção de cada valor pelas estatísticas.

O índice em `status` acaba guardando 95% de entradas que nunca serão usadas. Se você só procura os pendentes, indexe só os pendentes:

```sql
CREATE INDEX pedidos_pendentes_idx ON pedidos (criado_em)
WHERE status = 'pendente';
```

Esse é um **índice parcial**. Ele ocupa **672 kB**, contra 20 MB do índice em `status`, e só recebe entrada nova quando o pedido está pendente. Uma tela com os pendentes mais antigos usa ele direto, já em ordem:

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM pedidos
WHERE status = 'pendente'
ORDER BY criado_em LIMIT 20;
```

```text
 Limit (actual time=0.092..0.239 rows=20 loops=1)
   Buffers: shared hit=6 read=6
   ->  Index Scan using pedidos_pendentes_idx on pedidos (actual time=0.091..0.236 rows=20 loops=1)
 Execution Time: 0.252 ms
```

A consulta precisa repetir a condição do índice (`status = 'pendente'`), senão o banco não pode usá-lo.

## E se a consulta estiver certa?

Se nada disso se aplica, compare as linhas estimadas com as reais no `EXPLAIN ANALYZE`. Uma diferença grande indica estatísticas velhas, e `ANALYZE` resolve, como vimos na [parte 1]({{ site.baseurl }}/explain-plano-de-consulta/).

Outros bancos deixam forçar um índice com uma dica (*hint*) na própria consulta. O PostgreSQL não tem isso de fábrica, só com a extensão `pg_hint_plan`. Uma dica fixa também envelhece mal: ela continua valendo depois que os dados mudam e o caminho deixa de ser bom.

## Resumo

- O índice guarda o valor da coluna. **Função, conta ou conversão** em volta dela impedem o uso.
- Deixe a coluna sozinha de um lado da comparação ou crie um **índice na expressão**.
- `LIKE 'abc%'` pode usar índice, mas no PostgreSQL geralmente precisa de `text_pattern_ops`. `LIKE '%abc'` não usa B-tree.
- Para valores muito comuns, ler a tabela é mesmo melhor. Se só os raros interessam, use um **índice parcial**.

No próximo artigo, índices com mais de uma coluna, e por que **a ordem das colunas** muda tudo.
