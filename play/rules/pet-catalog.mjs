// Work events use seconds from the first animation frame. Keep these inline
// for file:// and older mobile browsers. The asset test checks actions.json.
export const petCatalog = [
  {id:'Woodpecker',name:'啄木鸟',price:60,note:'你抡斧子，它拿嘴加班。',
    duration:2,damage:3,surfaceZ:.635,hits:[[.5,0,.866],[.866667,0,.866],[1.466667,0,.866]]},
  {id:'Maodie',name:'耄耋',price:180,note:'猫拳上了消音器，陪你悄悄砍树。',
    duration:1.6,damage:16,surfaceZ:.590,hits:[[.733333,.023,.831]]},
  {id:'Raccoon',name:'小浣熊',price:420,note:'砍树它收尾，装车它打结。你负责夸它。',
    duration:1.8,damage:18,surfaceZ:.395,hits:[[.466667,.071,.6195],[1.116667,-.071,.6195]]},
  {id:'Naiwa',name:'奶蛙',price:960,note:'你指树，它出拳。砍完自己蹦回来。',
    duration:2,damage:40,surfaceZ:.423,hits:[[.533333,.034,.596],[1.133333,-.012,.557]]}
];
export const workers=Object.fromEntries(petCatalog.map(p=>[p.id,p]));
export const showCompanion=s=>!!s.pet&&!s.shop&&!s.driving&&!s.passenger&&!s.rideHome;
export const petScale=1.46;
export const petSize=id=>id==='Naiwa'?1:.85;
// The player-sized clearance would put the smaller raccoon's paws out of reach.
export const petRadius=id=>.28*petSize(id);
