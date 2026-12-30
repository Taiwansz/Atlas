import yaml from 'js-yaml';
import { z } from 'zod';
import { getOptionalAiConfig } from './ai-config';
import {
  fetchWithTimeout,
  getAssistantContent,
  getProviderError,
  readJson,
  unwrapJsonCodeBlock,
} from './api-utils';
import type { AtlasBlueprint } from './blueprint-schema';

export const CompileRequestSchema = z.object({
  projectName: z.string().trim().min(1, 'projectName is required'),
  projectStack: z.string().trim().min(1, 'projectStack is required'),
  projectDomain: z.string().trim().optional(),
  projectDesc: z.string().trim().optional(),
  projectIdea: z.string().trim().min(1, 'projectIdea is required'),
  answers: z.record(z.unknown()).optional(),
});

export type CompileRequest = z.infer<typeof CompileRequestSchema>;

export interface ICompiledModule {
  name: string;
  type: string;
  dependencies: string[];
  purpose: string;
  allowedEgress: string[];
}

export interface ICompiledConstitutionRule {
  rule: string;
  severity: string;
  description: string;
}

export interface ICompiledAdr {
  id: string;
  title: string;
  status: string;
  context: string;
  decision: string;
  consequence: string;
}

export interface ICompiledTask {
  id: string;
  title: string;
  type: string;
  description: string;
  priority: string;
  estimate: number;
}

export interface ICompiledSprint {
  id: string;
  name: string;
  goal: string;
  tasks: string[];
  risk: string;
}

export interface ICompiledAiPrompt {
  step: string;
  tool: string;
  prompt: string;
}

export interface ICompiledArchitectureResult {
  mode: 'ai' | 'deterministic';
  projectName: string;
  architecture: string;
  stackLabel: string;
  blueprintYaml: string;
  modules: ICompiledModule[];
  constitution: ICompiledConstitutionRule[];
  adrs: ICompiledAdr[];
  backlog: ICompiledTask[];
  roadmap: ICompiledSprint[];
  aiPrompts: ICompiledAiPrompt[];
}

interface IStackProfile {
  label: string;
  primaryLanguage: string;
  framework: string;
  database: string;
  architecture: string;
  driftRule: string;
}

function getStackProfile(projectStack: string): IStackProfile {
  const normalized = projectStack.toLowerCase();

  if (normalized.includes('rust')) {
    return {
      label: 'Rust Actix & SQLx',
      primaryLanguage: 'rust',
      framework: 'actix-web',
      database: 'postgresql',
      architecture: 'Hexagonal Architecture',
      driftRule: 'Enforce compile-time SQLx query checks and isolate handlers from pool state.',
    };
  }

  if (normalized.includes('go')) {
    return {
      label: 'Go Fiber & SQLx',
      primaryLanguage: 'go',
      framework: 'fiber',
      database: 'postgresql',
      architecture: 'Clean Architecture',
      driftRule: 'Enforce explicit repository interfaces and context-scoped database calls.',
    };
  }

  if (normalized.includes('python') || normalized.includes('fastapi')) {
    return {
      label: 'Python FastAPI & SQLAlchemy',
      primaryLanguage: 'python',
      framework: 'fastapi',
      database: 'postgresql',
      architecture: 'Modular Monolith',
      driftRule: 'Enforce Pydantic input schemas and typed repository ports.',
    };
  }

  return {
    label: 'Next.js & TypeScript',
    primaryLanguage: 'typescript',
    framework: 'nextjs-14',
    database: 'postgresql',
    architecture: 'Modular Monolith (Clean Boundaries)',
    driftRule: 'Enforce Zod request validation and forbid direct pg.query() calls outside repositories.',
  };
}

