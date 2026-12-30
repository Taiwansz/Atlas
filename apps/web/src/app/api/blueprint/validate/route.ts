import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getErrorMessage, safeReadRequestJson } from '../../../lib/api-utils';
import { parseAndValidateBlueprintYaml } from '../../../lib/blueprint-schema';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ValidateBlueprintRequestSchema = z.object({
  yaml: z.string(),
});

export async function POST(request: Request) {
  try {
    const jsonResult = await safeReadRequestJson(request);
    if (!jsonResult.ok) {
      return NextResponse.json({ error: jsonResult.error }, { status: 400 });
    }

    const parsed = ValidateBlueprintRequestSchema.safeParse(jsonResult.data);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'Invalid blueprint validation request',
          details: parsed.error.issues.map((issue) => ({
            path: issue.path.join('.') || 'root',
            message: issue.message,
          })),
        },
        { status: 400 },
      );
    }

    const result = parseAndValidateBlueprintYaml(parsed.data.yaml);
    return NextResponse.json(result);
  } catch (error: unknown) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
