import fs from 'fs';
import path from 'path';
import ts from 'typescript';
import { parseAndValidateBlueprintYaml } from './blueprint-schema';
import {
  isTestFilePath,
  loadOrBuildBlueprintYaml,
  resolveMonorepoRoot,
  scanWorkspace,
  type IWorkspaceScanResult,
  type ModuleCategory,
} from './workspace-scanner';

export type AuditSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
export type AuditStatus = 'PASSED' | 'FAILED_THRESHOLD' | 'CONSTITUTION_VIOLATION';

export interface IAuditFinding {
  id: string;
  severity: AuditSeverity;
  ruleId: string;
  componentId?: string;
  filePath?: string;
  line?: number;
  message: string;
  recommendation: string;
}

export interface IAuditModuleHealth {
  id: string;
  name: string;
  category: ModuleCategory;
  fileCount: number;
  testCount: number;
  loc: number;
  issues: number;
}

export interface IAuditReport {
  timestamp: string;
  mode: 'live-ast';
  engineeringScore: number;
  scorePercent: number;
  status: AuditStatus;
  summary: {
    totalComponents: number;
    driftCount: number;
    criticalFindings: number;
    highFindings: number;
    mediumFindings: number;
  };
  metrics: {
    filesScanned: number;
    totalLoc: number;
    avgComplexity: number;
    maxComplexity: number;
    testFilesCount: number;
  };
  moduleHealth: IAuditModuleHealth[];
  findings: IAuditFinding[];
}

export interface ISnippetAuditResult extends IAuditReport {
  imports: string[];
  contractSymbols: string[];
  missingContractSymbols: string[];
}

const IGNORED_DIRS = new Set(['node_modules', 'dist', '.next', 'tmp', '.git', 'coverage']);
const AUDIT_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx']);

interface ISecretRule {
  label: string;
  pattern: RegExp;
}

const SECRET_RULES: ISecretRule[] = [
  { label: 'GitHub personal access token', pattern: /\bghp_[A-Za-z0-9]{20,}\b/ },
  { label: 'API secret key (sk- prefix)', pattern: /\bsk-[A-Za-z0-9_-]{20,}\b/ },
  { label: 'AWS access key ID (AKIA prefix)', pattern: /\bAKIA[0-9A-Z]{16}\b/ },
];

