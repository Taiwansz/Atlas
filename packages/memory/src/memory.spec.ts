import fs from 'fs';
import os from 'os';
import path from 'path';
import { ProjectMemoryService } from './memory/project-memory';

describe('@matheustwn/atlas-memory ProjectMemoryService', () => {
  const tempDirs: string[] = [];

  const createWorkspace = (): string => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-memory-'));
    tempDirs.push(dir);
    return dir;
  };

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('records memory events and retrieves workspace history', () => {
    const dir = createWorkspace();
    const memoryService = new ProjectMemoryService(dir);
    const record = memoryService.recordEvent({
      category: 'DECISION',
      title: 'Monorepo Architecture Adopted',
      content: 'Using Nx and pnpm workspaces'
    });

    expect(record.id).toContain('MEM-');
    const history = memoryService.getHistory();
    expect(history).toHaveLength(1);
    expect(history[0]?.title).toBe('Monorepo Architecture Adopted');
  });

  it('filters records by category, search term, and limit', () => {
    const dir = createWorkspace();
    const memoryService = new ProjectMemoryService(dir);

    memoryService.recordEvent({
      category: 'DECISION',
      title: 'Adopt NodeNext',
      content: 'Standardize ESM/CJS resolution'
    });
    memoryService.recordEvent({
      category: 'BUG_FIX',
      title: 'Fix AST parser crash',
      content: 'Handle empty source files in drift checker'
    });
    memoryService.recordEvent({
      category: 'DECISION',
      title: 'Adopt Zod validation',
      content: 'Validate all external payloads'
    });

    const decisions = memoryService.query({ category: 'DECISION' });
    expect(decisions).toHaveLength(2);

    const searchMatches = memoryService.query({ search: 'ast parser' });
    expect(searchMatches).toHaveLength(1);
    expect(searchMatches[0]?.category).toBe('BUG_FIX');

    const limited = memoryService.query({ limit: 2 });
    expect(limited).toHaveLength(2);
  });

  it('skips malformed JSON files gracefully and reports them in getSummary()', () => {
    const dir = createWorkspace();
    const memoryService = new ProjectMemoryService(dir);

    memoryService.recordEvent({
      category: 'CONSTITUTION',
      title: 'Zero hardcoded secrets',
      content: 'Enforced by AST audit'
    });

    const memDir = path.join(dir, '.atlas', 'memory');
    fs.writeFileSync(path.join(memDir, 'broken.json'), '{not valid json', 'utf-8');
    fs.writeFileSync(path.join(memDir, 'invalid-schema.json'), JSON.stringify({ foo: 'bar' }), 'utf-8');

    const history = memoryService.getHistory();
    expect(history).toHaveLength(1);

    const summary = memoryService.getSummary();
    expect(summary.totalRecords).toBe(1);
    expect(summary.malformedFiles).toBe(2);
    expect(summary.byCategory.CONSTITUTION).toBe(1);
    expect(summary.byCategory.DECISION).toBe(0);
    expect(summary.latestTimestamp).not.toBeNull();
  });
});
