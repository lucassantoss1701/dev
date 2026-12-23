const rough = require(process.argv[2]);
const fs = require('fs');
const font = fs.readFileSync(process.argv[3]).toString('base64');
const OUT = process.argv[4]; // pasta assets/images/posts
const gen = rough.generator();
const BLUE = "#1e4fb8", LIGHT = "#a5c0f5", INK = "#1e1e1e", MUTED = "#6b6b6b", RED = "#e03131", LRED = "#ffc9c9", GRAY = "#adb5bd", LGRAY = "#e9ecef", GREEN = BLUE;
let seed = 7;
const P = d => gen.toPaths(d).map(p => `<path d="${p.d}" stroke="${p.stroke}" stroke-width="${p.strokeWidth}" fill="${p.fill || 'none'}" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
const o = e => Object.assign({ seed: seed++, roughness: 1.1, bowing: 1, strokeWidth: 2 }, e);
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function t(x, y, s, size = 18, fill = INK, anchor = "middle") {
  return `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${anchor}" font-family="Virgil, Segoe Print, cursive">${esc(s)}</text>`;
}
function rect(x, y, w, h, opt) { return P(gen.rectangle(x, y, w, h, o(opt))); }
function line(x1, y1, x2, y2, opt) { return P(gen.line(x1, y1, x2, y2, o(opt))); }
function arrow(x1, y1, x2, y2, c = BLUE, dash) {
  const a = Math.atan2(y2 - y1, x2 - x1), L = 14;
  const op = { stroke: c }; if (dash) op.strokeLineDash = [8, 7];
  return line(x1, y1, x2, y2, op) + line(x2, y2, x2 - L * Math.cos(a - 0.45), y2 - L * Math.sin(a - 0.45), { stroke: c }) + line(x2, y2, x2 - L * Math.cos(a + 0.45), y2 - L * Math.sin(a + 0.45), { stroke: c });
}
// caixa com até 3 linhas de texto. kind: blue | red | solid | plain | gray
function box(x, y, w, h, lines, kind = "blue", size = 18) {
  let b;
  if (kind === "blue") b = rect(x, y, w, h, { stroke: BLUE, fill: LIGHT, fillStyle: "hachure", hachureGap: 8, fillWeight: 1.1 });
  else if (kind === "red") b = rect(x, y, w, h, { stroke: RED, fill: LRED, fillStyle: "hachure", hachureGap: 8, fillWeight: 1.1 });
  else if (kind === "solid") b = rect(x, y, w, h, { stroke: BLUE, fill: BLUE, fillStyle: "solid" });
  else if (kind === "gray") b = rect(x, y, w, h, { stroke: GRAY, fill: LGRAY, fillStyle: "hachure", hachureGap: 9, fillWeight: 0.9 });
  else b = rect(x, y, w, h, { stroke: kind === "plainred" ? RED : (kind === "plaingray" ? GRAY : BLUE) });
  const ls = Array.isArray(lines) ? lines : [lines];
  const lh = size + 6, top = y + h / 2 - (ls.length - 1) * lh / 2 + size * 0.35;
  ls.forEach((l, i) => {
    let s = l, c = kind === "solid" ? "#fff" : INK, sz = size;
    if (typeof l === "object") { s = l.t; c = l.c || c; sz = l.s || sz; }
    b += t(x + w / 2, top + i * lh, s, sz, c);
  });
  return b;
}
function svg(w, h, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><defs><style>@font-face{font-family:Virgil;src:url(data:font/woff2;base64,${font}) format("woff2");}</style></defs><rect width="${w}" height="${h}" fill="#ffffff"/>${body}</svg>\n`;
}
// tabela simples: cols = [{t, w}], rows = [[cells]], marcadas = {"r,c": "red"}
function tabela(x, y, titulo, cols, rows, marc = {}) {
  let b = t(x, y - 14, titulo, 20, BLUE, "start");
  const rh = 40; let cx = x;
  const W = cols.reduce((s, c) => s + c.w, 0);
  b += rect(x, y, W, rh, { stroke: BLUE, fill: LIGHT, fillStyle: "hachure", hachureGap: 8, fillWeight: 1 });
  cols.forEach(c => { b += t(cx + c.w / 2, y + 26, c.t, 17); cx += c.w; });
  rows.forEach((r, i) => {
    const ry = y + rh * (i + 1); cx = x;
    r.forEach((v, j) => {
      const m = marc[`${i},${j}`];
      if (m === "red") b += rect(cx + 4, ry + 4, cols[j].w - 8, rh - 8, { stroke: RED, fill: LRED, fillStyle: "hachure", hachureGap: 6, fillWeight: 1, roughness: 0.9 });
      b += t(cx + cols[j].w / 2, ry + 26, v, 17, m === "red" ? RED : INK); cx += cols[j].w;
    });
  });
  b += rect(x, y + rh, W, rh * rows.length, { stroke: "#868e96", roughness: 0.8 });
  for (let i = 1; i < rows.length; i++) b += line(x, y + rh * (i + 1), x + W, y + rh * (i + 1), { stroke: "#ced4da", strokeWidth: 1, roughness: 0.6 });
  return b;
}
const W = fs.writeFileSync;

// Cada desenho sai em português (nome.svg) e em inglês (nome.en.svg).
const fsx = require('fs');
let L, SUF;
const out = (pasta, nome, w, h, b) => {
  fsx.mkdirSync(`${OUT}/${pasta}`, { recursive: true });
  W(`${OUT}/${pasta}/${nome}${SUF}.svg`, svg(w, h, b));
};
const cell = (x, y, w, h, s, kind = "plain", size = 15) => box(x, y, w, h, [s], kind, size);
function pagina(x, y, w, titulo, linhas, kinds = []) {
  // uma página com linhas empilhadas
  let b = t(x + w / 2, y - 10, titulo, 15, MUTED);
  b += rect(x, y, w, 16 + linhas.length * 44, { stroke: "#868e96", roughness: 0.8 });
  linhas.forEach((l, i) => { b += cell(x + 10, y + 10 + i * 44, w - 20, 36, l, kinds[i] || "blue", 14); });
  return b;
}

for (const lang of ["pt", "en"]) {
  L = (pt, en) => (lang === "pt" ? pt : en);
  SUF = lang === "pt" ? "" : ".en";

  // ============ ARTIGO 1: páginas, heap e índices ============
  {
    let b = t(20, 30, L("A tabela funcionarios no disco (o heap)", "The employees table on disk (the heap)"), 18, BLUE, "start");
    const xs = [20, 205, 390, 640];
    const nums = [0, 1, 2, 9345];
    xs.forEach((x, i) => {
      const p = nums[i];
      const rows = p === 9345 ? ["(9345,1)", "(9345,2)", "(9345,3)"] : [1, 2, 3].map(r => `(${p},${r})`);
      b += pagina(x, 75, 165, L(`página ${p}`, `page ${p}`), rows.map(r => `${r} ${L("linha", "row")}`));
    });
    b += t(600, 160, "…", 30, MUTED);
    b += t(410, 270, L("ctid = (página, posição dentro da página)", "ctid = (page, position inside the page)"), 16, MUTED);
    b += t(410, 310, L("Cada página tem 8 KB e guarda várias linhas. Com 1 milhão de linhas, são 9.346 páginas.",
      "Each page is 8 KB and holds several rows. With 1 million rows, that is 9,346 pages."), 17);
    out("paginas-e-indices", "1-paginas", 820, 340, b);
  }
  {
    let b = "";
    b += box(20, 60, 200, 70, [L("banco:", "database:"), L("quero a linha (1,2)", "I want row (1,2)")], "plain", 16);
    b += arrow(225, 85, 360, 85, BLUE);
    b += t(292, 72, L("1 I/O", "1 I/O"), 15, BLUE);
    b += box(365, 55, 120, 80, [L("disco", "disk")], "gray", 18);
    b += arrow(490, 110, 560, 160, BLUE);
    b += t(600, 30, L("o que volta para a memória:", "what comes back to memory:"), 15, MUTED);
    b += pagina(565, 60, 230, L("página 1 inteira", "the whole page 1"),
      [L("(1,1) veio junto", "(1,1) came along"), L("(1,2) a que você pediu", "(1,2) the one you asked for"), L("(1,3) veio junto", "(1,3) came along")],
      ["gray", "blue", "gray"]);
    b += t(410, 270, L("O disco entrega páginas inteiras, nunca uma linha só, e todas as colunas vêm junto.",
      "The disk hands back whole pages, never a single row, and every column comes along."), 17);
    out("paginas-e-indices", "2-io", 820, 300, b);
  }
  {
    let b = t(40, 35, L("índice em id (ordenado)", "index on id (sorted)"), 17, BLUE, "start");
    const ents = [["10", "(0,1)"], ["20", "(0,2)"], ["30", "(0,3)"], ["40", "(1,1)"], ["50", "(1,2)"], ["60", "(1,3)"], ["…", ""], ["9990", "(332,3)"]];
    ents.forEach((e, i) => {
      const k = e[0] === "40" ? "solid" : (e[0] === "…" ? "plaingray" : "blue");
      b += cell(40, 50 + i * 42, 230, 34, e[1] ? `id ${e[0]}  →  ${e[1]}` : "…", k, 15);
    });
    b += t(600, 35, L("heap (fora de ordem nenhuma)", "heap (in no particular order)"), 17, BLUE);
    const pages = [[0, ["id 10", "id 20", "id 30"]], [1, ["id 40", "id 50", "id 60"]], [2, ["id 70", "id 80", "id 90"]]];
    pages.forEach(([p, rs], i) => {
      const y = 60 + i * 110;
      b += t(440, y + 12, L(`página ${p}`, `page ${p}`), 14, MUTED, "end");
      b += rect(450, y - 8, 340, 56, { stroke: "#868e96", roughness: 0.8 });
      rs.forEach((r, j) => { b += cell(458 + j * 110, y, 102, 40, r, p === 1 && j === 0 ? "solid" : (p === 1 ? "gray" : "plaingray"), 14); });
    });
    b += arrow(275, 193, 452, 192, RED);
    b += t(360, 220, L("2. vai direto", "2. jump straight"), 14, RED);
    b += t(360, 240, L("para a página 1", "to page 1"), 14, RED);
    b += t(155, 410, L("1. acha o 40 no índice", "1. find 40 in the index"), 15, RED);
    b += t(410, 450, L("O índice guarda só a coluna indexada e onde cada linha mora. O resto está no heap.",
      "The index holds only the indexed column and where each row lives. The rest is in the heap."), 17);
    out("paginas-e-indices", "3-indice", 820, 480, b);
  }
  {
    let b = "";
    b += t(20, 40, L("sem índice", "without an index"), 18, RED, "start");
    for (let i = 0; i < 16; i++) b += rect(160 + i * 34, 20, 26, 30, { stroke: RED, fill: LRED, fillStyle: "hachure", hachureGap: 5, fillWeight: 0.8, roughness: 0.9 });
    b += t(720, 42, "…", 24, RED);
    b += t(410, 85, L("lê a tabela inteira: 9.346 páginas para achar 1 linha", "reads the whole table: 9,346 pages to find 1 row"), 16, RED);
    b += t(20, 160, L("com índice", "with an index"), 18, BLUE, "start");
    const tree = [[160, 140], [230, 140], [300, 140]];
    b += box(160, 130, 70, 34, [L("raiz", "root")], "blue", 13);
    b += arrow(232, 147, 262, 147, BLUE);
    b += box(266, 130, 80, 34, [L("galho", "branch")], "blue", 13);
    b += arrow(348, 147, 378, 147, BLUE);
    b += box(382, 130, 70, 34, [L("folha", "leaf")], "blue", 13);
    b += arrow(454, 147, 500, 147, BLUE);
    b += box(504, 128, 110, 38, [L("1 página", "1 heap"), L("do heap", "page")], "solid", 12);
    b += t(410, 205, L("desce a árvore do índice e lê uma página da tabela: 7 páginas no total", "walks down the index tree and reads one table page: 7 pages in total"), 16, BLUE);
    out("paginas-e-indices", "4-com-e-sem-indice", 820, 230, b);
  }

  // ============ ARTIGO 2: chave primária e índice secundário ============
  {
    let b = "";
    b += t(200, 30, L("Tabela heap + índice separado", "Heap table + separate index"), 17, BLUE);
    b += t(200, 52, "PostgreSQL", 14, MUTED);
    b += pagina(30, 90, 150, L("heap, página 0", "heap, page 0"), ["id 7", "id 1", "id 300"], ["gray", "gray", "gray"]);
    b += pagina(30, 260, 150, L("heap, página 1", "heap, page 1"), ["id 8", "id 2", "id 40"], ["gray", "gray", "gray"]);
    b += pagina(240, 90, 130, L("índice", "index"), ["1", "2", "7", "8", "40", "300"]);
    b += arrow(250, 135, 180, 162, BLUE);
    b += arrow(250, 179, 180, 330, BLUE);
    b += line(410, 40, 410, 430, { stroke: GRAY, strokeWidth: 1.5, roughness: 0.6 });
    b += t(615, 30, L("Tabela organizada pela chave", "Table organized by the key"), 17, BLUE);
    b += t(615, 52, L("MySQL (InnoDB), clustered index", "MySQL (InnoDB), clustered index"), 14, MUTED);
    b += box(545, 80, 140, 40, ["1   |   8"], "blue", 16);
    b += arrow(580, 122, 520, 160, BLUE);
    b += arrow(650, 122, 710, 160, BLUE);
    b += pagina(440, 180, 160, L("folha = linhas inteiras", "leaf = whole rows"), [L("id 1 + resto", "id 1 + rest"), L("id 2 + resto", "id 2 + rest"), L("id 7 + resto", "id 7 + rest")]);
    b += pagina(630, 180, 160, L("folha = linhas inteiras", "leaf = whole rows"), [L("id 8 + resto", "id 8 + rest"), L("id 40 + resto", "id 40 + rest"), L("id 300 + resto", "id 300 + rest")]);
    b += t(410, 470, L("À esquerda, as linhas ficam na ordem em que chegaram. À direita, a própria tabela é o índice.",
      "On the left, rows stay in the order they arrived. On the right, the table itself is the index."), 16);
    out("chave-primaria", "1-heap-e-clustered", 820, 500, b);
  }
  {
    let b = "";
    const pg = (x, y, n, hit, kind) => { let s = ""; for (let i = 0; i < n; i++) s += rect(x + i * 34, y, 26, 34, hit.includes(i) ? (kind === "red" ? { stroke: RED, fill: LRED, fillStyle: "hachure", hachureGap: 5, fillWeight: 0.8, roughness: 0.9 } : { stroke: BLUE, fill: BLUE, fillStyle: "solid", roughness: 0.9 }) : { stroke: GRAY, roughness: 0.8 }); return s; };
    b += t(20, 30, L("WHERE id BETWEEN 1000 AND 1999 (1.000 linhas)", "WHERE id BETWEEN 1000 AND 1999 (1,000 rows)"), 17, INK, "start");
    b += t(20, 85, L("linhas espalhadas", "scattered rows"), 16, RED, "start");
    b += pg(200, 62, 16, [0, 2, 3, 5, 8, 9, 11, 13, 15], "red");
    b += t(760, 85, "…", 24, RED);
    b += t(420, 125, L("cada linha está numa página diferente: 1.006 páginas lidas", "each row is on a different page: 1,006 pages read"), 15, RED);
    b += t(20, 185, L("depois do CLUSTER", "after CLUSTER"), 16, BLUE, "start");
    b += pg(200, 162, 16, [6, 7], "blue");
    b += t(420, 225, L("as 1.000 linhas estão juntas: 22 páginas lidas", "the 1,000 rows sit together: 22 pages read"), 15, BLUE);
    out("chave-primaria", "2-busca-por-faixa", 820, 250, b);
  }
  {
    let b = "";
    const leaf = (x, y, s, kind) => cell(x, y, 120, 40, s, kind, 14);
    b += t(20, 30, L("chave sequencial (1, 2, 3…)", "sequential key (1, 2, 3…)"), 17, BLUE, "start");
    ["1 … 300", "301 … 600", "601 … 900"].forEach((s, i) => { b += leaf(20 + i * 135, 50, s, "gray"); });
    b += leaf(425, 50, "901 … 1000", "blue");
    b += box(640, 50, 90, 40, ["1001"], "solid", 15);
    b += arrow(636, 70, 550, 70, BLUE);
    b += t(420, 120, L("toda chave nova vai para a última página, que já está na memória", "every new key goes to the last page, which is already in memory"), 15, BLUE);
    b += t(20, 180, L("UUID aleatório", "random UUID"), 17, RED, "start");
    ["07…", "3a…", "8c…", "c4…", "f1…"].forEach((s, i) => { b += leaf(20 + i * 135, 200, s, i === 1 || i === 3 ? "red" : "gray"); });
    b += box(160, 280, 100, 34, ["3f2d…"], "plainred", 14);
    b += box(520, 280, 100, 34, ["c9a1…"], "plainred", 14);
    b += arrow(210, 278, 220, 244, RED);
    b += arrow(570, 278, 500, 244, RED);
    b += t(420, 345, L("cada chave cai numa página diferente, e página cheia precisa ser dividida em duas", "each key lands on a different page, and a full page has to be split in two"), 15, RED);
    out("chave-primaria", "3-uuid", 820, 370, b);
  }
  {
    let b = "";
    b += t(205, 30, "PostgreSQL", 18, BLUE);
    b += box(20, 60, 170, 50, [L("índice em email", "index on email")], "blue", 15);
    b += box(20, 170, 170, 50, [L("índice em id", "index on id")], "blue", 15);
    b += box(260, 110, 130, 60, [L("heap", "heap"), "ctid (3,7)"], "solid", 15);
    b += arrow(192, 85, 258, 125, BLUE);
    b += arrow(192, 195, 258, 158, BLUE);
    b += t(205, 262, L("todo índice aponta", "every index points"), 15, MUTED);
    b += t(205, 284, L("direto para a linha", "straight to the row"), 15, MUTED);
    b += line(410, 20, 410, 295, { stroke: GRAY, strokeWidth: 1.5, roughness: 0.6 });
    b += t(615, 30, "MySQL (InnoDB)", 18, BLUE);
    b += box(430, 60, 160, 50, [L("índice em email", "index on email")], "blue", 15);
    b += t(510, 135, L("guarda a chave primária", "stores the primary key"), 13, MUTED);
    b += arrow(510, 112, 510, 165, BLUE);
    b += box(430, 170, 160, 60, [L("índice primário", "primary index"), L("= a tabela", "= the table")], "solid", 15);
    b += t(700, 190, L("2ª busca,", "2nd lookup,"), 14, RED);
    b += t(700, 210, L("agora pela chave", "now by the key"), 14, RED);
    b += t(615, 262, L("o índice secundário leva à chave,", "the secondary index leads to the key,"), 15, MUTED);
    b += t(615, 284, L("e a chave leva à linha", "and the key leads to the row"), 15, MUTED);
    out("chave-primaria", "4-indice-secundario", 820, 310, b);
  }

  // ============ ARTIGO 3: por linha e por coluna ============
  const NOME = L("nome", "name"), SAL = L("salario", "salary");
  {
    let b = "";
    b += tabela(230, 50, L("funcionarios", "employees"), [{ t: "id", w: 60 }, { t: NOME, w: 110 }, { t: L("cpf", "ssn"), w: 100 }, { t: SAL, w: 100 }],
      [["1", "Ana", "111", "5000"], ["2", "Bruno", "222", "4000"], ["3", "Carla", "333", "6000"]]);
    b += t(20, 260, L("por linha", "row store"), 18, BLUE, "start");
    b += box(150, 236, 320, 40, ["1 Ana 111 5000 | 2 Bruno 222 4000"], "blue", 14);
    b += box(480, 236, 200, 40, ["3 Carla 333 6000 | …"], "blue", 14);
    b += t(20, 345, L("por coluna", "column store"), 18, BLUE, "start");
    [["1 2 3 …", 150], ["Ana Bruno Carla …", 270], ["111 222 333 …", 450], ["5000 4000 6000 …", 600]].forEach(([s, x], i) => {
      b += box(x, 320, [110, 170, 140, 160][i], 40, [s], "blue", 14);
    });
    b += t(410, 410, L("Os mesmos dados. Muda só o que fica do lado de quê dentro de cada bloco.",
      "The same data. The only thing that changes is what sits next to what inside each block."), 16);
    out("linha-e-coluna", "1-linha-e-coluna", 820, 440, b);
  }
  {
    let b = "";
    b += t(20, 30, "SELECT sum(" + SAL + ") FROM " + L("funcionarios", "employees"), 17, INK, "start");
    b += t(20, 85, L("por linha", "row store"), 16, RED, "start");
    for (let i = 0; i < 3; i++) {
      const x = 150 + i * 215;
      b += cell(x, 65, 150, 34, "1 Ana 111", "gray", 13);
      b += cell(x + 150, 65, 55, 34, "5000", "solid", 13);
    }
    b += t(420, 130, L("lê as páginas inteiras e usa só uma coluna", "reads whole pages and uses only one column"), 15, RED);
    b += t(20, 195, L("por coluna", "column store"), 16, BLUE, "start");
    b += cell(150, 175, 110, 34, "1 2 3 …", "plaingray", 13);
    b += cell(270, 175, 150, 34, "Ana Bruno …", "plaingray", 13);
    b += cell(430, 175, 120, 34, "111 222 …", "plaingray", 13);
    b += cell(560, 175, 160, 34, "5000 4000 6000 …", "solid", 13);
    b += t(420, 240, L("lê só o bloco do salário; o resto nem sai do disco", "reads only the salary block; the rest never leaves the disk"), 15, BLUE);
    out("linha-e-coluna", "2-soma", 820, 265, b);
  }
  {
    let b = "";
    b += t(20, 30, "SELECT * FROM " + L("funcionarios", "employees") + " WHERE id = 2", 17, INK, "start");
    b += t(20, 85, L("por linha", "row store"), 16, BLUE, "start");
    b += cell(150, 65, 320, 34, "1 Ana 111 5000 | 2 Bruno 222 4000", "blue", 13);
    b += t(600, 87, L("1 leitura", "1 read"), 16, BLUE);
    b += t(20, 175, L("por coluna", "column store"), 16, RED, "start");
    const cols = [["1 2 3 …", 150, 110], ["Ana Bruno …", 270, 150], ["111 222 …", 430, 120], ["4000 …", 560, 120]];
    cols.forEach(([s, x, w]) => { b += cell(x, 155, w, 34, s, "red", 13); });
    b += t(420, 230, L("uma leitura por coluna, e a linha é remontada pedaço por pedaço: 4 leituras", "one read per column, and the row is rebuilt piece by piece: 4 reads"), 15, RED);
    out("linha-e-coluna", "3-select-estrela", 820, 255, b);
  }
}
console.log("ok");
