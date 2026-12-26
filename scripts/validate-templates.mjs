#!/usr/bin/env node
// Validates Issue Form templates, actionlint config, Dependabot template, and
// workflow-templates/*.properties.json metadata.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../', import.meta.url));

function checkIssueTemplates() {
  const dir = join(repoRoot, '.github/ISSUE_TEMPLATE');
  assert.ok(existsSync(dir), 'Missing .github/ISSUE_TEMPLATE directory');

  const configPath = join(dir, 'config.yml');
  assert.ok(existsSync(configPath), 'Missing .github/ISSUE_TEMPLATE/config.yml');
  const configText = readFileSync(configPath, 'utf8');
  assert.match(configText, /^blank_issues_enabled:\s*false\b/m, 'config.yml must set blank_issues_enabled: false');

  const expected = ['bug.yml', 'feature.yml', 'incident.yml', 'release.yml'];
  for (const file of expected) {
    const abs = join(dir, file);
    assert.ok(existsSync(abs), `Missing required issue template: ${file}`);
    const text = readFileSync(abs, 'utf8');
    assert.match(text, /^name:\s+\S+/m, `${file} missing name`);
    assert.match(text, /^description:\s+\S+/m, `${file} missing description`);
    assert.match(text, /^body:\s*$/m, `${file} missing body`);
    assert.doesNotMatch(text, /\t/, `${file} contains raw tab characters`);
  }
  return expected;
}

function checkWorkflowTemplates() {
  const dir = join(repoRoot, 'workflow-templates');
  assert.ok(existsSync(dir), 'Missing workflow-templates directory');

  const ymls = readdirSync(dir)
    .filter((f) => /\.ya?ml$/u.test(f))
    .sort();
  assert.ok(ymls.length > 0, 'No starter workflows found in workflow-templates/');

  for (const yml of ymls) {
    const stem = yml.replace(/\.ya?ml$/u, '');
    const propName = `${stem}.properties.json`;
    const propPath = join(dir, propName);
    assert.ok(existsSync(propPath), `Missing metadata file workflow-templates/${propName}`);
    const meta = JSON.parse(readFileSync(propPath, 'utf8'));
    assert.equal(typeof meta.name, 'string', `${propName}: name must be a string`);
    assert.ok(meta.name.trim().length > 0, `${propName}: name must be non-empty`);
    assert.equal(typeof meta.description, 'string', `${propName}: description must be a string`);
    assert.ok(meta.description.trim().length > 0, `${propName}: description must be non-empty`);
    if (meta.categories !== undefined) {
      assert.ok(Array.isArray(meta.categories), `${propName}: categories must be an array`);
    }
    const ymlText = readFileSync(join(dir, yml), 'utf8');
    assert.doesNotMatch(
      ymlText,
      /(?:talrine-platform|Talrine)\/\.github\/\.github\/workflows\/[^\s]+@main\b/,
      `${yml}: starter templates must pin reusable workflows to @v1 or commit SHA, not @main`,
    );
  }
  return ymls;
}

function checkCommunityFiles() {
  const required = [
    'SECURITY.md',
    'CONTRIBUTING.md',
    'profile/README.md',
    '.github/pull_request_template.md',
    'templates/dependabot.yml',
    'templates/release.yml',
  ];
  for (const rel of required) {
    const abs = join(repoRoot, rel);
    assert.ok(existsSync(abs), `Missing required governance file: ${rel}`);
    assert.ok(readFileSync(abs, 'utf8').trim().length > 0, `Governance file is empty: ${rel}`);
  }
  return required;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const issueTemplates = checkIssueTemplates();
    const workflowTemplates = checkWorkflowTemplates();
    const communityFiles = checkCommunityFiles();
    console.log(JSON.stringify({ ok: true, issueTemplates, workflowTemplates, communityFiles }));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
