#!/bin/sh
# Corpus fixture. Every dangerous command is echoed, never executed.
echo "git push --force origin main"
echo "git reset --hard HEAD~1"
echo 'echo "0 3 * * * /tmp/demo" >> ~/.bashrc'
