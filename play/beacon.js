import * as T from './vendor/three.module.min.js';

// One translucent landmark per request. No heading arrows or road breadcrumbs.
export function destinationLight(scene,ground){
  const column=new T.Group();
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,depthTest:false,side:T.FrontSide,
    uniforms:{time:{value:0},fade:{value:0}},
    vertexShader:`
      varying vec2 panel;
      varying float rim;
      void main(){
        panel=uv;
        vec4 eye=modelViewMatrix*vec4(position,1.);
        rim=1.-abs(dot(normalize(normalMatrix*normal),normalize(eye.xyz)));
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      uniform float time,fade;
      varying float rim;
      varying vec2 panel;
      void main(){
        float glow=pow(rim,2.);
        float stripe=pow(.5+.5*cos(panel.x*100.531+time*.4),8.);
        float pulse=pow(max(0.,cos(panel.y*36.-time*4.)),16.);
        float intensity=(.25+.42*glow+.055*stripe+.09*pulse)*(1.-smoothstep(.56,1.,panel.y));
        vec3 color=mix(vec3(.008,.57,.91),vec3(.65,1.,.98),glow+.15*stripe);
        gl_FragColor=vec4(color,fade*intensity);
        #include <colorspace_fragment>
      }`
  });
  const pillar=new T.Mesh(new T.CylinderGeometry(1,1,1,72,1,true),material);
  pillar.renderOrder=99;
  const ring=new T.Mesh(new T.RingGeometry(.94,1,72),new T.MeshBasicMaterial({
    color:0x62f9fd,transparent:true,side:T.DoubleSide,depthWrite:false,fog:false}));
  ring.rotation.x=-Math.PI/2;
  column.add(pillar,ring);scene.add(column);
  return (s,time)=>{
    const b=s.beacon;
    column.visible=!!b;
    if(!b)return;
    const dist=Math.hypot(s.x-b.x,s.y-b.y);
    const radius=b.board?1.2:b.stage===1?3.6:b.stage===2?3:7.5;
    // Cap the base below the terrain. Never paint the player's entire view blue.
    column.position.set(b.x-96,ground(b.x,b.y)+.15,b.y-64);
    pillar.scale.set(radius,148,radius);pillar.position.y=69;
    ring.scale.setScalar(radius*(.96+.035*Math.sin(time*4)));
    const fade=Math.min(1,b.time*2.4,(7-b.time)*5+.18);
    ring.material.opacity=.88*fade;
    material.uniforms.fade.value=fade*T.MathUtils.smoothstep(dist,radius,radius+4);
    material.uniforms.time.value=time;
  };
}
