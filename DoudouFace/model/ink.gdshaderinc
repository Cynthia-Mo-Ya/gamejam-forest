// Both the option cards and the 3D preview sample the original artwork.
uniform sampler2D atlas : filter_linear, repeat_disable;
uniform sampler2D extra_atlas : filter_linear, repeat_disable;

float oval(vec2 p, vec2 c, vec2 radius) {
    return 1.0 - smoothstep(0.96, 1.05, length((p-c)/radius));
}
// Points describe (x, top, bottom) through the outlines of the eyes and teeth.
// Only the enclosed paper stays white. All other paper shows the skin below.
float band(vec2 p, vec3 a, vec3 b) {
    if (p.x < a.x || p.x >= b.x) return 0.;
    vec2 bounds = mix(a.yz,b.yz,(p.x-a.x)/(b.x-a.x));
    return smoothstep(-1.,1.,min(p.y-bounds.x,bounds.y-p.y));
}

float extra_white(vec2 p,vec2 origin) {
    if (origin.y < 300.) {
        if (origin.x < 1100.) return 0.;
        return band(p,vec3(1190.,96.,147.),vec3(1211.,109.,174.))
             + band(p,vec3(1211.,109.,174.),vec3(1255.,118.,176.))
             + band(p,vec3(1255.,118.,176.),vec3(1285.,116.,175.))
             + band(p,vec3(1285.,116.,175.),vec3(1330.,106.,164.))
             + band(p,vec3(1330.,106.,164.),vec3(1365.,94.,142.))
             + band(p,vec3(1365.,94.,142.),vec3(1382.,87.,127.))
             + band(p,vec3(1382.,87.,127.),vec3(1401.,80.,102.));
    }
    if (origin.x < 300.) return 0.;
    if (origin.x < 700.) {
        return band(p,vec3(404.,482.,522.),vec3(420.,467.,538.))
             + band(p,vec3(420.,467.,538.),vec3(444.,461.,539.))
             + band(p,vec3(444.,461.,539.),vec3(460.,467.,526.))
             + band(p,vec3(460.,467.,526.),vec3(481.,484.,503.))
             + band(p,vec3(529.,458.,480.),vec3(545.,438.,495.))
             + band(p,vec3(545.,438.,495.),vec3(562.,423.,506.))
             + band(p,vec3(562.,423.,506.),vec3(576.,420.,508.))
             + band(p,vec3(576.,420.,508.),vec3(595.,439.,509.))
             + band(p,vec3(595.,439.,509.),vec3(619.,466.,493.));
    }
    if (origin.x < 1000.) {
        return max(oval(p,vec2(814.,466.),vec2(11.,15.)),oval(p,vec2(894.,450.),vec2(11.,13.)));
    }
    return oval(p,vec2(1175.,471.),vec2(24.,10.))
         + band(p,vec3(1289.,470.,481.),vec3(1319.,452.,480.))
         + band(p,vec3(1319.,452.,480.),vec3(1365.,452.,472.))
         + band(p,vec3(1365.,452.,472.),vec3(1397.,476.,484.));
}

vec4 extra_mark(vec2 px,vec2 origin) {
    vec3 source=texture(extra_atlas,px/vec2(textureSize(extra_atlas,0))).rgb;
    float dark=1.-min(source.r,min(source.g,source.b));
    // The tiny second mouth is a very pale stroke on the supplied sheet.
    float full=(origin.y<300. && origin.x>400. && origin.x<700.) ? .40 : .68;
    float opacity=smoothstep(.054,full,dark);
    float white=extra_white(px,origin);
    vec3 tint=source-vec3(1.-dark);
    vec3 ink=vec3(.105,.081,.08)+tint*1.6;
    float alpha=opacity+white*(1.-opacity);
    return vec4(mix(vec3(1.,.996,.98),ink,opacity/max(alpha,.0001)),alpha);
}
vec4 mark(vec2 uv, vec4 region, bool extra) {
    if (any(lessThan(uv,vec2(0.))) || any(greaterThan(uv,vec2(1.)))) return vec4(0.);
    vec2 px = region.xy + region.zw*uv;
    if (extra) return extra_mark(px,region.xy);
    float v=texture(atlas,px/vec2(2113.,611.)).r;
    float ink=1.-smoothstep(.12,.806,v);
    // End the right eyebrow at the eyelid where the old bridge began.
    if(region.x==355. && px.x<506.) {
        ink*=1.-smoothstep(430.,433.,px.y+.08*(px.x-499.));
    }
    // Keep white sclera, excluding white paper outside the pencil outlines.
    float eyes=0.;
    if(region.x<100.) {
        eyes=max(oval(px,vec2(121.,453.),vec2(42.,26.)),oval(px,vec2(230.,445.),vec2(45.,23.)));
        eyes*=1.-smoothstep(466.,469.,px.y+(px.x-121.)*.25)*step(px.x,176.);
        eyes*=1.-smoothstep(454.,456.,px.y+(px.x-232.)*.055)*step(176.,px.x);
    } else if(region.x>1000. && region.x<1150.) {
        eyes=max(oval(px,vec2(1141.,473.),vec2(48.,57.)),oval(px,vec2(1258.,481.),vec2(44.,62.)));
    } else if(region.x>1400. && region.y>350.) {
        eyes=max(oval(px,vec2(1536.,497.),vec2(51.,31.)),oval(px,vec2(1668.,486.),vec2(43.,26.)));
    }
    float white=smoothstep(.885,.966,v)*eyes;
    return vec4(mix(vec3(1.,.998,.97),vec3(.115,.088,.081),ink),max(white,ink));
}

