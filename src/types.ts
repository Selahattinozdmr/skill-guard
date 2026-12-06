export type Severity = "critical" | "high" | "medium" | "low" | "info";

export const SEVERITY_ORDER: Severity[] = [
  "critical",
  "high",
  "medium",
  "low",
  "info",
];

export const SEVERITY_WEIGHT: Record<Severity, number> = {
  critical: 100,
  high: 30,
  medium: 12,
  low: 4,
  info: 0,
};

export type Category = "EXEC" | "EXFIL" | "DESTRUCT" | "INJECT" | "PERM";

export type Confidence = "high" | "medium" | "low";

export type UnitKind =
  | "md-prose"
  | "md-code"
  | "md-inline"
  | "md-frontmatter"
  | "html-comment"
  | "shell"
  | "python"
  | "javascript"
  | "json"
  | "mcp"
  | "hook"
  | "package-script"
  | "text";

export interface RuleDef {
  id: string;
  title: string;
  category: Category;
  severity: Severity;
  confidence: Confidence;
  /** JavaScript regular expression source. No delimiters. */
  pattern: string;
  flags?: string;
  /** Optional second pattern that must also match for the rule to fire. */
  also?: string;
  alsoFlags?: string;
  /** Optional pattern that suppresses the rule when it matches. */
  unless?: string;
  unlessFlags?: string;
  /** Cheap literal check run before the main pattern (performance only). */
  prefilter?: string;
  prefilterFlags?: string;
  /** unit = each extracted snippet; file = whole file text. */
  scope?: "unit" | "file";
  /** Restrict the unit kinds this rule evaluates. */
  applies?: UnitKind[];
  /** For file-scope rules, restrict by file kind. */
  fileKinds?: FileKind[];
  message: string;
  remediation: string;
}

export interface Rule extends RuleDef {
  regex: RegExp;
  alsoRegex?: RegExp;
  unlessRegex?: RegExp;
  prefilterRegex?: RegExp;
  scope: "unit" | "file";
}

export type FileKind = "markdown" | "json" | "shell" | "python" | "javascript" | "text" | "other";

export interface FileEntry {
  /** Absolute path on disk. */
  path: string;
  /** Path shown in findings, relative to the scan root. */
  rel: string;
  kind: FileKind;
  text: string;
  /** True when the file was too large and only a prefix was read. */
  truncated?: boolean;
}

export interface Unit {
  file: string;
  /** 1-based line in the original file where the unit starts. */
  line: number;
  endLine: number;
  kind: UnitKind;
  lang?: string;
  /** Text after normalization; may contain appended decoded payloads. */
  text: string;
  /** Original snippet, untrimmed. */
  raw: string;
  /** Ranges in `text` that were appended by decoding. */
  decoded: Array<{ start: number; end: number; label: string; sourceLine: number }>;
  /** Invisible / bidi characters found in raw text. */
  invisible: Array<{ index: number; char: string; name: string }>;
}

export interface McpServerEntry {
  name: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  source: string;
  line: number;
}

export interface HookEntry {
  event: string;
  matcher?: string;
  command: string;
  source: string;
  line: number;
}

export interface Inventory {
  /** Absolute scan root. */
  base: string;
  /** Target as the user supplied it. */
  targetLabel: string;
  files: FileEntry[];
  mcpServers: McpServerEntry[];
  hooks: HookEntry[];
  skills: string[];
  warnings: string[];
  skipped: number;
  durationMs: number;
}

export interface Finding {
  ruleId: string;
  title: string;
  category: Category;
  severity: Severity;
  confidence: Confidence;
  message: string;
  remediation: string;
  file: string;
  line: number;
  evidence: string;
  /** Optional source label for non-file findings (mcp / hook / python helper). */
  source?: string;
  /** Contextual classification used for confidence downgrades. */
  context?: FindingContext;
  /** Confidence before the contextual downgrade. */
  originalConfidence?: Confidence;
}

export type FindingContext =
  | "instruction"
  | "example"
  | "reference"
  | "test"
  | "comment"
  | "config"
  | "code";

export interface Grade {
  score: number;
  grade: "A" | "B" | "C" | "D" | "E" | "F";
  counts: Record<Severity, number>;
  categoryCounts: Record<Category, number>;
  rulesEvaluated: number;
  rulesWithFindings: number;
}

export interface BuiltinRule {
  id: string;
  title: string;
  category: Category;
  severity: Severity;
  confidence: Confidence;
  message: string;
  remediation: string;
}

export interface RuleCatalog {
  rules: Rule[];
  /** Rules implemented outside YAML (python AST helper). */
  builtin: BuiltinRule[];
}

export interface ScanResult {
  tool: "skill-guard";
  version: string;
  generatedAt: string;
  target: string;
  base: string;
  durationMs: number;
  filesScanned: number;
  findings: Finding[];
  grade: Grade;
  inventory: {
    skills: string[];
    mcpServers: number;
    hooks: number;
    warnings: string[];
    skipped: number;
  };
  python: {
    status: "ran" | "skipped" | "unavailable" | "disabled";
    files: number;
  };
  formatVersion: 1;
}

export interface ScanOptions {
  /** Local path to scan. When omitted, default Claude locations are scanned. */
  target?: string;
  /** Label shown in the report instead of the resolved path (used by --clone). */
  targetLabel?: string;
  /** Overrides os.homedir() for discovery. Used by tests. */
  home?: string;
  /** Overrides process.cwd() for discovery. Used by tests. */
  cwd?: string;
  /** Directory containing YAML rules. Defaults to the bundled rules dir. */
  rulesDir?: string;
  /** Skip the optional Python AST helper. */
  skipPython?: boolean;
  /** Maximum number of files to read. */
  maxFiles?: number;
  onProgress?: (message: string) => void;
}
