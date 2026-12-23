#!/usr/bin/env node
// Deterministic Talrine Tech Stack Guard.
// Enforces the single official Talrine tech stack:
//   - Backend / Edge / Native core: Rust (Axum + Tokio + SQLx)
//   - UI (Web / Desktop / Mobile / Extension): React 19 + Vite + TS + Tailwind + shadcn/ui + TanStack + Tauri 2 + WXT
//   - Tooling: pnpm + Turborepo + Biome + Vitest + Playwright
//
// Usage:
//   node scripts/check-tech-stack.mjs --dir <repoRoot> [--mode strict|legacy]
//     [--expected-rust 1.100.1] [--expected-node 26.8.1] [--expected-pnpm 12.29.0]
//     [--allow-paths plugins/,vendor/] [--allow-rules TS005]
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SKIP_DIRS = new Set([
  '.git',
  '.hg',
  '.svn',
  'node_modules',
  'target',
  'dist',
  'build',
  '.next',
  '.nuxt',
  '.output',
  '.turbo',
  '.worktrees',
  'vendor',
  'tmp',
  'outputs',
]);

const DISALLOWED_LANGUAGE_MANIFESTS = new Map([
  ['go.mod', { id: 'STACK001', label: 'Go module (go.mod)' }],
  ['go.sum', { id: 'STACK001', label: 'Go checksum file (go.sum)' }],
  ['pyproject.toml', { id: 'STACK002', label: 'Python project (pyproject.toml)' }],
  ['requirements.txt', { id: 'STACK002', label: 'Python requirements (requirements.txt)' }],
  ['Pipfile', { id: 'STACK002', label: 'Python Pipfile' }],
  ['poetry.lock', { id: 'STACK002', label: 'Python poetry.lock' }],
  ['uv.lock', { id: 'STACK002', label: 'Python uv.lock' }],
  ['pom.xml', { id: 'STACK003', label: 'Java Maven (pom.xml)' }],
  ['build.gradle', { id: 'STACK003', label: 'Gradle (build.gradle)' }],
  ['build.gradle.kts', { id: 'STACK003', label: 'Gradle Kotlin (build.gradle.kts)' }],
  ['Gemfile', { id: 'STACK004', label: 'Ruby Gemfile' }],
  ['composer.json', { id: 'STACK005', label: 'PHP composer.json' }],
  ['pubspec.yaml', { id: 'STACK006', label: 'Dart/Flutter pubspec.yaml' }],
]);

const LEGACY_ALWAYS_FORBIDDEN_MANIFESTS = new Set([
  'pyproject.toml',
  'requirements.txt',
  'Pipfile',
  'poetry.lock',
  'uv.lock',
  'pom.xml',
  'build.gradle',
  'build.gradle.kts',
  'Gemfile',
  'pubspec.yaml',
]);

const DISALLOWED_LOCKFILES = new Map([
  ['package-lock.json', 'npm lockfile (use pnpm-lock.yaml only)'],
  ['yarn.lock', 'Yarn lockfile (use pnpm-lock.yaml only)'],
  ['bun.lock', 'Bun lockfile (use pnpm-lock.yaml only)'],
  ['bun.lockb', 'Bun binary lockfile (use pnpm-lock.yaml only)'],
]);

