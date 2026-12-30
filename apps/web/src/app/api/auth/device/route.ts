import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getErrorMessage, safeReadRequestJson } from '../../../lib/api-utils';
import {
  lookupDeviceCode,
  pollDeviceToken,
  requestDeviceCode,
  verifyDeviceCode,
} from '../../../lib/device-auth-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DeviceActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('request_code'),
  }),
  z.object({
    action: z.literal('verify_code'),
    userCode: z.string().trim().min(1, 'userCode is required'),
    userEmail: z.string().trim().email('userEmail must be a valid email').optional(),
  }),
  z.object({
    action: z.literal('poll_token'),
    deviceCode: z.string().trim().min(1, 'deviceCode is required'),
  }),
]);

export function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const userCode = url.searchParams.get('userCode');
    if (!userCode || userCode.trim().length === 0) {
      return NextResponse.json(
        { error: 'userCode query parameter is required' },
        { status: 400 },
      );
    }

    const result = lookupDeviceCode(userCode);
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

    const parsed = DeviceActionSchema.safeParse(jsonResult.data);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'Invalid device auth request',
          details: parsed.error.issues.map((issue) => ({
            path: issue.path.join('.') || 'root',
            message: issue.message,
          })),
        },
        { status: 400 },
      );
    }

    const payload = parsed.data;
    if (payload.action === 'request_code') {
      return NextResponse.json(requestDeviceCode());
    }

    if (payload.action === 'verify_code') {
      const outcome = verifyDeviceCode(payload.userCode, payload.userEmail);
      if (!outcome.ok) {
        return NextResponse.json({ error: outcome.error }, { status: outcome.code });
      }
      return NextResponse.json({
        success: true,
        status: outcome.status,
        userCode: outcome.userCode,
      });
    }

    const pollOutcome = pollDeviceToken(payload.deviceCode);
    if (pollOutcome.status === 'NOT_FOUND') {
      return NextResponse.json(
        { error: 'Device code was not found' },
        { status: 404 },
      );
    }

    return NextResponse.json(pollOutcome);
  } catch (error: unknown) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
