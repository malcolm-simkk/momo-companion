"""Rebuild Momo's self-contained glTF from the supplied expression crops (NumPy, Pillow)."""
from pathlib import Path
from io import BytesIO
import base64, json, struct
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT=Path(__file__).resolve().parents[1]
TAU=2*np.pi
# Frame zero sets the seated proportions. Coordinates below are in the rig's
# 409 x 650 modelling space. The GIF's lens centres lie at (71,69) and (117,69).
gif=Image.open(ROOT/'momo.gif')
timings=[]
for frame in range(gif.n_frames):
    gif.seek(frame)
    timings.append(gif.info['duration'])
def rig_frame(index,vertical_shift=0):
    gif.seek(index)
    rgba=gif.convert('RGBA').transform((409,650),Image.Transform.AFFINE,
        (.337,0,25.75,0,.337,-6.5+vertical_shift),Image.Resampling.BICUBIC)
    base=Image.new('RGB',rgba.size,(58,42,38))
    base.paste(rgba,mask=rgba.getchannel('A'))
    return np.asarray(base,float)
art=rig_frame(0)
happy=rig_frame(2,4)
yy,xx=np.indices(art.shape[:2])
def clean_face(pic):
    mask=np.zeros(xx.shape,bool)
    for cx in (135,222+50):
        mask |= np.abs(np.hypot(xx-cx,yy-224)-46)<6.2
    mask |= ((xx>177)&(xx<232)&(yy>212)&(yy<233))
    mask |= ((abs(xx-204)>111)&(abs(xx-204)<131)&(abs(yy-224)<7))
    mask |= ((abs(xx-204)>127)&(yy>241)&(yy<295))
    # Extend surrounding fur through the areas occupied by the physical frames and whiskers.
    out=pic.copy()
    for _ in range(100):
        acc=np.zeros_like(out); weight=np.zeros(mask.shape)
        for dx,dy in ((1,0),(-1,0),(0,1),(0,-1),(1,1),(-1,-1),(1,-1),(-1,1)):
            valid=np.roll(~mask,(dy,dx),(0,1))
            acc+=np.roll(out,(dy,dx),(0,1))*valid[:,:,None];weight+=valid
        fill=mask&(weight>0)
        if not fill.any():break
        out[fill]=acc[fill]/weight[fill,None];mask[fill]=False
    return out
face=clean_face(art);smile=clean_face(happy)
# Retain fine stitches from the matching high-resolution drawing.
detail=np.asarray(Image.open(ROOT/'calm.png').convert('RGB'),float)
art[310:480,85:320]=detail[310:480,85:320]
def feather_polygon(points):
    m=Image.new('L',(409,650));ImageDraw.Draw(m).polygon(points,fill=255)
    return np.asarray(m.filter(ImageFilter.GaussianBlur(2.5)),float)[:,:,None]/255
collar_mask=feather_polygon([(92,324),(130,326),(205,336),(290,316),(315,320),(318,345),(305,359),(266,371),(229,382),(208,398),(190,407),(149,401),(107,383),(90,367)])
tab_mask=feather_polygon([(221,388),(256,373),(300,361),(307,381),(319,434),(312,450),(282,461),(227,474),(219,464)])
def sample(pic,x,y):
    x=np.clip(x,0,pic.shape[1]-1.001);y=np.clip(y,0,pic.shape[0]-1.001)
    i=x.astype(int);j=y.astype(int);f=(x-i)[...,None];g=(y-j)[...,None]
    return (pic[j,i]*(1-f)+pic[j,i+1]*f)*(1-g)+(pic[j+1,i]*(1-f)+pic[j+1,i+1]*f)*g
def smooth(t):t=np.clip(t,0,1);return t*t*(3-2*t)
def norm(a):return a/np.maximum(1e-8,np.linalg.norm(a,axis=-1,keepdims=True))
def spline(keys,t):
    k=np.array(keys,float);s=np.clip(t,0,1)*(len(k)-1);i=np.minimum(s.astype(int),len(k)-2);f=(s-i)[...,None]
    a,b,c,d=k[np.maximum(i-1,0)],k[i],k[i+1],k[np.minimum(i+2,len(k)-1)]
    return .5*(2*b+(-a+c)*f+(2*a-5*b+4*c-d)*f*f+(-a+3*b-3*c+d)*f**3)