function getScriptKind(filePath: string): ts.ScriptKind {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.tsx') return ts.ScriptKind.TSX;
  if (ext === '.jsx') return ts.ScriptKind.JSX;
  if (ext === '.js') return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

function getLineNumber(sourceFile: ts.SourceFile, node: ts.Node): number {
  return sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
}

function isFunctionLikeNode(node: ts.Node): node is ts.FunctionLikeDeclarationBase {
  return (
    ts.isFunctionDeclaration(node) ||
    ts.isFunctionExpression(node) ||
    ts.isArrowFunction(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isGetAccessorDeclaration(node) ||
    ts.isSetAccessorDeclaration(node) ||
    ts.isConstructorDeclaration(node)
  );
}

function computeFunctionComplexity(fnNode: ts.FunctionLikeDeclarationBase): number {
  let complexity = 1;

  const visit = (node: ts.Node): void => {
    if (node !== fnNode && isFunctionLikeNode(node)) {
      return;
    }

    if (
      ts.isIfStatement(node) ||
      ts.isForStatement(node) ||
      ts.isForInStatement(node) ||
      ts.isForOfStatement(node) ||
      ts.isWhileStatement(node) ||
      ts.isDoStatement(node) ||
      ts.isCatchClause(node) ||
      ts.isConditionalExpression(node) ||
      ts.isCaseClause(node)
    ) {
      complexity += 1;
    } else if (ts.isBinaryExpression(node)) {
      const kind = node.operatorToken.kind;
      if (
        kind === ts.SyntaxKind.AmpersandAmpersandToken ||
        kind === ts.SyntaxKind.BarBarToken ||
        kind === ts.SyntaxKind.QuestionQuestionToken
      ) {
        complexity += 1;
      }
    }

    ts.forEachChild(node, visit);
  };

  if (fnNode.body) {
    visit(fnNode.body);
  }

  return complexity;
}

function isRawPgQueryCall(node: ts.CallExpression, sourceFile: ts.SourceFile): boolean {
  if (!ts.isPropertyAccessExpression(node.expression)) {
    return false;
  }

  if (node.expression.name.text !== 'query') {
    return false;
  }

  const receiverText = node.expression.expression.getText(sourceFile).trim();
  return receiverText === 'pg' || receiverText.endsWith('.pg');
}

function detectSecretLabel(text: string): string | null {
  for (const rule of SECRET_RULES) {
    if (rule.pattern.test(text)) {
      return rule.label;
    }
  }
  return null;
}

interface IFileAnalysis {
  loc: number;
  imports: string[];
  complexities: number[];
  findings: Omit<IAuditFinding, 'id'>[];
}

function analyzeSourceCode(
  code: string,
  filePath: string,
  componentId: string | undefined,
  isTestFile: boolean,
): IFileAnalysis {
  const sourceFile = ts.createSourceFile(
    filePath,
    code,
    ts.ScriptTarget.Latest,
    true,
    getScriptKind(filePath),
  );

  const loc = code.length === 0 ? 0 : code.split(/\r?\n/).length;
  const imports: string[] = [];
  const complexities: number[] = [];
  const findings: Omit<IAuditFinding, 'id'>[] = [];

  const checkLiteralForSecret = (text: string, node: ts.Node): void => {
    const label = detectSecretLabel(text);
    if (!label) {
      return;
    }

    findings.push({
      severity: 'CRITICAL',
      ruleId: 'SEC-HARDCODED-SECRET',
      componentId,
      filePath,
      line: getLineNumber(sourceFile, node),
      message: `Potential hardcoded secret detected (${label}). Value redacted.`,
      recommendation:
        'Remove the literal credential from source code, rotate it immediately, and load it from environment variables or a secret manager.',
    });
  };

  const recordSpecifier = (specifier: string, node: ts.Node): void => {
    imports.push(specifier);
    if (!isTestFile && specifier.startsWith('@atlas/')) {
      findings.push({
        severity: 'MEDIUM',
        ruleId: 'ARCH-LEGACY-IMPORT',
        componentId,
        filePath,
        line: getLineNumber(sourceFile, node),
        message: `Legacy module specifier "${specifier}" detected instead of @matheustwn/atlas-*.`,
        recommendation:
          'Migrate the import specifier to the published @matheustwn/atlas-* package namespace or a declared local path alias.',
      });
    }
  };

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      recordSpecifier(node.moduleSpecifier.text, node.moduleSpecifier);
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier !== undefined &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      recordSpecifier(node.moduleSpecifier.text, node.moduleSpecifier);
    } else if (ts.isCallExpression(node)) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments.length === 1) {
        const arg = node.arguments[0];
        if (arg && ts.isStringLiteralLike(arg)) {
          recordSpecifier(arg.text, arg);
        }
      } else if (
        ts.isIdentifier(node.expression) &&
        node.expression.text === 'require' &&
        node.arguments.length === 1
      ) {
        const arg = node.arguments[0];
        if (arg && ts.isStringLiteralLike(arg)) {
          recordSpecifier(arg.text, arg);
        }
      }

      if (!isTestFile && isRawPgQueryCall(node, sourceFile)) {
        findings.push({
          severity: 'CRITICAL',
          ruleId: 'ARCH-RAW-SQL-BYPASS',
          componentId,
          filePath,
          line: getLineNumber(sourceFile, node),
          message: 'Direct pg.query() call bypasses the repository abstraction layer.',
          recommendation:
            'Route database queries through an approved repository contract with parameterized statements.',
        });
      }
    }

    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      checkLiteralForSecret(node.text, node);
    }

    if (!isTestFile && isFunctionLikeNode(node)) {
      complexities.push(computeFunctionComplexity(node));
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);

  return { loc, imports, complexities, findings };
}

function collectModuleFiles(moduleDir: string): string[] {
  const files: string[] = [];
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

      const ext = path.extname(entry.name).toLowerCase();
      if (!AUDIT_EXTENSIONS.has(ext) || entry.name.endsWith('.d.ts')) {
        continue;
      }

      files.push(path.join(current, entry.name));
    }
  }

  return files.sort();
}

