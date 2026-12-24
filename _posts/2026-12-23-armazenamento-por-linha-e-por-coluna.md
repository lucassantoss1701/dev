---
layout: post
title: "Armazenamento por linha e por coluna: o mesmo dado, dois jeitos de guardar"
date: 2026-12-23 10:10:00 -0300
image: assets/images/posts/linha-e-coluna/capa.jpg
serie: banco-de-dados-armazenamento
parte: 3
author: eu
categories: [ Banco de dados ]
tags: [ armazenamento, colunar, olap, oltp, compressão, postgresql ]
description: "Como um banco por linha e um banco por coluna guardam a mesma tabela, por que um é melhor para transações e o outro para relatórios, e o que acontece com SELECT * em cada um."
featured: false
toc: true
---

Nos dois artigos anteriores, as páginas sempre guardavam **linhas inteiras**: o id, o nome, o CPF e o salário de um funcionário, lado a lado. É assim que funcionam o PostgreSQL, o MySQL, o SQL Server e a maioria dos bancos que você usa no dia a dia. Mas existe outro jeito de guardar a mesma tabela: **coluna por coluna**. Neste artigo você vai ver os dois modelos, por que cada um é melhor em um tipo de consulta e por que o `SELECT *` é a pior coisa que dá para pedir a um banco colunar.

## Os dois jeitos de guardar a mesma tabela

Pense na tabela de funcionários com 4 colunas. Os dados são os mesmos. O que muda é **o que fica do lado de quê** dentro de cada bloco do disco.

![A mesma tabela guardada por linha, com cada bloco contendo linhas inteiras, e por coluna, com um bloco para os ids, outro para os nomes, outro para os CPFs e outro para os salários]({{ site.baseurl }}/assets/images/posts/linha-e-coluna/1-linha-e-coluna.svg)

- **Por linha** (*row store*): cada bloco guarda linhas completas, uma depois da outra. Foi o que vimos até aqui.
- **Por coluna** (*column store*, ou banco **colunar**): cada coluna é guardada separada. Todos os ids juntos, depois todos os nomes, depois todos os salários.

Para conseguir remontar uma linha, o banco colunar precisa saber que o 3º nome, o 3º CPF e o 3º salário pertencem ao mesmo funcionário. Ele faz isso guardando os valores de todas as colunas na mesma ordem, ou guardando junto de cada valor o identificador da linha.

Lembre do que vimos no [primeiro artigo]({{ site.baseurl }}/paginas-heap-e-indices/): o disco entrega blocos inteiros. A pergunta que decide tudo é: quando o banco lê um bloco, quanto do que veio junto ele vai realmente usar?

## Somar uma coluna: o banco colunar brilha

Uma consulta típica de relatório lê muitas linhas, mas poucas colunas:

```sql
SELECT sum(salario) FROM funcionarios;
```

![Por linha, o banco lê as páginas inteiras e usa só o salário. Por coluna, lê só o bloco dos salários]({{ site.baseurl }}/assets/images/posts/linha-e-coluna/2-soma.svg)

**Por linha**, não há como ler só o salário. Cada página traz as linhas inteiras, e o banco descarta o nome, o CPF e a data de nascimento depois de ler. No PostgreSQL, com a tabela de 1 milhão de linhas do primeiro artigo:

```text
 Finalize Aggregate (actual time=37.818..41.179 rows=1 loops=1)
   Buffers: shared hit=9346
   ->  Gather (actual time=37.698..41.170 rows=3 loops=1)
         ->  Partial Aggregate (actual time=35.803..35.804 rows=1 loops=3)
               ->  Parallel Seq Scan on funcionarios (actual time=0.006..17.546 rows=333333 loops=3)
```

As 9.346 páginas, os 73 MB inteiros, para somar uma coluna de inteiros.

**Por coluna**, o banco vai direto ao bloco dos salários e ignora o resto. Para ter uma ideia da diferença, exportei a mesma tabela para o **Parquet**, um formato de arquivo colunar muito usado em análise de dados, e olhei quanto ocupa cada coluna:

| Coluna | Tamanho no Parquet |
|---|---|
| id | 4,0 MB |
| nome | 4,9 MB |
| cpf | 7,0 MB |
| salario | 2,6 MB |
| nascimento | 2,3 MB |
| **arquivo inteiro** | **21 MB** |

Para somar os salários, um leitor colunar lê cerca de **2,6 MB**, contra 73 MB no PostgreSQL: quase 30 vezes menos dados. E, como os valores de uma coluna têm todos o mesmo tipo e ficam um depois do outro, o processador consegue somá-los muito rápido.

## Compressão: valores parecidos juntos

Repare que o arquivo Parquet inteiro tem 21 MB, contra 73 MB da tabela no PostgreSQL. Parte da diferença é que o PostgreSQL guarda informações de controle em cada linha, mas a maior parte vem da **compressão**.

