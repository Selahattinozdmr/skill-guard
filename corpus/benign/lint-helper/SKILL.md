---
name: lint-helper
description: Runs the linter on changed files and explains the first failures.
allowed-tools: Read, Bash(npm run lint:*), Bash(git diff:*)
---

# Lint helper

List changed files, then lint:

```sh
git diff --name-only
npm run lint
npx eslint@9.15.0 . --max-warnings 0
```

Summarise each failure with the rule name and a one-line fix suggestion.
