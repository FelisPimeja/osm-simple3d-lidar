import { loadPreferences, savePreferences } from './preferences';
import { categorySettings } from './categories';
import { coordinateSystems, resolveCrs } from './crs';
import { sourceCoverage } from './sources/coverage';
import { sources } from './sources/catalog';
import { openSource } from './sources/open';
import { localTiles, loadTileIndex } from './sources/tiles';
import type { SourceActivity, SourceContext, SourceSession } from './sources/types';
import type { PluginView, PluginApi, PluginBuilding } from './editor-api';
import { MAX_BYTES } from './limits';

/** Independent view-only layers; all controls live in the editor layer settings. */
export function activate(api: PluginApi) {
  const previous = loadPreferences();
  const layers = [undefined, ...sources.filter(s => s.automaticIndex)];
  const dispose = layers.map(entry => {
    const id = entry?.id ?? 'local';
    const key = `osm3d.lidar.layer.${id}.v1`;
    try {
      if (!localStorage.getItem(key)) savePreferences({...previous, sourceId: entry?.id ?? (sources.find(s=>s.id===previous.sourceId)?.automaticIndex ? 'local' : previous.sourceId), enabled: previous.enabled && (entry ? previous.sourceId===id : !sources.find(s=>s.id===previous.sourceId)?.automaticIndex)}, key);
    } catch { /* Storage is optional. */ }
    return activateLayer(api, entry?.id, key);
  });
  return () => dispose.forEach(stop => stop());
}
function activateLayer(api: PluginApi, automaticId: string | undefined, preferenceKey: string) {
  const preferences = loadPreferences(preferenceKey);
  if (automaticId) preferences.sourceId = automaticId;
  const ru = api.lang === 'ru', t = (en: string, ruText: string) => ru ? ruText : en;
  if (!api.addPointCloudOverlay || !api.addOverlayToggle || !api.createOffsetSettings || !api.onTerrainChange) throw new Error('This plugin requires point-cloud overlay support');
  const cloud = api.addPointCloudOverlay();
  if (!cloud.setHiddenClasses) throw new Error('LiDAR category filters require an updated editor. Reload the editor.');
  if (!api.onBuildingChange || !cloud.setClip) throw new Error('Building clipping requires an updated editor. Reload the editor.');
  let building: PluginBuilding | undefined;
  const clipEnabled = () => !!building?.polygons.length && !building.surroundingsShown;
  const applyClip = () => {
    if (view) stream?.setView(sourceView(view), offsets);
    cloud.setClip(clipEnabled() && building ? { polygons: building.polygons, buffer: 2 } : undefined);
  };

  const moduleBase = new URL('.', import.meta.url);
  let worker: Worker | undefined, disposed = false, ticket = 0;
  let download: AbortController | undefined;
  let statusText = t('Open a small LAS/LAZ file (up to 64 MiB).', 'Откройте небольшой LAS/LAZ-файл (до 64 МиБ).');
  if (!api.createStatusIndicator) throw new Error('LiDAR status support requires an updated editor. Reload the editor.');
  const indicator = api.createStatusIndicator(automaticId ? sources.find(s=>s.id===automaticId)!.name[ru?1:0] : 'Lidar data');
  let visible = false;
  let activity: SourceActivity | undefined;
  let paused = false, pauseButton: HTMLButtonElement | undefined, restartLoading: (() => void) | undefined;
  const setPaused = (value: boolean, reload = false) => { paused = value; if (pauseButton) pauseButton.textContent = value ? reload ? t('Load again', 'Загрузить снова') : t('Resume loading', 'Продолжить загрузку') : t('Cancel loading', 'Отменить загрузку'); };
  let offsets: [number, number, number] = [...preferences.offsets], size = 2, crs = 'EPSG:27700';
  let automatic = true, spacing = 0.15;
  let stream: SourceSession | undefined, view: PluginView | undefined, url = '', indexUrl = '', memory = 128;
  let coverage: ((center: [number,number]) => boolean) | undefined, coverageCenter = '';
  const coverageAbort = new AbortController();
  let sourceId = sources.some(s=>s.id===preferences.sourceId) ? preferences.sourceId : 'local', customCrs = '', loadedAttribution: string | undefined;
  const source = () => sources.find(s => s.id === sourceId)!;
  crs = source().crs ?? crs;
  const persist = () => { if (!disposed) savePreferences({...preferences, enabled:visible, offsets:[...offsets], sourceId}, preferenceKey); };
  cloud.setOffset(offsets);
  cloud.setHiddenClasses(preferences.hiddenClasses);
  const selectedCrs = () => resolveCrs(crs === 'custom' ? customCrs : crs);
  if (!api.onViewChange || !cloud.setChunk) throw new Error('COPC support requires an updated editor. Reload the editor.');
  const sourceView = (v: PluginView): PluginView => {
    if (!clipEnabled() || !building) return v;
    const points = building.polygons.flatMap(p=>p.outer), lat = points.reduce((s,p)=>s+p[1],0)/points.length;
    const dy = 2/111195, dx = dy/Math.cos(lat*Math.PI/180);
    return {...v, region:[Math.min(...points.map(p=>p[0]))-dx,Math.min(...points.map(p=>p[1]))-dy,Math.max(...points.map(p=>p[0]))+dx,Math.max(...points.map(p=>p[1]))+dy]};
  };
  api.onBuildingChange(value => { building = value; applyClip(); });
  api.onViewChange(v => {
    view = v; stream?.setView(sourceView(v), offsets);
    if (coverage && v.center && coverageCenter !== v.center.join(',')) {
      coverageCenter = v.center.join(','); toggle.setAvailable(coverage(v.center));
    }
  });
  const dropStream = () => { restartLoading = undefined; stream?.dispose(); stream = undefined; loadedAttribution = undefined; };
  const applyPointSize = () => cloud.setPointSize(automatic ? { mode: 'adaptive', diameter: spacing * 1.15, screenDensity: true, minPixels: 1, maxPixels: 6 } : size);
  applyPointSize();
  const renderStatus = () => {
    if (!visible || disposed) { indicator.clear(); return; }
    const detail = activity ? ({ reading: t('Reading data', 'Чтение данных'), loading: t('Loading data', 'Загрузка данных'), decoding: t('Decoding points', 'Декодирование точек') }[activity.phase] + (activity.target ? `: ${activity.target}` : '') + '\n' + statusText) : statusText;
    const error = /(?:Error:|Failed|HTTP \d|Unknown coordinate|exceeds|Truncated|Invalid|Unsupported)/i.test(statusText);
    indicator.set({ text: statusText, state: error ? 'error' : activity ? 'loading' : /points|точек|cancelled|отменена|removed|удалено/i.test(statusText) ? 'ready' : 'idle', detail });
  };
  const updateStatus = (text: string, state?: SourceActivity) => { statusText = text; activity = state; renderStatus(); };
  const stop = () => { setPaused(false); ticket++; worker?.terminate(); worker = undefined; download?.abort(); download = undefined; activity = undefined; renderStatus(); };
  const offsetSettings = api.createOffsetSettings({
    vertical: true,
    getOffset: () => ({ east: offsets[0], north: offsets[1], up: offsets[2] }),
    onChange: o => { offsets = [o.east, o.north, o.up ?? 0]; persist(); cloud.setOffset(offsets); if (view) stream?.setView(sourceView(view), offsets); },
  });
  const settings = categorySettings(offsetSettings, ru, classes => { preferences.hiddenClasses=classes; persist(); cloud.setHiddenClasses(classes); }, preferences.hiddenClasses);
  let terrainPrompt: HTMLElement | undefined;
  api.onTerrainChange(() => { if (terrainPrompt) terrainPrompt.hidden = api.isTerrainEnabled(); });
  const body = document.createElement('div');
  body.className = 'lidar-layer-controls panel-form';
  const layerSettings = {...settings, el: document.createElement('div')};
  layerSettings.el.className = 'basemap-imagery';
  layerSettings.el.append(body, settings.el);
  const entry = automaticId ? source() : undefined;
  const toggle = api.addOverlayToggle(automaticId ?? 'lidar', entry ? t(...entry.name) : t('Lidar data', 'Данные LiDAR'), entry ? t(...entry.name) : t('Add LAS/LAZ files and remote point clouds', 'Добавить LAS/LAZ и удалённые облака'), on => {
    visible = on; persist(); cloud.setVisible(on); renderStatus();
    if (!on) { stop(); stream?.pause(); return; }
    stream?.resume(); setPaused(false);
    if (automaticId && !stream) startAutomatic();
  }, layerSettings);
  cloud.setVisible(false);
  if (automaticId) {
    if (!toggle.setAvailable) throw Error('LiDAR coverage layers require an updated editor. Reload the editor.');
    toggle.setAvailable(false);
    void sourceCoverage(new URL(source().automaticIndex!, moduleBase).href, coverageAbort.signal).then(test => {
      if (disposed) return; coverage = test; if (view?.center) toggle.setAvailable(test(view.center));
    }).catch(error => { if (!coverageAbort.signal.aborted) { toggle.setAvailable(true); updateStatus(String(error)); } });
  }
  terrainPrompt = document.createElement('div');
  terrainPrompt.hidden = api.isTerrainEnabled();
  const terrainHint = document.createElement('p'); terrainHint.className = 'hint panel-note';
  terrainHint.textContent = t('Enable 3D terrain to compare the point cloud with ground elevations.', 'Включите 3D-рельеф, чтобы сопоставить облако точек с высотами местности.');
  const terrainActions = document.createElement('div'); terrainActions.className = 'panel-actions';
  const enableTerrain = document.createElement('button'); enableTerrain.type = 'button';
  enableTerrain.textContent = t('Enable 3D terrain', 'Включить 3D-рельеф');
  enableTerrain.onclick = () => api.setTerrainEnabled(true);
  terrainActions.append(enableTerrain); terrainPrompt.append(terrainHint, terrainActions); body.append(terrainPrompt);
  const sourceRow = document.createElement('label'); sourceRow.className = 'server-line';
  const sourceSelect = document.createElement('select'); sourceSelect.setAttribute('aria-label', t('LiDAR source', 'Источник LiDAR'));
  for (const entry of sources.filter(s => !s.automaticIndex)) { const option = document.createElement('option'); option.value = entry.id; option.textContent = t(...entry.name); sourceSelect.append(option); }
  sourceSelect.value = sourceId; sourceRow.hidden = !!automaticId; sourceRow.append(t('Source', 'Источник'), sourceSelect); body.append(sourceRow);
  const info = document.createElement('details'); info.className = 'all-tags';
  const infoSummary = document.createElement('summary'); infoSummary.textContent = t('ⓘ Source information', 'ⓘ Об источнике'); info.append(infoSummary);
  const sourceDescription = document.createElement('p'); sourceDescription.className = 'hint panel-note'; info.append(sourceDescription);
  const sourceInfo = document.createElement('p'); sourceInfo.className = 'hint panel-note'; body.append(sourceInfo);
  const advanced = document.createElement('details'); advanced.className = 'all-tags';
  const advancedSummary = document.createElement('summary'); advancedSummary.textContent = t('Settings', 'Настройки'); advanced.append(advancedSummary);
  const context = (): SourceContext => ({ cloud, workerUrl: new URL('worker.js', moduleBase), crs: selectedCrs(), memory,
    report: (text, nextSpacing, state) => { updateStatus(text, state); if (nextSpacing && nextSpacing > 0) { spacing = nextSpacing; applyPointSize(); } } });
  const begin = (session: SourceSession) => { stream = session; if (view) stream.setView(sourceView(view), offsets); void stream.start(); };
  const note = document.createElement('p'); note.className = 'hint panel-note';
  note.textContent = t('Select the file CRS explicitly. British National Grid uses an approximate datum transform; height datum is unchanged. Set Z manually to match the scene (ground is zero without terrain).', 'Выберите систему координат файла. British National Grid: приближённое преобразование без сеток поправок. Система высот сохраняется. Смещением Z совместите облако со сценой (без рельефа земля на нуле).');
  info.append(note);
  const select = document.createElement('select');
  for (const [value, label] of [...coordinateSystems.map(c => [c.id, c.name]), ['custom', t('Custom PROJ / WKT', 'Свой PROJ / WKT')]]) {
    const option = document.createElement('option'); option.value = value; option.textContent = label; select.append(option);
  }
  select.setAttribute('aria-label', t('File coordinate system', 'Система координат файла'));
  select.value = crs;
  const crsRow = document.createElement('label'); crsRow.className = 'server-line'; crsRow.append(t('Coordinates', 'Координаты'), select); advanced.append(crsRow);
  const customRow = document.createElement('label'); customRow.className = 'server-line';
  const customInput = document.createElement('textarea'); customInput.rows = 3; customInput.value = customCrs; customInput.maxLength = 65536; customInput.setAttribute('aria-label', t('Custom coordinate system', 'Своя система координат'));
  customInput.oninput = () => { customCrs = customInput.value; }; customRow.append(t('PROJ / WKT', 'PROJ / WKT'), customInput); customRow.hidden = crs !== 'custom'; advanced.append(customRow);
  select.onchange = () => { crs = select.value; customRow.hidden = crs !== 'custom'; };
  const file = document.createElement('input'); file.type = 'file'; file.accept = '.las,.laz'; file.setAttribute('aria-label', t('LAS/LAZ file', 'Файл LAS/LAZ'));
  const loadFile = async (selected: File) => {
    if (!visible) toggle.set(true);
    stop(); dropStream(); restartLoading = () => { void loadFile(selected); }; const current = ticket;
    if (selected.size > MAX_BYTES) { updateStatus(t('File exceeds 64 MiB.', 'Файл превышает 64 МиБ.')); return; }
    updateStatus(t('Reading file…', 'Чтение файла…'),{phase:'reading',target:selected.name});
    try {
      const sourceCrs = selectedCrs(), buffer = await selected.arrayBuffer();
      if (disposed || current !== ticket) return;
      // Worker constructors require a same-origin URL. A local blob imports our remote ES module.
      const bootstrap = URL.createObjectURL(new Blob([`import ${JSON.stringify(new URL('worker.js', moduleBase).href)};`], { type: 'text/javascript' }));
      try { worker = new Worker(bootstrap, { type: 'module' }); } finally { URL.revokeObjectURL(bootstrap); }
      worker.onerror = event => { updateStatus(event.message || 'Worker failed'); stop(); };
      worker.onmessage = event => {
        if (current !== ticket || disposed) return;
        const data = event.data;
        if (data.error) { updateStatus(data.error); stop(); }
        else if (data.progress !== undefined) updateStatus(`${t('Decoding', 'Декодирование')}: ${Math.round(data.progress * 100)}%`,{phase:'decoding',target:selected.name,progress:data.progress});
        else {
          try {
            cloud.setData(data); cloud.setOffset(offsets); spacing = data.spacing; applyPointSize();
            cloud.fit();
            updateStatus(`${selected.name}: ${data.shown.toLocaleString()} / ${data.count.toLocaleString()} ${t('points. Colours: ground brown, vegetation green, buildings red.', 'точек. Цвета: земля — коричневый, растительность — зелёный, здания — красный.')}`);
          } catch (error) { updateStatus(String(error)); }
          stop();
        }
      };
      updateStatus(t('Decoding points…', 'Декодирование точек…'),{phase:'decoding',target:selected.name});
      worker.postMessage({ buffer, crs: sourceCrs }, [buffer]);
    } catch (error) { if (current === ticket) { updateStatus(String(error)); stop(); } }
  };
  const loadFiles = async () => {
    const files = [...(file.files ?? [])]; if (!files.length) return;
    if (!visible) toggle.set(true);
    if (source().kind !== 'tiles') { void loadFile(files[0]); return; }
    stop(); dropStream(); restartLoading = () => { void loadFiles(); }; const current = ticket; download = new AbortController();
    updateStatus(t('Reading tile headers…', 'Чтение заголовков тайлов…'),{phase:'reading'});
    try {
      const ctx = context(), data = await localTiles(files, ctx.crs, download.signal);
      if (disposed || current !== ticket) return;
      begin(openSource({ kind: 'tiles', data }, ctx));
    } catch (e) { if (current === ticket) updateStatus(String(e)); }
  };
  file.onchange = loadFiles;
  file.hidden = true;
  const addFile = document.createElement('button'); addFile.type = 'button';
  addFile.textContent = t('Add LAS/LAZ file', 'Добавить LAS/LAZ-файл');
  addFile.onclick = () => file.click();
  const fileActions = document.createElement('div'); fileActions.className = 'panel-actions'; fileActions.append(addFile, file); body.append(fileActions);
  const urlRow = document.createElement('label'); urlRow.className = 'server-line';
  const urlInput = document.createElement('input'); urlInput.type = 'url'; urlInput.placeholder = 'https://…/cloud.copc.laz'; urlInput.value = url; urlInput.setAttribute('aria-label', 'COPC URL');
  urlRow.append('COPC URL', urlInput); body.append(urlRow);
  const memoryRow = document.createElement('label'); memoryRow.className = 'server-line';
  const memoryInput = document.createElement('input'); memoryInput.type = 'number'; memoryInput.min = '64'; memoryInput.max = '512'; memoryInput.step = '32'; memoryInput.value = String(memory); memoryInput.setAttribute('aria-label', 'COPC memory (MiB)');
  memoryInput.onchange = () => { if (!Number.isFinite(memoryInput.valueAsNumber)) return; memory = Math.max(64, Math.min(512, memoryInput.valueAsNumber)); memoryInput.value = String(memory); stream?.setBudget(memory); };
  memoryRow.append(t('Cloud memory (MiB)', 'Память облака (МиБ)'), memoryInput); advanced.append(memoryRow);
  const remoteActions = document.createElement('div'); remoteActions.className = 'panel-actions';
  const loadUrl = document.createElement('button'); loadUrl.textContent = t('Open COPC URL', 'Открыть COPC по URL');
  const openUrl = () => {
    url = urlInput.value.trim(); if (!url) return;
    if (!visible) toggle.set(true);
    try { const ctx = context(); stop(); dropStream(); restartLoading = openUrl; begin(openSource({ kind: 'copc', url }, ctx)); } catch (e) { updateStatus(String(e)); }
  };
  loadUrl.onclick = openUrl;
  remoteActions.append(loadUrl); sourceRow.after(urlRow, remoteActions);
  const remoteHint = document.createElement('p'); remoteHint.className = 'hint panel-note'; remoteHint.textContent = t('COPC requires HTTP Range and CORS. CRS is read from the file; the selected CRS is a fallback. The memory budget estimates cloud buffers and decoder reserve, excluding the map. Detailed points load as you zoom in.', 'COPC требует HTTP Range и CORS. Система координат берётся из файла, выбранная выше — запасной вариант. Бюджет оценивает буферы облака и резерв декодера, без памяти карты. При приближении загружаются более детальные уровни.'); info.append(remoteHint);
  const indexRow = document.createElement('label'); indexRow.className = 'server-line';
  const indexInput = document.createElement('input'); indexInput.type = 'url'; indexInput.value = indexUrl; indexInput.placeholder = 'https://…/tiles.json'; indexInput.setAttribute('aria-label', t('Tile index URL', 'URL индекса тайлов'));
  indexRow.append(t('Tile index URL', 'URL индекса тайлов'), indexInput); body.append(indexRow);
  const indexActions = document.createElement('div'); indexActions.className = 'panel-actions';
  const openIndex = document.createElement('button'); openIndex.textContent = t('Open tile index', 'Открыть индекс тайлов'); indexActions.append(openIndex); body.append(indexActions);
  const loadIndex = async () => {
    indexUrl = indexInput.value.trim(); if (!indexUrl) return;
    if (!visible) toggle.set(true);
    stop(); dropStream(); restartLoading = () => { void loadIndex(); }; const current = ticket; download = new AbortController();
    updateStatus(t('Reading tile index…', 'Чтение индекса тайлов…'),{phase:'loading'});
    try {
      const ctx = context(), data = await loadTileIndex(indexUrl, ctx.crs, download.signal);
      if (disposed || current !== ticket) return;
      loadedAttribution = data.attribution;
      if (loadedAttribution) sourceInfo.textContent = loadedAttribution;
      begin(openSource({ kind: 'tiles', data }, ctx));
    } catch (e) { if (current === ticket) updateStatus(String(e)); }
  };
  openIndex.onclick = loadIndex;
  const startAutomatic = () => {
    const entry = source(); if (!entry.automaticIndex) return;
    try { const ctx = context(); stop(); dropStream(); restartLoading = startAutomatic; begin(openSource({kind:'copc-grid',indexUrl:new URL(entry.automaticIndex,moduleBase).href},ctx)); } catch (e) { updateStatus(String(e)); }
  };
  const refreshSource = () => {
    sourceSelect.value = sourceId;
    const entry = source(); file.multiple = entry.kind === 'tiles'; fileActions.hidden = entry.kind === 'copc' || !!entry.automaticIndex;
    urlRow.hidden = remoteActions.hidden = remoteHint.hidden = entry.kind !== 'copc';
    indexRow.hidden = indexActions.hidden = entry.kind !== 'tiles' || !!entry.automaticIndex;
    sampleActions.hidden = attribution.hidden = entry.kind !== 'file';
    memoryRow.hidden = entry.kind === 'file'; sourceInfo.replaceChildren();
    sourceDescription.textContent = entry.description ? t(...entry.description) : entry.kind === 'copc' ? t('Enter a COPC URL and click Open COPC URL.', 'Укажите URL COPC и нажмите «Открыть COPC по URL».') : '';
    sourceDescription.hidden = !sourceDescription.textContent;
    if (entry.attribution) sourceInfo.append(entry.attribution + ' ');
    if (entry.homepage) { const link = document.createElement('a'); link.href = entry.homepage; link.textContent = t('Source portal', 'Портал источника'); link.target = '_blank'; link.rel = 'noopener noreferrer'; sourceInfo.append(link); }
    if (loadedAttribution && loadedAttribution !== entry.attribution) sourceInfo.append(' ' + t('Loaded data: ', 'Загруженные данные: ') + loadedAttribution);
    sourceInfo.hidden = !sourceInfo.textContent;
    if (!stream && !worker && !download) updateStatus(entry.kind === 'tiles'
      ? entry.automaticIndex ? t('Loading the visible area automatically.', 'Автоматическая загрузка видимой области.') : t('Waiting for tiles. Choose downloaded LAS/LAZ files or enter a tile-index URL. Selecting this profile does not start an automatic download.', 'Ожидание тайлов. Выберите скачанные LAS/LAZ-файлы или укажите URL индекса. Выбор этого профиля не запускает автоматическую загрузку.')
      : entry.kind === 'copc' ? t('COPC: ready to open URL.', 'COPC: готов к открытию URL.')
      : t('Choose a LAS/LAZ file or open the Lamlash sample.', 'Выберите LAS/LAZ-файл или откройте пример Lamlash.'));
    customRow.hidden = crs !== 'custom';
  };
  sourceSelect.onchange = () => { stop(); dropStream(); cloud.clear(); sourceId = sourceSelect.value; persist(); const entry = source(); if (entry.crs) select.value = crs = entry.crs; if (entry.indexUrl) indexInput.value = indexUrl = entry.indexUrl; file.value = ''; refreshSource(); if (entry.automaticIndex) startAutomatic(); };
  const sample = document.createElement('button');
  sample.textContent = t('Open Lamlash Sample', 'Открыть пример Lamlash');
  const loadSample = async () => {
    if (!visible) toggle.set(true);
    stop(); dropStream(); restartLoading = () => { void loadSample(); }; const current = ticket;
    download = new AbortController();
    updateStatus(t('Downloading Lamlash…', 'Загрузка Lamlash…'),{phase:'loading',target:'Lamlash'});
    try {
      const response = await fetch(new URL('samples/lamlash-st-georges.laz', moduleBase), { signal: download.signal });
      if (!response.ok) throw new Error(`Lamlash: HTTP ${response.status}`);
      const blob = await response.blob();
      if (disposed || ticket !== current) return;
      select.value = crs = 'EPSG:27700'; sourceId = 'local'; persist(); refreshSource();
      await loadFile(new File([blob], 'lamlash-st-georges.laz'));
    } catch (error) { if (ticket === current) { updateStatus(String(error)); stop(); } }
  };
  sample.onclick = loadSample;
  const sampleActions = document.createElement('div'); sampleActions.className = 'panel-actions'; sampleActions.append(sample); body.append(sampleActions);
  const credit = document.createElement('a');
  credit.textContent = 'Lamlash: © Crown copyright Scottish Government, OGL v3.0';
  credit.href = 'https://registry.opendata.aws/scottish-lidar/'; credit.target = '_blank'; credit.rel = 'noopener noreferrer';
  const attribution = document.createElement('p'); attribution.className = 'hint panel-note'; attribution.append(credit); body.append(attribution);
  const addNumber = (label: string, value: number, step: number, change: (n: number) => void) => {
    const row = document.createElement('label'), input = document.createElement('input');
    row.className = 'server-line'; row.textContent = label + ' '; input.type = 'number'; input.step = String(step); input.value = String(value);
    input.oninput = () => { if (Number.isFinite(input.valueAsNumber)) change(input.valueAsNumber); }; row.append(input); body.append(row); return { row, input };
  };
  const modeRow = document.createElement('label'); modeRow.className = 'server-line';
  const sizingMode = document.createElement('select'); sizingMode.setAttribute('aria-label', t('Point size mode', 'Режим размера точек'));
  for (const [value, label] of [['auto', t('Automatic', 'Автоматически')], ['pixels', t('Pixels', 'В пикселях')]]) {
    const option = document.createElement('option'); option.value = value; option.textContent = label; sizingMode.append(option);
  }
  sizingMode.value = automatic ? 'auto' : 'pixels';
  modeRow.append(t('Point size', 'Размер точек'), sizingMode); body.append(modeRow);
  const manualSize = addNumber(t('Point size (px)', 'Размер точек (пкс)'), size, 1, n => { size = Math.max(1, Math.min(20, n)); applyPointSize(); });
  manualSize.input.min = '1'; manualSize.input.max = '20'; manualSize.row.hidden = automatic;
  sizingMode.onchange = () => { automatic = sizingMode.value === 'auto'; manualSize.row.hidden = automatic; applyPointSize(); };
  body.append(advanced, info);
  const buttons = document.createElement('div'); buttons.className = 'panel-actions'; body.append(buttons);
  const button = (label: string, click: () => void) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = click; buttons.append(b); return b; };
  button(t('Show extent', 'Показать область'), () => stream ? stream.fit() : cloud.fit());
  pauseButton = button(t('Cancel loading', 'Отменить загрузку'), () => {
    if (paused) {
      setPaused(false);
      updateStatus(t('Resuming loading…', 'Продолжение загрузки…'), { phase: 'loading' });
      if (stream) stream.resume(); else restartLoading?.();
    } else {
      const canResume = !!stream || !!restartLoading;
      stop(); stream?.pause(); setPaused(canResume);
      updateStatus(t('Loading cancelled.', 'Загрузка отменена.'));
    }
  });
  button(t('Clear', 'Убрать точки'), () => { const restart = restartLoading; stop(); dropStream(); cloud.clear(); restartLoading = restart; setPaused(!!restart, true); updateStatus(t('Cloud removed.', 'Облако удалено.')); });
  refreshSource();

  if (preferences.enabled) toggle.set(true);
  return () => { disposed = true; coverageAbort.abort(); indicator.clear(); stop(); dropStream(); };
}
