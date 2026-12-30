export interface PluginBuilding { key: string; surroundingsShown?: boolean; polygons: { outer: [number, number][]; inners: [number, number][][] }[] }
export interface PluginView { region?: [number,number,number,number]; matrix: number[]; width: number; height: number; zoom: number; bounds?: [number,number,number,number]; center?: [number,number] }
/** The small API 1 surface consumed by this plugin; no editor runtime dependency. */
export interface PluginPanel {
  body: HTMLElement;
  setTitle(title: string): void;
  close(): void;
  onClose(cb: () => void): void;
}
export interface PluginApi {
  lang: string;
  onBuildingChange(cb: (building: PluginBuilding | undefined) => void): void;
  createStatusIndicator(name: string): {
    set(message: { text: string; state?: 'loading' | 'ready' | 'idle' | 'error'; detail?: string }): void;
    clear(): void;
  };
  onViewChange(cb: (view: PluginView) => void): void;
  registerSource?(source: { kind: string; name: string; isActive(): boolean }): () => void;
  addPointCloudOverlay(): {
    setData(data: { origin: [number, number, number]; positions: Float32Array; colors?: Uint8Array; classifications?: Uint8Array }): void;
    setChunk(id: string, data: { origin: [number, number, number]; positions: Float32Array; colors?: Uint8Array; classifications?: Uint8Array }): void;
    removeChunk(id: string): void;
    setChunkVisible(id: string, on: boolean): void;
    setOffset(offset: [number, number, number]): void;
    setPointSize(size: number | { mode: 'adaptive'; diameter: number; screenDensity?: boolean; minPixels?: number; maxPixels?: number }): void;
    setAppearance?(appearance: { colorMode: 'classification' | 'height'; heightRange?: [number, number]; edl?: boolean }): void;
    getHeightRange?(): [number, number] | undefined;
    setVisible(on: boolean): void;
    hasVisibleData?(): boolean;
    setHiddenClasses(classes: readonly number[]): void;
    setClip(clip?: { polygons: PluginBuilding['polygons']; buffer: number }): void;
    clear(): void;
    fit(bounds?: [number, number, number, number]): void;
  };
  createOffsetSettings(options: {
    vertical?: boolean;
    getOffset(): { east: number; north: number; up?: number };
    onChange(offset: { east: number; north: number; up?: number }): void;
  }): { el: HTMLElement; title: string; filtered(): boolean; sync?(): void };
  addOverlayAction(id: string, label: string, click: () => void): void;
  addOverlayToggle(id: string, label: string, title: string, change: (on: boolean) => void,
    settings?: { el: HTMLElement; title: string; filtered(): boolean; sync?(): void }): { set(on: boolean): void; setAvailable(available: boolean): void };
  openPanel(title: string, options?: { dock: 'right' }): PluginPanel;
  isTerrainEnabled(): boolean;
  setTerrainEnabled(on: boolean): void;
  onTerrainChange(cb: () => void): void;
}
