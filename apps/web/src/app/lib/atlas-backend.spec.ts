import fs from 'fs';
import os from 'os';
import path from 'path';
import { auditCodeSnippet, auditWorkspace } from './ast-auditor';
import { parseAndValidateBlueprintYaml } from './blueprint-schema';
import { compileArchitecture } from './compiler';
import { createDecision, listDecisions } from './decisions-store';
import {
  lookupDeviceCode,
  pollDeviceToken,
  requestDeviceCode,
  verifyDeviceCode,
} from './device-auth-store';
import {
  generateWorkspaceBlueprintYaml,
  loadOrBuildBlueprintYaml,
  scanWorkspace,
} from './workspace-scanner';

function createTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function removeTempDir(dirPath: string): void {
  fs.rmSync(dirPath, { recursive: true, force: true });
}

describe('parseAndValidateBlueprintYaml', () => {
  it('validates a correct Atlas blueprint YAML and builds graph topology', () => {
    const yamlText = `
apiVersion: atlas.engineering/v1
metadata:
  name: atlas-sample
  domain: devops
architecture:
  modularity: monorepo
  primaryLanguage: typescript
components:
  - id: api
    name: API Gateway
    type: app
    path: apps/api
    dependencies:
      - core
  - id: core
    name: Core Package
    type: package
    path: packages/core
    dependencies: []
`;
    const result = parseAndValidateBlueprintYaml(yamlText);
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.blueprint?.metadata.name).toBe('atlas-sample');
    expect(result.normalizedYaml).toContain('atlas-sample');
    expect(result.graph.nodes).toEqual([
      { id: 'api', label: 'API Gateway', type: 'app', path: 'apps/api' },
      { id: 'core', label: 'Core Package', type: 'package', path: 'packages/core' },
    ]);
    expect(result.graph.edges).toEqual([{ from: 'api', to: 'core' }]);
  });

  it('rejects empty YAML input', () => {
    const result = parseAndValidateBlueprintYaml('   ');
    expect(result.valid).toBe(false);
    expect(result.errors[0]?.path).toBe('yaml');
    expect(result.graph).toEqual({ nodes: [], edges: [] });
  });

  it('rejects invalid YAML syntax', () => {
    const result = parseAndValidateBlueprintYaml('metadata:\n  name: [unterminated');
    expect(result.valid).toBe(false);
    expect(result.errors[0]?.path).toBe('yaml');
  });

  it('returns structured field errors when required schema keys are missing', () => {
    const result = parseAndValidateBlueprintYaml(`
metadata:
  name: ""
architecture: {}
components:
  - id: bad
    name: Bad
    type: unknown-type
`);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.path === 'metadata.name')).toBe(true);
    expect(result.errors.some((e) => e.path === 'architecture.primaryLanguage')).toBe(true);
    expect(result.errors.some((e) => e.path === 'components.0.type')).toBe(true);
  });
});

describe('auditCodeSnippet', () => {
  it('passes clean code that satisfies the provided contract', () => {
    const code = `
import { z } from 'zod';
export const UserSchema = z.object({ id: z.string() });
export interface IUser { id: string; }
export class UserRepository implements IUserRepository {
  async findById(id: string): Promise<IUser | null> {
    if (!id) return null;
    return { id };
  }
}
`;
    const contract = `
export interface IUserRepository {
  findById(id: string): Promise<IUser | null>;
}
`;
    const result = auditCodeSnippet(code, contract);
    expect(result.status).toBe('PASSED');
    expect(result.summary.criticalFindings).toBe(0);
    expect(result.imports).toEqual(['zod']);
    expect(result.missingContractSymbols).toEqual([]);
    expect(result.metrics.maxComplexity).toBe(2);
  });

  it('flags raw pg.query bypass, legacy @atlas import, and secrets without echoing the secret', () => {
    const fakeToken = ['sk', 'TestTokenValue0123456789ABCDEF'].join('-');
    const code = `
import { legacy } from '@atlas/core';
const token = '${fakeToken}';
export function run(pg: { query: (sql: string) => unknown }, sql: string) {
  return pg.query(sql) && legacy && token;
}
`;
    const result = auditCodeSnippet(code);
    expect(result.status).toBe('CONSTITUTION_VIOLATION');
    expect(result.findings.some((f) => f.ruleId === 'ARCH-RAW-SQL-BYPASS')).toBe(true);
    expect(result.findings.some((f) => f.ruleId === 'ARCH-LEGACY-IMPORT')).toBe(true);
    expect(result.findings.some((f) => f.ruleId === 'SEC-HARDCODED-SECRET')).toBe(true);
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain(fakeToken);
  });

  it('flags missing contract symbols', () => {
    const code = `export class EmptyRepo {}`;
    const contract = `export interface IOrderRepo { save(id: string): Promise<void>; }`;
    const result = auditCodeSnippet(code, contract);
    expect(result.missingContractSymbols).toContain('IOrderRepo');
    expect(result.missingContractSymbols).toContain('save');
    expect(result.findings.some((f) => f.ruleId === 'CONTRACT-MISSING-SYMBOL')).toBe(true);
  });

  it('computes per-function cyclomatic complexity without inflating outer functions', () => {
    const code = `
export function outer(a: boolean, b: boolean) {
  const inner = (x: number) => (x > 0 && x < 10 ? 1 : 0);
  if (a || b) return inner(5);
  return 0;
}
`;
    const result = auditCodeSnippet(code);
    expect(result.metrics.maxComplexity).toBe(3);
  });
});

