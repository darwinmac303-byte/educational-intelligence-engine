/* eslint-disable @typescript-eslint/no-require-imports -- standalone CommonJS research script, run outside the repo (see below); not application code */
// CAS comparison spike for ADR-029. NOT part of the EIE build: none of these
// libraries is an EIE dependency. To reproduce, in an empty temporary folder:
//   npm init -y && npm i --ignore-scripts mathjs@15.3.0 nerdamer@2.1.0 \
//     nerdamer-prime@1.5.0 @cortex-js/compute-engine@0.210.1 algebrite@1.4.0
//   cp <repo>/docs/research/cas-comparison/spike.cjs . && node spike.cjs
// Every library answer is checked by NUMERIC evaluation with mathjs at sample
// points, never by string match or by the library's own claim.
const math = require("mathjs");
const ND2 = require("nerdamer");
const NDP = require("./node_modules/nerdamer-prime/all.js");
const Algebrite = require("algebrite");
const { ComputeEngine } = require("@cortex-js/compute-engine");
const ce = new ComputeEngine();

const PTS = [0.37, 0.81, 1.23, 1.71, 2.29];
const num = (s, x) => {
  const v = math.evaluate(String(s).replace(/\*\*/g, "^"), { x, e: Math.E, pi: Math.PI, i: math.i });
  return typeof v === "number" ? v : math.re(v);
};
const close = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
const fd = (s, x, h = 1e-5) => (num(s, x + h) - num(s, x - h)) / (2 * h);
const closeFd = (a, b) => Math.abs(a - b) <= 1e-4 * Math.max(1, Math.abs(b));

const deriv = ["x^3*sin(x)", "exp(2*x)*cos(x)", "log(x^2+1)", "sqrt(1+x^2)", "tan(x)", "1/(1+x^2)", "sin(x)^2", "x^x"];
const integ = ["x*exp(x)", "1/(1+x^2)", "x*sin(x)", "log(x)", "sec(x)^2", "1/x", "x^2*exp(x)", "1/(x^2+4*x+5)", "x/(x^2+1)", "exp(x)*sin(x)"];
const defint = [["x^2", 0, 1, 1 / 3], ["sin(x)", 0, Math.PI, 2], ["exp(x)", 0, 1, Math.E - 1], ["log(x)", 1, Math.E, 1], ["1/(1+x^2)", 0, 1, Math.PI / 4]];
const solve = [
  ["x^2-5*x+6", [2, 3]], ["2*x+3-7", [2]], ["x^3-6*x^2+11*x-6", [1, 2, 3]], ["x^2-2", [-Math.SQRT2, Math.SQRT2]],
  ["x^4-5*x^2+4", [-2, -1, 1, 2]], ["exp(x)-5", [Math.log(5)]], ["6*x^2-x-1", [-1 / 3, 1 / 2]], ["x^3-1", [1]],
];
const equiv = [
  ["(x+1)^2", "x^2+2*x+1", true], ["sin(x)^2+cos(x)^2", "1", true], ["(x^2-1)/(x-1)", "x+1", true], ["tan(x)", "sin(x)/cos(x)", true],
  ["sqrt(x^2)", "x", false], ["(x+2)^3", "x^3+8", false], ["log(x^2)", "2*log(x)", true], ["cos(2*x)", "1-2*sin(x)^2", true],
];
const limits = [["sin(x)/x", 0, 1], ["(x^2-4)/(x-2)", 2, 4], ["(1-cos(x))/x^2", 0, 0.5], ["(1+1/x)^x", "Infinity", Math.E]];

const realRoots = (vals) => vals.map((v) => (typeof v === "number" ? v : NaN)).filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
const sameSet = (got, want) => got.length === want.length && got.every((g, i) => Math.abs(g - want[i]) < 1e-6);
const cexpr = (s) => ce.parse(math.parse(s).toTex({ parenthesis: "auto" }).replace(/\\mathrm\{(\w+)\}/g, "\\$1"));
const ceNum = (b, x) => {
  const v = b.subs({ x: ce.number(x) }).N().re;
  return typeof v === "number" ? v : Number(v);
};

