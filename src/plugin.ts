import type { PluginApi, PluginPanel } from './editor-api';
import { MAX_BYTES } from './limits';

/** Deliberately small, view-only prototype. No editing or automatic alignment. */
export function activate(api: PluginApi) {
  const ru = api.lang === 'ru', t = (en: string, ruText: string) => ru ? ruText : en;
  if (!api.addPointCloudOverlay || !api.addOverlayToggle) throw new Error('This plugin requires point-cloud overlay support');
  const cloud = api.addPointCloudOverlay();
  const moduleBase = new URL('.', import.meta.url);
  let panel: PluginPanel | undefined, worker: Worker | undefined, disposed = false, ticket = 0;
  let download: AbortController | undefined;
  let statusText = t('Open a small LAS/LAZ file (up to 64 MiB).', 'Откройте небольшой LAS/LAZ-файл (до 64 МиБ).');
  let status: HTMLElement | undefined;
  let offsets: [number, number, number] = [0, 0, 0], size = 2, crs = 'EPSG:27700';
  const updateStatus = (text: string) => { statusText = text; if (status) status.textContent = text; };
  const stop = () => { ticket++; worker?.terminate(); worker = undefined; download?.abort(); download = undefined; };
  const toggle = api.addOverlayToggle('lidar', t('LiDAR points (prototype)', 'Точки LiDAR (прототип)'), t('Open LAS/LAZ and adjust its position', 'Открыть LAS/LAZ и настроить положение'), on => {
    cloud.setVisible(on);
    if (!on) { panel?.close(); return; }
    if (panel) return;
    panel = api.openPanel(t('LiDAR points — view only', 'Точки LiDAR — только просмотр'));
    const body = panel.body;
    body.style.cssText += ';padding:12px;overflow:auto;display:flex;flex-direction:column;gap:10px';
    const note = document.createElement('p');
    note.textContent = t('Select the file CRS explicitly. British National Grid uses an approximate datum transform; height datum is unchanged. Set Z manually to match the scene (ground is zero without terrain).', 'Выберите систему координат файла. British National Grid: приближённое преобразование без сеток поправок. Система высот сохраняется. Смещением Z совместите облако со сценой (без рельефа земля на нуле).');
    body.append(note);
    const select = document.createElement('select');
    for (const [value, label] of [['EPSG:27700', 'British National Grid — EPSG:27700 (Lamlash)'], ['EPSG:4326', 'WGS84 — EPSG:4326'], ['EPSG:3857', 'Web Mercator — EPSG:3857']]) {
      const option = document.createElement('option'); option.value = value; option.textContent = label; select.append(option);
    }
    select.setAttribute('aria-label', t('File coordinate system', 'Система координат файла'));
    select.value = crs; select.onchange = () => { crs = select.value; }; body.append(select);
    const file = document.createElement('input'); file.type = 'file'; file.accept = '.las,.laz'; file.setAttribute('aria-label', t('LAS/LAZ file', 'Файл LAS/LAZ'));
    const loadFile = async (selected: File) => {
      stop(); const current = ticket;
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
              cloud.setData(data); cloud.setOffset(offsets); cloud.setPointSize(size);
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
    const sample = document.createElement('button');
    sample.textContent = t('Open Lamlash sample (3.7 MiB)', 'Открыть пример Lamlash (3,7 МиБ)');
    sample.onclick = async () => {
      stop(); const current = ticket;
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
    body.append(sample);
    const credit = document.createElement('a');
    credit.textContent = 'Lamlash: © Crown copyright Scottish Government, OGL v3.0';
    credit.href = 'https://registry.opendata.aws/scottish-lidar/'; credit.target = '_blank'; credit.rel = 'noopener noreferrer'; body.append(credit);
    const addNumber = (label: string, value: number, step: number, change: (n: number) => void) => {
      const row = document.createElement('label'), input = document.createElement('input');
      row.textContent = label + ' '; input.type = 'number'; input.step = String(step); input.value = String(value); input.style.width = '100px';
      input.oninput = () => { if (Number.isFinite(input.valueAsNumber)) change(input.valueAsNumber); }; row.append(input); body.append(row);
    };
    for (const [i, label] of [t('X east (m)', 'X на восток (м)'), t('Y north (m)', 'Y на север (м)'), t('Z up (m)', 'Z вверх (м)')].entries())
      addNumber(label, offsets[i], 0.1, n => { offsets[i] = n; cloud.setOffset(offsets); });
    addNumber(t('Point size (px)', 'Размер точек (пкс)'), size, 1, n => { size = Math.max(1, Math.min(20, n)); cloud.setPointSize(size); });
    const buttons = document.createElement('div'); body.append(buttons);
    const button = (label: string, click: () => void) => { const b = document.createElement('button'); b.textContent = label; b.onclick = click; buttons.append(b); };
    button(t('Show extent', 'Показать область'), () => cloud.fit());
    button(t('Cancel loading', 'Отменить загрузку'), () => { stop(); updateStatus(t('Loading cancelled.', 'Загрузка отменена.')); });
    button(t('Clear', 'Убрать точки'), () => { stop(); cloud.clear(); updateStatus(t('Cloud removed.', 'Облако удалено.')); });
    status = document.createElement('p'); status.setAttribute('role', 'status'); status.textContent = statusText; body.append(status);
    panel.onClose(() => { panel = undefined; status = undefined; stop(); toggle.set(false); });
  });
  return () => { disposed = true; stop(); panel?.close(); };
}