def loft(keys,detail=None):
    # Sections are image-space centre x, height, depth centre and the two half widths.
    def surface(u,v):
        cx,y,cz,rx,rz=np.moveaxis(spline(keys,v),-1,0);a=u*TAU
        x=cx+np.maximum(.04,rx)*np.sin(a);z=cz+np.maximum(.04,rz)*np.cos(a)
        if detail:z+=detail(x,y,a)
        return np.stack((x,y,z),axis=-1)
    return surface
def tube(keys,radius,reference=(0,1,0)):
    def surface(u,v):
        centre=spline(keys,v);t=norm(spline(keys,np.minimum(v+.0001,1))-spline(keys,np.maximum(v-.0001,0)))
        a=norm(np.cross(t,reference));b=np.cross(t,a);angle=TAU*u
        return centre+radius(v)[...,None]*(a*np.cos(angle)[...,None]+b*np.sin(angle)[...,None])
    return surface
def taper(r):return lambda v:r*(.03+.97*np.sqrt(np.clip(np.minimum(v,1-v)*20,0,1)))
def world(p):return (p-[204,625,0])*[1,-1,1]/100
def geom(fn,u,v):
    p=fn(u,v);d=.0001;vv=np.clip(v,d,1-d)
    du=fn(u+d,vv)-fn(u-d,vv);dv=fn(u,vv+d)-fn(u,vv-d)
    n=norm(np.cross(du,dv));return p,n
blob=bytearray()
doc={'asset':{'version':'2.0','generator':'Momo Companion character builder'},'scene':0,'scenes':[{'nodes':[]}],
     'nodes':[],'meshes':[],'materials':[],'images':[],'textures':[],'samplers':[{'wrapS':10497,'wrapT':33071,'minFilter':9729,'magFilter':9729}],'bufferViews':[],'accessors':[]}
# One sample per source frame, with the original nonuniform hold times.
# Joint values are normalized or in radians, with lift in model units.
def track(first, **channels):
    count=len(next(iter(channels.values())))
    assert all(len(values)==count for values in channels.values())
    return dict(first=first,holds=timings[first:first+count],channels=channels)
doc['extras']={'motionSource':'momo.gif','frameDurations':timings,'gestures':{
    'blink':track(0,eyes=[0,.54,1,.43,0,0]),
    'hello':track(22,paw=[0,1.17,1.19,0],wave=[0,-.36,.42,0],headRoll=[0,.05,-.07,0]),
    'happyHop':track(26,lift=[0,.61,1.06,.62,0,0],squash=[.14,.15,.17,.14,.12,0],eyes=[0,0,1,0,0,0]),
    'bow':track(32,headPitch=[0,.12,.27,.40,.26,.08,0],squash=[0,.04,.11,.17,.1,.02,0],earL=[0,.53,.97,1.12,.86,.32,0],earR=[0,.53,.97,1.12,.86,.32,0],eyes=[0,.1,.45,1,.72,.1,0]),
    'curiousTilt':track(39,headRoll=[0,.1,.22,.13,.03,0],headPitch=[0,-.06,-.1,-.08,-.03,0]),
    'pawTap':track(45,paw=[.1,.47,.05,.42,.05,0],headPitch=[.12,.17,.21,.18,.14,0]),
    'pawWash':track(51,paw=[0,.69,.82,.85,.67,0],headRoll=[0,.12,.18,.21,.1,0],headPitch=[0,.08,.17,.21,.09,0],eyes=[0,.18,.6,1,.25,0])
}}
def view(data):
    blob.extend(bytes((-len(blob))%4));i=len(doc['bufferViews']);doc['bufferViews'].append({'buffer':0,'byteOffset':len(blob),'byteLength':len(data)});blob.extend(data);return i
def accessor(data,kind,code,bounds=False):
    data=np.ascontiguousarray(data);a={'bufferView':view(data.tobytes()),'componentType':code,'count':len(data),'type':kind}
    if bounds:a.update(min=data.min(0).tolist(),max=data.max(0).tolist())
    doc['accessors'].append(a);return len(doc['accessors'])-1
def texture(rgb):
    io=BytesIO();Image.fromarray(np.uint8(np.clip(rgb,0,255))).save(io,'JPEG',quality=95,subsampling=0)
    i=len(doc['images']);doc['images'].append({'mimeType':'image/jpeg','bufferView':view(io.getvalue())})
    doc['textures'].append({'source':i,'sampler':0});return i
