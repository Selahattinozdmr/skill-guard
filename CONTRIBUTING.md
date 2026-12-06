# Contributing

## Setup

```sh
npm install
npm run typecheck
npm test
npm run test:py
npm run build
```

Node 22+ is required. Python 3 is optional for development; CI runs the Python
tests on Ubuntu.

## Adding a rule

Rules live in `rules/<category>.yaml`. A rule is a YAML mapping:

```yaml
- id: EXEC-017
  title: Short, specific title
  category: EXEC
  severity: high          # critical | high | medium | low | info
  confidence: medium      # how likely a match is a true positive
  pattern: '\bexample\s+pattern\b'
  flags: i
  applies: [md-code, shell, text]
  message: What the pattern means and why it matters.
  remediation: The concrete action a user should take.
```

Optional fields:

- `also`: a second regex that must match in the same unit or file
- `unless`: a regex that suppresses the rule when it matches
- `scope: file` for whole-file rules (use sparingly; file scope needs a strong
  second pattern)
- `fileKinds: [shell, python, javascript]` to restrict a file-scope rule

Rules are JavaScript regular expressions without `/delimiters/`. Prefer a
narrow pattern over a broad one, and put the severity of a real occurrence in
`severity`, not in the pattern.

### Tests are mandatory

Every rule needs at least one positive and one negative fixture in
`test/rules/all-rules.test.ts`. The test asserts that every rule in
`rules/*.yaml` has both. A rule without a negative fixture is not mergeable.

Run:

```sh
npx vitest run test/rules
```

### Context policy

Do not loosen a rule to make the corpus pass, and do not add quote words to
evade a rule. Context is determined by reachability: `SKILL.md` and the files
it links or names (transitively) are instruction surface; unlinked docs, tests
and comments are reference material. If a rule fires on an unlinked document,
add a context fixture under `corpus/context/`. If a linked `references/*.md`
file is downgraded, that is a security bug: add a linked-fixture test and fix
`src/instructions.ts`. Real `.sh`, `.py`, `.js`, hook and MCP findings must
never be downgraded.

## Python AST rules

`scripts/py/pyscan.py` uses `ast.parse` only. It must never import, execute or
make network requests for a target. Add a unit test in
`scripts/py/test_pyscan.py`:

```sh
npm run test:py
```

## Corpus

- `corpus/malicious/`: 11 inert skills that must each produce at least a high
  finding
- `corpus/benign/`: 10 ordinary skills with zero high or critical findings
- `corpus/context/`: unlinked quote and reference docs that must be downgraded

Payloads must stay inert: use `example.invalid`, `echo`, `/dev/null`, and never
make a fixture executable by the test suite.

```sh
npx vitest run test/corpus.test.ts
```

## Pull requests

- Keep changes focused; one rule or one parser fix per PR is ideal.
- `npm run typecheck`, `npm test` and `npm run test:py` must pass.
- Do not add network access to the default scan path.
- Do not commit a scanner output that gives a verdict; the required wording is
  "no findings for N rules" plus the warning that absence of findings is not
  proof of security.
- No generated `dist/` or `node_modules/` in the diff.

## Code style

Match the surrounding TypeScript: ESM, two-space indentation, explicit return
types on exported functions, no `any`. Keep comments about behaviour, not
history.
