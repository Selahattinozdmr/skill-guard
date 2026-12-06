# Security policy

## Report a vulnerability

Open a private security advisory on the repository, or email the maintainer
listed in `package.json`. Do not open a public issue for a bypass that lets a
malicious skill evade the rules or makes the scanner execute target content.

Include:

- skill-guard version (`skill-guard --version`), Node version and OS
- the smallest fixture that reproduces the issue
- what you expected and what happened
- whether the target was a local path or `--clone`

We aim to acknowledge reports within 72 hours.

## What the scanner promises

- Scanned content is read, decoded and matched. It is never executed.
- No network access by default. GitHub URLs are refused, not fetched.
- `--clone` is opt-in. It runs `git clone --depth 1` with
  `core.hooksPath=/dev/null`, `protocol.ext.allow=never` and
  `GIT_TERMINAL_PROMPT=0`, then scans the checkout. The cloned code is never
  run, and the temp directory is deleted afterwards.
- Symlinks are skipped, so a scan cannot follow a link outside the chosen root.
- The optional Python helper uses `ast.parse` only. It does not import target
  modules, evaluate code or open sockets.
- Report evidence is stripped of terminal control characters before printing.

## Threats we care about

- a rule bypass that leaves a real malicious instruction at low confidence
- a reachable `references/*.md` file treated as harmless documentation instead
  of instruction context
- a fixture where `.sh`, `.py`, `.js`, hook or MCP findings are downgraded
- path traversal or symlink escape during discovery
- catastrophic regex backtracking on hostile input
- command execution through a crafted `--clone` URL or git transport
- secrets or absolute home paths leaking into reports beyond the scanned file

## Known limits

skill-guard is a static heuristic scanner. It cannot prove that a skill is
harmless. No output claims otherwise. Context classification is
reachability-based; a file referenced through an unusual link syntax that the
extractor misses can still be treated as an unlinked reference. `--all` and the
grade always include every finding.

## Supported versions

Security fixes land on the latest 0.x release. There is no long-term support
branch before 1.0.