describe('workspace scanner and AST auditor on temp monorepo', () => {
  let tempRoot: string;

  beforeEach(() => {
    tempRoot = createTempDir('atlas-backend-test-');
    fs.writeFileSync(
      path.join(tempRoot, 'pnpm-workspace.yaml'),
      'packages:\n  - "apps/*"\n  - "packages/*"\n  - "engines/*"\n',
      'utf8',
    );
    fs.writeFileSync(
      path.join(tempRoot, 'package.json'),
      JSON.stringify({ name: 'atlas-temp', description: 'Temp test workspace' }),
      'utf8',
    );

    const alphaDir = path.join(tempRoot, 'packages', 'alpha');
    const betaDir = path.join(tempRoot, 'packages', 'beta');
    const docsAdrDir = path.join(tempRoot, 'docs', 'adr');
    const docsRfcDir = path.join(tempRoot, 'docs', 'rfc');

    fs.mkdirSync(path.join(alphaDir, 'src'), { recursive: true });
    fs.mkdirSync(path.join(betaDir, 'src'), { recursive: true });
    fs.mkdirSync(docsAdrDir, { recursive: true });
    fs.mkdirSync(docsRfcDir, { recursive: true });

    fs.writeFileSync(
      path.join(alphaDir, 'package.json'),
      JSON.stringify({
        name: '@matheustwn/atlas-alpha',
        description: 'Alpha package',
        dependencies: { '@matheustwn/atlas-beta': 'workspace:*' },
      }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(alphaDir, 'src', 'index.ts'),
      `import { betaValue } from '@atlas/beta';\nexport const alphaValue = () => betaValue;\n`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(alphaDir, 'src', 'index.spec.ts'),
      `describe('alpha', () => { it('works', () => { expect(1).toBe(1); }); });\n`,
      'utf8',
    );

    fs.writeFileSync(
      path.join(betaDir, 'package.json'),
      JSON.stringify({
        name: '@matheustwn/atlas-beta',
        description: 'Beta package',
        dependencies: { '@matheustwn/atlas-alpha': 'workspace:*' },
      }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(betaDir, 'src', 'index.ts'),
      `export const betaValue = 42;\n`,
      'utf8',
    );

    fs.writeFileSync(
      path.join(docsAdrDir, 'ADR-001-initial.md'),
      `# ADR-001: Initial Architecture\n\n**Date:** 2026-01-01\n**Status:** Accepted\n\n## Context\n\nInitial context paragraph.\n`,
      'utf8',
    );
    fs.writeFileSync(path.join(docsRfcDir, 'RFC-001-test.md'), '# RFC-001\n', 'utf8');
  });

  afterEach(() => {
    removeTempDir(tempRoot);
  });

  it('scans modules, dependency edges, ADRs, RFCs, and generates valid blueprint YAML', () => {
    const scan = scanWorkspace(tempRoot);
    expect(scan.isLocal).toBe(true);
    expect(scan.counts.packages).toBe(2);
    expect(scan.counts.adrs).toBe(1);
    expect(scan.counts.rfcs).toBe(1);
    expect(scan.edges).toEqual([
      { from: 'alpha', to: 'beta' },
      { from: 'beta', to: 'alpha' },
    ]);

    const generated = generateWorkspaceBlueprintYaml(scan);
    const loaded = loadOrBuildBlueprintYaml(tempRoot, scan);
    expect(loaded).toBe(generated);
    expect(parseAndValidateBlueprintYaml(generated).valid).toBe(true);
  });

  it('detects circular deps, legacy imports, zero-test modules, and missing blueprint paths', () => {
    const blueprintWithMissingPath = `
apiVersion: atlas.engineering/v1
metadata:
  name: atlas-temp
architecture:
  modularity: monorepo
  primaryLanguage: typescript
components:
  - id: ghost
    name: Ghost Service
    type: service
    path: packages/does-not-exist
`;
    const report = auditWorkspace({
      rootPath: tempRoot,
      blueprintYaml: blueprintWithMissingPath,
    });
    expect(report.mode).toBe('live-ast');
    expect(report.status).toBe('CONSTITUTION_VIOLATION');
    expect(report.findings.some((f) => f.ruleId === 'ARCH-CIRCULAR-DEP')).toBe(true);
    expect(report.findings.some((f) => f.ruleId === 'ARCH-LEGACY-IMPORT')).toBe(true);
    expect(report.findings.some((f) => f.ruleId === 'QUALITY-NO-TESTS' && f.componentId === 'beta')).toBe(true);
    expect(report.findings.some((f) => f.ruleId === 'BLUEPRINT-MISSING-PATH' && f.componentId === 'ghost')).toBe(true);
  });

  it('creates and lists workspace ADR decisions alongside docs ADRs', () => {
    const created = createDecision(
      {
        title: 'Use Zod For API Contracts',
        status: 'ACCEPTED',
        context: 'External payloads require strict runtime validation.',
        decision: 'Validate all route bodies and YAML inputs using Zod.',
      },
      tempRoot,
    );
    expect(created.id).toBe('ADR-002');
    expect(created.source).toBe('workspace');
    expect(fs.existsSync(path.join(tempRoot, created.filePath))).toBe(true);

    const listed = listDecisions(tempRoot);
    expect(listed.total).toBe(2);
    expect(listed.docsCount).toBe(1);
    expect(listed.workspaceCount).toBe(1);
  });

  it('enforces real file-backed device auth lifecycle', () => {
    const requested = requestDeviceCode(tempRoot);
    expect(requested.userCode).toMatch(/^TWN-[A-Z2-9]{4}$/);
    expect(requested.verificationUri).toBe('/device');
    expect(requested.expiresIn).toBe(300);

    expect(lookupDeviceCode(requested.userCode, tempRoot).status).toBe('PENDING');
    expect(pollDeviceToken(requested.deviceCode, tempRoot)).toEqual({ status: 'PENDING' });
    expect(pollDeviceToken('DEV-unknown', tempRoot)).toEqual({ status: 'NOT_FOUND' });

    const verifyMissing = verifyDeviceCode('TWN-ZZZZ', undefined, tempRoot);
    expect(verifyMissing.ok).toBe(false);

    const verifyOk = verifyDeviceCode(requested.userCode, 'dev@atlas.local', tempRoot);
    expect(verifyOk).toEqual({
      ok: true,
      status: 'AUTHORIZED',
      userCode: requested.userCode,
    });

    const authorized = pollDeviceToken(requested.deviceCode, tempRoot);
    expect(authorized.status).toBe('AUTHORIZED');
    if (authorized.status === 'AUTHORIZED') {
      expect(authorized.user.email).toBe('dev@atlas.local');
      expect(authorized.accessToken.startsWith('atl_')).toBe(true);
    }
  });
});

describe('compileArchitecture deterministic fallback', () => {
  const originalNvidia = process.env.NVIDIA_API_KEY;
  const originalAtlas = process.env.ATLAS_AI_API_KEY;

  beforeEach(() => {
    delete process.env.NVIDIA_API_KEY;
    delete process.env.ATLAS_AI_API_KEY;
  });

  afterAll(() => {
    if (originalNvidia === undefined) delete process.env.NVIDIA_API_KEY;
    else process.env.NVIDIA_API_KEY = originalNvidia;
    if (originalAtlas === undefined) delete process.env.ATLAS_AI_API_KEY;
    else process.env.ATLAS_AI_API_KEY = originalAtlas;
  });

  it('compiles a valid architecture blueprint deterministically when no API key is configured', async () => {
    const result = await compileArchitecture({
      projectName: 'Fleet Guard',
      projectStack: 'nextjs-typescript',
      projectDomain: 'logistics',
      projectIdea: 'Real-time vehicle dispatch and maintenance tracking platform',
    });

    expect(result.mode).toBe('deterministic');
    expect(result.projectName).toBe('Fleet Guard');
    expect(result.modules.length).toBeGreaterThanOrEqual(4);
    expect(result.adrs.length).toBeGreaterThanOrEqual(2);
    expect(result.backlog.length).toBeGreaterThanOrEqual(4);
    expect(result.roadmap.length).toBeGreaterThanOrEqual(2);
    expect(result.aiPrompts.length).toBeGreaterThanOrEqual(3);
    expect(parseAndValidateBlueprintYaml(result.blueprintYaml).valid).toBe(true);
  });
});
