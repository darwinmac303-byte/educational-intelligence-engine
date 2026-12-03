import type { Node } from "../expr/parser.ts";

/**
 * Light, always-safe simplification: constant folding and identities that
 * hold everywhere the original is defined (x+0, x*1, x*0 → 0 only for a
 * finite x, x^1, x^0 → 1, --x). It never cancels factors or applies
 * identities with domain conditions (no (x^2-1)/(x-1) → x+1).
 */
export const num = (value: number): Node => ({ kind: "num", value });
export const v = (name: string): Node => ({ kind: "var", name });
export const bin = (op: "+" | "-" | "*" | "/" | "^", left: Node, right: Node): Node => ({
  kind: "bin",
  op,
  left,
  right,
});
export const call = (fn: string, ...args: Node[]): Node => ({ kind: "call", fn, args });
export const neg = (arg: Node): Node => ({ kind: "neg", arg });

const isNum = (n: Node, value?: number): n is { kind: "num"; value: number } =>
  n.kind === "num" && (value === undefined || n.value === value);

export function simplify(n: Node): Node {
  switch (n.kind) {
    case "num":
    case "var":
      return n;
    case "neg": {
      const a = simplify(n.arg);
      if (isNum(a)) return num(-a.value);
      if (a.kind === "neg") return a.arg;
      return neg(a);
    }
    case "call":
      return call(n.fn, ...n.args.map(simplify));
    case "bin": {
      const l = simplify(n.left);
      const r = simplify(n.right);
      if (isNum(l) && isNum(r)) {
        const value =
          n.op === "+"
            ? l.value + r.value
            : n.op === "-"
              ? l.value - r.value
              : n.op === "*"
                ? l.value * r.value
                : n.op === "/"
                  ? r.value === 0
                    ? NaN
                    : l.value / r.value
                  : l.value ** r.value;
        if (Number.isFinite(value)) return num(value);
        return bin(n.op, l, r);
      }
      switch (n.op) {
        case "+":
          if (isNum(l, 0)) return r;
          if (isNum(r, 0)) return l;
          if (r.kind === "neg") return simplify(bin("-", l, r.arg));
          if (isNum(r) && r.value < 0) return bin("-", l, num(-r.value));
          return bin("+", l, r);
        case "-":
          if (isNum(r, 0)) return l;
          if (isNum(l, 0)) return simplify(neg(r));
          if (r.kind === "neg") return simplify(bin("+", l, r.arg));
          return bin("-", l, r);
        case "*":
          if (isNum(l, 1)) return r;
          if (isNum(r, 1)) return l;
          if (isNum(l, -1)) return simplify(neg(r));
          if (isNum(r, -1)) return simplify(neg(l));
          // 0 * f is 0 wherever f is defined; derivatives only use it on defined terms.
          if (isNum(l, 0) || isNum(r, 0)) return num(0);
          if (isNum(r) && !isNum(l)) return bin("*", r, l);
          if (isNum(l) && r.kind === "bin" && r.op === "*" && isNum(r.left))
            return bin("*", num(l.value * r.left.value), r.right);
          return bin("*", l, r);
        case "/":
          if (isNum(r, 1)) return l;
          if (isNum(l, 0) && !isNum(r, 0)) return num(0);
          return bin("/", l, r);
        case "^":
          if (isNum(r, 1)) return l;
          if (isNum(r, 0)) return num(1);
          return bin("^", l, r);
      }
    }
  }
}
