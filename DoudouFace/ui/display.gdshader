shader_type canvas_item;
render_mode unshaded;
uniform mat3 unproject;
uniform sampler2D case_art : filter_linear, repeat_disable;
uniform vec4 rect_uv;
uniform bool upper=false;
uniform float elapsed=0.;
uniform float pixel_strength=1.;

float noise(vec2 p) {
    vec3 q=fract(vec3(p.xyx)*vec3(.1013,.1177,.0973));
    q+=dot(q,q.zxy+31.71);
    return fract((q.x+q.z)*q.y);
}

vec3 signal_bars(float x) {
    float i=floor(fract(x)*8.);
    if(i<1.) return vec3(.88,.96,.89);
    if(i<2.) return vec3(.98,.83,.21);
    if(i<3.) return vec3(.10,.89,.84);
    if(i<4.) return vec3(.27,.75,.44);
    if(i<5.) return vec3(.92,.34,.67);
    if(i<6.) return vec3(.96,.24,.23);
    if(i<7.) return vec3(.19,.27,.77);
    return vec3(.103,.122,.173);
}

// Lost horizontal sync, block noise, then a white raster washing down the glass.
vec3 tuning(vec2 uv,vec2 cell,float t) {
    float frame=floor(t*16.);
    float seed=upper ? 28. : 4.;
    float group=floor(cell.y/6.);
    float jitter=noise(vec2(group,frame+seed));
    float n=noise(cell+vec2(seed,frame*19.));
    float line=noise(vec2(cell.y,frame*3.+seed));
    float roll=fract(uv.y-.46*t+seed*.018);
    float slip=(jitter-.5)*.068+step(.73,jitter)*.19+(line-.5)*.016;
    float tracking=1.-smoothstep(.0,.125,abs(roll-.38));
    vec3 bars=signal_bars(uv.x+slip+tracking*.065);
    float snow=clamp(.32+step(.71,jitter)*.4+.39*tracking+.25*step(.81,uv.y),0.,1.);
    vec3 fuzz=vec3(.11,.14,.19)+n*vec3(.77,.77,.74);
    vec3 rgb=mix(bars,fuzz,snow);
    rgb=mix(rgb,vec3(.035,.054,.098),.76*step(.8,uv.y)*step(.42,line));
    rgb+=.11*(line-.5)+.08*(noise(floor(cell/vec2(7.,2.))+frame)-.5);
    rgb*=1.-.19*step(.92,line);
    return rgb;
}

float dither4(vec2 p) {
    vec2 a=mod(p,2.);
    vec2 b=mod(floor(p*.5),2.);
    float first=2.*abs(a.x-a.y)+a.y;
    float second=2.*abs(b.x-b.y)+b.y;
    return (4.*first+second+.5)/16.-.5;
}

vec3 lcd(vec2 uv,vec2 cell,vec4 ink,vec2 pixels,float t) {
    // Pale luminous LCD substrate with a coarse registration grid.
    vec2 edge=min(uv,1.-uv);
    float inset=min(edge.x*1.72,edge.y);
    float square=upper ? 12. : 19.;
    float grid=max(1.-step(1.,mod(cell.x,square)),1.-step(1.,mod(cell.y,square)));
    float light=1.-clamp(length((uv-vec2(.5,.42))*vec2(.96,.77)),0.,1.);
    vec3 bg=mix(vec3(.61,.878,.875),vec3(.976,1.,.947),light);
    if(!upper) bg=mix(bg,vec3(.84,.968,.922),.39);
    bg-=vec3(.068,.045,.042)*grid*(upper ? .74 : .43);
    bg-=vec3(.044,.022,.023)*smoothstep(.80,.98,uv.y);
    // 2D subviewports accumulate premultiplied colors, including antialiased edges.
    vec3 painted=ink.rgb+bg*(1.-ink.a);
    vec3 rgb=painted;
    if(upper) {
        // Equal channel steps and ordered dithering retain the selected hue.
        vec3 stepped=floor(painted*17.+.5+dither4(cell)*.52)/17.;
        rgb=mix(painted,stepped,.89*pixel_strength*ink.a);
    }
    // LCD line contrast is reduced below two output pixels per row to avoid moire.
    vec2 footprint=fwidth(pixels);
    vec2 contrast=1.-smoothstep(vec2(.40),vec2(.78),footprint);
    float scan=.5+.5*cos(pixels.y*6.283185);
    float wire=.5+.5*cos(pixels.x*6.283185);
    rgb*=1.-.076*scan*contrast.y-.039*wire*contrast.x;
    rgb+=.017*exp(-60.*abs(uv.y-fract(t*.132)*1.4+.2));
    vec3 rim_color=vec3(.041,.173,.192);
    rgb=mix(rgb,rim_color,.29*exp(-max(inset,0.)*38.));
    return rgb;
}

