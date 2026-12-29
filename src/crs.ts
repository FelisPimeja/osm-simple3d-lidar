import proj4 from 'proj4';
export interface CoordinateSystem { id: string; name: string; definition?: string; note?: string }
/** Add definitions here once: UI, file decoding and streaming use the same registry. */
export const coordinateSystems: readonly CoordinateSystem[] = [
  { id: 'EPSG:27700', name: 'British National Grid — EPSG:27700 (Lamlash)', definition: '+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +towgs84=446.448,-125.157,542.060,0.1502,0.2470,0.8421,-20.4894 +units=m +no_defs', note: 'Approximate Helmert transform; no OSTN15/OSGM15 grids.' },
  { id: 'EPSG:3794', name: 'Slovenia D96/TM — EPSG:3794', definition: '+proj=tmerc +lat_0=0 +lon_0=15 +k=0.9999 +x_0=500000 +y_0=-5000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs', note: 'ETRS89-SVN to WGS84 is approximate; vertical datum unchanged.' },
  { id: 'EPSG:32617', name: 'WGS84 / UTM zone 17N — EPSG:32617', definition: '+proj=utm +zone=17 +datum=WGS84 +units=m +no_defs', note: 'Source heights retained; vertical datum unchanged.' },
  { id: 'EPSG:4326', name: 'WGS84 — EPSG:4326' },
  { id: 'EPSG:3857', name: 'Web Mercator — EPSG:3857' },
];
for (const system of coordinateSystems) if (system.definition) proj4.defs(system.id, system.definition);
/** Resolve before posting to a Worker; custom definitions do not rely on shared globals. */
export function resolveCrs(value: string): string {
  const input = value.trim();
  if (!input || input.length > 65536) throw new Error('Invalid coordinate system definition');
  const system = coordinateSystems.find(c => c.id.toUpperCase() === input.toUpperCase());
  const definition = system?.definition ?? system?.id ?? input;
  try { proj4(definition, 'EPSG:4326'); } catch { throw new Error(`Unknown coordinate system: use a listed CRS or a PROJ/WKT definition`); }
  return definition;
}

/** Horizontal projection and declared height units; vertical datums are not transformed. */
export function createProjection(value: string) {
  const definition = resolveCrs(value), convert = proj4(definition, 'EPSG:4326'), parsed = new proj4.Proj(definition);
  const vertical = /(?:VERT_CS|VERTCRS|VERTICALCRS)\s*\[[\s\S]*?(?:LENGTHUNIT|UNIT)\s*\[\s*"[^"]+"\s*,\s*([\d.e+-]+)/i.exec(definition);
  const zScale = vertical ? Number(vertical[1]) : (parsed as unknown as { to_meter?: number }).to_meter ?? 1;
  if (!Number.isFinite(zScale) || zScale <= 0) throw new Error('Unsupported height units');
  return { convert, zScale };
}
