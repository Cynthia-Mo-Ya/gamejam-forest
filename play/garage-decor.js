import {rides,showroom} from './fleet.js';
import * as T from './vendor/three.module.min.js';

const timber=0x746e61,sage=0x394e49,linen=0xefe9d8,brass=0x998769;
const diffuser=new T.MeshBasicMaterial({color:0xdad8cc});

// Small enamel model plates on the existing front bumpers. They move
// with the layout, not with the price tag that faces the customer.
const plates={3:[.68,.746,.46],4:[.985,.746,.5],5:[1.953,.516,.86],6:[4.222,.594,1.03]};
export function garageShop(r,layout){
  for(const {id,dx,dy,yaw} of showroom(layout)){
    const [forward,height,w]=plates[id],angle=Math.PI/2-yaw;
    const u=dy+forward*Math.sin(yaw),v=dx+forward*Math.cos(yaw);
    r.round(sage,u,v,height,.044,w*.31,w,.012).rotation.y=angle;
    r.sign(rides[id].name,u+.023*Math.sin(yaw),v+.023*Math.cos(yaw),height,w,w*.31,sage,linen,angle);
  }

  // One painted timber board on the front tie beam.
  for(const u of [-2.36,2.36])r.add(brass,u,.2,6.75,.14,.42,.22);
  r.round(timber,0,.02,6.95,6.26,1.62,.24,.055);
  r.sign(r.title,0,-.11,6.95,6.14,1.5,sage,linen);

  // One recessed light above each vehicle, with a longer fixture over the semi.
  for(const [u,v,length] of [[-6.8,1,2.8],[3.15,1,1.6],[7.75,1,2],[3.92,2,4.8]]){
    const depth=v*r.depth/3;
    r.add(sage,u,depth,6.38,length,.16,.36);
    r.add(linen,u,depth,6.29,length-.16,.04,.24).material=diffuser;
  }
}
