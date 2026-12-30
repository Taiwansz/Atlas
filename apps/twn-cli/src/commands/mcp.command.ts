import { AtlasMCPServer, startStdioTransport } from '@matheustwn/atlas-mcp';

export interface MCPOptions {
  projectPath?: string | undefined;
  list?: boolean | undefined;
}

export async function handleMCP(options: MCPOptions = {}): Promise<void> {
  const server = new AtlasMCPServer(options.projectPath);

  if (options.list) {
    const tools = server.getToolDefinitions();
    console.log('\nAtlas Model Context Protocol (MCP) Server');
    console.log('=========================================');
    console.log(`  - Tools Registered: ${tools.length}`);

    for (const tool of tools) {
      console.log(`  - [Tool] ${tool.name}: ${tool.description}`);
    }

    console.log('\n[OK] MCP tool registry ready.\n');
    return;
  }

  process.stderr.write('[atlas-mcp] Starting JSON-RPC 2.0 stdio transport...\n');
  await startStdioTransport(server);
}
