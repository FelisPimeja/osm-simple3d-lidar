export type SourceKind = 'file' | 'copc' | 'tiles';
export interface SourceDefinition {
  id: string;
  name: [string, string];
  kind: SourceKind;
  crs?: string;
  description?: [string, string];
  homepage?: string;
  attribution?: string;
  /** Optional documented public index in our versioned tile-index format. */
  indexUrl?: string;
  automaticIndex?: string;
}
/** Source metadata is independent of projection definitions and transport implementations. */
export const sources: readonly SourceDefinition[] = [
  { id: 'local', name: ['Local LAS/LAZ', 'Локальный LAS/LAZ'], kind: 'file' },
  { id: 'copc', name: ['COPC by URL', 'COPC по URL'], kind: 'copc' },
  { id: 'slovenia-lss', automaticIndex: 'sources/slovenia-lss.json', name: ['Slovenia — LSS / ARSO tiles', 'Словения — тайлы LSS / ARSO'], kind: 'tiles', crs: 'EPSG:3794', homepage: 'https://registry.opendata.aws/open-lidar-data/', attribution: 'Slovenia LSS 2011–2015 — ARSO / GURS, CC BY 4.0; COPC: Flai Open LiDAR Data', description: ['Automatically loads visible LSS/ARSO tiles from the public Open LiDAR Data COPC mirror at zoom 16+. No account or proxy is needed. You can also open local LAZ files.', 'Автоматически загружает видимые тайлы LSS/ARSO из публичного COPC-зеркала Open LiDAR Data с масштаба 16. Аккаунт и прокси не нужны. Можно также открыть локальные LAZ-файлы.'] },
  { id: 'clss', name: ['Slovenia — CLSS tiles', 'Словения — тайлы CLSS'], kind: 'tiles', crs: 'EPSG:3794', homepage: 'https://clss.si/', attribution: 'Geodetska uprava Republike Slovenije (GURS), CLSS 2023–2025',
    description: ['Open downloaded LAZ tiles, or supply a tile-index JSON URL. Native grid: D96/TM, 1 × 1 km. The portal’s automatic index is not configured yet.', 'Откройте скачанные LAZ-тайлы или укажите URL индекса JSON. Сетка: D96/TM, 1 × 1 км. Автоматический индекс портала пока не подключён.'] },
];
