import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { resolveMonorepoRoot } from './workspace-scanner';

export const DeviceCodeStatusSchema = z.enum(['PENDING', 'AUTHORIZED', 'EXPIRED']);
export type DeviceCodeStatus = z.infer<typeof DeviceCodeStatusSchema>;

export const DeviceUserSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  organizationId: z.string(),
  plan: z.string(),
});
export type DeviceUser = z.infer<typeof DeviceUserSchema>;

export const DeviceCodeEntrySchema = z.object({
  userCode: z.string(),
  deviceCode: z.string(),
  status: DeviceCodeStatusSchema,
  createdAt: z.string(),
  expiresAt: z.string(),
  verifiedAt: z.string().optional(),
  user: DeviceUserSchema.optional(),
  accessToken: z.string().optional(),
});
export type DeviceCodeEntry = z.infer<typeof DeviceCodeEntrySchema>;

const DeviceStoreSchema = z.object({
  codes: z.array(DeviceCodeEntrySchema).default([]),
});

const TTL_SECONDS = 300;
const TOKEN_TTL_DAYS = 30;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function getStorePath(rootOverride?: string): string {
  const root = rootOverride ?? resolveMonorepoRoot().root;
  return path.join(root, '.atlas', 'device-codes.json');
}

function readStore(storePath: string): DeviceCodeEntry[] {
  if (!fs.existsSync(storePath)) {
    return [];
  }

  const raw = JSON.parse(fs.readFileSync(storePath, 'utf8')) as unknown;
  const parsed = DeviceStoreSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error('Corrupted device-codes store file');
  }

  return parsed.data.codes;
}

function writeStore(storePath: string, codes: DeviceCodeEntry[]): void {
  fs.mkdirSync(path.dirname(storePath), { recursive: true });
  const payload = JSON.stringify({ codes }, null, 2);
  fs.writeFileSync(storePath, payload, 'utf8');
}

function generateUserCode(existingCodes: Set<string>): string {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const bytes = crypto.randomBytes(4);
    let suffix = '';
    for (let i = 0; i < 4; i += 1) {
      const byte = bytes[i] ?? 0;
      suffix += CODE_ALPHABET[byte % CODE_ALPHABET.length] ?? 'A';
    }
    const candidate = `TWN-${suffix}`;
    if (!existingCodes.has(candidate)) {
      return candidate;
    }
  }
  throw new Error('Unable to generate unique user code');
}

function isExpired(entry: DeviceCodeEntry, nowMs: number): boolean {
  return Date.parse(entry.expiresAt) <= nowMs;
}

function pruneAndExpire(entries: DeviceCodeEntry[], nowMs: number): DeviceCodeEntry[] {
  const retentionCutoff = nowMs - 24 * 60 * 60 * 1000;
  return entries
    .filter((entry) => Date.parse(entry.expiresAt) > retentionCutoff)
    .map((entry) => {
      if (entry.status === 'PENDING' && isExpired(entry, nowMs)) {
        return { ...entry, status: 'EXPIRED' as const };
      }
      return entry;
    });
}

export function requestDeviceCode(rootOverride?: string): {
  userCode: string;
  deviceCode: string;
  verificationUri: string;
  expiresIn: number;
  expiresAt: string;
} {
  const storePath = getStorePath(rootOverride);
  const nowMs = Date.now();
  const codes = pruneAndExpire(readStore(storePath), nowMs);
  const existingUserCodes = new Set(codes.map((c) => c.userCode));

  const userCode = generateUserCode(existingUserCodes);
  const deviceCode = `DEV-${crypto.randomBytes(16).toString('hex')}`;
  const createdAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + TTL_SECONDS * 1000).toISOString();

  codes.push({
    userCode,
    deviceCode,
    status: 'PENDING',
    createdAt,
    expiresAt,
  });

  writeStore(storePath, codes);

  return {
    userCode,
    deviceCode,
    verificationUri: '/device',
    expiresIn: TTL_SECONDS,
    expiresAt,
  };
}

