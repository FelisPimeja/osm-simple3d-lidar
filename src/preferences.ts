export interface Preferences {
  enabled: boolean;
  offsets: [number, number, number];
  hiddenClasses: number[];
  sourceId: string;
}
const KEY='osm3d.lidar.preferences.v1';
export function loadPreferences(key = KEY): Preferences {
  const defaults: Preferences={enabled:false,offsets:[0,0,0],hiddenClasses:[],sourceId:'local'};
  try {
    const value=JSON.parse(localStorage.getItem(key) ?? 'null');
    if(!value || typeof value!=='object')return defaults;
    return {
      enabled:value.enabled===true,
      offsets:Array.isArray(value.offsets)&&value.offsets.length===3&&value.offsets.every((v:unknown)=>typeof v==='number'&&Number.isFinite(v)) ? value.offsets : defaults.offsets,
      hiddenClasses:Array.isArray(value.hiddenClasses) ? [...new Set<number>(value.hiddenClasses.filter((v:unknown)=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=255))] : [],
      sourceId:typeof value.sourceId==='string' ? value.sourceId : 'local',
    };
  }catch{return defaults}
}
export function savePreferences(value: Preferences, key = KEY) {
  try{localStorage.setItem(key,JSON.stringify(value))}catch{/* Keep the current session usable when browser storage is unavailable. */}
}
