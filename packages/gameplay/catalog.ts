import {check,positive,label} from './content-check.ts';
import trees from '../../content/trees.json' with {type:'json'};
import tools from '../../content/tools.json' with {type:'json'};

export type Timber = typeof trees[number];
export type Tool = typeof tools[number];
export type Stroke = NonNullable<Tool['stroke']>;

// Shop order is authored. Tool ids index animations and damage independently.
export function readCatalog(species: Timber[], stock: Tool[]) {
  const wood: Record<string, Timber> = Object.create(null);
  const byId: Tool[] = [];
  const strokes: Record<number, Stroke> = {};
  for (const item of species) {
    const {id, name, value, hp, radius, noise, regrowthMinutes} = item;
    check(label(id) && /^[a-z][a-z0-9_-]*$/.test(id) && !wood[id], 'trees.id ' + id);
    check(label(name) && positive(hp) && Number.isInteger(hp) &&
      positive(value) && Number.isInteger(value), id + '.name/hp/value');
    check(positive(noise) && radius >= .19 && radius <= .32, id + '.noise/radius');
    check(Array.isArray(regrowthMinutes) && regrowthMinutes.length === 2 && regrowthMinutes.every(positive) &&
      regrowthMinutes[0] <= regrowthMinutes[1], id + '.regrowthMinutes');
    wood[id] = item;
  }
  for (const kind of ['birch','oak','pine','maple']) check(!!wood[kind], 'trees.' + kind);
  let last = -1;
  for (const item of stock) {
    const {id, name, price, detail, damage, noise, action, tapInterval, stroke} = item;
    check(Number.isInteger(id) && id >= 0 && id < stock.length && !byId[id], 'tools.id ' + id);
    check(label(name) && label(detail) && label(action), name + '.name/detail/action');
    check(Number.isInteger(price) && price > last && (id === 0) === (price === 0), name + '.price');
    check(positive(damage) && Number.isInteger(damage) && positive(noise), name + '.damage/noise');
    if (stroke) {
      check(positive(stroke.duration) && positive(stroke.reach) && positive(stroke.contact) &&
        stroke.contact < 1 && (stroke.saw === undefined || typeof stroke.saw === 'boolean'), name + '.stroke');
      strokes[id] = stroke;
    }
    check(stroke?.saw ? tapInterval === undefined : positive(tapInterval ?? 0), name + '.tapInterval');
    byId[id] = item;
    last = price;
  }
  check(stock[0]?.id === 0 && !!byId[6], 'tools.hand/glove');
  return { wood, byId, strokes };
}

export const {wood: timber, byId: toolsById, strokes} = readCatalog(trees, tools);
export const catalog = tools.map<[string,string,number,number]>(
  ({name,detail,price,id}) => [name,detail,price,id]
);
