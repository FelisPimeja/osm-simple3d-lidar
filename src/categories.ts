export const categories = [
  { name: ['Unclassified', 'Неклассифицированные'], classes: [0, 1] },
  { name: ['Ground', 'Земля'], classes: [2] },
  { name: ['Low vegetation', 'Низкая растительность'], classes: [3] },
  { name: ['Medium vegetation', 'Средняя растительность'], classes: [4] },
  { name: ['High vegetation', 'Высокая растительность'], classes: [5] },
  { name: ['Buildings', 'Здания'], classes: [6] },
  { name: ['Water', 'Вода'], classes: [9] },
  { name: ['Noise', 'Шум'], classes: [7, 18] },
  { name: ['Other classes', 'Прочие классы'], classes: Array.from({length:256},(_,i)=>i).filter(i=>![0,1,2,3,4,5,6,7,9,18].includes(i)) },
];
type Settings = { el: HTMLElement; title: string; filtered(): boolean; sync?(): void };
/** Compose category toggles with the editor's standard offset controls. */
export function categorySettings(offset: Settings, ru: boolean, change: (hidden: number[]) => void, initial: readonly number[] = []): Settings {
  const el=document.createElement('div'); el.className='basemap-imagery';
  const group=document.createElement('details');
  const heading=document.createElement('summary'); heading.textContent=ru?'Категории точек':'Point categories';
  group.append(heading);el.append(group);
  const hidden=new Set<number>(initial);
  for(const category of categories){
    const row=document.createElement('label');row.className='toggle';
    const input=document.createElement('input');input.type='checkbox';input.checked=!category.classes.every(id=>hidden.has(id));input.indeterminate=category.classes.some(id=>hidden.has(id))&&input.checked;
    input.onchange=()=>{
      input.indeterminate=false;
      for(const id of category.classes)if(input.checked)hidden.delete(id);else hidden.add(id);
      change([...hidden]);
    };
    row.append(input,category.name[ru?1:0]);group.append(row);
  }
  const shifts=document.createElement('details'), summary=document.createElement('summary');
  summary.textContent=ru?'Смещение':'Offset';shifts.append(summary,offset.el);el.append(shifts);
  return {el,title:ru?'Настройки слоя LiDAR':'LiDAR layer settings',filtered:()=>hidden.size>0||offset.filtered(),sync:()=>offset.sync?.()};
}
