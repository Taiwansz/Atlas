import fs from 'fs';
import path from 'path';
import yaml from 'js-yaml';
import { isRecord } from './api-utils';
import type { AtlasBlueprint } from './blueprint-schema';

export type ModuleCategory = 'app' | 'package' | 'engine';

export interface IWorkspaceModuleInfo {
  id: string;
  name: string;
  category: ModuleCategory;
  path: string;
  description: string;
  fileCount: number;
  testCount: number;
  loc: number;
  dependencies: string[];
}

export interface IWorkspaceEdge {
  from: string;
  to: string;
}

export interface IWorkspaceCounts {
  apps: number;
  packages: number;
  engines: number;
  totalModules: number;
  files: number;
  tests: number;
  loc: number;
  adrs: number;
  rfcs: number;
}

export interface IWorkspaceScanResult {
  isLocal: boolean;
  rootPath: string;
  projectName: string;
  description: string;
  stack: string;
  counts: IWorkspaceCounts;
  modules: IWorkspaceModuleInfo[];
  edges: IWorkspaceEdge[];
}

export interface IDecisionRecord {
  id: string;
  title: string;
  status: string;
  date: string;
  source: 'docs' | 'workspace';
  filePath: string;
  summary: string;
  content: string;
}

const IGNORED_DIRS = new Set(['node_modules', 'dist', '.next', 'tmp', '.git', 'coverage']);
const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);
const CATEGORY_DIRECTORIES: { dir: string; category: ModuleCategory }[] = [
  { dir: 'apps', category: 'app' },
  { dir: 'packages', category: 'package' },
  { dir: 'engines', category: 'engine' },
];

export function isTestFilePath(filePath: string): boolean {
  const base = path.basename(filePath);
  return (
    base.includes('.spec.') ||
    base.includes('.test.') ||
    base.endsWith('_test.ts') ||
    base.endsWith('_test.js')
  );
}

export function resolveMonorepoRoot(startDir?: string): { root: string; isLocal: boolean } {
  const base = startDir ?? process.cwd();
  const parentRoot = path.resolve(base, '../..');

  if (fs.existsSync(path.join(parentRoot, 'pnpm-workspace.yaml'))) {
    return { root: parentRoot, isLocal: true };
  }

  if (fs.existsSync(path.join(base, 'pnpm-workspace.yaml'))) {
    return { root: base, isLocal: true };
  }

  const hasParentPackage = fs.existsSync(path.join(parentRoot, 'package.json'));
  const hasBasePackage = fs.existsSync(path.join(base, 'package.json'));

  if (hasParentPackage && !hasBasePackage) {
    return { root: parentRoot, isLocal: true };
  }

  return { root: base, isLocal: hasBasePackage };
}

function readJsonFile(filePath: string): Record<string, unknown> | null {
  if (!fs.existsSync(filePath)) {
    return null;
  }

  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
    return isRecord(raw) ? raw : null;
  } catch {
    return null;
  }
}

function collectDependencyNames(pkg: Record<string, unknown>): string[] {
  const collected = new Set<string>();
  const fields = ['dependencies', 'devDependencies', 'peerDependencies'] as const;

  for (const field of fields) {
    const section = pkg[field];
    if (!isRecord(section)) {
      continue;
    }

    for (const depName of Object.keys(section)) {
      if (depName.startsWith('@matheustwn/atlas-') || depName.startsWith('@atlas/')) {
        collected.add(depName);
      }
    }
  }

  return Array.from(collected).sort();
}

function countModuleStats(moduleDir: string): { fileCount: number; testCount: number; loc: number } {
  let fileCount = 0;
  let testCount = 0;
  let loc = 0;

  const stack: string[] = [moduleDir];
  while (stack.length > 0) {
    const current = stack.pop();
    if (current === undefined) {
      break;
    }

    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) {
          stack.push(path.join(current, entry.name));
        }
        continue;
      }

      if (!entry.isFile()) {
        continue;
      }

      const fullPath = path.join(current, entry.name);
      const ext = path.extname(entry.name).toLowerCase();
      if (!CODE_EXTENSIONS.has(ext) || entry.name.endsWith('.d.ts')) {
        continue;
      }

      fileCount += 1;
      if (isTestFilePath(fullPath)) {
        testCount += 1;
      }

      try {
        const content = fs.readFileSync(fullPath, 'utf8');
        loc += content.length === 0 ? 0 : content.split(/\r?\n/).length;
      } catch {
        continue;
      }
    }
  }

  return { fileCount, testCount, loc };
}

function toPosixRelative(root: string, absolutePath: string): string {
  return path.relative(root, absolutePath).split(path.sep).join('/');
}

