import vehicles from '../../content/vehicles.json' with {type:'json'};

// A piece is worth its full species price once it is physically at the mill.
export function sellLog(basePrice:number|undefined) {
  return basePrice!==undefined&&Number.isFinite(basePrice)?Math.floor(Math.max(0,basePrice)):0;
}

// Effective drivetrain inertia sets the response to each additional kg.
// It is not a payload limit. A heavier stack still changes braking distance.
const inertia=Object.fromEntries(vehicles.map(vehicle=>[vehicle.id,vehicle.inertia]));
type Drive=Partial<Pick<typeof vehicles[number],'id'|'speed'|'launch'>>;
export function vehicleHandling(mass:number,speed=0,ride:Drive={}) {
  const ratio=Math.max(0,mass)/(inertia[ride.id??0]??130);
  const launch=(ride.launch??10)/(1+ratio);
  const brake=15/(1+.82*ratio);
  return {launch,brake,topSpeed:ride.speed??12,brakeDistance:speed*speed/(2*brake)};
}
