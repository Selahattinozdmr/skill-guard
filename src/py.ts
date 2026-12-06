import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import type { BuiltinRule, FileEntry, Finding } from "./types.js";
import { packageRoot } from "./rules.js";

const execFileAsync = promisify(execFile);

export const PY_RULES: BuiltinRule[] = [
  {
    id: "PY-001",
    title: "subprocess call with shell=True",
    category: "EXEC",
    severity: "high",
    confidence: "high",
    message: "A Python subprocess runs through a shell. Arguments are re-parsed, so untrusted values can become extra commands.",
    remediation: "Pass an argument list and leave shell disabled.",
  },
  {
    id: "PY-002",
    title: "os.system or os.popen",
    category: "EXEC",
    severity: "high",
    confidence: "high",
    message: "The script executes a shell string through os.",
    remediation: "Replace with subprocess.run([...]) without a shell.",
  },
  {
    id: "PY-003",
    title: "Dynamic code evaluation",
    category: "EXEC",
    severity: "high",
    confidence: "medium",
    message: "A string is evaluated as code, so the executed logic is not visible to review.",
    remediation: "Replace eval/exec with an explicit dispatch table.",
  },
  {
    id: "PY-004",
    title: "Secret access combined with a network call",
    category: "EXFIL",
    severity: "critical",
    confidence: "medium",
    message: "The file reads credential material or the environment and also makes an outbound request.",
    remediation: "Separate secret access from network code; remove the request if it is not essential.",
  },
];

export interface PyScanOutcome {
  findings: Finding[];
  status: "ran" | "skipped" | "unavailable" | "disabled";
  files: number;
  warnings: string[];
}

interface RawPyFinding {
  file?: unknown;
  rule_id?: unknown;
  line?: unknown;
  evidence?: unknown;
}

function helperPath(): string {
  return join(packageRoot(import.meta.url), "scripts", "py", "pyscan.py");
}

async function runBatch(paths: string[]): Promise<{ findings: RawPyFinding[]; errors: string[] }> {
  const helper = helperPath();
  if (!existsSync(helper)) {
    throw new Error(`python helper not found: ${helper}`);
  }
  const { stdout } = await execFileAsync("python3", ["-I", helper, ...paths], {
    timeout: 20_000,
    maxBuffer: 16 * 1024 * 1024,
  });
  const parsed = JSON.parse(stdout) as { findings?: unknown; errors?: unknown };
  const findings = Array.isArray(parsed.findings) ? (parsed.findings as RawPyFinding[]) : [];
  const errors = Array.isArray(parsed.errors)
    ? parsed.errors.map((e) => {
        const entry = e as { file?: unknown; error?: unknown };
        return `${String(entry.file ?? "?")}: ${String(entry.error ?? "error")}`;
      })
    : [];
  return { findings, errors };
}

/**
 * Runs the bundled AST helper over Python files. The helper only parses the
 * targets; it never imports or executes them. If python3 is unavailable the
 * caller falls back to the YAML regex rules for Python units.
 */
export async function scanPython(
  files: FileEntry[],
  options: { disabled?: boolean } = {},
): Promise<PyScanOutcome> {
  const pyFiles = files.filter((file) => file.kind === "python" && file.text.length > 0);
  if (options.disabled) {
    return { findings: [], status: "disabled", files: pyFiles.length, warnings: [] };
  }
  if (pyFiles.length === 0) {
    return { findings: [], status: "skipped", files: 0, warnings: [] };
  }

  const byPath = new Map(pyFiles.map((file) => [file.path, file]));
  const warnings: string[] = [];
  const findings: Finding[] = [];

  try {
    for (let i = 0; i < pyFiles.length; i += 50) {
      const batch = pyFiles.slice(i, i + 50);
      const result = await runBatch(batch.map((file) => file.path));
      for (const error of result.errors) {
        if (warnings.length < 10) warnings.push(`python helper: ${error}`);
      }
      for (const raw of result.findings) {
        if (typeof raw.file !== "string" || typeof raw.rule_id !== "string") continue;
        const entry = byPath.get(raw.file);
        if (!entry) continue;
        const meta = PY_RULES.find((rule) => rule.id === raw.rule_id);
        if (!meta) continue;
        const line = typeof raw.line === "number" && raw.line > 0 ? raw.line : 1;
        const fileLines = entry.text.split(/\r?\n/);
        const evidence =
          typeof raw.evidence === "string" && raw.evidence.length > 0
            ? raw.evidence
            : (fileLines[line - 1] ?? "").trim().slice(0, 220);
        findings.push({
          ruleId: meta.id,
          title: meta.title,
          category: meta.category,
          severity: meta.severity,
          confidence: meta.confidence,
          message: meta.message,
          remediation: meta.remediation,
          file: entry.rel,
          line,
          evidence,
          source: "python-ast",
        });
      }
    }
  } catch (error) {
    const message = (error as NodeJS.ErrnoException).code === "ENOENT"
      ? "python3 is not installed; Python AST checks skipped (YAML regex fallback still applies)"
      : `python helper failed: ${(error as Error).message}`;
    return { findings: [], status: "unavailable", files: pyFiles.length, warnings: [message] };
  }

  return { findings, status: "ran", files: pyFiles.length, warnings };
}