function detectCircularDependencies(edges: { from: string; to: string }[]): string[][] {
  const adjacency = new Map<string, string[]>();
  for (const edge of edges) {
    const list = adjacency.get(edge.from) ?? [];
    if (!list.includes(edge.to)) {
      list.push(edge.to);
    }
    adjacency.set(edge.from, list);
  }

  const visited = new Set<string>();
  const inStack = new Set<string>();
  const stack: string[] = [];
  const cycles: string[][] = [];
  const cycleKeys = new Set<string>();

  const dfs = (node: string): void => {
    visited.add(node);
    inStack.add(node);
    stack.push(node);

    const neighbors = adjacency.get(node) ?? [];
    for (const neighbor of neighbors) {
      if (!visited.has(neighbor)) {
        dfs(neighbor);
      } else if (inStack.has(neighbor)) {
        const startIdx = stack.indexOf(neighbor);
        if (startIdx >= 0) {
          const cycle = [...stack.slice(startIdx), neighbor];
          const canonical = cycle.slice(0, -1).slice().sort().join('->');
          if (!cycleKeys.has(canonical)) {
            cycleKeys.add(canonical);
            cycles.push(cycle);
          }
        }
      }
    }

    stack.pop();
    inStack.delete(node);
  };

  for (const node of Array.from(adjacency.keys())) {
    if (!visited.has(node)) {
      dfs(node);
    }
  }

  return cycles;
}

function computeScoreAndStatus(
  findings: IAuditFinding[],
  avgComplexity: number,
  maxComplexity: number,
): { engineeringScore: number; scorePercent: number; status: AuditStatus } {
  let criticalCount = 0;
  let highCount = 0;
  let mediumCount = 0;

  for (const finding of findings) {
    if (finding.severity === 'CRITICAL') criticalCount += 1;
    else if (finding.severity === 'HIGH') highCount += 1;
    else if (finding.severity === 'MEDIUM') mediumCount += 1;
  }

  let penalty = criticalCount * 150 + highCount * 60 + mediumCount * 25;
  if (avgComplexity > 6) {
    penalty += Math.min(60, Math.round((avgComplexity - 6) * 10));
  }
  if (maxComplexity > 25) {
    penalty += Math.min(60, Math.round((maxComplexity - 25) * 2));
  }

  const engineeringScore = Math.max(0, Math.min(1000, 1000 - penalty));
  const scorePercent = Math.round(engineeringScore / 10);

  let status: AuditStatus = 'PASSED';
  if (criticalCount > 0) {
    status = 'CONSTITUTION_VIOLATION';
  } else if (engineeringScore < 700) {
    status = 'FAILED_THRESHOLD';
  }

  return { engineeringScore, scorePercent, status };
}

function extractContractSymbols(contractCode: string): string[] {
  const sf = ts.createSourceFile('contract.ts', contractCode, ts.ScriptTarget.Latest, true);
  const symbols: string[] = [];

  const visit = (node: ts.Node): void => {
    if (ts.isInterfaceDeclaration(node)) {
      symbols.push(node.name.text);
      for (const member of node.members) {
        if (ts.isMethodSignature(member) && member.name) {
          symbols.push(member.name.getText(sf));
        }
      }
    } else if (ts.isTypeAliasDeclaration(node)) {
      symbols.push(node.name.text);
    } else if (ts.isClassDeclaration(node) && node.name) {
      symbols.push(node.name.text);
    }
    ts.forEachChild(node, visit);
  };

  visit(sf);
  return Array.from(new Set(symbols));
}

function extractDeclaredIdentifiers(code: string): Set<string> {
  const sf = ts.createSourceFile('snippet.ts', code, ts.ScriptTarget.Latest, true);
  const identifiers = new Set<string>();

  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node)) {
      identifiers.add(node.text);
    }
    ts.forEachChild(node, visit);
  };

  visit(sf);
  return identifiers;
}

