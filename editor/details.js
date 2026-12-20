export const detailLabels = {
  rideBody:'车身', rideGlass:'车窗与后视镜', rideSeat:'坐垫', rideBed:'货箱与护栏',
  rideFrame:'车架与五金', rideLamp:'车灯与饰件', rideRear:'尾灯', rideTire:'轮胎', rideHub:'轮毂',
  deckGrip:'板面', deckStripe:'板面条纹', deckWood:'夹层木板', deckBack:'板底', deckWheel:'滑轮',
  liftBody:'舱体', liftTrim:'装饰条', liftRig:'吊架', liftBase:'底座与立柱'
};

// tools/vehicles writes solid sRGB paint IDs into normalized linear COLOR_0.
// Recover the palette ID so a paint stays together on corners and bevels.
const panels = new Map();
function assign(key,...colors) {
  for (const hex of colors) panels.set(hex,key);
}
assign('rideBody',0x5794a9,0x50705b,0x547a64,0xdf6a40,0xe86f44,0x87381f,0xcf5d36,
  0xb83f33,0xca5041,0x873027);
assign('rideGlass',0x98b1c7,0x59809a,0x7093a6,0x354f68,0x6484a1,0x526f8b,0x59758f);
assign('rideSeat',0x9f512c,0xa65932);
assign('rideLamp',0xfff6dc,0xfa8a16,0xffe5b7,0xec8d23,0xffefd6,0xf69517,0xffe8be,
  0xffe6bf,0xc8b394,0xffb342);
assign('rideRear',0xcf3333,0xd7372a,0xcc3027,0xb52e22);
assign('rideBed',0xba7641,0x64816b,0x576a7e);
assign('rideFrame',0x355761,0x364052,0x282d37,0xc7b8ab,0xdecdbf,0x355340,0x303a37,
  0x30313b,0x55565b,0x474952,0x373940,0x34353a,0x49515c,0x737b89,0x2e3745,
  0x45566a,0x19222c,0x334252,0xafafb6,0x232e3b,0x8ba0b9);

const deck = new Map([
  [0x272936,'deckGrip'],[0xe27635,'deckStripe'],[0xe4a268,'deckWood'],
  [0xffd5a0,'deckWood'],[0x3b6067,'deckBack'],[0xed7124,'deckWheel']
]);
const cable = new Map([
  [0xc64b31,'liftBody'],[0xf6e1b4,'liftTrim'],[0x57666a,'liftRig'],
  [0xf2b14c,'liftRig'],[0x233e3c,'liftBase']
]);
const tire = new Set([0x2b2d36,0x282d37,0x2c2c30,0x30313a]);

export function detailRegion(item,mesh,i,color) {
  // Doudou has a single paint. Each guardian uses one textured coat and a
  // shader recolor ramp. Neither model has separate editable vertex paints.
  if(item.category!=='载具')return '';
  const hex=color.getHex();
  if(item.id==='skate')return deck.get(hex)||'rideFrame';
  if(item.id==='cable-car'||item.id==='cable-tray')return cable.get(hex)||'';
  if(!item.id.startsWith('ride-'))return '';
  if(mesh.name.startsWith('Wheel_'))return tire.has(hex)?'rideTire':'rideHub';
  if(item.id==='ride-6'&&(mesh.name==='Trailer'||mesh.name==='Tailgate')&&
      (hex===0x45566a||hex===0x334252))return 'rideBed';
  return panels.get(hex)||'';
}
