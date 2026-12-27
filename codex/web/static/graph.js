// Relationship graph: a small deterministic force layout drawn as SVG.

import { h } from "./dom.js";

const W = 900, H = 560;
const SHAPES = { character: "circle", faction: "square", location: "diamond" };

function s(tag, attributes, ...children) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attributes)) el.setAttribute(k, v);
  el.append(...children);
  return el;
}

function shape(kind, r) {
  if (SHAPES[kind] === "square") return s("rect", { x: -r, y: -r, width: 2 * r, height: 2 * r, rx: 3 });
  if (SHAPES[kind] === "diamond") return s("path", { d: `M0 ${-r * 1.3}L${r * 1.3} 0L0 ${r * 1.3}L${-r * 1.3} 0Z` });
  return s("circle", { r: SHAPES[kind] ? r : r * 0.7 });
}

function layout(nodes, edges) {
  nodes.forEach((n, i) => {
    const angle = i * 2.39996, radius = 40 + 34 * Math.sqrt(i);
    n.x = W / 2 + radius * Math.cos(angle) * 1.4;
    n.y = H / 2 + radius * Math.sin(angle);
  });
  // Many nodes push each other to the edges, so the pull to the middle grows with them.
  const pull = 1 + nodes.length / 8;
  const spring = Math.min(170, 620 / Math.sqrt(nodes.length));
  for (let step = 0; step < 400; step++) {
    const heat = 1 - step / 400;
    for (const n of nodes) { n.dx = (W / 2 - n.x) * 0.012 * pull; n.dy = (H / 2 - n.y) * 0.03 * pull; }
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j];
      const x = a.x - b.x || 0.1, y = a.y - b.y || 0.1, d2 = Math.max(x * x + y * y, 100);
      const f = (spring * spring * 0.05) / d2;
      a.dx += x * f; a.dy += y * f; b.dx -= x * f; b.dy -= y * f;
    }
    for (const { a, b } of edges) {
      const x = b.x - a.x, y = b.y - a.y, d = Math.hypot(x, y) || 1, f = ((d - spring) / d) * 0.12;
      a.dx += x * f; a.dy += y * f; b.dx -= x * f; b.dy -= y * f;
    }
    for (const n of nodes) {
      const d = Math.hypot(n.dx, n.dy) || 1, move = Math.min(d, 30 * heat + 1);
      const side = Math.max(30, n.name.length * 4);  // half the label, roughly
      n.x = Math.min(W - side, Math.max(side, n.x + (n.dx / d) * move));
      n.y = Math.min(H - 40, Math.max(30, n.y + (n.dy / d) * move));
    }
  }
}

const DRAWN = 40;

// The entries worth drawing: everyone with a tie, or the best connected when that is too many to read.
export function choose(entries, relationships, focus = null, limit = DRAWN) {
  const ties = new Map();
  for (const { subject, object } of relationships) for (const [a, b] of [[subject, object], [object, subject]]) {
    if (!ties.has(a)) ties.set(a, new Set());
    ties.get(a).add(b);
  }
  const tied = entries.filter((e) => ties.has(e.id));
  const near = focus === null ? tied : tied.filter((e) => e.id === focus || ties.get(focus)?.has(e.id));
  if (tied.length <= limit) return { nodes: tied, total: tied.length };
  const nodes = [...near].sort((a, b) => (b.id === focus) - (a.id === focus) || ties.get(b.id).size - ties.get(a.id).size || a.id - b.id).slice(0, limit);
  return { nodes, total: tied.length };
}

export function graph(entries, relationships, onselect) {
  const byId = new Map(entries.map((e) => [e.id, { ...e, degree: 0 }]));
  const pairs = new Map();
  for (const r of relationships) {
    const a = byId.get(r.subject), b = byId.get(r.object);
    if (!a || !b) continue;
    const key = [a.id, b.id].sort((x, y) => x - y).join("-");
    if (!pairs.has(key)) { pairs.set(key, { a, b, labels: [] }); a.degree++; b.degree++; }
    pairs.get(key).labels.push(r.predicate);
  }
  const edges = [...pairs.values()];
  const nodes = [...byId.values()].filter((n) => n.degree).sort((a, b) => b.degree - a.degree || a.id - b.id);
  if (!nodes.length) return null;
  layout(nodes, edges);

  let selected = null;
  const paint = (focus) => {
    const near = new Set([focus]);
    edges.forEach((e) => { if (e.a.id === focus) near.add(e.b.id); if (e.b.id === focus) near.add(e.a.id); });
    svg.classList.toggle("focused", focus !== null);
    nodes.forEach((n) => n.el.classList.toggle("near", near.has(n.id)));
    nodes.forEach((n) => n.el.classList.toggle("selected", n.id === selected));
    edges.forEach((e) => e.el.classList.toggle("near", e.a.id === focus || e.b.id === focus));
  };
  const place = () => {
    for (const e of edges) {
      const [line, label] = e.el.children;
      for (const [k, v] of [["x1", e.a.x], ["y1", e.a.y], ["x2", e.b.x], ["y2", e.b.y]]) line.setAttribute(k, v);
      label.setAttribute("x", (e.a.x + e.b.x) / 2);
      label.setAttribute("y", (e.a.y + e.b.y) / 2 - 4);
    }
    for (const n of nodes) n.el.setAttribute("transform", `translate(${n.x} ${n.y})`);
  };
  const select = (id) => { selected = selected === id ? null : id; paint(selected); onselect(selected); };

  for (const e of edges) {
    e.el = s("g", { class: "edge" }, s("line", {}), s("text", { "text-anchor": "middle" }, e.labels.join(", ")));
  }
  for (const n of nodes) {
    const r = 9 + Math.min(n.degree, 6) * 1.6;
    n.el = s("g", { class: `node ${n.kind}`, tabindex: 0, role: "button", "aria-label": `${n.name}, ${n.kind}` },
      shape(n.kind, r), s("text", { y: r + 17, "text-anchor": "middle" }, n.name));
    let from = null, moved = false;
    n.el.addEventListener("pointerdown", (ev) => { from = [ev.clientX, ev.clientY, n.x, n.y]; moved = false; n.el.setPointerCapture(ev.pointerId); });
    n.el.addEventListener("pointermove", (ev) => {
      if (!from) return;
      const scale = W / svg.getBoundingClientRect().width;
      const x = (ev.clientX - from[0]) * scale, y = (ev.clientY - from[1]) * scale;
      if (Math.hypot(x, y) > 4) moved = true;
      if (moved) { n.x = from[2] + x; n.y = from[3] + y; place(); }
    });
    n.el.addEventListener("pointerup", () => { if (from && !moved) select(n.id); from = null; });
    n.el.addEventListener("pointercancel", () => { from = null; });
    n.el.addEventListener("pointerenter", () => { if (selected === null) paint(n.id); });
    n.el.addEventListener("pointerleave", () => { if (selected === null) paint(null); });
    n.el.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); select(n.id); } });
  }
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "group", "aria-label": "Relationship graph" },
    ...edges.map((e) => e.el), ...nodes.map((n) => n.el));
  place();
  return h("div", { class: "graph" }, svg);
}
