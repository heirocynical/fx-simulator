#!/usr/bin/env node
/**
 * Privacy & safety scanner for fx-simulator/web.
 * Fails if any tracked source file contains potential secrets, API keys,
 * account numbers, private credentials, or real broker order-routing code.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const IGNORE_DIRS = new Set(["node_modules", "dist", ".git", "test-results", "playwright-report"]);
const IGNORE_FILES = new Set(["package-lock.json", "privacy-scan.mjs"]);

const PATTERNS = [
  { name: "GitHub token", regex: /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{20,}\b/ },
  { name: "AWS access key", regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "OpenAI / Stripe style secret key", regex: /\bsk-[A-Za-z0-9]{20,}\b/ },
  { name: "Private key header", regex: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: "Bearer token literal", regex: /Bearer\s+[A-Za-z0-9._-]{24,}/ },
  { name: "Robinhood / broker order endpoint", regex: /api\.robinhood\.com|alpaca\.markets\/v2\/orders|oanda\.com\/v3\/accounts/i },
  { name: "Hardcoded account number", regex: /\baccount[_-]?number\s*[:=]\s*["'][0-9A-Za-z-]{6,}["']/i },
];

function walk(dir, results = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, results);
    } else if (!IGNORE_FILES.has(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

const files = walk(ROOT);
const findings = [];

for (const file of files) {
  const ext = path.extname(file).toLowerCase();
  if ([".png", ".jpg", ".jpeg", ".webp", ".ico", ".woff2"].includes(ext)) continue;
  const text = fs.readFileSync(file, "utf8");
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    for (const pat of PATTERNS) {
      if (pat.regex.test(lines[i])) {
        findings.push({
          file: path.relative(ROOT, file),
          line: i + 1,
          rule: pat.name,
        });
      }
    }
  }
}

if (findings.length > 0) {
  console.error("PRIVACY SCAN FAILED:");
  for (const f of findings) {
    console.error(`  - ${f.file}:${f.line} matched ${f.rule}`);
  }
  process.exit(1);
}

console.log(`Privacy scan passed (${files.length} files scanned, 0 findings).`);
