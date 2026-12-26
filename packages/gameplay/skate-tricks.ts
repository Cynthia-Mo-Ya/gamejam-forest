// Each jump draws once. Finish a shuffled set before dealing the next one,
// and avoid a repeat at the boundary, including after picking up a log.
export const tricks=[
  {id:'kick',name:'尖翻'},
  {id:'heel',name:'双跟翻'},
  {id:'shove',name:'360° 甩板'},
  {id:'tre',name:'大乱翻'},
  {id:'dolphin',name:'海豚翻'},
  {id:'casper',name:'卡斯帕翻'},
  {id:'backflip',name:'后空翻',handsFree:true},
];

export function trickPicker(random=Math.random){
  type Trick = typeof tricks[number];
  let last: Trick | undefined, loaded: boolean | undefined;
  const bag: Trick[]=[];
  return (carrying:boolean)=>{
    if(!bag.length||carrying!==loaded){
      loaded=carrying;
      bag.length=0;
      for(const trick of tricks)if(!carrying||!trick.handsFree)bag.push(trick);
    }
    const previous=last?bag.indexOf(last):-1;
    let i=Math.floor(random()*(bag.length-(previous<0?0:1)));
    if(previous>=0&&i>=previous)i++;
    last=bag.splice(i,1)[0];
    return last;
  };
}
