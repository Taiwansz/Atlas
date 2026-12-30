import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { parseBlueprintYaml, validateBlueprint } from '@matheustwn/atlas-blueprint';
import { AuditEngine } from '@matheustwn/atlas-audit';
import { MemoryCategorySchema, ProjectMemoryService } from '@matheustwn/atlas-memory';

export const MCP_PROTOCOL_VERSION = '2024-11-05';
export const MCP_SERVER_NAME = 'atlas-mcp-server';
export const MCP_SERVER_VERSION = '0.1.0';

export const JSON_RPC_ERRORS = {
  PARSE_ERROR: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INVALID_PARAMS: -32602,
  INTERNAL_ERROR: -32603,
  SERVER_ERROR: -32000
} as const;

export interface MCPToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export type JsonRpcId = string | number | null;

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: JsonRpcId | undefined;
  method: string;
  params?: unknown;
}

export interface JsonRpcErrorObject {
  code: number;
  message: string;
  data?: unknown;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: JsonRpcId;
  result?: unknown;
  error?: JsonRpcErrorObject;
}

const JsonRpcRequestSchema = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.string(), z.number(), z.null()]).optional(),
  method: z.string().min(1),
  params: z.unknown().optional()
});

const RecordDecisionArgsSchema = z.object({
  title: z.string().min(1, 'title is required'),
  status: z.string().min(1, 'status is required'),
  context: z.string().min(1, 'context is required'),
  decision: z.string().min(1, 'decision is required')
});

const RecordMemoryArgsSchema = z.object({
  category: MemoryCategorySchema,
  title: z.string().min(1, 'title is required'),
  content: z.string().min(1, 'content is required')
});

const QueryMemoryArgsSchema = z.object({
  category: MemoryCategorySchema.optional(),
  search: z.string().optional(),
  limit: z.number().int().positive().optional()
});

const ToolCallParamsSchema = z.object({
  name: z.string().min(1, 'Tool name is required'),
  arguments: z.record(z.unknown()).optional()
});

function slugifyTitle(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug.length > 0 ? slug : 'decision';
}

function getNextAdrNumber(decisionsDir: string): number {
  if (!fs.existsSync(decisionsDir)) {
    return 1;
  }
  const files = fs.readdirSync(decisionsDir);
  let maxNum = 0;
  for (const file of files) {
    const match = /^ADR-(\d+)/i.exec(file);
    if (match?.[1]) {
      const num = Number.parseInt(match[1], 10);
      if (Number.isFinite(num) && num > maxNum) {
        maxNum = num;
      }
    }
  }
  return maxNum + 1;
}

function makeErrorResponse(
  id: JsonRpcId,
  code: number,
  message: string,
  data?: unknown
): JsonRpcResponse {
  const error: JsonRpcErrorObject = { code, message };
  if (data !== undefined) {
    error.data = data;
  }
  return {
    jsonrpc: '2.0',
    id,
    error
  };
}

export class AtlasMCPServer {
  private readonly projectPath: string;
  private readonly memoryService: ProjectMemoryService;

  constructor(projectPath?: string) {
    this.projectPath = projectPath || process.cwd();
    this.memoryService = new ProjectMemoryService(this.projectPath);
  }

