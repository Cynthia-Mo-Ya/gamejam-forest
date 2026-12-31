// Run from the project root. Full verification keeps the original independent
// test globs in package.json so a selection mistake cannot hide a release test.
import {execFileSync,spawnSync} from 'node:child_process';
import {existsSync,globSync} from 'node:fs';
import {posix,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';

const files=globSync(['tests/*.test.mjs','play/*.test.mjs','server/*.test.mjs','tools/test-tiers.test.mjs'])
  .map(path=>path.replaceAll('\\','/')).sort();
const physics=['log-physics','cargo','delivery','lan-logs'];

function testFile(name){
  const path=name.replaceAll('\\','/').replace(/^\.\//,'').replace(/\.test\.mjs$/,'')+'.test.mjs';
  const matches=files.filter(file=>file===path||posix.basename(file)===path);
  if(matches.length!==1)throw new Error('请指定唯一的测试名或测试文件路径，无法匹配 '+name);
  return matches[0];
}

// Use esbuild's parser for direct imports, including dynamic imports. Following
// every import through sim.ts would select most of the game for a small change.
let imports;
async function testImports(){
  const {build}=await import('esbuild');
  const {metafile:{inputs}}=await build({
    entryPoints:files,bundle:true,platform:'node',format:'esm',external:['./*','../*'],
    packages:'external',metafile:true,write:false,outdir:'.work/test-selection'
  });
  return inputs;
}
async function directTests(changed){
  const inputs=await (imports??=testImports());
  // Shared simulation and vendor imports occur in most suites. Exercise
  // these via explicit groups below, reserving exhaustive runs for release.
  return files.filter(file=>changed.has(file)||inputs[file].imports.some(({path})=>{
    if(!path.startsWith('.'))return false;
    const source=posix.join(posix.dirname(file),path);
    return source!=='packages/simulation/sim.ts'&&!source.startsWith('play/vendor/')&&changed.has(source);
  }));
}

// Entry points, assets read from disk and integration paths also need coverage.
const areas=[
  [/^(packages\/protocol\/motion|server\/room-broadcast|server\/direct-sessions)\./,['room-broadcast','direct','authority']],
  [/^(server\/(direct-peer|direct-sessions|join-diagnostics|websocket|lan-server)|play\/lan\/(direct-peer|lan-socket)|packages\/protocol\/(direct|motion)|tools\/public)\./,['direct','trial-access','lan-socket','websocket']],
  [/^(server\/(trial-access|lan-server|static-files)\.|tools\/(public|build-cache|build-lan)\.)/,['trial-access']],
  [/^play\/(audio|mixer|channels|spatial|impacts|music|cover-audio|sound-events|sound-bank)\./,['audio','mixer','cover','game-loop','solo-thread']],
  [/^play\/(game-clock|input)\.|^server\/(input-clock|player-inputs|player-authority)\./,['input-clock','game-clock','authority']],
  [/^play\/(obstacles|obstacle-grid|contact-shapes|collision)\./,['collision','rock-jump','vehicle-collision','shared-terrain','bear-patrol','room-trucks','log-physics']],
  [/^play\/(guidance|hints)\./,['navigation','ground-guide','hud','cabin-mirror']],
  [/^play\/(casino|roulette-motion)\./,['casino','roulette','lan-wheel']],
  [/^play\/(forest-sync|bear-tactics|bear-patrol|bear-navigation)\./,['forest-sync','bear-tactics','bear-patrol','server-world']],
  [/^content\/vehicles\.|^play\/(fleet|timber)\./,['garage','vehicle-collision','skateboard','timber','delivery']],
  [/^content\/jeans\.|^play\/jeans\./,['denim','interiors','net-denim']],
  [/^content\/pets\.|^play\/pet-catalog\./,['pet-shop','pet-work','pet-follow','pet-view']],
  [/^play\/(solo-client|solo-worker|solo-channel|view-delta|solo-ticks)\./,['solo-thread','solo-save','game-loop']],
  [/^play\/(input|prediction|correction|participant|peers|events|read-events)\.|^server\/(workers\/|websocket\.|player-authority\.|player-inputs\.|input-clock\.)/,['workers','authority','websocket','lan-pose','lan']],
  [/^play\/(lobby|roster|guide|room-art|room-panel|browser)\./,['cover','hud','lan','touch-controls']],
  [/^play\/(game-cache|offline|byte-range)\.|^tools\/build-cache\./,['static-files','lan-loading','lan-video','launch']],
  [/^content\/|^play\/(catalog|content-check|entities|chunks|forest)\./,['forest','harvest','sim','regrowth','market']],
  [/^play\/(types|casino|collision|passenger|loading-steps|rapier)\.d\.ts$/,['room-trucks','lan-wheel','lan-passenger','collision','loading-steps','rapier-world']],
  [/^(tools\/(pack-scene|package)\.|play\/(scene-format|scene-types|packed-scene|packed-assets|restore-scene|vehicle-assets|vehicle-models|palette|building-regions)\.|assets\/vehicles\/)/,['scene-format','map-layout']],
  [/^(play\/(main|title-session|game-errors|hud|cover|lan-ui|opening(-wipe)?|face-room|face-studio|world(-loading)?)\.|play\/opening\/|tools\/cg\/)/,['opening','face-room','loading-steps']],
  [/^(server\/(room-trucks|lan-server|rooms|room-actions|room-pose)\.|play\/(passenger|collision|types)\.)/,['room-trucks']],
  [/^(package\.json|tools\/test-tiers\.)/,['test-tiers']],
  [/^play\/(reactions|player-combat)\./,['player-body','arms','bear-hit-reaction','architecture']],
  [/^play\/(state|bear-state|pet-work)\./,['server-world','pet-work','solo-thread','pursuit','bear-patrol']],
  [/^play\/(sim(-[a-z]+)?|start-state)\./,['harvest','health','collision','server-world','skateboard']],
  [/^play\/(rock-collision|river-geometry|cliff-geometry|den-layout|riverbed|cliffs|cliff-batches)\./,['rock-jump','collision','shared-terrain']],
  [/^play\/denim(-geometry|-effects)?\./,['denim','release-view','remote-players']],
  [/^play\/vendor\/three/,['renderer','release-view','timber-clip','forest-paint']],
  [/^play\/(travel|navigation|game-layout|ground-route)\.|^design\/layout\.json$/,['reach','journey','bear-patrol']],
  [/^play\/(log-grip|log-physics|timber-types)\./,['shoulder','cargo','log-physics','skateboard','lan-logs']],
  [/^play\/(log-physics|bodies|vectors|rapier-world|rapier-shapes|carry|tailgate|cargo)\./,['display-bed','log-recovery','log-throw']],
  [/^(index\.html|manifest\.json|play\/(main|boot|assets|launch|web-platform|game-loop|game-errors|title-session|viewport|startup-worker|world-loading|packed-scene|packed-assets|unpack|lan-scene|web-assets|lan-assets|offline-assets)\.|tools\/(bundle|build-lan|package|dev|pack-scene)\.)/,['lan-loading','static-files','renderer']],
  [/^(play\/(hud|manual|mobile-screen|viewport|touch-controls|market|team-hud)|index\.html)/,['wood-controls','combat-icons','market']],
  [/^(play\/(cover|opening|face-|handheld)|tools\/cg\/|assets\/(cinematics|cover)\/)/,['lan-video','face-config','handheld','renderer','opening-props','timber-views']],
  [/^(server\/(rooms\.|room-|workers\/)|play\/(lan-|deferred-room\.|room-client\.|multiplayer\.|team-hud\.|net\.|participant\.|peers\.|(read-)?events\.|(pose|world)-wire\.|.*-sync\.|remote-players))/,['server-world','room-broadcast','lan-logs','lan-wheel','lan-passenger','lan-pose']],
  [/^play\/(lighting|lighting-presets|sky-cycle|scenery|palette|building-regions|tree-colors)\./,['day-cycle','forest-paint','scene-format']],
  [/^play\/(forest|harvest|felling-view|tree-|timber|cut-geometry|chop-effects)/,['forest-paint','felling-view','harvest','tree-aim','timber-clip','timber-views']],
  [/^(play\/(world\.|gpu\/|renderer|valley|terrain-|cabin|beveled-box|dressing-mirror|sun-shadow|compile-programs)|assets\/characters\/)/,['renderer','cabin-mirror','beveled-box','release-view','forest-paint']],
  [/^(design\/.*\.json$|play\/(scenery|layout|game-layout|restore-scene)|scene\/.*\.glb$)/,['map-layout','published-scene','navigation','shared-terrain','day-cycle','forest-paint']],
  [/^play\/(bear-|bears\.|pursuit|rescue)/,['bear-body','bear-tactics','pursuit-empty','rescue-patrol']]
];
const physicsChange=/^(content\/vehicles\.json|play\/(log-|timber\.|timber-types|bodies|vectors|rapier|cargo|carry\.|tailgate|commute|delivery|collision|obstacle-grid|contact-shapes|obstacles|vehicle-|truck-|sim(-[a-z]+)?\.|game-clock|vendor\/rapier)|tools\/(physics-probe\/|rapier-bindings\.)|server\/(room-world|server-physics)\.)/;

export async function plan(tier,names=[],changes=[]){
  if(!['dev','commit','sync'].includes(tier))throw new Error('未知测试级别 '+tier);
  // Explicit names are an exact selection, even on a busy working tree.
  const selected=new Set(names.map(testFile));
  if(!names.length){
    const changed=new Set(changes.filter(path=>!/\.(md|log|csv)$/i.test(path)));
    if(!changed.size)return {rapier:[]};
    if([...changed].every(path=>path.endsWith('.test.mjs')))return {rapier:files.filter(path=>changed.has(path))};
    for(const file of await directTests(changed)){
      // The all-tree traversal also imports render helpers and the axe
      // table. Only run it automatically for map, navigation or test edits.
      if(file!=='play/reach.test.mjs'||changed.has(file))selected.add(file);
    }
    for(const file of changed){
      if(file.endsWith('.test.mjs'))continue;
      // Suites stay at play/*.test.mjs. Match feature names independently
      // of their source directory, keeping GPU and vendor rules intact.
      const path=file.startsWith("packages/")||/^play\/(audio|data|lan|physics|protocol|render|rules|runtime|simulation|solo|studio|terrain|ui)\//.test(file)
        ? 'play/'+posix.basename(file) : file;
      const sibling=path.replace(/\.(m?js|tsx?|css)$/,'.test.mjs');
      if(files.includes(sibling))selected.add(sibling);
      for(const [pattern,tests] of areas){
        if(pattern.test(path)||pattern.test(file))for(const name of tests)selected.add(testFile(name));
      }
      if(physicsChange.test(path))for(const name of physics)selected.add(testFile(name));
    }
  }
  return {rapier:[...selected].sort()};
}

function changesSince(base){
  const git=(...args)=>execFileSync('git',args,{encoding:'utf8'});
  // During a merge HEAD is still the previous local tip. After a merge use
  // its first parent. An explicit base also covers multi-commit fast-forwards.
  const merging=existsSync(git('rev-parse','--git-path','MERGE_HEAD').trim());
  const ref=base??(merging?'HEAD':'HEAD^1');
  const sha=git('rev-parse','--verify','--end-of-options',ref+'^{commit}').trim();
  console.log('选测对比基准',ref,sha.slice(0,10));
  return [...git('diff','--name-only','--no-renames','-z',sha,'--').split('\0'),
    ...git('ls-files','--others','--exclude-standard','-z').split('\0')].filter(Boolean);
}

function run(args){
  const result=spawnSync(process.execPath,args,{stdio:'inherit'});
  if(result.error)throw result.error;
  if(result.status!==0)process.exit(result.status??1);
}

async function main(){
  const {values,positionals:[tier,...names]}=parseArgs({allowPositionals:true,
    options:{base:{type:'string'},list:{type:'boolean'}}});
  if(values.base!==undefined&&tier!=='sync')throw new Error('--base 仅用于 test:sync');
  const changes=names.length?[]:changesSince(tier==='sync'?values.base:'HEAD');
  const {rapier:paths}=await plan(tier,names,changes);
  if(!paths.length){
    console.log('没有匹配的测试。可用 npm test -- <测试名> 指定专项。');
    return;
  }
  console.log('Rapier',paths.length+' 个测试文件');
  if(values.list){console.log(paths.join('\n'));return}
  run(['--import','./tools/physics-probe/game.mjs','--test','--test-concurrency=2',...paths]);
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  main().catch(error=>{console.error(error.message);process.exitCode=1});
}
