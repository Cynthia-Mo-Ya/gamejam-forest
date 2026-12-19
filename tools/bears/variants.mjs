// Node 22+. Install once from repository root:
//   npm install --prefix .work/bears/variants-deps --no-save --no-package-lock sharp@0.35.6
// Then: node tools/bears/variants.mjs input.glb output_directory [--jpeg] [--size=1024] [--allow-static]
// No scene re-export or weight resampling. Without --jpeg or --size the
// ranger is an exact copy, the other coats use lossless PNG at native size.
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {deepStrictEqual,ok} from 'node:assert';
import {coats,shadeCoat} from '../../play/bear-palette.mjs';

const [src,dest,...options]=process.argv.slice(2);
if (!src || !dest || options.some(x=>!['--jpeg','--allow-static'].includes(x) && !/^--size=[1-9]\d*$/.test(x))) {
  throw Error('Usage: node tools/bears/variants.mjs input.glb outdir [--jpeg] [--size=1024] [--allow-static]');
}
const size=Number(options.find(x=>x.startsWith('--size='))?.slice(7) ?? 0);
const jpeg=options.includes('--jpeg');
ok(size<=16384,'The maximum albedo resolution is 16384');
const sharp=createRequire(new URL('../../.work/bears/variants-deps/package.json',import.meta.url))('sharp');

function readGlb(raw) {
  ok(raw.toString('ascii',0,4)==='glTF' && raw.readUInt32LE(4)===2 && raw.readUInt32LE(8)===raw.length,'Invalid GLB 2.0');
  const end=20+raw.readUInt32LE(12);
  ok(raw.readUInt32LE(16)===0x4e4f534a && raw.readUInt32LE(end+4)===0x004e4942 && end+8+raw.readUInt32LE(end)===raw.length,'Expected JSON and a BIN chunk');
  const doc=JSON.parse(raw.toString('utf8',20,end));
  ok(doc.buffers.length===1 && !doc.buffers[0].uri,'Expected a single embedded binary buffer');
  const data=raw.subarray(end+8,end+8+doc.buffers[0].byteLength);
  ok(data.length===doc.buffers[0].byteLength,'Truncated binary payload');
  return {doc,data};
}
function writeGlb(doc,bin) {
  const json=Buffer.from(JSON.stringify(doc));
  const padded=n=>n+(4-n%4)%4;
  const start=20+padded(json.length);
  const raw=Buffer.alloc(start+8+padded(bin.length));
  raw.write('glTF');raw.writeUInt32LE(2,4);raw.writeUInt32LE(raw.length,8);
  raw.writeUInt32LE(padded(json.length),12);raw.write('JSON',16);
  json.copy(raw,20);raw.fill(32,20+json.length,start);
  raw.writeUInt32LE(padded(bin.length),start);raw.writeUInt32LE(0x004e4942,start+4);
  bin.copy(raw,start+8);
  return raw;
}
function view(file,i) {
  const {byteOffset=0, byteLength}=file.doc.bufferViews[i];
  return file.data.subarray(byteOffset,byteOffset+byteLength);
}

const original=readFileSync(src);
const file=readGlb(original);
const {doc,data}=file;
const allowStatic=options.includes('--allow-static');
if (!allowStatic) {
  ok(doc.skins?.some(s=>s.joints?.length) && doc.nodes.some(n=>n.mesh!=null&&n.skin!=null),'Missing skinned bear. Use --allow-static for a preliminary mesh.');
  ok(doc.animations?.some(a=>a.channels.length),'Missing animation clips. Use --allow-static to test the palette only.');
}
const mats=doc.materials ?? [];
const sources=new Set();
for (const mat of mats) {
  const idx=mat.pbrMetallicRoughness?.baseColorTexture?.index;
  if (idx==null) continue;
  const texture=doc.textures[idx];
  ok(texture?.source!=null && !texture.extensions,'Expected a core PNG/JPEG base-color texture');
  ok(!jpeg || !mat.alphaMode || mat.alphaMode==='OPAQUE','JPEG cannot retain a non-opaque material mask');
  sources.add(texture.source);
}
ok(sources.size,'No base-color texture found in model materials');
ok(!doc.bufferViews.some(v=>v.extensions?.EXT_meshopt_compression),'Bake coats before meshopt compression');
const patches=[];
for (const idx of sources) {
  const image=doc.images[idx];
  ok(image.bufferView!=null && ['image/png','image/jpeg'].includes(image.mimeType),'Expected PNG/JPEG embedded in GLB');
  const {byteOffset=0,byteLength}=doc.bufferViews[image.bufferView];
  ok(!doc.bufferViews.some((x,i)=>i!==image.bufferView && (x.byteOffset||0)<byteOffset+byteLength && (x.byteOffset||0)+x.byteLength>byteOffset),'Overlapping texture views');
  ok(!doc.accessors.some(a=>a.bufferView===image.bufferView),'Texture and geometry must use different buffer views');
  const texture=sharp(view(file,image.bufferView)).toColourspace('srgb');
  if(jpeg) texture.removeAlpha();
  if(size) texture.resize({width:size,height:size,fit:'inside',withoutEnlargement:true});
  const decoded=await texture.raw().toBuffer({resolveWithObject:true});
  const {width,height,channels}=decoded.info;
  ok(channels===3||channels===4,'Expected RGB(A) texture');
  patches.push({idx,offset:byteOffset,length:byteLength,raw:{width,height,channels},pixels:decoded.data});
}
patches.sort((a,b)=>a.offset-b.offset);

