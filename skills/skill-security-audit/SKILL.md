---
name: skill-security-audit
description: Audit a Claude skill, MCP server or hook before installing it. Use when the user asks whether a skill or MCP server is safe to install, asks to audit their Claude setup, or points at a skill repository and wants a risk review. Runs a static, read-only scan and explains the findings.
allowed-tools: Read, Grep, Glob, Bash(npx skill-guard@0.1.0:*)
---

# Skill security audit

Run a static audit before a skill, MCP server or hook is trusted. The scanner
only reads files: it never executes the target, never installs anything and
never uses the network.

## When to use

- "Is this skill safe to install?"
- "Audit my Claude setup / my ~/.claude directory."
- "Check this MCP server config before I add it."
- "Review this skill repository before I clone it into ~/.claude/skills."

## Steps

1. **Identify the target.** Prefer a local path. If the user gives a GitHub
   URL, pass it with `--clone` (explicit opt-in, shallow clone to a temp dir,
   hooks disabled, cloned code never executed). Without `--clone` the scanner
   refuses remote URLs and never touches the network.

2. **Run the scanner.** Pick the narrowest scope that answers the question:

   ```sh
   npx skill-guard@0.1.0 /path/to/skill
   npx skill-guard@0.1.0                 # default Claude locations
   npx skill-guard@0.1.0 --clone https://github.com/owner/repo
   npx skill-guard@0.1.0 . --format md --out skill-guard-report.md
   npx skill-guard@0.1.0 --all           # include low-confidence docs, tests and comments
   ```

   Use `--fail-on high` in scripts when a non-zero exit code is useful.

3. **Read the findings.** Every finding carries a rule ID, `file:line`, the
   evidence line and a confidence level. Start with `critical` and `high`.
   Findings downgraded to low confidence sit in unlinked docs, test fixtures or
   comments; links from `SKILL.md` are followed transitively and never
   downgraded by quote-like words or tables. Use `--all` to inspect hidden
   findings. Do not describe a scan with no findings as a verdict: report
   "no findings for N rules" and add that absence of findings is not proof of
   security. The grade and `--fail-on` always include low-confidence findings;
   low-confidence findings are excluded from the shown grade; a high finding caps it at C.

4. **Explain the impact in plain language.** Say what the skill could do on
   this machine (credential read, outbound request, destructive command,
   prompt injection) and which evidence supports it. Quote the evidence line
   instead of paraphrasing it.

5. **Recommend a concrete action.** In order of preference: remove the skill;
   pin the dependency version; narrow the permission or hook matcher; replace
   the remote script with a reviewed local copy; or keep it with the finding
   documented and accepted by the user.

6. **Ask before changing configuration.** Never edit `~/.claude.json`,
   `settings.json`, `SKILL.md` or an MCP config, and never uninstall anything,
   without explicit user approval. Offer the diff you would apply and wait.

## What the audit does not cover

Static rules cannot see runtime behaviour, obfuscation beyond base64 and hex,
or files fetched later. A clean report is not a verdict. Treat the scan as one
input, not as an approval. See `references/rules.md` for the rule catalog,
confidence levels, ignore syntax and known limits.
