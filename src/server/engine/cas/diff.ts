import { freeVariables, type Node } from "../expr/parser.ts";
import { bin, call, neg, num, simplify } from "./simplify.ts";

export class UnsupportedError extends Error {
  override readonly name = "UnsupportedError";
}

const dependsOn = (n: Node, x: string): boolean => freeVariables(n).has(x);

/**
 * Symbolic derivative d/dx by the standard rules. Functions without a
 * derivative everywhere (floor, round, min, …) raise UnsupportedError, so
 * the caller abstains instead of guessing. `log` is base 10, `ln` natural.
 */
export function differentiate(n: Node, x: string): Node {
  return simplify(d(n, x));
}

function d(n: Node, x: string): Node {
  if (!dependsOn(n, x)) return num(0);
  switch (n.kind) {
    case "num":
      return num(0);
    case "var":
      return num(n.name === x ? 1 : 0);
    case "neg":
      return neg(d(n.arg, x));
    case "bin": {
      const { left: f, right: g } = n;
      switch (n.op) {
        case "+":
        case "-":
          return bin(n.op, d(f, x), d(g, x));
        case "*":
          return bin("+", bin("*", d(f, x), g), bin("*", f, d(g, x)));
        case "/":
          return bin(
            "/",
            bin("-", bin("*", d(f, x), g), bin("*", f, d(g, x))),
            bin("^", g, num(2)),
          );
        case "^":
          if (!dependsOn(g, x))
            // d(f^c) = c f^(c-1) f'
            return bin("*", bin("*", g, bin("^", f, simplify(bin("-", g, num(1))))), d(f, x));
          if (!dependsOn(f, x))
            // d(c^g) = c^g ln(c) g'
            return bin("*", bin("*", n, call("ln", f)), d(g, x));
          // d(f^g) = f^g (g' ln f + g f'/f)
          return bin(
            "*",
            n,
            bin("+", bin("*", d(g, x), call("ln", f)), bin("/", bin("*", g, d(f, x)), f)),
          );
      }
      break;
    }
    case "call": {
      if (n.args.length !== 1) throw new UnsupportedError(`no derivative rule for ${n.fn}`);
      const u = n.args[0]!;
      const du = d(u, x);
      const chain = (outer: Node) => bin("*", outer, du);
      switch (n.fn) {
        case "sin":
          return chain(call("cos", u));
        case "cos":
          return chain(neg(call("sin", u)));
        case "tan":
          return chain(bin("/", num(1), bin("^", call("cos", u), num(2))));
        case "asin":
          return chain(bin("/", num(1), call("sqrt", bin("-", num(1), bin("^", u, num(2))))));
        case "acos":
          return chain(neg(bin("/", num(1), call("sqrt", bin("-", num(1), bin("^", u, num(2)))))));
        case "atan":
          return chain(bin("/", num(1), bin("+", num(1), bin("^", u, num(2)))));
        case "sinh":
          return chain(call("cosh", u));
        case "cosh":
          return chain(call("sinh", u));
        case "tanh":
          return chain(bin("/", num(1), bin("^", call("cosh", u), num(2))));
        case "sqrt":
          return chain(bin("/", num(1), bin("*", num(2), call("sqrt", u))));
        case "cbrt":
          return chain(bin("/", num(1), bin("*", num(3), bin("^", call("cbrt", u), num(2)))));
        case "exp":
          return chain(call("exp", u));
        case "ln":
          return chain(bin("/", num(1), u));
        case "log":
        case "log10":
          return chain(bin("/", num(1), bin("*", u, call("ln", num(10)))));
        case "log2":
          return chain(bin("/", num(1), bin("*", u, call("ln", num(2)))));
        case "abs":
          // d|u| = u/|u| · u', undefined at u = 0 (evaluation there throws).
          return chain(bin("/", u, call("abs", u)));
        default:
          throw new UnsupportedError(`no derivative rule for ${n.fn}`);
      }
    }
  }
  throw new UnsupportedError("unsupported expression");
}
