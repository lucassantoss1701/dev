---
layout: post
title: "Consistência: quando os dados e as leituras contam a mesma história"
date: 2026-12-22 10:00:00 -0300
image: assets/images/posts/consistencia/capa.jpg
serie: banco-de-dados-acid
parte: 4
author: eu
categories: [ Banco de dados ]
tags: [ consistência, acid, constraints, réplicas, consistência eventual ]
description: "Os dois sentidos de consistência em banco de dados: dados que não se contradizem, garantidos por constraints e transações, e leituras que enxergam o que acabou de ser gravado, mesmo com réplicas."
featured: false
toc: true
---

A [atomicidade]({{ site.baseurl }}/atomicidade/) garante que uma transação acontece inteira ou não acontece, e o [isolamento]({{ site.baseurl }}/isolamento/) controla o que uma transação enxerga das outras. A **consistência** é o objetivo que essas duas ajudam a alcançar: os dados no banco devem fazer sentido.

A palavra aparece em dois contextos diferentes, e vale separar desde o começo:

1. **Consistência dos dados:** o que está gravado não se contradiz. É o "C" do ACID.
2. **Consistência das leituras:** depois de gravar algo, quem lê enxerga o valor novo. Esse problema aparece quando o banco tem mais de uma cópia dos dados.

## Consistência dos dados

### Um exemplo: fotos e curtidas

Imagine uma rede social com duas tabelas. `fotos` guarda cada foto e quantas curtidas ela tem. `curtidas` guarda quem curtiu o quê, uma linha por curtida.

Guardar o total na própria foto é comum: mostrar "5 curtidas" na tela fica muito mais rápido do que contar as linhas de `curtidas` toda vez. O preço é que agora a mesma informação existe em **dois lugares**, e eles precisam concordar.

Veja um estado em que eles não concordam:

![A tabela fotos diz que a foto 1 tem 5 curtidas, mas a tabela curtidas só tem 2 linhas para ela. E existe uma curtida para a foto 4, que não existe mais]({{ site.baseurl }}/assets/images/posts/consistencia/1-fotos-e-curtidas.svg)

Há dois problemas aqui:

- a foto 1 diz que tem 5 curtidas, mas só existem 2;
- existe uma curtida na foto 4, que já foi apagada. É uma linha que aponta para algo que não existe, uma **linha órfã**.

Nenhum comando deu erro para chegar aqui. Cada `INSERT`, `UPDATE` e `DELETE` funcionou sozinho. Os dados ficaram **inconsistentes** porque ninguém garantiu as regras que ligam uma tabela à outra.

### Quem define o que é "consistente"

O banco não adivinha que `fotos.curtidas` deveria ser igual à contagem de linhas em `curtidas`. Quem conhece as regras do negócio é quem modela o banco, e é essa pessoa que precisa escrevê-las.

Existem dois lugares para isso: no próprio banco, com **constraints**, e na aplicação, usando **transações**.

### Regras no banco: constraints

Uma constraint é uma regra que o banco confere a cada gravação. Se o comando quebrar a regra, ele é recusado com erro, e nada é gravado.

```sql
CREATE TABLE fotos (
    id        BIGINT PRIMARY KEY,
    url       TEXT   NOT NULL,
    curtidas  INT    NOT NULL DEFAULT 0 CHECK (curtidas >= 0)
);

CREATE TABLE curtidas (
    usuario  TEXT   NOT NULL,
    foto_id  BIGINT NOT NULL REFERENCES fotos (id) ON DELETE CASCADE,
    PRIMARY KEY (usuario, foto_id)
);
```

Cada linha aí resolve um tipo de bagunça:

- **`PRIMARY KEY`** impede duas fotos com o mesmo id. Em `curtidas`, a chave `(usuario, foto_id)` impede que a mesma pessoa curta a mesma foto duas vezes.
- **`NOT NULL`** impede uma foto sem endereço.
- **`CHECK (curtidas >= 0)`** impede um contador negativo.
- **`REFERENCES fotos (id)`** é a **chave estrangeira**. Ela impede uma curtida em uma foto que não existe. É o que se chama de **integridade referencial**.
- **`ON DELETE CASCADE`** diz o que fazer quando a foto é apagada: apagar as curtidas dela junto. Sem isso, o `DELETE` da foto seria recusado enquanto ela tivesse curtidas.

Com essas duas tabelas, a curtida na foto 4 do desenho simplesmente não poderia existir.

### Regras na aplicação: transações

