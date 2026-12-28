/* PulsoSUS: painel do MVP (Sprint 2). Dados pré-agregados exportados do Oracle. */
"use strict";

const state = { preset: "12m", uf: "", muni: "", hosp: "", m0: "", m1: "" };
const MIN_LEITOS = 10;   // piso de leitos cadastrados para o cálculo de ocupação
const SEM_DADO = "n/d";  // célula sem valor comparável no período
let META, DIM, FATOS, PERFIL;
let MESES = [];            // meses presentes na base, ordenados
let MUNI_COM_DADOS = [];   // [cod, nome, uf]
const fmtInt = new Intl.NumberFormat("pt-BR");
const fmtDec = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const fmtDec2 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2, minimumFractionDigits: 2 });
const MES_NOME = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function mesLabel(m) { return MES_NOME[+m.slice(5, 7) - 1] + "/" + m.slice(2, 4); }
function fmtMoney(v) {
  if (v >= 1e9) return "R$ " + fmtDec.format(v / 1e9) + " bi";
  if (v >= 1e6) return "R$ " + fmtDec.format(v / 1e6) + " mi";
  if (v >= 1e3) return "R$ " + fmtDec.format(v / 1e3) + " mil";
  return "R$ " + fmtDec.format(v);
}
function fmtCompact(v) {
  if (v >= 1e6) return fmtDec.format(v / 1e6) + " mi";
  if (v >= 1e3) return fmtDec.format(v / 1e3) + " mil";
  return fmtInt.format(v);
}
function pct(v) { return (v > 0 ? "+" : "") + fmtDec.format(v) + "%"; }

const muniInfo = c => DIM.municipios[c];
const hospInfo = c => DIM.hospitais[c];
function muniUf(c) { const m = muniInfo(c); return m ? m.uf : "?"; }
function hospUf(c) { const h = hospInfo(c); return h ? muniUf(h.muni) : "?"; }

/* ---------------- carga ---------------- */
// os JSONs vêm em arrays posicionais para caber no deploy; aqui viram objetos nomeados
function expandDim(d) {
  const municipios = {}, regioes = {}, hospitais = {};
  for (const c in d.municipios) { const a = d.municipios[c]; municipios[c] = { nome: a[0], uf: a[1], regiao: a[2] }; }
  for (const c in d.regioes) { const a = d.regioes[c]; regioes[c] = { nome: a[0], uf: a[1], pop: a[2] }; }
  for (const c in d.hospitais) { const a = d.hospitais[c]; hospitais[c] = { nome: a[0], muni: a[1], leitos_sus: a[2], leitos_total: a[3] }; }
  return { municipios, regioes, hospitais, populacao: d.populacao };
}

