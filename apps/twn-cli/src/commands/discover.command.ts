import fs from 'fs';
import path from 'path';
import { stringifyBlueprintYaml } from '@matheustwn/atlas-blueprint';
import { SocraticResearchEngine } from '@matheustwn/atlas-research';

export interface DiscoverOptions {
  feature?: string | undefined;
  domain?: string | undefined;
  projectPath?: string | undefined;
}

export async function handleDiscover(options: DiscoverOptions = {}): Promise<void> {
  const targetDir = options.projectPath ? path.resolve(options.projectPath) : process.cwd();
  const projectName = path.basename(targetDir);

  console.log('\nAtlas Socratic Intake & Requirements Discovery');
  console.log('==============================================');
  console.log(`  - Target Project: ${projectName}`);
  console.log(`  - Feature Intent: ${options.feature || 'General Architecture'}`);

  const engine = new SocraticResearchEngine();
  const discovery = await engine.discoverBlueprint({
    projectName,
    domain: options.domain || 'developer-tools',
    userPrompt: options.feature || 'Initial feature discovery'
  });

  console.log(`  - Proposal Source: ${discovery.source}`);
  console.log('\nProposed Blueprint Specification:');
  const serialized = stringifyBlueprintYaml(discovery.blueprint);
  console.log(serialized);

  const atlasDir = path.join(targetDir, '.atlas');
  if (!fs.existsSync(atlasDir)) {
    fs.mkdirSync(atlasDir, { recursive: true });
  }

  const blueprintPath = path.join(atlasDir, 'blueprint.yaml');
  fs.writeFileSync(blueprintPath, serialized, 'utf-8');
  console.log('[OK] Saved proposed blueprint to .atlas/blueprint.yaml\n');
}
