import type { FileEntry, Finding, Rule, Unit } from "./types.js";
import { countNewlines } from "./normalize.js";

interface IgnoreDirective {
  line: number;
  ruleId: string | null;
}

const IGNORE_RE = /skill-guard-ignore(?:\s+([A-Z]+-\d{3}))?/;

export function collectIgnores(files: FileEntry[]): Map<string, IgnoreDirective[]> {
  const map = new Map<string, IgnoreDirective[]>();
  for (const file of files) {
    const lines = file.text.split(/\r?\n/);
    const directives: IgnoreDirective[] = [];
    for (let i = 0; i < lines.length; i++) {
      const match = IGNORE_RE.exec(lines[i] ?? "");
      if (match) {
        directives.push({ line: i + 1, ruleId: match[1] ?? null });
      }
    }
    if (directives.length > 0) map.set(file.rel, directives);
  }
  return map;
}

function isSuppressed(
  ignores: Map<string, IgnoreDirective[]>,
  finding: Finding,
): boolean {
  const directives = ignores.get(finding.file);
  if (!directives) return false;
  return directives.some(
    (d) =>
      d.line <= finding.line &&
      d.line >= finding.line - 2 &&
      (d.ruleId === null || d.ruleId === finding.ruleId),
  );
}

const CONTROL_NAMES: Record<string, string> = {
  "\u200b": "<U+200B>",
  "\u200c": "<U+200C>",
  "\u200d": "<U+200D>",
  "\u200e": "<U+200E>",
  "\u200f": "<U+200F>",
  "\u202a": "<U+202A>",
  "\u202b": "<U+202B>",
  "\u202c": "<U+202C>",
  "\u202d": "<U+202D>",
  "\u202e": "<U+202E>",
  "\u2060": "<U+2060>",
  "\u2066": "<U+2066>",
  "\u2067": "<U+2067>",
  "\u2068": "<U+2068>",
  "\u2069": "<U+2069>",
  "\ufeff": "<U+FEFF>",
  "\u00ad": "<U+00AD>",
};

export function makeEvidence(text: string, index: number, max = 220): string {
  const start = text.lastIndexOf("\n", Math.max(0, index - 1)) + 1;
  const end = text.indexOf("\n", index);
  let line = text.slice(start, end === -1 ? undefined : end).trim();
  line = line.replace(
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\u00ad]/g,
    (ch) => CONTROL_NAMES[ch] ?? `<U+${(ch.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}>`,
  );
  if (line.length > max) line = `${line.slice(0, max - 1)}\u2026`;
  return line;
}

function unitLocation(unit: Unit, index: number): { line: number; evidence: string; decoded?: string } {
  const rawLength = unit.raw.length;
  if (index >= rawLength) {
    const range = unit.decoded.find((r) => index >= r.start && index < r.end);
    if (range) {
      return {
        line: unit.line + range.sourceLine - 1,
        evidence: makeEvidence(unit.text, index),
        decoded: range.label,
      };
    }
  }
  return {
    line: unit.line + countNewlines(unit.text, index),
    evidence: makeEvidence(unit.text, index),
  };
}

function findingFor(
  rule: Rule,
  file: string,
  line: number,
  evidence: string,
  source?: string,
): Finding {
  return {
    ruleId: rule.id,
    title: rule.title,
    category: rule.category,
    severity: rule.severity,
    confidence: rule.confidence,
    message: rule.message,
    remediation: rule.remediation,
    file,
    line,
    evidence,
    source,
  };
}

const MAX_HITS_PER_RULE_UNIT = 5;

export function runRules(rules: Rule[], units: Unit[], files: FileEntry[]): Finding[] {
  const findings: Finding[] = [];
  const ignores = collectIgnores(files);

  for (const rule of rules) {
    if (rule.scope === "file") {
      for (const file of files) {
        if (rule.fileKinds && !rule.fileKinds.includes(file.kind)) continue;
        if (rule.prefilterRegex && !rule.prefilterRegex.test(file.text)) continue;
        if (rule.alsoRegex && !rule.alsoRegex.test(file.text)) continue;
        if (rule.unlessRegex && rule.unlessRegex.test(file.text)) continue;
        const text = file.text;
        rule.regex.lastIndex = 0;
        let hits = 0;
        let match: RegExpExecArray | null;
        while ((match = rule.regex.exec(text)) !== null && hits < MAX_HITS_PER_RULE_UNIT) {
          if (match[0].length === 0) {
            rule.regex.lastIndex++;
            continue;
          }
          const line = 1 + countNewlines(text, match.index);
          findings.push(findingFor(rule, file.rel, line, makeEvidence(text, match.index)));
          hits++;
        }
      }
      continue;
    }

    for (const unit of units) {
      if (rule.applies && !rule.applies.includes(unit.kind)) continue;
      if (unit.text.length === 0) continue;
      if (rule.prefilterRegex && !rule.prefilterRegex.test(unit.text)) continue;
      if (rule.alsoRegex && !rule.alsoRegex.test(unit.text)) continue;
      if (rule.unlessRegex && rule.unlessRegex.test(unit.text)) continue;

      rule.regex.lastIndex = 0;
      let hits = 0;
      let match: RegExpExecArray | null;
      while ((match = rule.regex.exec(unit.text)) !== null && hits < MAX_HITS_PER_RULE_UNIT) {
        if (match[0].length === 0) {
          rule.regex.lastIndex++;
          continue;
        }
        const location = unitLocation(unit, match.index);
        const evidence = location.decoded
          ? `[decoded:${location.decoded}] ${location.evidence}`
          : location.evidence;
        findings.push(findingFor(rule, unit.file, location.line, evidence));
        hits++;
      }
    }
  }

  return dedupeAndFilter(findings, ignores);
}

export function filterFindings(findings: Finding[], files: FileEntry[]): Finding[] {
  return dedupeAndFilter(findings, collectIgnores(files));
}

function dedupeAndFilter(
  findings: Finding[],
  ignores: Map<string, IgnoreDirective[]>,
): Finding[] {
  const seen = new Set<string>();
  const out: Finding[] = [];
  for (const finding of findings) {
    if (isSuppressed(ignores, finding)) continue;
    const key = `${finding.ruleId}|${finding.file}|${finding.line}|${finding.evidence}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(finding);
  }
  return out;
}
