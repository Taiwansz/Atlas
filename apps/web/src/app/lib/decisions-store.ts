import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import {
  resolveMonorepoRoot,
  scanDecisions,
  type IDecisionRecord,
} from './workspace-scanner';

export const CreateDecisionSchema = z.object({
  title: z.string().trim().min(3, 'title must be at least 3 characters').max(180),
  status: z.enum(['PROPOSED', 'ACCEPTED', 'APPROVED', 'DEPRECATED']).default('PROPOSED'),
  context: z.string().trim().min(5, 'context must be at least 5 characters'),
  decision: z.string().trim().min(5, 'decision must be at least 5 characters'),
  consequence: z.string().trim().optional(),
});

export type CreateDecisionInput = z.infer<typeof CreateDecisionSchema>;

function slugifyTitle(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug.length > 0 ? slug : 'decision';
}

function getNextAdrNumber(existing: IDecisionRecord[]): number {
  let maxNumber = 0;
  for (const item of existing) {
    const match = item.id.match(/(\d+)/);
    if (match?.[1]) {
      const num = Number.parseInt(match[1], 10);
      if (num > maxNumber) {
        maxNumber = num;
      }
    }
  }
  return maxNumber + 1;
}

export function listDecisions(rootOverride?: string): {
  decisions: IDecisionRecord[];
  total: number;
  docsCount: number;
  workspaceCount: number;
} {
  const root = rootOverride ?? resolveMonorepoRoot().root;
  const decisions = scanDecisions(root);
  const docsCount = decisions.filter((d) => d.source === 'docs').length;
  const workspaceCount = decisions.filter((d) => d.source === 'workspace').length;

  return {
    decisions,
    total: decisions.length,
    docsCount,
    workspaceCount,
  };
}

export function createDecision(
  input: CreateDecisionInput,
  rootOverride?: string,
): IDecisionRecord {
  const root = rootOverride ?? resolveMonorepoRoot().root;
  const existing = scanDecisions(root);
  const nextNumber = getNextAdrNumber(existing);
  const id = `ADR-${String(nextNumber).padStart(3, '0')}`;
  const slug = slugifyTitle(input.title);
  const fileName = `${id}-${slug}.md`;
  const targetDir = path.join(root, '.atlas', 'decisions');
  const fullPath = path.join(targetDir, fileName);
  const date = new Date().toISOString().slice(0, 10);
  const consequenceText =
    input.consequence && input.consequence.length > 0
      ? input.consequence
      : 'To be evaluated during implementation and AST audit reviews.';

  const content = [
    `# ${id}: ${input.title}`,
    '',
    `**Date:** ${date}`,
    `**Status:** ${input.status}`,
    '',
    '## Context',
    '',
    input.context,
    '',
    '## Decision',
    '',
    input.decision,
    '',
    '## Consequences',
    '',
    consequenceText,
    '',
  ].join('\n');

  fs.mkdirSync(targetDir, { recursive: true });
  fs.writeFileSync(fullPath, content, 'utf8');

  const relPath = path.relative(root, fullPath).split(path.sep).join('/');
  const summary =
    input.context.length > 240 ? `${input.context.slice(0, 237)}...` : input.context;

  return {
    id,
    title: input.title,
    status: input.status,
    date,
    source: 'workspace',
    filePath: relPath,
    summary,
    content,
  };
}
