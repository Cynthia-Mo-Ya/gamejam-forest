import {test} from 'node:test';
import assert from 'node:assert/strict';
import layout from '../design/layout.json' with {type:'json'};
import vehicles from '../content/vehicles.json' with {type:'json'};
import pets from '../content/pets.json' with {type:'json'};
import garments from '../content/jeans.json' with {type:'json'};
import trees from '../content/trees.json' with {type:'json'};
import tools from '../content/tools.json' with {type:'json'};
import {stock} from '../packages/gameplay/market.ts';
import {readVehicles,rides} from '../packages/gameplay/fleet.ts';
import {readPets} from '../packages/gameplay/pet-catalog.ts';
import {readGarments} from '../packages/gameplay/jeans.ts';
import {readCatalog} from '../packages/gameplay/catalog.ts';

test('地图树种、四家商店和所有展位与配置一致',()=>{
  const {wood}=readCatalog(trees,tools);
  for(const tree of layout.trees)if(tree.kind)assert.ok(wood[tree.kind],tree.kind);
  const shops={L:tools,I:garments,Y:pets,V:vehicles};
  const offers=stock(layout);
  const expected=Object.values(shops).flat().length;
  assert.equal(offers.length,expected);
  assert.equal(new Set(offers.map(o=>o.key)).size,expected);
  for(const [shop,items] of Object.entries(shops)){
    const known=offers.filter(o=>o.shop===shop);
    assert.equal(known.length,items.length);
    for(const {name,id,price} of items){
      const match=known.find(o=>o.id===id);
      assert.ok(match,name);
      assert.equal(match.name,name);
      assert.equal(match.price,price);
      assert.ok(Number.isFinite(match.x)&&Number.isFinite(match.y),name);
      if(shop==='V')assert.equal(rides[id].price,undefined);
    }
  }
});

test('车辆、服装、伙伴拒绝重复编号、不递增定价和无效模型参数',()=>{
  for(const [reader,rows,invalid] of [
    [readVehicles,vehicles,[{speed:0},{launch:-1},{inertia:0},{inertia:NaN},{turn:Infinity},{id:20}]],
    [readGarments,garments,[{stand:garments[0].stand},{range:-4},{touch:''},{id:1}]],
    [readPets,pets,[{duration:0},{damage:1.5},{hits:[[1,0,1],[.5,0,1]]},{hits:[[1,0]]},{hits:[[99,0,0]]}]]
  ]){
    for(const change of [{id:rows[0].id},{price:rows[0].price},{name:''},...invalid]){
      const copy=structuredClone(rows);
      Object.assign(copy[1],change);
      assert.throws(()=>reader(copy),/林场配置无效/);
    }
    assert.throws(()=>reader([]),/林场配置无效/);
  }
});
