import type { Node } from "../expr/parser.ts";

const PREC: Record<string, number> = { "+": 1, "-": 1, "*": 2, "/": 2, "^": 4 };

function fmtNum(v: number): string {
  if (Number.isInteger(v)) return String(v);
  return String(Number(v.toPrecision(15)));
}

/** Prints an expression in the engine's own syntax; parse(print(n)) gives back n's value. */
export function print(n: Node): string {
  return p(n, 0);
}

function p(n: Node, parent: number): string {
  switch (n.kind) {
    case "num": {
      const s = fmtNum(n.value);
      return n.value < 0 && parent > 0 ? `(${s})` : s;
    }
    case "var":
      return n.name;
    case "neg": {
      const s = `-${p(n.arg, 3)}`;
      return parent >= 2 ? `(${s})` : s;
    }
    case "call":
      return `${n.fn}(${n.args.map((a) => p(a, 0)).join(", ")})`;
    case "bin": {
      const prec = PREC[n.op]!;
      // Left-associative: the right operand of - and / needs brackets at equal precedence.
      const left = p(n.left, n.op === "^" ? prec + 1 : prec);
      const right = p(n.right, n.op === "^" ? prec : prec + (n.op === "-" || n.op === "/" ? 1 : 0));
      const s = `${left} ${n.op} ${right}`.replace(/ \^ /g, "^");
      return prec < parent ? `(${s})` : s;
    }
  }
}
