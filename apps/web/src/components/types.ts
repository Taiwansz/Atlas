export type ModuleCategory = 'app' | 'package' | 'engine';

export interface WorkspaceModule {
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

export interface GraphEdge {
  from: string;
  to: string;
}

export interface GraphNode {
  id: string;
  label: string;
  type: string;
  path?: string;
}

export interface WorkspaceResponse {
  isLocal: boolean;
  projectName: string;
  description: string;
  stack: string;
  rootPath: string;
  counts: {
    apps: number;
    packages: number;
    engines: number;
    totalModules: number;
    files: number;
    tests: number;
    loc: number;
    adrs: number;
    rfcs: number;
  };
  modules: WorkspaceModule[];
  edges: GraphEdge[];
  blueprintYaml: string;
}

export type AuditStatus = 'PASSED' | 'FAILED_THRESHOLD' | 'CONSTITUTION_VIOLATION';
export type FindingSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export interface AuditFinding {
  id: string;
  severity: FindingSeverity;
  ruleId: string;
  componentId?: string;
  filePath?: string;
  line?: number;
  message: string;
  recommendation: string;
}

export interface ModuleHealthItem {
  id: string;
  name: string;
  category: ModuleCategory | string;
  fileCount: number;
  testCount: number;
  loc: number;
  issues: number;
}

export interface AuditResponse {
  timestamp: string;
  mode: string;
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
  moduleHealth: ModuleHealthItem[];
  findings: AuditFinding[];
}

export interface BlueprintValidationError {
  path: string;
  message: string;
}

export interface BlueprintValidateResponse {
  valid: boolean;
  blueprint?: Record<string, unknown> | null;
  normalizedYaml?: string;
  errors: BlueprintValidationError[];
  graph: {
    nodes: GraphNode[];
    edges: GraphEdge[];
  };
}

export interface CompileModuleItem {
  id?: string;
  name: string;
  type?: string;
  category?: string;
  description?: string;
  path?: string;
  dependencies?: string[];
}

export interface CompileAdrItem {
  id?: string;
  title: string;
  status?: string;
  context?: string;
  decision?: string;
}

export interface CompileBacklogItem {
  id?: string;
  title: string;
  priority?: string;
  phase?: string;
  description?: string;
}

export interface CompileRoadmapPhase {
  phase?: string;
  title?: string;
  milestone?: string;
  duration?: string;
  deliverables?: string[];
}

export interface CompileConstitutionItem {
  rule?: string;
  severity?: string;
  description?: string;
}

export interface CompileResponse {
  mode: 'ai' | 'deterministic';
  projectName: string;
  architecture: string;
  stackLabel: string;
  blueprintYaml: string;
  modules: (CompileModuleItem | string)[];
  constitution: (CompileConstitutionItem | string)[];
  adrs: (CompileAdrItem | string)[];
  backlog: (CompileBacklogItem | string)[];
  roadmap: (CompileRoadmapPhase | string)[];
  aiPrompts?: ({ step?: string; tool?: string; prompt?: string } | string)[];
}

export interface DecisionRecord {
  id: string;
  title: string;
  status: string;
  date: string;
  source: string;
  filePath: string;
  summary: string;
  content: string;
}

export interface DecisionsResponse {
  decisions: DecisionRecord[];
  total: number;
  docsCount: number;
  workspaceCount: number;
}

export interface DeviceStatusResponse {
  userCode?: string;
  deviceCode?: string;
  status?: 'pending' | 'authorized' | 'expired' | 'not_found' | string;
  userEmail?: string;
  expiresAt?: string;
  authorizedAt?: string;
  verificationUri?: string;
  message?: string;
  error?: string;
}
