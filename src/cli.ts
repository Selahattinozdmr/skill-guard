import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { scan, VERSION, DiscoverError } from "./scan.js";
import { RuleError } from "./rules.js";
import { cloneShallow, cleanupClone, CloneError, type CloneResult } from "./clone.js";
import { renderReport, type ReportFormat } from "./report/index.js";
import { maxSeverity, severityAtLeast } from "./score.js";
import type { Severity } from "./types.js";

const HELP = `skill-guard ${VERSION} \u2014 static security audit for Claude skills, MCP servers and hooks.

Reads files only. It never executes scanned content and never uses the network
unless --clone is passed.

Usage:
  skill-guard [path] [options]
  skill-guard                       scan default Claude locations
  skill-guard ./some-skill          scan a directory or a single file
  skill-guard --clone <git-url>     shallow-clone to a temp dir and scan it

Options:
  --clone <url>         Explicit opt-in: git clone --depth 1 (hooks disabled)
  --home <dir>          Home directory used for default discovery
  --cwd <dir>           Project directory used for default discovery
  --format <fmt>        terminal (default), md, json
  --out <file>          Write the report to a file
  --fail-on <level>     Exit 1 when a finding is at least: critical|high|medium|low
  --rules <dir>         Load YAML rules from another directory
  --max-files <n>       Cap the number of files read (default 5000)
  --all                 Show low-confidence findings (quoted examples, docs, tests)
  --skip-python         Do not run the optional Python AST helper
  --no-color            Disable color (output is already plain text)
  --verbose             Print discovery progress to stderr
  -h, --help            Show this help
  -v, --version         Show the version

Exit codes:
  0  scan finished (findings alone do not fail the run)
  1  a finding reached the --fail-on level
  2  invalid target, rules or arguments
  3  unexpected error

Reports always state that no findings is not proof of security.
Remote GitHub targets are rejected unless --clone is passed.
`;

function fail(message: string): never {
  process.stderr.write(`skill-guard: ${message}\n`);
  process.exit(2);
}

async function main(): Promise<void> {
  let parsed;
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: {
        clone: { type: "string" },
        home: { type: "string" },
        cwd: { type: "string" },
        format: { type: "string" },
        out: { type: "string" },
        "fail-on": { type: "string" },
        rules: { type: "string" },
        "max-files": { type: "string" },
        "skip-python": { type: "boolean" },
        all: { type: "boolean" },
        "no-color": { type: "boolean" },
        verbose: { type: "boolean" },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" },
      },
    });
  } catch (error) {
    fail((error as Error).message);
  }

  const { values, positionals } = parsed;

  if (values.help) {
    process.stdout.write(HELP);
    return;
  }
  if (values.version) {
    process.stdout.write(`${VERSION}\n`);
    return;
  }

  const format = (values.format ?? "terminal") as ReportFormat;
  if (format !== "terminal" && format !== "md" && format !== "json") {
    if (format === "sarif") {
      fail("the sarif format is not part of the MVP; use --format json or md");
    }
    fail(`unknown format "${String(values.format)}" (expected terminal, md or json)`);
  }

  const failOn = (values["fail-on"] ?? "none") as Severity | "none";
  const levels: Array<Severity | "none"> = ["critical", "high", "medium", "low", "none"];
  if (!levels.includes(failOn)) {
    fail(`invalid --fail-on "${String(values["fail-on"])}" (expected critical, high, medium, low or none)`);
  }

  if (positionals.length > 1) {
    fail("expected at most one target path");
  }
  if (values.clone && positionals.length > 0) {
    fail("--clone cannot be combined with a local target path");
  }

  let maxFiles: number | undefined;
  if (values["max-files"] !== undefined) {
    const parsedMax = Number(values["max-files"]);
    if (!Number.isInteger(parsedMax) || parsedMax <= 0) {
      fail(`invalid --max-files "${values["max-files"]}"`);
    }
    maxFiles = parsedMax;
  }

  let clone: CloneResult | undefined;
  try {
    let target = positionals[0];
    if (values.clone) {
      process.stderr.write(
        `skill-guard: shallow-cloning ${values.clone.replace(/\/\/[^/@\s]+@/, "//***@")} (depth 1, hooks disabled)\n`,
      );
      clone = await cloneShallow(values.clone);
      target = clone.repoDir;
    }

    const result = await scan({
      target,
      targetLabel: clone?.displayUrl,
      home: values.home,
      cwd: values.cwd,
      rulesDir: values.rules,
      skipPython: values["skip-python"],
      maxFiles,
      onProgress: values.verbose
        ? (message) => process.stderr.write(`skill-guard: ${message}\n`)
        : undefined,
    });

    const output = renderReport(result, format, { showAll: values.all });
    if (values.out) {
      await writeFile(values.out, output, "utf8");
      process.stderr.write(`skill-guard: report written to ${values.out}\n`);
    } else {
      process.stdout.write(output);
    }

    if (failOn !== "none") {
      const worst = maxSeverity(result.findings);
      if (worst && severityAtLeast(worst, failOn)) {
        process.exitCode = 1;
      }
    }
  } catch (error) {
    if (error instanceof DiscoverError || error instanceof RuleError || error instanceof CloneError) {
      if (clone) await cleanupClone(clone);
      fail((error as Error).message);
    }
    process.stderr.write(`skill-guard: unexpected error: ${(error as Error).message}\n`);
    if (values.verbose) process.stderr.write(`${(error as Error).stack ?? ""}\n`);
    process.exitCode = 3;
  } finally {
    if (clone) await cleanupClone(clone);
  }
}

void main();