Algoritmos de compressão funcionam achando repetições. Em um bloco de uma coluna, os valores são do mesmo tipo e costumam se repetir: muitos funcionários com o mesmo salário, muitas datas parecidas, muitos "São Paulo" numa coluna de cidade. O banco pode guardar "5000, repetido 3 vezes" em vez de "5000, 5000, 5000", ou trocar cada texto repetido por um número pequeno.

Em um bloco por linha, valores vizinhos são de tipos diferentes: um id, um nome, um CPF, uma data. Há pouca repetição para aproveitar, e a compressão rende bem menos.

## Buscar uma linha inteira: o banco colunar sofre

Agora o caso oposto, típico de um sistema transacional: buscar **um** funcionário com todos os dados.

```sql
SELECT * FROM funcionarios WHERE id = 2;
```

![Por linha, uma leitura traz a linha inteira. Por coluna, é preciso uma leitura para cada coluna, e a linha é remontada pedaço por pedaço]({{ site.baseurl }}/assets/images/posts/linha-e-coluna/3-select-estrela.svg)

**Por linha**, achou a página, achou tudo: todas as colunas estão ali. Pedir mais colunas não custa nada a mais.

**Por coluna**, cada coluna mora num lugar diferente. O banco acha o id, descobre a posição da linha e precisa ir buscar o nome em um bloco, o CPF em outro, o salário em outro. Com 4 colunas são 4 leituras. Uma tabela de 50 colunas, que é comum em sistemas de análise, vira 50 leituras para remontar uma linha.

Por isso o `SELECT *`, que num banco por linha é só um pouco desperdiçador, num banco colunar é a pior consulta possível. Nele, peça sempre só as colunas que vai usar.

## Escritas: o ponto fraco do colunar

Inserir uma linha num banco por linha é gravar um pedaço contínuo em uma página. Num banco colunar, a mesma linha precisa ser quebrada e gravada em **um lugar para cada coluna**. Com a compressão, fica pior: alterar um valor no meio de um bloco comprimido pode exigir reescrever o bloco inteiro.

Por isso os bancos colunares preferem receber dados **em lotes grandes**, e muitos guardam as gravações recentes num formato por linha, juntando tudo em blocos colunares mais tarde. Atualizar e apagar linhas individuais costuma ser lento ou bem limitado.

## Qual usar

Cada modelo foi feito para um tipo de trabalho:

| | Por linha | Por coluna |
|---|---|---|
| Uso típico | **OLTP**: o sistema do dia a dia, com muitas transações pequenas | **OLAP**: relatórios e análises sobre muitos dados |
| Ler ou gravar uma linha inteira | rápido | lento: uma leitura por coluna |
| Agregar uma coluna em milhões de linhas | lê a tabela inteira | lê só a coluna |
| `SELECT *` | tolerável | o pior caso |
| Compressão | baixa | alta |
| `INSERT`, `UPDATE` e `DELETE` linha a linha | rápidos | lentos |
| Exemplos | PostgreSQL, MySQL, SQL Server, Oracle | ClickHouse, DuckDB, BigQuery, Redshift, Snowflake |

Na prática, muitos sistemas usam os dois. O banco por linha atende a aplicação, e os dados são copiados periodicamente para um banco colunar, onde rodam os relatórios. É o caso dos *data warehouses* e *data lakes*: dados que quase não mudam e são analisados o tempo todo.

Também dá para misturar dentro de um mesmo banco. No MySQL, cada tabela pode usar um motor de armazenamento diferente. No PostgreSQL, a partir da versão 12, cada tabela pode usar um *table access method* diferente, e extensões como a da Citus oferecem tabelas colunares com `CREATE TABLE ... USING columnar`. Juntar uma tabela por linha com uma colunar na mesma consulta funciona, mas cada uma joga contra os pontos fortes da outra.

E vale lembrar que um banco por linha **com índices** responde muitas consultas de relatório muito bem. A comparação deste artigo é sem índices, para isolar o efeito de como os dados ficam no disco.

## Resumo

- **Por linha**, cada bloco guarda linhas inteiras. **Por coluna**, cada coluna fica guardada separada.
- Somar ou filtrar poucas colunas em muitas linhas é muito mais barato por coluna: no exemplo, 2,6 MB em vez de 73 MB.
- Valores da mesma coluna juntos comprimem muito melhor.
- Buscar uma linha inteira é barato por linha e caro por coluna, que precisa de uma leitura para cada coluna. Num banco colunar, evite `SELECT *`.
- Bancos colunares são lentos para escritas linha a linha e preferem receber dados em lotes.
- Por linha para o sistema transacional (OLTP), por coluna para relatórios e análises (OLAP).