export function lookupDeviceCode(
  userCode: string,
  rootOverride?: string,
): {
  found: boolean;
  status: DeviceCodeStatus | 'NOT_FOUND';
  userCode: string;
  expiresAt: string | null;
} {
  const normalized = userCode.trim().toUpperCase();
  const storePath = getStorePath(rootOverride);
  const nowMs = Date.now();
  const codes = pruneAndExpire(readStore(storePath), nowMs);
  const entry = codes.find((c) => c.userCode === normalized);

  if (!entry) {
    return {
      found: false,
      status: 'NOT_FOUND',
      userCode: normalized,
      expiresAt: null,
    };
  }

  return {
    found: true,
    status: entry.status,
    userCode: entry.userCode,
    expiresAt: entry.expiresAt,
  };
}

export function verifyDeviceCode(
  userCode: string,
  userEmail?: string,
  rootOverride?: string,
):
  | { ok: true; status: 'AUTHORIZED'; userCode: string }
  | { ok: false; code: 400 | 404; error: string } {
  const normalized = userCode.trim().toUpperCase();
  const storePath = getStorePath(rootOverride);
  const nowMs = Date.now();
  const codes = pruneAndExpire(readStore(storePath), nowMs);
  const index = codes.findIndex((c) => c.userCode === normalized);

  if (index === -1) {
    return { ok: false, code: 404, error: `Device code "${normalized}" was not found` };
  }

  const entry = codes[index];
  if (!entry) {
    return { ok: false, code: 404, error: `Device code "${normalized}" was not found` };
  }

  if (entry.status === 'EXPIRED' || isExpired(entry, nowMs)) {
    codes[index] = { ...entry, status: 'EXPIRED' };
    writeStore(storePath, codes);
    return { ok: false, code: 400, error: `Device code "${normalized}" has expired` };
  }

  const resolvedEmail =
    userEmail && userEmail.trim().length > 0 ? userEmail.trim() : 'operator@atlas.local';
  const namePart = resolvedEmail.split('@')[0] ?? 'operator';
  const user: DeviceUser = {
    id: `usr-${crypto.createHash('sha256').update(resolvedEmail).digest('hex').slice(0, 10)}`,
    email: resolvedEmail,
    name: namePart,
    organizationId: 'org-atlas-local',
    plan: 'LOCAL',
  };

  const accessToken = `atl_${crypto.randomBytes(24).toString('hex')}`;
  const updated: DeviceCodeEntry = {
    ...entry,
    status: 'AUTHORIZED',
    verifiedAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + TOKEN_TTL_DAYS * 86_400_000).toISOString(),
    user,
    accessToken,
  };

  codes[index] = updated;
  writeStore(storePath, codes);

  return { ok: true, status: 'AUTHORIZED', userCode: updated.userCode };
}

export function pollDeviceToken(
  deviceCode: string,
  rootOverride?: string,
):
  | { status: 'PENDING' }
  | { status: 'EXPIRED' }
  | { status: 'NOT_FOUND' }
  | {
      status: 'AUTHORIZED';
      user: DeviceUser;
      accessToken: string;
      expiresAt: string;
    } {
  const normalized = deviceCode.trim();
  const storePath = getStorePath(rootOverride);
  const nowMs = Date.now();
  const codes = pruneAndExpire(readStore(storePath), nowMs);
  const index = codes.findIndex((c) => c.deviceCode === normalized);

  if (index === -1) {
    return { status: 'NOT_FOUND' };
  }

  const entry = codes[index];
  if (!entry) {
    return { status: 'NOT_FOUND' };
  }

  if (entry.status === 'PENDING') {
    if (isExpired(entry, nowMs)) {
      codes[index] = { ...entry, status: 'EXPIRED' };
      writeStore(storePath, codes);
      return { status: 'EXPIRED' };
    }
    return { status: 'PENDING' };
  }

  if (entry.status === 'EXPIRED') {
    return { status: 'EXPIRED' };
  }

  if (!entry.user || !entry.accessToken) {
    return { status: 'EXPIRED' };
  }

  return {
    status: 'AUTHORIZED',
    user: entry.user,
    accessToken: entry.accessToken,
    expiresAt: entry.expiresAt,
  };
}