// Retain narrow pen strokes and outline pixels when the full figure is small.
float luminance_over_paper(vec4 c) {
    return dot(c.rgb,vec3(.245,.66,.095))+1.-c.a;
}
vec4 deeper(vec4 a,vec4 b){
    return luminance_over_paper(a)<luminance_over_paper(b) ? a : b;
}

void fragment(){
    vec3 p=unproject*vec3(UV,1.);
    vec2 uv=p.xy/p.z;
    vec2 art_uv=rect_uv.xy+UV*rect_uv.zw;
    vec3 rim=texture(case_art,art_uv).rgb;
    float mask=smoothstep(.24,.74,min(rim.r,min(rim.g,rim.b)));
    vec2 at=art_uv*vec2(textureSize(case_art,0));
    // Follow the ink on the *inside* of the bezel. The outer double strokes
    // have paper highlights that must not pick up the screen color.
    if(upper){
        float ledge=440.5-(at.x-623.)*.020-.307*max(0.,at.x-1179.);
        float high=101.-(at.x-645.)*.027;
        mask*=step(at.y,ledge)*step(high-3.,at.y);
        mask*=step(at.x,1231.5-.052*max(0.,at.y-360.));
        mask*=step(644.-.071*(at.y-100.)-5.,at.x);
    }else{
        float ledge=944.5-.023*(at.x-393.)-.025*max(at.x-750.,0.);
        float high=max(603.-(at.x-390.)*.047,582.);
        mask*=step(high,at.y)*step(at.y,ledge+1.5);
        mask*=step(389.-.222*(at.y-600.),at.x);
        mask*=step(1006.,at.x+at.y);
        mask*=step(at.x,1052.+.254*(at.y-585.));
    }
    vec2 inside=step(vec2(-.012),uv)*step(uv,vec2(1.012));
    // The same homography is used throughout startup, in-game and during editing.
    vec2 res=upper ? vec2(270.,154.) : vec2(454.,232.);
    vec2 pixels=uv*res;
    vec2 cell=floor(pixels);
    vec2 center=mix(uv,(cell+.5)/res,pixel_strength*(upper ? .97 : .69));
    vec2 d=vec2(.235)/res;
    vec2 a=vec2(d.x,-d.y);
    vec4 p1=texture(TEXTURE,center-d), p2=texture(TEXTURE,center+d);
    vec4 p3=texture(TEXTURE,center-a), p4=texture(TEXTURE,center+a);
    vec4 paint=.25*(p1+p2+p3+p4);
    vec4 stroke=deeper(deeper(p1,p2),deeper(p3,p4));
    float contrast=luminance_over_paper(paint)-luminance_over_paper(stroke);
    paint=mix(paint,stroke,smoothstep(.08,.46,contrast)*pixel_strength*(upper ? .55 : .32));
    float t=elapsed;
    float diag=uv.x+.29*uv.y;
    float glass=.026*(1.-smoothstep(.39,.397,diag))+.021*(1.-smoothstep(.49,.495,diag));
    vec3 dark=vec3(.023,.039,.058)+vec3(.016,.021,.028)*(1.-uv.y);
    vec3 image=lcd(uv,cell,paint,pixels,t);
    if(t<2.06) {
        vec3 blank=vec3(1.,1.,.993);
        vec3 boot=dark;
        if(t>.42 && t<1.38){
            vec2 bits=floor(uv*vec2(214.,122.));
            vec3 broken=tuning(uv,bits,t);
            float noise_on=smoothstep(.42,.54,t);
            float wash=smoothstep(1.065,1.215,t-.132*uv.y);
            boot=mix(mix(dark,broken,noise_on),blank,wash);
        }
        if(t>=1.38) boot=blank;
        image=mix(boot,image,smoothstep(1.64,1.96,t-.09*uv.y));
    }
    image+=glass*(1.-image);
    COLOR=vec4(image,mask*inside.x*inside.y);
}
