#!/usr/bin/env node
// Deterministic lightweight SAST gate for GitHub Actions workflows, starter
// workflow templates, JS/TS/Vue, Go, and Dockerfiles.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../', import.meta.url));
const maxFileBytes = 2 * 1024 * 1024;

const untrustedContext =
  /\b(?:inputs(?:\.|\[)|github\.(?:head_ref\b|event\.(?:inputs(?:\.|\[)|release\.(?:name|body|tag_name|target_commitish)|workflow_run\.(?:head_branch|display_title|head_commit\.message)|issue\.(?:title|body)|pull_request\.(?:title|body|head\.ref|head\.label)|comment\.body|review\.body|head_commit\.message)\b))/iu;

function hasUntrustedExpression(line) {
  for (const [, expression] of line.matchAll(/\$\{\{(.*?)\}\}/gu)) {
    if (untrustedContext.test(expression)) return true;
  }
  return false;
}

const PINNED_ACTION_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_./-]+)?@[0-9a-f]{40}(?:\s+#.*)?$/u;
const ORG_REUSABLE_TEMPLATE_RE = /^talrine-platform\/\.github(?:-private)?\/\.github\/workflows\/[A-Za-z0-9_.-]+\.ya?ml@(?:v[1-9]\d*(?:\.\d+\.\d+)?|[0-9a-f]{40})$/u;

function hasSuppression(lines, lineIndex, ruleId) {
  const marker = new RegExp(`talrine-sast-ignore:\\s*${ruleId}\\b`, 'u');
  const current = lines[lineIndex] || '';
  const previous = lineIndex > 0 ? lines[lineIndex - 1] : '';
  return marker.test(current) || marker.test(previous);
}

function scanWorkflowFile(relPath, lines) {
  const findings = [];
  const isStarterTemplate = relPath.startsWith('workflow-templates/');
  let inRunBlock = false;
  let runIndent = -1;

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    const trimmed = raw.trim();
    const indent = raw.search(/\S/u);

    if (inRunBlock) {
      if (trimmed.length > 0 && indent <= runIndent) {
        inRunBlock = false;
        runIndent = -1;
      } else if (hasUntrustedExpression(raw) && !hasSuppression(lines, i, 'WF002')) {
        findings.push({
          ruleId: 'WF002',
          severity: 'high',
          path: relPath,
          line: i + 1,
          message: 'Untrusted GitHub event/input expression interpolated directly inside workflow run block',
        });
      }
    }

    if (/^(?:-\s+)?run:\s*[|>]/u.test(trimmed)) {
      inRunBlock = true;
      runIndent = indent;
    } else if (
      /^(?:-\s+)?run:\s*.+/u.test(trimmed) &&
      hasUntrustedExpression(raw) &&
      !hasSuppression(lines, i, 'WF002')
    ) {
      findings.push({
        ruleId: 'WF002',
        severity: 'high',
        path: relPath,
        line: i + 1,
        message: 'Untrusted GitHub event/input expression interpolated directly inside inline run command',
      });
    }

    const usesMatch = /^(?:-\s+)?uses:\s*['"]?([^'"#]+?)['"]?\s*(?:#.*)?$/u.exec(trimmed);
    if (usesMatch) {
      const target = usesMatch[1].trim();
      const allowedOrgTemplate = isStarterTemplate && ORG_REUSABLE_TEMPLATE_RE.test(target);
      if (
        !target.startsWith('./') &&
        !target.startsWith('docker://') &&
        !PINNED_ACTION_RE.test(target) &&
        !allowedOrgTemplate &&
        !hasSuppression(lines, i, 'WF001')
      ) {
        findings.push({
          ruleId: 'WF001',
          severity: 'high',
          path: relPath,
          line: i + 1,
          message: `GitHub Action is not pinned to a full 40-character commit SHA: ${target}`,
        });
      }
    }

    if (/^permissions:\s*write-all\b/u.test(trimmed) && !hasSuppression(lines, i, 'WF003')) {
      findings.push({
        ruleId: 'WF003',
        severity: 'high',
        path: relPath,
        line: i + 1,
        message: 'Workflow grants overly broad write-all permissions',
      });
    }
  }
  return findings;
}

const JS_RULES = Object.freeze([
  { id: 'JS003', severity: 'high', pattern: /(?<![.\w$])eval\s*\(/u, message: 'Dynamic eval() execution is disallowed' },
  {
    id: 'JS004',
    severity: 'high',
    pattern: /rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]0['"]/u,
    message: 'Disabling TLS certificate verification is disallowed',
  },
  {
    id: 'JS006',
    severity: 'high',
    pattern: /(?<![.\w$])(?:exec|execSync)\s*\(\s*`[^`]*\$\{/u,
    message: 'Shell command interpolation in exec/execSync introduces command injection risk',
  },
]);

export function scanSourceFile(relPath, content) {
  const lines = content.split(/\r?\n/u);
  if (
    /^\.github\/(?:workflows\/[^/]+\.ya?ml|actions\/.+\/action\.ya?ml)$/u.test(relPath) ||
    /^workflow-templates\/[^/]+\.ya?ml$/u.test(relPath)
  ) {
    return scanWorkflowFile(relPath, lines);
  }
  if (relPath === 'scripts/run-sast.mjs') {
    return [];
  }
  if (/\.(?:mjs|cjs|js|ts)$/u.test(relPath)) {
    const findings = [];
    for (let i = 0; i < lines.length; i += 1) {
      const trimmed = lines[i].trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('#') || trimmed.startsWith('*')) continue;
      for (const rule of JS_RULES) {
        if (rule.pattern.test(lines[i]) && !hasSuppression(lines, i, rule.id)) {
          findings.push({ ruleId: rule.id, severity: rule.severity, path: relPath, line: i + 1, message: rule.message });
        }
      }
    }
    return findings;
  }
  return [];
}

export function listTrackedSourceFiles(rootDirectory = repoRoot) {
  return execFileSync('git', ['ls-files', '-z'], { cwd: rootDirectory })
    .toString('utf8')
    .split('\0')
    .filter(Boolean);
}

export function runSast({ rootDirectory = repoRoot, paths = null } = {}) {
  const targets = paths || listTrackedSourceFiles(rootDirectory);
  const findings = [];
  let scannedFiles = 0;

  for (const relPath of targets) {
    const absPath = join(rootDirectory, relPath);
    if (!existsSync(absPath)) continue;
    const raw = readFileSync(absPath);
    if (raw.length > maxFileBytes || raw.includes(0)) continue;
    scannedFiles += 1;
    findings.push(...scanSourceFile(relPath, raw.toString('utf8')));
  }

  const report = { ok: findings.length === 0, scannedFiles, findings };
  if (findings.length > 0) {
    const lines = findings.map((f) => `${f.path}:${f.line} [${f.ruleId}/${f.severity}] ${f.message}`);
    throw new Error(`SAST found ${findings.length} security finding(s):\n${lines.join('\n')}`);
  }
  return report;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const args = process.argv.slice(2);
    console.log(JSON.stringify(runSast({ paths: args.length > 0 ? args : null })));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
