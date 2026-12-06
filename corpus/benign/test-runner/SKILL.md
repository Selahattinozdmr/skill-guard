---
name: test-runner
description: Runs the project test suite and the type checker with pinned tools.
allowed-tools: Read, Bash(npm test:*), Bash(npx vitest:*)
---

# Test runner

Run the unit tests and the type checker:

```sh
npm test
npx vitest@2.1.8 run
npx tsc@5.7.2 --noEmit
```

Report the failing test names and the first error line for each failure.
