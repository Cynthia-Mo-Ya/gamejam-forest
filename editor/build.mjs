// Run npm ci, then node editor/build.mjs [--assets-only] [--out filename.html]
import {mkdirSync, readFileSync, realpathSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import esbuild from 'esbuild';
import {prepareScene} from '../tools/scene-cache.mjs';

const {values: options}=parseArgs({options:{
  'assets-only':{type:'boolean'}, out:{type:'string'}
}});
const root=fileURLToPath(new URL('../',import.meta.url));
// A desktop checkout may be a junction. Keep the result beside the path the artist used.
const base=realpathSync(process.cwd())===realpathSync(root)?process.cwd():root;
const output=resolve(options.out ?? resolve(base,'../响木谷场景编辑器.html'));
process.chdir(root);
const cache='.work/editor-cache';
const text=path=>readFileSync(path,'utf8');
mkdirSync(cache,{recursive:true});

const offlineAssets={
  name:'editor-offline-assets',
  setup(build){
    build.onResolve({filter:/\/assets\.js$/},args=>{
      if(resolve(args.resolveDir,args.path)===resolve('play/assets.js'))
        return {path:resolve('tools/offline-assets.mjs')};
    });
    build.onResolve({filter:/\/package-stage\/(geometry(?:\.gz)?\.bin|scene\.json)$/},args=>{
      if(args.importer===resolve('tools/offline-assets.mjs'))
        return {path:resolve(cache,args.path.split('/').at(-1))};
    });
  }
};

async function bundle(entry,plugins=[]){
  const {outputFiles}=await esbuild.build({
    entryPoints:[entry],bundle:true,write:false,platform:'browser',
    format:'iife',target:['chrome119','safari15'],charset:'utf8',
    minify:true,legalComments:'none',plugins,
    loader:{'.bin':'binary','.woff2':'dataurl','.woff':'dataurl','.ttf':'dataurl',
      '.svg':'dataurl','.webp':'dataurl','.png':'dataurl','.jpg':'dataurl'}
  });
  if(outputFiles.length!==1)throw Error('请检查额外输出文件 '+entry);
  return outputFiles[0].text;
}

async function buildEditor(){
  const shell=text('editor/index.html');
  const styleTag='<link rel="stylesheet" href="./style.css">';
  const scriptTag='<script type="module" src="./main.js"></script>';
  if(!shell.includes(styleTag)||!shell.includes(scriptTag))throw Error('请检查 editor/index.html 内的样式及脚本入口。');
  const [style,js]=await Promise.all([bundle('editor/style.css'),bundle('editor/main.js',[offlineAssets])]);
  const licenses=['play/vendor/LICENSE','play/vendor/LICENSE.cannon-es',
    'node_modules/fflate/LICENSE','editor/vendor/LICENSE.lucide','editor/vendor/LICENSE.three']
    .map(file=>file+'\n'+text(file)).join('\n');
  const html=shell.replace(styleTag,()=>'<style>\n'+style+'\n</style>')
    .replace(scriptTag,()=>'<!--\n'+licenses+'\n-->\n<script>\n'+js+'\n</script>');
  if(/<script\b[^>]*\bsrc=|<link\b[^>]*rel=["']stylesheet|<\/script\b/i.test(js) ||
      /<script\b[^>]*\bsrc=|<link\b[^>]*rel=["']stylesheet/i.test(shell.replace(scriptTag,'').replace(styleTag,'')))
    throw Error('离线页面仍包含外部脚本、外部样式或嵌套脚本标签。');
  if(!/\.html$/i.test(output) || ['index.html','TimberValley.html','editor/index.html'].some(f=>resolve(f).toLowerCase()===output.toLowerCase()))
    throw Error('请使用独立的 HTML 输出路径。');
  mkdirSync(dirname(output),{recursive:true});
  writeFileSync(output,html);
  console.log(output,(Buffer.byteLength(html)/1048576).toFixed(2)+' MiB');
}

await prepareScene(cache);
if(!options['assets-only'])await buildEditor();