function buildDeterministicResult(input: CompileRequest): ICompiledArchitectureResult {
  const stack = getStackProfile(input.projectStack);
  const domain = input.projectDomain && input.projectDomain.length > 0 ? input.projectDomain : 'general';
  const summary =
    input.projectDesc && input.projectDesc.length > 0 ? input.projectDesc : input.projectIdea;
  const slug = input.projectName
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'atlas-project';

  const blueprint: AtlasBlueprint = {
    apiVersion: 'atlas.engineering/v1',
    metadata: {
      name: slug,
      version: '0.1.0',
      domain,
      description: summary,
      owner: 'architecture-team',
    },
    architecture: {
      modularity: 'modular-monolith',
      primaryLanguage: stack.primaryLanguage,
      framework: stack.framework,
      database: stack.database,
    },
    components: [
      {
        id: 'api',
        name: `${slug}-api`,
        type: 'app',
        description: `HTTP/API ingress boundary for ${input.projectName}.`,
        path: 'apps/api',
        dependencies: ['core', 'contracts'],
        responsibilities: ['Input validation', 'Auth enforcement', 'Response serialization'],
      },
      {
        id: 'core',
        name: `${slug}-core`,
        type: 'package',
        description: `Domain logic and use-case orchestration for: ${input.projectIdea.slice(0, 140)}`,
        path: 'packages/core',
        dependencies: ['contracts', 'persistence'],
        responsibilities: ['Business rules', 'Workflow orchestration', 'Invariant checks'],
      },
      {
        id: 'contracts',
        name: `${slug}-contracts`,
        type: 'package',
        description: 'Shared schemas, DTOs, and repository interfaces.',
        path: 'packages/contracts',
        dependencies: [],
        responsibilities: ['Schema validation', 'Boundary types', 'Error taxonomy'],
      },
      {
        id: 'persistence',
        name: `${slug}-persistence`,
        type: 'package',
        description: `Repository implementations backed by ${stack.database}.`,
        path: 'packages/persistence',
        dependencies: ['contracts'],
        responsibilities: ['Data mapping', 'Migrations', 'Transactional integrity'],
      },
    ],
    constitutionRules: [
      {
        ruleId: 'ARCH-BOUNDARY-01',
        severity: 'CRITICAL',
        description: 'Ingress layer must not import persistence drivers directly.',
      },
      {
        ruleId: 'SEC-NO-SECRETS-01',
        severity: 'CRITICAL',
        description: 'All credentials and API keys must originate from environment variables.',
      },
      {
        ruleId: 'QUALITY-TESTS-01',
        severity: 'HIGH',
        description: stack.driftRule,
      },
    ],
  };

  const modules: ICompiledModule[] = [
    {
      name: 'ingress/api',
      type: 'ingress',
      dependencies: ['logic/core', 'packages/contracts'],
      purpose: `Validates external requests and routes use cases for ${input.projectName}.`,
      allowedEgress: ['internet'],
    },
    {
      name: 'logic/core',
      type: 'logic',
      dependencies: ['packages/contracts', 'db/persistence'],
      purpose: `Implements domain workflows derived from: ${input.projectIdea}`,
      allowedEgress: [],
    },
    {
      name: 'packages/contracts',
      type: 'core',
      dependencies: [],
      purpose: 'Zero-dependency schemas, repository interfaces, and error codes.',
      allowedEgress: [],
    },
    {
      name: 'db/persistence',
      type: 'core',
      dependencies: ['packages/contracts'],
      purpose: `Typed ${stack.database} repository adapters with parameterized queries.`,
      allowedEgress: ['db'],
    },
  ];

  const constitution: ICompiledConstitutionRule[] = [
    {
      rule: 'ARCH-BOUNDARY-01',
      severity: 'CRITICAL',
      description: 'Ingress handlers may only invoke core use cases via declared contracts.',
    },
    {
      rule: 'SEC-INPUT-VALIDATION-01',
      severity: 'CRITICAL',
      description: 'Every external payload must be schema-validated before reaching domain logic.',
    },
    {
      rule: 'SEC-NO-SECRETS-01',
      severity: 'CRITICAL',
      description: 'Hardcoded tokens, private keys, or database passwords are prohibited.',
    },
    {
      rule: 'STACK-INVARIANT-01',
      severity: 'HIGH',
      description: stack.driftRule,
    },
  ];

  const adrs: ICompiledAdr[] = [
    {
      id: 'ADR-001',
      title: `Adopt ${stack.architecture} with ${stack.label}`,
      status: 'ACCEPTED',
      context: `${input.projectName} targets domain "${domain}" and requires maintainable module boundaries: ${summary}`,
      decision: `Organize the system into api, core, contracts, and persistence modules using ${stack.label}.`,
      consequence: 'Enables independent unit testing and automated AST boundary enforcement at the cost of explicit interface definitions.',
    },
    {
      id: 'ADR-002',
      title: 'Schema-first external input validation and repository isolation',
      status: 'ACCEPTED',
      context: 'Direct driver access inside handlers causes architectural drift and injection risks.',
      decision: 'Require runtime schema validation at ingress and confine database calls to packages/persistence.',
      consequence: 'Consistent 400 validation errors and auditable data-access boundaries.',
    },
  ];

  const backlog: ICompiledTask[] = [
    {
      id: 'TASK-101',
      title: 'Bootstrap workspace structure and blueprint.yaml',
      type: 'TECH',
      description: `Create apps/api, packages/core, packages/contracts, and packages/persistence using ${stack.label}.`,
      priority: 'HIGH',
      estimate: 2,
    },
    {
      id: 'TASK-102',
      title: 'Define domain contracts and validation schemas',
      type: 'TECH',
      description: `Model core entities and error codes for ${input.projectName}.`,
      priority: 'HIGH',
      estimate: 3,
    },
    {
      id: 'TASK-103',
      title: 'Implement core domain workflows',
      type: 'FEAT',
      description: `Deliver primary business capability: ${input.projectIdea}`,
      priority: 'HIGH',
      estimate: 5,
    },
    {
      id: 'TASK-104',
      title: 'Implement repository adapters and integration tests',
      type: 'TECH',
      description: `Wire ${stack.database} repositories behind contract interfaces with automated tests.`,
      priority: 'MEDIUM',
      estimate: 3,
    },
  ];

  const roadmap: ICompiledSprint[] = [
    {
      id: 'SPRINT-1',
      name: 'Sprint 1: Foundation & Contracts',
      goal: 'Lock blueprint boundaries, schemas, and CI AST checks.',
      tasks: ['TASK-101', 'TASK-102'],
      risk: 'Low',
    },
    {
      id: 'SPRINT-2',
      name: 'Sprint 2: Core Workflows & Persistence',
      goal: 'Deliver end-to-end domain execution with repository test coverage.',
      tasks: ['TASK-103', 'TASK-104'],
      risk: 'Medium',
    },
  ];

  const aiPrompts: ICompiledAiPrompt[] = [
    {
      step: 'Step 1: Scaffold Architecture & Constitution',
      tool: 'Claude Code / Cursor',
      prompt: `Initialize "${slug}" using ${stack.label} (${stack.architecture}). Create apps/api, packages/core, packages/contracts, and packages/persistence. Enforce: ${stack.driftRule}`,
    },
    {
      step: 'Step 2: Contracts & Validation Schemas',
      tool: 'Claude Code / Cursor',
      prompt: `Define typed DTOs, error codes, and repository interfaces in packages/contracts for domain "${domain}": ${summary}.`,
    },
    {
      step: 'Step 3: Core Implementation & Verification',
      tool: 'Claude Code / Cursor',
      prompt: `Implement use cases for "${input.projectIdea}" inside packages/core with unit tests covering happy paths and validation failures.`,
    },
  ];

  return {
    mode: 'deterministic',
    projectName: input.projectName,
    architecture: stack.architecture,
    stackLabel: stack.label,
    blueprintYaml: yaml.dump(blueprint, { lineWidth: 100, noRefs: true }),
    modules,
    constitution,
    adrs,
    backlog,
    roadmap,
    aiPrompts,
  };
}