export function auditWorkspace(options?: {
  rootPath?: string;
  blueprintYaml?: string;
}): IAuditReport {
  const root = options?.rootPath ?? resolveMonorepoRoot().root;
  const scan: IWorkspaceScanResult = scanWorkspace(root);
  const rawFindings: Omit<IAuditFinding, 'id'>[] = [];
  const moduleIssues = new Map<string, number>();

  const incrementIssue = (moduleId: string | undefined): void => {
    if (!moduleId) return;
    moduleIssues.set(moduleId, (moduleIssues.get(moduleId) ?? 0) + 1);
  };

  const moduleLookup = new Map<string, string>();
  for (const mod of scan.modules) {
    moduleLookup.set(mod.name, mod.id);
    moduleLookup.set(`@atlas/${mod.id}`, mod.id);
    moduleLookup.set(`@matheustwn/atlas-${mod.id}`, mod.id);
  }

  let filesScanned = 0;
  let totalLoc = 0;
  let testFilesCount = 0;
  const allComplexities: number[] = [];
  const combinedEdges: { from: string; to: string }[] = [...scan.edges];
  const edgeKeys = new Set(combinedEdges.map((e) => `${e.from}->${e.to}`));

  for (const mod of scan.modules) {
    const absModuleDir = path.join(root, mod.path);
    const files = collectModuleFiles(absModuleDir);

    for (const absFile of files) {
      let content: string;
      try {
        content = fs.readFileSync(absFile, 'utf8');
      } catch {
        continue;
      }

      const relFile = path.relative(root, absFile).split(path.sep).join('/');
      const isTest = isTestFilePath(absFile);
      const analysis = analyzeSourceCode(content, relFile, mod.id, isTest);

      filesScanned += 1;
      totalLoc += analysis.loc;
      if (isTest) {
        testFilesCount += 1;
      } else {
        allComplexities.push(...analysis.complexities);
        for (const specifier of analysis.imports) {
          const targetId = moduleLookup.get(specifier);
          if (targetId && targetId !== mod.id) {
            const key = `${mod.id}->${targetId}`;
            if (!edgeKeys.has(key)) {
              edgeKeys.add(key);
              combinedEdges.push({ from: mod.id, to: targetId });
            }
          }
        }
      }

      for (const finding of analysis.findings) {
        rawFindings.push(finding);
        incrementIssue(mod.id);
      }
    }

    if (mod.fileCount > 0 && mod.testCount === 0) {
      rawFindings.push({
        severity: 'MEDIUM',
        ruleId: 'QUALITY-NO-TESTS',
        componentId: mod.id,
        filePath: mod.path,
        message: `Module "${mod.name}" has ${mod.fileCount} source file(s) and zero test files.`,
        recommendation:
          'Add at least one unit test (*.spec.ts or *.test.ts) covering the primary exported behavior of this module.',
      });
      incrementIssue(mod.id);
    }
  }

  const cycles = detectCircularDependencies(combinedEdges);
  for (const cycle of cycles) {
    rawFindings.push({
      severity: 'CRITICAL',
      ruleId: 'ARCH-CIRCULAR-DEP',
      componentId: cycle[0],
      message: `Circular module dependency detected: ${cycle.join(' -> ')}.`,
      recommendation:
        'Extract shared types or contracts into a lower-level package to break the dependency cycle.',
    });
    for (const memberId of cycle.slice(0, -1)) {
      incrementIssue(memberId);
    }
  }

  const blueprintYamlText =
    options?.blueprintYaml ?? loadOrBuildBlueprintYaml(root, scan);
  const parsedBlueprint = parseAndValidateBlueprintYaml(blueprintYamlText);

  if (!parsedBlueprint.valid || !parsedBlueprint.blueprint) {
    for (const err of parsedBlueprint.errors) {
      rawFindings.push({
        severity: 'HIGH',
        ruleId: 'BLUEPRINT-SCHEMA-INVALID',
        filePath: '.atlas/blueprint.yaml',
        message: `Blueprint validation error at "${err.path}": ${err.message}.`,
        recommendation: 'Fix the blueprint YAML so it conforms to AtlasBlueprintSchema.',
      });
    }
  } else {
    for (const component of parsedBlueprint.blueprint.components) {
      if (component.path) {
        const expectedPath = path.resolve(root, component.path);
        if (!fs.existsSync(expectedPath)) {
          rawFindings.push({
            severity: 'HIGH',
            ruleId: 'BLUEPRINT-MISSING-PATH',
            componentId: component.id,
            filePath: component.path,
            message: `Declared blueprint component "${component.id}" points to missing path "${component.path}".`,
            recommendation:
              'Create the declared module path or update the blueprint topology to reflect the actual repository layout.',
          });
          incrementIssue(component.id);
        }
      }
    }
  }

  const findings: IAuditFinding[] = rawFindings.map((finding, index) => ({
    id: `AUD-${String(index + 1).padStart(4, '0')}`,
    ...finding,
  }));

  const avgComplexity =
    allComplexities.length > 0
      ? Number(
          (
            allComplexities.reduce((sum, value) => sum + value, 0) / allComplexities.length
          ).toFixed(2),
        )
      : 0;
  const maxComplexity = allComplexities.length > 0 ? Math.max(...allComplexities) : 0;

  const criticalFindings = findings.filter((f) => f.severity === 'CRITICAL').length;
  const highFindings = findings.filter((f) => f.severity === 'HIGH').length;
  const mediumFindings = findings.filter((f) => f.severity === 'MEDIUM').length;

  const { engineeringScore, scorePercent, status } = computeScoreAndStatus(
    findings,
    avgComplexity,
    maxComplexity,
  );

  const moduleHealth: IAuditModuleHealth[] = scan.modules.map((mod) => ({
    id: mod.id,
    name: mod.name,
    category: mod.category,
    fileCount: mod.fileCount,
    testCount: mod.testCount,
    loc: mod.loc,
    issues: moduleIssues.get(mod.id) ?? 0,
  }));

  return {
    timestamp: new Date().toISOString(),
    mode: 'live-ast',
    engineeringScore,
    scorePercent,
    status,
    summary: {
      totalComponents: scan.modules.length,
      driftCount: findings.length,
      criticalFindings,
      highFindings,
      mediumFindings,
    },
    metrics: {
      filesScanned,
      totalLoc,
      avgComplexity,
      maxComplexity,
      testFilesCount,
    },
    moduleHealth,
    findings,
  };
}

