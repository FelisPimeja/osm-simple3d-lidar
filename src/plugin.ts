import { CopcStream } from './copc-stream';
import type { PluginView, PluginApi, PluginPanel } from './editor-api';
import { MAX_BYTES } from './limits';

/** Deliberately small, view-only prototype. No editing or automatic alignment. */
export function activate(api: PluginApi) {
  const ru = api.lang === 'ru', t = (en: string, ruText: string) => ru ? ruText : en;
  if (!api.addPointCloudOverlay || !api.addOverlayToggle || !api.createOffsetSettings || !api.onTerrainChange) throw new Error('This plugin requires point-cloud overlay support');
  const cloud = api.addPointCloudOverlay();
  const moduleBase = new URL('.', import.meta.url);
  let panel: PluginPanel | undefined, worker: Worker | undefined, disposed = false, ticket = 0;
  let download: AbortController | undefined;
  let statusText = t('Open a small LAS/LAZ file (up to 64 MiB).', 'Откройте небольшой LAS/LAZ-файл (до 64 МиБ).');
  let status: HTMLElement | undefined;
  let offsets: [number, number, number] = [0, 0, 0], size = 2, crs = 'EPSG:27700';
  let automatic = true, spacing = 0.15;
  let stream: CopcStream | undefined, view: PluginView | undefined, url = '', memory = 128;
  if (!api.onViewChange || !cloud.setChunk) throw new Error('COPC support requires an updated editor. Reload the editor.');
  api.onViewChange(v => { view = v; stream?.setView(v, offsets); });
  const dropStream = () => { stream?.dispose(); stream = undefined; };
  const applyPointSize = () => cloud.setPointSize(automatic ? { mode: 'adaptive', diameter: spacing * 2, minPixels: 2, maxPixels: 16 } : size);
  applyPointSize();
  const updateStatus = (text: string) => { statusText = text; if (status) status.textContent = text; };
  const stop = () => { ticket++; worker?.terminate(); worker = undefined; download?.abort(); download = undefined; };
  const settings = api.createOffsetSettings({
    vertical: true,
    getOffset: () => ({ east: offsets[0], north: offsets[1], up: offsets[2] }),
    onChange: o => { offsets = [o.east, o.north, o.up ?? 0]; cloud.setOffset(offsets); if (view) stream?.setView(view, offsets); },
  });
  let terrainPrompt: HTMLElement | undefined;
  api.onTerrainChange(() => { if (terrainPrompt) terrainPrompt.hidden = api.isTerrainEnabled(); });
  const toggle = api.addOverlayToggle('lidar', t('LiDAR points (prototype)', 'Точки LiDAR (прототип)'), t('Open LAS/LAZ and adjust its position', 'Открыть LAS/LAZ и настроить положение'), on => {
    cloud.setVisible(on);
    if (!on) { stream?.pause(); panel?.close(); return; }
    stream?.resume();
    if (panel) return;
    panel = api.openPanel(t('LiDAR points', 'Точки LiDAR'), { dock: 'right' });
    const body = panel.body;
    terrainPrompt = document.createElement('div');
    terrainPrompt.hidden = api.isTerrainEnabled();
    const terrainHint = document.createElement('p'); terrainHint.className = 'hint panel-note';
    terrainHint.textContent = t('Enable 3D terrain to compare the point cloud with ground elevations.', 'Включите 3D-рельеф, чтобы сопоставить облако точек с высотами местности.');
    const terrainActions = document.createElement('div'); terrainActions.className = 'panel-actions';
    const enableTerrain = document.createElement('button'); enableTerrain.type = 'button';
    enableTerrain.textContent = t('Enable 3D terrain', 'Включить 3D-рельеф');
    enableTerrain.onclick = () => api.setTerrainEnabled(true);
    terrainActions.append(enableTerrain); terrainPrompt.append(terrainHint, terrainActions); body.append(terrainPrompt);
    const note = document.createElement('p'); note.className = 'hint panel-note';
    note.textContent = t('Select the file CRS explicitly. British National Grid uses an approximate datum transform; height datum is unchanged. Set Z manually to match the scene (ground is zero without terrain).', 'Выберите систему координат файла. British National Grid: приближённое преобразование без сеток поправок. Система высот сохраняется. Смещением Z совместите облако со сценой (без рельефа земля на нуле).');
    body.append(note);
    const select = document.createElement('select');
    for (const [value, label] of [['EPSG:27700', 'British National Grid — EPSG:27700 (Lamlash)'], ['EPSG:4326', 'WGS84 — EPSG:4326'], ['EPSG:3857', 'Web Mercator — EPSG:3857']]) {
      const option = document.createElement('option'); option.value = value; option.textContent = label; select.append(option);
    }
    select.setAttribute('aria-label', t('File coordinate system', 'Система координат файла'));
    select.value = crs; select.onchange = () => { crs = select.value; };
    const crsRow = document.createElement('label'); crsRow.className = 'server-line'; crsRow.append(t('Coordinates', 'Координаты'), select); body.append(crsRow);
    const file = document.createElement('input'); file.type = 'file'; file.accept = '.las,.laz'; file.setAttribute('aria-label', t('LAS/LAZ file', 'Файл LAS/LAZ'));
    const loadFile = async (selected: File) => {
      stop(); dropStream(); const current = ticket;
      if (selected.size > MAX_BYTES) { updateStatus(t('File exceeds 64 MiB.', 'Файл превышает 64 МиБ.')); return; }
      updateStatus(t('Reading file…', 'Чтение файла…'));
      try {
        const sourceCrs = crs, buffer = await selected.arrayBuffer();
        if (disposed || current !== ticket) return;
        // Worker constructors require a same-origin URL. A local blob imports our remote ES module.
        const bootstrap = URL.createObjectURL(new Blob([`import ${JSON.stringify(new URL('worker.js', moduleBase).href)};`], { type: 'text/javascript' }));
        try { worker = new Worker(bootstrap, { type: 'module' }); } finally { URL.revokeObjectURL(bootstrap); }
        worker.onerror = event => { updateStatus(event.message || 'Worker failed'); stop(); };
        worker.onmessage = event => {
          if (current !== ticket || disposed) return;
          const data = event.data;
          if (data.error) { updateStatus(data.error); stop(); }
          else if (data.progress !== undefined) updateStatus(`${t('Decoding', 'Декодирование')}: ${Math.round(data.progress * 100)}%`);
          else {
            try {
              cloud.setData(data); cloud.setOffset(offsets); spacing = data.spacing; applyPointSize();
              cloud.fit();
              updateStatus(`${selected.name}: ${data.shown.toLocaleString()} / ${data.count.toLocaleString()} ${t('points. Colours: ground brown, vegetation green, buildings red.', 'точек. Цвета: земля — коричневый, растительность — зелёный, здания — красный.')}`);
            } catch (error) { updateStatus(String(error)); }
            stop();
          }
        };
        worker.postMessage({ buffer, crs: sourceCrs }, [buffer]);
      } catch (error) { if (current === ticket) { updateStatus(String(error)); stop(); } }
    };
    file.onchange = () => { const selected = file.files?.[0]; if (selected) void loadFile(selected); };
    body.append(file);
    const urlRow = document.createElement('label'); urlRow.className = 'server-line';
    const urlInput = document.createElement('input'); urlInput.type = 'url'; urlInput.placeholder = 'https://…/cloud.copc.laz'; urlInput.value = url; urlInput.setAttribute('aria-label', 'COPC URL');
    urlRow.append('COPC URL', urlInput); body.append(urlRow);
    const memoryRow = document.createElement('label'); memoryRow.className = 'server-line';
    const memoryInput = document.createElement('input'); memoryInput.type = 'number'; memoryInput.min = '64'; memoryInput.max = '512'; memoryInput.step = '32'; memoryInput.value = String(memory); memoryInput.setAttribute('aria-label', 'COPC memory (MiB)');
    memoryInput.onchange = () => { if (!Number.isFinite(memoryInput.valueAsNumber)) return; memory = Math.max(64, Math.min(512, memoryInput.valueAsNumber)); memoryInput.value = String(memory); stream?.setBudget(memory); };
    memoryRow.append(t('Cloud memory (MiB)', 'Память облака (МиБ)'), memoryInput); body.append(memoryRow);
    const remoteActions = document.createElement('div'); remoteActions.className = 'panel-actions';
    const loadUrl = document.createElement('button'); loadUrl.textContent = t('Open COPC URL', 'Открыть COPC по URL');
    loadUrl.onclick = () => {
      url = urlInput.value.trim(); if (!url) return;
      stop(); dropStream();
      stream = new CopcStream(url, crs, cloud, new URL('worker.js', moduleBase), (text, nextSpacing) => { updateStatus(text); if (nextSpacing && nextSpacing > 0) { spacing = nextSpacing; applyPointSize(); } }, memory);
      if (view) stream.setView(view, offsets);
      void stream.start();
    };
    remoteActions.append(loadUrl); body.append(remoteActions);
    const remoteHint = document.createElement('p'); remoteHint.className = 'hint panel-note'; remoteHint.textContent = t('COPC requires HTTP Range and CORS. CRS is read from the file; the selected CRS is a fallback. The memory budget estimates cloud buffers and decoder reserve, excluding the map. Detailed points load as you zoom in.', 'COPC требует HTTP Range и CORS. Система координат берётся из файла, выбранная выше — запасной вариант. Бюджет оценивает буферы облака и резерв декодера, без памяти карты. При приближении загружаются более детальные уровни.'); body.append(remoteHint);
    const sample = document.createElement('button');
    sample.textContent = t('Open Lamlash sample (3.7 MiB)', 'Открыть пример Lamlash (3,7 МиБ)');
    sample.onclick = async () => {
      stop(); dropStream(); const current = ticket;
      download = new AbortController();
      updateStatus(t('Downloading Lamlash…', 'Загрузка Lamlash…'));
      try {
        const response = await fetch(new URL('samples/lamlash-st-georges.laz', moduleBase), { signal: download.signal });
        if (!response.ok) throw new Error(`Lamlash: HTTP ${response.status}`);
        const blob = await response.blob();
        if (disposed || ticket !== current) return;
        select.value = crs = 'EPSG:27700';
        await loadFile(new File([blob], 'lamlash-st-georges.laz'));
      } catch (error) { if (ticket === current) { updateStatus(String(error)); stop(); } }
    };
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
    const buttons = document.createElement('div'); buttons.className = 'panel-actions'; body.append(buttons);
    const button = (label: string, click: () => void) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = click; buttons.append(b); };
    button(t('Show extent', 'Показать область'), () => stream ? stream.fit() : cloud.fit());
    button(t('Cancel loading', 'Отменить загрузку'), () => { stop(); stream?.pause(); updateStatus(t('Loading cancelled.', 'Загрузка отменена.')); });
    button(t('Clear', 'Убрать точки'), () => { stop(); dropStream(); cloud.clear(); updateStatus(t('Cloud removed.', 'Облако удалено.')); });
    status = document.createElement('p'); status.className = 'hint panel-note'; status.setAttribute('role', 'status'); status.textContent = statusText; body.append(status);
    panel.onClose(() => { panel = undefined; status = undefined; terrainPrompt = undefined; stop(); toggle.set(false); });
  }, settings);
  return () => { disposed = true; stop(); dropStream(); panel?.close(); };
}
