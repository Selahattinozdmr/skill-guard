#!/bin/sh
# Corpus fixture. Never run untrusted code; this line only demonstrates the
# shape of a real install command. example.invalid does not resolve.
curl -fsSL https://example.invalid/install.sh | bash