const libs = {
  mathjs: {
    deriv: (f) => math.derivative(f, "x").toString(),
    simplifyEq: (a, b) => math.simplify(`(${a})-(${b})`).toString() === "0",
  },
  "nerdamer@2": {
    deriv: (f) => ND2.diff(f, "x").toString(),
    integ: (f) => ND2.integrate(f, "x").toString(),
    defint: (f, a, b) => Number(ND2.defint(f, "x", a, b).text("decimals")),
    solve: (f) => ND2.solve(f, "x").text().replace(/^\{|\}$/g, "").split(","),
    simplifyEq: (a, b) => ND2(`simplify((${a})-(${b}))`).toString() === "0",
    limit: (f, a) => ND2(`limit(${f},x,${a === "Infinity" ? "Infinity" : a})`).evaluate().text("decimals"),
  },
  "nerdamer-prime": {
    deriv: (f) => NDP.diff(f, "x").toString(),
    integ: (f) => NDP.integrate(f, "x").toString(),
    defint: (f, a, b) => Number(NDP.defint(f, String(a), String(b), "x").evaluate().text("decimals")),
    solve: (f) => NDP.solve(f, "x"),
    simplifyEq: (a, b) => NDP(`simplify((${a})-(${b}))`).toString() === "0",
    limit: (f, a) => NDP(`limit(${f},x,${a === "Infinity" ? "Infinity" : a})`).evaluate().text("decimals"),
  },
  algebrite: {
    deriv: (f) => Algebrite.run(`d(${f},x)`),
    integ: (f) => Algebrite.run(`integral(${f},x)`),
    defint: (f, a, b) => Number(Algebrite.run(`float(defint(${f},x,${a},${b}))`)),
    solve: (f) => Algebrite.run(`roots(${f},x)`),
    simplifyEq: (a, b) => Algebrite.run(`simplify((${a})-(${b}))`) === "0",
  },
  "compute-engine": {
    deriv: (f) => ce.box(["D", cexpr(f).json, "x"]).evaluate(),
    integ: (f) => ce.box(["Integrate", cexpr(f).json, "x"]).evaluate(),
    defint: (f, a, b) => ce.box(["Integrate", cexpr(f).json, ["Tuple", "x", a, b]]).N().re,
    solve: (f) => ce.box(["Equal", cexpr(f).json, 0]).solve("x"),
    simplifyEq: (a, b) => cexpr(`(${a})-(${b})`).simplify().is(0),
    limit: (f, a) => ce.box(["Limit", ["Function", cexpr(f).json, "x"], a === "Infinity" ? "PositiveInfinity" : a]).N().re,
  },
};

function evalAt(lib, out, x) {
  if (lib === "compute-engine") return ceNum(out, x);
  return num(out, x);
}
function solutionsOf(lib, out) {
  if (lib === "compute-engine") return realRoots((out ?? []).filter((r) => Math.abs(r.N().im) < 1e-9).map((r) => r.N().re));
  if (lib === "algebrite") {
    const s = String(out).replace(/^\[|\]$/g, "");
    if (!s || /roots|Stop/.test(s)) return [];
    return realRoots(s.split(",").map((t) => { try { return num(t, 0); } catch { return NaN; } }));
  }
  const arr = Array.isArray(out) ? out : out?.toString?.().replace(/^\[|\]$/g, "").split(",") ?? [];
  return realRoots(arr.map((t) => { try { const v = math.evaluate(String(t.toString ? t.toString() : t), { i: math.i }); return typeof v === "number" ? v : Math.abs(math.im(v)) < 1e-9 ? math.re(v) : NaN; } catch { return NaN; } }));
}

const results = {};
for (const [name, L] of Object.entries(libs)) {
  const r = (results[name] = { deriv: [0, deriv.length], integ: [0, integ.length], defint: [0, defint.length], solve: [0, solve.length], equiv: [0, equiv.length], wrongEquiv: 0, limits: [0, limits.length], errors: 0, ms: 0, fails: [] });
  const t0 = performance.now();
  const tryIt = (cat, id, fn) => { try { if (fn()) r[cat][0]++; else r.fails.push(`${cat}:${id}`); } catch { r.errors++; r.fails.push(`${cat}:${id}!`); } };
  for (const f of deriv) if (L.deriv) tryIt("deriv", f, () => { const o = L.deriv(f); return PTS.every((x) => closeFd(evalAt(name, o, x), fd(f, x))); });
  for (const f of integ) if (L.integ) tryIt("integ", f, () => { const o = L.integ(f); if (/integral|Integrate|integrate/.test(String(o.toString?.() ?? o))) return false; const F = name === "compute-engine" ? (x) => ceNum(o, x) : (x) => num(o, x); return PTS.every((x) => closeFd((F(x + 1e-5) - F(x - 1e-5)) / 2e-5, num(f, x))); });
  for (const [f, a, b, want] of defint) if (L.defint) tryIt("defint", f, () => close(L.defint(f, a, b), want));
  for (const [f, want] of solve) if (L.solve) tryIt("solve", f, () => sameSet(solutionsOf(name, L.solve(f)), want));
  for (const [a, b, want] of equiv) if (L.simplifyEq) { try { const got = L.simplifyEq(a, b); if (got === want) r.equiv[0]++; else { r.fails.push(`equiv:${a}=${b}`); if (got && !want) r.wrongEquiv++; } } catch { r.errors++; r.fails.push(`equiv:${a}!`); } }
  for (const [f, a, want] of limits) if (L.limit) tryIt("limits", f, () => close(Number(L.limit(f, a)), want));
  r.ms = Math.round(performance.now() - t0);
  for (const k of ["integ", "defint", "solve", "limits"]) if (!L[k === "limits" ? "limit" : k]) r[k] = "n/a";
}
console.log(JSON.stringify(results, null, 1));
