import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('步行、伐木和乘车均不恢复工具、载具、时速常驻面板',()=>{
  for(const path of ['../index.html','./hud.js','./hud.css']){
    const source=readFileSync(new URL(path,import.meta.url),'utf8');
    const oldPanel=source.match(/\brg-(?:gear|carry)\b|\brefs\.gear\b|\bkm\s*\/\s*h\b|时速/i);
    if(oldPanel)assert.fail(`${path} 中发现旧面板标记「${oldPanel[0]}」。请移除常驻状态条，保留按需操作提示。`);
  }
});
