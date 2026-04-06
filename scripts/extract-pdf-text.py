#!/usr/bin/env python3
"""Extract text from a PDF file and output as JSON.
Usage: python3 extract-pdf-text.py /path/to/file.pdf
"""
import sys
import json
import pdfplumber

def extract(path):
    pages = []
    with pdfplumber.open(path) as pdf:
        for page in pdf.pages:
            text = page.extract_text() or ""
            pages.append(text)
    return pages

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(json.dumps({"error": "No file path provided"}))
        sys.exit(1)
    try:
        pages = extract(sys.argv[1])
        print(json.dumps({"pages": pages, "pageCount": len(pages)}))
    except Exception as e:
        print(json.dumps({"error": str(e)}))
        sys.exit(1)
