# Packs the station research (tools/assets/stations/*.json, with sources) into public/assets/stations.json.
import glob, json, os
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
out = {}
for f in sorted(glob.glob(R + '/tools/assets/stations/*.json')):
    for i, s in json.load(open(f)).items():
        t = {k: v for k, v in s.items() if k not in ('sources', 'note', 'unverified') and v not in (None, [], '')}
        for a in t.get('art', []):
            a.pop('desc', None)
        out[i] = t
json.dump(out, open(R + '/public/assets/stations.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print(len(out), 'stations')
