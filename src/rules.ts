import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import type { Category, Confidence, Rule, RuleDef, Severity, UnitKind } from "./types.js";

const CATEGORIES = new Set<Category>(["EXEC", "EXFIL", "DESTRUCT", "INJECT", "PERM"]);
const SEVERITIES = new Set<Severity>(["critical", "high", "medium", "low", "info"]);
const CONFIDENCES = new Set<Confidence>(["high", "medium", "low"]);
const UNIT_KINDS = new Set<UnitKind>([
  "md-prose",
  "md-code",
  "md-inline",
  "md-frontmatter",
  "html-comment",
  "shell",
  "python",
  "javascript",
  "json",
  "mcp",
  "hook",
  "package-script",
  "text",
]);

export class RuleError extends Error {}

export function packageRoot(from: string = import.meta.url): string {
  let dir = dirname(fileURLToPath(from));
  for (let i = 0; i < 8; i++) {
    if (existsSync(join(dir, "package.json"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}

export function defaultRulesDir(): string {
  return join(packageRoot(), "rules");
}

function assertString(value: unknown, field: string, file: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new RuleError(`${file}: field "${field}" must be a non-empty string`);
  }
  return value;
}

function compile(source: string, flags: string | undefined, id: string, which: string): RegExp {
  try {
    // Always global for repeated matches; the caller controls lastIndex.
    const clean = (flags ?? "").replace(/[gy]/g, "");
    return new RegExp(source, `${clean}g`);
  } catch (error) {
    throw new RuleError(`${id}: invalid ${which} regex: ${(error as Error).message}`);
  }
}

function compileTest(source: string, flags: string | undefined, id: string, which: string): RegExp {
  try {
    const clean = (flags ?? "").replace(/[gy]/g, "");
    return new RegExp(source, clean);
  } catch (error) {
    throw new RuleError(`${id}: invalid ${which} regex: ${(error as Error).message}`);
  }
}

export function compileRule(def: RuleDef, sourceFile: string): Rule {
  const id = assertString(def.id, "id", sourceFile);
  if (!/^[A-Z]+-\d{3}$/.test(id)) {
    throw new RuleError(`${sourceFile}: rule id "${id}" must look like EXEC-001`);
  }
  if (!CATEGORIES.has(def.category)) {
    throw new RuleError(`${id}: unknown category "${String(def.category)}"`);
  }
  if (!SEVERITIES.has(def.severity)) {
    throw new RuleError(`${id}: unknown severity "${String(def.severity)}"`);
  }
  if (!CONFIDENCES.has(def.confidence)) {
    throw new RuleError(`${id}: unknown confidence "${String(def.confidence)}"`);
  }
  if (def.applies) {
    if (!Array.isArray(def.applies) || def.applies.length === 0) {
      throw new RuleError(`${id}: applies must be a non-empty list`);
    }
    for (const kind of def.applies) {
      if (!UNIT_KINDS.has(kind)) throw new RuleError(`${id}: unknown unit kind "${kind}"`);
    }
  }
  if (def.fileKinds) {
    const fileKinds = new Set(["markdown", "json", "shell", "python", "javascript", "text", "other"]);
    for (const kind of def.fileKinds) {
      if (!fileKinds.has(kind)) throw new RuleError(`${id}: unknown file kind "${kind}"`);
    }
  }
  const scope = def.scope ?? "unit";
  if (scope !== "unit" && scope !== "file") {
    throw new RuleError(`${id}: scope must be unit or file`);
  }
  const pattern = assertString(def.pattern, "pattern", sourceFile);
  const rule: Rule = {
    ...def,
    scope,
    title: assertString(def.title, "title", sourceFile),
    message: assertString(def.message, "message", sourceFile),
    remediation: assertString(def.remediation, "remediation", sourceFile),
    regex: compile(pattern, def.flags, id, "pattern"),
  };
  if (def.also) {
    rule.alsoRegex = compileTest(def.also, def.alsoFlags, id, "also");
  }
  if (def.unless) {
    rule.unlessRegex = compileTest(def.unless, def.unlessFlags, id, "unless");
  }
  if (def.prefilter) {
    rule.prefilterRegex = compileTest(def.prefilter, def.prefilterFlags, id, "prefilter");
  }
  return rule;
}

export function loadRules(rulesDir: string = defaultRulesDir()): Rule[] {
  if (!existsSync(rulesDir)) {
    throw new RuleError(`rules directory not found: ${rulesDir}`);
  }
  const files = readdirSync(rulesDir)
    .filter((f) => f.endsWith(".yaml") || f.endsWith(".yml"))
    .sort();
  if (files.length === 0) throw new RuleError(`no YAML rules found in ${rulesDir}`);

  const rules: Rule[] = [];
  const ids = new Set<string>();
  for (const file of files) {
    const full = join(rulesDir, file);
    const text = readFileSync(full, "utf8");
    let docs: unknown;
    try {
      docs = parseYaml(text);
    } catch (error) {
      throw new RuleError(`${file}: invalid YAML: ${(error as Error).message}`);
    }
    if (!Array.isArray(docs)) {
      throw new RuleError(`${file}: expected a YAML list of rules`);
    }
    for (const raw of docs) {
      if (!raw || typeof raw !== "object") throw new RuleError(`${file}: rule must be a mapping`);
      const rule = compileRule(raw as RuleDef, file);
      if (ids.has(rule.id)) throw new RuleError(`duplicate rule id: ${rule.id}`);
      ids.add(rule.id);
      rules.push(rule);
    }
  }
  return rules.sort((a, b) => a.id.localeCompare(b.id));
}
