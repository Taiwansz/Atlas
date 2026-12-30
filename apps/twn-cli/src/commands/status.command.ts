import fs from 'fs';
import path from 'path';

export function handleStatus(projectPath?: string): void {
  const targetDir = projectPath ? path.resolve(projectPath) : process.cwd();
  const atlasDir = path.join(targetDir, '.atlas');
  const blueprintPath = path.join(atlasDir, 'blueprint.yaml');
  const constitutionPath = path.join(atlasDir, 'constitution.md');

  console.log('\nAtlas Engineering OS Workspace Status:');
  console.log(`  - Target Directory: ${targetDir}`);

  if (!fs.existsSync(atlasDir)) {
    console.log("  - Workspace State: [MISSING] Not Initialized (Run 'twn init')\n");
    return;
  }

  console.log('  - Workspace State: [OK] Initialized (.atlas/)');
  console.log(`  - Blueprint: ${fs.existsSync(blueprintPath) ? '[OK] Present' : '[MISSING] Missing'}`);
  console.log(`  - Constitution: ${fs.existsSync(constitutionPath) ? '[OK] Present' : '[MISSING] Missing'}`);
  console.log(
    `  - Decisions Directory: ${fs.existsSync(path.join(atlasDir, 'decisions')) ? '[OK] Present' : '[MISSING] Missing'}`
  );
  console.log(
    `  - Memory Index: ${fs.existsSync(path.join(atlasDir, 'memory')) ? '[OK] Present' : '[MISSING] Missing'}\n`
  );
}
