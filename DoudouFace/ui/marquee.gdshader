shader_type canvas_item;
render_mode unshaded;

uniform sampler2D art : filter_linear, repeat_disable;
uniform vec2 origin;
uniform vec2 extent;
uniform float tilt;
uniform float elapsed=-1.;

void fragment() {
    vec2 p=(UV-.5)*extent;
    // The original drawing has lettering baked into the yellow plastic.
    // Sample the clear strips just above and below it, following the lid's tilt.
    vec2 axis=vec2(cos(tilt),sin(tilt));
    vec2 along=origin+axis*p.x;
    vec2 across=vec2(-axis.y,axis.x);
    vec2 texel=1./vec2(textureSize(art,0));
    vec3 above=texture(art,(along-across*46.)*texel).rgb;
    vec3 below=texture(art,(along+across*46.)*texel).rgb;
    vec3 shell=mix(above,below,smoothstep(-46.,46.,p.y));
    vec2 fade=1.-smoothstep(vec2(153.,39.),vec2(163.,46.),abs(p));

    p.x+=.061*p.y;
    vec2 resolution=vec2(textureSize(TEXTURE,0));
    vec2 cell=(p/vec2(302.,57.)+.5)*resolution;
    vec2 uv=(floor(cell)+.5)/resolution;
    float stamp=texture(TEXTURE,uv).a;
    float halo=0.;
    for(int i=0;i<8;i++){
        float a=float(i)*.785398;
        vec2 delta=vec2(cos(a),sin(a))/resolution;
        halo+=texture(TEXTURE,uv+delta*1.7).a*.092+texture(TEXTURE,uv+delta*3.4).a*.033;
    }
    // A single warm sweep switches on the lettering without a panel or a rim.
    float age=elapsed-UV.x*.38;
    float on=smoothstep(-.03,.13,age);
    float gleam=on*(1.-smoothstep(.12,.41,age));
    float glow=on*(.75+.06*sin(elapsed*3.2))+gleam*.5;
    vec3 under=mix(shell,vec3(1.,.992,.745),min(1.,glow*halo*2.5));
    vec3 ink=mix(shell*.73,vec3(.097,.226,.226),on);
    ink=mix(ink,vec3(1.,.979,.66),gleam);
    COLOR=vec4(mix(under,ink,smoothstep(.04,.87,stamp)),fade.x*fade.y);
}
