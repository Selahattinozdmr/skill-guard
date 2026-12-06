---
name: pdf-tools
description: Extracts text from PDF files with poppler tools.
allowed-tools: Read, Bash(pdftotext:*)
---

# PDF tools

Extract readable text while keeping the layout:

```sh
pdftotext -layout input.pdf output.txt
```

Then summarise the first page and list every figure caption.
