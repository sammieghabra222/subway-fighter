import csv,json,collections
D='/tmp/gtfs/'
R=lambda f:csv.DictReader(open(D+f,encoding='utf-8-sig'))
stops={s['stop_id']:s for s in R('stops.txt')}
routes={r['route_id']:r for r in R('routes.txt')}
trips={t['trip_id']:t for t in R('trips.txt') if t['service_id'] not in('Saturday','Sunday')}
print({t['service_id'] for t in trips.values()})
st=collections.defaultdict(list)
for s in R('stop_times.txt'):
    if s['trip_id'] in trips: st[s['trip_id']].append((int(s['stop_sequence']),s['stop_id'],s['departure_time']))
pat=collections.defaultdict(collections.Counter);ex={}
for t,l in st.items():
    l.sort(); h=int(l[0][2][:2])
    if not 6<=h<=20: continue
    k=(tuple(x[1] for x in l)); r=trips[t]['route_id']; key=(trips[t]['direction_id'],trips[t]['trip_headsign'],k)
    pat[r][key]+=1; ex.setdefault((r,key),l)
tr=collections.defaultdict(set)
for r in pat:
    for (d,h,k),n in pat[r].items():
        for x in k: tr[x[:-1]].add(r)
xf=collections.defaultdict(set)
for x in R('transfers.txt'):
    xf[x['from_stop_id']].add(x['to_stop_id'])
out={'routes':[],'stops':{}}
for r in sorted(pat,key=lambda r:int(routes[r]['route_sort_order'])):
    ps=[];
    for d in '01':
        c=[(n,h,k) for (dd,h,k),n in pat[r].items() if dd==d]; tot=sum(x[0] for x in c)
        seen=set()
        for n,h,k in sorted(c,reverse=True):
            if h in seen or (n<tot*.12 and seen): continue
            seen.add(h)
            l=ex[(r,(d,h,k))]; sec=lambda s:sum(int(a)*b for a,b in zip(s.split(':'),(3600,60,1)))
            T=[sec(x[2]) for x in l]
            ps.append({'dir':d,'to':h,'n':n,'s':[x[:-1] for x in k],'t':[b-a for a,b in zip(T,T[1:])]})
    q=routes[r]; out['routes'].append({'id':r,'name':q['route_short_name'],'long':q['route_long_name'],'color':'#'+q['route_color'],'text':'#'+q['route_text_color'],'p':ps})
    print(r,[(p['dir'],p['to'],p['n'],len(p['s'])) for p in ps])
used={x for r in out['routes'] for p in r['p'] for x in p['s']}
for s in sorted(used):
    x=set(tr[s]); [x.update(tr[o]) for o in xf[s]]
    out['stops'][s]={'n':stops[s]['stop_name'],'la':float(stops[s]['stop_lat']),'lo':float(stops[s]['stop_lon']),'x':sorted(x)}
json.dump(out,open('/tmp/w/lines.json','w'),separators=(',',':'))
print(len(used),len({v['n'] for v in out['stops'].values()}))
print(' '.join(f"{k}:{v['n']}" for k,v in out['stops'].items()))
