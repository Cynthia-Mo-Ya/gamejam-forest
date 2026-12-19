const gear = {
  L:[["园艺剪","轻手轻脚，适合白桦林",0],["短柄斧","两次劈开白桦",8],["手锯","快速锯断树干",16],["油锯","大功率高速切割",28],["机械臂","强力拆木",42],["能量手套","蓄力一击",68]],
  V:[["滑板","灵活代步 · 1 根",0],["自行车","轻便车架 · 2 根",6],["电驴","加速灵活 · 2 根",10],["三轮车","稳定运输 · 3 根",14],["小卡车","林场借用 · 3 根",0],["半挂","长途重载 · 6 根",34]],
  I:[["弹力牛仔裤","近身弹开熊",0],["夹击牛仔裤","夹住追兵，短暂定身",10],["回旋牛仔裤","转圈扫开周围的熊",18],["臭气牛仔裤","放屁驱散追兵",22]],
  Y:[["花猫","轻声伐木",6,"cat"],["牧羊犬","帮你扑开熊",12,"dog"],["小浣熊","替你护货",14,"raccoon"],["河狸","帮你咬断树干",10,"beaver"]]
};
const slot={L:'axe',I:'jeans',Y:'pet',V:'ride'};
export function createMarket(s,layout,cue=()=>{}) {
  const el=(tag,text='')=>{const o=document.createElement(tag);o.textContent=text;return o};
  const layer=el('div'), menu=el('div');
  layer.className='trader screen';
  layer.setAttribute('aria-hidden','true');
  menu.setAttribute('role','dialog');
  menu.setAttribute('aria-modal','true');
  menu.className='modal-card';layer.append(menu);document.body.append(layer);
  const owned=s.owned??={L:[1],I:[1],Y:[],V:[1,5]};
  let current='',note='';
  const close=()=>{cue('shopClose');s.shop='';current='';layer.classList.remove('active');layer.setAttribute('aria-hidden','true')};
  window.addEventListener('keydown',e=>{if(current&&e.key==='Escape')close()});
  function draw() {
    const key=s.shop;
    const cards=key==='Z'?[['免费奖券','卖木后赠送 · 抽一次'],['交一根木材','消耗木材，抽一次']]:gear[key];
    const header=el('header'),leave=el('button','×');
    leave.setAttribute('aria-label','离开');
    leave.addEventListener('click',close);
    header.append(el('b',layout.nodes[key].name),el('span','金币 '+s.coins+'　券 '+s.tickets),leave);
    menu.textContent='';
    menu.append(header,el('section'),el('footer'));
    menu.querySelector('footer').textContent=note||(key==='Z'?'每次必得金币或护木绑带 · 只用局内物品':'点选购买并装备，已拥有的物品可以免费切换');
    cards.forEach(([title,desc,price,kind],i)=>{
      const value=kind||i+1, mine=owned[key]?.includes(value);
      const active=s[slot[key]]===value, btn=document.createElement('button');
      btn.append(el('b',title),el('small',desc),el('strong',key==='Z'?'抽一次':active?'已装备':mine?'换上':price+' 金币'));
      btn.disabled=active;
      btn.addEventListener('click',()=>{
        if(key==='Z'){
          if(!i&&!s.tickets){note='还没有券，先去收木场交一趟货';cue('deny');return draw()}
          const byCar=Math.hypot(s.x-s.truck.x,s.y-s.truck.y)<8;
          if(i&&!s.carrying&&!(byCar&&s.cargo.length)){note='请扛一根木材过来，或将货车开到店门口';cue('deny');return draw()}
          if(!i)s.tickets--;else if(s.carrying)s.carrying=null;else s.cargo.pop();
          cue('prize');const r=Math.random();
          if(r<.28){s.belt=(s.belt||0)+2;note='抽到两条绑带，颠簸时自动护住木头'}
          else{const n=r<.4?26:r<.72?12:7;s.coins+=n;note='抽到 '+n+' 枚金币！'}
        }else{
          if(!mine&&s.coins<price){note='还差 '+(price-s.coins)+' 枚金币';cue('deny');return draw()}
          if(key==='V'&&s.cargo.length){note='换车前先交货';cue('deny');return draw()}
          if(!mine){s.coins-=price;owned[key].push(value)}
          cue(mine||!price?'equip':'buy');
          s[slot[key]]=value;
          if(key==='V'){
            s.capacity=[1,2,2,3,3,6][i];s.truck.speed=0;
            if(!s.driving)Object.assign(s.truck,{x:layout.nodes["2"].x,y:layout.nodes["2"].y,yaw:Math.PI/2});
          }
          note='已装备「'+title+'」';
        }
        draw();
      });
      menu.querySelector('section').append(btn);
    });
  }
  return ()=>{if(s.shop&&current!==s.shop){current=s.shop;cue('shopOpen');note='';draw();layer.classList.add('active');layer.setAttribute('aria-hidden','false');menu.querySelector('button').focus()}return !!current};
}
