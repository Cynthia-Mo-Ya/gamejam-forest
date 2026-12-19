// The server-free simulation owns the gifts. Scenery only reads their timers.
export const favors={
  deer:{name:"白鹿的苔绒",stat:"velvet",effect:"伐木降噪",duration:30},
  fox:{name:"赤狐的绑带",stat:"belt",effect:"护住一次颠簸",duration:1},
  hare:{name:"雪兔的风铃",stat:"fleet",effect:"脚步加快",duration:18},
  owl:{name:"林鸮的飞羽",stat:"feather",effect:"闪避恢复加快",duration:25},
};
export function createDiscoveries(layout,s,say,cue){
  s.encounters=(layout.encounters??[]).map(item=>({...item,cooldown:0}));
  s.fleet=s.velvet=s.feather=0;
  s.stamps=new Set();
  return dt=>{
    for(const stat of ["fleet","velvet","feather"])s[stat]=Math.max(0,s[stat]-dt);
    for(const p of s.encounters){
      p.cooldown=Math.max(0,p.cooldown-dt);
      if(p.cooldown||s.driving||Math.hypot(p.x-s.x,p.y-s.y)>3.6)continue;
      const gift=favors[p.kind];
      if(gift.stat==="belt"&&s.belt>=3)continue;
      s[gift.stat]=gift.stat==="belt"?s.belt+1:gift.duration;
      p.cooldown=75;
      s.stamps.add(p.kind);
      const complete=s.stamps.size===Object.keys(favors).length;
      if(complete){s.tickets++;s.stamps.clear()}
      cue(complete?"prize":"equip");
      say(gift.name+" · "+gift.effect+(complete?"　集齐四印，奖券 +1":"　足印 "+s.stamps.size+"/4"));
    }
  };
}
