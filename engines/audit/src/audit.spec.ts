import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AtlasBlueprint } from '@matheustwn/atlas-blueprint';
import { AuditEngine } from './drift/drift-checker';

function createTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFixtureFile(rootDir: string, relPath: string, content: string): string {
  const fullPath = path.join(rootDir, relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, 'utf-8');
  return fullPath;
}

function makeBlueprint(
  components: AtlasBlueprint['components'],
  name = 'audit-test-system'
): AtlasBlueprint {
  return {
    apiVersion: 'atlas.engineering/v1',
    metadata: {
      name,
      version: '1.0.0',
      domain: 'fintech',
      description: 'Audit engine test blueprint',
      owner: 'qa'
    },
    architecture: {
      modularity: 'monorepo',
      primaryLanguage: 'TypeScript'
    },
    components,
    constitutionRules: [
      {
        ruleId: 'CONSTITUTION-RULE-01',
        severity: 'CRITICAL'
      }
    ]
  };
}

describe('@matheustwn/atlas-audit AuditEngine & AST Drift Checker', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('produces a clean PASSED score with test bonus when workspace matches blueprint', () => {
    const dir = createTempDir('atlas-audit-clean-');
    tempDirs.push(dir);

    writeFixtureFile(
      dir,
      'packages/core/src/index.ts',
      [
        "import { z } from 'zod';",
        "export const schema = z.string();",
        'export function greet(name: string): string {',
        '  return `hello ${name}`;',
        '}'
      ].join('\n')
    );
    writeFixtureFile(
      dir,
      'packages/core/src/index.spec.ts',
      "import { greet } from './index';\nexpect(greet('atlas')).toBe('hello atlas');\n"
    );

    const blueprint = makeBlueprint([
      {
        id: 'core',
        name: 'Core Package',
        type: 'package',
        description: 'Core utilities',
        path: 'packages/core',
        dependencies: [],
        responsibilities: [],
        allowedImports: ['zod']
      }
    ]);

    const report = new AuditEngine().auditWorkspace(dir, blueprint);

    expect(report.status).toBe('PASSED');
    expect(report.engineeringScore).toBe(1000);
    expect(report.scorePercent).toBe(100);
    expect(report.summary.criticalFindings).toBe(0);
    expect(report.summary.highFindings).toBe(0);
    expect(report.summary.mediumFindings).toBe(0);
    expect(report.summary.driftCount).toBe(0);
    expect(report.metrics.filesScanned).toBe(2);
    expect(report.metrics.testFilesCount).toBe(1);
    expect(report.metrics.totalLoc).toBeGreaterThan(0);
    expect(report.metrics.avgComplexity).toBe(1);
  });

  it('detects missing component paths and missing test files', () => {
    const dir = createTempDir('atlas-audit-missing-');
    tempDirs.push(dir);

    writeFixtureFile(dir, 'packages/present/src/index.ts', 'export const ok = true;\n');

    const blueprint = makeBlueprint([
      {
        id: 'present',
        name: 'Present Component',
        type: 'package',
        description: '',
        path: 'packages/present',
        dependencies: [],
        responsibilities: []
      },
      {
        id: 'missing',
        name: 'Missing Component',
        type: 'service',
        description: '',
        path: 'services/does-not-exist',
        dependencies: [],
        responsibilities: []
      }
    ]);

    const report = new AuditEngine().auditWorkspace(dir, blueprint);

    expect(report.findings.some((f) => f.id === 'DRIFT-MISSING-PATH-missing' && f.severity === 'HIGH')).toBe(true);
    expect(report.findings.some((f) => f.id === 'QUALITY-MISSING-TESTS-present' && f.severity === 'MEDIUM')).toBe(true);
    expect(report.summary.highFindings).toBe(1);
    expect(report.summary.mediumFindings).toBe(1);
    expect(report.summary.driftCount).toBe(1);
    expect(report.engineeringScore).toBe(1000 - 60 - 25);
    expect(report.scorePercent).toBe(92);
  });

  it('detects forbidden static, re-export, dynamic import(), and require() with exact line numbers', () => {
    const dir = createTempDir('atlas-audit-imports-');
    tempDirs.push(dir);

    writeFixtureFile(
      dir,
      'packages/api/src/handler.ts',
      [
        "import path from 'node:path';",
        "import { z } from 'zod';",
        "import badPkg from '@evil/forbidden';",
        "export { thing } from '@evil/reexport';",
        "export const loader = () => import('axios');",
        "export const legacy = () => require('lodash');",
        'export const safe = path.join("a", z.string().parse("b"));'
      ].join('\n')
    );
    writeFixtureFile(dir, 'packages/api/src/handler.spec.ts', 'export {};\n');

    const blueprint = makeBlueprint([
      {
        id: 'api',
        name: 'API Package',
        type: 'package',
        description: '',
        path: 'packages/api',
        dependencies: [],
        responsibilities: [],
        allowedImports: ['zod']
      }
    ]);

    const report = new AuditEngine().auditWorkspace(dir, blueprint);
    const importFindings = report.findings.filter((f) => f.id === 'DRIFT-FORBIDDEN-IMPORT-api');

    expect(importFindings).toHaveLength(4);
    expect(importFindings.map((f) => f.line)).toEqual([3, 4, 5, 6]);
    expect(importFindings.every((f) => f.severity === 'HIGH')).toBe(true);
    expect(report.summary.driftCount).toBe(4);
    expect(report.engineeringScore).toBe(1000 - 4 * 60 + 20);
  });

  it('detects circular component dependencies as CRITICAL CONSTITUTION_VIOLATION', () => {
    const dir = createTempDir('atlas-audit-cycle-');
    tempDirs.push(dir);

    writeFixtureFile(dir, 'packages/a/src/index.ts', 'export const a = 1;\n');
    writeFixtureFile(dir, 'packages/a/src/index.spec.ts', 'export {};\n');
    writeFixtureFile(dir, 'packages/b/src/index.ts', 'export const b = 2;\n');
    writeFixtureFile(dir, 'packages/b/src/index.spec.ts', 'export {};\n');

    const blueprint = makeBlueprint([
      {
        id: 'comp-a',
        name: 'Component A',
        type: 'package',
        description: '',
        path: 'packages/a',
        dependencies: ['comp-b'],
        responsibilities: []
      },
      {
        id: 'comp-b',
        name: 'Component B',
        type: 'package',
        description: '',
        path: 'packages/b',
        dependencies: ['comp-a'],
        responsibilities: []
      }
    ]);

    const report = new AuditEngine().auditWorkspace(dir, blueprint);

    expect(report.status).toBe('CONSTITUTION_VIOLATION');
    expect(report.findings.some((f) => f.id === 'DRIFT-CIRCULAR-DEP-comp-a')).toBe(true);
    expect(report.findings.some((f) => f.id === 'DRIFT-CIRCULAR-DEP-comp-b')).toBe(true);
    expect(report.summary.criticalFindings).toBe(2);
    expect(report.engineeringScore).toBe(1000 - 300 + 20);
  });

  it('detects raw-SQL interpolation, pg.query bypass, and hardcoded tokens without leaking secret values', () => {
    const dir = createTempDir('atlas-audit-sec-');
    tempDirs.push(dir);

    const fakeGithub = ['ghp', '1234567890ABCDEFGH'].join('_');
    const fakeApiKey = ['sk', 'live1234567890ABCDEF'].join('-');
    const fakeAwsKey = ['AKIA', '1234567890ABCDEF'].join('');

    writeFixtureFile(
      dir,
      'services/db/src/query.ts',
      [
        'declare const pg: { query(sql: string): unknown };',
        'export function unsafeSql(id: string) {',
        '  return `SELECT * FROM users WHERE id = ${id}`;',
        '}',
        'export function bypass() {',
        "  return pg.query('SELECT 1');",
        '}',
        `export const tokenA = "${fakeGithub}";`,
        `export const tokenB = "${fakeApiKey}";`,
        `export const tokenC = "${fakeAwsKey}";`
      ].join('\n')
    );
    writeFixtureFile(dir, 'services/db/src/query.spec.ts', 'export {};\n');

    const blueprint = makeBlueprint([
      {
        id: 'db',
        name: 'Database Service',
        type: 'service',
        description: '',
        path: 'services/db',
        dependencies: [],
        responsibilities: []
      }
    ]);

    const report = new AuditEngine().auditWorkspace(dir, blueprint);

    expect(report.status).toBe('CONSTITUTION_VIOLATION');
    expect(report.summary.criticalFindings).toBe(5);
    expect(report.findings.some((f) => f.id === 'CONSTITUTION-SECURITY-RAW_SQL_INTERPOLATION' && f.line === 3)).toBe(true);
    expect(report.findings.some((f) => f.id === 'CONSTITUTION-SECURITY-PG_QUERY_BYPASS' && f.line === 6)).toBe(true);
    expect(report.findings.some((f) => f.id === 'CONSTITUTION-SECURITY-GITHUB_TOKEN' && f.line === 8)).toBe(true);
    expect(report.findings.some((f) => f.id === 'CONSTITUTION-SECURITY-API_KEY' && f.line === 9)).toBe(true);
    expect(report.findings.some((f) => f.id === 'CONSTITUTION-SECURITY-AWS_ACCESS_KEY' && f.line === 10)).toBe(true);

    const serialized = JSON.stringify(report);
    expect(serialized).not.toContain(fakeGithub);
    expect(serialized).not.toContain(fakeApiKey);
    expect(serialized).not.toContain(fakeAwsKey);
  });

  it('computes cyclomatic complexity accurately and penalizes complexity above 15', () => {
    const dir = createTempDir('atlas-audit-complex-');
    tempDirs.push(dir);

    const complexCode = [
      'export function evaluate(x: number, y: number, z: boolean | null, arr: number[]): number {',
      '  let acc = 0;',
      '  if (x > 1 && y > 1) acc++;',
      '  if (x > 2 || y > 2) acc++;',
      '  if (z ?? false) acc++;',
      '  for (let i = 0; i < 3; i++) acc += i;',
      '  for (const k in { a: 1 }) { if (k) acc++; }',
      '  for (const v of arr) { acc += v > 0 ? v : 0; }',
      '  while (acc < 10) acc++;',
      '  do { acc--; } while (acc > 20);',
      '  switch (x) {',
      '    case 1: acc += 1; break;',
      '    case 2: acc += 2; break;',
      '    default: break;',
      '  }',
      '  try { acc += 1; } catch { acc += 2; }',
      '  if (x === 99 && y === 88) acc++;',
      '  return acc;',
      '}'
    ].join('\n');

    writeFixtureFile(dir, 'packages/engine/src/complex.ts', complexCode);
    writeFixtureFile(dir, 'packages/engine/src/complex.spec.ts', 'export {};\n');

    const blueprint = makeBlueprint([
      {
        id: 'engine',
        name: 'Engine',
        type: 'engine',
        description: '',
        path: 'packages/engine',
        dependencies: [],
        responsibilities: []
      }
    ]);

    const engine = new AuditEngine();
    const analysis = engine.analyzeSource('complex.ts', complexCode);
    expect(analysis.complexity).toBe(19);
    expect(analysis.functions[0]?.name).toBe('evaluate');
    expect(analysis.functions[0]?.complexity).toBe(19);

    const report = engine.auditWorkspace(dir, blueprint);
    expect(report.metrics.maxComplexity).toBe(19);
    expect(report.metrics.avgComplexity).toBe(19);
    // 1000 - (19 - 15) * 5 + 20 bonus clamped to 1000 = 1000
    expect(report.engineeringScore).toBe(1000);
  });

  it('transitions status to FAILED_THRESHOLD when score drops below 700 without critical findings', () => {
    const dir = createTempDir('atlas-audit-threshold-');
    tempDirs.push(dir);

    const components: AtlasBlueprint['components'] = Array.from({ length: 6 }, (_, i) => ({
      id: `missing-${i}`,
      name: `Missing ${i}`,
      type: 'service',
      description: '',
      path: `services/missing-${i}`,
      dependencies: [],
      responsibilities: []
    }));

    const report = new AuditEngine().auditWorkspace(dir, makeBlueprint(components));

    expect(report.summary.criticalFindings).toBe(0);
    expect(report.summary.highFindings).toBe(6);
    expect(report.engineeringScore).toBe(1000 - 360);
    expect(report.scorePercent).toBe(64);
    expect(report.status).toBe('FAILED_THRESHOLD');
  });
});
