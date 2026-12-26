import type {EnginePreferences,RendererMode} from '../types.js';
const key='tv_engines_v1';

function preferences(): Partial<EnginePreferences> | null {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null'); }
  catch { return null; }
}

export function engineOptions(params:URLSearchParams, saved=preferences()):EnginePreferences {
  const requested=params.get('renderer');
  const renderer:RendererMode=requested==='webgpu'||requested==='webgl'||requested==='webgl2'
    ? requested : saved?.renderer==='webgl'?'webgl':'webgpu';
  return {renderer,physics:'rapier'};
}

export async function initPhysics() {
  if (typeof WebAssembly==='undefined') throw new Error('当前浏览器不支持 WebAssembly，无法启动 Rapier 物理模拟。');
  const {initRapier}=await import('../../packages/physics/rapier.js');
  return initRapier();
}

export function engineControls(options:EnginePreferences,canvas:HTMLCanvasElement) {
  const gpu=document.querySelector<HTMLInputElement>('#use-webgpu')!;
  const status=document.querySelector<HTMLElement>('#engine-status')!;
  const current='本局使用 '+canvas.dataset.renderer+' 和 Rapier。';
  const reason=canvas.dataset.rendererReason;
  gpu.checked=options.renderer==='webgpu';
  status.textContent=current+(reason?'已回退。'+reason:'修改将在下次打开时生效。');
  gpu.addEventListener('change',()=>{
    try {
      localStorage.setItem(key,JSON.stringify({renderer:gpu.checked?'webgpu':'webgl'}));
      status.textContent=current+'已保存，下次打开时生效。';
    }catch{
      status.textContent=current+'浏览器阻止了设置保存。';
      return;
    }
    const url=new URL(location.href);
    url.searchParams.delete('renderer');
    url.searchParams.delete('physics');
    try { history.replaceState(history.state,'',url.href); } catch {}
  });
}