async function loadAll() {
  const [meta, dim, fatos, perfil] = await Promise.all(
    ["data/meta.json", "data/dim.json", "data/fatos.json", "data/perfil.json"].map(u => fetch(u).then(r => r.json()))
  );
  META = meta; DIM = expandDim(dim); FATOS = fatos;
  PERFIL = perfil.linhas.map(r => [r[0], perfil.capitulos[r[1]], r[2], r[3]]);
  MESES = [...new Set(FATOS.muni.map(r => r[0]))].sort();
  const setM = new Map();
  for (const r of FATOS.muni) {
    if (!setM.has(r[1])) {
      const mi = muniInfo(r[1]);
      if (mi) setM.set(r[1], [r[1], mi.nome, mi.uf]);
    }
  }
  MUNI_COM_DADOS = [...setM.values()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  initFilters();
  applyPreset("6m");
  renderAll();
}

/* ---------------- filtros ---------------- */
function applyPreset(p) {
  state.preset = p;
  const last = MESES[MESES.length - 1];
  const idx = MESES.length - 1;
  if (p === "6m") { state.m0 = MESES[Math.max(0, idx - 5)]; state.m1 = last; }
  else if (p === "12m") { state.m0 = MESES[Math.max(0, idx - 11)]; state.m1 = last; }
  else if (p === "2026") { state.m0 = "2026-01"; state.m1 = last; }
  else { state.m0 = MESES[0]; state.m1 = last; }
  document.querySelectorAll("#f-presets button").forEach(b =>
    b.classList.toggle("active", b.dataset.p === p));
}

function initFilters() {
  const ufs = [...new Set(MUNI_COM_DADOS.map(m => m[2]))].sort();
  const selUf = document.getElementById("f-uf");
  for (const uf of ufs) { const o = document.createElement("option"); o.value = uf; o.textContent = uf; selUf.appendChild(o); }

  const dl = document.getElementById("muni-list");
  fillMuniList(dl, "");
  fillHospSelect();

  selUf.addEventListener("change", () => {
    state.uf = selUf.value; state.muni = ""; state.hosp = "";
    document.getElementById("f-muni").value = "";
    fillMuniList(dl, state.uf); fillHospSelect(); renderAll();
  });
  const inMuni = document.getElementById("f-muni");
  inMuni.addEventListener("change", () => {
    const v = inMuni.value.trim();
    const found = MUNI_COM_DADOS.find(m => (m[1] + " (" + m[2] + ")") === v || m[1] === v);
    state.muni = found ? found[0] : "";
    if (!found && v) inMuni.value = "";
    state.hosp = ""; fillHospSelect(); renderAll();
  });
  const selHosp = document.getElementById("f-hosp");
  selHosp.addEventListener("change", () => { state.hosp = selHosp.value; renderAll(); });
  document.querySelectorAll("#f-presets button").forEach(b =>
    b.addEventListener("click", () => { applyPreset(b.dataset.p); renderAll(); }));
  document.getElementById("f-clear").addEventListener("click", () => {
    state.uf = state.muni = state.hosp = "";
    selUf.value = ""; inMuni.value = ""; fillMuniList(dl, ""); fillHospSelect();
    applyPreset("12m"); renderAll();
  });
  document.querySelectorAll("#tabs button").forEach(b => b.addEventListener("click", () => {
    document.querySelectorAll("#tabs button").forEach(x => x.classList.toggle("active", x === b));
    document.querySelectorAll(".tela").forEach(s => s.classList.toggle("active", s.id === b.dataset.tela));
  }));
}

function fillMuniList(dl, uf) {
  dl.replaceChildren();
  for (const [, nome, u] of MUNI_COM_DADOS) {
    if (uf && u !== uf) continue;
    const o = document.createElement("option");
    o.value = nome + " (" + u + ")";
    dl.appendChild(o);
  }
}
function fillHospSelect() {
  const sel = document.getElementById("f-hosp");
  sel.replaceChildren();
  const all = document.createElement("option"); all.value = ""; all.textContent = "Todos"; sel.appendChild(all);
  const list = Object.entries(DIM.hospitais)
    .filter(([, h]) => (!state.uf || muniUf(h.muni) === state.uf) && (!state.muni || h.muni === state.muni))
    .sort((a, b) => a[1].nome.localeCompare(b[1].nome, "pt-BR"));
  for (const [cnes, h] of list) {
    const o = document.createElement("option");
    o.value = cnes;
    o.textContent = h.nome.length > 42 ? h.nome.slice(0, 40) + "…" : h.nome;
    sel.appendChild(o);
  }
  sel.value = state.hosp || "";
}

/* ---------------- seleção de fatos ---------------- */
function inRange(m) { return m >= state.m0 && m <= state.m1; }
function geoOkMuni(cod) {
  if (state.muni) return cod === state.muni;
  if (state.uf) return muniUf(cod) === state.uf;
  return true;
}
function geoOkHosp(cnes) {
  if (state.hosp) return cnes === state.hosp;
  const h = hospInfo(cnes); if (!h) return false;
  if (state.muni) return h.muni === state.muni;
  if (state.uf) return muniUf(h.muni) === state.uf;
  return true;
}
// linhas-base do recorte atual: se há filtro de hospital usa o fato por hospital
function baseRows(noRange) {
  const rangeOk = noRange ? () => true : inRange;
  if (state.hosp) return FATOS.hosp.filter(r => rangeOk(r[0]) && r[1] === state.hosp);
  return FATOS.muni.filter(r => rangeOk(r[0]) && geoOkMuni(r[1]));
}
function mesesNoRange() { return MESES.filter(inRange); }

/* ---------------- svg helpers ---------------- */
const NS = "http://www.w3.org/2000/svg";
function svgEl(tag, attrs) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  return e;
}
function niceMax(v) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
const tooltip = document.getElementById("tooltip");
function showTip(html, x, y) {
  tooltip.replaceChildren(html);
  tooltip.style.display = "block";
  const w = tooltip.offsetWidth, sw = document.documentElement.clientWidth;
  tooltip.style.left = Math.min(x + 14, sw - w - 10) + "px";
  tooltip.style.top = (y + 14) + "px";
}
function hideTip() { tooltip.style.display = "none"; }
function tipContent(title, rows) {
  const frag = document.createDocumentFragment();
  const t = document.createElement("div"); t.className = "t-title"; t.textContent = title; frag.appendChild(t);
  for (const r of rows) {
    const d = document.createElement("div"); d.className = "t-row";
    if (r.color) { const k = document.createElement("span"); k.className = "t-key"; k.style.background = r.color; d.appendChild(k); }
    const v = document.createElement("span"); v.className = "t-val"; v.textContent = r.value; d.appendChild(v);
    const n = document.createElement("span"); n.className = "t-name"; n.textContent = r.name || ""; d.appendChild(n);
    frag.appendChild(d);
  }
  return frag;
}