def grid(w,h):return np.meshgrid(np.linspace(0,1,w),np.linspace(0,1,h))
def material(name,rgb,metal=0):
    # glTF material factors are linear RGB.
    p={'baseColorFactor':[*[(x/255)**2.2 for x in rgb],1],'metallicFactor':metal,'roughnessFactor':.31 if metal else .82}
    doc['materials'].append({'name':name,'doubleSided':True,'pbrMetallicRoughness':p});return len(doc['materials'])-1
fur=material('Espresso velvet',(63,47,43));gold=material('Brushed champagne frames',(225,178,123),.55);whisker=material('Whisker',(69,50,44));knit=material('Plum wool',(85,58,65))
surfaces=[]
def add(name,fn,mat=fur,group='body',paint=None,res=(384,224),faces=(64,48),sign=1):
    u,v=grid(faces[0]+1,faces[1]+1);p,n=geom(fn,u,v);n*=sign
    number=np.arange(u.size,dtype='uint16').reshape(u.shape);a=number[:-1,:-1];b=a+1;c=a+number.shape[1];d=c+1
    inds=np.stack((a,b,c,b,d,c),-1)
    # Converting from image-space Y to world Y changes the winding.
    if sign==1:inds=inds[...,[0,2,1,3,5,4]]
    mesh={'attributes':{'POSITION':accessor(world(p).reshape(-1,3).astype('<f4'),'VEC3',5126,True),
          'NORMAL':accessor((n*[1,-1,1]).reshape(-1,3).astype('<f4'),'VEC3',5126),
          'TEXCOORD_0':accessor(np.stack((u,v),-1).reshape(-1,2).astype('<f4'),'VEC2',5126)},
          'indices':accessor(inds.flatten().astype('<u2'),'SCALAR',5123),'material':mat}
    if paint:
        U,V=np.meshgrid((np.arange(res[0])+.5)/res[0],(np.arange(res[1])+.5)/res[1])
        P,N=geom(fn,U,V);colors=paint(U,V,P,N*sign)
        colors=colors if isinstance(colors,dict) else {'calm':colors}
        maps={k:texture(col) for k,col in colors.items()}
        mesh['material']=len(doc['materials']);doc['materials'].append({'name':name+' surface','doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':[1,1,1,1],'baseColorTexture':{'index':maps['calm']},'metallicFactor':0,'roughnessFactor':.86},'extras':{'expressions':maps}})
    surfaces.append((name,p,n,mesh));idx=len(doc['meshes']);doc['meshes'].append({'name':name,'primitives':[mesh]});doc['nodes'].append({'name':name,'mesh':idx,'extras':{'group':group}});doc['scenes'][0]['nodes'].append(idx)
def fur_paint(pic,edge=.34):
    def paint(u,v,p,n):
        weight=smooth((n[...,2]-.02)/edge)[...,None];x,y,z=np.moveaxis(p,-1,0)
        source=sample(pic,x,y)
        # Clamp sampling at cutout edges to exclude studio background.
        interior=(abs(x-202)<111)&(y>146)&(y<301)
        valid=((source[...,2]<145)|interior)[...,None];weight*=valid
        base=np.array([58,44,40])*(.92+.17*np.maximum(0,-n[...,0,None]))
        return base*(1-weight)+source*weight
    return paint
def coat(u,v,p,n):
    # Preserve local coat shading around the legs, without baking other parts over them.
    x,y,z=np.moveaxis(p,-1,0)
    rgb=sample(art,x,y)
    weight=smooth((n[...,2]-.28)/.55)*smooth((y-406)/35)*smooth((574-y)/25)
    return np.array([62,45,40])+(np.clip(rgb,21,90)-[62,45,40])*weight[...,None]*.40

def headpaint(u,v,p,n):
    out=fur_paint(face,.69)(u,v,p,n);closed=fur_paint(smile,.69)(u,v,p,n)
    x,y,_=np.moveaxis(p,-1,0)
    lids=(smooth((44-abs(abs(x-204)-68))/8)*smooth((40-abs(y-225))/7))[...,None]
    return {'calm':out,'happy':out*(1-lids)+closed*lids}
def features(x,y,a):
    def bump(cx,cy,w,h):return np.exp(-((x-cx)/w)**2-((y-cy)/h)**2)
    return np.maximum(0,np.cos(a))**2*(16*bump(204,256,17,14)+10*bump(186,271,20,15)+10*bump(220,271,20,15)+7*bump(138,225,35,28)+7*bump(270,225,35,28))
