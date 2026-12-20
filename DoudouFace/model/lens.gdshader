shader_type canvas_item;
uniform float zoom_amount=0.;
void fragment(){
    vec4 model=texture(TEXTURE,UV);
    // The feet leave the frame as the camera moves in. Move the graphite
    // shadow out with them and let the illustrated bezel crop the portrait.
    vec2 pixel=UV/ TEXTURE_PIXEL_SIZE;
    vec2 center=vec2(.5/TEXTURE_PIXEL_SIZE.x,533.+zoom_amount*180.);
    float d=length((pixel-center)/vec2(177.,20.));
    float shade=.14*(1.-smoothstep(.95,1.04,d))+.10*(1.-smoothstep(.72,.81,d));
    float opacity=model.a+shade*(1.-model.a);
    vec3 floor_color=vec3(.25,.19,.12);
    vec3 color=(model.rgb*model.a+floor_color*shade*(1.-model.a))/max(opacity,.0001);
    COLOR=vec4(color,opacity);
}
