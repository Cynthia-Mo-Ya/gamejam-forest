import type {Quaternion,Vector3} from 'three';

// Three may skip unchanged keyframes. Remember the unmodified mixer sample
// before applying a stride or wingbeat, then undo only those overlay channels.
export function petChannels(){
  const turns:{value:Quaternion;base:Quaternion}[]=[];
  const moves:{value:Vector3;base:Vector3}[]=[];
  function rotation(value:Quaternion){
    turns.push({value,base:value.clone()});
    return value;
  }
  function position(value:Vector3){
    moves.push({value,base:value.clone()});
    return value;
  }
  function capture(){
    for(const {value,base} of turns)base.copy(value);
    for(const {value,base} of moves)base.copy(value);
  }
  function restore(){
    for(const {value,base} of turns)value.copy(base);
    for(const {value,base} of moves)value.copy(base);
  }
  return {rotation,position,capture,restore};
}
