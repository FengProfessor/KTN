export type VoiceRole = 'narrator' | 'advisor' | 'advisor_male' | 'bot' | 'customer' | 'customer_female';

export interface ScriptSegment {
  voice: VoiceRole;
  spoken: string;
  subtitle: string;
  turnIndex?: number | null;
  focusStep?: number | null;
}

export interface BrowserDemoStep {
  num: string;
  title: string;
  desc: string;
  target: string;
  zoom?: number;
}

export interface PushDeviceCard {
  name: string;
  badge: string;
  steps: string[];
}

export interface ScenarioMessage {
  sender: 'customer' | 'bot' | 'advisor' | 'system' | 'vietqr';
  name: string;
  text: string;
}

export interface ScenarioPlaybook {
  signal: string;
  decision: string;
  pricing: string[];
  avoid: string;
}

export interface OutroHighlight {
  tag: string;
  text: string;
}

export interface CustomWorkflowCard {
  step: string;
  title: string;
  sub: string;
  desc: string;
  iconName?: 'message' | 'bot' | 'usercheck' | 'qrcode' | 'graduation' | 'shield' | 'book' | 'clipboard' | 'sparkles';
  colorKey?: 'primary' | 'gold' | 'emerald' | 'blue';
  activeOn?: number[];
}

export interface WorkflowNoteBox {
  title: string;
  text: string;
  tone?: 'gold' | 'primary' | 'emerald' | 'blue';
}

export interface VideoScene {
  id: string;
  chapter: string;
  kind: 'title' | 'browser_demo' | 'push_devices' | 'workflow' | 'pricing_matrix' | 'scenario' | 'outro';
  headline?: string;
  agenda?: string[];
  screenKey?: string;
  urlBar?: string;
  contextBadge?: string;
  steps?: BrowserDemoStep[];
  devices?: PushDeviceCard[];
  ruleNote?: string;
  mode?: 'semiauto' | 'roles';
  workflowEyebrow?: string;
  workflowSteps?: CustomWorkflowCard[];
  workflowNotes?: WorkflowNoteBox[];
  outroEyebrow?: string;
  urlFooterLabel?: string;
  urlFooterValue?: string;
  scenarioNumber?: string;
  scenarioTitle?: string;
  channelLabel?: string;
  customerName?: string;
  botStateAfterClaim?: string;
  actionBadge?: string;
  actionColor?: 'emerald' | 'amber' | 'crimson' | 'gold';
  playbook?: ScenarioPlaybook;
  messages?: ScenarioMessage[];
  highlights?: OutroHighlight[];
  segments: ScriptSegment[];
}

export interface VideoScriptDef {
  id: string;
  compositionId: string;
  outputFile: string;
  badge: string;
  title: string;
  subtitle: string;
  audience: string;
  dateMeta?: string;
  footerBadge?: string;
  captureSourceLabel?: string;
  scenes: VideoScene[];
}

export interface BrandConfig {
  name: string;
  shortName: string;
  loginUrl: string;
  publicConsultUrl: string;
  hotline: string;
  updatedDate: string;
}

export interface AudioSegmentManifest {
  index: number;
  voice: VoiceRole;
  file: string;
  durationMs: number;
  startFrame: number;
  durationFrames: number;
  subtitle: string;
  turnIndex?: number | null;
  focusStep?: number | null;
}

export interface AudioSceneManifest {
  id: string;
  startFrame: number;
  durationFrames: number;
  segments: AudioSegmentManifest[];
}

export interface AudioVideoManifest {
  id: string;
  compositionId: string;
  outputFile: string;
  totalFrames: number;
  totalSeconds: number;
  scenes: AudioSceneManifest[];
}

export interface TargetBox {
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
}

export interface CapturedScreen {
  file: string;
  viewport: { width: number; height: number };
  targets: Record<string, TargetBox | null>;
}
