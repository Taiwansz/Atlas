import fs from 'fs';
import path from 'path';
import { parseBlueprintYaml } from '@matheustwn/atlas-blueprint';
import { AuditEngine } from '@matheustwn/atlas-audit';

export interface AuditOptions {
  projectPath?: string | undefined;
  json?: boolean | undefined;
}

export function handleAudit(options: AuditOptions = {}): void {
  const targetDir = options.projectPath ? path.resolve(options.projectPath) : process.cwd();
  const blueprintPath = path.join(targetDir, '.atlas', 'blueprint.yaml');

  if (!fs.existsSync(blueprintPath)) {
    console.error(`\n[ERROR] No .atlas/blueprint.yaml found at ${blueprintPath}`);
    process.exit(2);
  }

  try {
    const yamlContent = fs.readFileSync(blueprintPath, 'utf-8');
    const blueprint = parseBlueprintYaml(yamlContent);

    const engine = new AuditEngine();
    const report = engine.auditWorkspace(targetDir, blueprint);

    if (options.json) {
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    console.log('\nAtlas Engineering Score Audit Report (RFC-004)');
    console.log('==============================================');
    console.log(`  - Status: ${report.status}`);
    console.log(`  - Engineering Score: ${report.engineeringScore} / 1000 (${report.scorePercent}%)`);
    console.log(`  - Total Components: ${report.summary.totalComponents}`);
    console.log(`  - Code Drift Count: ${report.summary.driftCount}`);
    console.log(`  - Critical Findings: ${report.summary.criticalFindings}`);
    console.log(`  - High Findings: ${report.summary.highFindings}`);
    console.log(`  - Medium Findings: ${report.summary.mediumFindings}`);
    console.log('\nAST Metrics:');
    console.log(`  - Files Scanned: ${report.metrics.filesScanned}`);
    console.log(`  - Total LOC: ${report.metrics.totalLoc}`);
    console.log(`  - Avg Complexity: ${report.metrics.avgComplexity}`);
    console.log(`  - Max Complexity: ${report.metrics.maxComplexity}`);
    console.log(`  - Test Files Count: ${report.metrics.testFilesCount}`);

    if (report.findings.length > 0) {
      console.log(`\nAudit Findings (${report.findings.length}):`);
      report.findings.forEach((finding, idx) => {
        const location = finding.filePath
          ? finding.line !== undefined
            ? ` (${finding.filePath}:${finding.line})`
            : ` (${finding.filePath})`
          : '';
        console.log(`  ${idx + 1}. [${finding.severity}] ${finding.id}${location}`);
        console.log(`     ${finding.message}`);
        console.log(`     Recommendation: ${finding.recommendation}`);
      });
    } else {
      console.log('\n[OK] Zero drift and zero violations detected.');
    }
    console.log('');
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`\n[ERROR] Audit Failed: ${message}\n`);
    process.exit(1);
  }
}
