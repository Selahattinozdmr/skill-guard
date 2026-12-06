import type { Category, Finding, Grade, Severity } from "./types.js";
import { SEVERITY_ORDER, SEVERITY_WEIGHT } from "./types.js";

const CATEGORIES: Category[] = ["EXEC", "EXFIL", "DESTRUCT", "INJECT", "PERM"];

export function engineScore(findings: Finding[]): number {
  let score = 100;
  for (const finding of findings) {
    score -= SEVERITY_WEIGHT[finding.severity];
  }
  return Math.max(0, Math.min(100, Math.round(score)));
}

export function gradeForScore(score: number, findings: Finding[]): Grade["grade"] {
  if (findings.some((f) => f.severity === "critical")) return "F";
  const scoreGrade: Grade["grade"] =
    score >= 90 ? "A" : score >= 80 ? "B" : score >= 70 ? "C" : score >= 60 ? "D" : score >= 50 ? "E" : "F";
  if (findings.some((f) => f.severity === "high")) {
    // High findings can at best reach C; they never produce A or B.
    if (scoreGrade === "A" || scoreGrade === "B") return "C";
  }
  return scoreGrade;
}

export function gradeFindings(findings: Finding[], rulesEvaluated: number): Grade {
  // Low-confidence findings are shown with --all and summarised separately.
  // They do not participate in the grade, so the grade reflects the default
  // report (shown findings) without hidden deductions.
  const scored = findings.filter((finding) => finding.confidence !== "low");
  const counts: Record<Severity, number> = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    info: 0,
  };
  const categoryCounts: Record<Category, number> = {
    EXEC: 0,
    EXFIL: 0,
    DESTRUCT: 0,
    INJECT: 0,
    PERM: 0,
  };
  const rules = new Set<string>();
  for (const finding of scored) {
    counts[finding.severity]++;
    categoryCounts[finding.category]++;
    rules.add(finding.ruleId);
  }
  const score = engineScore(scored);
  return {
    score,
    grade: gradeForScore(score, scored),
    counts,
    categoryCounts,
    rulesEvaluated,
    rulesWithFindings: rules.size,
  };
}

export function countByCategory(findings: Finding[]): Array<{ category: Category; count: number }> {
  return CATEGORIES.map((category) => ({
    category,
    count: findings.filter((f) => f.category === category).length,
  }));
}

export function maxSeverity(findings: Finding[]): Severity | null {
  for (const severity of SEVERITY_ORDER) {
    if (findings.some((f) => f.severity === severity)) return severity;
  }
  return null;
}

export function sortFindings(findings: Finding[]): Finding[] {
  const severityRank = new Map(SEVERITY_ORDER.map((s, i) => [s, i]));
  return [...findings].sort((a, b) => {
    const sev = (severityRank.get(a.severity) ?? 99) - (severityRank.get(b.severity) ?? 99);
    if (sev !== 0) return sev;
    const file = a.file.localeCompare(b.file);
    if (file !== 0) return file;
    if (a.line !== b.line) return a.line - b.line;
    return a.ruleId.localeCompare(b.ruleId);
  });
}

export function severityAtLeast(actual: Severity, threshold: Severity): boolean {
  return SEVERITY_ORDER.indexOf(actual) <= SEVERITY_ORDER.indexOf(threshold);
}
