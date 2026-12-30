import fs from 'fs';
import { builtinModules } from 'module';
import path from 'path';
import ts from 'typescript';
import { AtlasBlueprintSchema, type AtlasBlueprint, type BlueprintComponent } from '@matheustwn/atlas-blueprint';

export interface AuditFinding {
  id: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  componentId?: string;
  ruleId?: string;
  filePath?: string;
  line?: number;
  message: string;
  recommendation: string;
}

export interface AuditMetrics {
  filesScanned: number;
  totalLoc: number;
  avgComplexity: number;
  maxComplexity: number;
  testFilesCount: number;
}

export interface AuditReport {
  timestamp: string;
  engineeringScore: number;
  scorePercent: number;
  status: 'PASSED' | 'FAILED_THRESHOLD' | 'CONSTITUTION_VIOLATION';
  summary: {
    totalComponents: number;
    driftCount: number;
    criticalFindings: number;
    highFindings: number;
    mediumFindings: number;
  };
  metrics: AuditMetrics;
  findings: AuditFinding[];
}

export interface ExtractedImport {
  specifier: string;
  kind: 'import' | 'export' | 'dynamic-import' | 'require';
  line: number;
}

export interface FunctionComplexity {
  name: string;
  line: number;
  complexity: number;
}

export interface SecurityViolation {
  rule: string;
  line: number;
  message: string;
  recommendation: string;
}

export interface FileAstAnalysis {
  filePath: string;
  isTestFile: boolean;
  loc: number;
  complexity: number;
  functions: FunctionComplexity[];
  imports: ExtractedImport[];
  securityViolations: SecurityViolation[];
}

const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', '.next', 'coverage', '.nx']);
const SOURCE_FILE_REGEX = /\.(ts|tsx|js|jsx|mts|cts|mjs|cjs)$/;
const TEST_FILE_REGEX = /\.(spec|test)\.(ts|tsx|js|jsx|mts|cts|mjs|cjs)$/;
const NODE_BUILTINS = new Set(builtinModules.map((m) => m.replace(/^node:/, '')));

const SQL_STATEMENT_REGEX = /\b(SELECT|INSERT|UPDATE|DELETE|DROP|ALTER)\b[\s\S]*\b(FROM|INTO|SET|WHERE|TABLE)\b/i;

const SECRET_RULES: ReadonlyArray<{ rule: string; label: string; pattern: RegExp }> = [
  {
    rule: 'GITHUB_TOKEN',
    label: 'GitHub personal access token pattern',
    pattern: /\bghp_[A-Za-z0-9_]{8,}/
  },
  {
    rule: 'API_KEY',
    label: 'Hardcoded secret API key pattern',
    pattern: /\bsk-[A-Za-z0-9_-]{16,}/
  },
  {
    rule: 'AWS_ACCESS_KEY',
    label: 'Hardcoded AWS access key pattern',
    pattern: /\bAKIA[0-9A-Z]{16}\b/
  }
];

function getScriptKind(filePath: string): ts.ScriptKind {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.tsx')) return ts.ScriptKind.TSX;
  if (lower.endsWith('.jsx')) return ts.ScriptKind.JSX;
  if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) {
    return ts.ScriptKind.JS;
  }
  return ts.ScriptKind.TS;
}

