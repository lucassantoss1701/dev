// Desenhos da série "Banco de dados: índices na prática".
const { BLUE, INK, MUTED, RED, LRED, GRAY, t, rect, line, arrow, box, cell, out, L, idioma } = require("./base.cjs");

const CHEIO = { stroke: BLUE, fill: BLUE, fillStyle: "solid", roughness: 0.9 };
const VERM = { stroke: RED, fill: LRED, fillStyle: "hachure", hachureGap: 5, fillWeight: 0.8, roughness: 0.9 };
const VAZIO = { stroke: GRAY, roughness: 0.8 };
// fileira de páginas do heap; "lidas" recebe o estilo "cor"
function fila(x, y, n, lidas, cor, passo = 38) {
  let s = "";
  for (let i = 0; i < n; i++) s += rect(x + i * passo, y, passo - 9, 34, lidas.includes(i) ? cor : VAZIO);
  return s;
}
// fileira de bits
function bits(x, y, vals, passo = 44) {
  return vals.map((v, i) => cell(x + i * passo, y, passo - 6, 36, String(v), v ? "blue" : "plaingray", 17)).join("");
}

for (const lang of ["pt", "en"]) {
  idioma(lang);

  // ============ 1: EXPLAIN ============
  {
    let b = box(20, 30, 780, 50, [L("Seq Scan on pedidos (cost=0.00..63996.70 rows=2999970 width=57)", "Seq Scan on orders (cost=0.00..63996.70 rows=2999970 width=57)")], "plain", 19);
    const it = [
      [95, 110, "Seq Scan", L("como o banco", "how the database"), L("lê a tabela", "reads the table")],
      [335, 330, "0.00", L("custo até a", "cost until the"), L("primeira linha", "first row")],
      [425, 480, "63996.70", L("custo até a", "cost until the"), L("última linha", "last row")],
      [580, 625, "2999970", L("linhas que ele", "rows it expects"), L("espera devolver", "to return")],
      [720, 750, "57", L("bytes por", "bytes per"), L("linha", "row")],
    ];
    it.forEach(([xa, xt, tit, l1, l2]) => {
      b += arrow(xt, 145, xa, 88, BLUE);
      b += t(xt, 170, tit, 16, BLUE) + t(xt, 194, l1, 14) + t(xt, 214, l2, 14);
    });
    b += t(410, 262, L("O custo é uma nota que o banco dá para o plano. Não são milissegundos.",
      "The cost is a score the database gives the plan. It is not milliseconds."), 17, RED);
    out("explain", "1-anatomia", 820, 285, b);
  }
  {
    let b = "";
    const p = [
      ["Limit", L("entrega só 10", "hands back only 10"), 20],
      ["Gather Merge", L("junta os processos", "merges the processes"), 100],
      ["Sort", L("ordena por valor", "sorts by amount"), 180],
      ["Parallel Seq Scan", L("lê a tabela inteira", "reads the whole table"), 260],
    ];
    p.forEach(([a, c, y], i) => {
      b += box(110 + i * 50, y, 330, 54, [a, { t: c, s: 14, c: i === 3 ? "#fff" : MUTED }], i === 3 ? "solid" : "blue", 17);
      if (i) b += arrow(180 + i * 50, y - 3, 180 + i * 50 - 10, y - 22, BLUE);
    });
    b += arrow(690, 300, 690, 40, RED);
    b += t(675, 170, L("leia de", "read from"), 16, RED, "end") + t(675, 192, L("baixo para cima", "bottom to top"), 16, RED, "end");
    b += t(715, 305, L("1º", "1st"), 16, RED, "start") + t(715, 50, L("último", "last"), 16, RED, "start");
    b += t(410, 350, L("Cada passo recebe as linhas do passo que está dentro dele.", "Each step receives rows from the step nested inside it."), 16);
    out("explain", "2-arvore", 820, 375, b);
  }

  // ============ 2: tipos de scan ============
  {
    let b = "";
    b += t(20, 40, "Seq Scan", 18, RED, "start") + fila(190, 18, 16, [...Array(16).keys()], VERM);
    b += t(490, 80, L("ignora o índice e lê todas as páginas, em ordem", "ignores the index and reads every page, in order"), 15, RED);
    b += t(20, 160, "Index Scan", 18, BLUE, "start") + fila(190, 138, 16, [3, 9], CHEIO);
    b += t(490, 200, L("acha no índice e vai ao heap uma vez para cada linha", "finds it in the index and visits the heap once per row"), 15, BLUE);
    b += t(20, 280, "Bitmap Scan", 18, BLUE, "start") + fila(190, 258, 16, [1, 3, 4, 7, 9, 12, 14], CHEIO);
    b += t(490, 320, L("primeiro anota todas as páginas no índice,", "first it notes down every page from the index,"), 15, BLUE);
    b += t(490, 342, L("depois passa pelo heap uma única vez, em ordem", "then goes through the heap only once, in order"), 15, BLUE);
    out("tipos-de-scan", "1-tres-caminhos", 820, 365, b);
  }
  {
    let b = "";
    b += t(20, 62, L("página", "page"), 15, MUTED, "start");
    for (let i = 0; i < 12; i++) b += t(279 + i * 44, 62, String(i), 14, MUTED);
    b += t(20, 100, L("valor > 99000", "amount > 99000"), 16, INK, "start") + bits(260, 76, [0, 1, 0, 1, 1, 0, 0, 1, 0, 1, 0, 1]);
    b += t(20, 150, L("cliente_id < 500", "customer_id < 500"), 16, INK, "start") + bits(260, 126, [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0]);
    b += line(20, 176, 790, 176, { stroke: GRAY, strokeWidth: 1.5, roughness: 0.6 });
    b += t(20, 214, "BitmapAnd", 17, BLUE, "start") + bits(260, 190, [0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0]);
    b += t(410, 30, L("um bit por página: 1 = tem linha que interessa", "one bit per page: 1 = it has a row we want"), 16, MUTED);
    b += t(410, 265, L("Só as páginas 3 e 9 aparecem nos dois mapas. O banco lê as duas e pula o resto.",
      "Only pages 3 and 9 are in both maps. The database reads those two and skips the rest."), 16);
    out("tipos-de-scan", "2-bitmap-and", 820, 290, b);
  }
  {
    let b = "";
    b += t(410, 30, L("quantas linhas da tabela a consulta traz", "how many of the table's rows the query returns"), 16, MUTED);
    b += box(20, 60, 200, 60, ["Index Scan", { t: L("poucas linhas", "few rows"), s: 14, c: MUTED }], "blue", 17);
    b += box(235, 60, 350, 60, ["Bitmap Scan", { t: L("o meio do caminho", "the middle ground"), s: 14, c: MUTED }], "blue", 17);
    b += box(600, 60, 200, 60, ["Seq Scan", { t: L("quase tudo", "almost everything"), s: 14, c: MUTED }], "red", 17);
    b += arrow(20, 150, 800, 150, INK);
    b += t(20, 178, L("1 linha", "1 row"), 15, INK, "start") + t(800, 178, L("a tabela toda", "the whole table"), 15, INK, "end");
    b += t(410, 215, L("Os limites não são fixos: o banco calcula o custo de cada caminho a cada consulta.",
      "The boundaries are not fixed: the database works out the cost of each path for every query."), 16);
    out("tipos-de-scan", "3-escala", 820, 240, b);
  }

  // ============ 3: o banco ignora o índice ============
  {
    let b = "";
    b += t(205, 30, L("o que o índice guarda", "what the index holds"), 17, BLUE);
    [L("cliente41@…", "customer41@…"), L("cliente42@…", "customer42@…"), L("cliente43@…", "customer43@…")].forEach((s, i) => { b += cell(90, 50 + i * 46, 230, 38, s, i === 1 ? "solid" : "blue", 15); });
    b += t(610, 30, L("o que a consulta pede", "what the query asks for"), 17, BLUE);
    b += box(450, 50, 330, 44, [L("email = 'cliente42@…'", "email = 'customer42@…'")], "plain", 16);
    b += arrow(446, 78, 326, 112, BLUE);
    b += t(610, 118, L("o valor está lá: usa o índice", "the value is there: uses the index"), 15, BLUE);
    b += box(450, 145, 330, 44, [L("lower(email) = 'cliente42@…'", "lower(email) = 'customer42@…'")], "plainred", 16);
    b += t(610, 213, L("lower(email) não está em lugar nenhum:", "lower(email) is not stored anywhere:"), 15, RED);
    b += t(610, 235, L("calcula linha por linha, na tabela toda", "computed row by row, over the whole table"), 15, RED);
    out("indice-ignorado", "1-expressao", 820, 260, b);
  }
  {
    let b = "";
    const nomes = ["ana@", "bia@", "bruno@", "caio@", "carla@", "davi@", "lia@", "maria@"];
    const linha = (y, marc, kind) => nomes.map((n, i) => cell(20 + i * 98, y, 90, 38, n, marc.includes(i) ? kind : "plaingray", 14)).join("");
    b += t(20, 35, "LIKE 'b%'", 18, BLUE, "start") + linha(50, [1, 2], "solid");
    b += t(410, 118, L("quem começa com b está junto: o banco vai direto e para no fim do bloco",
      "everything starting with b sits together: jump there and stop at the end of the block"), 15, BLUE);
    b += t(20, 175, "LIKE '%a@'", 18, RED, "start") + linha(190, [0, 1, 4, 6, 7], "red");
    b += t(410, 258, L("quem termina com a@ está espalhado: a ordem alfabética não ajuda em nada",
      "everything ending in a@ is scattered: alphabetical order does not help at all"), 15, RED);
    out("indice-ignorado", "2-like", 820, 280, b);
  }

  // ============ 4: índice composto ============
  {
    let b = t(410, 28, L("índice em (cliente_id, valor): ordena por cliente e, dentro de cada cliente, por valor",
      "index on (customer_id, amount): sorted by customer and, within each customer, by amount"), 16, MUTED);
    const e = [[41, 500], [41, 7200], [42, 300], [42, 500], [42, 9100], [43, 120], [43, 500], [43, 8000]];
    const lin = (y, f, kind) => e.map((v, i) => cell(20 + i * 98, y, 90, 40, `${v[0]} | ${v[1]}`, f(v) ? kind : "plaingray", 14)).join("");
    b += t(20, 75, L("cliente_id = 42", "customer_id = 42"), 17, BLUE, "start") + lin(88, v => v[0] === 42, "solid");
    b += t(500, 75, L("um bloco só", "a single block"), 15, BLUE, "start");
    b += t(20, 175, L("cliente_id = 42 AND valor > 9000", "customer_id = 42 AND amount > 9000"), 17, BLUE, "start") + lin(188, v => v[0] === 42 && v[1] > 9000, "solid");
    b += t(500, 175, L("um pedaço do bloco", "a slice of the block"), 15, BLUE, "start");
    b += t(20, 275, L("valor = 500", "amount = 500"), 17, RED, "start") + lin(288, v => v[1] === 500, "red");
    b += t(500, 275, L("espalhado pelo índice inteiro", "scattered all over the index"), 15, RED, "start");
    out("indice-composto", "1-ordem", 820, 350, b);
  }
  {
    let b = "";
    b += t(200, 30, L("(cliente_id, valor)", "(customer_id, amount)"), 18, BLUE);
    b += t(200, 54, L("cliente_id = 42 AND valor > 90000", "customer_id = 42 AND amount > 90000"), 14, MUTED);
    b += box(50, 75, 300, 44, [L("vai até o cliente 42", "go to customer 42")], "blue", 15);
    b += arrow(200, 121, 200, 146, BLUE);
    b += box(50, 150, 300, 44, [L("lê só os valores acima de 90000", "read only amounts above 90000")], "blue", 15);
    b += box(100, 215, 200, 44, [L("10 páginas", "10 pages")], "solid", 17);
    b += line(410, 20, 410, 265, { stroke: GRAY, strokeWidth: 1.5, roughness: 0.6 });
    b += t(615, 30, L("(valor, cliente_id)", "(amount, customer_id)"), 18, RED);
    b += t(615, 54, L("cliente_id = 42 AND valor > 90000", "customer_id = 42 AND amount > 90000"), 14, MUTED);
    b += box(455, 75, 320, 44, [L("vai até o valor 90000", "go to amount 90000")], "red", 15);
    b += arrow(615, 121, 615, 146, RED);
    b += box(455, 150, 320, 44, [L("passa por todos, procurando o 42", "walk through all, looking for 42")], "red", 15);
    b += box(515, 215, 200, 44, [L("828 páginas", "828 pages")], "plainred", 17);
    out("indice-composto", "2-igualdade-primeiro", 820, 280, b);
  }

  // ============ 5: índice de cobertura ============
  {
    let b = "";
    b += t(20, 30, L("SELECT cliente_id, valor … WHERE cliente_id = 42", "SELECT customer_id, amount … WHERE customer_id = 42"), 17, INK, "start");
    b += t(20, 75, L("índice em (cliente_id)", "index on (customer_id)"), 16, RED, "start");
    b += cell(20, 88, 250, 44, "42 → (17,5)", "blue", 16);
    b += arrow(275, 110, 415, 110, RED) + t(345, 98, L("busca o valor", "fetch amount"), 14, RED);
    b += box(420, 80, 370, 60, [L("heap, página 17: a linha inteira", "heap, page 17: the whole row"), { t: L("42 | cliente42@… | entregue | 8100", "42 | customer42@… | delivered | 8100"), s: 14, c: MUTED }], "red", 15);
    b += t(20, 195, L("índice em (cliente_id) INCLUDE (valor)", "index on (customer_id) INCLUDE (amount)"), 16, BLUE, "start");
    b += cell(20, 208, 250, 44, L("42 → (17,5) + valor 8100", "42 → (17,5) + amount 8100"), "solid", 15);
    b += t(300, 236, L("a resposta já está aqui: o heap nem é visitado", "the answer is already here: no heap visit"), 16, BLUE, "start");
    out("indice-de-cobertura", "1-include", 820, 280, b);
  }
  {
    let b = "";
    b += t(20, 58, L("mapa de visibilidade", "visibility map"), 15, INK, "start");
    const v = [1, 1, 0, 1, 1, 0, 1, 1];
    b += bits(250, 34, v, 66);
    b += t(20, 132, L("páginas do heap", "heap pages"), 15, INK, "start");
    v.forEach((x, i) => { b += cell(250 + i * 66, 108, 60, 44, String(i), x ? "plaingray" : "red", 16); });
    [2, 5].forEach(i => { b += arrow(280 + i * 66, 74, 280 + i * 66, 102, RED); });
    b += t(410, 190, L("1: todo mundo pode ver todas as linhas da página. O índice basta.", "1: everyone can see every row on the page. The index is enough."), 15, BLUE);
    b += t(410, 216, L("0: a página mudou desde o último VACUUM. É preciso conferir no heap.", "0: the page changed since the last VACUUM. The heap must be checked."), 15, RED);
    out("indice-de-cobertura", "2-mapa-de-visibilidade", 820, 240, b);
  }

  // ============ 6: criar índice em produção ============
  {
    let b = "";
    b += t(20, 35, "CREATE INDEX", 18, RED, "start");
    b += box(150, 55, 480, 44, [L("construindo o índice", "building the index")], "red", 16);
    b += t(20, 135, "INSERT", 16, INK, "start");
    b += rect(230, 115, 400, 34, { stroke: RED, strokeLineDash: [8, 7] }) + t(430, 138, L("esperando a trava", "waiting for the lock"), 15, RED);
    b += box(636, 113, 90, 38, [L("grava", "writes")], "solid", 14);
    b += t(20, 210, "CREATE INDEX CONCURRENTLY", 18, BLUE, "start");
    b += box(150, 230, 600, 44, [L("construindo o índice, mais devagar", "building the index, more slowly")], "blue", 16);
    b += t(20, 310, "INSERT", 16, INK, "start");
    [230, 350, 470, 590].forEach(x => { b += box(x, 288, 90, 38, [L("grava", "writes")], "solid", 14); });
    b += arrow(150, 355, 790, 355, MUTED) + t(790, 380, L("tempo", "time"), 15, MUTED, "end");
    out("indice-em-producao", "1-trava", 820, 395, b);
  }
  {
    let b = "";
    const p = [
      [L("espera", "wait"), L("escritas abertas", "open writes"), "gray"],
      [L("1ª leitura", "1st scan"), L("monta o índice", "builds the index"), "blue"],
      [L("espera", "wait"), L("escritas abertas", "open writes"), "gray"],
      [L("2ª leitura", "2nd scan"), L("pega o que faltou", "picks up the rest"), "blue"],
      [L("espera", "wait"), L("fotos antigas", "old snapshots"), "gray"],
    ];
    p.forEach(([a, c, k], i) => {
      b += box(10 + i * 134, 40, 116, 66, [a, { t: c, s: 12, c: INK }], k, 15);
      b += arrow(127 + i * 134, 73, 142 + i * 134, 73, BLUE);
    });
    b += box(682, 40, 120, 66, [L("válido", "valid"), { t: L("pode ser usado", "ready to use"), s: 12, c: "#fff" }], "solid", 16);
    b += arrow(335, 112, 335, 160, RED);
    b += box(200, 165, 270, 50, [L("erro no meio: índice INVALID", "error midway: INVALID index")], "plainred", 15);
    b += t(490, 188, L("ocupa espaço, pesa nas escritas", "takes up space, slows down writes"), 15, RED, "start");
    b += t(490, 209, L("e não serve para consultas", "and is no use to queries"), 15, RED, "start");
    out("indice-em-producao", "2-etapas", 820, 240, b);
  }

  // ============ 7: bloom filter ============
  const fileira = (y, on, novo = []) => {
    let s = "";
    for (let i = 0; i < 16; i++) {
      s += cell(20 + i * 49, y, 43, 40, on.includes(i) ? "1" : "0", novo.includes(i) ? "solid" : (on.includes(i) ? "blue" : "plaingray"), 17);
      s += t(41 + i * 49, y + 60, String(i), 13, MUTED);
    }
    return s;
  };
  {
    let b = "";
    b += box(310, 15, 200, 42, [L("adicionar ana", "add ana")], "plain", 16);
    b += arrow(360, 60, 188, 92, BLUE) + arrow(460, 60, 531, 92, BLUE);
    b += fileira(98, [3, 10], [3, 10]);
    b += box(310, 190, 200, 42, [L("adicionar bruno", "add bruno")], "plain", 16);
    b += arrow(380, 235, 335, 267, BLUE) + arrow(460, 235, 531, 267, BLUE);
    b += fileira(273, [3, 6, 10], [6, 10]);
    b += t(410, 365, L("O bit 10 já estava ligado pela ana. Dois nomes podem dividir o mesmo bit.",
      "Bit 10 was already on because of ana. Two names can share the same bit."), 16);
    out("bloom-filter", "1-adicionar", 820, 390, b);
  }
  {
    let b = "";
    b += fileira(20, [3, 6, 10]);
    const c = [
      ["ana", "3, 10", L("os dois ligados", "both on"), L("talvez exista", "maybe there"), L("vai ao banco e acha", "goes to the database, finds it"), "blue", BLUE],
      ["carla", "3, 8", L("o 8 está desligado", "8 is off"), L("com certeza não existe", "definitely not there"), L("nem consulta o banco", "no database query at all"), "solid", BLUE],
      ["davi", "3, 6", L("os dois ligados", "both on"), L("talvez exista", "maybe there"), L("vai ao banco e não acha", "goes to the database, no match"), "red", RED],
    ];
    c.forEach(([n, bitsN, m, r, f, k, cor], i) => {
      const y = 115 + i * 62;
      b += t(30, y + 28, n, 18, INK, "start") + t(110, y + 28, `bits ${bitsN}`, 16, MUTED, "start");
      b += t(205, y + 28, m, 15, INK, "start");
      b += arrow(355, y + 23, 390, y + 23, cor);
      b += box(396, y, 190, 46, [r], k, 14);
      b += t(598, y + 28, f, 14, cor, "start");
    });
    b += t(410, 325, L("O davi é um falso positivo: os bits dele foram ligados por outros nomes.",
      "davi is a false positive: its bits were turned on by other names."), 16);
    out("bloom-filter", "2-consultar", 820, 350, b);
  }
}
