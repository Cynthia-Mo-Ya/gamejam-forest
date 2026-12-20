shader_type canvas_item;
render_mode unshaded;
uniform sampler2D art : filter_linear_mipmap, repeat_disable;
uniform vec2 extent;
uniform vec2 turn;
uniform float power;
uniform float gleam;

const vec2 SCALE=vec2(65.,68.5);
const float LEAN=.076;
const float HALF_EDGE=.122;
const vec3 INK=vec3(.39,.205,.067);
const vec3 LIT=vec3(1.,.934,.57);

// The hand-painted sheet has the reverse above the bean. The ray already
// returns face-local x on the visible disc, so both impressions read upright.
vec3 impression(vec2 p,float facing) {
    vec2 origin=facing<0. ? vec2(221.,176.) : vec2(223.,544.);
    vec2 radius=facing<0. ? vec2(158.,161.) : vec2(156.,158.);
    vec3 original=texture(art,(origin+p*radius)/vec2(textureSize(art,0))).rgb;
    if(facing<0.) {
        // Round-ended stroke in the reverse die. Cut it before lighting so
        // it foreshortens and catches the same highlights as the curved mark.
        float d=length(vec2(p.x+.047,max(abs(p.y+.022)-.694,0.)));
        float aa=max(.002,.5*fwidth(p.x));
        float stroke=1.-smoothstep(.029-aa,.029+aa,d);
        vec3 cut=mix(vec3(.74,.524,.156),vec3(.50,.33,.084),smoothstep(.0,.029,d));
        original=mix(original,cut,stroke);
    }
    float relief=smoothstep(.45,.64,original.g);
    float shine=.5-.3*p.x-.18*p.y;
    float r=length(p);
    vec3 gold=mix(vec3(.92,.555,.11),vec3(1.,.849,.344),shine);
    gold*=.85+.15*abs(facing);
    gold=mix(vec3(.52,.27,.06),gold,.09+.91*relief);
    gold+=.37*(original-vec3(.80,.60,.19));
    float glint=abs(p.x-.39*p.y+.85*turn.y);
    float sweep=abs(p.x+.47*p.y-gleam);
    float spec=.24*(1.-smoothstep(.05,.35,glint))
              +.57*(1.-smoothstep(.025,.185,sweep))
              +.26*(1.-smoothstep(.0,.045,abs(sweep-.27)));
    gold=mix(gold,LIT,spec*(.2+.8*relief));
    float bevel=smoothstep(.895,.94,r);
    float key=clamp(.46-.53*p.x-.45*p.y+.36*turn.y,0.,1.);
    vec3 rim=mix(vec3(.72,.375,.068),LIT,key);
    rim+=vec3(.12,.13,.16)*smoothstep(.68,.9,key);
    rim=mix(rim,INK,1.-smoothstep(.89,.94,r));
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
    vec2 texel=p;
    p=round(p*50.)/50.;
    float dx=sqrt(max(0.,1.-p.y*p.y));
    float c=abs(turn.x);
    float s=turn.y*(turn.x>=0. ? 1. : -1.);
    float edge=c*dx+abs(s)*HALF_EDGE-abs(p.x);
    float radial=min(edge,1.-abs(p.y));
    vec3 col=paper;
    if(radial>=0.) {
        float face_depth=dx*c-abs(p.x-s*HALF_EDGE);
        if(face_depth>=0. && c>.001) {
            // Keep the ink continuous as the pixel-stepped rim turns.
            col=impression(vec2((texel.x-s*HALF_EDGE)/c,texel.y),turn.x);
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
