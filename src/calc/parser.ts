import { Decimal } from "decimal.js";
import { dec } from "./decimal.ts";

export interface FormulaContextValue {
  [key: string]: Decimal | number | string | null | undefined;
}

type FormulaFn = (ctx: FormulaContextValue) => Decimal;

const TOKEN_RE = /\s*(\d+(?:\.\d+)?|[A-Za-z_][A-Za-z0-9_]*|[-+*/%(),])/y;

function tokenize(input: string): string[] {
  const tokens: string[] = [];
  let pos = 0;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    TOKEN_RE.lastIndex = pos;
    const m = TOKEN_RE.exec(input);
    if (m && m.index === pos) {
      tokens.push(m[1]);
      pos += m[0].length;
      continue;
    }
    if (m) break; // end of string reached
    if (pos >= input.length) break;
    const ch = input[pos];
    if (/\s/.test(ch)) {
      pos += 1;
      continue;
    }
    throw new Error(`Invalid character in formula: "${ch}"`);
  }
  return tokens;
}

function evaluateTokens(tokens: string[], ctx: FormulaContextValue): Decimal {
  let idx = 0;

  function peek(): string | undefined {
    return tokens[idx];
  }
  function next(): string | undefined {
    return tokens[idx++];
  }

  function parseExpression(): Decimal {
    let value = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const op = next();
      const rhs = parseTerm();
      value = op === "+" ? value.plus(rhs) : value.minus(rhs);
    }
    return value;
  }

  function parseTerm(): Decimal {
    let value = parseUnary();
    while (peek() === "*" || peek() === "/") {
      const op = next();
      const rhs = parseUnary();
      value = op === "*" ? value.times(rhs) : value.div(rhs);
    }
    return value;
  }

  function parseUnary(): Decimal {
    const token = peek();
    if (token === "-") {
      next();
      return parseUnary().times(-1);
    }
    if (token === "+") {
      next();
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): Decimal {
    const token = next();
    if (token === undefined) throw new Error("Unexpected end of formula");
    if (token === "(") {
      const value = parseExpression();
      if (next() !== ")") throw new Error("Missing closing parenthesis in formula");
      let result = value;
      while (peek() === "%") {
        next();
        result = result.div(100);
      }
      return result;
    }
    if (token === ")") throw new Error("Unexpected closing parenthesis in formula");
    if (/^\d/.test(token)) {
      let value = new Decimal(token);
      while (peek() === "%") {
        next();
        value = value.div(100);
      }
      return value;
    }
    if (/^[A-Za-z_]/.test(token)) {
      const varName = token;
      let value = new Decimal(ctx[varName] ?? 0);
      while (peek() === "%") {
        next();
        value = value.div(100);
      }
      return value;
    }
    throw new Error(`Unexpected token in formula: "${token}"`);
  }

  const result = parseExpression();
  if (idx < tokens.length) throw new Error(`Unexpected token in formula: "${tokens[idx]}"`);
  return result;
}

/**
 * Safe formula parser. Supports + - * / %, parentheses, numbers and named
 * variables (for example `Qty * Rate * (1 + Wastage%)`).
 */
export function parseFormula(input: string): FormulaFn {
  const tokens = tokenize(input);
  const evaluate = (ctx: FormulaContextValue): Decimal => evaluateTokens(tokens, ctx);
  return evaluate;
}

/** Evaluate a formula string against a context. Throws on invalid formulas. */
export function evalFormula(input: string, ctx: FormulaContextValue): Decimal {
  return parseFormula(input)(ctx);
}

export { dec };