export function countMarkdownFiles(dirPath: string): number {
  if (!fs.existsSync(dirPath)) {
    return 0;
  }

  try {
    return fs
      .readdirSync(dirPath, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.md')).length;
  } catch {
    return 0;
  }
}

function parseAdrMarkdown(
  content: string,
  fileName: string,
  source: 'docs' | 'workspace',
  filePath: string,
): IDecisionRecord {
  const lines = content.split(/\r?\n/);

  const fileIdMatch = fileName.match(/^(ADR-\d+)/i);
  const headingMatch = lines.find((line) => line.startsWith('# '))?.replace(/^#\s+/, '').trim();

  let id = fileIdMatch?.[1]?.toUpperCase() ?? path.basename(fileName, '.md').toUpperCase();
  let title = headingMatch ?? path.basename(fileName, '.md');

  if (headingMatch) {
    const splitMatch = headingMatch.match(/^(ADR-\d+)\s*[:\-]\s*(.+)$/i);
    if (splitMatch?.[1] && splitMatch[2]) {
      id = splitMatch[1].toUpperCase();
      title = splitMatch[2].trim();
    }
  }

  const statusMatch = content.match(/\*\*Status:\*\*\s*([^\r\n]+)|^Status:\s*([^\r\n]+)/im);
  const status = (statusMatch?.[1] ?? statusMatch?.[2] ?? 'PROPOSED').trim();

  const dateMatch = content.match(/\*\*Date:\*\*\s*([^\r\n]+)|^Date:\s*([^\r\n]+)/im);
  const date = (dateMatch?.[1] ?? dateMatch?.[2] ?? '').trim();

  const contextSectionMatch = content.match(
    /##\s+Context[^\r\n]*\r?\n+([\s\S]*?)(?:\r?\n##\s+|$)/i,
  );
  const rawSummarySource = contextSectionMatch?.[1] ?? lines.slice(1).join('\n');
  const firstParagraph = rawSummarySource
    .split(/\r?\n\s*\r?\n/)
    .map((chunk) => chunk.replace(/\r?\n/g, ' ').replace(/\*\*|`/g, '').trim())
    .find((chunk) => chunk.length > 0 && !chunk.startsWith('---') && !chunk.startsWith('#'));

  const summary =
    firstParagraph !== undefined
      ? firstParagraph.length > 240
        ? `${firstParagraph.slice(0, 237)}...`
        : firstParagraph
      : '';

  return {
    id,
    title,
    status,
    date,
    source,
    filePath,
    summary,
    content,
  };
}

function getAdrSortNumber(id: string): number {
  const match = id.match(/(\d+)/);
  return match?.[1] ? Number.parseInt(match[1], 10) : Number.MAX_SAFE_INTEGER;
}

export function scanDecisions(root: string): IDecisionRecord[] {
  const sources: { dir: string; source: 'docs' | 'workspace' }[] = [
    { dir: path.join(root, 'docs', 'adr'), source: 'docs' },
    { dir: path.join(root, '.atlas', 'decisions'), source: 'workspace' },
  ];

  const decisions: IDecisionRecord[] = [];
  for (const item of sources) {
    if (!fs.existsSync(item.dir)) {
      continue;
    }

    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(item.dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.md')) {
        continue;
      }

      const fullPath = path.join(item.dir, entry.name);
      try {
        const content = fs.readFileSync(fullPath, 'utf8');
        decisions.push(
          parseAdrMarkdown(content, entry.name, item.source, toPosixRelative(root, fullPath)),
        );
      } catch {
        continue;
      }
    }
  }

  return decisions.sort((a, b) => {
    const diff = getAdrSortNumber(a.id) - getAdrSortNumber(b.id);
    if (diff !== 0) {
      return diff;
    }
    return a.id.localeCompare(b.id);
  });
}

export function scanWorkspace(rootOverride?: string): IWorkspaceScanResult {
  const resolved = rootOverride
    ? { root: rootOverride, isLocal: fs.existsSync(path.join(rootOverride, 'package.json')) }
    : resolveMonorepoRoot();
  const root = resolved.root;

  const rootPkg = readJsonFile(path.join(root, 'package.json'));
  const projectName =
    rootPkg && typeof rootPkg.name === 'string' && rootPkg.name.trim().length > 0
      ? rootPkg.name
      : 'atlas';
  const description =
    rootPkg && typeof rootPkg.description === 'string' && rootPkg.description.trim().length > 0
      ? rootPkg.description
      : 'Atlas Engineering Operating System';

  interface IRawScannedModule {
    folder: string;
    category: ModuleCategory;
    relPath: string;
    pkgName: string;
    description: string;
    fileCount: number;
    testCount: number;
    loc: number;
    rawDeps: string[];
  }

  const rawModules: IRawScannedModule[] = [];

  for (const { dir, category } of CATEGORY_DIRECTORIES) {
    const categoryDir = path.join(root, dir);
    if (!fs.existsSync(categoryDir)) {
      continue;
    }

    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(categoryDir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isDirectory() || IGNORED_DIRS.has(entry.name)) {
        continue;
      }

      const moduleDir = path.join(categoryDir, entry.name);
      const pkg = readJsonFile(path.join(moduleDir, 'package.json'));
      const stats = countModuleStats(moduleDir);
      const defaultDesc =
        category === 'app'
          ? 'Application module'
          : category === 'engine'
            ? 'Analysis engine module'
            : 'Core package module';

      rawModules.push({
        folder: entry.name,
        category,
        relPath: toPosixRelative(root, moduleDir),
        pkgName: pkg && typeof pkg.name === 'string' ? pkg.name : entry.name,
        description:
          pkg && typeof pkg.description === 'string' && pkg.description.trim().length > 0
            ? pkg.description
            : defaultDesc,
        fileCount: stats.fileCount,
        testCount: stats.testCount,
        loc: stats.loc,
        rawDeps: pkg ? collectDependencyNames(pkg) : [],
      });
    }
  }

  const folderCounts = new Map<string, number>();
  for (const mod of rawModules) {
    folderCounts.set(mod.folder, (folderCounts.get(mod.folder) ?? 0) + 1);
  }

  const lookupToId = new Map<string, string>();
  const modulesWithIds = rawModules.map((mod) => {
    const count = folderCounts.get(mod.folder) ?? 1;
    const id = count > 1 ? `${mod.category}-${mod.folder}` : mod.folder;
    lookupToId.set(mod.pkgName, id);
    lookupToId.set(`@atlas/${mod.folder}`, id);
    lookupToId.set(`@matheustwn/atlas-${mod.folder}`, id);
    lookupToId.set(mod.folder, id);
    return { ...mod, id };
  });

  const modules: IWorkspaceModuleInfo[] = [];
  const edges: IWorkspaceEdge[] = [];
  const edgeKeys = new Set<string>();

  for (const mod of modulesWithIds) {
    const resolvedDeps = new Set<string>();
    for (const depName of mod.rawDeps) {
      const targetId = lookupToId.get(depName);
      if (targetId && targetId !== mod.id) {
        resolvedDeps.add(targetId);
        const edgeKey = `${mod.id}->${targetId}`;
        if (!edgeKeys.has(edgeKey)) {
          edgeKeys.add(edgeKey);
          edges.push({ from: mod.id, to: targetId });
        }
      } else {
        resolvedDeps.add(depName);
      }
    }

    modules.push({
      id: mod.id,
      name: mod.pkgName,
      category: mod.category,
      path: mod.relPath,
      description: mod.description,
      fileCount: mod.fileCount,
      testCount: mod.testCount,
      loc: mod.loc,
      dependencies: Array.from(resolvedDeps).sort(),
    });
  }

  const decisions = scanDecisions(root);
  const rfcs = countMarkdownFiles(path.join(root, 'docs', 'rfc'));

  const apps = modules.filter((m) => m.category === 'app').length;
  const packages = modules.filter((m) => m.category === 'package').length;
  const engines = modules.filter((m) => m.category === 'engine').length;
  const files = modules.reduce((sum, m) => sum + m.fileCount, 0);
  const tests = modules.reduce((sum, m) => sum + m.testCount, 0);
  const loc = modules.reduce((sum, m) => sum + m.loc, 0);

  return {
    isLocal: resolved.isLocal,
    rootPath: root,
    projectName,
    description,
    stack: 'nextjs-typescript-monorepo',
    counts: {
      apps,
      packages,
      engines,
      totalModules: modules.length,
      files,
      tests,
      loc,
      adrs: decisions.length,
      rfcs,
    },
    modules,
    edges,
  };
}

export function generateWorkspaceBlueprintYaml(scan: IWorkspaceScanResult): string {
  const blueprint: AtlasBlueprint = {
    apiVersion: 'atlas.engineering/v1',
    metadata: {
      name: scan.projectName,
      version: '0.1.0',
      domain: 'engineering-os',
      description: scan.description,
      owner: 'atlas-architecture-team',
    },
    architecture: {
      modularity: 'monorepo',
      primaryLanguage: 'typescript',
      framework: 'nextjs-14',
      database: 'postgresql',
    },
    components: scan.modules.map((mod) => ({
      id: mod.id,
      name: mod.name,
      type: mod.category,
      description: mod.description,
      path: mod.path,
      dependencies: mod.dependencies,
      responsibilities: [],
    })),
    constitutionRules: [
      {
        ruleId: 'SEC-NO-HARDCODED-SECRETS',
        severity: 'CRITICAL',
        description: 'Disallow hardcoded API tokens, PATs, or cloud access keys in source code.',
      },
      {
        ruleId: 'ARCH-NO-RAW-SQL-BYPASS',
        severity: 'CRITICAL',
        description: 'Disallow direct pg.query() calls bypassing the repository layer.',
      },
      {
        ruleId: 'ARCH-CIRCULAR-DEP',
        severity: 'CRITICAL',
        description: 'Disallow circular dependency cycles between workspace modules.',
      },
      {
        ruleId: 'QUALITY-NO-TESTS',
        severity: 'MEDIUM',
        description: 'Every workspace module must include at least one automated test file.',
      },
    ],
  };

  return yaml.dump(blueprint, { lineWidth: 100, noRefs: true });
}

export function loadOrBuildBlueprintYaml(root: string, scan: IWorkspaceScanResult): string {
  const blueprintPath = path.join(root, '.atlas', 'blueprint.yaml');
  if (fs.existsSync(blueprintPath)) {
    try {
      return fs.readFileSync(blueprintPath, 'utf8');
    } catch {
      return generateWorkspaceBlueprintYaml(scan);
    }
  }
  return generateWorkspaceBlueprintYaml(scan);
}
