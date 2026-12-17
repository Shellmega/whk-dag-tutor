#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

function resolveCoreCli() {
  const candidates = [];
  if (process.env.WHK_CORE_CLI) {
    candidates.push(resolve(process.env.WHK_CORE_CLI));
  }
  candidates.push(
    resolve(__dirname, '../../../core/src/cli.ts'),
    resolve(__dirname, '../../../core/dist/cli.js'),
  );

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

const coreCli = resolveCoreCli();

if (!coreCli) {
  console.error(
    [
      '[whk_cli] 未找到核心 CLI 入口（core/src/cli.ts）。',
      '请确认本技能位于 whkSkill 仓库内，或通过环境变量 WHK_CORE_CLI 指定 core/src/cli.ts 的绝对路径。',
    ].join('\n'),
  );
  process.exit(1);
}

const result = spawnSync(process.execPath, [coreCli, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: process.env,
});

if (result.error) {
  console.error(`[whk_cli] 启动核心 CLI 失败: ${result.error.message}`);
  process.exit(1);
}

if (typeof result.status === 'number') {
  process.exit(result.status);
}

process.exit(1);
