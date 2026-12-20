// A piece is worth its full species price once it is physically at the mill.
export function sellLog(basePrice) {
  return Number.isFinite(basePrice)?Math.floor(Math.max(0,basePrice)):0;
}

// Effective drivetrain inertia sets the response to each additional kg.
// It is not a payload limit. A heavier stack still changes braking distance.
const inertia={3:42,4:68,5:130,6:340};
export function vehicleHandling(mass, speed=0, ride={}) {
  const ratio=Math.max(0,mass)/(inertia[ride.id]??130);
  const launch=(ride.launch??10)/(1+ratio);
  const brake=15/(1+.82*ratio);
  return {launch,brake,topSpeed:ride.speed??12,brakeDistance:speed*speed/(2*brake)};
}
