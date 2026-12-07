// JSON compatible avec l'ancienne version (Flask `jsonify` en production) :
// json.dumps(obj, sort_keys=True, ensure_ascii=True, separators=(",", ":")) + "\n".
//
// L'analyse est sans perte : les nombres gardent leur écriture d'origine, pour reproduire
// exactement ce que Python en fait (1.0 reste un flottant, les grands entiers restent exacts).

export class PyNumber {
  constructor(readonly literal: string) {}
  get isInt() {
    return !/[.eE]/.test(this.literal);
  }
}

export type PyValue = null | boolean | string | PyNumber | PyValue[] | { [key: string]: PyValue };

export class JsonSyntaxError extends Error {
  constructor(
    message: string,
    readonly position: number,
  ) {
    super(message);
  }
}

/** Analyse un texte JSON sans perdre l'écriture des nombres. */
export function parseLossless(text: string): PyValue {
  let i = 0;
  const ws = () => {
    while (i < text.length && " \t\n\r".includes(text[i])) i++;
  };
  const fail = (msg: string): never => {
    throw new JsonSyntaxError(msg, i);
  };

  function value(): PyValue {
    ws();
    const ch = text[i];
    if (ch === "{") return object();
    if (ch === "[") return array();
    if (ch === '"') return string();
    if (ch === "-" || (ch >= "0" && ch <= "9")) return number();
    if (text.startsWith("true", i)) return (i += 4), true;
    if (text.startsWith("false", i)) return (i += 5), false;
    if (text.startsWith("null", i)) return (i += 4), null;
    return fail(ch === undefined ? "Fin de texte inattendue" : `Caractère inattendu « ${ch} »`);
  }

  function object() {
    const out: { [key: string]: PyValue } = {};
    i++;
    ws();
    if (text[i] === "}") return i++, out;
    for (;;) {
      ws();
      if (text[i] !== '"') fail("Clé attendue (entre guillemets)");
      const key = string();
      ws();
      if (text[i] !== ":") fail("« : » attendu");
      i++;
      out[key] = value();
      ws();
      if (text[i] === ",") {
        i++;
        continue;
      }
      if (text[i] === "}") return i++, out;
      fail("« , » ou « } » attendu");
    }
  }

  function array() {
    const out: PyValue[] = [];
    i++;
    ws();
    if (text[i] === "]") return i++, out;
    for (;;) {
      out.push(value());
      ws();
      if (text[i] === ",") {
        i++;
        continue;
      }
      if (text[i] === "]") return i++, out;
      fail("« , » ou « ] » attendu");
    }
  }

  function string() {
    const start = i;
    i++;
    while (i < text.length && text[i] !== '"') {
      if (text[i] === "\\") i++;
      else if (text.charCodeAt(i) < 0x20) fail("Caractère de contrôle dans une chaîne");
      i++;
    }
    if (i >= text.length) fail("Chaîne non terminée");
    i++;
    try {
      return JSON.parse(text.slice(start, i)) as string;
    } catch {
      return fail("Séquence d'échappement invalide");
    }
  }

  function number() {
    const m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(text.slice(i));
    if (!m) return fail("Nombre invalide");
    i += m[0].length;
    return new PyNumber(m[0]);
  }

  const result = value();
  ws();
  if (i < text.length) fail("Texte en trop après la valeur JSON");
  return result;
}

/** repr() d'un flottant Python. */
export function pyFloatRepr(x: number): string {
  if (Number.isNaN(x)) return "NaN";
  if (!Number.isFinite(x)) return x > 0 ? "Infinity" : "-Infinity";
  if (x === 0) return Object.is(x, -0) ? "-0.0" : "0.0";
  // Chiffres significatifs les plus courts (identiques entre JS et Python).
  const [mantissa, expPart] = x.toExponential().split("e");
  const exp = Number(expPart);
  const negative = mantissa.startsWith("-");
  const digits = mantissa.replace("-", "").replace(".", "");
  let out: string;
  if (exp >= -4 && exp < 16) {
    // Notation fixe (Python : -4 <= exposant < 16).
    if (exp < 0) out = "0." + "0".repeat(-exp - 1) + digits;
    else if (digits.length <= exp + 1) out = digits + "0".repeat(exp + 1 - digits.length) + ".0";
    else out = digits.slice(0, exp + 1) + "." + digits.slice(exp + 1);
  } else {
    const m = digits.length > 1 ? digits[0] + "." + digits.slice(1) : digits;
    out = `${m}e${exp < 0 ? "-" : "+"}${String(Math.abs(exp)).padStart(2, "0")}`;
  }
  return (negative ? "-" : "") + out;
}

