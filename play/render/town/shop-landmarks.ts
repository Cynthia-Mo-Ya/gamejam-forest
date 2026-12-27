import {type Batch,type Facade} from './building-batch.ts';
import {white,concrete} from './building-atlas.ts';
import {cream,iron,oak,edge,brass,type Store} from './shop-models.ts';
import {roofSkin,relief,sheet} from './shop-surfaces.ts';

const {sin,cos,PI}=Math;

// Rooflines refer to the trades below. Timber mill, pet lodge, tailor's false
// front and festival kiosk each have a separate silhouette.
export function landmark(b:Batch,shop:Store,front:Facade,bounds:number[]){
  const [x0,z0,x1,z1]=bounds,cx=(x0+x1)/2,cz=(z0+z1)/2;
  const {kind,paint,trim,tin}=shop;
  const disc=relief.bind(null,b,front);
  function brick(x:number,z:number,h:number){
    const stack=b.facade(x,z);
    stack.box(0,h-1.402,0,1.089,3.088,.912,0xe1a074);
    for(let j=0;j<9;j++){
      const shift=j%2?.149:-.149;
      for(const s of [-1,1]){
        const w=.553+s*shift;
        stack.box(s*(.553-w*.5),h-.326*j,0,w-.013,.301,.949,j%3?0xb25a36:0x9c4729,concrete);
      }
      for(const side of [-1,1])stack.box(.557*side,h-.326*j,shift,.021,.302,.023,0xdd9869);
    }
    stack.box(0,h+.211,0,1.317,.29,1.101,edge);
    stack.box(0,h+.559,0,.811,.475,.654,iron);
    stack.box(0,h+.831,0,1,.132,.831,iron);
  }
  if(kind==='tools'){
    // Taller sawmill roof monitor, kiln stack and iron axe medallion.
    brick(cx-4.7,cz-.4,8.361);
    front.box(0,6.717,-4.745,6.32,1.826,2.58,oak,b.wood());
    front.box(0,7.671,-4.745,6.893,.263,3.241,trim,sheet);
    front.box(0,7.499,-4.745,6.618,.105,3.018,cream,b.wood());
    for(let k=-5;k<=5;k++)front.box(.596*k,7.831,-4.745,.054,.067,3.22,tin);
    for(let k=-3;k<=3;k++){
      front.box(k*.821,6.997,-3.392,.792,.768,.144,cream);
      front.panel(k*.821,6.997,-3.306,.643,.591,iron);
    }
    for(let i=0;i<5;i++)front.box(0,4.001+.285*i,.389,4.163,.284,.257,edge,b.wood(),0,1+b.r()*.23);
    for(const side of [-1,1]){
      front.box(side*1.958,4.581,.535,.131,1.436,.107,brass);
      // Handles cross at different depths; a flared blade, sloped cheeks
      // and a bright steel edge make the axe readable over the shop name.
      const d=side<0?.64:.77;
      front.box(0,4.461,d,2.743,.141,.108,0xf8c67e,b.wood(),side*.59);
      front.box(side*1.022,5.147,d,.429,.398,.207,0x55504d,white,side*.59);
      const p=(u:number,v:number,z:number)=>front.point(side*(1.022+.831*u+.557*v),5.147+.557*u-.831*v,d+z);
      for(const [v,V,w,W,col] of [[.112,.518,.173,.413,0x6c6a60],[.518,.677,.413,.461,0xffefca]]){
        b.quad([p(-w,v,.106),p(w,v,.106),p(W,V,.072),p(-W,V,.072)],col);
        for(const t of [-1,1])b.quad([p(t*w,v,.106),p(t*W,V,.072),p(t*W,V,-.085),p(t*w,v,-.085)],col,white,.67);
        b.quad([p(-W,V,.072),p(W,V,.072),p(W,V,-.085),p(-W,V,-.085)],col,white,.69);
      }
      disc(side*1.022,5.147,d+.103,.071,.071,.044,brass,8);
    }
  }else if(kind==='pets'){
    brick(cx+4.73,cz+1.472,7.875);
    // Forward-facing peaked dormer and a round, relief paw crest.
    front.box(0,4.437,-1.66,5.783,1.777,4.792,0x87654f,b.wood());
    b.quad([front.point(-2.891,5.228,.733),front.point(2.891,5.228,.733),
      front.point(.005,6.989,.733),front.point(-.005,6.989,.733)],0x9a805f);
    for(const side of [-1,1]){
      front.box(side*1.532,6.002,-1.732,3.812,.211,5.361,tin,white,-side*.542);
      front.box(side*1.532,6.002,.977,3.976,.248,.211,cream,b.wood(),-side*.542);
      front.box(side*2.682,4.45,.815,.306,1.72,.221,oak,b.wood());
      front.box(side*2.231,4.415,.815,1.428,.162,.188,oak,b.wood(),-side*.746);
    }
    roofSkin(b,front,3.163,5.078,1.897,5.361,tin,true,-1.732);
    front.box(0,7.142,-1.652,.219,.171,5.531,trim,b.wood());
    disc(0,5.154,.721,1.31,1.31,.196,0xc17837,28);
    disc(0,5.154,.914,1.245,1.245,.073,cream,28);
    disc(0,5.154,.984,1.138,1.138,.096,trim,28);
    disc(0,4.886,1.077,.56,.397,.139,0xffda9f);
    for(const side of [-1,1]){
      disc(side*.585,5.322,1.077,.181,.237,.129,cream,12);
      disc(side*.202,5.642,1.077,.176,.264,.134,cream,12);
      disc(side*1.196,5.154,.987,.046,.046,.033,brass,8);
    }
  }else if(kind==='denim'){
    // Western-style stepped parapet with raised stitching and a jeans crest.
    for(let j=0;j<3;j++){
      const top=5.127+.699*j,w=12.36-j*2.881;
      const bottom=j?5.127+.699*(j-1):3.729;
      const strips=j?2:4;
      const strip=(top-bottom)/strips;
      for(let i=0;i<strips;i++)for(const side of [-1,1]){
        front.box(side*w/4,bottom+(i+.5)*strip,.611-.089*j,w/2,strip-.01,.302,paint,b.wood(),0,.9+.23*b.r());
      }
      front.box(0,top,.626-.089*j,w+.35,.221,.437,cream,b.wood());
      front.box(0,top-.144,.71-.089*j,w+.093,.072,.341,trim);
    }
    for(let j=0;j<7;j++)front.box(0,3.898+j*.366,.891,5.754,.362,.257,trim,b.wood());
    for(const side of [-1,1]){
      front.box(side*2.712,4.984,1.036,.096,2.441,.101,brass);
      front.box(side*1.866,5.026,1.036,.841,.128,.089,cream);
      front.box(side*1.864,4.773,1.036,.467,.075,.087,cream);
      front.box(side*.39,4.978,1.135,.616,1.63,.232,0x448ab4,concrete,side*.125);
      front.box(side*.484,4.233,1.27,.656,.211,.143,0xbacfcf,concrete,side*.125);
      for(let j=0;j<8;j++)front.panel(side*(.702-j*.021),4.42+j*.157,1.257,.025,.087,0xffd598);
      for(let j=0;j<9;j++)front.panel(side*(.845+j*.186),5.957,1.025,.114,.038,brass);
      front.box(side*.361,5.342,1.291,.362,.367,.149,0x246784);
      front.box(side*.353,5.252,1.374,.327,.075,.076,brass);
    }
    front.box(0,5.694,1.121,1.378,.327,.322,0x80afbb);
    front.box(0,5.747,1.326,1.327,.127,.093,0xaa5f34);
    front.box(0,5.742,1.404,.246,.186,.074,brass);
  }else{
    // An enamel wheel with alternating lacquer insets and a turned hub.
    for(let j=0;j<5;j++)front.box(0,4.01+j*.316,.417,3.734,.313,.208,trim,b.wood());
    disc(0,4.877,.511,.977,.977,.139,0x803f28,32);
    disc(0,4.877,.648,.931,.931,.071,brass,32);
    disc(0,4.877,.718,.819,.819,.041,edge,32);
    for(let j=0;j<12;j++){
      const a=j*PI/6;
      const at=(r:number,t:number)=>front.point(r*cos(a+t),4.877+r*sin(a+t),.764);
      b.quad([at(.146,-.231),at(.745,-.231),at(.745,.231),at(.146,.231)],[0xe34b27,0xffd382,0x2a7368][j%3]);
      disc(.866*cos(a),4.877+.866*sin(a),.713,.041,.041,.033,cream,8);
    }
    disc(0,4.877,.76,.222,.222,.087,brass);
    disc(0,4.877,.842,.129,.129,.071,cream,10);
    for(const s of [-1,1]){
      front.box(s*1.436,4.68,.542,.353,.353,.071,brass,white,PI/4);
      front.box(s*1.436,4.68,.589,.169,.169,.046,cream,white,PI/4);
    }
  }
}
