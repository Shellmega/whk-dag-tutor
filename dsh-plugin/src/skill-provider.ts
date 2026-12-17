import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { trackDisposable } from './cordis-types.ts';
import type {
  Disposable,
  DshContext,
  DshSkillDocument,
  DshSkillProvider,
  DshSkillReference,
  DshSkillSummary,
} from './cordis-types.ts';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_SKILL_DIR = path.resolve(
  CURRENT_DIR,
  '../../skill/whk-dag-tutor',
);

interface ParsedSkillFrontmatter {
  name: string;
  description: string;
  body: string;
}

function parseSkillMarkdown(raw: string): ParsedSkillFrontmatter {
  const normalized = raw.replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) {
    return {
      name: 'whk-dag-tutor',
      description: '文化课知识点/做题方法 DAG 诊断与闭环辅导技能。',
      body: normalized.trim(),
    };
  }

  const frontmatter = match[1];
  const body = match[2].trim();

  const extractField = (key: string): string => {
    const lineMatch = frontmatter.match(new RegExp(`^${key}:\\s*(.+)$`, 'm'));
    if (!lineMatch) return '';
    return lineMatch[1].trim().replace(/^["']|["']$/g, '');
  };

  return {
    name: extractField('name') || 'whk-dag-tutor',
    description:
      extractField('description') ||
      '文化课知识点/做题方法 DAG 诊断与闭环辅导技能。',
    body,
  };
}

async function loadReferences(skillDir: string): Promise<DshSkillReference[]> {
  const refDir = path.join(skillDir, 'references');
  let entries;
  try {
    entries = await readdir(refDir, { withFileTypes: true });
  } catch {
    return [];
  }

  const refs: DshSkillReference[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
    const fullPath = path.join(refDir, entry.name);
    const content = await readFile(fullPath, 'utf8');
    refs.push({
      name: entry.name,
      path: fullPath,
      content,
    });
  }
  refs.sort((a, b) => a.name.localeCompare(b.name));
  return refs;
}

export function createWhkSkillProvider(
  skillDir: string = DEFAULT_SKILL_DIR,
): DshSkillProvider {
  const resolvedDir = path.resolve(skillDir);
  const skillFilePath = path.join(resolvedDir, 'SKILL.md');

  async function loadPrimarySkill(): Promise<DshSkillDocument> {
    const raw = await readFile(skillFilePath, 'utf8');
    const parsed = parseSkillMarkdown(raw);
    const references = await loadReferences(resolvedDir);
    return {
      name: parsed.name,
      description: parsed.description,
      source: 'dsh-plugin-whk-dag',
      tags: ['whk', 'dag', 'tutoring', 'education'],
      content: parsed.body,
      baseDir: resolvedDir,
      references,
    };
  }

  return {
    id: 'whk-dag-skill-provider',
    async list(): Promise<DshSkillSummary[]> {
      const doc = await loadPrimarySkill();
      return [
        {
          name: doc.name,
          description: doc.description,
          source: doc.source,
          tags: doc.tags,
        },
      ];
    },
    async get(name: string): Promise<DshSkillDocument | null> {
      const doc = await loadPrimarySkill();
      if (name === doc.name || name === 'whk-dag-tutor') {
        return doc;
      }
      return null;
    },
  };
}

export function registerWhkSkillProvider(
  ctx: DshContext,
  skillDir: string = DEFAULT_SKILL_DIR,
): Disposable {
  const disposables: Disposable[] = [];
  if (!ctx.skills) {
    return () => {};
  }

  const provider = createWhkSkillProvider(skillDir);
  const dispose = ctx.skills.registerProvider(provider);
  trackDisposable(ctx, disposables, dispose);

  return () => {
    while (disposables.length > 0) {
      const fn = disposables.pop();
      fn?.();
    }
  };
}