async function variant(kind) {
  const next=structuredClone(doc);
  const chunks=[];
  let cursor=0,changed=0;
  for (const patch of patches) {
    const {idx,offset,length,raw,pixels}=patch;
    const pix=Buffer.from(pixels);
    changed+=shadeCoat(pix,raw.channels,kind);
    const enc=sharp(pix,{raw});
    const bytes=await (jpeg ? enc.jpeg({quality:92,chromaSubsampling:'4:4:4'}) : enc.png({compressionLevel:6})).toBuffer();
    // Preserve the modulo of all offsets after the patch, even for non-aligned JPEGs.
    const pad=((length-bytes.length)%4+4)%4;
    const delta=bytes.length+pad-length;
    chunks.push(data.subarray(cursor,offset),bytes,Buffer.alloc(pad));
    cursor=offset+length;
    const im=next.images[idx];
    im.mimeType=jpeg?'image/jpeg':'image/png';
    if(im.name) im.name=im.name.replace(/\.(?:png|jpe?g)$/i,jpeg?'.jpg':'.png');
    next.bufferViews[im.bufferView].byteLength=bytes.length;
    for(let i=0;i<next.bufferViews.length;i++){
      if ((doc.bufferViews[i].byteOffset??0)>=cursor) next.bufferViews[i].byteOffset+=delta;
    }
  }
  ok(kind==='ranger' || changed>0,'No auburn coat found. Check the input model and color space.');
  chunks.push(data.subarray(cursor));
  const result=Buffer.concat(chunks);
  next.buffers[0].byteLength=result.length;
  const bytes=writeGlb(next,result);
  // Decode the final file independently. Every non-albedo view (including
  // normals, rig, animations, vertex and weight arrays) must be byte-identical.
  const check=readGlb(bytes);
  for(const key of ['nodes','skins','animations','materials','meshes','accessors','textures','samplers']) {
    deepStrictEqual(check.doc[key],doc[key]);
  }
  for(let i=0;i<doc.bufferViews.length;i++) {
    if(!patches.some(p=>doc.images[p.idx].bufferView===i)) ok(view(file,i).equals(view(check,i)),'Changed non-texture view '+i);
  }
  for (const idx of sources) {
    const {bufferView}=doc.images[idx];
    const {width,height,format}=await sharp(view(check,bufferView)).metadata();
    ok(format===(jpeg?'jpeg':'png'),'Unexpected albedo codec');
    const patch=patches.find(p=>p.idx===idx);
    ok(width===patch.raw.width&&height===patch.raw.height,'Unexpected texture size change');
  }
  return bytes;
}
const paths=Object.keys(coats).map(kind=>resolve(dest,kind+'.glb'));
ok(!paths.slice(jpeg||size?0:1).includes(resolve(src)),'Use a different output directory to preserve the source model');
mkdirSync(dest,{recursive:true});
for (const [kind,{name}] of Object.entries(coats)) {
  const path=join(dest,kind+'.glb');
  const bytes=kind==='ranger'&&!jpeg&&!size?original:await variant(kind);
  if(resolve(path)!==resolve(src)) writeFileSync(path,bytes);
  console.log(name,path,bytes.length,'bytes');
}
console.log('Verified',doc.skins?.length||0,'skins,',doc.animations?.length||0,'clips,',patches.map(p=>p.raw.width+'x'+p.raw.height).join(', '),'albedo');