head=loft([(204,107,0,1,1),(204,116,0,41,38),(204,135,0,78,65),(204,163,1,110,90),(204,197,3,134,106),(202,231,5,147,116),(200,255,5,144,114),(200,278,4,134,105),(200,300,4,119,92),(200,317,3,95,73),(201,330,1,52,49),(202,337,0,1,1)],features)
add('Cheeks, brow and muzzle',head,group='head',paint=headpaint,res=(1152,512),faces=(112,72))
for side in [-1,1]:
    cx=lambda off:204+side*off
    def cup(x,y,a):return -19*np.maximum(0,np.cos(a))**4*np.clip((y-42)/35,0,1)
    ear=loft([(cx(120),36,-26,1,1),(cx(120),40,-26,14,9),(cx(114),59,-24,32,17),(cx(105),85,-21,47,25),(cx(99),123,-19,54,29),(cx(89),159,-19,63,31),(cx(84),188,-22,62,33),(cx(81),214,-25,43,23),(cx(79),227,-29,1,1)],cup)
    def earpaint(u,v,p,n):
        x,y,z=np.moveaxis(p,-1,0);s=sample(art,x,y);front=smooth(n[...,2]/.55)*smooth((189-y)/25)*(s[...,2]<145)
        return (1-front[...,None])*[62,46,42]+s*front[...,None]
    add('Cupped ear '+str(side),ear,group='head',paint=earpaint)
# A pear-shaped trunk, two folded thighs, and forelegs that taper directly into the toes.
body=loft([(203,326,-19,3,4),(202,353,-18,71,60),(201,397,-20,90,79),(199,446,-29,104,96),(195,500,-41,116,108),(197,549,-40,118,105),(201,581,-34,91,81),(201,598,-30,2,2)])
add('Sloping chest and rump',body)
for side in [-1,1]:
    x=lambda d:201+side*d
    thigh=loft([(x(72),398,-38,2,2),(x(78),424,-45,36,46),(x(83),462,-49,52,60),(x(85),505,-49,63,74),(x(85),546,-39,60,71),(x(82),573,-24,48,60),(x(80),591,-12,22,35),(x(78),597,-10,2,2)])
    add('Folded hind leg '+str(side),thigh,paint=coat)
    leg=loft([(x(58),363,42,2,2),(x(56),387,45,37,37),(x(51),427,49,43,38),(x(45),475,61,38,34),(x(34),519,72,29,31),(x(29),548,83,24,27),(x(28),562,92,28,29),(x(28),582,96,25,30),(x(28),593,92,14,22),(x(28),597,90,2,3)])
    add('Foreleg and paw '+str(side),leg,paint=coat,group='paw' if side==1 else 'body')
    foot=loft([(x(78),545,11,1,1),(x(79),555,18,23,38),(x(79),576,27,30,46),(x(77),593,25,27,40),(x(76),600,22,2,2)])
    add('Hind paw '+str(side),foot)
# Pink pads on the underside of the waving paw, visible in frames 23 and 24.
pads=material('Rose paw beans',(204,127,116))
for index,(dx,dz,r,y0) in enumerate([(0,-5,11,596),(-12,9,5,593),(0,14,5,593),(12,9,5,593)]):
    def pad(u,v):
        angle=u*TAU;lat=(v-.5)*np.pi
        return np.stack((173+dx+r*np.cos(lat)*np.sin(angle),y0+4*np.sin(lat),92+dz+r*.85*np.cos(lat)*np.cos(angle)),axis=-1)
    add('Paw pad '+str(index),pad,pads,faces=(20,14))
tail=tube([(170,527,-122),(218,552,-138),(286,553,-117),(332,529,-73),(350,525,-18),(342,550,43),(315,578,92),(265,595,122),(211,595,133),(185,590,132),(174,587,129)],lambda t:27*np.sqrt(np.clip(np.minimum(t*14,(1-t)*13),0,1))*(.94+.14*np.sin(np.pi*t)))
add('Tail curled around paws',tail,faces=(30,108))
# Wrap follows a sloping centreline; the hem is a separate rounded rectangular solid.
def collar(u,v):
    a=TAU*u;b=TAU*v;r=np.cos(b)
    return np.stack((204+(103+19*r)*np.sin(a),356-28*np.sin(a)*np.cos(a)+35*np.sin(b),6+(83+17*r)*np.cos(a)),axis=-1)
