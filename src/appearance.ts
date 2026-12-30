import type { PluginApi } from './editor-api';
import type { Preferences } from './preferences';

/** Appearance is per layer; all colour/range changes reuse the existing point buffers. */
export function appearanceSettings(cloud: ReturnType<PluginApi['addPointCloudOverlay']>, preferences: Preferences, ru: boolean, persist: () => void) {
  const t = (en: string, text: string) => ru ? text : en;
  const el = document.createElement('div'); el.className = 'panel-form';
  const supported = !!cloud.setAppearance && !!cloud.getHeightRange;
  const modeRow = document.createElement('label'); modeRow.className = 'server-line';
  const mode = document.createElement('select'); mode.setAttribute('aria-label', t('LiDAR colouring', 'Раскраска LiDAR'));
  for (const [value, label] of [['classification', t('Classification', 'По классам')], ['height', t('Elevation Z — Viridis', 'Высота Z — Viridis')]]) {
    const option = document.createElement('option'); option.value = value; option.textContent = label; mode.append(option);
  }
  mode.value = supported ? preferences.colorMode ?? 'classification' : 'classification'; mode.disabled = !supported;
  modeRow.append(t('Colouring', 'Раскраска'), mode); el.append(modeRow);
  const height = document.createElement('div');
  const fixedRow = document.createElement('label'); fixedRow.className = 'toggle';
  const fixed = document.createElement('input'); fixed.type = 'checkbox'; fixed.checked = !!preferences.heightRange;
  fixed.setAttribute('aria-label', t('Fix elevation range', 'Фиксировать диапазон высот'));
  fixedRow.append(fixed, t('Fix elevation range', 'Фиксировать диапазон высот')); height.append(fixedRow);
  const number = (label: string) => {
    const row = document.createElement('label'); row.className = 'server-line';
    const input = document.createElement('input'); input.type = 'number'; input.step = '0.1'; input.setAttribute('aria-label', label);
    row.append(label, input); height.append(row); return input;
  };
  const min = number(t('Minimum Z (m)', 'Минимум Z (м)')), max = number(t('Maximum Z (m)', 'Максимум Z (м)'));
  const legend = document.createElement('div'); legend.setAttribute('aria-hidden', 'true');
  legend.setAttribute('style', 'height:8px;border-radius:3px;background:linear-gradient(to right,#440154,#472c7a,#3b528b,#2c718e,#21918c,#27ad81,#5ec962,#aadc32,#fde725)'); height.append(legend);
  const hint = document.createElement('p'); hint.className = 'hint panel-note';
  hint.textContent = t('Source elevation plus Z offset, not height above ground. Automatic range: 2–98% of displayed loaded points. Fix the range to keep colours stable while streaming.', 'Отметка источника плюс смещение Z, не высота над землёй. Автодиапазон: 2–98% показанных загруженных точек. Фиксированный диапазон сохраняет цвета при дозагрузке.'); height.append(hint);
  el.append(height);
  const edlRow = document.createElement('label'); edlRow.className = 'toggle';
  const edl = document.createElement('input'); edl.type = 'checkbox'; edl.checked = supported && (preferences.edl ?? false); edl.disabled = !supported;
  edl.setAttribute('aria-label', 'Eye-Dome Lighting (EDL)'); edlRow.append(edl, 'Eye-Dome Lighting (EDL)'); el.append(edlRow);
  const notice = document.createElement('p'); notice.className = 'hint panel-note'; notice.hidden = supported;
  notice.textContent = t('Reload an updated editor to use elevation colouring and EDL.', 'Обновите редактор для раскраски по высоте и EDL.'); el.append(notice);
  const error = document.createElement('p'); error.className = 'hint panel-note'; error.hidden = true;
  error.textContent = t('Enter finite heights with minimum below maximum.', 'Укажите конечные высоты: минимум должен быть меньше максимума.'); el.append(error);
  const sync = () => {
    height.hidden = mode.value !== 'height'; fixed.disabled = !supported;
    min.disabled = max.disabled = !fixed.checked || !supported;
    if (!fixed.checked && mode.value === 'height') {
      const range = cloud.getHeightRange?.(); min.value = range ? range[0].toFixed(2) : ''; max.value = range ? range[1].toFixed(2) : '';
    } else if (preferences.heightRange) { min.value = String(preferences.heightRange[0]); max.value = String(preferences.heightRange[1]); }
  };
  const apply = () => { error.hidden = true; cloud.setAppearance?.({colorMode: preferences.colorMode ?? 'classification', heightRange: preferences.heightRange, edl: preferences.edl ?? false}); sync(); };
  mode.onchange = () => { preferences.colorMode = mode.value as 'classification' | 'height'; persist(); apply(); };
  fixed.onchange = () => {
    preferences.heightRange = fixed.checked ? cloud.getHeightRange?.() ?? [0, 30] : undefined;
    error.hidden = true; persist(); apply();
  };
  min.onchange = max.onchange = () => {
    const low = Number(min.value), high = Number(max.value);
    if (!min.value.trim() || !max.value.trim() || !Number.isFinite(low) || !Number.isFinite(high) || low >= high) { error.hidden = false; return; }
    error.hidden = true; preferences.heightRange = [low, high]; persist(); apply();
  };
  edl.onchange = () => { preferences.edl = edl.checked; persist(); apply(); };
  apply();
  return {el, sync, filtered: () => (preferences.colorMode ?? 'classification') !== 'classification' || !!preferences.heightRange || !!preferences.edl};
}
