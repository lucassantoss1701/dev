---
layout: post
title: "Durabilidade: o que garante que um COMMIT sobrevive a uma queda"
date: 2026-12-22 10:10:00 -0300
image: assets/images/posts/durabilidade/capa.jpg
serie: banco-de-dados-acid
parte: 5
author: eu
categories: [ Banco de dados ]
tags: [ durabilidade, acid, wal, fsync, redis ]
description: "Como os bancos garantem que uma transação confirmada não se perde: WAL, checkpoint, o cache do sistema operacional, fsync e as configurações que trocam um pouco de segurança por velocidade no PostgreSQL, no MySQL e no Redis."
featured: false
toc: true
---

As três propriedades anteriores falam do que acontece **antes e durante** uma transação. A **durabilidade** fala do depois: quando o `COMMIT` responde OK, a mudança está guardada e vai continuar lá, mesmo que a energia acabe um segundo depois.

O ponto central é o `COMMIT`. Antes dele, perder a transação numa queda é aceitável, e a [atomicidade]({{ site.baseurl }}/atomicidade/) cuida disso desfazendo tudo. Depois dele, o banco prometeu ao seu programa que a mudança existe. Se ela sumir, o programa já mostrou "transferência concluída" para alguém, e não há como voltar atrás.

## Memória é rápida, disco é seguro

Um banco trabalha com dois tipos de armazenamento:

- **Memória (RAM):** muito rápida, mas perde tudo quando a energia acaba. É **volátil**.
- **Disco (SSD ou HD):** bem mais lento, mas mantém os dados sem energia. É **não volátil**.

Ser durável significa que, quando o `COMMIT` responde, a mudança já está em armazenamento não volátil. A dificuldade é fazer isso sem deixar o banco lento, porque gravar no disco a cada mudança custa caro.

## WAL: anotar pouco, rápido e no fim do arquivo

Uma transação pode alterar linhas espalhadas por várias tabelas e índices, cada uma num ponto diferente do disco. Gravar tudo isso no lugar certo a cada `COMMIT` seria lento.

