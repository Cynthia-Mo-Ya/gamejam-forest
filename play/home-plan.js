// Map metres. The front door is still H (27,95). The rug alongside the bed
// leads west into the back hall, then south to the original east-facing exit.
export const bedside={x:22,y:91.25,yaw:Math.PI};

// World-space footprints from cottage.glb. The player solver adds its own
// radius. The camera also uses the height above the floor to see over tables.
const box=(label,x0,y0,x1,y1,height)=>({label,x0,y0,x1,y1,height});
export const homeObstacles=[
  // Rear wall, bedroom partition and the two returns framing the open passage.
  box('Cabin_Back',13,89,13.56,101,4.08),
  box('Cabin_Side',17.8,89,26.55,89.52,4.08),
  box('Cabin_Partition',17.79,93.94,26.85,94.18,4.08),
  box('Cabin_Return',17.57,89.35,18.11,90.29,4.08),
  box('Cabin_Return',17.57,93.17,18.11,94.11,4.08),
  box('Cabin_Books',18.07,89.5,21.54,90.03,3.76),
  box('Cabin_Books',17.97,93.43,19.77,93.96,3.76),
  box('Cabin_Bed',19.98,92.25,24.8,93.91,1.08),
  box('Cabin_Headboard',24.6,92.39,24.8,93.88,1.39),
  box('Cabin_Desk',24.91,89.67,26.38,92.29,1.11),
  box('Cabin_Chair',23.61,90.32,24.79,91.21,1.51),
  // Living room, facing the hall.
  box('Cabin_Cabinet',13.69,96.41,16.23,97.38,1.37),
  box('Cabin_Books',13.5,97.44,15.08,99.75,2.88),
  box('Cabin_Cabinet',13.69,99.8,16.23,100.77,1.37),
  box('Cabin_Sofa',18.66,99.18,24.04,100.8,1.59),
  box('Cabin_TeaTable',19.75,97.39,22.87,98.58,.72),
  // Front entry. The door leaf and latch project into the yard.
  box('Cabin_Window',26.54,89,27,93.94,4.08),
  box('Cabin_Jamb',26.74,93.92,27.36,94.17,3.17),
  box('Cabin_Jamb',26.74,95.83,27.36,96.08,3.17),
  box('Cabin_Window',26.55,97.06,27,99.94,4.08)
];

// Clip the third-person camera against the bedroom divider and tall shelves.
export function cottageReach(x,y,cx,cy){
  let reach=1;
  for(const b of homeObstacles){
    if(b.height<1.8)continue;
    let near=0,far=reach;
    for(const [start,d,lo,hi] of [[x,cx-x,b.x0-.16,b.x1+.16],[y,cy-y,b.y0-.16,b.y1+.16]]){
      if(Math.abs(d)<1e-7){
        if(start<lo||start>hi)far=-1;
      }else{
        const a=(lo-start)/d,c=(hi-start)/d;
        near=Math.max(near,Math.min(a,c));
        far=Math.min(far,Math.max(a,c));
      }
    }
    if(near<=far)reach=near;
  }
  return reach;
}