const DISALLOWED_NODE_DEPS = new Map([
  ['vue', 'Vue is disallowed in new repos; use React 19 + Vite'],
  ['nuxt', 'Nuxt is disallowed; use React 19 + Vite'],
  ['next', 'Next.js is disallowed; use React 19 + Vite static build'],
  ['astro', 'Astro is disallowed; use React 19 + Vite'],
  ['svelte', 'Svelte is disallowed; use React 19 + Vite'],
  ['@angular/core', 'Angular is disallowed; use React 19 + Vite'],
  ['electron', 'Electron is disallowed; use Tauri 2'],
  ['@capacitor/core', 'Capacitor is disallowed in new repos; use Tauri 2 Mobile'],
  ['react-native', 'React Native is disallowed; use Tauri 2 Mobile'],
  ['expo', 'Expo is disallowed; use Tauri 2 Mobile'],
  ['@nestjs/core', 'NestJS is disallowed in new repos; use Rust + Axum'],
  ['fastify', 'Fastify is disallowed in new repos; use Rust + Axum'],
  ['express', 'Express is disallowed in new repos; use Rust + Axum'],
  ['hono', 'Hono is disallowed in new repos; use Rust + Axum'],
  ['prisma', 'Prisma is disallowed in new repos; use Rust SQLx + explicit SQL migrations'],
  ['@prisma/client', 'Prisma Client is disallowed in new repos; use Rust SQLx'],
  ['eslint', 'ESLint is disallowed in new repos; use Biome'],
  ['prettier', 'Prettier is disallowed in new repos; use Biome'],
  ['jest', 'Jest is disallowed in new repos; use Vitest'],
  ['antd', 'Ant Design is disallowed; use Tailwind CSS + shadcn/ui'],
  ['@mui/material', 'MUI is disallowed; use Tailwind CSS + shadcn/ui'],
  ['redux', 'Redux is disallowed; use TanStack Query + React state'],
  ['@reduxjs/toolkit', 'Redux Toolkit is disallowed; use TanStack Query + React state'],
  ['pinia', 'Pinia is disallowed; use React + TanStack Query'],
  ['mobx', 'MobX is disallowed; use React + TanStack Query'],
  ['swr', 'SWR is disallowed; use TanStack Query'],
  ['react-router', 'React Router is disallowed; use TanStack Router'],
  ['react-router-dom', 'React Router is disallowed; use TanStack Router'],
]);

const LEGACY_ALWAYS_FORBIDDEN_DEPS = new Set([
  'nuxt',
  'astro',
  'svelte',
  '@angular/core',
  'electron',
  'react-native',
  'expo',
  'antd',
  '@mui/material',
  'mobx',
]);

const DISALLOWED_LINTER_CONFIG_RE = /^(?:\.eslintrc(?:\.[a-z0-9]+)?|eslint\.config\.[a-z0-9]+|\.prettierrc(?:\.[a-z0-9]+)?|prettier\.config\.[a-z0-9]+)$/u;

function parseArgs(argv) {
  const opts = {
    dir: process.cwd(),
    mode: 'strict',
    expectedRust: '1.100.1',
    expectedNode: '26.8.1',
    expectedPnpm: '12.29.0',
    allowPaths: [],
    allowRules: new Set(),
    githubAnnotations: process.env.GITHUB_ACTIONS === 'true',
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === '--dir' && next) {
      opts.dir = resolve(next);
      i += 1;
    } else if (arg === '--mode' && next) {
      opts.mode = next.trim();
      i += 1;
    } else if (arg === '--expected-rust' && next !== undefined) {
      opts.expectedRust = next.trim();
      i += 1;
    } else if (arg === '--expected-node' && next !== undefined) {
      opts.expectedNode = next.trim();
      i += 1;
    } else if (arg === '--expected-pnpm' && next !== undefined) {
      opts.expectedPnpm = next.trim();
      i += 1;
    } else if (arg === '--allow-paths' && next !== undefined) {
      opts.allowPaths = next
        .split(',')
        .map((s) => s.trim().replace(/^\.\/+/u, '').replace(/\/+$/u, ''))
        .filter(Boolean);
      i += 1;
    } else if (arg === '--allow-rules' && next !== undefined) {
      for (const r of next.split(',').map((s) => s.trim()).filter(Boolean)) {
        opts.allowRules.add(r);
      }
      i += 1;
    }
  }

  if (opts.mode !== 'strict' && opts.mode !== 'legacy') {
    throw new Error(`Invalid --mode "${opts.mode}"; expected "strict" or "legacy".`);
  }
  return opts;
}

