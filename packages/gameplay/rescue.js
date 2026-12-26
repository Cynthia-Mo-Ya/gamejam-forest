// A defeat ID belongs to one player and one fall. Old packets must never
// wake the same player on a later visit to this part of the valley.
export const rescueWindow=60;
export const rescueApex=.55;
export const rescueDive=rescueApex+.55;
export const rescueImpact=rescueDive+.16;
export const rescueDuration=rescueImpact+1.09;

// One landing, a short hold under the helper's weight, then a spring
// past the resting shape. Both players sample the same animation clock.
export function rescueSquash(elapsed){
  const t=elapsed-rescueImpact;
  if(!(t>0)||t>=.76)return 0;
  if(t<.07)return ease(t/.07);
  if(t<.22)return 1;
  if(t<.41)return 1-1.22*ease((t-.22)/.19);
  const u=(t-.41)/.35;
  return -.22*Math.cos(2*Math.PI*u)*(1-u)**2;
}
const ease=u=>u*u*(3-2*u);

export function awaitingRescue(s){
  return s?.hp===0&&!s.defeat?.returning&&s.defeat?.elapsed>=0&&s.defeat.elapsed<rescueWindow;
}

// Measure to the segment from feet to chest so approaching from either
// end of a prone player works. Both players and the server check reach.
export function canRescue(a,b){
  if(!awaitingRescue(b)||b.defeat.elapsed<.55||b.vertical||!(a?.hp>0)||a.defeat||
    a.driving||a.passenger||a.skating||a.carrying||a.carryingKind||a.rideHome||a.mapOpen||
    a.reaction||a.dodge||a.repelTime||a.snapTime||a.vertical)return false;
  const x=a.x-b.x,y=a.y-b.y,c=Math.cos(b.yaw),s=Math.sin(b.yaw);
  const along=Math.max(0,Math.min(1,-x*c-y*s));
  return Math.hypot(x+along*c,y+along*s)<=2.05;
}
