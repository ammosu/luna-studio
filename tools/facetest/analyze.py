import json,sys,statistics as st
for id in sys.argv[1:]:
    L=json.load(open(f"out/{id}.json")); raw=[r for r in L['raw'] if r['face']]; out=[o for o in L['out'] if o['face']]
    print(f"=== {id}: raw {len(raw)} out {len(out)}")
    z=raw[0]['face']; print(" zero(first face):",{k:round(v,2) for k,v in z.items()})
    for k in ['yaw','pitch','roll','gazeX','gazeY','brow','jaw','smile','blinkL','blinkR']:
        v=[r['face'][k] for r in raw]; print(f"  raw {k:6s} min {min(v):6.2f} med {st.median(v):6.2f} max {max(v):6.2f}")
    # blinks
    ev=[r['t'] for r in raw if max(r['face']['blinkL'],r['face']['blinkR'])>.5]
    print("  raw blink>.5 at t:",[round(t,2) for t in ev][:20])
    lo=[(round(o['t'],2),round(o['face']['eyeOpenL'],2),round(o['face']['eyeOpenR'],2)) for o in out if min(o['face']['eyeOpenL'],o['face']['eyeOpenR'])<.6]
    print("  out eyeOpen<.6:",lo[:12], len(lo))
    # regress gazeX on yaw, gazeY on pitch
    import numpy as np
    a=np.array([[r['face']['yaw'],r['face']['gazeX'],r['face']['pitch'],r['face']['gazeY'],r['face']['smile'],r['face']['jaw']] for r in raw])
    for i,j,n in[(0,1,'gazeX~yaw'),(2,3,'gazeY~pitch'),(4,1,'gazeX~smile'),(4,3,'gazeY~smile')]:
        c=np.corrcoef(a[:,i],a[:,j])[0,1]; s=np.polyfit(a[:,i],a[:,j],1)[0]; print(f"  {n}: r {c:.2f} slope {s:.3f}")