function isAllowedPath(relPath, allowPaths) {
  const normalized = relPath.replaceAll('\\', '/');
  // Tauri 2 official generated Android/iOS native host glue (Gradle/Xcodeproj) is part of the approved Tauri 2 stack.
  if (/(?:^|\/)src-tauri\/gen(?:\/|$)/u.test(normalized)) {
    return true;
  }
  return allowPaths.some((prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`));
}

function walkFiles(rootDir, allowPaths) {
  const files = [];
  const stack = [rootDir];

  while (stack.length > 0) {
    const current = stack.pop();
    const entries = readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const full = join(current, entry.name);
      const rel = relative(rootDir, full).replaceAll('\\', '/');
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        if (isAllowedPath(rel, allowPaths)) continue;
        stack.push(full);
      } else if (entry.isFile()) {
        if (isAllowedPath(rel, allowPaths)) continue;
        files.push({ full, rel, name: entry.name });
      }
    }
  }
  files.sort((a, b) => a.rel.localeCompare(b.rel));
  return files;
}

export function checkTechStack(options) {
  const {
    dir,
    mode = 'strict',
    expectedRust = '1.100.1',
    expectedNode = '26.8.1',
    expectedPnpm = '12.29.0',
    allowPaths = [],
    allowRules = new Set(),
  } = options;

  const findings = [];
  const add = (ruleId, relPath, message) => {
    if (allowRules.has(ruleId)) return;
    findings.push({ ruleId, path: relPath, message });
  };

  if (!existsSync(dir)) {
    throw new Error(`Target directory does not exist: ${dir}`);
  }

  const files = walkFiles(dir, allowPaths);
  const lockfilesByDir = new Map();

  for (const file of files) {
    const { rel, name, full } = file;
    const parentDir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '.';

    // 1. Disallowed language manifests
    if (DISALLOWED_LANGUAGE_MANIFESTS.has(name)) {
      const info = DISALLOWED_LANGUAGE_MANIFESTS.get(name);
      if (mode === 'strict' || LEGACY_ALWAYS_FORBIDDEN_MANIFESTS.has(name)) {
        add(info.id, rel, `Disallowed language/runtime manifest: ${info.label}. Allowed languages are Rust and TypeScript only.`);
      }
    }
    if (/\.(?:csproj|sln)$/iu.test(name)) {
      add('STACK007', rel, `Disallowed .NET project file (${name}). Allowed languages are Rust and TypeScript only.`);
    }

    // 2. Lockfile discipline
    if (name === 'pnpm-lock.yaml' || DISALLOWED_LOCKFILES.has(name)) {
      const set = lockfilesByDir.get(parentDir) || new Set();
      set.add(name);
      lockfilesByDir.set(parentDir, set);
      if (mode === 'strict' && DISALLOWED_LOCKFILES.has(name)) {
        add('STACK010', rel, `Disallowed package manager lockfile: ${DISALLOWED_LOCKFILES.get(name)}.`);
      }
    }

    // 3. Disallowed ESLint/Prettier config in strict mode
    if (mode === 'strict' && DISALLOWED_LINTER_CONFIG_RE.test(name)) {
      add('STACK011', rel, `Disallowed formatter/linter config (${name}). Use biome.json only.`);
    }

    // 4. package.json dependency & packageManager inspection
    if (name === 'package.json') {
      let pkg;
      try {
        pkg = JSON.parse(readFileSync(full, 'utf8'));
      } catch (err) {
        add('STACK012', rel, `Invalid JSON in package.json: ${err instanceof Error ? err.message : String(err)}`);
        continue;
      }

      const depSections = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'];
      for (const section of depSections) {
        const deps = pkg && typeof pkg[section] === 'object' && pkg[section] !== null ? pkg[section] : {};
        for (const depName of Object.keys(deps)) {
          if (DISALLOWED_NODE_DEPS.has(depName)) {
            if (mode === 'strict' || LEGACY_ALWAYS_FORBIDDEN_DEPS.has(depName)) {
              add('STACK013', rel, `Disallowed dependency "${depName}" in ${section}: ${DISALLOWED_NODE_DEPS.get(depName)}.`);
            }
          }
        }
      }

      if (mode === 'strict' && rel === 'package.json' && expectedPnpm) {
        const pm = typeof pkg.packageManager === 'string' ? pkg.packageManager.trim() : '';
        const expectedField = `pnpm@${expectedPnpm}`;
        if (pm !== expectedField) {
          add('STACK014', rel, `Root package.json must pin "packageManager": "${expectedField}" (found "${pm || 'missing'}").`);
        }
      }
    }

    // 5. .node-version pinning (strict)
    if (mode === 'strict' && name === '.node-version' && expectedNode) {
      const actual = readFileSync(full, 'utf8').trim().replace(/^v/u, '');
      if (actual !== expectedNode) {
        add('STACK020', rel, `.node-version must pin "${expectedNode}" (found "${actual || 'empty'}").`);
      }
    }

    // 6. rust-toolchain.toml pinning (strict)
    if (mode === 'strict' && name === 'rust-toolchain.toml' && expectedRust) {
      const text = readFileSync(full, 'utf8');
      const match = /^\s*channel\s*=\s*["']([^"']+)["']/m.exec(text);
      const actual = match ? match[1].trim() : '';
      if (actual !== expectedRust) {
        add('STACK021', rel, `rust-toolchain.toml must pin channel = "${expectedRust}" (found "${actual || 'missing'}").`);
      }
    }
  }

  // Mixed Node lockfiles in the same directory (both strict and legacy)
  for (const [parentDir, lockSet] of lockfilesByDir.entries()) {
    if (lockSet.size > 1) {
      const list = Array.from(lockSet).sort().join(', ');
      add('STACK015', parentDir, `Mixed Node lockfiles in the same directory (${list}). Keep a single lockfile.`);
    }
  }

  // 7. Root Rust workspace/crate lint baseline (strict)
  const rootCargoPath = join(dir, 'Cargo.toml');
  if (mode === 'strict' && existsSync(rootCargoPath)) {
    const cargoText = readFileSync(rootCargoPath, 'utf8');
    if (!existsSync(join(dir, 'rust-toolchain.toml'))) {
      add('STACK022', 'Cargo.toml', `Rust repository is missing root rust-toolchain.toml (expected channel = "${expectedRust}").`);
    }
    const requiredDenies = ['unsafe_code', 'unwrap_used', 'expect_used', 'panic'];
    for (const lintName of requiredDenies) {
      const denyRe = new RegExp(`^\\s*${lintName}\\s*=\\s*(?:["']deny["']|\\{[^\\n]*level\\s*=\\s*["']deny["'])`, 'mu');
      if (!denyRe.test(cargoText)) {
        add('STACK023', 'Cargo.toml', `Root Cargo.toml must deny "${lintName}" under [workspace.lints.*] or [lints.*].`);
      }
    }
  }

  return {
    ok: findings.length === 0,
    mode,
    scannedFiles: files.length,
    findings,
  };
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    const report = checkTechStack(opts);
    if (!report.ok) {
      for (const f of report.findings) {
        const line = `[${f.ruleId}] ${f.path}: ${f.message}`;
        if (opts.githubAnnotations) {
          console.error(`::error file=${f.path}::${line}`);
        } else {
          console.error(line);
        }
      }
      console.error(`Tech stack guard failed with ${report.findings.length} violation(s) (mode=${report.mode}, dir=${basename(opts.dir)}).`);
      process.exitCode = 1;
    } else {
      console.log(JSON.stringify({ ok: true, mode: report.mode, scannedFiles: report.scannedFiles }));
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