export function auditCodeSnippet(code: string, contractCode?: string): ISnippetAuditResult {
  const analysis = analyzeSourceCode(code, 'snippet.ts', 'snippet', false);
  const rawFindings: Omit<IAuditFinding, 'id'>[] = [...analysis.findings];

  const contractSymbols = contractCode ? extractContractSymbols(contractCode) : [];
  const missingContractSymbols: string[] = [];

  if (contractSymbols.length > 0) {
    const presentIdentifiers = extractDeclaredIdentifiers(code);
    for (const symbol of contractSymbols) {
      if (!presentIdentifiers.has(symbol)) {
        missingContractSymbols.push(symbol);
      }
    }

    if (missingContractSymbols.length > 0) {
      rawFindings.push({
        severity: 'HIGH',
        ruleId: 'CONTRACT-MISSING-SYMBOL',
        componentId: 'snippet',
        filePath: 'snippet.ts',
        message: `Snippet is missing contract symbol(s): ${missingContractSymbols.join(', ')}.`,
        recommendation:
          'Implement or reference all symbols required by the provided contract interface.',
      });
    }
  }

  const findings: IAuditFinding[] = rawFindings.map((finding, index) => ({
    id: `AUD-${String(index + 1).padStart(4, '0')}`,
    ...finding,
  }));

  const avgComplexity =
    analysis.complexities.length > 0
      ? Number(
          (
            analysis.complexities.reduce((sum, value) => sum + value, 0) /
            analysis.complexities.length
          ).toFixed(2),
        )
      : 0;
  const maxComplexity =
    analysis.complexities.length > 0 ? Math.max(...analysis.complexities) : 0;

  const criticalFindings = findings.filter((f) => f.severity === 'CRITICAL').length;
  const highFindings = findings.filter((f) => f.severity === 'HIGH').length;
  const mediumFindings = findings.filter((f) => f.severity === 'MEDIUM').length;

  const { engineeringScore, scorePercent, status } = computeScoreAndStatus(
    findings,
    avgComplexity,
    maxComplexity,
  );

  return {
    timestamp: new Date().toISOString(),
    mode: 'live-ast',
    engineeringScore,
    scorePercent,
    status,
    summary: {
      totalComponents: 1,
      driftCount: findings.length,
      criticalFindings,
      highFindings,
      mediumFindings,
    },
    metrics: {
      filesScanned: 1,
      totalLoc: analysis.loc,
      avgComplexity,
      maxComplexity,
      testFilesCount: 0,
    },
    moduleHealth: [
      {
        id: 'snippet',
        name: 'snippet.ts',
        category: 'package',
        fileCount: 1,
        testCount: 0,
        loc: analysis.loc,
        issues: findings.length,
      },
    ],
    findings,
    imports: analysis.imports,
    contractSymbols,
    missingContractSymbols,
  };
}
