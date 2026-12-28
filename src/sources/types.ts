import type { PluginApi, PluginView } from '../editor-api';
export interface SourceActivity { phase: 'reading' | 'loading' | 'decoding'; target?: string; progress?: number }
export interface SourceSession {
  start(): Promise<void>;
  setView(view: PluginView, offset: [number, number, number]): void;
  setBudget(mib: number): void;
  pause(): void;
  resume(): void;
  fit(): void;
  dispose(): void;
}
export interface SourceContext {
  cloud: ReturnType<PluginApi['addPointCloudOverlay']>;
  workerUrl: URL;
  crs: string;
  memory: number;
  report(message: string, spacing?: number, activity?: SourceActivity): void;
}
