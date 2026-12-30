import { NextResponse } from 'next/server';
import { getErrorMessage, safeReadRequestJson } from '../../lib/api-utils';
import { CompileRequestSchema, compileArchitecture } from '../../lib/compiler';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const jsonResult = await safeReadRequestJson(request);
    if (!jsonResult.ok) {
      return NextResponse.json({ error: jsonResult.error }, { status: 400 });
    }

    const parsed = CompileRequestSchema.safeParse(jsonResult.data);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'Invalid compile request payload',
          details: parsed.error.issues.map((issue) => ({
            path: issue.path.join('.') || 'root',
            message: issue.message,
          })),
        },
        { status: 400 },
      );
    }

    const result = await compileArchitecture(parsed.data);
    return NextResponse.json(result);
  } catch (error: unknown) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
