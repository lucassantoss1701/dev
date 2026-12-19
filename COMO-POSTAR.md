# Como publicar um novo artigo

Todo artigo é um arquivo de texto em Markdown dentro da pasta `_posts/`.
Quando você salva no GitHub, o site é reconstruído sozinho em 1 ou 2 minutos.

## Pelo navegador (sem instalar nada)

1. Abra o repositório no GitHub e entre na pasta `_posts`.
2. Clique em **Add file → Create new file**.
3. Dê o nome no formato `ANO-MES-DIA-titulo-com-hifens.md`, por exemplo
   `2026-12-26-modelagem-de-dados.md`. A data no nome é obrigatória.
4. Cole o cabeçalho abaixo no topo e escreva o texto embaixo dele.
5. Clique em **Commit changes**. Pronto: acompanhe na aba **Actions**
   e, quando ficar verde, o artigo está no ar.

## O cabeçalho do artigo

```yaml
---
layout: post
title: "Título do artigo"
author: eu
categories: [ Banco de dados ]
tags: [ sql, modelagem ]
description: "Resumo de uma linha."
featured: false
toc: false
---
```

| Campo | Para que serve |
|---|---|
| `title` | Título que aparece no site. |
| `categories` | A trilha do estudo (Banco de dados, Redes, ...). Gera a página de categorias. |
| `tags` | Palavras-chave livres. |
| `image` | Opcional, e não vem no cabeçalho padrão. Se quiser capa, adicione `image: assets/images/posts/capa.jpg` e suba a imagem nessa pasta. |
| `featured` | `true` coloca o artigo em **Destaques** no topo da home. |
| `toc` | `true` mostra um sumário automático com os títulos `##`. |

Um modelo pronto está em `_drafts/modelo-de-artigo.md`. Rascunhos nessa pasta
não aparecem no site.

## Markdown que você vai usar

```markdown
## Título de seção
**negrito**, *itálico*, `código`
[texto do link](https://exemplo.com)
![descrição da imagem](/assets/images/posts/minha-imagem.png)

- item de lista

> citação

```sql
SELECT * FROM tabela;
```
```

## Ver o site no seu computador antes de publicar (opcional)

Precisa do Ruby instalado. Na pasta do repositório:

```bash
bundle install
bundle exec jekyll serve --drafts
```

E abra http://localhost:4000.

## Personalizar

O nome do blog, a descrição, seu nome e o link do GitHub ficam em `_config.yml`.
A página "Sobre" fica em `_pages/about.md`. Para mostrar sua foto, salve a imagem em
`assets/images/` e ative a linha `avatar` em `_config.yml`.
