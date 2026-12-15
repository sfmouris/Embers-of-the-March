# Maakt de effecten in public/geluid/effecten. Gebruik: python3 maak-effecten.py <uitvoermap>
# Verwacht de Kenney-pakketten (CC0) in /tmp/dl/kenney; zie public/geluid/BRONNEN.md.
import numpy as np, subprocess, sys, os
SR=44100
K='/tmp/dl/kenney'
P={'imp':K+'/kenney-impact-sounds-for-godot','rpg':K+'/r','ui':K+'/kenney-interface-sounds'}
def find(name):
    for root,_,fs in os.walk(K):
        for f in fs:
            if f.startswith(name+'.') : return os.path.join(root,f)
    raise SystemExit('niet gevonden '+name)
def load(name):
    raw=subprocess.run(['ffmpeg','-v','error','-i',find(name),'-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True,check=True).stdout
    return np.frombuffer(raw,dtype=np.float32).copy()
rng=np.random.default_rng(7)
def t(sec): return np.arange(int(sec*SR))/SR
def env(n,a=0.01,r=None):
    e=np.ones(n); na=max(1,int(a*SR)); e[:na]=np.linspace(0,1,na)
    if r is None: e*=np.linspace(1,0,n)**2
    return e
def lp(x,a):  # eenvoudige eenpolige laagdoorlaat, a in 0..1 per sample (array of getal)
    y=np.empty_like(x); s=0.0
    a=np.broadcast_to(a,x.shape)
    for i in range(len(x)):
        s+=a[i]*(x[i]-s); y[i]=s
    return y
def mix(parts,length=None):
    n=max(int(o*SR)+len(s) for o,s,_ in parts)
    out=np.zeros(n)
    for o,s,g in parts:
        i=int(o*SR); out[i:i+len(s)]+=s*g
    return out
def whoosh(dur=0.35,lo=0.02,hi=0.35,gain=1.0):
    n=int(dur*SR); x=rng.standard_normal(n)
    k=np.sin(np.linspace(0,np.pi,n))
    y=lp(x,lo+(hi-lo)*k)
    y=y-lp(y,0.01)
    return y*k**1.5*gain
def chime(freqs,step=0.09,dec=0.9,gain=0.5):
    parts=[]
    for i,f in enumerate(freqs):
        tt=t(dec*1.6)
        s=(np.sin(2*np.pi*f*tt)+0.35*np.sin(2*np.pi*2*f*tt)+0.12*np.sin(2*np.pi*3.01*f*tt))*np.exp(-tt/dec*3)
        s*=env(len(s),0.004,1)
        parts.append((i*step,s,gain))
    return mix(parts)
def fire(dur=0.9,gain=1.0):
    n=int(dur*SR); x=rng.standard_normal(n)
    k=np.concatenate([np.linspace(0,1,int(n*0.25))**0.7,np.linspace(1,0,n-int(n*0.25))**1.6])
    y=lp(x,0.03+0.12*k)
    crack=np.zeros(n)
    for _ in range(18):
        i=rng.integers(0,n-800); crack[i:i+400]+=rng.standard_normal(400)*np.linspace(1,0,400)*0.35
    return (y*3+crack)*k*gain
def boom(f=55,dur=0.8,gain=1.0):
    tt=t(dur); fr=f*(1+0.8*np.exp(-tt*12))
    return np.sin(2*np.pi*np.cumsum(fr)/SR)*np.exp(-tt*5)*gain
def splash(dur=0.7,gain=1.0):
    n=int(dur*SR); x=rng.standard_normal(n); y=x-lp(x,0.15)
    e=np.exp(-np.arange(n)/SR*7)*env(n,0.005,1)
    bub=np.zeros(n)
    for _ in range(10):
        f=rng.uniform(500,1400); i=rng.integers(int(0.05*SR),n-3000); tt=t(0.05)
        bub[i:i+len(tt)]+=np.sin(2*np.pi*(f+f*3*tt)*tt)*np.exp(-tt*60)*0.4
    return y*e*0.8*gain+bub*gain
def norm(x,peak=0.89):
    m=np.max(np.abs(x)) or 1
    return x/m*peak
def save(name,x,peak=0.89):
    x=norm(x,peak); fade=int(0.01*SR); x[-fade:]*=np.linspace(1,0,fade)
    wav='/tmp/sfxout/'+name+'.f32'
    x.astype(np.float32).tofile(wav)
    subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','1','-i',wav,'-c:a','libmp3lame','-b:a','80k',sys.argv[1]+'/'+name+'.mp3'],check=True)
    os.remove(wav)
L=load
# dobbelsteen: harde landing en uitrollen op hout
d=[(0,L('impact_wood_medium_002'),1.0),(0.16,L('impact_wood_light_000'),0.7),(0.29,L('impact_wood_light_002'),0.5),(0.38,L('impact_wood_light_004'),0.38),(0.45,L('impact_wood_light_001'),0.25),(0.5,L('impact_wood_light_003'),0.15)]
save('dobbel',mix(d))
save('dobbel-klein',mix([(0,L('impact_wood_light_001'),0.8),(0.11,L('impact_wood_light_003'),0.45),(0.19,L('impact_wood_light_000'),0.25)]),0.7)
save('natuurlijk-20',mix([(0,chime([784,988,1175,1568],0.07,0.7),1.0),(0,L('impact_bell_heavy_001'),0.25)]))
save('natuurlijk-1',mix([(0,boom(48,0.9),1.0),(0.02,L('impact_soft_heavy_001'),0.8)]),0.7)
save('raak',mix([(0,L('impact_punch_medium_000'),1.0)]))
save('raak-zwaar',mix([(0,L('impact_punch_heavy_001'),1.0),(0,L('impact_metal_heavy_002'),0.45),(0,boom(60,0.5),0.5)]))
save('mis',whoosh(0.4,0.02,0.4),0.6)
save('zwaai',whoosh(0.28,0.04,0.55),0.7)
save('zwaard-raak',mix([(0,L('impact_metal_light_001'),0.9),(0,L('knife_slice'),0.7),(0.01,L('impact_punch_medium_002'),0.6)]))
save('dolk-raak',mix([(0,L('knife_slice_2'),1.0),(0.02,L('impact_punch_medium_003'),0.4)]))
save('bijl-raak',mix([(0,L('chop'),1.0),(0.01,L('impact_punch_heavy_002'),0.6)]))
save('hamer-raak',mix([(0,L('impact_mining_001'),1.0),(0,L('impact_plank_medium_001'),0.6),(0,boom(70,0.4),0.5)]))
save('wapen-trek',L('draw_knife_1'),0.6)
save('boog',mix([(0,L('pluck_001'),0.8),(0.04,whoosh(0.25,0.08,0.6),0.6)]),0.7)
save('pijl-raak',mix([(0,L('impact_wood_heavy_001'),0.8),(0,L('impact_punch_medium_001'),0.5)]))
save('vuur',fire(0.95))
save('vuur-groot',mix([(0,fire(1.3),1.0),(0.1,boom(45,1.0),0.6)]))
save('heilig',mix([(0,chime([523,659,784,1047,1319],0.06,1.0),1.0),(0,whoosh(0.8,0.01,0.12),0.5)]),0.75)
save('genezing',mix([(0,chime([392,523,659,784,1047],0.11,1.2),1.0)]),0.7)
save('zegen',mix([(0,chime([659,784,988,1319,1568],0.12,1.4),1.0),(0,L('impact_glass_light_002'),0.15)]),0.7)
save('water',splash(0.8))
save('stap-magie',whoosh(0.55,0.01,0.2),0.6)
save('beurt',mix([(0,L('impact_bell_heavy_000'),0.5),(0,chime([880],0.1,0.6),0.25)]),0.55)
save('ronde-helden',mix([(0,L('impact_bell_heavy_002'),1.0),(0.42,L('impact_bell_heavy_003'),0.75)]),0.7)
save('ronde-vijanden',mix([(0,boom(52,1.0),1.0),(0,L('impact_soft_heavy_000'),0.8),(0.45,boom(46,1.1),0.9),(0.45,L('impact_soft_heavy_002'),0.7)]),0.85)
save('neer',mix([(0,L('impact_soft_heavy_003'),1.0),(0,boom(40,0.7),0.6),(0.12,L('drop_leather'),0.6)]))
save('dood',mix([(0,L('impact_soft_heavy_004'),1.0),(0.1,whoosh(0.6,0.01,0.15),0.5)]),0.7)
for i in range(4): save(f'stap-{i}',L(f'footstep_wood_00{i}'),0.35)
save('opstaan',chime([523,659,784,1047],0.08,0.9),0.65)
save('verschijn',mix([(0,whoosh(0.7,0.01,0.1),0.8),(0,boom(55,0.7),0.6)]),0.7)
save('klik',L('click_002'),0.4)