function isDecisionNode(node: ts.Node): boolean {
  switch (node.kind) {
    case ts.SyntaxKind.IfStatement:
    case ts.SyntaxKind.ForStatement:
    case ts.SyntaxKind.ForInStatement:
    case ts.SyntaxKind.ForOfStatement:
    case ts.SyntaxKind.WhileStatement:
    case ts.SyntaxKind.DoStatement:
    case ts.SyntaxKind.CaseClause:
    case ts.SyntaxKind.CatchClause:
    case ts.SyntaxKind.ConditionalExpression:
      return true;
    case ts.SyntaxKind.BinaryExpression: {
      const bin = node as ts.BinaryExpression;
      const op = bin.operatorToken.kind;
      return (
        op === ts.SyntaxKind.AmpersandAmpersandToken ||
        op === ts.SyntaxKind.BarBarToken ||
        op === ts.SyntaxKind.QuestionQuestionToken
      );
    }
    default:
      return false;
  }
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

function getFunctionName(node: ts.FunctionLikeDeclarationBase): string {
  if (ts.isConstructorDeclaration(node)) {
    return 'constructor';
  }
  if (node.name && ts.isIdentifier(node.name)) {
    return node.name.text;
  }
  if (node.name && ts.isStringLiteral(node.name)) {
    return node.name.text;
  }
  if (node.parent && ts.isVariableDeclaration(node.parent) && ts.isIdentifier(node.parent.name)) {
    return node.parent.name.text;
  }
  if (node.parent && ts.isPropertyAssignment(node.parent) && ts.isIdentifier(node.parent.name)) {
    return node.parent.name.text;
  }
  return '<anonymous>';
}

function getLineNumber(sourceFile: ts.SourceFile, node: ts.Node): number {
  return sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
}

function extractStringArg(callExpr: ts.CallExpression): string | null {
  const firstArg = callExpr.arguments[0];
  if (!firstArg) return null;
  if (ts.isStringLiteral(firstArg) || ts.isNoSubstitutionTemplateLiteral(firstArg)) {
    return firstArg.text;
  }
  return null;
}

function isNodeBuiltin(specifier: string): boolean {
  if (specifier.startsWith('node:')) return true;
  const base = specifier.split('/')[0];
  return base !== undefined && NODE_BUILTINS.has(base);
}

function isAllowedImport(specifier: string, allowedImports: string[]): boolean {
  if (specifier.startsWith('.') || specifier.startsWith('/') || isNodeBuiltin(specifier)) {
    return true;
  }
  return allowedImports.some((allowed) => {
    if (allowed.endsWith('*')) {
      return specifier.startsWith(allowed.slice(0, -1));
    }
    return specifier === allowed || specifier.startsWith(`${allowed}/`);
  });
}

function detectCircularDependencies(components: BlueprintComponent[]): Set<string> {
  const validIds = new Set(components.map((c) => c.id));
  const adjacency = new Map<string, string[]>();
  for (const comp of components) {
    const deps = (comp.dependencies ?? []).filter((d) => validIds.has(d));
    adjacency.set(comp.id, deps);
  }

  // 0 = unvisited, 1 = visiting (on stack), 2 = visited
  const state = new Map<string, number>();
  const stack: string[] = [];
  const circularIds = new Set<string>();

  const dfs = (nodeId: string): void => {
    state.set(nodeId, 1);
    stack.push(nodeId);

    const neighbors = adjacency.get(nodeId) ?? [];
    for (const nextId of neighbors) {
      const nextState = state.get(nextId) ?? 0;
      if (nextState === 0) {
        dfs(nextId);
      } else if (nextState === 1) {
        const cycleStart = stack.indexOf(nextId);
        if (cycleStart >= 0) {
          for (let i = cycleStart; i < stack.length; i++) {
            const id = stack[i];
            if (id !== undefined) {
              circularIds.add(id);
            }
          }
        }
      }
    }

    stack.pop();
    state.set(nodeId, 2);
  };

  for (const comp of components) {
    if ((state.get(comp.id) ?? 0) === 0) {
      dfs(comp.id);
    }
  }

  return circularIds;
}

export class AuditEngine {
  /**
   * Parses a single source file using the TypeScript Compiler API AST to extract
   * module imports/exports, cyclomatic complexity, LOC, and security violations.
   */
  public analyzeSource(filePath: string, content: string): FileAstAnalysis {
    const sourceFile = ts.createSourceFile(
      filePath,
      content,
      ts.ScriptTarget.Latest,
      true,
      getScriptKind(filePath)
    );

    const isTestFile = TEST_FILE_REGEX.test(filePath);
    const loc = content
      .split(/\r?\n/)
      .filter((line) => line.trim().length > 0).length;

    const imports: ExtractedImport[] = [];
    const functions: FunctionComplexity[] = [];
    const securityViolations: SecurityViolation[] = [];
    const seenSecurityKeys = new Set<string>();

    const addSecurityViolation = (violation: SecurityViolation): void => {
      const key = `${violation.rule}:${violation.line}`;
      if (!seenSecurityKeys.has(key)) {
        seenSecurityKeys.add(key);
        securityViolations.push(violation);
      }
    };

    const checkSecretText = (text: string, line: number): void => {
      for (const rule of SECRET_RULES) {
        if (rule.pattern.test(text)) {
          addSecurityViolation({
            rule: rule.rule,
            line,
            message: `Detected ${rule.label} in source literal (value redacted).`,
            recommendation: 'Move secrets to environment variables or a secret manager and rotate the exposed credential.'
          });
        }
      }
    };

    let fileComplexity = 1;

    const visit = (node: ts.Node, currentFn: FunctionComplexity | null): void => {
      let activeFn = currentFn;

      if (isFunctionLikeNode(node)) {
        const fnMetrics: FunctionComplexity = {
          name: getFunctionName(node),
          line: getLineNumber(sourceFile, node),
          complexity: 1
        };
        functions.push(fnMetrics);
        activeFn = fnMetrics;
      }

      if (isDecisionNode(node)) {
        fileComplexity++;
        if (activeFn !== null) {
          activeFn.complexity++;
        }
      }

      // Static import declarations
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
        imports.push({
          specifier: node.moduleSpecifier.text,
          kind: 'import',
          line: getLineNumber(sourceFile, node)
        });
      }

      // Re-export declarations with module specifier
      if (
        ts.isExportDeclaration(node) &&
        node.moduleSpecifier !== undefined &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        imports.push({
          specifier: node.moduleSpecifier.text,
          kind: 'export',
          line: getLineNumber(sourceFile, node)
        });
      }

      // Dynamic import() and require() calls + pg.query() bypass
      if (ts.isCallExpression(node)) {
        if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
          const spec = extractStringArg(node);
          if (spec !== null) {
            imports.push({
              specifier: spec,
              kind: 'dynamic-import',
              line: getLineNumber(sourceFile, node)
            });
          }
        } else if (ts.isIdentifier(node.expression) && node.expression.text === 'require') {
          const spec = extractStringArg(node);
          if (spec !== null) {
            imports.push({
              specifier: spec,
              kind: 'require',
              line: getLineNumber(sourceFile, node)
            });
          }
        } else if (
          ts.isPropertyAccessExpression(node.expression) &&
          ts.isIdentifier(node.expression.expression) &&
          node.expression.expression.text === 'pg' &&
          node.expression.name.text === 'query'
        ) {
          addSecurityViolation({
            rule: 'PG_QUERY_BYPASS',
            line: getLineNumber(sourceFile, node),
            message: 'Direct pg.query() invocation bypasses the approved data access layer.',
            recommendation: 'Use parameterized queries through the repository/ORM layer with RLS enforcement.'
          });
        }
      }

      // Raw SQL template literal interpolation
      if (ts.isTemplateExpression(node)) {
        const combinedText =
          node.head.text +
          node.templateSpans.map((span) => `\${}${span.literal.text}`).join('');
        if (SQL_STATEMENT_REGEX.test(combinedText)) {
          addSecurityViolation({
            rule: 'RAW_SQL_INTERPOLATION',
            line: getLineNumber(sourceFile, node),
            message: 'Raw SQL statement uses template literal interpolation, risking SQL injection.',
            recommendation: 'Use parameterized query bindings or a typed query builder instead of string interpolation.'
          });
        }
        checkSecretText(node.head.text, getLineNumber(sourceFile, node.head));
        for (const span of node.templateSpans) {
          checkSecretText(span.literal.text, getLineNumber(sourceFile, span.literal));
        }
      }

      // Hardcoded token detection in string literals and plain templates
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        checkSecretText(node.text, getLineNumber(sourceFile, node));
      }

      ts.forEachChild(node, (child) => visit(child, activeFn));
    };

    visit(sourceFile, null);

    return {
      filePath,
      isTestFile,
      loc,
      complexity: fileComplexity,
      functions,
      imports,
      securityViolations
    };
  }

  /**
   * Evaluates a project workspace against an Atlas Blueprint and produces an RFC-004 Engineering Score audit report.
   */
  public auditWorkspace(projectPath: string, blueprint: AtlasBlueprint): AuditReport {
    if (typeof projectPath !== 'string' || projectPath.trim().length === 0) {
      throw new Error('AuditEngine requires a non-empty projectPath string.');
    }

    const parsedBlueprint = AtlasBlueprintSchema.safeParse(blueprint);
    if (!parsedBlueprint.success) {
      const details = parsedBlueprint.error.errors
        .map((e) => `${e.path.join('.') || 'root'}: ${e.message}`)
        .join('; ');
      throw new Error(`Invalid blueprint supplied to AuditEngine: ${details}`);
    }

    const validBlueprint = parsedBlueprint.data;
    const components = validBlueprint.components;
    const findings: AuditFinding[] = [];

    let driftCount = 0;
    let criticalFindings = 0;
    let highFindings = 0;
    let mediumFindings = 0;

    // Track unique analyzed files across components so metrics are not double-counted
    const analyzedFiles = new Map<string, FileAstAnalysis>();
    const securityReportedFiles = new Set<string>();

    // Rule 1: Circular component dependencies
    const circularIds = detectCircularDependencies(components);
    for (const compId of circularIds) {
      driftCount++;
      criticalFindings++;
      findings.push({
        id: `DRIFT-CIRCULAR-DEP-${compId}`,
        severity: 'CRITICAL',
        componentId: compId,
        message: `Component "${compId}" participates in a circular dependency cycle.`,
        recommendation: 'Break the dependency cycle by extracting shared contracts or inverting control.'
      });
    }

    // Rule 2: Component paths, AST import boundaries, security patterns, and test coverage
    for (const comp of components) {
      if (!comp.path) {
        continue;
      }

      const fullPath = path.resolve(projectPath, comp.path);
      if (!fs.existsSync(fullPath)) {
        driftCount++;
        highFindings++;
        findings.push({
          id: `DRIFT-MISSING-PATH-${comp.id}`,
          severity: 'HIGH',
          componentId: comp.id,
          message: `Declared component "${comp.name}" path "${comp.path}" does not exist on disk.`,
          recommendation: 'Create the component directory or update the Blueprint spec.'
        });
        continue;
      }

      const files = this.collectSourceFiles(fullPath);
      const compTestFiles = files.filter((f) => TEST_FILE_REGEX.test(f));

      if (compTestFiles.length === 0) {
        mediumFindings++;
        findings.push({
          id: `QUALITY-MISSING-TESTS-${comp.id}`,
          severity: 'MEDIUM',
          componentId: comp.id,
          filePath: fullPath,
          message: `Component "${comp.name}" has zero *.spec.* or *.test.* files.`,
          recommendation: 'Add unit or integration tests covering this component.'
        });
      }

      for (const filePath of files) {
        let analysis = analyzedFiles.get(filePath);
        if (!analysis) {
          const content = fs.readFileSync(filePath, 'utf-8');
          analysis = this.analyzeSource(filePath, content);
          analyzedFiles.set(filePath, analysis);
        }

        // Allowed imports check (per component, non-test files)
        if (!analysis.isTestFile && comp.allowedImports && comp.allowedImports.length > 0) {
          for (const imp of analysis.imports) {
            if (!isAllowedImport(imp.specifier, comp.allowedImports)) {
              driftCount++;
              highFindings++;
              findings.push({
                id: `DRIFT-FORBIDDEN-IMPORT-${comp.id}`,
                severity: 'HIGH',
                componentId: comp.id,
                filePath,
                line: imp.line,
                message: `Component "${comp.name}" imports forbidden module "${imp.specifier}" via ${imp.kind}. Allowed imports: [${comp.allowedImports.join(', ')}].`,
                recommendation: `Remove the import or add "${imp.specifier}" to component.allowedImports in the Blueprint.`
              });
            }
          }
        }

        // Security violations check (report once per physical file)
        if (!securityReportedFiles.has(filePath)) {
          securityReportedFiles.add(filePath);
          for (const violation of analysis.securityViolations) {
            criticalFindings++;
            findings.push({
              id: `CONSTITUTION-SECURITY-${violation.rule}`,
              severity: 'CRITICAL',
              componentId: comp.id,
              ruleId: `CONSTITUTION-SECURITY-${violation.rule}`,
              filePath,
              line: violation.line,
              message: violation.message,
              recommendation: violation.recommendation
            });
          }
        }
      }
    }

    // Aggregate metrics
    const allAnalyses = Array.from(analyzedFiles.values());
    const sourceAnalyses = allAnalyses.filter((a) => !a.isTestFile);
    const testFilesCount = allAnalyses.filter((a) => a.isTestFile).length;
    const filesScanned = allAnalyses.length;
    const totalLoc = allAnalyses.reduce((sum, a) => sum + a.loc, 0);

    let maxComplexity = 0;
    let complexitySum = 0;
    let extraComplexityPenaltyPoints = 0;

    for (const analysis of sourceAnalyses) {
      complexitySum += analysis.complexity;
      if (analysis.complexity > maxComplexity) {
        maxComplexity = analysis.complexity;
      }
      if (analysis.complexity > 15) {
        extraComplexityPenaltyPoints += analysis.complexity - 15;
      }
    }

    const avgComplexity =
      sourceAnalyses.length > 0
        ? Number((complexitySum / sourceAnalyses.length).toFixed(2))
        : 0;

    // RFC-004 Engineering Score (0-1000 scale)
    let score = 1000;
    score -= criticalFindings * 150;
    score -= highFindings * 60;
    score -= mediumFindings * 25;
    score -= extraComplexityPenaltyPoints * 5;
    if (components.length > 0 && testFilesCount >= components.length) {
      score += 20;
    }
    score = Math.max(0, Math.min(1000, score));

    const scorePercent = Math.round(score / 10);

    let status: AuditReport['status'] = 'PASSED';
    if (criticalFindings > 0) {
      status = 'CONSTITUTION_VIOLATION';
    } else if (score < 700) {
      status = 'FAILED_THRESHOLD';
    }

    return {
      timestamp: new Date().toISOString(),
      engineeringScore: score,
      scorePercent,
      status,
      summary: {
        totalComponents: components.length,
        driftCount,
        criticalFindings,
        highFindings,
        mediumFindings
      },
      metrics: {
        filesScanned,
        totalLoc,
        avgComplexity,
        maxComplexity,
        testFilesCount
      },
      findings
    };
  }

  private collectSourceFiles(targetPath: string): string[] {
    const stat = fs.statSync(targetPath);
    if (stat.isFile()) {
      return SOURCE_FILE_REGEX.test(targetPath) ? [targetPath] : [];
    }

    const results: string[] = [];
    const walk = (dirPath: string): void => {
      const entries = fs.readdirSync(dirPath, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
          if (!SKIP_DIRS.has(entry.name)) {
            walk(fullPath);
          }
        } else if (entry.isFile() && SOURCE_FILE_REGEX.test(entry.name)) {
          results.push(fullPath);
        }
      }
    };

    walk(targetPath);
    return results;
  }
}
