import json,sys,numpy as np
for id in sys.argv[1:]:
    L=json.load(open(f"out/{id}.json")); raw=[r for r in L['raw'] if r['face']]; out=[o for o in L['out'] if o['face']]
    tr=np.array([r['now'] for r in raw]); to=np.array([o['now'] for o in out])
    for rk,ok,g,lim in [('yaw','angleX',.65,12),('pitch','angleY',.8,12),('roll','angleZ',.8,12)]:
        z=np.median([r['face'][rk] for r in raw[:10]])
        tgt=np.clip((np.array([r['face'][rk] for r in raw])-z)*g,-lim,lim); y=np.array([o['face'][ok] for o in out])
        ts=np.arange(max(tr[0],to[0])+500,min(tr[-1],to[-1])-500,5.0)
        a=np.interp(ts,tr,tgt); b=np.interp(ts,to,y)
        best=max(range(0,60),key=lambda k: np.corrcoef(a[:len(a)-k],b[k:])[0,1])
        print(f"{id} {ok}: lag {best*5} ms, corr {np.corrcoef(a[:len(a)-best],b[best:])[0,1]:.3f}, sign {np.sign(np.corrcoef(a,b)[0,1]):+.0f}")
