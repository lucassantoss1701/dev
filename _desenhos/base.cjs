// Peças dos desenhos no estilo Excalidraw, usadas pelos arquivos desta pasta.
// Uso: node _desenhos/<arquivo>.cjs <rough.cjs.js> <virgil.woff2> assets/images/posts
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
let SUF = "";
const L = (pt, en) => (SUF ? en : pt);
const idioma = lang => { SUF = lang === "pt" ? "" : ".en"; };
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

module.exports = { BLUE, LIGHT, INK, MUTED, RED, LRED, GRAY, LGRAY, t, rect, line, arrow, box, tabela, cell, pagina, out, L, idioma };
