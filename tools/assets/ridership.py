"""Hourly station entries for the crowd model: writes public/assets/crowd.json.

  python3 tools/assets/ridership.py          the HAND-MADE model below (what is shipped)
  python3 tools/assets/ridership.py --api    real MTA counts from data.ny.gov

The shipped file is NOT MTA data. data.ny.gov could not be reached when this was made, so every daily total in
BUSY is a rough estimate typed in by hand, and every hourly curve is a made-up shape for "people leaving home",
"people leaving work" and "weekend". The --api path asks for the "MTA Subway Hourly Ridership" table with
server-side grouping and writes the same file, but it has never been run: check its output before shipping it.

File: {source, wd: {stop: 24 chars}, we: {stop: 24 chars}}. Each char is one hour's average entries for the whole
station complex on a log scale: entries = 1.13 ** (ord(c) - 40) - 1. src/ridership.js turns this into car loads.
"""
import json, math, os, sys, urllib.parse, urllib.request

A = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'assets')
L = json.load(open(os.path.join(A, 'lines.json')))
S = L['stops']

# platforms of one complex share their entries. The first id is the one used in BUSY.
JOIN = '''127 725 902 R16 A27|631 723 901|D17 R17|635 L03 R20|229 418 A38 M22|125 A24|629 R11 B08|D16 724|A36 228 E01 R25
F11 630|639 Q01 R23 M20|A32 D20|D21 637|132 D19 L02|A31 L01|701|710 G14|719 G22 F09|718 R09|235 D24 R31|A41 R29|232 423 R28
414 D11|222 415|112 A09|A12 D13|640 M21|F15 M18|G29 L10|L17 M08|A51 J27 L22|239|S04|254 L26|F23 R33|B16 N04|A45 S01'''
join = {}
for g in JOIN.replace('\n', '|').split('|'):
    g = g.split()
    for x in g: join[x] = g[0]

