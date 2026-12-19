---
layout: post
title: "O que é um banco de dados (e por que não usar só uma planilha)"
author: eu
categories: [ Banco de dados ]
tags: [ fundamentos, sql, sgbd ]
description: "Primeiro artigo da trilha de banco de dados: o que é um banco, o que um SGBD faz por você e a diferença entre relacional e não relacional."
featured: true
toc: true
---

Este é o primeiro artigo da minha trilha de estudos de **banco de dados**. Antes de sair escrevendo SQL, quis entender o básico: o que é, afinal, um banco de dados, e por que ele existe se dá pra guardar tudo numa planilha.

## Dados, banco e SGBD

Três palavras que parecem a mesma coisa, mas não são:

- **Dado**: um fato isolado. `"Ana"`, `27`, `2026-12-19`.
- **Banco de dados**: um conjunto organizado de dados que se relacionam. Por exemplo, todos os clientes e pedidos de uma loja.
- **SGBD** (Sistema Gerenciador de Banco de Dados): o software que guarda esse conjunto e deixa você consultar e alterar com segurança. PostgreSQL, MySQL, SQLite e MongoDB são SGBDs.

Quando alguém diz "o banco caiu", quase sempre está falando do SGBD.

## Por que não só uma planilha?

Uma planilha funciona muito bem até o dia em que:

1. **Duas pessoas editam ao mesmo tempo** e uma sobrescreve a outra.
2. **Alguém digita errado** (`27` vira `"vinte e sete"`) e nada impede.
3. **Os dados crescem** para milhões de linhas e tudo fica lento.
4. **Uma operação precisa ser tudo ou nada**: tirar dinheiro de uma conta e colocar em outra. Se cair no meio, não pode sumir dinheiro.

Um SGBD resolve exatamente esses problemas: controle de acesso simultâneo, tipos e regras de validação, índices para buscar rápido e **transações**, que garantem o "tudo ou nada".

> Uma forma de lembrar: planilha é pra pessoas olharem dados; banco de dados é pra sistemas dependerem deles.

## Relacional e não relacional

A maior divisão que aparece logo no começo:

| | Relacional (SQL) | Não relacional (NoSQL) |
|---|---|---|
| Como guarda | Tabelas com linhas e colunas | Documentos, chave-valor, grafos, colunas |
| Estrutura | Definida antes (esquema) | Mais flexível |
| Linguagem | SQL | Varia por banco |
| Exemplos | PostgreSQL, MySQL, SQLite | MongoDB, Redis, Neo4j |

Para começar, a recomendação que mais encontrei é aprender bem o modelo **relacional**. Ele ensina a pensar em estrutura, relacionamentos e consistência, e isso vale para qualquer banco depois.

## Um gostinho de SQL

Criar uma tabela e consultar ela fica assim:

```sql
CREATE TABLE alunos (
    id    INTEGER PRIMARY KEY,
    nome  TEXT NOT NULL,
    idade INTEGER CHECK (idade > 0)
);

INSERT INTO alunos (nome, idade) VALUES ('Ana', 27), ('Bruno', 31);

SELECT nome FROM alunos WHERE idade > 28;
-- resultado: Bruno
```

Repara que o próprio banco já impede uma idade negativa (`CHECK`) e um aluno sem nome (`NOT NULL`). É o tipo de regra que numa planilha depende de ninguém errar.

## O que eu levo disso

- Banco de dados é o conjunto de dados; SGBD é o software que cuida dele.
- O valor de um SGBD está em consistência, concorrência, desempenho e transações.
- Começar pelo modelo relacional e por SQL é a base para o resto.

**Próximo passo na trilha:** modelagem de dados, entidades, relacionamentos e chaves.
