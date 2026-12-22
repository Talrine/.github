#!/usr/bin/env node
import { pathToFileURL } from 'node:url';

const branch = /^(?:feat|fix|refactor|perf|ci|ops|docs|chore|test)\/[1-9]\d*-[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const exempt = /^(?:dependabot\/|revert-)\S+$/u;

export function checkBranchName(name) {
  if (typeof name !== 'string' || !(branch.test(name) || exempt.test(name))) {
    throw new Error(
      'PR 分支须符合 <type>/<issue>-<slug>，例如 chore/4-modernize-org-github。' +
        '请使用小写类型 feat、fix、refactor、perf、ci、ops、docs、chore、test 和小写短横线命名，禁止个人前缀。',
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    checkBranchName(process.env.GITHUB_HEAD_REF);
  } catch (error) {
    console.error(`::error::${error.message}`);
    process.exitCode = 1;
  }
}
