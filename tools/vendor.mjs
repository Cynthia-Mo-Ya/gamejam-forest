// Keep HTTP development, Node tests and the offline bundle on one Three core.
// Output is checked in so a static file server can serve the game without npm.
import {fileURLToPath} from 'node:url';
import {readFileSync,writeFileSync} from 'node:fs';
import {build,transformSync} from 'esbuild';

const root=new URL('../node_modules/three/',import.meta.url);
const read=path=>readFileSync(new URL(path,root),'utf8');
const check=process.argv.includes('--check');
function emit(name,code){
  const dest=new URL('../play/vendor/'+name,import.meta.url);
  if(check){
    if(!readFileSync(dest).equals(Buffer.from(code)))throw Error('Run npm run vendor to update '+name);
  }else writeFileSync(dest,code);
}
// Some Android drivers reject wide 2D arrays even when ordinary textures
// of that width work. Pack morph texels into balanced rows on both r187
// paths. The shaders already address each texel by its linear index.
function packMorphTargets(source){
  const block=/let width = geometry\.attributes\.position\.count \* vertexDataCount;\s*let height = 1;/g;
  if(source.match(block)?.length!==1)throw Error('Check Three.js morph texture packing after upgrade');
  return source.replace(block,`$&
    if ( width > 2048 ) {
      height = Math.ceil( width / 2048 );
      width = Math.ceil( width / height );
    }`);
}
// r187 rebuilds its WebGL caches on restore. Detach the old resources'
// dispose listeners before their GL handles can reach a new context.
function releaseLostContext(source){
  function patch(from,to){
    if(source.split(from).length!==2)throw Error('Check WebGL context cleanup after Three.js upgrade: '+from);
    source=source.replace(from,to);
  }
  patch('_isContextLost = true;',`$&
    textures.dispose();
    geometries.dispose();
    bindingStates.dispose();
    objects.dispose();`);
  // Keep the per-mesh listener and CPU morph data across restores. Creating
  // new helpers would leave a listener and a full morph array per restore.
  for(const [name,type,fields] of [
    ['objects','WebGLObjects','geometries, attributes, bindingStates, info'],
    ['morphtargets','WebGLMorphtargets','capabilities, textures']
  ]){
    const start='function '+type+'( gl, '+fields+' ) {';
    const before=source.indexOf(start);
    const end=source.indexOf('\n}',before);
    const body=source.slice(before,end);
    const methods='\n\treturn {';
    if(before<0||!body.includes(methods))throw Error('Check '+type+' after Three.js upgrade');
    patch(body,body.replace(methods,methods+' rebind(next){ ({'+fields+'}=next); },'));
    const init=name+' = new '+type+'( _gl, '+fields+' );';
    patch(init,'if ('+name+') '+name+'.rebind({'+fields+'}); else '+init);
  }
  // Alpha-tested foliage keeps one depth variant per shadow map. The map
  // uses the rebound objects and only caches the texture size limit.
  patch('shadowMap = new WebGLShadowMap( _this, objects, capabilities );',
    'if ( !shadowMap || _this.capabilities.maxTextureSize !== capabilities.maxTextureSize ) $&');
  return source;
}
for(const name of ['core','module','tsl','webgpu']){
  const source=read('build/three.'+name+'.js')
    .replaceAll('./three.core.js','./three.core.min.js')
    .replaceAll('./three.tsl.js','./three.tsl.min.js');
  const input=name==='module'?releaseLostContext(packMorphTargets(source)):name==='tsl'?packMorphTargets(source):source;
  const {code}=transformSync(input,{
    format:'esm',minify:true,legalComments:'inline',supported:{'template-literal':false},target:['chrome119','safari15']
  });
  emit('three.'+name+'.min.js',code);
}
for(const addon of ['loaders/GLTFLoader','geometries/RoundedBoxGeometry','utils/BufferGeometryUtils','utils/SkeletonUtils']){
  const source=read('examples/jsm/'+addon+'.js')
    .replaceAll("from 'three'", "from './three.module.min.js'")
    .replaceAll("from '../utils/","from './");
  emit(addon.split('/')[1]+'.js',source);
}
emit('LICENSE',read('LICENSE'));
console.log('Three.js', JSON.parse(read('package.json')).version,check?'verified':'installed');

// The standard build normally leaves WASM loading to the bundler. Replace
// only that static import. The JS bridge and the binary stay version-matched.
const rapier=new URL('../node_modules/@dimforge/rapier3d/',import.meta.url);
const bytes=name=>readFileSync(new URL(name,rapier));
const {outputFiles:[wrapper]}=await build({
  entryPoints:[fileURLToPath(new URL('rapier-bindings.mjs',import.meta.url))],
  format:'esm',bundle:true,minify:true,write:false,target:['chrome119','safari15'],
  plugins:[{name:'rapier-bytes',setup(api){
    api.onLoad({filter:/[/\\]rapier_wasm3d\.js$/},()=>({
      contents:'export * from "./rapier_wasm3d_bg.js";'
    }));
  }}]
});
emit('rapier.min.js',wrapper.contents);
emit('rapier.wasm',bytes('rapier_wasm3d_bg.wasm'));
emit('LICENSE.rapier',bytes('LICENSE'));
console.log('Rapier',JSON.parse(bytes('package.json')).version,check?'verified':'installed');
