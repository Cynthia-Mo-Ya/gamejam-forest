// Only fill gaps on an older embedded browser. Modern engines use native APIs.
function missing(proto,key,value){
  if(!proto[key])Object.defineProperty(proto,key,{value,writable:true,configurable:true});
}
missing(Array.prototype,'at',function(index){
  const i=Math.trunc(index)||0;
  return this[i<0?this.length+i:i];
});
missing(Array.prototype,'findLast',function(test,scope){
  for(let i=this.length-1;i>=0;i--)if(test.call(scope,this[i],i,this))return this[i];
});
missing(Element.prototype,'replaceChildren',function(...nodes){
  this.textContent='';
  this.append(...nodes);
});
missing(CanvasRenderingContext2D.prototype,'roundRect',function(x,y,w,h,r){
  // The station signs only use positive rectangles with one radius.
  this.moveTo(x+r,y);
  this.arcTo(x+w,y,x+w,y+h,r);
  this.arcTo(x+w,y+h,x,y+h,r);
  this.arcTo(x,y+h,x,y,r);
  this.arcTo(x,y,x+w,y,r);
  this.closePath();
});
const media=Object.getPrototypeOf(matchMedia('all'));
if(!media.addEventListener){
  missing(media,'addEventListener',function(type,fn){if(type==='change')this.addListener(fn)});
  missing(media,'removeEventListener',function(type,fn){if(type==='change')this.removeListener(fn)});
}