A saída que quase todos os bancos usam é o mesmo diário que apareceu no artigo de [atomicidade]({{ site.baseurl }}/atomicidade/#como-o-banco-consegue-desfazer): o **WAL** (*write-ahead log*). No MySQL ele se chama **redo log**.

![As páginas alteradas ficam na memória. No COMMIT, só o WAL é gravado em disco. Os arquivos da tabela são atualizados depois, no checkpoint]({{ site.baseurl }}/assets/images/posts/durabilidade/1-wal.svg)

O fluxo é este:

1. As linhas alteradas mudam **na memória**, nas páginas que o banco mantém em cache.
2. Cada mudança também vira um registro no WAL: algo como "na tabela contas, a linha da Ana passou de 500 para 400". É uma descrição pequena da mudança, não a página inteira.
3. No `COMMIT`, o banco garante que o WAL está **no disco** e só então responde OK.
4. As tabelas e os índices em disco são atualizados **depois**, com calma. Esse momento se chama **checkpoint**. No PostgreSQL, ele acontece por padrão a cada 5 minutos ou quando o WAL acumula muito.

Gravar o WAL é rápido por dois motivos: os registros são pequenos e sempre vão para o **fim do arquivo**, um depois do outro. Escrever em sequência é muito mais barato do que pular para vários pontos do disco.

### Depois de uma queda

Se o servidor cair antes do checkpoint, as tabelas em disco estão desatualizadas. Não tem problema: ao ligar de novo, o banco lê o WAL a partir do último checkpoint e **refaz** cada mudança que tem `COMMIT`. As que não têm são descartadas, como você viu na atomicidade.

É assim que a mesma estrutura serve para as duas propriedades: o WAL garante que o que foi confirmado volta (durabilidade) e que o que não foi confirmado some (atomicidade).

Um efeito colateral: se o banco ficou muito tempo sem checkpoint, há muito WAL para refazer, e ligar de novo pode demorar.

### O custo do checkpoint

O checkpoint é o momento em que todas as páginas alteradas na memória precisam ir para o disco. Se forem muitas, o disco fica ocupado e as consultas que rodam ao mesmo tempo ficam mais lentas. É uma das explicações para aquela consulta que leva 1 ms quase sempre e, de vez em quando, 50 ms sem motivo aparente.

O WAL não pode crescer para sempre: depois do checkpoint, o que veio antes dele já está nas tabelas e pode ser descartado. Quanto WAL o banco acumula antes de forçar um checkpoint é uma troca:

- **WAL pequeno:** checkpoints frequentes, cada um com pouco trabalho, e recuperação rápida depois de uma queda.
- **WAL grande:** checkpoints raros e mais pesados, e mais WAL para refazer se o servidor cair.

No PostgreSQL, isso é controlado por `max_wal_size` (1 GB por padrão) e `checkpoint_timeout` (5 minutos). Para não sobrecarregar o disco de uma vez, ele espalha a gravação das páginas ao longo do intervalo até o próximo checkpoint, controlado por `checkpoint_completion_target` (0,9 por padrão, ou seja, 90% do intervalo).

## O sistema operacional mente

Até aqui, "gravar no disco" pareceu uma coisa só. Não é. Quando um programa pede para gravar um arquivo com a chamada `write()`, o sistema operacional (SO) normalmente **não** grava no disco na hora:

![O banco chama write(), o SO guarda no cache em memória e responde que gravou. O disco só recebe quando o SO quiser. Uma queda nesse intervalo perde o que o banco achava que estava salvo]({{ site.baseurl }}/assets/images/posts/durabilidade/2-cache-do-so.svg)

O SO guarda os dados no seu próprio cache, em memória, responde "gravado" e leva para o disco quando achar melhor, às vezes segundos depois. Para a maioria dos programas isso é ótimo: fica tudo mais rápido. Para um banco, é um problema: o `COMMIT` pode responder OK com o WAL ainda na memória.

A solução é a chamada **`fsync()`**. Ela pede ao SO que leve para o disco tudo o que está pendente daquele arquivo e **só retorna quando terminar**. O banco chama `fsync()` no WAL antes de responder ao `COMMIT`.

Avance um passo de cada vez e compare o mesmo `COMMIT` sem e com `fsync`:

<div class="slides-frame"><iframe src="{{ site.baseurl }}/assets/slides/durabilidade/commit-e-queda.html" title="Passo a passo: um COMMIT sem e com fsync durante uma queda de energia" loading="lazy" allowfullscreen></iframe></div>
<p class="slides-hint">Clique no slide e use as setas (ou → no teclado) para avançar. <a href="{{ site.baseurl }}/assets/slides/durabilidade/commit-e-queda.html" target="_blank">Abrir em tela cheia</a></p>

O custo é que o `fsync()` é lento perto de uma gravação em memória. Em um SSD comum, cada chamada leva de dezenas de microssegundos a alguns milissegundos. Se cada `COMMIT` esperasse o seu próprio `fsync()`, o banco ficaria limitado a poucos milhares de transações por segundo.

### Group commit

Para diluir esse custo, os bancos fazem **group commit**: quando várias transações dão `COMMIT` quase ao mesmo tempo, os registros de todas vão para o WAL e um único `fsync()` confirma o grupo inteiro. Cada transação espera um pouco, mas o banco faz muito mais `COMMIT`s por segundo.

### O próprio disco também tem cache

Há mais uma camada: muitos discos têm uma memória interna e podem responder "gravado" antes de gravar de verdade. Discos de servidor costumam ter um capacitor ou bateria que dá tempo de esvaziar esse cache se a energia cair. Em discos de uso doméstico, nem sempre. É por isso que a documentação do PostgreSQL tem uma seção inteira sobre confiabilidade de hardware.

## Trocar durabilidade por velocidade

Durabilidade total tem um preço, e nem todo dado vale esse preço. Um log de acesso ou uma contagem de visualizações pode perder o último segundo numa queda rara sem prejuízo real. Por isso os bancos deixam você escolher.

### PostgreSQL: `synchronous_commit`

Com `synchronous_commit = off`, o `COMMIT` responde **antes** do `fsync()` do WAL. Um processo em segundo plano grava o WAL logo depois.

- Numa queda, as transações dos últimos instantes podem sumir. A documentação fala em até **3 vezes o `wal_writer_delay`**, que por padrão é 200 ms, ou seja, cerca de 600 ms.
- Os dados **nunca ficam corrompidos** nem pela metade. Uma transação perdida some inteira, como se nunca tivesse acontecido.

O melhor é que dá para escolher **por transação**. O saque continua com a garantia completa, e só o registro de acesso abre mão dela:

```go
func registrarAcesso(ctx context.Context, db *sql.DB, usuario, pagina string) error {
    tx, err := db.BeginTx(ctx, nil)
    if err != nil {
        return err
    }
    defer tx.Rollback()

    // só esta transação: o COMMIT não espera o fsync
    if _, err := tx.ExecContext(ctx, `SET LOCAL synchronous_commit = off`); err != nil {
        return err
    }
    _, err = tx.ExecContext(ctx,
        `INSERT INTO acessos (usuario, pagina, em) VALUES ($1, $2, now())`, usuario, pagina)
    if err != nil {
        return err
    }
    return tx.Commit()
}
```

O `SET LOCAL` vale só até o fim da transação. As outras conexões e transações seguem com o padrão, que é `on`.

Existe também a configuração `fsync = off`, que desliga o `fsync` de tudo. Ela é bem mais perigosa: uma queda pode deixar o banco **corrompido**. Só faz sentido em ambientes descartáveis, como um banco de testes.

### MySQL: `innodb_flush_log_at_trx_commit`

No MySQL (InnoDB), a escolha é feita por esta configuração:

- **`1` (padrão):** a cada `COMMIT`, grava o redo log e chama `fsync`. Totalmente durável.
- **`2`:** a cada `COMMIT`, grava o redo log no cache do SO, e o `fsync` acontece uma vez por segundo. Se só o MySQL cair, nada se perde, porque o SO continua de pé e leva os dados ao disco. Se o servidor inteiro cair, pode perder até cerca de 1 segundo.
- **`0`:** grava e chama `fsync` uma vez por segundo. Até uma queda só do MySQL pode perder o último segundo.

### Redis: snapshots e AOF

O Redis guarda tudo em memória, e a durabilidade é opcional. Ele oferece dois mecanismos, que podem ser usados juntos:

- **RDB (snapshot):** de tempos em tempos, o Redis grava uma foto completa dos dados em disco, em segundo plano. É compacto e rápido de carregar, mas uma queda perde tudo desde a última foto, o que pode ser minutos.
- **AOF (*append-only file*):** cada comando de escrita é anotado no fim de um arquivo, parecido com um WAL. O quanto ele é durável depende do `appendfsync`:
  - `always`: `fsync` a cada escrita. O mais seguro e o mais lento.
  - `everysec` (padrão): `fsync` uma vez por segundo. Perde no máximo cerca de 1 segundo.
  - `no`: deixa o SO decidir. O mais rápido e o que mais pode perder.

Isso faz do Redis um banco **eventualmente durável** nas configurações mais comuns: o que você gravou chega ao disco, só que não no instante do OK.

## Um disco não basta

Tudo isso protege contra queda de energia e travamento do servidor. Não protege contra **o disco quebrar** ou o servidor inteiro sumir. Para isso, a durabilidade precisa de mais de uma máquina:

- **Réplicas**, como as do artigo de [consistência]({{ site.baseurl }}/consistencia/). Com replicação síncrona, o `COMMIT` só responde quando a mudança está em dois servidores.
- **Backups**, de preferência com o WAL guardado também, para poder restaurar o banco até um momento exato.

## Vale a pena se preocupar?

Quedas são raras. Um servidor bem cuidado pode passar anos sem desligar de repente. Mas o banco que você usa vai rodar milhões de transações durante esses anos, e basta uma queda no momento errado para uma transferência confirmada desaparecer.

Os padrões dos bancos relacionais são duráveis por um motivo. Mude-os só quando souber exatamente o que pode perder, e de preferência só para os dados que aguentam a perda.

## Resumo

- Durabilidade: depois que o `COMMIT` responde OK, a mudança sobrevive a quedas.
- O banco grava no disco só o **WAL**, que é pequeno e sequencial. As tabelas são atualizadas depois, no **checkpoint**.
- Depois de uma queda, o banco relê o WAL e refaz o que tinha `COMMIT`.
- O sistema operacional guarda as gravações em cache. O **`fsync()`** força a ida ao disco, e o banco só responde ao `COMMIT` depois dele.
- O **group commit** divide o custo de um `fsync` entre várias transações.
- Dá para trocar um pouco de durabilidade por velocidade: `synchronous_commit` no PostgreSQL, `innodb_flush_log_at_trx_commit` no MySQL, `appendfsync` no Redis.
- Contra a perda do disco ou do servidor, só réplicas e backups.

Com isso, as quatro letras do ACID estão completas. Se quiser rever a série desde o começo, ela começa em [o que é uma transação]({{ site.baseurl }}/transacao/).
