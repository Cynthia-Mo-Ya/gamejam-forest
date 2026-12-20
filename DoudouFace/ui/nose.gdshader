shader_type canvas_item;
#include "res://model/nose.gdshaderinc"

void fragment() {
    COLOR=nose_mark(UV);
}
