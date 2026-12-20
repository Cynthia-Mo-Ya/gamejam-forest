shader_type spatial;
render_mode unshaded,cull_front;
void vertex() {
    VERTEX+=NORMAL*.66;
}
void fragment() {
    ALBEDO=vec3(.215,.158,.114);
}

