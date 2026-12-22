#!/usr/bin/env node
// Runs SHA-256 verified actionlint against all checked-in GitHub Actions
// workflows (.github/workflows/*.yml) and starter workflow templates
// (workflow-templates/*.yml).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ACTIONLINT_VERSION = '1.7.12';
export const ACTIONLINT_CHECKSUMS = Object.freeze({
  linux_amd64: '8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8',
  linux_arm64: '325e971b6ba9bfa504672e29be93c24981eeb1c07576d730e9f7c8805afff0c6',
  darwin_amd64: '5b44c3bc2255115c9b69e30efc0fecdf498fdb63c5d58e17084fd5f16324c644',
  darwin_arm64: 'aba9ced2dee8d27fecca3dc7feb1a7f9a52caefa1eb46f3271ea66b6e0e6953f',
});

const repoRoot = fileURLToPath(new URL('../', import.meta.url));

export function platformArtifact(platform = process.platform, arch = process.arch) {
  const osMap = { linux: 'linux', darwin: 'darwin' };
  const archMap = { x64: 'amd64', arm64: 'arm64' };
  const osName = osMap[platform];
  const archName = archMap[arch];
  assert.ok(osName && archName, `Unsupported platform for actionlint download: ${platform}/${arch}`);
  const key = `${osName}_${archName}`;
  const sha256 = ACTIONLINT_CHECKSUMS[key];
  assert.ok(sha256, `Missing pinned SHA-256 checksum for actionlint ${key}`);
  const fileName = `actionlint_${ACTIONLINT_VERSION}_${key}.tar.gz`;
  const url = `https://github.com/rhysd/actionlint/releases/download/v${ACTIONLINT_VERSION}/${fileName}`;
  return { key, fileName, url, sha256 };
}

export function listWorkflowFiles(rootDirectory = repoRoot) {
  const targets = [];
  for (const relDir of ['.github/workflows', 'workflow-templates']) {
    const absDir = join(rootDirectory, relDir);
    if (!existsSync(absDir)) continue;
    const files = readdirSync(absDir)
      .filter((name) => /\.(?:ya?ml)$/u.test(name))
      .sort()
      .map((name) => `${relDir}/${name}`);
    targets.push(...files);
  }
  assert.ok(targets.length > 0, 'No workflow files found under .github/workflows or workflow-templates');
  return targets;
}

export function verifyTarballDigest(buffer, expectedSha256) {
  const actual = createHash('sha256').update(buffer).digest('hex');
  assert.equal(actual, expectedSha256, `actionlint archive SHA-256 mismatch (expected ${expectedSha256}, got ${actual})`);
  return actual;
}

export function resolveActionlintBinary({
  env = process.env,
  platform = process.platform,
  arch = process.arch,
  spawn = spawnSync,
  exec = execFileSync,
} = {}) {
  if (env.ACTIONLINT_BIN) {
    assert.ok(existsSync(env.ACTIONLINT_BIN), `ACTIONLINT_BIN does not exist: ${env.ACTIONLINT_BIN}`);
    return env.ACTIONLINT_BIN;
  }

  const probe = spawn('actionlint', ['-version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (!probe.error && probe.status === 0) {
    return 'actionlint';
  }

  const baseDir = env.RUNNER_TEMP || tmpdir();
  const installDir = join(baseDir, `talrine-actionlint-${ACTIONLINT_VERSION}`);
  const binaryPath = join(installDir, 'actionlint');
  if (existsSync(binaryPath)) {
    return binaryPath;
  }

  const artifact = platformArtifact(platform, arch);
  mkdirSync(installDir, { recursive: true });
  const archivePath = join(installDir, artifact.fileName);
  try {
    exec('curl', ['-fsSL', '--retry', '3', artifact.url, '-o', archivePath], { stdio: ['ignore', 'pipe', 'pipe'] });
    verifyTarballDigest(readFileSync(archivePath), artifact.sha256);
    exec('tar', ['-xzf', archivePath, '-C', installDir, 'actionlint'], { stdio: ['ignore', 'pipe', 'pipe'] });
    chmodSync(binaryPath, 0o755);
  } catch (error) {
    rmSync(binaryPath, { force: true });
    throw error;
  } finally {
    rmSync(archivePath, { force: true });
  }
  assert.ok(existsSync(binaryPath), 'actionlint binary missing after extraction');
  return binaryPath;
}

export function runActionlint({
  rootDirectory = repoRoot,
  env = process.env,
  binary = resolveActionlintBinary({ env }),
  spawn = spawnSync,
} = {}) {
  const configPath = join(rootDirectory, '.github/actionlint.yaml');
  assert.ok(existsSync(configPath), 'Missing .github/actionlint.yaml');
  const workflows = listWorkflowFiles(rootDirectory);
  const args = ['-config-file', '.github/actionlint.yaml', ...workflows];
  const result = spawn(binary, args, {
    cwd: rootDirectory,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (result.error) {
    throw new Error(`Failed to execute actionlint: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const diagnostics = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
    throw new Error(`actionlint failed (exit ${result.status}):\n${diagnostics}`);
  }
  return {
    ok: true,
    binary,
    configFile: '.github/actionlint.yaml',
    workflows,
  };
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    assert.equal(process.argv.length, 2, 'Usage: run-actionlint.mjs');
    console.log(JSON.stringify(runActionlint()));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