def wool(u,v,p,n):
    x,y,z=np.moveaxis(p,-1,0);a=sample(art,231+20*(1-abs((u*28)%2-1)),441+17*(1-abs((v*7)%2-1)))
    val=sample(art,x,y);w=smooth((n[...,2]-.20)/.52)[...,None]*sample(collar_mask,x,y)
    return a*(1-w)+val*w
add('Knitted neck wrap',collar,paint=wool,res=(768,256),faces=(96,36))
def hem(u,v):
    a=TAU*u;b=np.pi*(v-.5)
    sp=lambda x,p:np.sign(x)*abs(x)**p
    h=71*sp(np.sin(b),.50);r=sp(np.cos(b),.50)
    return np.stack((264+54*r*sp(np.sin(a),.6)+.11*h,404+h-8*r*np.sin(a),85+13*r*sp(np.cos(a),.58)+.04*h),axis=-1)
def hempaint(u,v,p,n):
    x,y,z=np.moveaxis(p,-1,0);a=sample(art,x,y);w=smooth(n[...,2]/.6)[...,None]*sample(tab_mask,x,y)
    return w*a+(1-w)*sample(art,232+20*u,439+17*v)
add('Scarf end with embroidered signature',hem,paint=hempaint,res=(512,384))
# The lenses follow the cheeks. Only the metal wires are represented in the geometry.
for side in [-1,1]:
    cx=204+side*68.4
    def rim(u,v):
        a=TAU*v;b=TAU*u;r=46+2.05*np.cos(b)
        return np.stack((cx+r*np.cos(a),224+r*np.sin(a),114-side*16*np.cos(a)+2.05*np.sin(b)),axis=-1)
    add('Round gold rim '+str(side),rim,gold,'head',faces=(12,96),sign=-1)
    arm=[(cx+side*46,224,98),(cx+side*52,224,90),(204+side*135,222,66),(204+side*145,221,32),(204+side*146,225,0),(204+side*135,235,-25)]
    add('Temple '+str(side),tube(arm,taper(2.2)),gold,'head',faces=(10,44))
    for k in range(3):
        keys=[(204+side*119,249+k*7,66),(204+side*141,247+k*9,57),(204+side*(171-k*3),251+k*17,45)]
        add('Whisker '+str(side)+' '+str(k),tube(keys,lambda t:2.15*(1-.57*t)*np.sqrt(np.clip(np.minimum(t,1-t)*30,0,1))),whisker,'head',faces=(8,26))
add('Nose bridge',tube([(182,224,130),(191,217,131),(205,214,132),(218,217,131),(226,224,130)],taper(1.8),(0,0,1)),gold,'head',faces=(12,40))
# Bake soft contact shading at the neck, between the limbs and beneath the scarf.
# Each occluding solid contributes according to its distance and facing direction.
solids=[]
for name,points,_,_ in surfaces:
    if not any(k in name for k in ('Cheeks','Sloping','leg','paw','wrap','Scarf end','ear')):continue
    lo=points.min(axis=(0,1));hi=points.max(axis=(0,1))
    solids.append((name,(lo+hi)/2,np.maximum((hi-lo)*.47,6)))
for name,points,normals,primitive in surfaces:
    occ=np.zeros(points.shape[:-1]);vertex_color=np.ones_like(points)
    for other,centre,radii in solids:
        if name==other:continue
        offset=points-centre
        dist=np.sqrt(((offset/radii)**2).sum(axis=-1))
        gap=(dist-1)*radii.min()
        orientation=np.maximum((normals*norm(-offset)).sum(axis=-1),0)
        occ+=np.exp(-np.maximum(gap,0)/23)*orientation*.24
    vertex_color*=np.maximum(.60,1-occ)[...,None]**2.2
    primitive['attributes']['COLOR_0']=accessor(vertex_color.reshape(-1,3).astype('<f4'),'VEC3',5126)
blob.extend(bytes((-len(blob))%4));doc['buffers']=[{'byteLength':len(blob)}]
js=json.dumps(doc,separators=(',',':')).encode();js+=b' '*((-len(js))%4)
glb=struct.pack('<4sII',b'glTF',2,28+len(js)+len(blob))+struct.pack('<I4s',len(js),b'JSON')+js+struct.pack('<I4s',len(blob),b'BIN\0')+blob
(ROOT/'momo.glb').write_bytes(glb)
(ROOT/'model-data.js').write_text('const momoModelData="'+base64.b64encode(glb).decode()+'";',encoding='ascii')
print(len(doc['meshes']),'meshes;',len(glb),'bytes')
