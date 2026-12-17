import type { IncomingMessage, ServerResponse } from 'node:http';

export type Disposable = () => void;

export interface JsonSchemaObject {
  type?: string;
  description?: string;
  properties?: Record<string, JsonSchemaObject>;
  items?: JsonSchemaObject;
  required?: string[];
  enum?: readonly unknown[];
  additionalProperties?: boolean | JsonSchemaObject;
  minimum?: number;
  maximum?: number;
  default?: unknown;
}

export interface DshToolExecutionContext {
  signal?: AbortSignal;
  sessionId?: string;
  userId?: string;
}

export interface DshToolOutputSpec<TOutput = unknown> {
  schema: JsonSchemaObject;
  render: (
    args: Record<string, unknown>,
    value: TOutput,
  ) => Array<{ type: 'text'; text: string }>;
}

export interface DshToolDefinition<TInput = Record<string, unknown>, TOutput = unknown> {
  name: string;
  description: string;
  parameters: JsonSchemaObject;
  output?: JsonSchemaObject | DshToolOutputSpec<TOutput>;
  execute: (
    input: TInput,
    execCtx?: DshToolExecutionContext,
  ) => Promise<TOutput> | TOutput;
}

export interface DshToolsService {
  register: <TInput = Record<string, unknown>, TOutput = unknown>(
    tool: DshToolDefinition<TInput, TOutput>,
  ) => Disposable;
}

export interface DshSkillSummary {
  name: string;
  description: string;
  source?: string;
  tags?: string[];
}

export interface DshSkillReference {
  name: string;
  path: string;
  content: string;
}

export interface DshSkillDocument extends DshSkillSummary {
  content: string;
  baseDir: string;
  references: DshSkillReference[];
}

export interface DshSkillProvider {
  id: string;
  list: () => Promise<DshSkillSummary[]> | DshSkillSummary[];
  get: (name: string) => Promise<DshSkillDocument | null> | DshSkillDocument | null;
}

export interface DshSkillsService {
  registerProvider: (provider: DshSkillProvider) => Disposable;
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface DshHttpRequest {
  method: HttpMethod | string;
  path: string;
  params: Record<string, string>;
  query: Record<string, string>;
  headers?: Record<string, string>;
  body?: unknown;
}

export interface DshHttpResponse {
  status: number;
  headers?: Record<string, string>;
  body: unknown;
}

export type DshRouteHandler = (
  req: DshHttpRequest,
) => Promise<DshHttpResponse> | DshHttpResponse;

export interface DshWebServerRouteRegistration {
  kind: 'exact' | 'prefix';
  path: string;
  handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>;
}

export interface DshWebServerService {
  register?: (registration: DshWebServerRouteRegistration) => Disposable;
  route?: (method: HttpMethod, path: string, handler: DshRouteHandler) => Disposable;
  get?: (path: string, handler: DshRouteHandler) => Disposable;
  post?: (path: string, handler: DshRouteHandler) => Disposable;
}

export interface DshSlotEntry {
  id: string;
  label: string;
  icon?: string;
  order?: number;
  tooltip?: string;
  badge?: string;
  onClick?: (payload?: Record<string, unknown>) => void | Promise<void>;
  meta?: Record<string, unknown>;
}

export interface DshSlotsService {
  register: (slotName: string, entry: DshSlotEntry) => Disposable;
}

export interface DshPanelRenderProps {
  projectId?: string;
  apiPrefix?: string;
  onSendToAgent?: (message: string) => void | Promise<void>;
}

export interface DshPanelRenderResult {
  tabId: string;
  title: string;
  projectId?: string;
  apiPrefix: string;
  html: string;
  endpoints: {
    projects: string;
    dag: string;
    view: string;
    submit: string;
  };
  actions: string[];
}

export interface DshSidebarRightTabDefinition {
  id: string;
  title: string;
  icon?: string;
  render: (props?: DshPanelRenderProps) => DshPanelRenderResult;
}

export interface DshSidebarRightTabsService {
  register: (
    tabId: string,
    definition: DshSidebarRightTabDefinition,
  ) => Disposable;
}

export interface DshSidebarRightOpenOptions {
  params?: Record<string, unknown>;
  focus?: boolean;
}

export interface DshSidebarRightService {
  openTab: (
    tabId: string,
    options?: DshSidebarRightOpenOptions,
  ) => void | Promise<void>;
  closeTab?: (tabId: string) => void | Promise<void>;
}

export interface DshConsoleService {
  broadcast?: (event: string, payload?: unknown) => void;
  addEntry?: (entry: unknown) => Disposable;
}

export interface DshSessionControllerPromptContentText {
  type: 'text';
  text: string;
}

export interface DshSessionControllerPromptRequest {
  requestId: string;
  sessionId: string;
  mode?: 'queue' | 'steer';
  content: DshSessionControllerPromptContentText[];
}

export interface DshSessionControllerService {
  prompt: (
    request: DshSessionControllerPromptRequest,
    signal?: AbortSignal,
  ) => Promise<unknown> | unknown;
}

export interface DshLogger {
  info: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
}

export interface DshForkLike {
  dispose?: () => void;
}

export interface DshContext {
  tools?: DshToolsService;
  skills?: DshSkillsService;
  webServer?: DshWebServerService;
  http?: DshWebServerService;
  slots?: DshSlotsService;
  sidebarRightTabs?: DshSidebarRightTabsService;
  sidebarRight?: DshSidebarRightService;
  console?: DshConsoleService;
  sessionController?: DshSessionControllerService;
  inject?: (
    deps: readonly string[] | Record<string, unknown>,
    callback: (ctx: DshContext) => void | Disposable | DshForkLike,
  ) => void | Disposable | DshForkLike;
  effect?: (fn: () => void | Disposable) => Disposable;
  on?: (event: string, listener: (...args: unknown[]) => void) => Disposable;
  logger?: (name: string) => DshLogger;
}

export interface WhkPluginConfig {
  dataDir?: string;
  defaultMaxNodes?: number;
  pythonBin?: string;
  skillDir?: string;
  mountPrefix?: string;
  apiPrefix?: string;
  enableClientEntry?: boolean;
  entryLabel?: string;
  panelTitle?: string;
}

export function defineTool<TInput = Record<string, unknown>, TOutput = unknown>(
  definition: DshToolDefinition<TInput, TOutput>,
): DshToolDefinition<TInput, TOutput> {
  return definition;
}

export function trackDisposable(
  ctx: DshContext,
  disposables: Disposable[],
  disposable: Disposable | void,
): void {
  if (!disposable) return;
  let disposed = false;
  const once: Disposable = () => {
    if (disposed) return;
    disposed = true;
    disposable();
  };
  disposables.push(once);
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => once);
  }
}