  public getToolDefinitions(): MCPToolDefinition[] {
    return [
      {
        name: 'read_blueprint',
        description: 'Reads and returns the authoritative .atlas/blueprint.yaml of the workspace',
        parameters: { type: 'object', properties: {} }
      },
      {
        name: 'validate_blueprint',
        description: 'Validates workspace .atlas/blueprint.yaml against Zod schema and returns errors',
        parameters: { type: 'object', properties: {} }
      },
      {
        name: 'audit_drift',
        description: 'Runs complete RFC-004 Engineering Score audit and physical AST code drift check',
        parameters: { type: 'object', properties: {} }
      },
      {
        name: 'record_decision',
        description: 'Records a numbered Architectural Decision Record (ADR-NNN-<slug>.md) in .atlas/decisions/',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            status: { type: 'string' },
            context: { type: 'string' },
            decision: { type: 'string' }
          },
          required: ['title', 'status', 'context', 'decision']
        }
      },
      {
        name: 'record_memory',
        description: 'Records a governance event in .atlas/memory/ via ProjectMemoryService',
        parameters: {
          type: 'object',
          properties: {
            category: { type: 'string', enum: ['DECISION', 'FEATURE', 'CONSTITUTION', 'BUG_FIX'] },
            title: { type: 'string' },
            content: { type: 'string' }
          },
          required: ['category', 'title', 'content']
        }
      },
      {
        name: 'query_memory',
        description: 'Queries workspace memory records by category, search text, and limit',
        parameters: {
          type: 'object',
          properties: {
            category: { type: 'string', enum: ['DECISION', 'FEATURE', 'CONSTITUTION', 'BUG_FIX'] },
            search: { type: 'string' },
            limit: { type: 'number' }
          }
        }
      }
    ];
  }

  public async executeTool(toolName: string, args: Record<string, unknown> = {}): Promise<unknown> {
    const blueprintPath = path.join(this.projectPath, '.atlas', 'blueprint.yaml');

    switch (toolName) {
      case 'read_blueprint': {
        if (!fs.existsSync(blueprintPath)) {
          throw new Error('No .atlas/blueprint.yaml found in workspace');
        }
        const yamlContent = fs.readFileSync(blueprintPath, 'utf-8');
        return { yamlContent, blueprint: parseBlueprintYaml(yamlContent) };
      }
      case 'validate_blueprint': {
        if (!fs.existsSync(blueprintPath)) {
          throw new Error('No .atlas/blueprint.yaml found in workspace');
        }
        const yamlContent = fs.readFileSync(blueprintPath, 'utf-8');
        const parsed = parseBlueprintYaml(yamlContent);
        return validateBlueprint(parsed);
      }
      case 'audit_drift': {
        if (!fs.existsSync(blueprintPath)) {
          throw new Error('No .atlas/blueprint.yaml found in workspace');
        }
        const yamlContent = fs.readFileSync(blueprintPath, 'utf-8');
        const blueprint = parseBlueprintYaml(yamlContent);
        const engine = new AuditEngine();
        return engine.auditWorkspace(this.projectPath, blueprint);
      }
      case 'record_decision': {
        const parsedArgs = RecordDecisionArgsSchema.parse(args);
        const decisionsDir = path.join(this.projectPath, '.atlas', 'decisions');
        if (!fs.existsSync(decisionsDir)) {
          fs.mkdirSync(decisionsDir, { recursive: true });
        }
        const nextNum = getNextAdrNumber(decisionsDir);
        const padded = String(nextNum).padStart(3, '0');
        const slug = slugifyTitle(parsedArgs.title);
        const filename = `ADR-${padded}-${slug}.md`;
        const filePath = path.join(decisionsDir, filename);

        const adrContent = `# ADR-${padded}: ${parsedArgs.title}

- **Status:** ${parsedArgs.status}
- **Date:** ${new Date().toISOString()}

## Context
${parsedArgs.context}

## Decision
${parsedArgs.decision}
`;
        fs.writeFileSync(filePath, adrContent, 'utf-8');
        return { success: true, number: nextNum, filePath, filename };
      }
      case 'record_memory': {
        const parsedArgs = RecordMemoryArgsSchema.parse(args);
        return this.memoryService.recordEvent(parsedArgs);
      }
      case 'query_memory': {
        const parsedArgs = QueryMemoryArgsSchema.parse(args);
        return {
          records: this.memoryService.query(parsedArgs),
          summary: this.memoryService.getSummary()
        };
      }
      default:
        throw new Error(`Unknown MCP Tool: ${toolName}`);
    }
  }

  /**
   * Handles a single parsed JSON-RPC 2.0 MCP message and returns the response object,
   * or null for notifications that do not expect a response.
   */
  public async handleJsonRpcMessage(message: unknown): Promise<JsonRpcResponse | null> {
    const parsed = JsonRpcRequestSchema.safeParse(message);
    if (!parsed.success) {
      const candidateId =
        typeof message === 'object' &&
        message !== null &&
        'id' in message &&
        (typeof (message as { id: unknown }).id === 'string' ||
          typeof (message as { id: unknown }).id === 'number' ||
          (message as { id: unknown }).id === null)
          ? ((message as { id: JsonRpcId }).id)
          : null;
      return makeErrorResponse(
        candidateId,
        JSON_RPC_ERRORS.INVALID_REQUEST,
        'Invalid JSON-RPC 2.0 request envelope',
        parsed.error.errors
      );
    }

    const req = parsed.data;
    const isNotification = req.id === undefined;
    const id: JsonRpcId = req.id ?? null;

    if (req.method === 'notifications/initialized' || req.method.startsWith('notifications/')) {
      return null;
    }

    switch (req.method) {
      case 'initialize': {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: MCP_PROTOCOL_VERSION,
            capabilities: {
              tools: {}
            },
            serverInfo: {
              name: MCP_SERVER_NAME,
              version: MCP_SERVER_VERSION
            }
          }
        };
      }
      case 'ping': {
        return {
          jsonrpc: '2.0',
          id,
          result: {}
        };
      }
      case 'tools/list': {
        const tools = this.getToolDefinitions().map((tool) => ({
          name: tool.name,
          description: tool.description,
          inputSchema: tool.parameters
        }));
        return {
          jsonrpc: '2.0',
          id,
          result: { tools }
        };
      }
      case 'tools/call': {
        const callParams = ToolCallParamsSchema.safeParse(req.params);
        if (!callParams.success) {
          return makeErrorResponse(
            id,
            JSON_RPC_ERRORS.INVALID_PARAMS,
            'Invalid tools/call parameters',
            callParams.error.errors
          );
        }

        const toolNames = new Set(this.getToolDefinitions().map((t) => t.name));
        if (!toolNames.has(callParams.data.name)) {
          return makeErrorResponse(
            id,
            JSON_RPC_ERRORS.INVALID_PARAMS,
            `Unknown MCP tool: ${callParams.data.name}`
          );
        }

        try {
          const result = await this.executeTool(
            callParams.data.name,
            callParams.data.arguments ?? {}
          );
          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(result, null, 2)
                }
              ],
              isError: false
            }
          };
        } catch (err: unknown) {
          if (err instanceof z.ZodError) {
            return makeErrorResponse(
              id,
              JSON_RPC_ERRORS.INVALID_PARAMS,
              `Invalid arguments for tool "${callParams.data.name}"`,
              err.errors
            );
          }
          const messageText = err instanceof Error ? err.message : String(err);
          return makeErrorResponse(id, JSON_RPC_ERRORS.SERVER_ERROR, messageText);
        }
      }
      default: {
        if (isNotification) {
          return null;
        }
        return makeErrorResponse(
          id,
          JSON_RPC_ERRORS.METHOD_NOT_FOUND,
          `Method not found: ${req.method}`
        );
      }
    }
  }
}
