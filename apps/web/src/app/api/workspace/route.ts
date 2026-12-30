import { NextResponse } from 'next/server';
import { getErrorMessage } from '../../lib/api-utils';
import { loadOrBuildBlueprintYaml, scanWorkspace } from '../../lib/workspace-scanner';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET() {
  try {
    const scan = scanWorkspace();
    const blueprintYaml = loadOrBuildBlueprintYaml(scan.rootPath, scan);

    return NextResponse.json({
      isLocal: scan.isLocal,
      projectName: scan.projectName,
      description: scan.description,
      stack: scan.stack,
      rootPath: scan.rootPath,
      counts: scan.counts,
      modules: scan.modules,
      edges: scan.edges,
      blueprintYaml,
    });
  } catch (error: unknown) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
