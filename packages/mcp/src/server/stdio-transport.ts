import readline from 'readline';
import {
  AtlasMCPServer,
  JSON_RPC_ERRORS,
  type JsonRpcResponse
} from './mcp-server';

export interface StdioTransportOptions {
  input?: NodeJS.ReadableStream | undefined;
  output?: NodeJS.WritableStream | undefined;
  errorOutput?: NodeJS.WritableStream | undefined;
}

function writeJsonRpcResponse(output: NodeJS.WritableStream, response: JsonRpcResponse): void {
  output.write(`${JSON.stringify(response)}\n`);
}

function writeDiagnostic(errorOutput: NodeJS.WritableStream, message: string): void {
  errorOutput.write(`[atlas-mcp] ${message}\n`);
}

/**
 * Starts a line-delimited JSON-RPC 2.0 MCP server over stdio.
 * All diagnostics are routed strictly to stderr so stdout remains valid JSON-RPC.
 */
export function startStdioTransport(
  server: AtlasMCPServer,
  options: StdioTransportOptions = {}
): Promise<void> {
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const errorOutput = options.errorOutput ?? process.stderr;

  return new Promise<void>((resolve) => {
    const rl = readline.createInterface({
      input,
      crlfDelay: Infinity
    });

    let processingChain: Promise<void> = Promise.resolve();

    rl.on('line', (line: string) => {
      const trimmed = line.trim();
      if (trimmed.length === 0) {
        return;
      }

      processingChain = processingChain.then(async () => {
        let parsed: unknown;
        try {
          parsed = JSON.parse(trimmed) as unknown;
        } catch (err: unknown) {
          const detail = err instanceof Error ? err.message : String(err);
          writeDiagnostic(errorOutput, `Malformed JSON received: ${detail}`);
          writeJsonRpcResponse(output, {
            jsonrpc: '2.0',
            id: null,
            error: {
              code: JSON_RPC_ERRORS.PARSE_ERROR,
              message: `Parse error: ${detail}`
            }
          });
          return;
        }

        try {
          const response = await server.handleJsonRpcMessage(parsed);
          if (response !== null) {
            writeJsonRpcResponse(output, response);
          }
        } catch (err: unknown) {
          const detail = err instanceof Error ? err.message : String(err);
          writeDiagnostic(errorOutput, `Unhandled server error: ${detail}`);
          writeJsonRpcResponse(output, {
            jsonrpc: '2.0',
            id: null,
            error: {
              code: JSON_RPC_ERRORS.INTERNAL_ERROR,
              message: detail
            }
          });
        }
      });
    });

    rl.on('close', () => {
      void processingChain.finally(() => resolve());
    });
  });
}
