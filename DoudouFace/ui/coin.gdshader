shader_type canvas_item;
render_mode unshaded;
uniform sampler2D art : filter_linear, repeat_disable;
uniform vec2 center;
uniform vec2 extent;
uniform vec2 turn;
uniform float power;
uniform float gleam;

const vec2 SCALE=vec2(65.,68.5);
const float LEAN=.076;
const float HALF_EDGE=.122;
const vec3 INK=vec3(.39,.205,.067);
const vec3 LIT=vec3(1.,.934,.57);

// Use the illustration as a die on both sides. The reverse has its
// own upright impression so the bean emblem stays readable.
vec3 head(vec2 p,float front) {
    vec2 at=p*SCALE;
    at.x-=LEAN*at.y;
    vec3 original=texture(art,(center+at)/vec2(textureSize(art,0))).rgb;
    float relief=smoothstep(.45,.64,original.g);
    float shine=.5-.3*p.x-.18*p.y;
    float r=length(p);
    vec3 gold=mix(vec3(.92,.555,.11),vec3(1.,.849,.344),shine);
    gold*=.85+.15*abs(front);
    gold=mix(vec3(.52,.27,.06),gold,.09+.91*relief);
    gold+=.37*(original-vec3(.80,.60,.19));
    float glint=abs(p.x-.39*p.y+.85*turn.y);
    float sweep=abs(p.x+.47*p.y-gleam);
    float spec=.24*(1.-smoothstep(.05,.35,glint))
              +.57*(1.-smoothstep(.025,.185,sweep))
              +.26*(1.-smoothstep(.0,.045,abs(sweep-.27)));
    gold=mix(gold,LIT,spec*(.2+.8*relief));
    float bevel=smoothstep(.854,.888,r);
    float key=clamp(.46-.53*p.x-.45*p.y+.36*turn.y,0.,1.);
    vec3 rim=mix(vec3(.72,.375,.068),LIT,key);
    rim+=vec3(.12,.13,.16)*smoothstep(.68,.9,key);
    rim=mix(rim,INK,1.-smoothstep(.85,.89,r));
    return mix(gold,rim,bevel);
}

void fragment() {
    // Work in coin radii and undo the slight slant of the case.
    vec2 at=(UV-.5)*extent;
    at.x+=LEAN*at.y;
    vec2 p=at/SCALE;
    float r=length(p);
    float mask=1.-smoothstep(1.066,1.122,r);
    // Cover only the stationary gold imprint and keep the paper rim.
    vec3 paper=mix(vec3(.972,.957,.897),vec3(1.,.994,.965),.5-.46*p.y);
    vec2 shade=p-vec2(.048,.083);
    shade.x/=(abs(turn.x)+HALF_EDGE*abs(turn.y)+.063);
    paper-=vec3(.16,.20,.23)*(1.-smoothstep(.88,1.13,length(shade)));

    // Orthographic ray / finite cylinder. At each height the circular
    // cross-section has half-width dx. A ray hits either the leading
    // disc or the exposed, reeded barrel behind it.
    p=round(p*50.)/50.;
    float dx=sqrt(max(0.,1.-p.y*p.y));
    float c=abs(turn.x);
    float s=turn.y*(turn.x>=0. ? 1. : -1.);
    float edge=c*dx+abs(s)*HALF_EDGE-abs(p.x);
    float radial=min(edge,1.-abs(p.y));
    vec3 col=paper;
    if(radial>=0.) {
        float face_x=(p.x-s*HALF_EDGE)/max(c,.0001);
        float face_depth=dx*c-abs(p.x-s*HALF_EDGE);
        if(face_depth>=0. && c>.001) {
            col=head(vec2(face_x,p.y),c);
            col=mix(INK,col,smoothstep(.0,.025,face_depth));
        } else {
            float theta=asin(clamp(p.y,-1.,1.));
            float key=.5-.48*p.y;
            float groove=smoothstep(-.75,.24,cos(theta*56.));
            vec3 side=mix(vec3(.64,.307,.058),vec3(1.,.756,.224),key);
            side=mix(side,LIT,.61*pow(max(0.,cos(theta+.39)),28.));
            col=mix(INK,side,.31+.69*groove);
        }
        col=mix(INK,col,smoothstep(.012,.034,radial));
        col*=mix(vec3(.69,.616,.55),vec3(1.),power);
    }
    COLOR=vec4(col,mask);
}