const AiCompileOutputSchema = z.object({
  projectName: z.string(),
  architecture: z.string(),
  stackLabel: z.string(),
  modules: z.array(
    z.object({
      name: z.string(),
      type: z.string(),
      dependencies: z.array(z.string()).default([]),
      purpose: z.string(),
      allowedEgress: z.array(z.string()).default([]),
    }),
  ),
  constitution: z.array(
    z.object({
      rule: z.string(),
      severity: z.string(),
      description: z.string(),
    }),
  ),
  adrs: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      status: z.string(),
      context: z.string(),
      decision: z.string(),
      consequence: z.string(),
    }),
  ),
  backlog: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      type: z.string(),
      description: z.string(),
      priority: z.string(),
      estimate: z.number(),
    }),
  ),
  roadmap: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      goal: z.string(),
      tasks: z.array(z.string()),
      risk: z.string(),
    }),
  ),
  aiPrompts: z.array(
    z.object({
      step: z.string(),
      tool: z.string(),
      prompt: z.string(),
    }),
  ),
});

export async function compileArchitecture(
  input: CompileRequest,
): Promise<ICompiledArchitectureResult> {
  const aiConfig = getOptionalAiConfig();
  if (!aiConfig) {
    return buildDeterministicResult(input);
  }

  const stack = getStackProfile(input.projectStack);
  const serializedAnswers = JSON.stringify(input.answers ?? {});
  const systemPrompt = `You are the Atlas Engineering OS architecture compiler.
Return ONLY valid JSON without markdown code blocks.
Project Name: "${input.projectName}"
Domain: "${input.projectDomain ?? 'general'}"
Stack: "${input.projectStack}" (${stack.label})
Description: "${input.projectDesc ?? input.projectIdea}"
Idea: "${input.projectIdea}"
Discovery Answers: ${serializedAnswers}

Required JSON keys:
{
  "projectName": string,
  "architecture": string,
  "stackLabel": string,
  "modules": [{ "name": string, "type": string, "dependencies": string[], "purpose": string, "allowedEgress": string[] }],
  "constitution": [{ "rule": string, "severity": string, "description": string }],
  "adrs": [{ "id": string, "title": string, "status": string, "context": string, "decision": string, "consequence": string }],
  "backlog": [{ "id": string, "title": string, "type": string, "description": string, "priority": string, "estimate": number }],
  "roadmap": [{ "id": string, "name": string, "goal": string, "tasks": string[], "risk": string }],
  "aiPrompts": [{ "step": string, "tool": string, "prompt": string }]
}`;

  try {
    const response = await fetchWithTimeout(
      'https://integrate.api.nvidia.com/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${aiConfig.apiKey}`,
        },
        body: JSON.stringify({
          model: aiConfig.model,
          max_tokens: 1800,
          temperature: 0.1,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: 'Compile the architecture blueprint JSON now.' },
          ],
        }),
      },
      10000,
    );

    const responseBody = await readJson(response);
    if (!response.ok) {
      throw new Error(getProviderError(responseBody, 'AI provider returned an error'));
    }

    const content = unwrapJsonCodeBlock(getAssistantContent(responseBody));
    const parsedJson = JSON.parse(content) as unknown;
    const validated = AiCompileOutputSchema.safeParse(parsedJson);

    if (!validated.success) {
      throw new Error(
        `AI provider returned invalid blueprint structure: ${validated.error.issues
          .map((i) => `${i.path.join('.')}: ${i.message}`)
          .join('; ')}`,
      );
    }

    const deterministicBlueprint = buildDeterministicResult(input).blueprintYaml;

    return {
      mode: 'ai',
      ...validated.data,
      blueprintYaml: deterministicBlueprint,
    };
  } catch {
    return buildDeterministicResult(input);
  }
}