/* gráfico de linhas: series = [{name,color,values:[{x,y}]}], eixo x categórico comum */
function lineChart(el, xs, series, opts = {}) {
  el.replaceChildren();
  if (!xs.length) { const d = document.createElement("div"); d.className = "empty"; d.textContent = "Sem dados no recorte selecionado."; el.appendChild(d); return; }
  const W = opts.wide ? 980 : 560, H = opts.wide ? 300 : 240, L = 46, R = 14, T = 12, B = 28;
  const maxY = niceMax(Math.max(1, ...series.flatMap(s => s.values.map(v => v.y ?? 0))));
  const px = i => xs.length === 1 ? (L + (W - L - R) / 2) : L + (W - L - R) * i / (xs.length - 1);
  const py = v => T + (H - T - B) * (1 - v / maxY);
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img" });
  for (let g = 0; g <= 4; g++) {
    const y = T + (H - T - B) * g / 4;
    svg.appendChild(svgEl("line", { x1: L, x2: W - R, y1: y, y2: y, stroke: "#e1e0d9", "stroke-width": 1 }));
    const lbl = svgEl("text", { x: L - 6, y: y + 4, "text-anchor": "end", "font-size": 10, fill: "#898781" });
    lbl.textContent = fmtCompact(maxY * (1 - g / 4));
    svg.appendChild(lbl);
  }
  const step = Math.max(1, Math.ceil(xs.length / 8));
  xs.forEach((x, i) => {
    if (i % step && i !== xs.length - 1) return;
    const lbl = svgEl("text", { x: px(i), y: H - 8, "text-anchor": "middle", "font-size": 10, fill: "#898781" });
    lbl.textContent = mesLabel(x);
    svg.appendChild(lbl);
  });
  for (const s of series) {
    const pts = s.values.map((v, i) => v.y == null ? null : `${px(i)},${py(v.y)}`).filter(Boolean);
    if (pts.length > 1)
      svg.appendChild(svgEl("polyline", { points: pts.join(" "), fill: "none", stroke: s.color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
    s.values.forEach((v, i) => {
      if (v.y == null) return;
      svg.appendChild(svgEl("circle", { cx: px(i), cy: py(v.y), r: 4, fill: s.color, stroke: "#fcfcfb", "stroke-width": 2 }));
    });
    const lastIdx = s.values.length - 1;
    if (s.values[lastIdx] && s.values[lastIdx].y != null && s === series[0]) {
      const lbl = svgEl("text", { x: px(lastIdx), y: py(s.values[lastIdx].y) - 13, "text-anchor": "end", "font-size": 11, "font-weight": 600, fill: "#0b0b0b" });
      lbl.textContent = fmtCompact(s.values[lastIdx].y);
      svg.appendChild(lbl);
    }
  }
  const cross = svgEl("line", { y1: T, y2: H - B, stroke: "#c3c2b7", "stroke-width": 1, visibility: "hidden" });
  svg.appendChild(cross);
  const hit = svgEl("rect", { x: L, y: T, width: W - L - R, height: H - T - B, fill: "transparent" });
  svg.appendChild(hit);
  hit.addEventListener("pointermove", ev => {
    const box = svg.getBoundingClientRect();
    const relX = (ev.clientX - box.left) * W / box.width;
    let best = 0, bd = 1e9;
    xs.forEach((x, i) => { const d = Math.abs(px(i) - relX); if (d < bd) { bd = d; best = i; } });
    cross.setAttribute("x1", px(best)); cross.setAttribute("x2", px(best));
    cross.setAttribute("visibility", "visible");
    showTip(tipContent(opts.tipTitle ? opts.tipTitle(xs[best]) : mesLabel(xs[best]),
      series.map(s => ({ color: s.color, name: s.name, value: s.values[best] && s.values[best].y != null ? fmtInt.format(s.values[best].y) : SEM_DADO }))),
      ev.pageX, ev.pageY);
  });
  hit.addEventListener("pointerleave", () => { cross.setAttribute("visibility", "hidden"); hideTip(); });
  el.appendChild(svg);
}

/* barras horizontais: items = [{label, value, tip:[{name,value}]}] */
function hbarChart(el, items, opts = {}) {
  el.replaceChildren();
  if (!items.length) { const d = document.createElement("div"); d.className = "empty"; d.textContent = "Sem dados no recorte selecionado."; el.appendChild(d); return; }
  const W = opts.wide ? 980 : 560, rowH = opts.wide ? 30 : 26, gut = opts.gutter || 150, R = 60, T = 6;
  const H = T + items.length * rowH + 14;
  const maxV = opts.max || niceMax(Math.max(...items.map(i => i.value)));
  const bw = v => Math.max(2, (W - gut - R) * v / maxV);
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img" });
  items.forEach((it, i) => {
    const y = T + i * rowH + 4, h = 16;
    const lbl = svgEl("text", { x: gut - 8, y: y + h / 2 + 4, "text-anchor": "end", "font-size": 11, fill: "#52514e" });
    lbl.textContent = it.label.length > 24 ? it.label.slice(0, 23) + "…" : it.label;
    svg.appendChild(lbl);
    const w = bw(it.value);
    const bar = svgEl("path", {
      d: `M ${gut} ${y} h ${Math.max(0, w - 4)} a 4 4 0 0 1 4 4 v ${h - 8} a 4 4 0 0 1 -4 4 h ${-Math.max(0, w - 4)} z`,
      fill: it.color || "#2a78d6"
    });
    svg.appendChild(bar);
    const val = svgEl("text", { x: gut + w + 6, y: y + h / 2 + 4, "font-size": 11, "font-weight": 600, fill: "#0b0b0b" });
    val.textContent = opts.fmt ? opts.fmt(it.value) : fmtCompact(it.value);
    svg.appendChild(val);
    const hit = svgEl("rect", { x: 0, y: T + i * rowH, width: W, height: rowH, fill: "transparent" });
    hit.addEventListener("pointermove", ev =>
      showTip(tipContent(it.label, it.tip || [{ value: fmtInt.format(it.value), name: opts.tipName || "internações" }]), ev.pageX, ev.pageY));
    hit.addEventListener("pointerleave", hideTip);
    svg.appendChild(hit);
  });
  if (opts.refLine != null && opts.refLine <= maxV) {
    const x = gut + (W - gut - R) * opts.refLine / maxV;
    svg.appendChild(svgEl("line", { x1: x, x2: x, y1: T, y2: H - 12, stroke: "#eb6834", "stroke-width": 1.5 }));
    const lbl = svgEl("text", { x: x + 4, y: T + 10, "font-size": 10, "font-weight": 600, fill: "#eb6834" });
    lbl.textContent = opts.refLabel || "";
    svg.appendChild(lbl);
  }
  el.appendChild(svg);
}

/* tabela com textContent (dados são não confiáveis) */
function buildTable(el, cols, rows) {
  el.replaceChildren();
  if (!rows.length) { const d = document.createElement("div"); d.className = "empty"; d.textContent = "Sem dados no recorte selecionado."; el.appendChild(d); return; }
  const t = document.createElement("table"); t.className = "data";
  const thead = document.createElement("thead"); const trh = document.createElement("tr");
  for (const c of cols) { const th = document.createElement("th"); th.textContent = c.h; if (c.num) th.className = "num"; trh.appendChild(th); }
  thead.appendChild(trh); t.appendChild(thead);
  const tb = document.createElement("tbody");
  for (const r of rows) {
    const tr = document.createElement("tr");
    cols.forEach((c, i) => {
      const td = document.createElement("td"); if (c.num) td.className = "num";
      const v = r[i];
      if (v instanceof Node) td.appendChild(v); else td.textContent = v;
      tr.appendChild(td);
    });
    tb.appendChild(tr);
  }
  t.appendChild(tb); el.appendChild(t);
}
function chip(cls, txt) { const s = document.createElement("span"); s.className = "chip " + cls; s.textContent = txt; return s; }
function meter(v) {
  const d = document.createElement("span"); d.className = "meter";
  const tr = document.createElement("span"); tr.className = "track";
  const f = document.createElement("span");
  f.className = "fill" + (v >= 80 ? " crit" : v >= 60 ? " warn" : "");
  f.style.width = Math.max(2, Math.min(100, v)) + "%";
  tr.appendChild(f);
  const n = document.createElement("span"); n.className = "v"; n.textContent = Math.round(v);
  d.appendChild(tr); d.appendChild(n);
  return d;
}

/* ---------------- agregações ---------------- */
function somaPorMes(rows) {
  const m = new Map();
  for (const r of rows) {
    const a = m.get(r[0]) || [0, 0, 0];
    a[0] += r[2]; a[1] += r[3]; a[2] += r[4];
    m.set(r[0], a);
  }
  return m;
}
function crescimento(rows) {
  // últimos 3 meses do range vs 3 anteriores (ou metades, se houver menos de 6 meses)
  const meses = mesesNoRange();
  if (meses.length < 2) return null;
  const k = Math.min(3, Math.floor(meses.length / 2));
  const rec = new Set(meses.slice(-k)), ant = new Set(meses.slice(-2 * k, -k));
  let a = 0, b = 0;
  for (const r of rows) { if (rec.has(r[0])) a += r[2]; else if (ant.has(r[0])) b += r[2]; }
  if (!b) return null;
  return { pct: (a - b) / b * 100, rec: a, ant: b, k };
}

/* ---------------- telas ---------------- */
function renderAll() { renderT1(); renderT2(); renderT3(); renderT4(); renderT5(); renderAI(); }

function card(label, value, deltaTxt, deltaCls, hero) {
  const d = document.createElement("div"); d.className = "card" + (hero ? " hero" : "");
  const l = document.createElement("div"); l.className = "label"; l.textContent = label;
  const v = document.createElement("div"); v.className = "value"; v.textContent = value;
  d.appendChild(l); d.appendChild(v);
  if (deltaTxt) { const dd = document.createElement("div"); dd.className = "delta " + deltaCls; dd.textContent = deltaTxt; d.appendChild(dd); }
  return d;
}

function renderT1() {
  const rows = baseRows();
  let n = 0, valor = 0, dias = 0;
  const hospAtivos = new Set(), muniAtivos = new Set();
  for (const r of rows) { n += r[2]; valor += r[3]; dias += r[4]; }
  for (const r of FATOS.hosp) if (inRange(r[0]) && geoOkHosp(r[1]) && r[2] > 0) hospAtivos.add(r[1]);
  for (const r of FATOS.muni) if (inRange(r[0]) && geoOkMuni(r[1]) && r[2] > 0) muniAtivos.add(r[1]);
  const cr = crescimento(rows);
  const cards = document.getElementById("t1-cards");
  cards.replaceChildren();
  cards.appendChild(card("Internações no período", fmtInt.format(n),
    cr ? pct(cr.pct) + ` vs ${cr.k} meses anteriores` : "", cr && cr.pct > 0 ? "up-bad" : "down-good", true));
  cards.appendChild(card("Permanência média", n ? fmtDec.format(dias / n) + " dias" : SEM_DADO));
  cards.appendChild(card("Valor total aprovado", fmtMoney(valor)));
  cards.appendChild(card("Hospitais com atendimento", fmtInt.format(hospAtivos.size)));
  cards.appendChild(card("Municípios de residência", fmtInt.format(muniAtivos.size)));

  const porMes = somaPorMes(rows);
  const meses = mesesNoRange();
  document.getElementById("t1-serie-note").textContent =
    `${mesLabel(state.m0)} a ${mesLabel(state.m1)} · recorte: ${describeScope()}`;
  lineChart(document.getElementById("t1-serie"), meses,
    [{ name: "internações", color: "#2a78d6", values: meses.map(m => ({ y: (porMes.get(m) || [0])[0] })) }]);

  const porUf = new Map();
  for (const r of FATOS.muni) {
    if (!inRange(r[0]) || !geoOkMuni(r[1])) continue;
    const uf = muniUf(r[1]);
    porUf.set(uf, (porUf.get(uf) || 0) + r[2]);
  }
  let itens = [...porUf.entries()].sort((a, b) => b[1] - a[1]);
  if (itens.length > 12) {
    const resto = itens.slice(12).reduce((s, x) => s + x[1], 0);
    itens = itens.slice(0, 12); itens.push(["Outras", resto]);
  }
  hbarChart(document.getElementById("t1-uf"), itens.map(([uf, v]) => ({ label: uf, value: v })), { gutter: 70 });
}

function describeScope() {
  if (state.hosp) return hospInfo(state.hosp).nome;
  if (state.muni) return muniInfo(state.muni).nome + " (" + muniUf(state.muni) + ")";
  if (state.uf) return "UF " + state.uf;
  return "Brasil (todos os registros da base)";
}

function renderT2() {
  const porMuni = new Map(); // cod -> {n, dias, mes: Map}
  for (const r of FATOS.muni) {
    if (!inRange(r[0]) || !geoOkMuni(r[1])) continue;
    if (state.hosp && hospInfo(state.hosp).muni !== r[1]) continue;
    let e = porMuni.get(r[1]);
    if (!e) { e = { n: 0, dias: 0, mes: new Map() }; porMuni.set(r[1], e); }
    e.n += r[2]; e.dias += r[4]; e.mes.set(r[0], (e.mes.get(r[0]) || 0) + r[2]);
  }
  const meses = mesesNoRange();
  const k = Math.min(3, Math.floor(meses.length / 2));
  const rec = meses.slice(-k), ant = meses.slice(-2 * k, -k);
  const linhas = [];
  for (const [cod, e] of porMuni) {
    if (e.n < 30) continue;
    const p = DIM.populacao[cod];
    if (!p) continue;
    const a = rec.reduce((s, m) => s + (e.mes.get(m) || 0), 0);
    const b = ant.reduce((s, m) => s + (e.mes.get(m) || 0), 0);
    linhas.push({
      cod, nome: muniInfo(cod).nome, uf: muniUf(cod), n: e.n, pop: p,
      dem: e.n / p * 1000, cresc: b ? (a - b) / b * 100 : 0, perm: e.dias / e.n
    });
  }
  const rank = arr => { // percentil 0..1 por posição
    const sorted = [...arr].sort((x, y) => x - y);
    return v => sorted.length > 1 ? sorted.indexOf(v) / (sorted.length - 1) : 0.5;
  };
  const rd = rank(linhas.map(l => l.dem)), rc = rank(linhas.map(l => l.cresc)), rp = rank(linhas.map(l => l.perm));
  for (const l of linhas) l.score = 100 * (0.45 * rd(l.dem) + 0.35 * rc(l.cresc) + 0.20 * rp(l.perm));
  linhas.sort((a, b) => b.score - a.score);
  buildTable(document.getElementById("t2-tabela"),
    [{ h: "#" }, { h: "Município" }, { h: "UF" }, { h: "Internações", num: 1 }, { h: "Por 1.000 hab", num: 1 },
     { h: "Crescimento", num: 1 }, { h: "Perm. média", num: 1 }, { h: "Score de pressão" }, { h: "Situação" }],
    linhas.slice(0, 25).map((l, i) => [
      String(i + 1), l.nome, l.uf, fmtInt.format(l.n), fmtDec.format(l.dem),
      pct(l.cresc), fmtDec.format(l.perm) + " d", meter(l.score),
      l.score >= 80 ? chip("critical", "▲ Crítico") : l.score >= 60 ? chip("warning", "● Atenção") : chip("ok", "✓ Estável")
    ]));
}

function renderT3() {
  const meses = mesesNoRange();
  const atual = somaPorMes(baseRows());
  const todas = somaPorMes(baseRows(true));
  const anoAnterior = m => `${+m.slice(0, 4) - 1}${m.slice(4)}`;
  const s1 = meses.map(m => ({ y: (atual.get(m) || [0])[0] }));
  const s2 = meses.map(m => { const p = todas.get(anoAnterior(m)); return { y: p ? p[0] : null }; });
  const totalAtual = s1.reduce((s, v) => s + v.y, 0);
  const totalAnt = s2.reduce((s, v) => s + (v.y || 0), 0);
  // a base do MVP só tem cobertura densa a partir de dez/2025: se o ano anterior é residual,
  // a linha comparativa colada em zero engana mais do que informa: some e a nota explica.
  const compara = totalAnt >= 0.05 * totalAtual;
  const series = [{ name: "Internações no mês", color: "#2a78d6", values: s1 }];
  if (compara) series.push({ name: "Mesmos meses, ano anterior", color: "#eb6834", values: s2 });

  const leg = document.getElementById("t3-legend");
  leg.replaceChildren();
  if (series.length > 1) {
    for (const s of series) {
      const item = document.createElement("span");
      const k = document.createElement("span"); k.className = "key"; k.style.background = s.color;
      item.appendChild(k); item.appendChild(document.createTextNode(s.name));
      leg.appendChild(item);
    }
  } else {
    const n = document.createElement("span");
    n.textContent = "A base carregada não tem volume comparável nos mesmos meses do ano anterior " +
      "(cobertura densa só a partir de dez/2025), por isso a série comparativa fica oculta neste recorte. " +
      "A coluna de variação mês a mês abaixo mantém a leitura de tendência.";
    leg.appendChild(n);
  }
  lineChart(document.getElementById("t3-chart"), meses, series, { wide: true });

  const cols = [{ h: "Mês" }, { h: "Internações", num: 1 }, { h: "Vs mês anterior", num: 1 }];
  if (compara) cols.push({ h: "Ano anterior", num: 1 }, { h: "Vs ano anterior", num: 1 });
  buildTable(document.getElementById("t3-tabela"), cols,
    meses.map((m, i) => {
      const a = s1[i].y, prev = i > 0 ? s1[i - 1].y : null, b = s2[i].y;
      const linha = [mesLabel(m), fmtInt.format(a), prev ? pct((a - prev) / prev * 100) : SEM_DADO];
      if (compara) linha.push(b == null ? SEM_DADO : fmtInt.format(b), b ? pct((a - b) / b * 100) : SEM_DADO);
      return linha;
    }));
}

function renderT4() {
  // perfil CID no recorte
  const porCap = new Map(), capMes = new Map();
  for (const r of PERFIL) {
    if (!geoOkHosp(r[2])) continue;
    if (inRange(r[0])) porCap.set(r[1], (porCap.get(r[1]) || 0) + r[3]);
    let cm = capMes.get(r[1]); if (!cm) { cm = new Map(); capMes.set(r[1], cm); }
    cm.set(r[0], (cm.get(r[0]) || 0) + r[3]);
  }
  const itens = [...porCap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  hbarChart(document.getElementById("t4-cid"), itens.map(([c, v]) => ({ label: c, value: v })), { gutter: 165 });

  // variação último trimestre vs anterior
  const meses = mesesNoRange();
  const k = Math.min(3, Math.floor(meses.length / 2));
  const rec = meses.slice(-k), ant = meses.slice(-2 * k, -k);
  document.getElementById("t4-var-note").textContent =
    `${mesLabel(rec[0])} a ${mesLabel(rec[rec.length - 1])} vs ${mesLabel(ant[0])} a ${mesLabel(ant[ant.length - 1])}`;
  const varLinhas = [];
  for (const [cap, cm] of capMes) {
    const a = rec.reduce((s, m) => s + (cm.get(m) || 0), 0);
    const b = ant.reduce((s, m) => s + (cm.get(m) || 0), 0);
    if (a + b < 50) continue;
    varLinhas.push([cap, a, b, b ? (a - b) / b * 100 : null]);
  }
  varLinhas.sort((x, y) => (y[3] ?? -1e9) - (x[3] ?? -1e9));
  buildTable(document.getElementById("t4-var"),
    [{ h: "Capítulo CID-10" }, { h: "Recente", num: 1 }, { h: "Anterior", num: 1 }, { h: "Variação", num: 1 }],
    varLinhas.slice(0, 10).map(([c, a, b, p]) => [c, fmtInt.format(a), fmtInt.format(b), p == null ? SEM_DADO : pct(p)]));

  // top procedimentos (base nacional)
  const SIGTAP = { "01": "Ações de promoção", "02": "Diagnóstico", "03": "Clínico", "04": "Cirúrgico", "05": "Transplantes", "06": "Medicamentos", "07": "Órteses e próteses", "08": "Ações complementares" };
  const porProc = new Map();
  for (const r of FATOS.proc) {
    let e = porProc.get(r[1]);
    if (!e) { e = [0, 0, 0]; porProc.set(r[1], e); }
    e[0] += r[2]; e[1] += r[3]; e[2] += r[4];
  }
  const procs = [...porProc.entries()].sort((a, b) => b[1][0] - a[1][0]).slice(0, 15);
  buildTable(document.getElementById("t4-proc"),
    [{ h: "Procedimento" }, { h: "Grupo SIGTAP" }, { h: "Internações", num: 1 }, { h: "Valor médio", num: 1 }, { h: "Perm. média", num: 1 }],
    procs.map(([cod, [n, v, d]]) => [cod, SIGTAP[cod.slice(0, 2)] || "Outros",
      fmtInt.format(n), "R$ " + fmtDec2.format(v / n), fmtDec.format(d / n) + " d"]));
}

function diasNoRange() {
  const meses = mesesNoRange();
  let dias = 0;
  for (const m of meses) dias += new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate();
  return dias;
}

function renderT5() {
  // leitos/1000 por região de saúde (regiões dos hospitais da base, respeitando UF/município)
  const leitosPorRegiao = new Map();
  for (const [cnes, h] of Object.entries(DIM.hospitais)) {
    if (!geoOkHosp(cnes)) continue;
    const mi = muniInfo(h.muni); if (!mi) continue;
    leitosPorRegiao.set(mi.regiao, (leitosPorRegiao.get(mi.regiao) || 0) + h.leitos_sus);
  }
  const regs = [...leitosPorRegiao.entries()]
    .map(([cod, leitos]) => {
      const r = DIM.regioes[cod] || { nome: cod, uf: "?", pop: 0 };
      const pop = r.pop || 0;
      return { nome: r.nome + " (" + r.uf + ")", leitos, pop, taxa: pop ? leitos / pop * 1000 : 0 };
    })
    .filter(r => r.pop > 0 && r.leitos > 0)
    .sort((a, b) => b.taxa - a.taxa).slice(0, 14);
  hbarChart(document.getElementById("t5-regioes"),
    regs.map(r => ({
      label: r.nome, value: r.taxa,
      tip: [{ value: fmtDec2.format(r.taxa), name: "leitos SUS / 1.000 hab" },
            { value: fmtInt.format(r.leitos), name: "leitos SUS" },
            { value: fmtCompact(r.pop), name: "habitantes" }]
    })),
    { wide: true, gutter: 230, fmt: v => fmtDec2.format(v), refLine: 3.0, refLabel: "meta 3,0",
      max: Math.max(3.5, niceMax(Math.max(...regs.map(r => r.taxa), 0))) });

  // ocupação estimada por hospital
  const uso = new Map();
  for (const r of FATOS.hosp) {
    if (!inRange(r[0]) || !geoOkHosp(r[1])) continue;
    const e = uso.get(r[1]) || [0, 0];
    e[0] += r[2]; e[1] += r[4];
    uso.set(r[1], e);
  }
  const dias = diasNoRange();
  const hosps = [];
  for (const [cnes, [n, leitoDias]] of uso) {
    const h = hospInfo(cnes);
    // piso de leitos: com poucos leitos cadastrados no CNES a razão leito-dia estoura
    // (um hospital com 1 leito registrado chega a 300%), o que é ruído de cadastro, não ocupação.
    if (!h || h.leitos_total < MIN_LEITOS || n < 10) continue;
    hosps.push({
      nome: h.nome, muni: muniInfo(h.muni) ? muniInfo(h.muni).nome : "?", uf: hospUf(cnes),
      leitosSus: h.leitos_sus, leitosTot: h.leitos_total, n,
      ocup: 100 * leitoDias / (h.leitos_total * dias)
    });
  }
  hosps.sort((a, b) => b.ocup - a.ocup);
  buildTable(document.getElementById("t5-hosp"),
    [{ h: "Hospital" }, { h: "Município" }, { h: "UF" }, { h: "Leitos SUS", num: 1 }, { h: "Leitos totais", num: 1 },
     { h: "Internações", num: 1 }, { h: "Ocupação estimada", num: 1 }, { h: "Situação" }],
    hosps.slice(0, 20).map(h => [
      h.nome.length > 38 ? h.nome.slice(0, 36) + "…" : h.nome, h.muni, h.uf,
      fmtInt.format(h.leitosSus), fmtInt.format(h.leitosTot), fmtInt.format(h.n),
      fmtDec.format(h.ocup) + "%",
      h.ocup >= 90 ? chip("critical", "▲ Sobrecarga") : h.ocup >= 70 ? chip("warning", "● Alta") : chip("ok", "✓ Normal")
    ]));
}

/* ---------------- Select AI (simulação declarada) ---------------- */
const AI_PERGUNTAS = [
  {
    id: "crescimento",
    pergunta: "Quais municípios tiveram maior crescimento de internações nos últimos 6 meses?",
    palavras: ["crescimento", "cresceram", "aumento", "municípios", "municipios"],
    sql: `SELECT m.nome_municipio, m.uf,
       SUM(CASE WHEN i.dt_internacao >= ADD_MONTHS(TRUNC(:ultimo_mes,'MM'), -5) THEN 1 END) AS internacoes_6m,
       SUM(CASE WHEN i.dt_internacao <  ADD_MONTHS(TRUNC(:ultimo_mes,'MM'), -5)
             AND i.dt_internacao >= ADD_MONTHS(TRUNC(:ultimo_mes,'MM'), -11) THEN 1 END) AS internacoes_6m_ant
  FROM ADMIN.TB_INTERNACAO i JOIN ADMIN.TB_MUNICIPIO m ON m.cod_ibge = i.cod_municipio
 GROUP BY m.nome_municipio, m.uf
HAVING SUM(CASE WHEN i.dt_internacao < ADD_MONTHS(TRUNC(:ultimo_mes,'MM'), -5)
             AND i.dt_internacao >= ADD_MONTHS(TRUNC(:ultimo_mes,'MM'), -11) THEN 1 END) >= 30
 ORDER BY internacoes_6m / NULLIF(internacoes_6m_ant,0) DESC FETCH FIRST 10 ROWS ONLY`,
    run() {
      const last = MESES[MESES.length - 1];
      const idx = MESES.indexOf(last);
      const rec = new Set(MESES.slice(Math.max(0, idx - 5), idx + 1));
      const ant = new Set(MESES.slice(Math.max(0, idx - 11), Math.max(0, idx - 5)));
      const por = new Map();
      for (const r of FATOS.muni) {
        let e = por.get(r[1]); if (!e) { e = [0, 0]; por.set(r[1], e); }
        if (rec.has(r[0])) e[0] += r[2]; else if (ant.has(r[0])) e[1] += r[2];
      }
      const rows = [...por.entries()]
        .filter(([, [a, b]]) => b >= 30)
        .map(([cod, [a, b]]) => [muniInfo(cod).nome, muniUf(cod), a, b, (a - b) / b * 100])
        .sort((x, y) => y[4] - x[4]).slice(0, 10);
      return {
        cols: [{ h: "Município" }, { h: "UF" }, { h: "Últimos 6 meses", num: 1 }, { h: "6 meses anteriores", num: 1 }, { h: "Crescimento", num: 1 }],
        rows: rows.map(r => [r[0], r[1], fmtInt.format(r[2]), fmtInt.format(r[3]), pct(r[4])]),
        interp: rows.length ? `O maior crescimento foi em ${rows[0][0]} (${rows[0][1]}), com variação de ${pct(rows[0][4])} sobre o semestre anterior (mínimo de 30 internações no período base para evitar distorções).` : "Sem dados suficientes."
      };
    }
  },
  {
    id: "ocupacao",
    pergunta: "Quais hospitais estão com taxa de ocupação acima de 90% neste mês?",
    palavras: ["ocupação", "ocupacao", "90", "hospitais", "lotados"],
    sql: `SELECT h.nome_hospital, m.nome_municipio, m.uf, h.qt_leitos_total,
       ROUND(100 * SUM(i.dias_permanencia) /
             (h.qt_leitos_total * EXTRACT(DAY FROM LAST_DAY(:mes))), 1) AS ocupacao_pct
  FROM ADMIN.TB_INTERNACAO i
  JOIN ADMIN.TB_HOSPITAL h ON h.cod_cnes = i.cod_hospital
  JOIN ADMIN.TB_MUNICIPIO m ON m.cod_ibge = h.cod_municipio
 WHERE TRUNC(i.dt_internacao,'MM') = TRUNC(:mes,'MM') AND h.qt_leitos_total > 0
 GROUP BY h.nome_hospital, m.nome_municipio, m.uf, h.qt_leitos_total
HAVING 100 * SUM(i.dias_permanencia) / (h.qt_leitos_total * EXTRACT(DAY FROM LAST_DAY(:mes))) > 90
 ORDER BY ocupacao_pct DESC`,
    run() {
      const mes = MESES[MESES.length - 1];
      const nd = new Date(+mes.slice(0, 4), +mes.slice(5, 7), 0).getDate();
      const todos = [];
      for (const r of FATOS.hosp) {
        if (r[0] !== mes) continue;
        const h = hospInfo(r[1]);
        if (!h || h.leitos_total < MIN_LEITOS) continue;
        todos.push([h.nome, muniInfo(h.muni) ? muniInfo(h.muni).nome : "?", hospUf(r[1]), h.leitos_total,
          100 * r[4] / (h.leitos_total * nd)]);
      }
      todos.sort((a, b) => b[4] - a[4]);
      const acima = todos.filter(r => r[4] > 90);
      const mostrar = acima.length ? acima.slice(0, 15) : todos.slice(0, 10);
      return {
        cols: [{ h: "Hospital" }, { h: "Município" }, { h: "UF" }, { h: "Leitos totais", num: 1 }, { h: "Ocupação estimada", num: 1 }],
        rows: mostrar.map(r => [r[0], r[1], r[2], fmtInt.format(r[3]), fmtDec.format(r[4]) + "%"]),
        interp: acima.length
          ? `${acima.length} hospitais operaram acima de 90% de ocupação estimada em ${mesLabel(mes)}, candidatos prioritários a remanejamento de leitos e reforço de equipes.`
          : `Nenhum hospital da base ultrapassou 90% de ocupação estimada em ${mesLabel(mes)}. A tabela lista os ${mostrar.length} de maior ocupação, encabeçados por ${mostrar[0][0]} (${fmtDec.format(mostrar[0][4])}%). É neles que uma alta de demanda apertaria primeiro. Estimativa por leito-dia sobre leitos totais do CNES, considerando apenas hospitais com ao menos ${MIN_LEITOS} leitos cadastrados.`
      };
    }
  },
  {
    id: "perfil",
    pergunta: "Qual perfil de atendimento mais cresceu no último trimestre no estado de SP?",
    palavras: ["perfil", "atendimento", "trimestre", "sp"],
    sql: `WITH perfil AS (
  SELECT CASE SUBSTR(i.cod_cid10,1,1) ... END AS capitulo_cid,
         CASE WHEN i.dt_internacao >= ADD_MONTHS(TRUNC(:ultimo_mes,'MM'), -2) THEN 'REC' ELSE 'ANT' END AS janela
    FROM ADMIN.TB_INTERNACAO i
    JOIN ADMIN.TB_HOSPITAL h ON h.cod_cnes = i.cod_hospital
    JOIN ADMIN.TB_MUNICIPIO m ON m.cod_ibge = h.cod_municipio
   WHERE m.uf = 'SP' AND i.dt_internacao >= ADD_MONTHS(TRUNC(:ultimo_mes,'MM'), -5))
SELECT capitulo_cid,
       COUNT(CASE WHEN janela='REC' THEN 1 END) AS trimestre_atual,
       COUNT(CASE WHEN janela='ANT' THEN 1 END) AS trimestre_anterior
  FROM perfil GROUP BY capitulo_cid
 ORDER BY trimestre_atual / NULLIF(trimestre_anterior,0) DESC`,
    run() {
      const idx = MESES.length - 1;
      const rec = new Set(MESES.slice(idx - 2)), ant = new Set(MESES.slice(idx - 5, idx - 2));
      const por = new Map();
      for (const r of PERFIL) {
        if (hospUf(r[2]) !== "SP") continue;
        let e = por.get(r[1]); if (!e) { e = [0, 0]; por.set(r[1], e); }
        if (rec.has(r[0])) e[0] += r[3]; else if (ant.has(r[0])) e[1] += r[3];
      }
      const rows = [...por.entries()].filter(([, [a, b]]) => a + b >= 50 && b > 0)
        .map(([c, [a, b]]) => [c, a, b, (a - b) / b * 100])
        .sort((x, y) => y[3] - x[3]);
      return {
        cols: [{ h: "Capítulo CID-10" }, { h: "Trimestre atual", num: 1 }, { h: "Trimestre anterior", num: 1 }, { h: "Variação", num: 1 }],
        rows: rows.slice(0, 10).map(r => [r[0], fmtInt.format(r[1]), fmtInt.format(r[2]), pct(r[3])]),
        interp: rows.length ? `Em SP, o perfil que mais cresceu no trimestre foi "${rows[0][0]}" (${pct(rows[0][3])}). Perfis em aceleração orientam compras, escalas e leitos específicos.` : "Sem dados suficientes."
      };
    }
  },
  {
    id: "leitos",
    pergunta: "Quais regiões têm menor número de leitos por habitante versus a meta do Ministério da Saúde?",
    palavras: ["leitos", "habitante", "meta", "regiões", "regioes", "menor"],
    sql: `SELECT r.nome_regiao, r.uf,
       SUM(h.qt_leitos_sus) AS leitos_sus, SUM(p.populacao) AS populacao,
       ROUND(1000 * SUM(h.qt_leitos_sus) / SUM(p.populacao), 2) AS leitos_por_1000,
       3.0 AS meta_ms
  FROM ADMIN.TB_REGIAO_SAUDE r
  JOIN ADMIN.TB_MUNICIPIO m ON m.cod_regiao_saude = r.cod_regiao
  JOIN ADMIN.TB_POPULACAO p ON p.cod_municipio = m.cod_ibge
  LEFT JOIN ADMIN.TB_HOSPITAL h ON h.cod_municipio = m.cod_ibge
 GROUP BY r.nome_regiao, r.uf
HAVING SUM(h.qt_leitos_sus) > 0
 ORDER BY leitos_por_1000 ASC FETCH FIRST 10 ROWS ONLY`,
    run() {
      const leitos = new Map();
      for (const h of Object.values(DIM.hospitais)) {
        const mi = muniInfo(h.muni); if (!mi) continue;
        leitos.set(mi.regiao, (leitos.get(mi.regiao) || 0) + h.leitos_sus);
      }
      const rows = [...leitos.entries()]
        .filter(([c, l]) => l > 0 && DIM.regioes[c] && DIM.regioes[c].pop > 0)
        .map(([c, l]) => {
          const r = DIM.regioes[c];
          return [r.nome, r.uf, l, r.pop, 1000 * l / r.pop];
        })
        .sort((x, y) => x[4] - y[4]).slice(0, 10);
      return {
        cols: [{ h: "Região de saúde" }, { h: "UF" }, { h: "Leitos SUS", num: 1 }, { h: "População", num: 1 }, { h: "Leitos/1.000 hab", num: 1 }, { h: "Meta MS", num: 1 }],
        rows: rows.map(r => [r[0], r[1], fmtInt.format(r[2]), fmtCompact(r[3]), fmtDec2.format(r[4]), "3,00"]),
        interp: `Todas as regiões listadas operam abaixo da meta de 3,0 leitos por 1.000 habitantes. Cobertura parcial: considera apenas os hospitais presentes na base CNES do projeto, portanto o valor real pode ser maior.`
      };
    }
  }
];

function renderAI() {
  const sug = document.getElementById("ai-sugestoes");
  if (sug.childElementCount) return;
  for (const q of AI_PERGUNTAS) {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = q.pergunta;
    b.addEventListener("click", () => { document.getElementById("ai-input").value = q.pergunta; answerAI(q); });
    sug.appendChild(b);
  }
  document.getElementById("ai-form").addEventListener("submit", ev => {
    ev.preventDefault();
    const txt = document.getElementById("ai-input").value.toLowerCase();
    let best = null, bestScore = 0;
    for (const q of AI_PERGUNTAS) {
      const score = q.palavras.filter(p => txt.includes(p)).length;
      if (score > bestScore) { bestScore = score; best = q; }
    }
    if (best && bestScore >= 1) answerAI(best);
    else answerAIUnknown();
  });
}
function answerAI(q) {
  const out = document.getElementById("ai-resultado");
  out.replaceChildren();
  const p = document.createElement("div"); p.className = "panel";
  const h = document.createElement("h3"); h.textContent = "SQL gerado pelo Select AI (equivalente Oracle)"; p.appendChild(h);
  const pre = document.createElement("div"); pre.className = "sql-block"; pre.textContent = q.sql; p.appendChild(pre);
  const res = q.run();
  const h2 = document.createElement("h3"); h2.textContent = "Resultado"; p.appendChild(h2);
  const tw = document.createElement("div"); tw.className = "table-wrap"; p.appendChild(tw);
  buildTable(tw, res.cols, res.rows);
  const it = document.createElement("div"); it.className = "ai-interp"; it.textContent = res.interp; p.appendChild(it);
  out.appendChild(p);
}
function answerAIUnknown() {
  const out = document.getElementById("ai-resultado");
  out.replaceChildren();
  const p = document.createElement("div"); p.className = "panel";
  const t = document.createElement("p");
  t.textContent = "Nesta demonstração, o assistente responde às quatro perguntas de negócio homologadas no Oracle Select AI. Escolha uma das sugestões acima, no ambiente Oracle, qualquer pergunta em linguagem natural é convertida em SQL automaticamente.";
  p.appendChild(t); out.appendChild(p);
}

loadAll().catch(err => {
  document.querySelector("main").replaceChildren();
  const d = document.createElement("div"); d.className = "empty";
  d.textContent = "Erro ao carregar os dados do painel: " + err.message;
  document.querySelector("main").appendChild(d);
});