# thousands of entries on a weekday, and how much of the station is jobs, shops and schools rather than homes (0-1)
BUSY = {k: (float(a), float(b)) for k, a, b in (x.split(':') for x in '''
127:190:.62 631:120:.82 D17:95:.72 635:80:.6 128:60:.62 A28:55:.65 229:65:.85 125:55:.6 629:52:.72 D16:45:.86 D15:45:.92
A36:45:.85 F11:48:.9 639:40:.55 A32:35:.5 D21:32:.6 132:40:.55 A31:32:.6 626:45:.32 627:26:.5 628:24:.62 625:18:.2
621:22:.32 622:9:.15 623:8:.15 624:9:.15 632:26:.78 633:18:.72 634:22:.75 636:15:.65 638:11:.65 640:26:.8
420:20:.88 419:18:.93 230:16:.93 142:14:.75 139:5:.8 138:6:.8 137:18:.6 136:6:.6 135:6:.65 134:11:.65 133:11:.45 131:9:.65
130:15:.65 129:14:.68 126:20:.7 124:16:.55 123:28:.32 122:14:.3 121:14:.22 120:28:.2 119:9:.12 118:10:.2 117:15:.55 116:7:.35
115:12:.35 114:8:.1 113:8:.1 112:20:.45 111:9:.15 110:6:.1 109:5:.12 108:5:.1 107:2:.15 106:5:.2 104:6:.15 103:3:.12 101:5:.2
225:12:.25 224:11:.12 226:9:.12 227:9:.12 301:3:.1 302:3:.1
A02:6:.08 A03:6:.08 A05:3.5:.1 A06:8:.1 A07:12:.1 A10:4:.1 A11:2.5:.1 A12:20:.2 A14:3.5:.15 A15:20:.3 A16:4:.12 A17:4:.12 A18:3.5:.12
A19:6:.12 A20:6:.15 A21:9:.5 A22:8:.2 A25:15:.6 A30:16:.65 A33:9:.7 A34:15:.6
D14:14:.75 B10:9:.85 R13:14:.75 R14:19:.75 R15:16:.8 R18:13:.78 R19:15:.75 R21:12:.65 R22:12:.8 R24:7:.85 R26:5:.88 R27:12:.85
D18:18:.7 D22:18:.25 F14:12:.4 F15:22:.35 F16:9:.15 M19:4:.5 M23:7:.9 L05:6:.45 L06:18:.25 F12:15:.92 B06:6:.2 B04:7:.08 Q03:20:.3 Q04:19:.25 Q05:17:.2
201:3.5:.1 204:2:.1 205:4:.12 206:2.5:.1 207:3:.1 208:4:.12 209:2.5:.1 210:4.5:.1 211:4:.15 212:2:.1 213:5:.12 214:4:.12 215:4:.1 216:4:.1
217:6:.12 218:3:.12 219:5:.1 220:3:.12 221:18:.42 222:11:.35
401:5:.08 402:5:.12 405:5:.35 406:6:.15 407:9:.35 408:5:.1 409:7:.1 410:5:.08 411:5:.08 412:6:.1 413:7:.12 414:20:.45 416:3:.4
501:2.5:.08 502:2.5:.1 503:3:.08 504:2.5:.12 505:2:.12
601:5:.15 602:1.7:.08 603:1.7:.08 604:4:.2 606:2:.1 607:4:.08 608:13:.15 609:4:.06 610:6:.06 611:4:.06 612:1.5:.1 613:8:.35 614:3:.12
615:3:.12 616:2:.08 617:3:.1 618:5:.08 619:6:.3
D01:4.5:.12 D03:5:.25 D04:5.5:.12 D05:9:.3 D06:3.5:.08 D07:6:.08 D08:4:.08 D09:5:.08 D10:6:.12 D12:3:.12
701:50:.4 702:4:.5 705:9:.08 706:15:.12 707:17:.12 708:13:.1 709:13:.15 710:45:.3 711:5:.1 712:14:.15 713:8:.1 714:11:.12 715:9:.12 716:8:.45
718:9:.4 719:20:.6 720:6:.65 721:12:.3 726:20:.75
235:35:.5 A41:28:.72 232:28:.75 233:7:.55 234:10:.5 236:5:.2 237:9:.25 238:6:.35 239:9:.25 248:5:.12 249:6:.08 250:24:.12 251:7:.08 252:5:.08
253:5:.1 254:7:.15 255:4:.1 256:3:.08 257:5:.12 241:4:.35 242:4:.1 243:5:.2 244:8:.12 245:4:.08 246:7:.12 247:15:.35 231:5:.15
A40:7:.25 A42:9:.5 A43:4:.2 A44:5:.12 A45:5:.12 A46:14:.12 A47:4:.08 A48:12:.1 A49:4:.08 A50:4:.08 A51:9:.15 A55:8:.08
D25:10:.18 D26:8:.2 D27:5:.08 D28:14:.12 D30:5:.08 D31:8:.12 D33:6:.15 D34:6:.12 D35:9:.15 D39:10:.15 D40:9:.12 D43:9:.25 D42:3:.25
F18:8:.7 F20:8:.15 F21:9:.1 F22:4:.2 F23:10:.2 F24:10:.15 F27:9:.08 R30:14:.6 R36:9:.15 R41:9:.12 R44:9:.2 R45:5:.08
F01:18:.12 F02:7:.08 F03:7:.12 F04:5:.25 F05:3:.1 F06:15:.3 F07:3:.1 G05:18:.3 G06:15:.35 G07:4:.12 G08:22:.2 G09:8:.08 G10:12:.12 G11:15:.25
G12:14:.1 G13:11:.08 G15:3:.1 G16:4:.12 G18:7:.1 G19:12:.15 G20:4:.35 G21:9:.4
L08:28:.4 L10:15:.2 L11:7:.1 L12:6:.12 L13:6:.1 L14:5:.4 L15:7:.2 L16:9:.08 L17:15:.15 L19:6:.08 L29:8:.12 G26:9:.12 G28:7:.08
M16:12:.2 M11:7:.12 M01:4:.15 M04:6:.08 R01:13:.12 R03:6:.12 R04:12:.12 R05:11:.12 R06:6:.15 R08:4:.3 H11:4:.12 H03:3:.5 N02:9:.12 S31:12:.45
'''.split())}

