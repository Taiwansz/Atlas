import fs from 'fs';
import os from 'os';
import path from 'path';
import { handleInit } from './commands/init.command';
import { handleValidate } from './commands/validate.command';
import { handleAudit } from './commands/audit.command';
import { handleStatus } from './commands/status.command';
import { handleMCP } from './commands/mcp.command';

describe('@matheustwn/atlas-cli commands', () => {
  let tempDir: string;
  let logSpy: jest.SpyInstance;
  let errSpy: jest.SpyInstance;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-cli-test-'));
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    errSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    logSpy.mockRestore();
    errSpy.mockRestore();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('initializes workspace blueprint, constitution, and cursor adapter', () => {
    handleInit('demo-service', { domain: 'platform', agent: 'cursor', projectPath: tempDir });

    expect(fs.existsSync(path.join(tempDir, '.atlas', 'blueprint.yaml'))).toBe(true);
    expect(fs.existsSync(path.join(tempDir, '.atlas', 'constitution.md'))).toBe(true);
    expect(fs.existsSync(path.join(tempDir, '.cursor', 'rules', 'atlas.mdc'))).toBe(true);

    const yaml = fs.readFileSync(path.join(tempDir, '.atlas', 'blueprint.yaml'), 'utf-8');
    expect(yaml).toContain('demo-service');
    expect(yaml).toContain('platform');
  });

  it('installs claude skill adapter without duplicating existing blueprint', () => {
    handleInit('alpha', { agent: 'claude', projectPath: tempDir });
    const bpPath = path.join(tempDir, '.atlas', 'blueprint.yaml');
    const before = fs.readFileSync(bpPath, 'utf-8');

    handleInit('beta', { agent: 'claude', projectPath: tempDir });
    expect(fs.readFileSync(bpPath, 'utf-8')).toBe(before);
    expect(fs.existsSync(path.join(tempDir, '.claude', 'skills', 'atlas', 'SKILL.md'))).toBe(true);
  });

  it('validates generated blueprint cleanly and prints workspace status', () => {
    handleInit('valid-app', { projectPath: tempDir });
    logSpy.mockClear();

    handleValidate({ projectPath: tempDir });
    const valOut = logSpy.mock.calls.flat().join('\n');
    expect(valOut).toContain('valid');

    logSpy.mockClear();
    handleStatus(tempDir);
    const statusOut = logSpy.mock.calls.flat().join('\n');
    expect(statusOut).toContain('Initialized (.atlas/)');
    expect(statusOut).toContain('Blueprint: [OK] Present');
    expect(statusOut).toContain('Constitution: [OK] Present');
  });

  it('runs RFC-004 audit in JSON mode producing parseable score report', () => {
    handleInit('audited-app', { projectPath: tempDir });
    logSpy.mockClear();

    handleAudit({ json: true, projectPath: tempDir });
    const raw = logSpy.mock.calls.flat().join('\n');
    const report = JSON.parse(raw) as {
      engineeringScore: number;
      scorePercent: number;
      status: string;
      metrics: { filesScanned: number };
    };
    expect(report.engineeringScore).toBeGreaterThanOrEqual(0);
    expect(report.engineeringScore).toBeLessThanOrEqual(1000);
    expect(typeof report.scorePercent).toBe('number');
    expect(typeof report.status).toBe('string');
    expect(typeof report.metrics.filesScanned).toBe('number');
  });

  it('lists all 6 MCP tools cleanly with zero emojis', async () => {
    await handleMCP({ projectPath: tempDir, list: true });
    const output = logSpy.mock.calls.flat().join('\n');
    expect(output).toContain('Tools Registered: 6');
    expect(output).toContain('read_blueprint');
    expect(output).toContain('validate_blueprint');
    expect(output).toContain('audit_drift');
    expect(output).toContain('record_decision');
    expect(output).toContain('record_memory');
    expect(output).toContain('query_memory');
    expect(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u.test(output)).toBe(false);
  });
});
