// Boot preferences are independent of live quality and saved face settings.
// A URL can override either one for this session, even with storage blocked.
const key='tv_engines_v1';
function preferences(){
  try{return JSON.parse(/** @type {string} */(localStorage.getItem(key)))}catch{return null}
}

/**
 * @param {URLSearchParams} params
 * @param {Partial<import('../types.js').EnginePreferences>|null} [saved]
 * @returns {import('../types.js').EnginePreferences}
 */
export function engineOptions(params,saved=preferences()){
  const renderer=params.get('renderer'),physics=params.get('physics');
  return {
    renderer:/** @type {import('../types.js').RendererMode} */(['webgpu','webgl','webgl2'].includes(/** @type {string} */(renderer))?renderer:
      saved?.renderer==='webgl'?'webgl':'webgpu'),
    physics:/** @type {import('../types.js').PhysicsMode} */(['rapier','cannon'].includes(/** @type {string} */(physics))?physics:
      saved?.physics==='cannon'?'cannon':'rapier')
  };
}

/** @param {import('../types.js').PhysicsMode} mode */
export async function initPhysics(mode){
  if(mode==='rapier'&&typeof WebAssembly!=='undefined'){
    try{
      const {initRapier}=await import('../physics/rapier.js');
      return await initRapier();
    }catch(error){
      console.warn('无法初始化 Rapier，将使用 Cannon。',error);
    }
  }
}

/**
 * @param {import('../types.js').EnginePreferences} options
 * @param {HTMLCanvasElement} canvas
 */
export function engineControls(options,canvas){
  const gpu=/** @type {HTMLInputElement} */(document.querySelector('#use-webgpu'));
  const rapier=/** @type {HTMLInputElement} */(document.querySelector('#use-rapier'));
  const status=/** @type {HTMLElement} */(document.querySelector('#engine-status'));
  const current='本局使用 '+canvas.dataset.renderer+' 和 '+canvas.dataset.physics+'。';
  const reasons=[];
  if(canvas.dataset.rendererReason)reasons.push(canvas.dataset.rendererReason);
  if(options.physics==='rapier'&&canvas.dataset.physics!=='Rapier')reasons.push('Rapier WASM 不可用。');
  gpu.checked=options.renderer==='webgpu';
  rapier.checked=options.physics==='rapier';
  status.textContent=current+(reasons.length?'已回退。'+reasons.join(''):'修改将在下次打开时生效。');
  /**
   * @template {keyof import('../types.js').EnginePreferences} K
   * @param {K} name
   * @param {import('../types.js').EnginePreferences[K]} value
   */
  function save(name,value){
    // Save only the control the player touched. A one-off benchmark URL
    // should never change the other preference.
    const next=engineOptions(new URLSearchParams());
    next[name]=value;
    try{
      localStorage.setItem(key,JSON.stringify(next));
      status.textContent=current+'已保存，下次打开时生效。';
    }catch{
      status.textContent=current+'浏览器阻止了设置保存。';
      return;
    }
    const url=new URL(location.href);
    if(url.searchParams.has(name)){
      url.searchParams.delete(name);
      try{history.replaceState(history.state,'',url.href)}catch{}
    }
  }
  gpu.addEventListener('change',()=>save('renderer',gpu.checked?'webgpu':'webgl'));
  rapier.addEventListener('change',()=>save('physics',rapier.checked?'rapier':'cannon'));
}
