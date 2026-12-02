/**
 * A small, safe expression language for answers and reference solutions.
 *
 * It never calls `eval` or `Function`. Grammar (precedence low → high):
 *   expr    := term (('+' | '-') term)*
 *   term    := unary (('*' | '/') unary | implicit-mul unary)*
 *   unary   := ('+' | '-') unary | power
 *   power   := call ('^' unary)?            (right-associative)
 *   call    := IDENT '(' expr (',' expr)* ')' | primary
 *   primary := NUMBER | IDENT | '(' expr ')'
 * Implicit multiplication is accepted between a number or ')' and an
 * identifier or '(' ("2x", "3(x+1)", "(a)(b)"), as students write it.
 */

export type Node =
  | { readonly kind: "num"; readonly value: number }
  | { readonly kind: "var"; readonly name: string }
  | { readonly kind: "neg"; readonly arg: Node }
  | {
      readonly kind: "bin";
      readonly op: "+" | "-" | "*" | "/" | "^";
      readonly left: Node;
      readonly right: Node;
    }
  | { readonly kind: "call"; readonly fn: string; readonly args: readonly Node[] };

export class ExprError extends Error {
  readonly position: number;
  constructor(message: string, position: number) {
    super(message);
    this.position = position;
    this.name = "ExprError";
  }
}

type Token =
  | { t: "num"; v: number; p: number }
  | { t: "id"; v: string; p: number }
  | { t: "op"; v: string; p: number }
  | { t: "end"; p: number };

const MAX_LENGTH = 2000;
const MAX_DEPTH = 100;

function tokenize(src: string): Token[] {
  if (src.length > MAX_LENGTH) throw new ExprError("Expression is too long", 0);
  const tokens: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i] as string;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const num = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i));
    if (num) {
      tokens.push({ t: "num", v: Number(num[0]), p: i });
      i += num[0].length;
      continue;
    }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
    if (id) {
      tokens.push({ t: "id", v: id[0], p: i });
      i += id[0].length;
      continue;
    }
    if (c === "*" && src[i + 1] === "*") {
      tokens.push({ t: "op", v: "^", p: i });
      i += 2;
      continue;
    }
    if ("+-*/^(),".includes(c)) {
      tokens.push({ t: "op", v: c, p: i });
      i++;
      continue;
    }
    if (c === "÷") {
      tokens.push({ t: "op", v: "/", p: i });
      i++;
      continue;
    }
    if (c === "×" || c === "·") {
      tokens.push({ t: "op", v: "*", p: i });
      i++;
      continue;
    }
    if (c === "−") {
      tokens.push({ t: "op", v: "-", p: i });
      i++;
      continue;
    }
    throw new ExprError(`Unexpected character '${c}'`, i);
  }
  tokens.push({ t: "end", p: src.length });
  return tokens;
}

