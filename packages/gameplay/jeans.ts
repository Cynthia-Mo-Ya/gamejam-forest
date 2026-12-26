import garments from '../../content/jeans.json' with {type:'json'};
import {check,series,positive,label} from './content-check.ts';

export function readGarments(items:typeof garments){
  const stands=new Set<number>();
  const checked=series('jeans',items,(row,field)=>{
    check(Number.isInteger(row.id)&&row.id>=2&&row.id<=4,field+'.id');
    check(label(row.detail)&&label(row.skill)&&label(row.touch),field+'.detail/skill/touch');
    check(positive(row.range)&&Number.isFinite(row.stand)&&!stands.has(row.stand),field+'.range/stand');
    stands.add(row.stand);
  });
  check(checked.length===3,'jeans.stands');
  return checked;
}

// Move numbers are keyboard slots. Display order is independent of the
// model ID, and the base costume always has its unpurchased spring move.
const items=readGarments(garments);
export const jeans=items.map<[string,string,number,number]>(
  ({name,detail,price,id})=>[name,detail,price,id]
);
export const moves=[null,{name:'后弹顶开',touch:'顶开',garment:'开局自带'}];
export const repelRange=[0,3.1];
export const jeanStands=items.map(item=>item.stand);
for(const item of items){
  moves[item.id]={name:item.skill,touch:item.touch,garment:item.name};
  repelRange[item.id]=item.range;
}
export const repelMode=(id:number)=>moves[id]?id:1;
export function moveLevel(s:{jeans:number;owned?:{I?:(number|string)[]}}){
  let level=repelMode(s.jeans);
  for(const id of s.owned?.I??[])if(typeof id==='number'&&moves[id]&&id>level)level=id;
  return level;
}
