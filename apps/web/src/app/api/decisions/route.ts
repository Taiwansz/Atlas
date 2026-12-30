import { NextResponse } from 'next/server';
import { getErrorMessage, safeReadRequestJson } from '../../lib/api-utils';
import {
  CreateDecisionSchema,
  createDecision,
  listDecisions,
} from '../../lib/decisions-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET() {
  try {
    const result = listDecisions();
    return NextResponse.json(result);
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

    const parsed = CreateDecisionSchema.safeParse(jsonResult.data);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'Invalid decision payload',
          details: parsed.error.issues.map((issue) => ({
            path: issue.path.join('.') || 'root',
            message: issue.message,
          })),
        },
        { status: 400 },
      );
    }

    const decision = createDecision(parsed.data);
    return NextResponse.json({ success: true, decision }, { status: 201 });
  } catch (error: unknown) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