export function parse(src: string): Node {
  const tokens = tokenize(src);
  let pos = 0;
  let depth = 0;
  const peek = () => tokens[pos] as Token;
  const next = () => tokens[pos++] as Token;
  const isOp = (v: string) => {
    const tok = peek();
    return tok.t === "op" && tok.v === v;
  };
  const expectOp = (v: string) => {
    const tok = next();
    if (tok.t !== "op" || tok.v !== v) throw new ExprError(`Expected '${v}'`, tok.p);
  };
  const enter = () => {
    if (++depth > MAX_DEPTH) throw new ExprError("Expression is nested too deeply", peek().p);
  };

  function expr(): Node {
    enter();
    let left = term();
    while (isOp("+") || isOp("-")) {
      const op = (next() as { v: "+" | "-" }).v;
      left = { kind: "bin", op, left, right: term() };
    }
    depth--;
    return left;
  }

  function startsOperand(tok: Token): boolean {
    return tok.t === "id" || tok.t === "num" || (tok.t === "op" && tok.v === "(");
  }

  function term(): Node {
    let left = unary();
    for (;;) {
      if (isOp("*") || isOp("/")) {
        const op = (next() as { v: "*" | "/" }).v;
        left = { kind: "bin", op, left, right: unary() };
      } else if (startsOperand(peek()) && pos > 0) {
        const prev = tokens[pos - 1] as Token;
        const prevEndsOperand =
          prev.t === "num" || prev.t === "id" || (prev.t === "op" && prev.v === ")");
        // Juxtaposition multiplies: "2x", "2(x)", "(a)(b)", "u sin(t)", "x y".
        // A name written straight after a function name ("sin x") is rejected
        // by the call parser, so "x y" never hides a missing bracket.
        if (!prevEndsOperand) break;
        if (prev.t === "num" && peek().t === "num")
          throw new ExprError("Unexpected number", peek().p);
        left = { kind: "bin", op: "*", left, right: unary() };
      } else break;
    }
    return left;
  }

  function unary(): Node {
    if (isOp("-")) {
      next();
      enter();
      const arg = unary();
      depth--;
      return { kind: "neg", arg };
    }
    if (isOp("+")) {
      next();
      return unary();
    }
    return power();
  }

  function power(): Node {
    const base = call();
    if (isOp("^")) {
      next();
      enter();
      const exponent = unary();
      depth--;
      return { kind: "bin", op: "^", left: base, right: exponent };
    }
    return base;
  }

  function call(): Node {
    const tok = peek();
    if (
      tok.t === "id" &&
      tokens[pos + 1]?.t === "op" &&
      (tokens[pos + 1] as { v: string }).v === "(" &&
      FUNCTIONS.has(tok.v)
    ) {
      next();
      next();
      const args = [expr()];
      while (isOp(",")) {
        next();
        args.push(expr());
      }
      expectOp(")");
      return { kind: "call", fn: tok.v, args };
    }
    return primary();
  }

  function primary(): Node {
    const tok = next();
    if (tok.t === "num") return { kind: "num", value: tok.v };
    if (tok.t === "id") return { kind: "var", name: tok.v };
    if (tok.t === "op" && tok.v === "(") {
      const inner = expr();
      expectOp(")");
      return inner;
    }
    throw new ExprError(
      tok.t === "end" ? "Unexpected end of expression" : `Unexpected '${tok.v}'`,
      tok.p,
    );
  }

  const tree = expr();
  if (peek().t !== "end") throw new ExprError("Unexpected input after expression", peek().p);
  return tree;
}

/** Functions the language knows, with their arity. */
export const FUNCTIONS: ReadonlyMap<string, number> = new Map([
  ["sin", 1],
  ["cos", 1],
  ["tan", 1],
  ["asin", 1],
  ["acos", 1],
  ["atan", 1],
  ["sinh", 1],
  ["cosh", 1],
  ["tanh", 1],
  ["sqrt", 1],
  ["cbrt", 1],
  ["abs", 1],
  ["exp", 1],
  ["ln", 1],
  ["log", 1],
  ["log10", 1],
  ["log2", 1],
  ["floor", 1],
  ["ceil", 1],
  ["round", 1],
  ["min", 2],
  ["max", 2],
  ["atan2", 2],
  ["deg", 1],
  ["rad", 1],
]);

/** Names of variables used by an expression (constants excluded). */
export function freeVariables(
  node: Node,
  constants: ReadonlySet<string> = CONSTANT_NAMES,
): Set<string> {
  const out = new Set<string>();
  const walk = (n: Node): void => {
    switch (n.kind) {
      case "var":
        if (!constants.has(n.name)) out.add(n.name);
        return;
      case "neg":
        return walk(n.arg);
      case "bin":
        walk(n.left);
        return walk(n.right);
      case "call":
        return n.args.forEach(walk);
      case "num":
        return;
    }
  };
  walk(node);
  return out;
}

export const CONSTANT_NAMES: ReadonlySet<string> = new Set(["pi", "e"]);
