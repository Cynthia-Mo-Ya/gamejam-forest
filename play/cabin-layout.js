// Shared by the scene, collision and landing checks. Metres relative to the
// cabin centre: x, z, width, depth, walkable height (0 = solid), Three.js yaw.
const turn=Math.PI/2;
export const fixtures={
  Bed:[-4.52,-3.88,2.68,3.25,.745,turn],
  Headboard:[-6.11,-3.88,2.86,.16,0,turn],
  Nightstand:[-5.76,-1.96,.58,.56,0,turn],
  Chest:[-2.10,-3.70,1.16,1.07,1.165,turn],
  Desk:[-5.63,.59,3.04,.73,1.11,-turn],
  DeskCup:[-5.60,1.73,.24,.22,1.31,-turn],
  Stool:[-4.74,.30,.72,.56,.46,-turn],
  Table:[-3.61,2.61,1.26,1.10,.89],
  StoolWest:[-4.41,2.61,.48,.48,.46],
  StoolEast:[-2.81,2.61,.48,.48,.46],
  Counter:[-2.065,4.87,5.17,1.04,1.04],
  Kettle:[-4.18,4.86,.66,.51,1.672],
  Pump:[-2.43,5.10,.37,.41,1.62],
  Shelf:[-.12,5.31,1.29,.57,0],
  Fridge:[1.30,4.57,1.23,1.30,0],
  Bookcase:[3.10,3.92,1.83,.59,0,turn],
  Chair:[4.57,3.18,1.45,1.34,.775,.56],
  SideTable:[5.29,2.05,.67,.67,0],
  Entry:[4.78,-5.03,2.05,.77,.69],
  Hat:[4.15,-5.03,.62,.59,1.109]
};
const [x,z,w,,,yaw]=fixtures.Chair;
fixtures.ChairBack=[x+.51*Math.sin(yaw),z+.51*Math.cos(yaw),w,.30,1.325,yaw];

// Offsets run to the right as seen from OUTSIDE each wall. Both the
// timber shell and the indoor view through it use the same openings.
// [offset, width, centre height, optional half height] in metres.
export const eastWindows=[[3.25,1.58,1.72],[-3.25,1.58,1.72]];
export const northWindows=[[4.2,1.35,2.1],[.8,1.35,2.1]];
// Timber walls have a solid bay for the fridge and bookcase, between the
// windows above the sink and beside the reading chair.
export const southWindows=[[-2.02,1.85,1.92],[4.99,1.46,1.77]];
export const cabinDoor=[0,2.4,1,1.85];
export const windowHalfHeight=.68;
