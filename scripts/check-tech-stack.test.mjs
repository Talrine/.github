import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { checkTechStack } from './check-tech-stack.mjs';

function makeTempRepo(files) {
  const dir = mkdtempSync(join(tmpdir(), 'talrine-stack-guard-'));
  for (const [rel, content] of Object.entries(files)) {
    const full = join(dir, rel);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content, 'utf8');
  }
  return dir;
}

test('strict mode passes on a compliant Rust + React/Vite/pnpm/Biome repository', () => {
  const dir = makeTempRepo({
    'rust-toolchain.toml': '[toolchain]\nchannel = "1.100.1"\n',
    'Cargo.toml': `[workspace]
members = ["crates/server"]

[workspace.lints.rust]
unsafe_code = "deny"

[workspace.lints.clippy]
unwrap_used = "deny"
expect_used = "deny"
panic = "deny"
`,
    '.node-version': '26.8.1\n',
    'package.json': JSON.stringify({
      name: 'demo',
      packageManager: 'pnpm@12.29.0',
      dependencies: {
        react: '19.3.1',
        'react-dom': '19.3.1',
        '@tanstack/react-query': '5.0.0',
        '@tanstack/react-router': '1.0.0',
      },
      devDependencies: {
        vite: '6.0.0',
        '@biomejs/biome': '2.0.0',
        vitest: '3.0.0',
      },
    }),
    'pnpm-lock.yaml': 'lockfileVersion: 9.0\n',
    'biome.json': '{}\n',
  });

  try {
    const res = checkTechStack({ dir, mode: 'strict' });
    assert.equal(res.ok, true, JSON.stringify(res.findings));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('strict mode blocks Go, Python, Vue, Next.js, npm lockfile, ESLint, and missing Rust denies', () => {
  const dir = makeTempRepo({
    'services/bad/go.mod': 'module example.com/bad\n',
    'tools/pyproject.toml': '[project]\nname = "bad"\n',
    'package.json': JSON.stringify({
      name: 'bad',
      packageManager: 'npm@11.0.0',
      dependencies: { vue: '3.5.0', next: '15.0.0', '@nestjs/core': '11.0.0' },
      devDependencies: { eslint: '9.0.0', prettier: '3.0.0' },
    }),
    'package-lock.json': '{}\n',
    'eslint.config.mjs': 'export default [];\n',
    '.node-version': '22.12.0\n',
    'Cargo.toml': '[package]\nname = "bad"\nversion = "0.1.0"\n',
  });

  try {
    const res = checkTechStack({ dir, mode: 'strict' });
    assert.equal(res.ok, false);
    const ids = new Set(res.findings.map((f) => f.ruleId));
    assert.ok(ids.has('STACK001'), 'expected Go violation');
    assert.ok(ids.has('STACK002'), 'expected Python violation');
    assert.ok(ids.has('STACK010'), 'expected npm lockfile violation');
    assert.ok(ids.has('STACK011'), 'expected eslint config violation');
    assert.ok(ids.has('STACK013'), 'expected disallowed deps violation');
    assert.ok(ids.has('STACK014'), 'expected packageManager violation');
    assert.ok(ids.has('STACK020'), 'expected .node-version violation');
    assert.ok(ids.has('STACK022'), 'expected missing rust-toolchain.toml violation');
    assert.ok(ids.has('STACK023'), 'expected missing Rust deny lints violation');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('legacy mode tolerates existing Vue/NestJS/Go/npm while still blocking newly added Python, Angular, or mixed lockfiles', () => {
  const dir = makeTempRepo({
    'services/meta-connector-go/go.mod': 'module example.com/legacy\n',
    'package.json': JSON.stringify({
      name: 'legacy',
      dependencies: { vue: '3.5.0', '@nestjs/core': '11.0.0' },
    }),
    'package-lock.json': '{}\n',
  });

  try {
    const clean = checkTechStack({ dir, mode: 'legacy' });
    assert.equal(clean.ok, true, JSON.stringify(clean.findings));

    // Adding Python + mixed lockfile must fail even in legacy mode
    writeFileSync(join(dir, 'requirements.txt'), 'requests==2.32.0\n', 'utf8');
    writeFileSync(join(dir, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0\n', 'utf8');
    const dirty = checkTechStack({ dir, mode: 'legacy' });
    assert.equal(dirty.ok, false);
    const ids = new Set(dirty.findings.map((f) => f.ruleId));
    assert.ok(ids.has('STACK002'), 'expected Python blocked in legacy mode');
    assert.ok(ids.has('STACK015'), 'expected mixed lockfiles blocked in legacy mode');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('strict mode allows Tauri 2 generated mobile host directories under src-tauri/gen', () => {
  const dir = makeTempRepo({
    'apps/mobile/src-tauri/gen/android/app/build.gradle.kts': 'plugins {}\n',
  });

  try {
    const res = checkTechStack({ dir, mode: 'strict' });
    assert.equal(res.ok, true, JSON.stringify(res.findings));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('allowPaths exempts third-party host plugin directories', () => {
  const dir = makeTempRepo({
    'plugins/unified-pay-woocommerce/composer.json': '{}\n',
  });

  try {
    const res = checkTechStack({ dir, mode: 'strict', allowPaths: ['plugins'] });
    assert.equal(res.ok, true, JSON.stringify(res.findings));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
