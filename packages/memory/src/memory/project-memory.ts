import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';

export const MemoryCategorySchema = z.enum(['DECISION', 'FEATURE', 'CONSTITUTION', 'BUG_FIX']);
export type MemoryCategory = z.infer<typeof MemoryCategorySchema>;

export const MemoryRecordSchema = z.object({
  id: z.string().min(1),
  category: MemoryCategorySchema,
  title: z.string().min(1),
  content: z.string().min(1),
  timestamp: z.string().min(1)
});
export type MemoryRecord = z.infer<typeof MemoryRecordSchema>;

export const MemoryRecordInputSchema = MemoryRecordSchema.omit({ id: true, timestamp: true });

export const MemoryQueryFilterSchema = z.object({
  category: MemoryCategorySchema.optional(),
  search: z.string().optional(),
  limit: z.number().int().positive().optional()
});

export interface MemoryQueryFilter {
  category?: MemoryRecord['category'] | undefined;
  search?: string | undefined;
  limit?: number | undefined;
}

export interface MemorySummary {
  totalRecords: number;
  malformedFiles: number;
  byCategory: Record<MemoryCategory, number>;
  latestTimestamp: string | null;
}

export class ProjectMemoryService {
  private readonly memoryDir: string;

  constructor(projectPath?: string) {
    const root = projectPath || process.cwd();
    this.memoryDir = path.join(root, '.atlas', 'memory');
    if (!fs.existsSync(this.memoryDir)) {
      fs.mkdirSync(this.memoryDir, { recursive: true });
    }
  }

  public recordEvent(record: Omit<MemoryRecord, 'id' | 'timestamp'>): MemoryRecord {
    const validated = MemoryRecordInputSchema.parse(record);
    const suffix = crypto.randomBytes(3).toString('hex');
    const id = `MEM-${Date.now()}-${suffix}`;
    const fullRecord: MemoryRecord = {
      ...validated,
      id,
      timestamp: new Date().toISOString()
    };

    if (!fs.existsSync(this.memoryDir)) {
      fs.mkdirSync(this.memoryDir, { recursive: true });
    }

    const filePath = path.join(this.memoryDir, `${id}.json`);
    fs.writeFileSync(filePath, JSON.stringify(fullRecord, null, 2), 'utf-8');
    return fullRecord;
  }

  public getHistory(): MemoryRecord[] {
    return this.readAllRecords().records;
  }

  public query(filter?: MemoryQueryFilter): MemoryRecord[] {
    const parsedFilter = filter ? MemoryQueryFilterSchema.parse(filter) : undefined;
    let records = this.readAllRecords().records;

    // Newest first for query results
    records.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

    if (parsedFilter?.category) {
      records = records.filter((r) => r.category === parsedFilter.category);
    }

    if (parsedFilter?.search && parsedFilter.search.trim().length > 0) {
      const needle = parsedFilter.search.trim().toLowerCase();
      records = records.filter(
        (r) =>
          r.title.toLowerCase().includes(needle) ||
          r.content.toLowerCase().includes(needle) ||
          r.id.toLowerCase().includes(needle)
      );
    }

    if (parsedFilter?.limit !== undefined) {
      records = records.slice(0, parsedFilter.limit);
    }

    return records;
  }

  public getSummary(): MemorySummary {
    const { records, malformedFiles } = this.readAllRecords();
    const byCategory: Record<MemoryCategory, number> = {
      DECISION: 0,
      FEATURE: 0,
      CONSTITUTION: 0,
      BUG_FIX: 0
    };

    let latestTimestamp: string | null = null;

    for (const record of records) {
      byCategory[record.category]++;
      if (latestTimestamp === null || record.timestamp > latestTimestamp) {
        latestTimestamp = record.timestamp;
      }
    }

    return {
      totalRecords: records.length,
      malformedFiles,
      byCategory,
      latestTimestamp
    };
  }

  private readAllRecords(): { records: MemoryRecord[]; malformedFiles: number } {
    if (!fs.existsSync(this.memoryDir)) {
      return { records: [], malformedFiles: 0 };
    }

    const files = fs.readdirSync(this.memoryDir).filter((f) => f.endsWith('.json'));
    const records: MemoryRecord[] = [];
    let malformedFiles = 0;

    for (const file of files) {
      const filePath = path.join(this.memoryDir, file);
      try {
        const content = fs.readFileSync(filePath, 'utf-8');
        const raw: unknown = JSON.parse(content);
        const parsed = MemoryRecordSchema.safeParse(raw);
        if (parsed.success) {
          records.push(parsed.data);
        } else {
          malformedFiles++;
        }
      } catch {
        malformedFiles++;
      }
    }

    return { records, malformedFiles };
  }
}
