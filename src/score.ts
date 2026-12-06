import type { Category, Finding, Grade, Severity } from "./types.js";
import { SEVERITY_ORDER, SEVERITY_WEIGHT } from "./types.js";

const CATEGORIES: Category[] = ["EXEC", "EXFIL", "DESTRUCT", "INJECT", "PERM"];

export function engineScore(findings: Finding[]): number {
  let score = 100;
  for (const finding of findings) {
    const weight = finding.confidence === "low" ? 0.5 : 1;
    score -= SEVERITY_WEIGHT[finding.severity] * weight;
  }
  return Math.max(0, Math.min(100, Math.round(score)));
}

export function gradeForScore(score: number, findings: Finding[]): Grade["grade"] {
  if (findings.some((f) => f.severity === "critical")) return "F";
  if (findings.some((f) => f.severity === "high")) {
    // A high finding never grades better than D, even at half weight.
    if (score >= 60) return "D";
    if (score >= 50) return "E";
    return "F";
  }
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  if (score >= 60) return "D";
  if (score >= 50) return "E";
  return "F";
}

export function gradeFindings(findings: Finding[], rulesEvaluated: number): Grade {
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
  for (const finding of findings) {
    counts[finding.severity]++;
    categoryCounts[finding.category]++;
    rules.add(finding.ruleId);
  }
  const score = engineScore(findings);
  return {
    score,
    grade: gradeForScore(score, findings),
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
