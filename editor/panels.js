import {icon} from './icons.js';
import {ranges,transform,applyLight} from './project.js';
import {presets,defaults} from './lighting.js';
import {views} from './views.js';
import {shots} from './shots.js';
import {paintOptions,paintItem} from './color.js';
import {colorPeers} from './original-color.js';

const swatches=['#e8755d','#f5a052','#f4cc6c','#98bd72','#38947d','#50b8cf','#487ed3','#9275d8','#ee93b4','#f7e8cc','#404953'];

export const $=id=>document.getElementById(id);
export const escapeHTML=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const btn=(cmd,glyph,name='',tip='',cls='')=>'<button class="'+cls+'" data-cmd="'+cmd+'" title="'+(tip||name)+'">'+icon(glyph)+name+'</button>';
const layers=[
  ['sun','太阳光','Sun','#ffc364'],['sky','天空与环境光','CloudSun','#86cafd'],
  ['fog','指数高度雾','CloudFog','#b1cbd8'],['shadow','阴影与曝光','Contrast','#c3afe9']
];
export const isLayer=id=>layers.some(l=>l[0]===id);
const categories={
  '自定义灯光':['Lightbulb','#fcce73'],'建筑':['House','#e2b787'],'树木':['TreePine','#82c399'],'道具':['Box','#94bedd'],
  '桥梁':['Fence','#cca983'],'载具':['Car','#87b8ea'],'角色':['PersonStanding','#ca9cde'],'岩石':['Mountain','#a8afba']
};
function itemIcon(o){
  const key=o.sourceId||o.id;
  return key.startsWith('station')?'CableCar':key==='den'?'Mountain':key==='mill'?'Warehouse':o.category==='建筑'&&key!=='cabin'?'Store':o.lamp?.kind==='spot'?'Flashlight':categories[o.category]?.[0]||'Box';
}
const envFields={
  sun:[['sunIntensity','强度'],['sunColor','光源颜色'],['azimuth','方位角'],['elevation','高度角']],
  sky:[['skyColor','天空颜色'],['horizonColor','地平线'],['cloudOpacity','云层不透明度'],['ambientIntensity','环境光强度'],['ambientColor','天空光'],['groundColor','地面反射'],['rimIntensity','轮廓光']],
  fog:[['fogDensity','雾气密度'],['fogColor','雾气颜色'],['fogHeight','雾层高度'],['fogFalloff','高度衰减']],
  shadow:[['shadowStrength','阴影强度'],['shadowBias','阴影偏移'],['exposure','曝光倍率']]
};
const fmt=(n,digits=3)=>Number(n.toFixed(digits));
const toggle=(k,v,name)=>'<button data-cmd="toggle:'+k+'" role="switch" aria-checked="'+v+'" title="'+name+'"><i class="toggle '+(v?'active':'')+'"></i></button>';
const resetBtn=(k)=>btn('restore:'+k,'RotateCcw','','重置本组');
const titles={azimuth:'0° 北，90° 东，180° 南，270° 西',elevation:'太阳距离地平线的角度',fogDensity:'数值越大，远处的雾气越浓',fogHeight:'雾层开始变淡的世界高度（米）',fogFalloff:'越大，雾越集中于低处。设为 0 可获得均匀的距离雾',shadowBias:'微调阴影与接收面的距离，消除阴影条纹',exposure:'整体画面亮度倍率',distance:'灯光最远照射距离（米）',angle:'聚光灯半角'};
function field([k,label],values){
  const v=values[k],range=ranges[k],attrs=' data-k="'+k+'" aria-label="'+label+'"';
  let inputs;
  if(!range)inputs='<input type="color" value="'+v+'"'+attrs+'><input type="text" class="hex" value="'+v+'" maxlength="7" spellcheck="false"'+attrs+'>';
  else{
    const [lo,hi,step,unit]=range;
    const a=' min="'+lo+'" max="'+hi+'" step="'+step+'" value="'+fmt(v,6)+'"'+attrs;
    inputs='<input type="range"'+a+' style="--fill:'+100*(v-lo)/(hi-lo)+'%"><input type="number"'+a+'>';
    if(unit)label+=' '+unit;
  }
  return '<div class="param" title="'+(titles[k]||label)+'"><span>'+label+'</span>'+inputs+'</div>';
}
export function panels(app){
  const folded=new Set(),expanded=new Set(['环境与光照','建筑','自定义灯光']),props=$('props');
  let query='',linked=true,axisDrag;
  const id=()=>app.active;
  const changed=key=>!!(app.data.edits[key]||app.data.paint[key]||app.items.get(key)?.sourceId);
  let syncColor=true;
  let paintId,part='all';
  function category(name,rows){
    if(!rows.length)return '';
    const open=query||expanded.has(name);
    const head='<button class="folder" data-cmd="folder:'+name+'">'+icon(open?'ChevronDown':'ChevronRight',13)+icon(open?'FolderOpen':'Folder',16)+name+'<span class="count">'+rows.length+'</span></button>';
    return head+(open?rows.map(([key,title,glyph,color,visible])=>{
      const canHide=visible!==undefined;
      const cls=[id()===key?' selected':'',visible===false?' muted':'',changed(key)?' changed':''].join('');
      const tag=canHide?btn('hide:'+key,visible?'Eye':'EyeOff','',visible?'隐藏':'显示','vis'):'';
      return '<div class="row'+cls+'" data-key="'+key+'" data-cmd="choose:'+key+'" style="--category:'+color+'" title="'+escapeHTML(title)+'">'+icon(glyph,15)+'<span class="label">'+escapeHTML(title)+'</span>'+tag+'</div>';
    }).join(''):'');
  }
  const match=(a,b)=>!query||(a+' '+b).toLowerCase().includes(query);
  function list(reveal=false){
    const obj=app.items.get(id());
    if(reveal)expanded.add(obj?.category||'环境与光照');
    const groups=new Map(Object.keys(categories).map(k=>[k,[]]));
    for(const item of app.items.values()){
      if(!match(item.name,item.category+' '+item.id+' '+(item.sourceId||'')))continue;
      if(!groups.has(item.category))groups.set(item.category,[]);
      groups.get(item.category).push([item.id,item.name,itemIcon(item),categories[item.category]?.[1],item.object.visible]);
    }
    let html=category('环境与光照',layers.filter(l=>match(l[1],'环境与光照 '+l[0])));
    for(const [name,items] of groups)html+=category(name,items);
    $('objects').innerHTML=html||'<div class="empty">没有匹配的物体</div>';
    $('count').textContent=app.items.size+4;
    if(reveal)$('objects').querySelector('.selected')?.scrollIntoView({block:'nearest'});
    $('activeInfo').innerHTML=icon(obj?itemIcon(obj):'Layers3',15)+escapeHTML(obj?.name||'环境与光照')+'<span style="margin-left:auto">'+(obj?'已选中':'世界空间')+'</span>';
  }
  function section(key,title,symbol,tone,body,control=''){
    const closed=folded.has(key);
    return '<section class="group '+(closed?'closed':'')+'" id="sec-'+key+'" style="--accent:'+tone+'"><h3 data-cmd="fold:'+key+'">'+icon('ChevronDown',14)+icon(symbol,16)+title+control+'</h3><div class="body">'+body+'</div></section>';
  }
  function environment(){
    const v=app.data.env;
    props.innerHTML='<div class="presets"><div class="line"><b>光照预设</b>'+btn('resetEnv','RotateCcw','重置')+'</div><div class="preset">'+presets.map((p,i)=>'<button data-preset="'+i+'" data-cmd="preset:'+i+'" style="--tone:'+['#ffc663','#ffbc8e','#ff8b62','#abbbff'][i]+'">'+icon(['Sun','Sunrise','Sunset','MoonStar'][i],16)+p.name+'</button>').join('')+'</div></div>'+
      layers.map(([k,name,glyph,tone])=>section(k,name,glyph,tone,envFields[k].map(spec=>field(spec,v)).join(''),k==='fog'?toggle('fogEnabled',v.fogEnabled,'开关雾气'):k==='shadow'?toggle('shadows',v.shadows,'开关阴影'):resetBtn(k))).join('');
    markPreset();syncDisabled();
  }
  function syncDisabled(){
    for(const key of ['fogEnabled','shadows']){
      for(const k of key==='fogEnabled'?['fogColor','fogHeight','fogDensity','fogFalloff']:['shadowBias','shadowStrength']){
        props.querySelectorAll('[data-k='+k+']').forEach(el=>{el.disabled=!app.data.env[key];el.parentElement.style.opacity=el.disabled?.44:1});
      }
    }
  }
  function markPreset(){
    props.querySelectorAll('[data-preset]').forEach(el=>el.classList.toggle('on',Object.entries(presets[+el.dataset.preset].values).every(([k,v])=>app.data.env[k]===v)));
  }
  function currentColor(item){
    const paint=app.data.paint[item.id];
    return {...(paint?.[part]||paint?.all||{tint:paintOptions(item)[part].tint,mix:100})};
  }
  function colorPanel(item){
    const options=paintOptions(item),paint=app.data.paint[item.id]||{};
    if(!options.all)return '';
    if(paintId!==item.id||!options[part]){paintId=item.id;part='all'}
    const v=currentColor(item);
    const tabs=Object.entries(options).map(([key,opt])=>{
      const color=paint[key]?.tint||paint.all?.tint||opt.tint;
      const title=key==='all'?'整体改色，保留单独设置的分区颜色':paint[key]?'已单独设置，重置后跟随整体':opt.label;
      return '<button data-cmd="part:'+key+'" title="'+title+'" class="'+(key===part?'on':'')+'"><i style="background:'+color+'"></i>'+opt.label+'</button>';
    }).join('');
    const palette=swatches.map(c=>'<button class="swatch" data-cmd="dye:'+c+'" style="--swatch:'+c+'" title="'+c.toUpperCase()+'"></button>').join('');
    const label=options[part].label;
    const count=item.originalKeys?colorPeers(app.items,item,part).length:0;
    const linkedRow=count?'<button class="sync-paint" data-cmd="syncColor" role="switch" aria-checked="'+syncColor+'" title="按模型原始底色匹配，忽略随机明暗。关闭后只修改选中物体。">'+icon(syncColor?'Link2':'Link2Off',15)+'同原色联动<span>影响 '+(syncColor?count:1)+(item.category==='树木'?' 棵':' 块')+'</span><i class="toggle '+(syncColor?'active':'')+'"></i></button>':'';
    const body=linkedRow+(Object.keys(options).length>1?'<div class="regions">'+tabs+'</div>':'')+
      field(['tint',label.length<5?label+'颜色':'材质色'],v)+field(['mix','混合强度'],v)+
      '<div class="swatches">'+palette+'</div><div class="paint-reset">'+
      btn('resetPart','RotateCcw','重置当前颜色')+btn('resetPaint','Palette','恢复全部原色')+'</div>';
    return section('paint','材质颜色','Palette','#ecb494',body);
  }
  function setColor(item,value,all=false){
    const paint=app.data.paint;
    const targets=syncColor?colorPeers(app.items,item,all?'all':part):[item];
    for(const target of targets){
      const key=target.id;
      if(value)(paint[key]??={})[part]={...value};
      else if(paint[key]){
        delete paint[key][part];
        if(all||!Object.keys(paint[key]).length)delete paint[key];
      }
      paintItem(target,paint[key]);
    }
    if(targets.length>1)$('objects').querySelectorAll('.row').forEach(row=>row.classList.toggle('changed',changed(row.dataset.key)));
    props.querySelectorAll('.regions button').forEach(button=>{
      const k=button.dataset.cmd.split(':')[1],colors=paint[item.id];
      button.firstChild.style.background=colors?.[k]?.tint||colors?.all?.tint||paintOptions(item)[k].tint;
      if(k!=='all')button.title=colors?.[k]?'已单独设置，重置后跟随整体':button.textContent;
    });
    syncAxes();app.vp.invalidate();
  }
  function actor(){
    const o=app.items.get(id());
    if(!o){
      props.innerHTML='<div class="empty">'+icon('MousePointerClick',35)+'从视口或左侧大纲选择物体<br>双击物体可聚焦到它的位置</div>';return;
    }
    let html='<div class="selection-head"><div class="lamphead">'+icon(itemIcon(o),22)+'<div><b title="'+escapeHTML(o.name)+'">'+escapeHTML(o.name)+'</b><div class="sub">'+o.category+' · '+o.id+'</div></div>'+btn('hide:'+o.id,o.object.visible?'Eye':'EyeOff','','显示 / 隐藏')+'</div>'+
      '<div class="selection-actions" role="group" aria-label="所选物体操作">'+
      btn('duplicate','Copy','复制<kbd>Alt</kbd>','复制到旁边，也可按住 Alt 拖出副本')+
      btn('delete','Trash2','删除<kbd>Del</kbd>','删除所选物体，Ctrl+Z 撤销')+'</div></div>';
    const axes=['X','Y','Z'];
    let edit='<div class="sub" style="margin:4px 0 7px">世界坐标 · Y 轴向上 · 单位为米</div>';
    const pose=transform(o.object);
    for(const [k,label] of [['p','位置'],['r','旋转 °'],['s','缩放']]){
      if(k==='s'&&o.lamp)continue;
      if(k==='r'&&o.lamp?.kind==='point')continue;
      edit+='<div class="axis-row"><span>'+label+'</span>'+axes.map((axis,i)=>'<label style="--a:'+['#fa8081','#9ad87c','#79b4ff'][i]+'"><b title="拖动调节">'+axis+'</b><input type="number" step="'+(k==='r'?1:.01)+'" data-axis="'+k+i+'" aria-label="'+label+axis+'" value="'+fmt(pose[k][i])+'"></label>').join('')+(k==='s'?btn('link',linked?'Link2':'Link2Off','','等比缩放',linked?'on':''):'<span style="min-width:18px"></span>')+'</div>';
    }
    edit+='<div class="objactions">'+btn('focus','Focus','聚焦')+btn('drop','ArrowDownToLine','落地')+btn('resetItem','RotateCcw','重置')+'</div>';
    html+=section('transform','变换','Move3D','#8dc2ff',edit);
    if(o.lamp){
      const l=o.lamp;
      const fields=[['color','颜色'],['intensity','强度'],['distance','衰减半径']];
      if(l.kind==='spot')fields.push(['angle','锥角'],['penumbra','边缘柔和度']);
      html+=section('lamp','光源属性','Lightbulb','#ffd47e',fields.map(s=>field(s,l)).join(''));
    }else html+=colorPanel(o);
    props.innerHTML=html+'<p class="note">按住 Alt 拖出副本　Ctrl+Z 撤销<br>W 移动　E 旋转　R 缩放　F 聚焦</p>';
  }
  function syncAxes(){
    const item=app.items.get(id());if(!item)return;
    const v=transform(item.object);
    props.querySelectorAll('[data-axis]').forEach(el=>{const [k,i]=el.dataset.axis;if(document.activeElement!==el)el.value=fmt(v[k][+i])});
    $('objects').querySelector('.selected')?.classList.toggle('changed',changed(item.id));
  }
  function refresh(which=app.tab,focusLayer=false){
    app.tab=which;
    document.querySelectorAll('#tabs button').forEach(b=>b.classList.toggle('on',b.dataset.cmd===which));
    if(which==='item')actor();
    else{
      if(focusLayer)folded.delete(id());
      environment();
      if(focusLayer){
        const sec=$('sec-'+id());
        if(id()==='sun')props.scrollTop=0;
        else if(sec)props.scrollTop+=sec.getBoundingClientRect().top-props.getBoundingClientRect().top;
      }
    }
  }
  function editAxis(key,value){
    const item=app.items.get(id()),[k,i]=key;
    if(!item||!Number.isFinite(value))return;
    const o=item.object;
    const v=Math.max(k==='s'?.01:-1000,Math.min(k==='s'?100:1000,value));
    if(k==='p')o.position.setComponent(+i,v);
    if(k==='r')o.rotation['xyz'[+i]]=v*Math.PI/180;
    if(k==='s'){
      if(linked)o.scale.multiplyScalar(v/o.scale.getComponent(+i)).clampScalar(.01,100);
      else o.scale.setComponent(+i,v);
    }
    app.transformChanged(item);app.vp.updateTool();
  }
  function change(el,final){
    const k=el.dataset.k;
    const item=app.items.get(id()),lamp=app.tab==='item'?item?.lamp:null;
    const painting=k==='tint'||k==='mix';
    const data=painting?currentColor(item):lamp||app.data.env;
    if(el.dataset.axis){
      if(el.value!=='')editAxis(el.dataset.axis,el.valueAsNumber);
      if(final&&item){const [axis,i]=el.dataset.axis;el.value=fmt(transform(item.object)[axis][+i])}
      return;
    }
    if(!k)return;
    const range=ranges[k];
    let v=el.value;
    if(range){
      if(!v||!Number.isFinite(+v)){if(final)el.value=data[k];return}
      v=Math.min(range[1],Math.max(range[0],+v));
    }else{
      if(/^[0-9a-f]{6}$/i.test(v))v='#'+v;
      if(!/^#[0-9a-f]{6}$/i.test(v)){if(final)el.value=data[k];return}
      v=v.toLowerCase();
    }
    if(painting&&data[k]===v){if(final)el.value=v;return}
    data[k]=v;
    for(const other of props.querySelectorAll('[data-k='+k+']')){
      if(el!==other||final)other.value=v;
      if(other.type==='range')other.style.setProperty('--fill',100*(v-range[0])/(range[1]-range[0])+'%');
    }
    if(painting)setColor(item,data);
    else if(lamp)applyLight(item);
    else {app.lighting.apply(data);markPreset()}
    app.vp.invalidate();
  }
  props.addEventListener('input',e=>{app.startEdit();change(e.target,false)});
  props.addEventListener('change',e=>{app.startEdit();change(e.target,true);app.endEdit()});
  props.addEventListener('focusout',e=>{if(e.target.matches('input'))app.endEdit()});
  props.addEventListener('keydown',e=>{if(e.key==='Enter')e.target.blur()});
  props.addEventListener('pointerdown',e=>{
    if(!e.target.matches('.axis-row label b'))return;
    e.preventDefault();const input=e.target.nextElementSibling;
    axisDrag={key:input.dataset.axis,x:e.clientX,v:input.valueAsNumber};
    e.target.setPointerCapture(e.pointerId);app.startEdit();
  });
  props.addEventListener('pointermove',e=>{
    if(!axisDrag)return;
    const {key,x,v}=axisDrag;
    editAxis(key,v+(e.clientX-x)*({p:.04,r:.5,s:.01})[key[0]]*(e.shiftKey?.1:1));
  });
  const release=()=>{if(axisDrag){axisDrag=null;app.endEdit()}};
  props.addEventListener('pointerup',release);props.addEventListener('pointercancel',release);
  $('query').oninput=e=>{query=e.target.value.trim().toLowerCase();list()};
  $('query').onkeydown=e=>{if(e.key==='Escape'){e.target.value=query='';e.target.blur();list()}};
  function toolbar(){
    const v=app.vp;
    $('modes').innerHTML=[['select','MousePointer2','选择 Q'],['translate','Move3D','移动 W'],['rotate','Rotate3D','旋转 E'],['scale','Scale3D','缩放 R']].map(([mode,glyph,tip])=>btn('mode:'+mode,glyph,'',tip,mode===v.mode?'on':'')).join('');
    $('space').innerHTML=icon(v.space==='world'?'Globe':'Box')+'<span>'+(v.space==='world'?'世界':'局部')+'</span>';
    $('steps').innerHTML=(v.mode==='rotate'?'15°':v.mode==='scale'?'0.1':v.step+' m')+icon('ChevronDown',12);
    for(const k of ['grid','snap'])$(k).classList.toggle('on',v[k]);
  }
  function film(){
    $('views').innerHTML=[...views,...app.data.marks].map((v,i)=>{
      const img=shots[i]||v.thumb;
      return '<div class="view-item"><button data-cmd="view:'+i+'" class="'+(i===app.vp.index?'active':'')+'">'+(img?'<img draggable="false" alt="" src="'+img+'">':'')+'<small>'+(i+1)+'</small><b>'+escapeHTML(v.name)+'</b></button>'+(i>=views.length?btn('unmark:'+i,'X','','删除机位','remove'):'')+'</div>';
    }).join('');
    $('location').textContent=[...views,...app.data.marks][app.vp.index]?.name||'自由视角';
  }
  function panelCommand(cmd,k){
    switch(cmd){
      case 'part':part=k;actor();break;
      case 'syncColor':syncColor=!syncColor;actor();break;
      case 'dye':case 'resetPart':case 'resetPaint':app.record(()=>{
        const item=app.items.get(id());
        const v=cmd==='dye'?{tint:k,mix:currentColor(item).mix||100}:null;
        setColor(item,v,cmd==='resetPaint');actor();
      });break;
      case 'link':linked=!linked;actor();break;
      case 'folder':if(expanded.has(k))expanded.delete(k);else expanded.add(k);list();break;
      case 'collapse':expanded.clear();query=$('query').value='';list();break;
      case 'fold':if(folded.has(k))folded.delete(k);else folded.add(k);$('sec-'+k).classList.toggle('closed');break;
      case 'toggle':app.record(()=>{app.data.env[k]=!app.data.env[k];app.lighting.apply(app.data.env);environment();app.vp.invalidate()});break;
      case 'restore':app.record(()=>{for(const [key] of envFields[k])app.data.env[key]=defaults[key];app.lighting.apply(app.data.env);environment();app.vp.invalidate()});break;
    }
  }
  return {list,refresh,syncAxes,toolbar,film,panelCommand};
}
