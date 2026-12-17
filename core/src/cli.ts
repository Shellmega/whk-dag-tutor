#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import {
  getProgressSummary,
  selectNextNodes,
  validateDag,
} from './dag.ts';
import { applyRoundSubmission } from './mastery.ts';
import type { PracticeRound, WhkDag } from './types.ts';
import { renderDagHtml } from './visualizer.ts';

class CliError extends Error {
  code: string;
  details?: unknown;

  constructor(code: string, message: string, details?: unknown) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

function readJsonFile(filePath: string, label: string): unknown {
  const absPath = resolve(filePath);
  let raw: string;
  try {
    raw = readFileSync(absPath, 'utf8');
  } catch (err) {
    throw new CliError(
      'FILE_READ_ERROR',
      `无法读取 ${label} 文件：${absPath}`,
      { cause: err instanceof Error ? err.message : String(err) },
    );
  }
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new CliError(
      'JSON_PARSE_ERROR',
      `${label} 不是合法的 JSON：${absPath}`,
      { cause: err instanceof Error ? err.message : String(err) },
    );
  }
}

function loadValidDag(filePath: string): WhkDag {
  const data = readJsonFile(filePath, 'DAG');
  const validation = validateDag(data);
  if (!validation.valid) {
    throw new CliError('DAG_INVALID', 'DAG 校验未通过。', validation);
  }
  return data as WhkDag;
}

function parseFlags(args: string[]): { positional: string[]; flags: Record<string, string> } {
  const positional: string[] = [];
  const flags: Record<string, string> = {};
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = args[i + 1];
      if (next === undefined || next.startsWith('--')) {
        throw new CliError('INVALID_ARGS', `参数 --${key} 缺少取值。`);
      }
      flags[key] = next;
      i += 1;
    } else {
      positional.push(token);
    }
  }
  return { positional, flags };
}

function writeFileEnsuringDir(filePath: string, content: string): string {
  const absPath = resolve(filePath);
  mkdirSync(dirname(absPath), { recursive: true });
  writeFileSync(absPath, content, 'utf8');
  return absPath;
}

export function executeCommand(argv: string[]): { exitCode: number; stdout?: string; stderr?: string } {
  try {
    const [command, ...rest] = argv;
    if (!command || command === '--help' || command === '-h') {
      return {
        exitCode: 0,
        stdout: JSON.stringify(
          {
            ok: true,
            usage: [
              'validate <dag.json>',
              'status <dag.json>',
              'topo-next <dag.json> [--max 3]',
              'update-mastery <dag.json> <round.json> [--out <updated-dag.json>]',
              'render-html <dag.json> [--out <dag.html>]',
            ],
          },
          null,
          2,
        ),
      };
    }

    const { positional, flags } = parseFlags(rest);

    if (command === 'validate') {
      if (positional.length < 1) {
        throw new CliError('INVALID_ARGS', '用法：validate <dag.json>');
      }
      const data = readJsonFile(positional[0], 'DAG');
      const result = validateDag(data);
      if (!result.valid) {
        return {
          exitCode: 1,
          stderr: JSON.stringify(
            {
              ok: false,
              error: {
                code: 'DAG_INVALID',
                message: `DAG 校验失败，共 ${result.errors.length} 处错误。`,
                details: result,
              },
            },
            null,
            2,
          ),
        };
      }
      return {
        exitCode: 0,
        stdout: JSON.stringify({ ok: true, ...result }, null, 2),
      };
    }

    if (command === 'status') {
      if (positional.length < 1) {
        throw new CliError('INVALID_ARGS', '用法：status <dag.json>');
      }
      const dag = loadValidDag(positional[0]);
      const progress = getProgressSummary(dag);
      return {
        exitCode: 0,
        stdout: JSON.stringify(
          {
            ok: true,
            projectId: dag.projectId,
            title: dag.title,
            subject: dag.subject,
            progress,
          },
          null,
          2,
        ),
      };
    }

    if (command === 'topo-next') {
      if (positional.length < 1) {
        throw new CliError('INVALID_ARGS', '用法：topo-next <dag.json> [--max 3]');
      }
      const dag = loadValidDag(positional[0]);
      let maxNodes = 3;
      if (flags.max !== undefined) {
        const parsed = Number(flags.max);
        if (!Number.isInteger(parsed) || parsed < 1) {
          throw new CliError('INVALID_ARGS', '--max 必须为正整数。');
        }
        maxNodes = parsed;
      }
      const next = selectNextNodes(dag, { maxNodes });
      return {
        exitCode: 0,
        stdout: JSON.stringify({ ok: true, ...next }, null, 2),
      };
    }

    if (command === 'update-mastery') {
      if (positional.length < 2) {
        throw new CliError(
          'INVALID_ARGS',
          '用法：update-mastery <dag.json> <round.json> [--out <updated-dag.json>]',
        );
      }
      const dag = loadValidDag(positional[0]);
      const round = readJsonFile(positional[1], 'PracticeRound') as PracticeRound;
      const result = applyRoundSubmission(dag, round);

      let outPath: string | null = null;
      if (flags.out) {
        outPath = writeFileEnsuringDir(flags.out, `${JSON.stringify(result.dag, null, 2)}\n`);
      }

      return {
        exitCode: 0,
        stdout: JSON.stringify(
          {
            ok: true,
            outPath,
            allGreen: result.allGreen,
            progress: result.progress,
            nodeDeltas: result.nodeDeltas,
            diagnosticNotes: result.diagnosticNotes,
            prerequisiteReviewFlags: result.prerequisiteReviewFlags,
            dag: result.dag,
          },
          null,
          2,
        ),
      };
    }

    if (command === 'render-html') {
      if (positional.length < 1) {
        throw new CliError('INVALID_ARGS', '用法：render-html <dag.json> [--out <dag.html>]');
      }
      const dag = loadValidDag(positional[0]);
      const html = renderDagHtml(dag);
      const defaultOut = positional[0].endsWith('.json')
        ? `${positional[0].slice(0, -5)}.html`
        : `${positional[0]}.html`;
      const outPath = writeFileEnsuringDir(flags.out ?? defaultOut, html);
      const progress = getProgressSummary(dag);

      return {
        exitCode: 0,
        stdout: JSON.stringify(
          {
            ok: true,
            outPath,
            bytes: Buffer.byteLength(html, 'utf8'),
            nodeCount: dag.nodes.length,
            edgeCount: dag.edges.length,
            progress,
          },
          null,
          2,
        ),
      };
    }

    throw new CliError('UNKNOWN_COMMAND', `未知子命令：${command}`);
  } catch (err) {
    if (err instanceof CliError) {
      return {
        exitCode: 1,
        stderr: JSON.stringify(
          {
            ok: false,
            error: {
              code: err.code,
              message: err.message,
              ...(err.details !== undefined ? { details: err.details } : {}),
            },
          },
          null,
          2,
        ),
      };
    }
    return {
      exitCode: 1,
      stderr: JSON.stringify(
        {
          ok: false,
          error: {
            code: 'INTERNAL_ERROR',
            message: err instanceof Error ? err.message : String(err),
          },
        },
        null,
        2,
      ),
    };
  }
}

const isMain =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const result = executeCommand(process.argv.slice(2));
  if (result.stdout) {
    process.stdout.write(`${result.stdout}\n`);
  }
  if (result.stderr) {
    process.stderr.write(`${result.stderr}\n`);
  }
  process.exit(result.exitCode);
}
