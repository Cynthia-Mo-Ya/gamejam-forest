import layout from '../design/layout.json' with {type:'json'};
import stones from '../design/river-stones.json' with {type:'json'};

export async function loadValleyLayout(){
  return structuredClone({...layout,stones});
}
