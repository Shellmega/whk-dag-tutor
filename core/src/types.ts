export type MaterialFormat =
  | 'pdf'
  | 'pptx'
  | 'ppt'
  | 'md'
  | 'txt'
  | 'docx'
  | 'image'
  | 'other';

export interface MaterialItem {
  id: string;
  path: string;
  format: MaterialFormat;
  title: string;
  pageCount?: number;
  summary?: string;
}

export type NodeKind = 'concept' | 'method' | 'pattern' | 'theorem';

export type MasteryStatus = 'untested' | 'red' | 'yellow' | 'green';

export interface NodeMastery {
  status: MasteryStatus;
  score: number;
  confidence: number;
  attempts: number;
  lastTestedAt?: string | null;
  lastDiagnosis?: string;
  weakTags?: string[];
}

export interface DagNode {
  id: string;
  title: string;
  kind: NodeKind;
  description?: string;
  keyPoints?: string[];
  commonTraps?: string[];
  sourceRefs?: string[];
  difficulty: number;
  mastery: NodeMastery;
}

export type EdgeRelation = 'prerequisite' | 'applies_to' | 'extends';

export interface DagEdge {
  from: string;
  to: string;
  relation: EdgeRelation;
  weight?: number;
}

export interface WhkDag {
  version: '1.0.0';
  projectId: string;
  title: string;
  subject: string;
  createdAt: string;
  updatedAt: string;
  materials: MaterialItem[];
  nodes: DagNode[];
  edges: DagEdge[];
}

export type QuestionType =
  | 'single_choice'
  | 'multi_choice'
  | 'fill_blank'
  | 'short_answer'
  | 'calculation'
  | 'proof';

export interface PaperMeta {
  title?: string;
  subject?: string;
  suggestedMinutes?: number;
  totalScore?: number;
  questionsPdfPath?: string;
  solutionsPdfPath?: string;
}

export interface Exercise {
  exerciseId: string;
  nodeIds: string[];
  questionType?: QuestionType;
  score?: number;
  difficulty: number;
  prompt: string;
  options?: string[];
  answer: string;
  approach?: string;
  solution: string;
  techniques: string[];
  pitfalls?: string[];
}

export type ExerciseOutcome = 'correct' | 'partial' | 'incorrect' | 'skipped';

export type ErrorType =
  | 'none'
  | 'concept_gap'
  | 'method_choice'
  | 'calculation'
  | 'careless'
  | 'time_limit';

export interface ExerciseResult {
  exerciseId: string;
  outcome: ExerciseOutcome;
  usedHint?: boolean;
  errorType?: ErrorType;
  studentAnswer?: string;
  note?: string;
}

export interface StudentReflection {
  summary?: string;
  selfReportedWeakNodes?: string[];
  selfConfidence?: number;
}

export interface RoundSubmission {
  submittedAt: string;
  results: ExerciseResult[];
  reflection?: StudentReflection;
}

export interface PracticeRound {
  roundId: string;
  projectId: string;
  createdAt: string;
  targetNodeIds: string[];
  paperMeta?: PaperMeta;
  exercises: Exercise[];
  submission?: RoundSubmission;
}

export interface ValidationIssue {
  code: string;
  path: string;
  message: string;
}

export interface DagValidationResult {
  valid: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  cycleNodes: string[];
}

export interface TopologicalSortResult {
  order: string[];
  layers: Record<string, number>;
  maxLayer: number;
  nodesByLayer: string[][];
}

export interface SelectNextNodesOptions {
  maxNodes?: number;
  targetTotalQuestions?: number;
}

export interface SelectedNodeRecommendation {
  nodeId: string;
  title: string;
  kind: NodeKind;
  status: MasteryStatus;
  layer: number;
  outDegree: number;
  priority: number;
  reason: string;
  unblocksRedNodeIds: string[];
  suggestedQuestionCount: number;
  suggestedDifficultyRange: [number, number];
}

export interface BlockedRedNodeInfo {
  nodeId: string;
  title: string;
  blockingPrerequisiteIds: string[];
}

export interface NextNodesResult {
  allGreen: boolean;
  targetTotalQuestions: number;
  selected: SelectedNodeRecommendation[];
  blockedRedNodes: BlockedRedNodeInfo[];
  summary: string;
}

export interface LayerProgress {
  layer: number;
  total: number;
  green: number;
  yellow: number;
  red: number;
  untested: number;
  nodeIds: string[];
}

export interface ProgressSummary {
  total: number;
  green: number;
  yellow: number;
  red: number;
  untested: number;
  allGreen: boolean;
  greenRatio: number;
  averageScore: number;
  averageConfidence: number;
  byLayer: LayerProgress[];
}

export interface NodeMasteryDelta {
  nodeId: string;
  title: string;
  beforeStatus: MasteryStatus;
  afterStatus: MasteryStatus;
  beforeScore: number;
  afterScore: number;
  beforeConfidence: number;
  afterConfidence: number;
  attemptsBefore: number;
  attemptsAfter: number;
  selfReportedWeak: boolean;
  note: string;
}

export interface PrerequisiteReviewFlag {
  prerequisiteNodeId: string;
  prerequisiteTitle: string;
  triggeredByNodeId: string;
  triggeredByTitle: string;
  reason: string;
}

export interface ApplyRoundResult {
  dag: WhkDag;
  nodeDeltas: NodeMasteryDelta[];
  diagnosticNotes: string[];
  prerequisiteReviewFlags: PrerequisiteReviewFlag[];
  allGreen: boolean;
  progress: ProgressSummary;
}

export interface RenderHtmlOptions {
  title?: string;
  maxNextNodes?: number;
  generatedAt?: string;
}
