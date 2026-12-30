import yaml from 'js-yaml';
import { z } from 'zod';

export const ComponentTypeSchema = z.enum([
  'app',
  'engine',
  'package',
  'integration',
  'database',
  'service',
]);
export type ComponentType = z.infer<typeof ComponentTypeSchema>;

export const BlueprintComponentSchema = z.object({
  id: z.string().min(1, 'Component ID is required'),
  name: z.string().min(1, 'Component name is required'),
  type: ComponentTypeSchema,
  description: z.string().default(''),
  path: z.string().optional(),
  dependencies: z.array(z.string()).default([]),
  responsibilities: z.array(z.string()).default([]),
  allowedImports: z.array(z.string()).optional(),
});
export type BlueprintComponent = z.infer<typeof BlueprintComponentSchema>;

export const ArchitectureSpecSchema = z.object({
  modularity: z
    .enum(['monorepo', 'microservices', 'monolith', 'modular-monolith'])
    .default('monorepo'),
  primaryLanguage: z.string().min(1, 'Primary language is required'),
  framework: z.string().optional(),
  database: z.string().optional(),
  vectorDb: z.string().optional(),
  graphDb: z.string().optional(),
});
export type ArchitectureSpec = z.infer<typeof ArchitectureSpecSchema>;

export const ConstitutionRuleRefSchema = z.object({
  ruleId: z.string().min(1, 'Rule ID is required'),
  severity: z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']).default('HIGH'),
  description: z.string().optional(),
});
export type ConstitutionRuleRef = z.infer<typeof ConstitutionRuleRefSchema>;

export const AtlasBlueprintSchema = z.object({
  apiVersion: z.string().default('atlas.engineering/v1'),
  metadata: z.object({
    name: z.string().min(1, 'Blueprint name is required'),
    version: z.string().default('1.0.0'),
    domain: z.string().default('general'),
    description: z.string().default(''),
    owner: z.string().default('architecture-team'),
    repository: z.string().optional(),
  }),
  architecture: ArchitectureSpecSchema,
  components: z.array(BlueprintComponentSchema).default([]),
  constitutionRules: z.array(ConstitutionRuleRefSchema).default([]),
});

export type AtlasBlueprint = z.infer<typeof AtlasBlueprintSchema>;

export interface IBlueprintValidationError {
  path: string;
  message: string;
}

export interface IBlueprintGraphNode {
  id: string;
  label: string;
  type: string;
  path?: string;
}

export interface IBlueprintGraphEdge {
  from: string;
  to: string;
}

export interface IBlueprintGraph {
  nodes: IBlueprintGraphNode[];
  edges: IBlueprintGraphEdge[];
}

export interface IBlueprintValidationResult {
  valid: boolean;
  blueprint: AtlasBlueprint | null;
  normalizedYaml: string | null;
  errors: IBlueprintValidationError[];
  graph: IBlueprintGraph;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function buildBlueprintGraph(blueprint: AtlasBlueprint): IBlueprintGraph {
  const nodes: IBlueprintGraphNode[] = blueprint.components.map((component) => {
    const node: IBlueprintGraphNode = {
      id: component.id,
      label: component.name,
      type: component.type,
    };
    if (component.path !== undefined) {
      node.path = component.path;
    }
    return node;
  });

  const edges: IBlueprintGraphEdge[] = [];
  for (const component of blueprint.components) {
    for (const dependency of component.dependencies) {
      edges.push({ from: component.id, to: dependency });
    }
  }

  return { nodes, edges };
}

export function parseAndValidateBlueprintYaml(yamlText: string): IBlueprintValidationResult {
  const emptyGraph: IBlueprintGraph = { nodes: [], edges: [] };

  if (yamlText.trim().length === 0) {
    return {
      valid: false,
      blueprint: null,
      normalizedYaml: null,
      errors: [{ path: 'yaml', message: 'Blueprint YAML must not be empty' }],
      graph: emptyGraph,
    };
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = yaml.load(yamlText);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Invalid YAML syntax';
    return {
      valid: false,
      blueprint: null,
      normalizedYaml: null,
      errors: [{ path: 'yaml', message }],
      graph: emptyGraph,
    };
  }

  if (!isPlainObject(parsedRaw)) {
    return {
      valid: false,
      blueprint: null,
      normalizedYaml: null,
      errors: [{ path: 'root', message: 'Blueprint YAML root must be a mapping object' }],
      graph: emptyGraph,
    };
  }

  const result = AtlasBlueprintSchema.safeParse(parsedRaw);
  if (!result.success) {
    return {
      valid: false,
      blueprint: null,
      normalizedYaml: null,
      errors: result.error.issues.map((issue) => ({
        path: issue.path.length > 0 ? issue.path.join('.') : 'root',
        message: issue.message,
      })),
      graph: emptyGraph,
    };
  }

  const blueprint = result.data;
  const normalizedYaml = yaml.dump(blueprint, { lineWidth: 100, noRefs: true });

  return {
    valid: true,
    blueprint,
    normalizedYaml,
    errors: [],
    graph: buildBlueprintGraph(blueprint),
  };
}
