// Paths are relative to index.html. The offline build embeds this same manifest.
export const faceAssets={
  handheld:'./DoudouFace/assets/handheld.jpg',
  coin:'./DoudouFace/assets/coin.jpg',
  expressions:'./DoudouFace/assets/expressions.jpg',
  extra:'./DoudouFace/assets/expressions_extra.png',
  font:'./DoudouFace/assets/Kuaile.ttf',
  sounds:Object.fromEntries(['power','static','boot','pick','color','shuffle','turn','zoom','back','tick','confirm']
    .map(name=>[name,'./DoudouFace/audio/'+name+'.wav'])),
};

export const studioModel='./DoudouFace/assets/doudou.glb';
export const studioShaders=Object.fromEntries([
  'ui/display','ui/coin','ui/paper','ui/marquee','model/lens','model/body','model/outline','model/ink','model/nose'
].map(path=>{
  const name=path.split('/')[1];
  return [name,'./DoudouFace/'+path+(['ink','nose'].includes(name)?'.gdshaderinc':'.gdshader')];
}));
