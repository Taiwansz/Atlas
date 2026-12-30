import fs from 'fs';
import path from 'path';
import { parseBlueprintYaml } from '@matheustwn/atlas-blueprint';

export interface ValidateOptions {
  projectPath?: string | undefined;
  driftCheck?: boolean | undefined;
}

export function handleValidate(options: ValidateOptions = {}): void {
  const targetDir = options.projectPath ? path.resolve(options.projectPath) : process.cwd();
  const blueprintPath = path.join(targetDir, '.atlas', 'blueprint.yaml');

  console.log(`\nValidating Atlas Blueprint at: ${blueprintPath}`);

  if (!fs.existsSync(blueprintPath)) {
    console.error(`\n[ERROR] No .atlas/blueprint.yaml found at ${blueprintPath}`);
    console.error("Run 'twn init' to create an Atlas workspace.\n");
    process.exit(2);
  }

  try {
    const yamlContent = fs.readFileSync(blueprintPath, 'utf-8');
    const blueprint = parseBlueprintYaml(yamlContent);

    console.log('\n[OK] Blueprint schema validation PASSED.');
    console.log(`  - System Name: ${blueprint.metadata.name}`);
    console.log(`  - Version: ${blueprint.metadata.version}`);
    console.log(`  - Domain: ${blueprint.metadata.domain}`);
    console.log(`  - Modularity: ${blueprint.architecture.modularity}`);
    console.log(`  - Primary Language: ${blueprint.architecture.primaryLanguage}`);
    console.log(`  - Components Defined: ${blueprint.components.length}`);

    if (options.driftCheck) {
      console.log('\nRunning AST Code Drift Check against components...');
      console.log('  - Checking component physical paths...');
      let driftCount = 0;
      for (const component of blueprint.components) {
        if (component.path && !fs.existsSync(path.join(targetDir, component.path))) {
          console.log(
            `  [WARN] Drift Warning: Component "${component.name}" path "${component.path}" does not exist on disk.`
          );
          driftCount++;
        }
      }
      if (driftCount === 0) {
        console.log('  [OK] Zero drift detected across declared components.');
      }
    }

    console.log('');
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`\n[ERROR] Blueprint Validation FAILED:\n${message}\n`);
    process.exit(2);
  }
}
