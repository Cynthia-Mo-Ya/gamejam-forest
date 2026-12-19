import {readFileSync,writeFileSync} from 'node:fs';
import esbuild from '../../.work/packdeps/node_modules/esbuild/lib/main.js';

const bundle=esbuild.buildSync({
  entryPoints:['tools/forestry/preview.js'],bundle:true,format:'iife',minify:true,
  loader:{'.glb':'binary'},write:false
});
const license=readFileSync('play/vendor/LICENSE','utf8');
const code=bundle.outputFiles[0].text.replaceAll('</script','<\\/script');
const html=readFileSync('tools/forestry/preview.html','utf8')
  .replace('<!--viewer-->',()=>'<!--'+license+'-->\n<script>'+code+'</script>');
writeFileSync('design/工具预览.html',html);
