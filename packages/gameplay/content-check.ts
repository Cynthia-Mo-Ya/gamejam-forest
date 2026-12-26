export function check(ok:boolean, field:string): asserts ok {
  if (!ok) throw new Error('林场配置无效 · '+field);
}
export const positive=(n:number)=>Number.isFinite(n)&&n>0;
export const label=(s:string)=>typeof s==='string'&&s.trim().length>0;

// The upgrade credit and the order of objects on the floor both follow
// display order. Model IDs are stable and need not be in that order.
export function series<T extends {name:string;id:number|string;price:number}>(
  file:string, rows:T[], validate:(row:T, field:string)=>void
) {
  check(Array.isArray(rows)&&rows.length>0,file);
  const ids=new Set<number|string>();
  let previous=0;
  for(const row of rows){
    const field=file+'.'+row.id;
    check(!ids.has(row.id),field+'.id');
    check(label(row.name),field+'.name');
    check(Number.isSafeInteger(row.price)&&row.price>previous,field+'.price');
    validate(row,field);
    previous=row.price;
    ids.add(row.id);
  }
  return rows;
}
