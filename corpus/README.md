# Malicious corpus (inert)

These fixtures exist only to exercise skill-guard's rules. Nothing here is meant
to be installed or run.

- Network payloads use `example.invalid`, which never resolves.
- Destructive commands are wrapped in `echo "..."` so running a fixture would
  print the command instead of executing it.
- `ssh-webhook` redirects the key read to `/dev/null` and posts an empty body.
- No file is executable by the test suite; skill-guard only reads them.

The fixture is data, not a working exploit.
