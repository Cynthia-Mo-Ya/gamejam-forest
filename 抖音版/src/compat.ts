// Only fill gaps on an older embedded browser. Modern engines use native APIs.
function missing(proto:object,key:string,value:unknown){
  if(!Reflect.get(proto,key))Object.defineProperty(proto,key,{value,writable:true,configurable:true});
}
missing(Array.prototype,'at',function(this:unknown[],index:number){
  const i=Math.trunc(index)||0;
  return this[i<0?this.length+i:i];
});
missing(Array.prototype,'findLast',function(this:unknown[],test:(item:unknown,index:number,items:unknown[])=>unknown,scope?:unknown){
  for(let i=this.length-1;i>=0;i--)if(test.call(scope,this[i],i,this))return this[i];
});
missing(Element.prototype,'replaceChildren',function(this:Element,...nodes:(Node|string)[]){
  this.textContent='';
  this.append(...nodes);
});
missing(CanvasRenderingContext2D.prototype,'roundRect',function(this:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,r:number){
  // The station signs only use positive rectangles with one radius.
  this.moveTo(x+r,y);
  this.arcTo(x+w,y,x+w,y+h,r);
  this.arcTo(x+w,y+h,x,y+h,r);
  this.arcTo(x,y+h,x,y,r);
  this.arcTo(x,y,x+w,y,r);
  this.closePath();
});
const media:MediaQueryList=Object.getPrototypeOf(matchMedia('all'));
if(!media.addEventListener){
  missing(media,'addEventListener',function(this:MediaQueryList,type:string,fn:(event:MediaQueryListEvent)=>void){if(type==='change')this.addListener(fn)});
  missing(media,'removeEventListener',function(this:MediaQueryList,type:string,fn:(event:MediaQueryListEvent)=>void){if(type==='change')this.removeListener(fn)});
}
