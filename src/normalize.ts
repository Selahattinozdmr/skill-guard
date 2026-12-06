/**
 * Normalization helpers. Everything here is pure string work: no evaluation,
 * no network, no imports of scanned code.
 */

const INVISIBLE_NAMES: Record<number, string> = {
  0x00ad: "soft hyphen",
  0x061c: "arabic letter mark",
  0x180e: "mongolian vowel separator",
  0x200b: "zero width space",
  0x200c: "zero width non-joiner",
  0x200d: "zero width joiner",
  0x200e: "left-to-right mark",
  0x200f: "right-to-left mark",
  0x202a: "left-to-right embedding",
  0x202b: "right-to-left embedding",
  0x202c: "pop directional formatting",
  0x202d: "left-to-right override",
  0x202e: "right-to-left override",
  0x2060: "word joiner",
  0x2061: "function application",
  0x2062: "invisible times",
  0x2063: "invisible separator",
  0x2064: "invisible plus",
  0x2066: "left-to-right isolate",
  0x2067: "right-to-left isolate",
  0x2068: "first strong isolate",
  0x2069: "pop directional isolate",
  0xfeff: "byte order mark",
  0xfff9: "interlinear annotation anchor",
  0xfffa: "interlinear annotation separator",
  0xfffb: "interlinear annotation terminator",
};

export interface InvisibleChar {
  index: number;
  char: string;
  name: string;
}

const INVISIBLE_TEST =
  /[\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\ufff9-\ufffb]/;

export function findInvisible(text: string): InvisibleChar[] {
  if (!INVISIBLE_TEST.test(text)) return [];
  const out: InvisibleChar[] = [];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const name = INVISIBLE_NAMES[code];
    if (name) out.push({ index: i, char: text[i] as string, name });
  }
  return out;
}

export interface DecodedRange {
  start: number;
  end: number;
  label: string;
  sourceLine: number;
}

export interface NormalizedText {
  text: string;
  decoded: DecodedRange[];
  invisible: InvisibleChar[];
}

const BASE64_RE = /[A-Za-z0-9+/_-]{20,}={0,2}/g;
const HEX_RE = /(?:\\x[0-9a-fA-F]{2}){4,}/g;

function printableRatio(s: string): number {
  if (s.length === 0) return 0;
  let printable = 0;
  for (const ch of s) {
    const code = ch.codePointAt(0) as number;
    if (
      code === 9 ||
      code === 10 ||
      code === 13 ||
      (code >= 0x20 && code !== 0x7f && code !== 0xfffd)
    ) {
      printable++;
    }
  }
  return printable / s.length;
}

export function tryDecodeBase64(token: string): string | null {
  const compact = token.replace(/\s+/g, "");
  if (compact.length < 20 || compact.length > 65536) return null;
  const normalized = compact.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(padded)) return null;
  let decoded: string;
  try {
    decoded = Buffer.from(padded, "base64").toString("utf8");
  } catch {
    return null;
  }
  if (decoded.length < 8) return null;
  if (printableRatio(decoded) < 0.95) return null;
  // Reject byte soup that happens to be printable but has no structure.
  if (!/[A-Za-z]{3,}/.test(decoded)) return null;
  // Reject tokens that are just hashes / ids: base64 of arbitrary bytes is
  // usually not valid text; require some whitespace or code punctuation.
  if (!/[\s"'`$(){};|&<>/\\=:.,-]/.test(decoded)) return null;
  return decoded;
}

export function tryDecodeHex(token: string): string | null {
  const bytes = token.match(/\\x([0-9a-fA-F]{2})/g);
  if (!bytes || bytes.length < 4) return null;
  const decoded = bytes
    .map((b) => String.fromCharCode(parseInt(b.slice(2), 16)))
    .join("");
  if (printableRatio(decoded) < 0.95) return null;
  return decoded;
}

/**
 * Normalizes a snippet for rule matching:
 * - joins backslash line continuations while preserving offsets
 * - detects invisible/bidi characters
 * - appends decoded base64 and \x hex payloads as tagged text
 */
export function normalizeText(
  raw: string,
  options: { decode?: boolean } = {},
): NormalizedText {
  const invisible = findInvisible(raw);
  // Preserve length: replace backslash-newline with spaces so line numbers of
  // later matches stay aligned with the original snippet.
  let text = raw.includes("\\")
    ? raw.replace(/\\\r?\n/g, (m) => " ".repeat(m.length))
    : raw;

  const decoded: DecodedRange[] = [];
  const appends: string[] = [];
  const decode = options.decode ?? true;

  const append = (label: string, value: string, sourceLine: number) => {
    // Decoded payloads are appended after one newline; record the offset.
    const block = `\n[decoded:${label}] ${value}`;
    const start = text.length + appends.join("").length;
    appends.push(block);
    decoded.push({ start, end: start + block.length, label, sourceLine });
  };

  if (decode) {
    BASE64_RE.lastIndex = 0;
    for (const match of raw.matchAll(BASE64_RE)) {
      const token = match[0];
      const value = tryDecodeBase64(token);
      if (value === null) continue;
      const sourceLine = 1 + countNewlines(raw, match.index ?? 0);
      append("base64", value, sourceLine);
    }

    HEX_RE.lastIndex = 0;
    for (const match of raw.matchAll(HEX_RE)) {
      const token = match[0];
      const value = tryDecodeHex(token);
      if (value === null) continue;
      const sourceLine = 1 + countNewlines(raw, match.index ?? 0);
      append("hex", value, sourceLine);
    }
  }

  text += appends.join("");
  return { text, decoded, invisible };
}

export function countNewlines(text: string, upTo: number): number {
  let count = 0;
  const end = Math.min(upTo, text.length);
  for (let i = 0; i < end; i++) {
    if (text.charCodeAt(i) === 10) count++;
  }
  return count;
}
