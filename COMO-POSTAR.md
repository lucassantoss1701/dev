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
tags: [ go, slices ]
description: "Resumo de uma linha."
featured: false
toc: false
---
```

| Campo | Para que serve |
|---|---|
| `title` | Título que aparece no site. |
| `categories` | O tópico do artigo (Banco de dados, Redes, ...). Use um só. Gera a página de categorias. |
| `serie` e `parte` | Opcionais. Colocam o artigo numa série com ordem definida. Veja a seção **Séries** abaixo. |
| `tags` | Palavras-chave livres. |
| `image` | Opcional, e não vem no cabeçalho padrão. Se quiser capa, adicione `image: assets/images/posts/capa.jpg` e suba a imagem nessa pasta. |
| `featured` | `true` coloca o artigo em **Destaques** no topo da home. |
| `toc` | `true` mostra um sumário automático com os títulos `##`. |

Um modelo pronto está em `_drafts/modelo-de-artigo.md`. Rascunhos nessa pasta
não aparecem no site.

## Séries

Uma série é uma sequência de artigos com ordem definida dentro de um tópico, como
"Estruturas de dados do zero". Um tópico pode ter várias séries (em Banco de dados,
por exemplo, uma de internals e outra de escalabilidade), e um artigo pode ficar fora
de qualquer série.

1. Cadastre a série uma vez em `_data/series.yml`:

   ```yaml
   banco-de-dados-internals:
     titulo: "Banco de dados por dentro"
     topico: "Banco de dados"
     descricao: "Como um banco guarda, encontra e protege os dados."
   ```

2. Em cada artigo da série, adicione no cabeçalho:

   ```yaml
   serie: banco-de-dados-internals
   parte: 1
   ```

O artigo ganha uma caixa no topo com todas as partes da série, e os links de
anterior e próximo no fim da página passam a seguir a ordem da série, e não a data
de publicação. Artigos fora de série continuam com a navegação por data.

## Versão em inglês

A tradução de um artigo fica em `_posts/en/`, com **o mesmo nome de arquivo** do original. O site liga os dois sozinho: o artigo em português ganha o link "Read this article in English", e o em inglês ganha o aviso de que a tradução foi feita com o Claude, com link para o original. No cabeçalho da tradução, use os mesmos `serie`, `parte`, `image` e `date` do original, e deixe sem `categories` e `tags`. Os links para outros artigos dentro do texto em inglês apontam para `/en/<nome>/`.

A home em inglês fica em `/en/`. Os textos fixos do site (menu, "Parte", "Sumário" etc.) em cada idioma ficam em `_data/i18n.yml`, e o nome das séries em inglês fica em `_data/series.yml` (`titulo_en` e `descricao_en`).

## Markdown que você vai usar

```markdown
## Título de seção
**negrito**, *itálico*, `código`
[texto do link](https://exemplo.com)
![descrição da imagem](/assets/images/posts/minha-imagem.png)

- item de lista

> citação

```go
fmt.Println("olá")
```
```

## Desenhos e animações

- **Desenhos:** no estilo do [Excalidraw](https://excalidraw.com). Exporte como SVG e salve em
  `assets/images/posts/<assunto>/`. No texto: `![descrição]({{ site.baseurl }}/assets/images/posts/<assunto>/desenho.svg)`.
- **Passo a passo clicável:** feito com o [Manim](https://www.manim.community) e o
  [Manim Slides](https://manim-slides.eertmans.be). O código fica em `_animacoes/` (essa pasta não vai
  para o site), e o comentário no topo de cada arquivo mostra os comandos para gerar os slides em
  `assets/slides/<assunto>/`. No texto:

```html
<div class="slides-frame"><iframe src="{{ site.baseurl }}/assets/slides/<assunto>/nome.html" loading="lazy" allowfullscreen></iframe></div>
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
A página "Sobre" fica em `_pages/about.md`. Sua foto vem direto do GitHub
(linha `avatar` em `_config.yml`): trocou lá, troca aqui também.
