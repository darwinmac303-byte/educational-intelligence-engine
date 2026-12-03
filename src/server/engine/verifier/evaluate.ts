/**
 * EIE-04's own expression evaluator.
 *
 * Deliberately separate from `../expr/` (the parser and evaluator EIE-03
 * uses): a bug there must not be repeated here, so a re-computation with
 * this file is evidence independent of the solver's arithmetic (ADR-030).
 * It shares no code with `../expr/` and is written to read the same
 * language (× ÷ − accepted; a name before "(" that is not a function is
 * implicit multiplication, as in `../expr/`):
 *
 *   sum     := product (('+' | '-') product)*
 *   product := signed (('*' | '/') signed | <implicit> signed)*
 *   signed  := ('+' | '-') signed | power
 *   power   := atom ('^' | '**') signed       (right-associative; -x^2 = -(x^2))
 *   atom    := number | name | name '(' sum (',' sum)* ')' | '(' sum ')'
 *
 * `log` is base 10 and `ln` natural, as in the rest of EIE.
 */

export class VerifierExprError extends Error {}

type Ast =
  | { readonly t: "n"; readonly v: number }
  | { readonly t: "id"; readonly name: string }
  | { readonly t: "neg"; readonly a: Ast }
  | { readonly t: "op"; readonly op: string; readonly l: Ast; readonly r: Ast }
  | { readonly t: "fn"; readonly name: string; readonly args: readonly Ast[] };

const FN: Readonly<Record<string, { readonly n: number; readonly f: (...x: number[]) => number }>> =
  {
    sqrt: { n: 1, f: (x) => (x < 0 ? NaN : Math.sqrt(x)) },
    cbrt: { n: 1, f: Math.cbrt },
    abs: { n: 1, f: Math.abs },
    exp: { n: 1, f: Math.exp },
    ln: { n: 1, f: (x) => (x <= 0 ? NaN : Math.log(x)) },
    log: { n: 1, f: (x) => (x <= 0 ? NaN : Math.log(x) / Math.LN10) },
    log10: { n: 1, f: (x) => (x <= 0 ? NaN : Math.log(x) / Math.LN10) },
    log2: { n: 1, f: (x) => (x <= 0 ? NaN : Math.log(x) / Math.LN2) },
    sin: { n: 1, f: Math.sin },
    cos: { n: 1, f: Math.cos },
    tan: { n: 1, f: Math.tan },
    asin: { n: 1, f: Math.asin },
    acos: { n: 1, f: Math.acos },
    atan: { n: 1, f: Math.atan },
    sinh: { n: 1, f: Math.sinh },
    cosh: { n: 1, f: Math.cosh },
    tanh: { n: 1, f: Math.tanh },
    atan2: { n: 2, f: Math.atan2 },
    min: { n: 2, f: Math.min },
    max: { n: 2, f: Math.max },
    floor: { n: 1, f: Math.floor },
    ceil: { n: 1, f: Math.ceil },
    round: { n: 1, f: Math.round },
    deg: { n: 1, f: (r) => (r * 180) / Math.PI },
    rad: { n: 1, f: (d) => (d * Math.PI) / 180 },
  };

const NAMED: Readonly<Record<string, number>> = { pi: Math.PI, e: Math.E };

type Tok = { readonly k: "num" | "name" | "sym"; readonly s: string };

function lex(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src.charAt(i);
    if (c === " " || c === "\t" || c === "\n") {
      i++;
      continue;
    }
    const num = /^(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?/.exec(src.slice(i));
    if (num) {
      out.push({ k: "num", s: num[0] });
      i += num[0].length;
      continue;
    }
    const name = /^[A-Za-z_][A-Za-z_0-9]*/.exec(src.slice(i));
    if (name) {
      out.push({ k: "name", s: name[0] });
      i += name[0].length;
      continue;
    }
    if (src.startsWith("**", i)) {
      out.push({ k: "sym", s: "^" });
      i += 2;
      continue;
    }
    const mapped = c === "×" ? "*" : c === "÷" ? "/" : c === "−" ? "-" : c;
    if ("+-*/^(),".includes(mapped)) {
      out.push({ k: "sym", s: mapped });
      i++;
      continue;
    }
    throw new VerifierExprError(`unexpected character ${JSON.stringify(c)}`);
  }
  return out;
}

