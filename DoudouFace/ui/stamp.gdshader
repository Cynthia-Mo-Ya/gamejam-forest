shader_type canvas_item;
#include "res://model/ink.gdshaderinc"
uniform vec4 region;
uniform bool extra;
void fragment() {
    COLOR=mark(UV,region,extra);
}

