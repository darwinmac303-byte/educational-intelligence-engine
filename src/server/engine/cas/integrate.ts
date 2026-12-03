import { freeVariables, type Node } from "../expr/parser.ts";
import { differentiate, UnsupportedError } from "./diff.ts";
import { bin, call, neg, num, simplify, v } from "./simplify.ts";
import { polyCoefficients, polyDegree } from "./numeric.ts";

/**
 * Antiderivatives from a small table, term by term: polynomials, x^n,
 * 1/x, and sin/cos/exp/1/(1+u²)/1/sqrt(1-u²) of a linear argument u = a·x + b.
 * Anything else raises UnsupportedError. The caller must still check the
 * result by differentiating it (the CAS facade does).
 */
export function antiderivative(f: Node, x: string): Node {
  return simplify(integ(f, x));
}

const has = (n: Node, x: string) => freeVariables(n).has(x);

/** For a linear u = a·x + b, returns a (a constant node), else undefined. */
function linearSlope(u: Node, x: string): Node | undefined {
  let du: Node;
  try {
    du = differentiate(u, x);
  } catch {
    return undefined;
  }
  return has(du, x) ? undefined : du;
}

function integ(f: Node, x: string): Node {
  if (!has(f, x)) return bin("*", f, v(x));
  switch (f.kind) {
    case "var":
      return bin("/", bin("^", v(x), num(2)), num(2));
    case "neg":
      return neg(integ(f.arg, x));
    case "bin": {
      if (f.op === "+" || f.op === "-") return bin(f.op, integ(f.left, x), integ(f.right, x));
      if (f.op === "*") {
        if (!has(f.left, x)) return bin("*", f.left, integ(f.right, x));
        if (!has(f.right, x)) return bin("*", f.right, integ(f.left, x));
      }
      if (f.op === "/" && !has(f.right, x)) return bin("/", integ(f.left, x), f.right);
      if (f.op === "/" && !has(f.left, x)) {
        const g = f.right;
        // c / u with u linear → c ln|u| / a
        const a = linearSlope(g, x);
        if (a) return bin("*", bin("/", f.left, a), call("ln", call("abs", g)));
        // c / (1 + x^2) → c atan(x)
        const deg = polyDegree(g, x);
        if (deg === 2) {
          const c = polyCoefficients(g, x, 2);
          if (c && c[1] === 0 && c[0]! > 0 && c[2]! > 0) {
            // ∫ k/(p + q x²) = k/sqrt(pq) · atan(x sqrt(q/p))
            const [p, , q] = c as [number, number, number];
            return bin(
              "*",
              bin("/", f.left, num(Math.sqrt(p * q))),
              call("atan", bin("*", num(Math.sqrt(q / p)), v(x))),
            );
          }
        }
      }
      if (f.op === "^" && !has(f.right, x)) {
        const a = linearSlope(f.left, x);
        if (a && f.right.kind === "num") {
          const nn = f.right.value;
          if (nn === -1) return bin("/", call("ln", call("abs", f.left)), a);
          return bin("/", bin("^", f.left, num(nn + 1)), bin("*", a, num(nn + 1)));
        }
      }
      // Polynomials of any shape (products, powers) by coefficients.
      const deg = polyDegree(f, x);
      if (deg !== undefined && deg <= 8) {
        const c = polyCoefficients(f, x, deg);
        if (c)
          return c.reduce<Node>(
            (s, k, j) =>
              k === 0 ? s : bin("+", s, bin("*", num(k / (j + 1)), bin("^", v(x), num(j + 1)))),
            num(0),
          );
      }
      break;
    }
    case "call": {
      if (f.args.length !== 1) break;
      const u = f.args[0]!;
      const a = linearSlope(u, x);
      if (!a) break;
      const over = (g: Node) => bin("/", g, a);
      switch (f.fn) {
        case "sin":
          return over(neg(call("cos", u)));
        case "cos":
          return over(call("sin", u));
        case "exp":
          return over(call("exp", u));
        case "sinh":
          return over(call("cosh", u));
        case "cosh":
          return over(call("sinh", u));
        case "sqrt":
          return over(bin("*", num(2 / 3), bin("^", u, num(1.5))));
      }
      break;
    }
  }
  throw new UnsupportedError("no antiderivative in the table");
}
