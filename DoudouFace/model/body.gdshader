shader_type spatial;
render_mode unshaded, cull_back;
#include "res://model/ink.gdshaderinc"
#include "res://model/nose.gdshaderinc"
uniform vec4 brows;
uniform vec4 lips;
uniform bool extra_eyes;
uniform bool extra_mouth;
uniform vec4 eyes_box;
uniform vec4 mouth_box;
uniform vec4 nose_box;
uniform vec3 skin_rgb=vec3(.949,.702,.263);
varying vec3 local;
varying vec3 smooth_n;
void vertex(){
	local=VERTEX;
	smooth_n=NORMAL;
}
void fragment(){
	vec3 n=normalize(NORMAL);
	vec3 facet=normalize(cross(dFdx(VERTEX),dFdy(VERTEX)));
	vec3 light=normalize(vec3(-.46,.8,.66));
	float sun=dot(light,n)*.84+abs(dot(light,facet))*.16;
	float v=clamp(.39+sun*.66,0.,1.);
	// Shade the body before applying the face, preserving ink and eye whites.
	float warm=smoothstep(-.3,.45,skin_rgb.r-skin_rgb.b);
	vec3 shade=skin_rgb*mix(vec3(.56,.61,.83),vec3(.88,.61,.56),warm);
	vec3 lit=mix(skin_rgb,vec3(1.,.99,.94),.32);
	vec3 paint=mix(shade,skin_rgb,smoothstep(.0,.52,v));
	paint=mix(paint,lit,smoothstep(.52,1.,v));
	paint+=vec3(.012,.03,.068)*pow(1.-clamp(n.z,0.,1.),2.);
	// Model Z points up. Positive model Y is the front. Clip the projection
	// to the forward-facing surface so there's no duplicate face on the back.
	if(local.y>2.0 && smooth_n.y>0.06) {
		vec2 p=vec2(-local.x-3.25,117.716-local.z)/121.496;
		vec4 eyes=mark((p-eyes_box.xy)/eyes_box.zw+.5,brows,extra_eyes);
		vec4 mouth=mark((p-mouth_box.xy)/mouth_box.zw+.5,lips,extra_mouth);
		paint=mix(paint,eyes.rgb,eyes.a);
		if(nose_id>0) {
			vec4 nose=nose_mark((p-nose_box.xy)/nose_box.zw+.5);
			paint=mix(paint,nose.rgb,nose.a);
		}
		paint=mix(paint,mouth.rgb,mouth.a);
	}
	ALBEDO=paint;
}
