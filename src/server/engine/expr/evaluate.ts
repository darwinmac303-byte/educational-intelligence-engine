import { ExprError, FUNCTIONS, parse, type Node } from "./parser.ts";

export type Scope = Readonly<Record<string, number>>;

const CONSTANTS: Scope = { pi: Math.PI, e: Math.E };

const IMPL: Record<string, (...a: number[]) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  sqrt: Math.sqrt,
  cbrt: Math.cbrt,
  abs: Math.abs,
  exp: Math.exp,
  ln: Math.log,
  log: Math.log10,
  log10: Math.log10,
  log2: Math.log2,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  min: Math.min,
  max: Math.max,
  atan2: Math.atan2,
  deg: (r) => (r * 180) / Math.PI,
  rad: (d) => (d * Math.PI) / 180,
};

/**
 * Evaluates a parsed expression. Throws ExprError for unknown names, wrong
 * arity or a non-finite result, so a domain error is never silently NaN.
 * Note: `log` is base 10 (Indian school convention); `ln` is natural log.
 */
export function evaluateNode(node: Node, scope: Scope = {}): number {
  const value = walk(node, scope);
  if (!Number.isFinite(value)) throw new ExprError("Result is not a finite number", 0);
  return value;
}

function walk(n: Node, scope: Scope): number {
  switch (n.kind) {
    case "num":
      return n.value;
    case "var": {
      const v = Object.hasOwn(scope, n.name) ? scope[n.name] : CONSTANTS[n.name];
      if (v === undefined) throw new ExprError(`Unknown name '${n.name}'`, 0);
      return v;
    }
    case "neg":
      return -walk(n.arg, scope);
    case "bin": {
      const a = walk(n.left, scope);
      const b = walk(n.right, scope);
      switch (n.op) {
        case "+":
          return a + b;
        case "-":
          return a - b;
        case "*":
          return a * b;
        case "/":
          if (b === 0) throw new ExprError("Division by zero", 0);
          return a / b;
        case "^":
          return a ** b;
      }
      break;
    }
    case "call": {
      const arity = FUNCTIONS.get(n.fn);
      const impl = IMPL[n.fn];
      if (arity === undefined || !impl) throw new ExprError(`Unknown function '${n.fn}'`, 0);
      if (n.args.length !== arity) throw new ExprError(`${n.fn} takes ${arity} argument(s)`, 0);
      return impl(...n.args.map((a) => walk(a, scope)));
    }
  }
  throw new ExprError("Invalid expression", 0);
}

export function evaluate(src: string, scope: Scope = {}): number {
  return evaluateNode(parse(src), scope);
}
