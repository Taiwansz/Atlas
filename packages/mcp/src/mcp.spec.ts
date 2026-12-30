import fs from 'fs';
import os from 'os';
import path from 'path';
import { PassThrough } from 'stream';
import { AtlasMCPServer, JSON_RPC_ERRORS, MCP_PROTOCOL_VERSION } from './server/mcp-server';
import { startStdioTransport } from './server/stdio-transport';

describe('@matheustwn/atlas-mcp Server & JSON-RPC 2.0 Stdio Transport', () => {
  const tempDirs: string[] = [];

  const createWorkspace = (withBlueprint = false): string => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-mcp-'));
    tempDirs.push(dir);
    if (withBlueprint) {
      const atlasDir = path.join(dir, '.atlas');
      fs.mkdirSync(atlasDir, { recursive: true });
      fs.writeFileSync(
        path.join(atlasDir, 'blueprint.yaml'),
        [
          'apiVersion: atlas.engineering/v1',
          'metadata:',
          '  name: mcp-test-ws',
          '  version: 1.0.0',
          '  domain: developer-tools',
          '  description: Test workspace for MCP',
          '  owner: qa',
          'architecture:',
          '  modularity: monorepo',
          '  primaryLanguage: TypeScript',
          'components:',
          '  - id: core',
          '    name: Core',
          '    type: package',
          '    path: packages/core',
          'constitutionRules: []'
        ].join('\n'),
        'utf-8'
      );
      fs.mkdirSync(path.join(dir, 'packages', 'core', 'src'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'packages', 'core', 'src', 'index.ts'), 'export const v = 1;\n', 'utf-8');
      fs.writeFileSync(path.join(dir, 'packages', 'core', 'src', 'index.spec.ts'), 'export {};\n', 'utf-8');
    }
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

  it('lists all 6 registered MCP tools', () => {
    const server = new AtlasMCPServer(createWorkspace());
    const tools = server.getToolDefinitions();
    expect(tools).toHaveLength(6);
    expect(tools.map((t) => t.name)).toEqual([
      'read_blueprint',
      'validate_blueprint',
      'audit_drift',
      'record_decision',
      'record_memory',
      'query_memory'
    ]);
  });

  it('creates sequentially numbered ADR-NNN-<slug>.md files', async () => {
    const dir = createWorkspace();
    const server = new AtlasMCPServer(dir);

    const first = (await server.executeTool('record_decision', {
      title: 'Use TypeScript NodeNext',
      status: 'ACCEPTED',
      context: 'Need modern module resolution',
      decision: 'Adopt NodeNext compiler options'
    })) as { success: boolean; filename: string; number: number; filePath: string };

    const second = (await server.executeTool('record_decision', {
      title: 'Adopt Zod Schema Validation',
      status: 'PROPOSED',
      context: 'Enforce runtime validation',
      decision: 'Validate all external boundaries with Zod'
    })) as { success: boolean; filename: string; number: number; filePath: string };

    expect(first.success).toBe(true);
    expect(first.number).toBe(1);
    expect(first.filename).toBe('ADR-001-use-typescript-nodenext.md');
    expect(fs.existsSync(first.filePath)).toBe(true);

    expect(second.success).toBe(true);
    expect(second.number).toBe(2);
    expect(second.filename).toBe('ADR-002-adopt-zod-schema-validation.md');
    expect(fs.existsSync(second.filePath)).toBe(true);
  });

  it('handles full JSON-RPC 2.0 initialize -> notifications/initialized -> ping -> tools/list -> tools/call cycle', async () => {
    const dir = createWorkspace(true);
    const server = new AtlasMCPServer(dir);

    const initRes = await server.handleJsonRpcMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: MCP_PROTOCOL_VERSION, capabilities: {} }
    });
    expect(initRes?.id).toBe(1);
    expect((initRes?.result as { protocolVersion: string }).protocolVersion).toBe(MCP_PROTOCOL_VERSION);

    const notifyRes = await server.handleJsonRpcMessage({
      jsonrpc: '2.0',
      method: 'notifications/initialized'
    });
    expect(notifyRes).toBeNull();

    const pingRes = await server.handleJsonRpcMessage({
      jsonrpc: '2.0',
      id: 2,
      method: 'ping'
    });
    expect(pingRes?.result).toEqual({});

    const listRes = await server.handleJsonRpcMessage({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/list'
    });
    const listedTools = (listRes?.result as { tools: Array<{ name: string }> }).tools;
    expect(listedTools).toHaveLength(6);

    const recordMemRes = await server.handleJsonRpcMessage({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'record_memory',
        arguments: {
          category: 'DECISION',
          title: 'MCP Stdio Enabled',
          content: 'Line-delimited JSON-RPC 2.0 active'
        }
      }
    });
    expect(recordMemRes?.error).toBeUndefined();

    const queryMemRes = await server.handleJsonRpcMessage({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'query_memory',
        arguments: { category: 'DECISION', search: 'Stdio' }
      }
    });
    const contentText = (
      queryMemRes?.result as { content: Array<{ type: string; text: string }> }
    ).content[0]?.text;
    expect(contentText).toBeDefined();
    const parsedQuery = JSON.parse(contentText ?? '{}') as {
      records: Array<{ title: string }>;
      summary: { totalRecords: number };
    };
    expect(parsedQuery.records).toHaveLength(1);
    expect(parsedQuery.records[0]?.title).toBe('MCP Stdio Enabled');
    expect(parsedQuery.summary.totalRecords).toBe(1);

    const auditRes = await server.handleJsonRpcMessage({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: { name: 'audit_drift', arguments: {} }
    });
    const auditText = (
      auditRes?.result as { content: Array<{ type: string; text: string }> }
    ).content[0]?.text;
    const auditReport = JSON.parse(auditText ?? '{}') as { status: string; engineeringScore: number };
    expect(auditReport.status).toBe('PASSED');
    expect(auditReport.engineeringScore).toBe(1000);
  });

  it('returns standard JSON-RPC errors -32601, -32602, and -32000', async () => {
    const dir = createWorkspace(false);
    const server = new AtlasMCPServer(dir);

    const methodNotFound = await server.handleJsonRpcMessage({
      jsonrpc: '2.0',
      id: 10,
      method: 'nonexistent/method'
    });
    expect(methodNotFound?.error?.code).toBe(JSON_RPC_ERRORS.METHOD_NOT_FOUND);

    const unknownTool = await server.handleJsonRpcMessage({
      jsonrpc: '2.0',
      id: 11,
      method: 'tools/call',
      params: { name: 'missing_tool', arguments: {} }
    });
    expect(unknownTool?.error?.code).toBe(JSON_RPC_ERRORS.INVALID_PARAMS);

    const badArgs = await server.handleJsonRpcMessage({
      jsonrpc: '2.0',
      id: 12,
      method: 'tools/call',
      params: { name: 'record_memory', arguments: { category: 'INVALID' } }
    });
    expect(badArgs?.error?.code).toBe(JSON_RPC_ERRORS.INVALID_PARAMS);

    const missingBlueprintErr = await server.handleJsonRpcMessage({
      jsonrpc: '2.0',
      id: 13,
      method: 'tools/call',
      params: { name: 'read_blueprint', arguments: {} }
    });
    expect(missingBlueprintErr?.error?.code).toBe(JSON_RPC_ERRORS.SERVER_ERROR);
  });

  it('runs stdio transport writing only valid JSON-RPC to stdout and diagnostics to stderr', async () => {
    const dir = createWorkspace(false);
    const server = new AtlasMCPServer(dir);

    const input = new PassThrough();
    const output = new PassThrough();
    const stderr = new PassThrough();

    let stdoutData = '';
    let stderrData = '';
    output.on('data', (chunk: Buffer) => {
      stdoutData += chunk.toString('utf-8');
    });
    stderr.on('data', (chunk: Buffer) => {
      stderrData += chunk.toString('utf-8');
    });

    const transportPromise = startStdioTransport(server, { input, output, errorOutput: stderr });

    input.write('not-json\n');
    input.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' })}\n`);
    input.end();

    await transportPromise;

    const lines = stdoutData
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as { id: number | null; error?: { code: number }; result?: unknown });

    expect(lines).toHaveLength(2);
    expect(lines[0]?.error?.code).toBe(JSON_RPC_ERRORS.PARSE_ERROR);
    expect(lines[1]?.id).toBe(1);
    expect(lines[1]?.result).toEqual({});
    expect(stderrData).toContain('Malformed JSON received');
  });
});
