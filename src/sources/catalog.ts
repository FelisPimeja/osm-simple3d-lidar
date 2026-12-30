export type SourceKind = 'file' | 'copc' | 'tiles';
export interface SourceDefinition {
  id: string;
  name: [string, string];
  kind: SourceKind;
  crs?: string;
  description?: [string, string];
  homepage?: string;
  /** Stable public dataset name for changeset attribution, independent of UI language. */
  changesetName?: string;
  attribution?: string;
  /** Optional documented public index in our versioned tile-index format. */
  indexUrl?: string;
  automaticIndex?: string;
}
/** Source metadata is independent of projection definitions and transport implementations. */
export const sources: readonly SourceDefinition[] = [
  { id: 'lamlash', changesetName: 'Scottish Government LiDAR — Lamlash', name: ['Lamlash', 'Lamlash'], kind: 'file', crs: 'EPSG:27700', attribution: 'Lamlash: © Crown copyright Scottish Government, OGL v3.0', homepage: 'https://registry.opendata.aws/scottish-lidar/' },
  { id: 'local', name: ['Local LAS/LAZ', 'Локальный LAS/LAZ'], kind: 'file' },
  { id: 'copc', name: ['COPC by URL', 'COPC по URL'], kind: 'copc' },
  { id: 'slovenia-lss', changesetName: 'ARSO / GURS Slovenia LiDAR 2011–2015', automaticIndex: 'sources/slovenia-lss.json', name: ['Slovenia — LSS / ARSO tiles', 'Словения — тайлы LSS / ARSO'], kind: 'tiles', crs: 'EPSG:3794', homepage: 'https://registry.opendata.aws/open-lidar-data/', attribution: 'Slovenia LSS 2011–2015 — ARSO / GURS, CC BY 4.0; COPC: Flai Open LiDAR Data', description: ['Automatically loads visible LSS/ARSO tiles from the public Open LiDAR Data COPC mirror at zoom 16+. No account or proxy is needed.', 'Автоматически загружает видимые тайлы LSS/ARSO из публичного COPC-зеркала Open LiDAR Data с масштаба 16. Аккаунт и прокси не нужны.'] },
  { id:'noaa-tampa-2021',changesetName:'NOAA NGS Southern Tampa Bay LiDAR 2021',kind:'tiles',crs:'EPSG:32617',automaticIndex:'sources/noaa-tampa-2021.json',name:['USA — NOAA Southern Tampa Bay (2021)','США — NOAA, южная часть Tampa Bay (2021)'],homepage:'https://www.fisheries.noaa.gov/inport/item/66913',attribution:'NOAA NGS, Southern Tampa Bay topobathymetric LiDAR, 2021; COPC: Flai Open LiDAR Data',description:['Automatically streams the Southern Tampa Bay 2021 survey. Regional coastal coverage, not all USA. Bathymetric classes have separate category controls and colours. Source heights are retained; check Z alignment with terrain.','Автоматическая загрузка съёмки южной части Tampa Bay 2021 года. Региональное прибрежное покрытие, не вся территория США. Батиметрические классы имеют отдельные категории и цвета. Проверьте совмещение высот с рельефом.'] },
  { id:'ea-england-2022',changesetName:'Environment Agency England LiDAR 2022',kind:'tiles',crs:'EPSG:27700',automaticIndex:'sources/ea-england-2022.json',name:['England — Environment Agency (2022)','Англия — Environment Agency (2022)'],homepage:'https://dsp.environment.data.gov.uk/dataset/094d4ec8-4c21-4aa6-817f-b7e45843c5e0',attribution:'Environment Agency LiDAR, 2022. Contains public sector information licensed under the Open Government Licence v3.0. COPC: Flai Open LiDAR Data',description:['Automatically streams available Environment Agency files from the 2022 mirror collection; coverage is patchy, not all England. British National Grid is used when WKT is absent. Source heights are retained.','Автоматическая загрузка доступных файлов Environment Agency из коллекции 2022 года. Покрытие фрагментарное, не вся Англия. При отсутствии WKT используется British National Grid. Исходная система высот сохраняется.'] },
  { id: 'clss', name: ['Slovenia — CLSS tiles', 'Словения — тайлы CLSS'], kind: 'tiles', crs: 'EPSG:3794', homepage: 'https://clss.si/', attribution: 'Geodetska uprava Republike Slovenije (GURS), CLSS 2023–2025',
    description: ['Open downloaded LAZ tiles, or supply a tile-index JSON URL. Native grid: D96/TM, 1 × 1 km. The portal’s automatic index is not configured yet.', 'Откройте скачанные LAZ-тайлы или укажите URL индекса JSON. Сетка: D96/TM, 1 × 1 км. Автоматический индекс портала пока не подключён.'] },
];