A regra "o contador é igual ao número de curtidas" não cabe em uma constraint simples. Ela depende de duas gravações acontecerem juntas: inserir a curtida e somar 1 no contador.

É aqui que a atomicidade e o isolamento entram:

```go
func curtir(ctx context.Context, db *sql.DB, usuario string, fotoID int64) error {
    tx, err := db.BeginTx(ctx, nil)
    if err != nil {
        return err
    }
    defer tx.Rollback()

    _, err = tx.ExecContext(ctx,
        `INSERT INTO curtidas (usuario, foto_id) VALUES ($1, $2)`, usuario, fotoID)
    if err != nil {
        var pgErr *pgconn.PgError
        if errors.As(err, &pgErr) && pgErr.Code == "23505" {
            return nil // já tinha curtido: não faz nada
        }
        return err
    }

    _, err = tx.ExecContext(ctx,
        `UPDATE fotos SET curtidas = curtidas + 1 WHERE id = $1`, fotoID)
    if err != nil {
        return err
    }
    return tx.Commit()
}
```

Três detalhes fazem esse código manter os dados consistentes:

- **As duas gravações estão na mesma transação.** Se o programa cair entre o `INSERT` e o `UPDATE`, a atomicidade desfaz o `INSERT`. Sem a transação, ficaria uma curtida a mais do que o contador mostra.
- **O `UPDATE` soma no próprio banco** (`curtidas = curtidas + 1`), em vez de ler o número, somar no Go e gravar. Ler e gravar separado é o caminho do [lost update]({{ site.baseurl }}/isolamento/#lost-update-atualização-perdida): duas curtidas ao mesmo tempo e uma delas se perde.
- **A curtida repetida vira um erro esperado.** O código `23505` é o erro de chave duplicada no PostgreSQL. Quem impede a curtida dupla é a constraint, e o código só decide o que fazer quando ela dispara.

### Dado corrompido não se conserta sozinho

Se uma inconsistência já está gravada, nada no banco vai corrigi-la com o tempo. O contador errado vai continuar mostrando 5 até que alguém conserte.

Por isso vale pôr a regra no lugar **antes** dos dados entrarem. Quando o estrago já aconteceu, o conserto é uma rotina que recalcula o valor a partir da fonte da verdade:

```sql
UPDATE fotos f
SET curtidas = (SELECT count(*) FROM curtidas c WHERE c.foto_id = f.id);
```

Em uma tabela grande, rode isso aos poucos, em lotes de ids, para não travar a tabela inteira de uma vez.

## Consistência das leituras

O segundo sentido da palavra não fala do que está gravado, e sim do que quem lê consegue **ver**. A regra esperada é simples: depois que um `COMMIT` responde OK, a próxima leitura deve trazer o valor novo.

Com um único servidor de banco, isso acontece naturalmente. O problema aparece quando há **réplicas**.

### Por que existem réplicas

Muitos sistemas leem muito mais do que gravam. Uma forma comum de aguentar a carga é ter um servidor **primário**, que recebe todas as gravações, e uma ou mais **réplicas**, que recebem uma cópia de tudo e atendem as leituras.

A cópia do primário para a réplica leva um tempo. Pode ser 1 milissegundo ou, num momento ruim, vários segundos. E nesse intervalo acontece isto:

![O programa grava 400 no primário e logo depois lê da réplica, que ainda mostra 500]({{ site.baseurl }}/assets/images/posts/consistencia/2-replica-atrasada.svg)

Os dados estão certos. O primário tem 400, e a réplica também vai ter daqui a pouco. Só que a leitura foi feita **cedo demais** e trouxe o valor velho. Avance um passo de cada vez:

<div class="slides-frame"><iframe src="{{ site.baseurl }}/assets/slides/consistencia/replica-atrasada.html" title="Passo a passo: ler da réplica logo depois de gravar" loading="lazy" allowfullscreen></iframe></div>
<p class="slides-hint">Clique no slide e use as setas (ou → no teclado) para avançar. <a href="{{ site.baseurl }}/assets/slides/consistencia/replica-atrasada.html" target="_blank">Abrir em tela cheia</a></p>

### Consistência eventual

Esse comportamento tem nome: **consistência eventual**. Se as gravações pararem, em algum momento todas as cópias vão mostrar o mesmo valor. Não há garantia de quando.

Para muita coisa, isso é aceitável. Se o contador de curtidas de outra pessoa aparecer com 1 segundo de atraso, ninguém percebe. Já para o saldo que você acabou de movimentar, ver o valor antigo assusta e pode levar a decisões erradas.

Repare que consistência eventual só vale para **leituras atrasadas**. Ela não ajuda em nada com os dados inconsistentes da primeira parte: um contador gravado errado vai chegar errado em todas as réplicas.

### Replicação síncrona e assíncrona

O atraso depende de como o primário manda as mudanças para a réplica:

![Na replicação síncrona, o COMMIT só responde depois que a réplica confirma. Na assíncrona, o COMMIT responde na hora e a réplica recebe depois]({{ site.baseurl }}/assets/images/posts/consistencia/3-sincrona-assincrona.svg)

- **Síncrona:** o `COMMIT` só responde depois que a réplica confirma que recebeu. Ler da réplica é seguro, mas cada gravação fica mais lenta, e se a réplica cair o primário fica esperando.
- **Assíncrona:** o `COMMIT` responde assim que o primário gravou, e a réplica recebe depois. É rápido, mas a leitura na réplica pode vir velha.

A maioria dos bancos usa replicação assíncrona por padrão. No PostgreSQL, a síncrona é ligada pela configuração `synchronous_standby_names`.

Mesmo na síncrona, há um detalhe: no PostgreSQL, por padrão (`synchronous_commit = on`), o primário espera a réplica **gravar** a mudança em disco, mas não espera ela **aplicar**. Para garantir que uma leitura na réplica já veja o valor novo, a configuração precisa ser `remote_apply`, que é a mais lenta.

### Como ler o que você acabou de gravar

A solução mais usada é simples: **leia do primário logo depois de gravar**. O resto das leituras continua indo para as réplicas.

```go
type Banco struct {
    Primario *sql.DB
    Replica  *sql.DB
}

func (b *Banco) Sacar(ctx context.Context, conta string, valor int) (int, error) {
    var saldo int
    err := b.Primario.QueryRowContext(ctx,
        `UPDATE contas SET saldo = saldo - $1 WHERE titular = $2 RETURNING saldo`,
        valor, conta).Scan(&saldo)
    return saldo, err // o saldo novo vem do primário, na mesma resposta
}

func (b *Banco) Extrato(ctx context.Context, conta string) (*sql.Rows, error) {
    // uma tela que tolera alguns segundos de atraso pode ler da réplica
    return b.Replica.QueryContext(ctx,
        `SELECT data, valor FROM movimentos WHERE titular = $1 ORDER BY data DESC`, conta)
}
```

O `RETURNING` devolve o saldo já atualizado na resposta do próprio `UPDATE`, sem uma segunda consulta. Quando a próxima tela também precisa do valor novo, uma estratégia comum é marcar o usuário por alguns segundos depois de uma gravação e mandar as leituras dele para o primário nesse período.

Esse problema não é exclusivo de bancos relacionais. MongoDB, Cassandra, DynamoDB e outros bancos NoSQL também replicam, e todos oferecem algum jeito de escolher entre ler rápido de qualquer cópia ou ler o valor mais recente.

## O "C" do ACID e o "C" do CAP

Se você já ouviu falar do **teorema CAP**, ele também tem um "C" de consistência. Os dois não são a mesma coisa.

- O **C do ACID** é a consistência dos dados: as regras do negócio continuam valendo depois de cada transação.
- O **C do CAP** está mais perto da consistência das leituras: todas as cópias respondem como se fossem uma só, sempre com o valor mais recente.

Quando alguém disser que um banco "não é consistente", vale perguntar de qual dos dois está falando.

## Resumo

- Consistência tem dois sentidos: dados que não se contradizem e leituras que enxergam o que já foi gravado.
- Quem define o que é consistente é quem modela o banco. O banco só garante as regras que foram escritas.
- Constraints (`PRIMARY KEY`, `NOT NULL`, `CHECK`, `UNIQUE`, chave estrangeira) barram dados inválidos na entrada.
- Regras que envolvem mais de uma gravação dependem de transações: a atomicidade evita metade feita, e o isolamento evita uma gravação passar por cima da outra.
- Dado gravado errado não se corrige sozinho. É preciso uma rotina de conserto.
- Réplicas assíncronas podem devolver valores velhos por um tempo. Isso é consistência eventual.
- Para ler o que você acabou de gravar, leia do primário.

No próximo e último artigo da série, a [durabilidade]({{ site.baseurl }}/durabilidade/): o que garante que um `COMMIT` confirmado continua lá depois que a energia acaba.
