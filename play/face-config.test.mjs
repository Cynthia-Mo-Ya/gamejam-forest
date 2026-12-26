import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {skins,skinColor,bounds,defaults,expressionIds,shuffleFace,normalizeFace} from '../packages/gameplay/face-config.ts';
import {loadFace,saveFace} from '../packages/persistence/face.ts';

test('肤色顺序、初始造型和微调范围与表情屋工程一致',()=>{
  const source=file=>readFileSync(new URL('../DoudouFace/'+file,import.meta.url),'utf8');
  const avatar=source('model/avatar.gd'),studio=source('studio.gd');
  assert.deepEqual(expressionIds.eyes,JSON.parse(studio.match(/const EYE_IDS\s*=\s*(\[.*\])/)[1]));
  assert.deepEqual(expressionIds.mouth,JSON.parse(studio.match(/const MOUTH_IDS\s*=\s*(\[.*\])/)[1]));
  const wheel=avatar.match(/const SKINS\s*=\s*\[([^\]]+)\]/)[1];
  assert.deepEqual(skins,Array.from(wheel.matchAll(/Color\("([\da-f]{6})"\)/g),m=>'#'+m[1]));
  assert.equal(skins.length,12);
  const initial=defaults();
  for(const part of ['mouth','eyes','nose','skin']){
    assert.equal(initial[part],Number(studio.match(new RegExp('initial_'+part+':int=(\\d+)'))[1]));
  }
  const parts=JSON.parse(studio.match(/const PARTS=(\[.*\])/)[1]);
  const limits=studio.match(/const BOUNDS=(\[.*\])/)[1];
  const vectors=Array.from(limits.matchAll(/Vector3\(([^)]+)\)/g),m=>m[1].split(',').map(Number));
  assert.deepEqual(parts.map(part=>bounds[part]),vectors);
  initial.upper[0]=17;
  assert.deepEqual(initial.lower,[0,0,1]);
  assert.deepEqual(defaults().upper,[0,0,1]);
});

test('旧版带鼻子的眉眼保留原始偏移，鼻子可独立编辑，已下架的款式回到无鼻',()=>{
  for(const [eyes,nose] of [[2,3],[6,2],[9,1]]){
    const data={version:1,eyes,upper:[15,-32,1.11]};
    const face=normalizeFace(data);
    assert.equal(face.nose,nose);
    assert.deepEqual(face.nose_transform,nose===1?[0,0,1]:data.upper);
    face.nose_transform[0]=21;
    assert.equal(face.upper[0],15);
    assert.equal(normalizeFace({...data,nose:1}).nose,1);
    for(const retired of [5,6])assert.equal(normalizeFace({...data,nose:retired}).nose,1);
  }
});

test('选项和微调值限制在原图范围内，异常值不能污染后续渲染',()=>{
  const face=normalizeFace({
    version:1,mouth:-2,eyes:15,skin:13,nose:4,face:[-55,60,.4],
    upper:[NaN,10,1],lower:[-900,18,4],nose_transform:[1,2],
  });
  assert.deepEqual(face,{...defaults(),mouth:1,eyes:10,skin:12,nose:4,face:[-43,58,.7],lower:[-66,18,1.48]});
  assert.deepEqual(normalizeFace({version:2,skin:8}),defaults());
});

test('旧存档只替换第 9 款眼睛和第 9、10 款嘴，保留末款眼睛、肤色和微调',()=>{
  const face={...defaults(),skin:9,nose:4,upper:[5,-6,1.1],lower:[-3,8,.91]};
  for(const [eyes,mouth] of [[9,8],[9,10],[10,9],[9,9],[10,10],[10,8]]){
    const storage={getItem:()=>JSON.stringify({...face,eyes,mouth})};
    assert.deepEqual(loadFace(storage),{...face,eyes:eyes===9?4:eyes,mouth:mouth>=9?3:mouth});
  }
});

test('随机造型覆盖全部 288 种搭配，避开下架款并换一种肤色',()=>{
  assert.deepEqual(expressionIds.eyes,[1,2,3,4,5,6,7,8,10]);
  assert.deepEqual(expressionIds.mouth,[1,2,3,4,5,6,7,8]);
  const key=f=>[f.eyes,f.mouth,f.nose].join('/');
  const start=defaults(),seen=new Set([key(start)]);
  for(let i=0;i<287;i++){
    const face=defaults();
    shuffleFace(face,()=>(i+.5)/287);
    assert.notEqual(face.skin,start.skin);
    assert.deepEqual(normalizeFace(face),face);
    seen.add(key(face));
  }
  assert.equal(seen.size,288);
});

test('确认后 12 种肤色和全部五官可原样读回，未确认的编辑不改存档',()=>{
  const map=new Map(),storage={getItem:key=>map.get(key)??null,setItem:(key,text)=>map.set(key,text)};
  assert.deepEqual(loadFace(storage),defaults());
  for(let skin=1;skin<=skins.length;skin++){
    const data={version:1,skin,eyes:10,mouth:8,nose:4,
      face:[1,-2,1.1],upper:[-3,4,1.25],lower:[5,6,.93],nose_transform:[12,8,.7]};
    assert.equal(saveFace(data,storage),true);
    assert.deepEqual(loadFace(storage),data);
    loadFace(storage).lower[0]=-22;
    assert.deepEqual(loadFace(storage),data);
  }
  assert.equal(map.size,1);
});

test('自定义肤色只接受六位十六进制，确认保存后可重进换装和切回色块',()=>{
  let saved;
  const storage={setItem:(_,value)=>{saved=value},getItem:()=>saved};
  const face={...defaults(),skin:'#05AfDE',mouth:8};
  assert.ok(saveFace(face,storage));
  const edit=loadFace(storage);
  assert.deepEqual(edit,{...face,skin:'#05afde'});
  assert.equal(skinColor(edit),'#05afde');
  edit.skin=3;
  assert.equal(skinColor(edit),skins[2]);
  assert.equal(skinColor(loadFace(storage)),'#05afde');
  assert.ok(saveFace(edit,storage));
  assert.deepEqual(loadFace(storage),edit);
  for(const skin of ['#fff','fff000','#00abcg','#ffffff00','red','4',' #112233',null,{},['#112233']]){
    assert.equal(normalizeFace({...face,skin}).skin,defaults().skin);
  }
});

test('自定义肤色可随机到全部预设，恰好等于预设时避开同色',()=>{
  for(const [i,hex] of skins.entries()){
    const face={...defaults(),skin:'#000000'};
    shuffleFace(face,()=>(i+.5)/skins.length);
    assert.equal(face.skin,i+1);
    assert.equal(skinColor(face),hex);
    face.skin=hex;
    shuffleFace(face,()=>(i+.5)/skins.length);
    assert.notEqual(skinColor(face),hex);
  }
});

test('存储被禁用或记录损坏仍能捏脸进游戏',()=>{
  const blocked=()=>{throw Error('storage blocked')};
  const storage={getItem:blocked,setItem:blocked};
  assert.deepEqual(loadFace(storage),defaults());
  assert.equal(saveFace(defaults(),storage),false);
  assert.deepEqual(loadFace({getItem:()=>'{'}),defaults());
});
