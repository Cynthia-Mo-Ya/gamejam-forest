shader_type canvas_item;
float grain(vec2 xy){
    vec3 p=fract(vec3(xy.xyx)*vec3(.1031,.1030,.0973));
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
}
void fragment(){
    vec2 p=FRAGCOORD.xy;
    float n=grain(floor(p))*.72+grain(floor(p/vec2(4.,2.)))*.28;
    COLOR=vec4(.20,.16,.09,.027*n);
}
