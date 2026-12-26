// esbuild injects this binding at call sites without modifying Object.
function owns(object:object,key:PropertyKey){return Object.prototype.hasOwnProperty.call(object,key)}
export {owns as 'Object.hasOwn'};