export function parseVerifierExpr(src: string): Ast {
  const toks = lex(src);
  let p = 0;
  const peek = () => toks[p];
  const isSym = (s: string) => peek()?.k === "sym" && peek()?.s === s;
  const expect = (s: string) => {
    if (!isSym(s)) throw new VerifierExprError(`expected ${s}`);
    p++;
  };
  const startsAtom = () => {
    const t = peek();
    return !!t && (t.k !== "sym" || t.s === "(");
  };

  function sum(): Ast {
    let l = product();
    while (isSym("+") || isSym("-")) {
      const op = toks[p++]!.s;
      l = { t: "op", op, l, r: product() };
    }
    return l;
  }
  function product(): Ast {
    let l = signed();
    for (;;) {
      if (isSym("*") || isSym("/")) {
        const op = toks[p++]!.s;
        l = { t: "op", op, l, r: signed() };
      } else if (startsAtom()) {
        l = { t: "op", op: "*", l, r: signed() };
      } else return l;
    }
  }
  function signed(): Ast {
    if (isSym("-")) {
      p++;
      return { t: "neg", a: signed() };
    }
    if (isSym("+")) {
      p++;
      return signed();
    }
    return power();
  }
  function power(): Ast {
    const base = atom();
    if (isSym("^")) {
      p++;
      return { t: "op", op: "^", l: base, r: signed() };
    }
    return base;
  }
  function atom(): Ast {
    const t = peek();
    if (!t) throw new VerifierExprError("unexpected end");
    if (t.k === "num") {
      p++;
      return { t: "n", v: Number(t.s) };
    }
    if (t.k === "name") {
      p++;
      if (isSym("(") && t.s in FN) {
        p++;
        const args = [sum()];
        while (isSym(",")) {
          p++;
          args.push(sum());
        }
        expect(")");
        return { t: "fn", name: t.s, args };
      }
      return { t: "id", name: t.s };
    }
    if (t.s === "(") {
      p++;
      const e = sum();
      expect(")");
      return e;
    }
    throw new VerifierExprError(`unexpected ${t.s}`);
  }

  const ast = sum();
  if (p !== toks.length) throw new VerifierExprError("trailing input");
  return ast;
}

/** Names an expression reads (functions and pi/e excluded). */
export function namesIn(src: string): Set<string> {
  const out = new Set<string>();
  const walk = (a: Ast): void => {
    if (a.t === "id") {
      if (!(a.name in NAMED)) out.add(a.name);
    } else if (a.t === "neg") walk(a.a);
    else if (a.t === "op") {
      walk(a.l);
      walk(a.r);
    } else if (a.t === "fn") a.args.forEach(walk);
  };
  walk(parseVerifierExpr(src));
  return out;
}

function run(a: Ast, scope: ReadonlyMap<string, number>): number {
  switch (a.t) {
    case "n":
      return a.v;
    case "id": {
      const v = scope.get(a.name) ?? NAMED[a.name];
      if (v === undefined) throw new VerifierExprError(`unknown name ${a.name}`);
      return v;
    }
    case "neg":
      return -run(a.a, scope);
    case "op": {
      const l = run(a.l, scope);
      const r = run(a.r, scope);
      if (a.op === "+") return l + r;
      if (a.op === "-") return l - r;
      if (a.op === "*") return l * r;
      if (a.op === "/") return r === 0 ? NaN : l / r;
      return Math.pow(l, r);
    }
    case "fn": {
      const fn = FN[a.name];
      if (!fn) throw new VerifierExprError(`unknown function ${a.name}`);
      if (fn.n !== a.args.length)
        throw new VerifierExprError(`${a.name} takes ${fn.n} argument(s)`);
      return fn.f(...a.args.map((x) => run(x, scope)));
    }
  }
}

/** Evaluates `src`; a non-finite result (domain error, 0 divisor) is an error, never NaN. */
export function evalVerifierExpr(src: string, scope: ReadonlyMap<string, number>): number {
  const v = run(parseVerifierExpr(src), scope);
  if (!Number.isFinite(v)) throw new VerifierExprError("not a finite number");
  return v;
}
