import type {Node} from 'three/webgpu';
import {sRGBTransferOETF,sRGBTransferEOTF,modelViewMatrix,reference,materialColor} from '../vendor/three.tsl.min.js';

// r187's declarations omit the result sizes of the colour transfer functions,
// indexed matrix and per-object reference reads. Keep those shapes here.
export type Float=Node<'float'>;
export type Vec2=Node<'vec2'>;
export type Vec3=Node<'vec3'>;
export type Vec4=Node<'vec4'>;
export const toDisplay=(color:Vec3|Node<'color'>)=>sRGBTransferOETF(color) as Vec3;
export const toLinear=(color:Vec3)=>sRGBTransferEOTF(color) as Vec3;
export const viewColumns=modelViewMatrix as typeof modelViewMatrix&{element(index:number):Vec4};

export function materialScars(){
  const scars=reference('material.userData.scars','vec4',null);
  return scars as typeof scars&{element(index:Node):Vec4};
}

// MaterialNode.COLOR includes texel alpha when the source has a map.
export const mappedColor=materialColor as typeof materialColor&{a:Float};
