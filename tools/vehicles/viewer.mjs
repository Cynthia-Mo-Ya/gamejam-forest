/* Generate a self-contained GLB inspection page. Run at the repository root. */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import esbuild from '../../.work/packdeps/node_modules/esbuild/lib/main.js';
const table=[
 ['board','滑板',-26,16.5,'玩家肩扛原木，滑板只提升移速。'],
 ['scooter','电动车',-17,14.5,'双人座。后座可用于捆扎原木。'],
 ['trike','三轮车',-33,17.4,'一前两后，绿色深斗配下翻式尾门。'],
 ['truck','小卡车',-36,24,'橙色高栏板货斗，保留平整的装载面。'],
 ['semirig','半挂',24,16.5,'五轴牵引车组，挂车四周带围栏。']
];
const image=path=>'data:image/png;base64,'+readFileSync(path).toString('base64');
const data=table.map(([id,name,az,el,caption],i)=>{
 const ref=image('design/载具参考/0'+(i+1)+'-'+name+'.png');
 const glb=readFileSync('assets/vehicles/'+id+'.glb').toString('base64');
 return {id,name,az,el,caption,ref,glb};
});
const bundle=esbuild.buildSync({entryPoints:['tools/vehicles/viewer.js'],bundle:true,format:'iife',minify:true,write:false});
let html=readFileSync('tools/vehicles/viewer.html','utf8');
const code=bundle.outputFiles[0].text.replaceAll('</script','<\\/script');
html=html.replace('<!--MODEL_DATA-->',()=>'<script>const models='+JSON.stringify(data)+';</script>')
 .replace('<!--THREE_LICENSE-->',()=>'<details hidden><summary>Three.js</summary><pre>'+readFileSync('play/vendor/LICENSE','utf8')+'</pre></details>')
 .replace('<!--VIEWER-->',()=>'<script>'+code+'</script>');
mkdirSync('design/载具模型',{recursive:true});
writeFileSync('design/载具模型/载具预览.html',html);
