/** Build self-contained, double-clickable Three.js inspection page. */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const here=fileURLToPath(new URL('./',import.meta.url)),root=resolve(here,'../..');
const esbuild=createRequire(resolve(root,'.work/packdeps/package.json'))('esbuild');
const file=resolve(root,'design/宠物设定/四宠物伐木动作.html');
const data=JSON.parse(readFileSync(resolve(root,'assets/pets/actions.json')));
for(const [key,d] of Object.entries(data.pets)){
 const bytes=readFileSync(resolve(root,'assets/pets',key+'.glb'));
 const json=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
 if(!['Idle','Work'].every(c=>json.animations.some(a=>a.name===c)))throw Error(key+' missing clips');
 if([...json.images,...json.buffers].some(part=>part.uri))throw Error('External reference in '+key);
 d.data=bytes.toString('base64');
}
const build=esbuild.buildSync({entryPoints:[resolve(here,'preview.js')],format:'iife',bundle:true,write:false,minify:true,legalComments:'none',target:['chrome110','safari16']});
const code=build.outputFiles[0].text.replaceAll('</script','<\\/script');
const html=readFileSync(resolve(here,'preview.html'),'utf8').replace('<!--license-->',()=>'<'+ '!--\n'+readFileSync(resolve(root,'play/vendor/LICENSE'),'utf8')+'-->')
.replace('<!--payload-->',()=>'<script id="models" type="application/json">'+JSON.stringify(data)+'</script><script>'+code+'</script>');
mkdirSync(dirname(file),{recursive:true});writeFileSync(file,html);
console.log(file,(Buffer.byteLength(html)/1048576).toFixed(2)+' MiB');
