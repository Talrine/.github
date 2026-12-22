#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const patterns = [
  ['private key', new RegExp('-----BEGIN ' + '(?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----', 'g')],
  ['PGP private key', new RegExp('-----BEGIN ' + 'PGP PRIVATE KEY BLOCK-----', 'g')],
  ['GitHub token', new RegExp('\\bgh' + '[pousr]_[A-Za-z0-9]{36,}\\b', 'g')],
  ['GitHub fine-grained token', new RegExp('\\bgithub_' + 'pat_[A-Za-z0-9_]{70,}\\b', 'g')],
  ['GitLab token', new RegExp('\\bgl' + 'pat-[A-Za-z0-9_-]{20,}\\b', 'g')],
  ['AWS access key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ['GCP service account key', new RegExp('"type"\\s*:\\s*"service_account"[\\s\\S]{0,600}"private_key"\\s*:\\s*"-----BEGIN ', 'g')],
  ['Slack token', /\bxox[baprs]-[0-9A-Za-z-]{20,}\b/g],
  ['Slack webhook URL', new RegExp('https://hooks\\.slack\\.com/' + 'services/T[A-Z0-9]{8,}/B[A-Z0-9]{8,}/[A-Za-z0-9]{20,}', 'g')],
  ['Stripe live secret', /\b(?:sk|rk)_live_[0-9A-Za-z]{16,}\b/g],
  ['Telegram bot token', /\b[0-9]{8,10}:[0-9A-Za-z_-]{35}\b/g],
  ['OpenAI API key', new RegExp('\\bsk-' + '(?:proj|svcacct)-[A-Za-z0-9_-]{20,}\\b', 'g')],
  ['Anthropic API key', new RegExp('\\bsk-ant-' + 'api03-[A-Za-z0-9_-]{20,}\\b', 'g')],
  ['npm access token', new RegExp('\\bnpm_' + '[A-Za-z0-9]{36}\\b', 'g')],
  ['Docker Hub PAT', new RegExp('\\bdckr_' + 'pat_[A-Za-z0-9_-]{20,}\\b', 'g')],
  ['SendGrid API key', new RegExp('\\bSG\\.' + '[A-Za-z0-9_-]{22}\\.[A-Za-z0-9_-]{43}\\b', 'g')],
  ['HuggingFace token', new RegExp('\\bhf_' + '[A-Za-z0-9]{30,}\\b', 'g')],
  ['PyPI API token', new RegExp('\\bpypi-' + 'AgEIcHlwaS5vcmc[A-Za-z0-9_-]{50,}\\b', 'g')],
];

const forbiddenTrackedKeyFilePattern = /(?:^|\/)[^/]+\.(?:pem|key|keystore|p12|jks|pfx)$/iu;
const maximumTextFileBytes = 2 * 1024 * 1024;
const repoRoot = fileURLToPath(new URL('../', import.meta.url));

export function scanFile(path) {
  const findings = [];
  if (forbiddenTrackedKeyFilePattern.test(path)) {
    findings.push({ path, line: 1, name: 'tracked private key or keystore file' });
  }

  const contents = readFileSync(path);
  if (contents.length > maximumTextFileBytes || contents.includes(0)) {
    return findings;
  }

  const text = contents.toString('utf8');
  const seen = new Set();
  for (const [name, pattern] of patterns) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(text)) !== null) {
      const line = text.slice(0, match.index).split('\n').length;
      const key = `${line}:${name}`;
      if (!seen.has(key)) {
        seen.add(key);
        findings.push({ path, line, name });
      }
      if (match.index === pattern.lastIndex) {
        pattern.lastIndex += 1;
      }
    }
  }
  return findings;
}

export function trackedFiles(cwd = repoRoot) {
  return execFileSync('git', ['ls-files', '-z'], { cwd })
    .toString('utf8')
    .split('\0')
    .filter(Boolean);
}

export function main(paths = trackedFiles()) {
  const findings = paths.flatMap((path) => scanFile(path));
  if (findings.length === 0) {
    console.log(`Scanned ${paths.length} tracked files; no high-confidence secret patterns found.`);
    return;
  }

  for (const finding of findings) {
    console.error(`${finding.path}:${finding.line}: possible ${finding.name}`);
  }
  process.exitCode = 1;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2).length > 0 ? process.argv.slice(2) : undefined);
}
