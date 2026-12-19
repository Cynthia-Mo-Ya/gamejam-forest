"""Wind-swept autumn grasses and blue-violet wildflower drifts."""
import random
from math import sin,cos,pi,hypot
from land import river_x,road_mid

def build(m,data):
    r=random.Random(192)
    def free(x,y):
        if x<=.8 or x>=191 or y<=1 or y>=127:return False
        if 140<x and 39<y<112:return False
        if abs(x-river_x(y))<7:return False
        if 8<x<44 and 79<y<113:return False
        if 43<x<145 and abs(y-road_mid(x))<4.2:return False
        if x>116 and abs(y-51)<4:return False
        if x>115 and abs(y-72)<2.7:return False
        if hypot(x-84,y-70)<10:return False
        return True
    m.group('Grass_Seedheads')
    for j in range(780):
        x,y=r.uniform(1,191),r.uniform(2,126)
        if not free(x,y):continue
        if j%2 and (x>117 or y<22):continue
        c=r.choice(['#D49D38','#ECB446','#EEBE5B','#CC943B','#EAC572','#C6A542'])
        for i in range(r.randint(5,12)):
            xx=x+r.uniform(-2.6,2.6)
            yy=y+r.uniform(-1.26,1.26)
            if not free(xx,yy):continue
            z=m.ground(xx,yy)-.084
            for t in range(4):
                a=t*1.6
                u,v=cos(a)*.113,sin(a)*.113
                h=r.uniform(.33,.78)
                m.face([(xx-u,yy-v,z),(xx+u,yy+v,z),(xx+.16+v*2,yy-u*2,z+h)],c)
    m.group('Flowers_Lupine')
    positions=[(46,68),(55,64),(51,69),(54,40),(39,69),(41,64),(78,66),(61,95),(71,94),(82,104),(98,95),(105,107),(114,106),(118,48),(114,68),(28,108),(9,103),(138,82)]
    positions.extend((r.uniform(1,145),r.uniform(12,120))for _ in range(64))
    for x,y in positions:
        for j in range(11):
            xx=x+r.uniform(-2.3,2.3)
            yy=y+r.uniform(-1.22,1.22)+.2*(xx-x)
            if not free(xx,yy):continue
            z=m.ground(xx,yy)
            h=r.uniform(.4,.9)
            t=xx+.11
            m.face([(xx-.056,yy,z-.054),(xx+.056,yy,z-.054),(t,yy+.05,z+h)],'#54702C')
            col=r.choice(['#4942A8','#5152C3','#6247AF','#6956C3','#9771DD'])
            m.cyl((xx+.07,yy,z+h*.73),.113,h*.62,col,4,.018)
            if j%2==0:m.cyl((xx+.14,yy,z+h*.47),.071,h*.31,'#8D70EA',4,.02)
    # A wind-swept band of ochre meadow flanking the shelter.
    m.group('Foliage_Hedges')
    for x,y in [(8,88),(11,106),(19,103),(24,103),(37,110),(44,83),(109,92),(105,94),(82,91),(64,106),(119,83),(117,66),(151,38),(168,39),(185,53),(184,94),(173,107),(160,107)]:
        for j in range(4):
            a,b=x+r.uniform(-1.8,1.8),y+r.uniform(-.68,.68)
            m.ball((a,b,m.ground(a,b)+.5),(r.uniform(.68,1.47),.9,r.uniform(.7,1.18)),r.choice(['#6D8840','#9C9339','#BE6723','#507443']),6,3)
