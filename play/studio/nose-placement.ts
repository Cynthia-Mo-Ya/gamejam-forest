// The portrait atlas and the handheld both use indices into the original
// expression sheets. Three eye shapes require extra space around the nose.
export function nosePlacement(eyes:number,nose:number){
  let x=0,y=[0,.273,.247,.270][nose],height=[.06,.063,.088,.061][nose];
  if(nose===2&&eyes===1){x=.017;y=.242;height=.123}
  else if(nose===1&&eyes===5){x=.006;y=.262}
  else if(eyes===3){
    x=-.003;
    if(nose!==2){y=.274;height*=.93}
  }
  return {x,y,height,width:height*58/46};
}
