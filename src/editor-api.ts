/** The small API 1 surface consumed by this plugin; no editor runtime dependency. */
export interface PluginPanel {
  body: HTMLElement;
  setTitle(title: string): void;
  close(): void;
  onClose(cb: () => void): void;
}
export interface PluginApi {
  lang: string;
  addPointCloudOverlay(): {
    setData(data: { origin: [number, number, number]; positions: Float32Array; colors?: Uint8Array }): void;
    setOffset(offset: [number, number, number]): void;
    setPointSize(pixels: number): void;
    setVisible(on: boolean): void;
    clear(): void;
    fit(): void;
  };
  addOverlayToggle(id: string, label: string, title: string, change: (on: boolean) => void): { set(on: boolean): void };
  openPanel(title: string): PluginPanel;
}
