// Packing must preserve the exact source tint of every paintable vehicle part.
import {analyzeColors} from '../play/render/scene/palette.js';

const labels = {
    rideBody: '车身',
    rideGlass: '车窗与后视镜',
    rideSeat: '坐垫',
    rideBed: '货箱与护栏',
    rideFrame: '车架与五金',
    rideLamp: '车灯与饰件',
    rideRear: '尾灯',
    rideTire: '轮胎',
    rideHub: '轮毂',
    deckGrip: '板面',
    deckStripe: '板面条纹',
    deckWood: '夹层木板',
    deckBack: '板底',
    deckWheel: '滑轮',
    liftBody: '舱体',
    liftTrim: '装饰条',
    liftRig: '吊架',
    liftBase: '底座与立柱',
};

const parts={
  rideBody:[0x5794a9,0x50705b,0x547a64,0xdf6a40,0xe86f44,0x87381f,0xcf5d36,0xb83f33,0xca5041,0x873027],
  rideGlass:[0x98b1c7,0x59809a,0x7093a6,0x354f68,0x6484a1,0x526f8b,0x59758f],
  rideSeat:[0x9f512c,0xa65932],
  rideLamp:[0xfff6dc,0xfa8a16,0xffe5b7,0xec8d23,0xffefd6,0xf69517,0xffe8be,0xffe6bf,0xc8b394,0xffb342],
  rideRear:[0xcf3333,0xd7372a,0xcc3027,0xb52e22],
  rideBed:[0xba7641,0x64816b,0x576a7e],
  rideFrame:[0x355761,0x364052,0x282d37,0xc7b8ab,0xdecdbf,0x355340,0x303a37,0x30313b,0x55565b,0x474952,0x373940,0x34353a,0x49515c,0x737b89,0x2e3745,0x45566a,0x19222c,0x334252,0xafafb6,0x232e3b,0x8ba0b9],
};
const frame=new Map();
for(const [key,colors] of Object.entries(parts))for(const color of colors)frame.set(color,key);
const board=new Map([
  [0x272936,'deckGrip'], [0xe27635,'deckStripe'], [0xe4a268,'deckWood'],
  [0xffd5a0,'deckWood'], [0x3b6067,'deckBack'], [0xed7124,'deckWheel']
]);
const lift=new Map([
  [0xc64b31,'liftBody'], [0xf6e1b4,'liftTrim'], [0x57666a,'liftRig'],
  [0xf2b14c,'liftRig'], [0x233e3c,'liftBase']
]);
const tires=new Set([0x2b2d36,0x282d37,0x2c2c30,0x30313a]);

function partName(id,name,hex){
  if(id==='skate')return board.get(hex)||'rideFrame';
  if(id==='cable-car'||id==='cable-tray')return lift.get(hex);
  if(!id.startsWith('ride-'))return;
  if(name.startsWith('Wheel_'))return tires.has(hex)?'rideTire':'rideHub';
  if(id==='ride-6'&&(name==='Trailer'||name==='Tailgate')&&(hex===0x45566a||hex===0x334252))return 'rideBed';
  return frame.get(hex);
}

export function vehiclePalette(id,object){
  const {averages}=analyzeColors(object,mesh=>(_,rgb)=>partName(id,mesh.name,rgb.getHex()));
  return Object.fromEntries(Object.entries(averages).map(([name,{color,mean}])=>
    [name,{label:name==='all'?'整体':labels[name], tint:'#'+color.getHexString(), mean}]));
}
