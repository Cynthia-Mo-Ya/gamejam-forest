"""Optional full-size figures used only for the chase framing render."""
from meshkit import Model,world
from land import ground
import bpy,math

def runner(m,name,x,y,shirt,run,carrier):
    z=ground(x,y)
    m.group(name,(x,y,z))
    skin='#C8824F'
    denim='#275687'
    dark='#45322B'
    for i in (-1,1):
        thigh=(x+.16*i,y,z+.93)
        knee=(x+.2*i,y+.18+.21*i*run,z+.6)
        foot=(x+.235*i,y-.135+.39*i*run,z+(.18 if i*run>0 else .35))
        m.rod(thigh,knee,.16,denim,7)
        m.rod(knee,foot,.134,denim,7)
        m.box(foot,(.34,.49,.31),dark)
        m.ball((x+.17*i,y-.106,z+.95),(.24,.219,.24),denim,7,4)
        shoulder=(x+.325*i,y+.08,z+1.46)
        elbow=(x+.48*i,y-.195*i*run,z+1.23)
        palm=(x+.45*i,y+.16-.41*i*run,z+1.43)
        if carrier:elbow=(x+.56*i,y+.16,z+1.54);palm=(x+.58*i,y+.17,z+2.17)
        m.rod(shoulder,elbow,.155,shirt,7)
        m.rod(elbow,palm,.114,skin,7)
        m.ball(palm,(.137,.14,.149),'#73412C',7,4)
    m.cyl((x,y,z+1.285),.31,.61,shirt,8,.397)
    m.box((x,y+.33,z+1.25),(.62,.07,.124),dark)
    m.box((x,y+.368,z+1.25),(.16,.04,.113),'#F3B54F')
    for i in (-1,1):
        m.beam((x+i*.19,y+.31,z+1.12),(x+i*.224,y+.362,z+1.57),.079,denim)
    m.ball((x,y+.12,z+1.845),(.303,.296,.326),skin,8,5)
    m.ball((x,y+.194,z+1.682),(.285,.253,.142),dark,8,4)
    for i in (-1,1):
        m.ball((x+i*.118,y+.369,z+1.85),(.041,.044,.055),'#332D2C',6,4)
    m.ball((x,y+.432,z+1.776),(.084,.071,.062),'#CE8156',6,3)
    m.ball((x,y+.087,z+2.03),(.351,.33,.207),shirt,9,4)
    m.box((x,y+.382,z+1.986),(.554,.29,.07),shirt)
    if carrier:
        m.rod((x-1.6,y+.06,z+2.40),(x+1.6,y+.06,z+2.40),.252,'#814521',10)
        for i in (-1,1):
            m.rod((x+1.6*i,y+.06,z+2.40),(x+1.613*i,y+.06,z+2.4),.222,'#FFCF72',10)
        for i in (-.95,.95):
            m.rod((x+i,y+.06,z+2.4),(x+i+.08,y+.06,z+2.4),.264,'#F5BE57',10)

def setup():
    import land,json
    from pathlib import Path
    data=json.loads((Path(__file__).resolve().parents[2]/'design/layout.json').read_text(encoding='utf8'))
    land.setup(data)
    m=Model(ground)
    m.mat=bpy.data.materials['Valley_Painted']
    m.section('Framing')
    runner(m,'Preview_carrier',84.4,70.3,'#ED582D',1,True)
    runner(m,'Preview_helper',80.5,68.0,'#24969D',-1,False)
    m.flush()
    m.groups['Preview_helper'].rotation_euler.z=math.radians(122)
    return list(m.groups.values())
