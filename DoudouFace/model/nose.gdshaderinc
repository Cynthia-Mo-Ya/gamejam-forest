// The same normalized brush shapes are used on the picker and the 3D mesh.
uniform int nose_id=0;

float nose_oval(vec2 p,vec2 size) {
    return (length(p/size)-1.)*min(size.x,size.y);
}

float nose_ink(float d,float aa) {
    return 1.-smoothstep(-aa,aa,d);
}

vec4 nose_mark(vec2 uv) {
    vec2 p=(uv-.5)*vec2(58./46.,1.);
    float aa=max(.006,.55*max(fwidth(p.x),fwidth(p.y)));
    vec3 ink=vec3(.115,.088,.081);
    vec3 glint=vec3(1.,.985,.921);
    if(nose_id==1) {
        // The two angled brush marks of the wide-eyed sketch.
        vec2 a=p+vec2(.284,-.018);
        vec2 b=p-vec2(.263,-.017);
        float d=nose_oval(vec2(.84*a.x+.54*a.y,-.54*a.x+.84*a.y),vec2(.182,.079));
        d=min(d,nose_oval(vec2(.80*b.x-.60*b.y,.60*b.x+.80*b.y),vec2(.223,.096)));
        return vec4(ink,nose_ink(d,aa));
    }
    if(nose_id==2) {
        // A curved, tapering pen stroke with a broad flick to the left.
        float y=clamp(p.y,-.37,.327);
        float t=(y+.37)/.697;
        float x=.116*pow(1.-t,3.)+.024*t*t;
        float line=length(p-vec2(x,y))-mix(.072,.036,t);
        vec2 q=p-vec2(-.137,.34);
        q.y-=.11*q.x;
        float tip=nose_oval(q,vec2(.211,.081+.14*clamp(q.x,-.211,.211)));
        return vec4(ink,nose_ink(min(line,tip),aa));
    }
    if(nose_id==3) {
        // Rounded triangular puppy nose.
        p.y-=.055*p.x;
        float top=-p.y-.23+.46*p.x*p.x;
        float side=.74*length(vec2(p.x,.135))+.67*p.y-.296;
        float h=max(.19-abs(top-side),0.)/.19;
        float d=max(top,side)+.0475*h*h;
        float shine=nose_ink(nose_oval(p+vec2(.194,.106),vec2(.125,.048)),aa);
        return vec4(mix(ink,glint,shine),nose_ink(d,aa));
    }
    return vec4(0.);
}
