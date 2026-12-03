/* eslint-disable */
// ADR-029 comparison (P1-M3): EIE's in-house CAS vs nerdamer-prime on 215
// problems. NOT part of the EIE build; nerdamer-prime is not an EIE
// dependency. To reproduce, in an empty scratch folder:
//   npm init -y && npm i --ignore-scripts nerdamer-prime@1.5.0 mathjs@15.3.0
//   node <repo>/docs/research/cas-comparison-p1m3/compare.mjs <repo> > results.json
// Every answer is checked NUMERICALLY with mathjs (never by string match or a
// library's own claim). Node 22+ (the in-house engine is TypeScript).
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import * as P from "./problems.mjs";

const repo = process.argv[2];
const require = createRequire(join(process.cwd(), "package.json"));
const math = require("mathjs");
const NDP = require(join(process.cwd(), "node_modules/nerdamer-prime/all.js"));
const { inHouseEngine: E } = await import(pathToFileURL(join(repo, "src/server/engine/cas/index.ts")).href);

const PARAMS = { u0: 1.3, a0: 0.7 };
const PTS = [0.37, 0.81, 1.23, 1.71, 2.29, -0.83, -0.41, 0.13, 0.55, 0.93];
const toMath = (s) => String(s).replace(/\blog\(/g, "log10(").replace(/\bln\(/g, "log(");
const fromNd = (s) => String(s);
const toNd = (s) => String(s).replace(/\blog\(/g, "log10(").replace(/\bln\(/g, "log(");
const ev = (s, scope = {}) => {
  const v = math.evaluate(s, { e: Math.E, pi: Math.PI, ...PARAMS, ...scope });
  if (typeof v === "number") return v;
  if (v && typeof v.re === "number" && Math.abs(v.im) < 1e-9) return v.re;
  return NaN;
};
const close = (a, b, tol = 1e-6) => Number.isFinite(a) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

// f given in EIE syntax; out given in mathjs syntax.
function derivOk(f, out) {
  let n = 0;
  for (const x of PTS) {
    const h = 1e-6 * Math.max(1, Math.abs(x));
    const want = (ev(toMath(f), { x: x + h }) - ev(toMath(f), { x: x - h })) / (2 * h);
    if (!Number.isFinite(want)) continue;
    const got = ev(out, { x });
    if (!close(got, want, 1e-4)) return false;
    n++;
  }
  return n >= 3;
}
// Complex evaluation: an antiderivative such as log(x - 1) is valid off its real
// domain up to a constant (i·pi), so compare the derivative's real part and
// require its imaginary part to vanish.
const evc = (s, scope) => {
  const v = math.evaluate(s, { e: Math.E, pi: Math.PI, ...PARAMS, ...scope });
  return typeof v === "number" ? { re: v, im: 0 } : v && typeof v.re === "number" ? { re: v.re, im: v.im } : { re: NaN, im: NaN };
};
function antiOk(f, out) {
  let n = 0;
  for (const x of PTS) {
    // Only where the integrand is real-defined (sqrt(x) has no real values for x < 0).
    const want = ev(toMath(f), { x });
    if (!Number.isFinite(want)) continue;
    const h = 1e-5 * Math.max(1, Math.abs(x));
    const a = evc(out, { x: x + h });
    const b = evc(out, { x: x - h });
    if (Math.abs((a.im - b.im) / (2 * h)) > 1e-4) return false;
    const got = (a.re - b.re) / (2 * h);
    if (!close(got, want, 1e-4)) return false;
    n++;
  }
  return n >= 3;
}
const rootsOk = (got, want) => {
  const g = [...got].filter(Number.isFinite).sort((a, b) => a - b);
  const w = want.map((s) => ev(s)).sort((a, b) => a - b);
  const dedup = g.filter((v, i) => i === 0 || Math.abs(v - g[i - 1]) > 1e-7);
  return dedup.length === w.length && dedup.every((v, i) => close(v, w[i]));
};

const adapters = {
  "eie-in-house": {
    deriv: (f) => { const r = E.differentiate(f, "x"); if (!r.ok) throw new Error(r.reason); return toMath(r.value); },
    anti: (f) => { const r = E.antiderivative(f, "x"); if (!r.ok) throw new Error(r.reason); return toMath(r.value); },
    def: (f, a, b) => { const r = E.definiteIntegral(f, "x", ev(String(a)), ev(String(b))); if (!r.ok) throw new Error(r.reason); return r.value; },
    solve: (f, iv) => { const r = E.solve(f, "x", iv); if (!r.ok) throw new Error(r.reason); return r.value.roots; },
    limit: (f, p) => {
      const r = p === "inf" ? E.limit(f, "x", "inf") : p === "0+" ? E.limit(f, "x", 0, "right") : E.limit(f, "x", p);
      if (!r.ok) throw new Error(r.reason); return r.value;
    },
    equiv: (a, b, dom) => {
      const vars = new Set([...(a + " " + b).matchAll(/\b[a-zA-Z]\w*\b/g)].map((m) => m[0]));
      const domains = Object.fromEntries([...vars].map((v) => [v, dom]));
      const r = E.equivalent(a, b, domains); if (!r.ok) throw new Error(r.reason);
      return r.value === "equivalent" ? true : r.value === "not_equivalent" ? false : null;
    },
  },
  "nerdamer-prime@1.5.0": {
    // Unevaluated results (diff(...), limit(...)) and NaN are counted as abstentions, not wrong answers.
    deriv: (f) => { const s = fromNd(NDP.diff(toNd(f), "x").toString()); if (/diff\(/.test(s)) throw new Error("unevaluated"); return s; },
    anti: (f) => { const s = fromNd(NDP.integrate(toNd(f), "x").toString()); if (/integrate\(/.test(s)) throw new Error("unevaluated"); return s; },
    def: (f, a, b) => Number(NDP.defint(toNd(f), String(a), String(b), "x").evaluate().text("decimals")),
    // nerdamer-prime has no interval argument; keep only roots in the stated interval.
    solve: (f, iv) =>
      NDP.solve(toNd(f), "x").symbol.elements
        .map((el) => ev(el.text("decimals")))
        .filter((r) => !iv || (r >= iv[0] && r <= iv[1])),
    limit: (f, p) => {
      const t = NDP(`limit(${toNd(f)},x,${p === "inf" ? "Infinity" : p === "0+" ? 0 : p})`).evaluate().text("decimals");
      if (/limit\(/.test(t)) throw new Error("unevaluated");
      const n = Number(t);
      if (Number.isNaN(n)) throw new Error("NaN");
      return n;
    },
    // simplify(a - b) = 0 proves equality; anything else is "could not decide", not a claim of inequality.
    equiv: (a, b) => (NDP(`simplify((${toNd(a)})-(${toNd(b)}))`).toString() === "0" ? true : null),
  },
};

// Option the ADR asks about: nerdamer-prime as a candidate generator whose every
// answer must pass EIE's own checks (src/server/engine/cas) or it is discarded.
// The gate judges exactly the answers nerdamer-prime gave in its own run:
// calling it again can return different output (it keeps internal state).
const NDraw = adapters["nerdamer-prime@1.5.0"];
const original = { ...NDraw };
const memo = new Map();
const cached = (name) => (...args) => {
  const key = name + JSON.stringify(args);
  if (!memo.has(key)) {
    try { memo.set(key, { v: original[name](...args) }); } catch (e) { memo.set(key, { e }); }
  }
  const m = memo.get(key);
  if (m.e) throw m.e;
  return m.v;
};
for (const name of Object.keys(NDraw)) NDraw[name] = cached(name);
const ND = NDraw;
const toEie = (s) => String(s).replace(/\blog\(/g, "ln(").replace(/\blog10\(/g, "log(");
const gate = (ok, out) => { if (!ok) throw new Error("rejected by EIE check"); return out; };
const near = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
adapters["nerdamer-prime + EIE checks"] = {
  deriv: (f) => {
    const out = ND.deriv(f);
    const mine = E.differentiate(f, "x");
    const q = mine.ok && E.equivalent(toEie(out), mine.value, { x: [0.1, 3] });
    return gate(q && q.ok && q.value === "equivalent", out);
  },
  anti: (f) => {
    const out = ND.anti(f);
    const d = E.differentiate(toEie(out), "x");
    const q = d.ok && E.equivalent(d.value, f, { x: [0.1, 3] });
    return gate(q && q.ok && q.value === "equivalent", out);
  },
  def: (f, a, b) => {
    const out = ND.def(f, a, b);
    const q = E.definiteIntegral(f, "x", ev(String(a)), ev(String(b)));
    return gate(q.ok && near(out, q.value), out);
  },
  solve: (f, iv) => {
    // Complex roots (NaN here) are dropped as in the plain adapter; each real root must make f vanish.
    const out = ND.solve(f, iv).filter(Number.isFinite);
    return gate(out.every((r) => Math.abs(ev(toMath(f), { x: r })) < 1e-8), out);
  },
  limit: (f, p) => {
    const out = ND.limit(f, p);
    const q = p === "inf" ? E.limit(f, "x", "inf") : p === "0+" ? E.limit(f, "x", 0, "right") : E.limit(f, "x", p);
    return gate(q.ok && near(out, q.value), out);
  },
  equiv: (a, b, dom) => {
    const out = ND.equiv(a, b, dom);
    if (out !== true) return out;
    const vars = new Set([...(a + " " + b).matchAll(/\b[a-zA-Z]\w*\b/g)].map((m) => m[0]));
    const q = E.equivalent(a, b, Object.fromEntries([...vars].map((v) => [v, dom])));
    return q.ok && q.value === "equivalent" ? true : null;
  },
};

const results = {};
for (const [name, L] of Object.entries(adapters)) {
  const t0 = performance.now();
  const r = { deriv: [0, 0], anti: [0, 0], def: [0, 0], solve: [0, 0], limit: [0, 0], equiv: [0, 0], wronglyEqual: 0, wrongAnswers: 0, abstained: 0, failures: [] };
  const run = (cat, id, fn, check) => {
    r[cat][1]++;
    let out;
    try { out = fn(); } catch (e) { r.abstained++; r.failures.push([cat, id, "abstain: " + String(e.message).slice(0, 80)]); return; }
    let ok = false;
    try { ok = check(out); } catch { ok = false; }
    if (ok) r[cat][0]++; else { r.wrongAnswers++; r.failures.push([cat, id, "wrong: " + String(Array.isArray(out) ? JSON.stringify(out) : out).slice(0, 120)]); }
  };
  P.derivatives.forEach((f) => run("deriv", f, () => L.deriv(f), (o) => derivOk(f, o)));
  P.antiderivatives.forEach((f) => run("anti", f, () => L.anti(f), (o) => antiOk(f, o)));
  P.definite.forEach(([f, a, b, want]) => run("def", f, () => L.def(f, a, b), (o) => close(o, ev(want))));
  P.equations.forEach(([f, want, iv]) => run("solve", f, () => L.solve(f, iv), (o) => rootsOk(o, want)));
  P.limits.forEach(([f, p, want]) => run("limit", f, () => L.limit(f, p), (o) => close(o, ev(want))));
  P.equivalences.forEach(([a, b, want, dom]) => {
    r.equiv[1]++;
    let got;
    try { got = L.equiv(a, b, dom); } catch (e) { r.abstained++; r.failures.push(["equiv", `${a} = ${b}`, "abstain"]); return; }
    if (got === want) r.equiv[0]++;
    else {
      if (got === true && want === false) r.wronglyEqual++;
      if (got === null) r.abstained++; else r.wrongAnswers++;
      r.failures.push(["equiv", `${a} = ${b}`, `got ${got}, expected ${want}`]);
    }
  });
  r.ms = Math.round(performance.now() - t0);
  results[name] = r;
}
const total = Object.values(P).reduce((s, a) => s + a.length, 0);
console.log(JSON.stringify({ problems: total, counts: Object.fromEntries(Object.entries(P).map(([k, a]) => [k, a.length])), results }, null, 1));