# share of a day's entries in each hour
HOME = [.006, .003, .002, .002, .005, .02, .06, .125, .14, .085, .055, .045, .043, .043, .05, .055, .05, .048, .045, .035, .027, .022, .019, .012]
WORK = [.012, .005, .003, .002, .002, .004, .01, .02, .03, .028, .028, .034, .045, .052, .062, .09, .13, .165, .11, .06, .04, .032, .028, .02]
WE_HOME = [.02, .012, .008, .006, .006, .01, .018, .028, .04, .055, .065, .072, .077, .08, .08, .078, .074, .07, .062, .05, .038, .032, .027, .022]
WE_WORK = [.03, .02, .014, .008, .005, .005, .008, .014, .022, .032, .043, .055, .066, .075, .082, .086, .087, .083, .074, .06, .045, .038, .034, .03]


def handmade():
    wd, we = {}, {}
    for s, v in S.items():
        k = join.get(s, s)
        if k in BUSY: n, j = BUSY[k]
        elif s[0] == 'S': n, j = .6, .1  # Staten Island
        elif s[0] == 'H': n, j = .7, .1  # the Rockaways
        else: n, j = 4, .1  # an ordinary residential stop
        wd[s] = [n * 1000 * ((1 - j) * a + j * b) for a, b in zip(HOME, WORK)]
        we[s] = [n * 1000 * ((1 - j) * .56 * a + j * .5 * b) for a, b in zip(WE_HOME, WE_WORK)]
    return 'Hand-made estimate, not MTA data', wd, we


def api(t0='2024-09-01', t1='2024-12-01', table='wujg-7c2s'):
    def ask(dow, days):
        q = {'$select': 'station_complex_id,avg(latitude) as la,avg(longitude) as lo,date_extract_hh(transit_timestamp) as h,sum(ridership) as r',
             '$where': f"transit_mode='subway' and transit_timestamp>='{t0}' and transit_timestamp<'{t1}' and date_extract_dow(transit_timestamp) in ({dow})",
             '$group': 'station_complex_id,h', '$limit': '50000'}
        r = urllib.request.Request(f'https://data.ny.gov/resource/{table}.json?' + urllib.parse.urlencode(q), headers={'User-Agent': 'python'})
        c = {}
        for x in json.load(urllib.request.urlopen(r, timeout=300)):
            e = c.setdefault(x['station_complex_id'], [float(x['la']), float(x['lo']), [0] * 24])
            e[2][int(x['h'])] = float(x['r']) / days
        return c
    from datetime import date, timedelta
    a, b = date.fromisoformat(t0), date.fromisoformat(t1)
    D = [(a + timedelta(i)).weekday() for i in range((b - a).days)]
    out = []
    for dow, days in (('1,2,3,4,5', sum(d < 5 for d in D)), ('0,6', sum(d > 4 for d in D))):
        c, t = ask(dow, days), {}
        for s, v in S.items():  # nearest complex to the platform
            d, e = min((math.hypot(x[0] - v['la'], (x[1] - v['lo']) * .758), x[2]) for x in c.values())
            if d > .004: print('no complex near', s, v['n'])
            t[s] = e
        out.append(t)
    return f'MTA Subway Hourly Ridership, {t0} to {t1}', *out


src, wd, we = api() if '--api' in sys.argv else handmade()
enc = lambda t: {k: ''.join(chr(min(126, 40 + round(math.log(1 + x, 1.13)))) for x in v) for k, v in t.items()}
f = os.path.join(A, 'crowd.json')
json.dump({'source': src, 'wd': enc(wd), 'we': enc(we)}, open(f, 'w'), separators=(',', ':'))
print(src, os.path.getsize(f) >> 10, 'KB')