function pyNumber(n: PyNumber): string {
  if (n.isInt) {
    const neg = n.literal.startsWith("-");
    const digits = n.literal.replace("-", "");
    return digits === "0" ? "0" : (neg ? "-" : "") + digits;
  }
  return pyFloatRepr(Number(n.literal));
}

/** Chaîne au format Python ensure_ascii=True. */
export function pyString(s: string): string {
  let out = '"';
  for (let k = 0; k < s.length; k++) {
    const c = s.charCodeAt(k);
    const ch = s[k];
    if (ch === '"') out += '\\"';
    else if (ch === "\\") out += "\\\\";
    else if (ch === "\n") out += "\\n";
    else if (ch === "\r") out += "\\r";
    else if (ch === "\t") out += "\\t";
    else if (ch === "\b") out += "\\b";
    else if (ch === "\f") out += "\\f";
    else if (c < 0x20 || c > 0x7e) out += "\\u" + c.toString(16).padStart(4, "0");
    else out += ch;
  }
  return out + '"';
}

/** Tri des clés comme Python : par point de code (et non par unité UTF-16). */
function compareCodePoints(a: string, b: string): number {
  const ia = a[Symbol.iterator]();
  const ib = b[Symbol.iterator]();
  for (;;) {
    const x = ia.next();
    const y = ib.next();
    if (x.done || y.done) return x.done && y.done ? 0 : x.done ? -1 : 1;
    const d = x.value.codePointAt(0)! - y.value.codePointAt(0)!;
    if (d) return d;
  }
}

/** Accepte une valeur issue de parseLossless ou une valeur JS ordinaire. */
export function pyDumps(v: unknown): string {
  if (v === null || v === undefined) return "null";
  if (v === true) return "true";
  if (v === false) return "false";
  if (v instanceof PyNumber) return pyNumber(v);
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : pyFloatRepr(v);
  if (typeof v === "string") return pyString(v);
  if (Array.isArray(v)) return "[" + v.map(pyDumps).join(",") + "]";
  const obj = v as Record<string, unknown>;
  const keys = Object.keys(obj).sort(compareCodePoints);
  return "{" + keys.map((k) => pyString(k) + ":" + pyDumps(obj[k])).join(",") + "}";
}

/** Corps exact d'une réponse Flask jsonify. */
export function jsonifyBody(v: unknown): string {
  return pyDumps(v) + "\n";
}

/** Convertit une valeur sans perte en valeur JS ordinaire. */
export function toPlain(v: PyValue): unknown {
  if (v instanceof PyNumber) return Number(v.literal);
  if (Array.isArray(v)) return v.map(toPlain);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toPlain(x)]));
  return v;
}

/**
 * Écriture indentée, clés dans l'ordre d'origine.
 * ascii=true : json.dump(obj, indent=2) de Python (fichiers de l'ancienne version).
 * ascii=false : texte lisible pour l'édition (accents gardés, nombres inchangés).
 */
export function pyDumpIndent(v: unknown, ascii = true, level = 0): string {
  const pad = "  ".repeat(level + 1);
  const end = "  ".repeat(level);
  const str = (s: string) => (ascii ? pyString(s) : JSON.stringify(s));
  if (Array.isArray(v)) {
    if (!v.length) return "[]";
    return "[\n" + v.map((x) => pad + pyDumpIndent(x, ascii, level + 1)).join(",\n") + "\n" + end + "]";
  }
  if (v && typeof v === "object" && !(v instanceof PyNumber)) {
    const entries = Object.entries(v as Record<string, unknown>);
    if (!entries.length) return "{}";
    return "{\n" + entries.map(([k, x]) => pad + str(k) + ": " + pyDumpIndent(x, ascii, level + 1)).join(",\n") + "\n" + end + "}";
  }
  if (typeof v === "string") return str(v);
  if (v instanceof PyNumber && !ascii) return v.literal;
  return pyDumps(v);
}
