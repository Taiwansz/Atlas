import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getErrorMessage, safeReadRequestJson } from '../../lib/api-utils';
import { auditCodeSnippet, auditWorkspace } from '../../lib/ast-auditor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const AuditPostBodySchema = z.object({
  code: z.string().optional(),
  contractCode: z.string().optional(),
  blueprintYaml: z.string().optional(),
});

export function GET() {
  try {
    const report = auditWorkspace();
    return NextResponse.json(report);
  } catch (error: unknown) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const jsonResult = await safeReadRequestJson(request);
    if (!jsonResult.ok) {
      return NextResponse.json({ error: jsonResult.error }, { status: 400 });
    }

    const parsed = AuditPostBodySchema.safeParse(jsonResult.data);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'Invalid audit request payload',
          details: parsed.error.issues.map((issue) => ({
            path: issue.path.join('.') || 'root',
            message: issue.message,
          })),
        },
        { status: 400 },
      );
    }

    const { code, contractCode, blueprintYaml } = parsed.data;
    if (code !== undefined) {
      const snippetReport = auditCodeSnippet(code, contractCode);
      return NextResponse.json(snippetReport);
    }

    const workspaceReport = auditWorkspace(
      blueprintYaml !== undefined ? { blueprintYaml } : undefined,
    );
    return NextResponse.json(workspaceReport);
  } catch (error: unknown) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
