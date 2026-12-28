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
}
/** Source metadata is independent of projection definitions and transport implementations. */
export const sources: readonly SourceDefinition[] = [
  { id: 'local', name: ['Local LAS/LAZ', 'Локальный LAS/LAZ'], kind: 'file' },
  { id: 'copc', name: ['COPC by URL', 'COPC по URL'], kind: 'copc' },
  { id: 'slovenia-lss', name: ['Slovenia — LSS / ARSO tiles', 'Словения — тайлы LSS / ARSO'], kind: 'tiles', crs: 'EPSG:3794', homepage: 'https://gis.arso.gov.si/evode/', attribution: 'Slovenia LSS — ARSO', description: ['Earlier LSS survey, separate from CLSS 2023–2025. Open downloaded D96/TM LAZ tiles. Direct ARSO requests require CORS, which was absent on the tested endpoint.', 'Более ранняя съёмка LSS, отдельно от CLSS 2023–2025. Откройте скачанные LAZ-тайлы D96/TM. На проверенном адресе ARSO отсутствует CORS для прямой загрузки из редактора.'] },
  { id: 'clss', name: ['Slovenia — CLSS tiles', 'Словения — тайлы CLSS'], kind: 'tiles', crs: 'EPSG:3794', homepage: 'https://clss.si/', attribution: 'Geodetska uprava Republike Slovenije (GURS), CLSS 2023–2025',
    description: ['Open downloaded LAZ tiles, or supply a tile-index JSON URL. Native grid: D96/TM, 1 × 1 km. The portal’s automatic index is not configured yet.', 'Откройте скачанные LAZ-тайлы или укажите URL индекса JSON. Сетка: D96/TM, 1 × 1 км. Автоматический индекс портала пока не подключён.'] },
];
