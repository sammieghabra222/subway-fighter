"""Dresses Microsoft Rocketbox avatars (MIT) as people who have been living rough: grime, worn clothes, beards, matted
hair, hats, blankets. Reads /tmp/w/riders/raw_<name>.glb and src/<name>/, writes /tmp/w/riders/bake/<rider>/ for riders.mjs.

  python riders.py [rider ...]
"""
import json, os, struct, sys, glob
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage
from scipy.spatial import cKDTree

W = '/tmp/w/riders/'
SZ = 1024
rgb = lambda h: np.array([int(h[i : i + 2], 16) for i in (1, 3, 5)], float) / 255
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
unit = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)

RIDERS = {
    'prophet': dict(src='Male_Adult_05', skin='pale', dirt=1.0, tint=(0.62, 0.58, 0.52), sat=0.55, beard=(420, 0.13, '#aaa296'), hair=(280, 0.14, '#7a736a'), hat='#4a4238', drape='poncho', cloth=('#6f7072', '#565759', 'army'), bagfeet=1, seed=1),
    'maestro': dict(src='Medical_Male_01', skin='pale', dirt=1.0, tint=(0.50, 0.41, 0.30), sat=0.7, legs=(0.23, 0.22, 0.21), beard=(520, 0.034, '#3a2d24'), hair=(420, 0.17, '#3a2d24'), scarf='#6d2f2a', cloth=('#6d2f2a', '#4b2320', 'plain'), bagfeet=0, seed=2),
    'dispatcher': dict(src='Construction_Male_03', drop='helmet|tools', skin='dark', dirt=0.9, tint=(0.62, 0.62, 0.66), sat=0.38, beard=(560, 0.040, '#3d3733'), hat='#5b2f22', vest=1, scarf='#5b5a4a', cloth=('#5b5a4a', '#403f36', 'plain'), seed=3),
    'king': dict(src='Sports_Male_01', skin='pale', dirt=1.0, tint=None, sat=0.85, pants='#64625d', beard=(330, 0.08, '#6b5038'), hair=(400, 0.21, '#6b5238'), drape='cape', cloth=('#7a2f2b', '#28342f', 'plaid'), crown=1, seed=4),
    'manager': dict(src='Business_Female_01', skin='dark', dirt=0.95, tint=(1.5, 1.38, 1.22), sat=0.8, hair=(480, 0.15, '#332822'), drape='shawl', cloth=('#8a6a33', '#6b4f26', 'knit'), bagfeet=1, seed=5),
    'birdlady': dict(src='Business_Female_02', drop='glasses', skin='pale', dirt=0.9, tint=(0.62, 0.60, 0.58), sat=0.55, hair=(380, 0.22, '#aa9d89'), hat='#3f5560', scarf='#7b6f86', cloth=('#7b6f86', '#5c5468', 'plain'), seed=6),
}

CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


class Glb:
    def __init__(s, f):
        b = open(f, 'rb').read()
        n = struct.unpack('<I', b[12:16])[0]
        s.j, s.b = json.loads(b[20 : 20 + n]), b[28 + n :]

    def acc(s, i):
        a = s.j['accessors'][i]
        v = s.j['bufferViews'][a['bufferView']]
        n, d = NC[a['type']], np.dtype(CT[a['componentType']])
        st = v.get('byteStride') or d.itemsize * n
        raw = np.frombuffer(s.b, np.uint8, offset=v.get('byteOffset', 0) + a.get('byteOffset', 0), count=st * (a['count'] - 1) + d.itemsize * n)
        return np.frombuffer(raw[np.arange(a['count'])[:, None] * st + np.arange(d.itemsize * n)[None]].tobytes(), d).reshape(a['count'], n).copy()


class Noise:
    """Smooth noise in metres, so stains run across texture seams."""

    def __init__(s, seed):
        s.t = np.random.default_rng(seed).random((32, 32, 32)).astype(np.float32)

    def at(s, p):
        i = np.floor(p).astype(int)
        f = p - i
        f = (f * f * (3 - 2 * f)).astype(np.float32)
        r = 0
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1):
                    w = (f[..., 0] if a else 1 - f[..., 0]) * (f[..., 1] if b else 1 - f[..., 1]) * (f[..., 2] if c else 1 - f[..., 2])
                    r = r + w * s.t[(i[..., 0] + a) % 32, (i[..., 1] + b) % 32, (i[..., 2] + c) % 32]
        return r

    def fbm(s, p, f, o=4, stretch=(1, 1, 1)):
        p, r, a, t = p * np.array(stretch) * f, 0, 1, 0
        for k in range(o):
            r, t = r + a * s.at(p * 2**k + 7.3 * k), t + a
            a *= 0.55
        return r / t


def raster(uv, tri, attrs, size=SZ):
    out = np.zeros((size, size, attrs.shape[1]), np.float32)
    hit = np.zeros((size, size), bool)
    P = (uv % 1.0000001) * size - 0.5
    for t in tri:
        a, b, c = P[t]
        x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int).clip(0, size - 1)
        x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int).clip(0, size - 1)
        d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-9 or x1 - x0 > size * 0.7:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        v = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / d
        w = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / d
        m = (v >= -0.02) & (w >= -0.02) & (v + w <= 1.02)
        out[Y[m], X[m]] = (1 - v - w)[m][:, None] * attrs[t[0]] + v[m][:, None] * attrs[t[1]] + w[m][:, None] * attrs[t[2]]
        hit[Y[m], X[m]] = True
    ix = ndimage.distance_transform_edt(~hit, return_distances=False, return_indices=True)
    return out[ix[0], ix[1]]


class Rider:
    def __init__(s, name):
        s.name, s.o = name, RIDERS[name]
        o = s.o
        g = Glb(f"{W}raw_{o['src']}.glb")
        sk = g.j['skins'][0]
        s.joints = [g.j['nodes'][n]['name'] for n in sk['joints']]
        s.J = {n: i for i, n in enumerate(s.joints)}
        s.ibm = g.acc(sk['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float)
        s.bind = np.linalg.inv(s.ibm)
        s.at = {n: s.bind[i][:3, 3] for n, i in s.J.items()}
        s.m = {}
        for p in g.j['meshes'][0]['primitives']:
            A = p['attributes']
            n = g.j['materials'][p['material']]['name'].split('_')[-1]
            s.m[n] = dict(P=g.acc(A['POSITION']).astype(float), N=g.acc(A['NORMAL']).astype(float), uv=g.acc(A['TEXCOORD_0']).astype(float), j=g.acc(A['JOINTS_0']).astype(int), w=g.acc(A['WEIGHTS_0']).astype(float), t=g.acc(p['indices']).reshape(-1, 3).astype(int))
            w = s.m[n]['w']
            if w.max() > 2:
                w /= w.sum(1, keepdims=True)
        s.rng = np.random.default_rng(o['seed'])
        s.nz = Noise(o['seed'])
        s.out = f"{W}bake/{name}/"
        os.makedirs(s.out, exist_ok=True)
        s.eye = s.at['Bip01 REye'][2]
        s.mouth = s.at['Bip01 RMouthCorner'][2]
        s.extra, s.moved = [], {}

    def share(s, m, pat):
        """How much of each vertex follows the bones whose names contain any of these words."""
        ok = np.array([any(q in n for q in pat) for n in s.joints])
        return (s.m[m]['w'] * ok[s.m[m]['j']]).sum(1)

    # ---- paint
    def paint(s):
        o, nz = s.o, s.nz
        T = f"{W}src/{o['src']}/"
        for k in ('head', 'body'):
            m = s.m[k]
            f = glob.glob(T + f'*_{k}_color.tga')[0]
            c = np.asarray(Image.open(f).convert('RGB').resize((SZ, SZ), Image.LANCZOS), float) / 255
            hand = s.share(k, ('Hand', 'Finger'))
            leg = s.share(k, ('Thigh', 'Calf', 'Foot', 'Toe'))
            foot = s.share(k, ('Foot', 'Toe'))
            r = raster(m['uv'], m['t'], np.c_[m['P'], m['N'], hand, leg, foot])
            p, n = r[..., :3], r[..., 3:6]
            hand, leg, foot = r[..., 6], r[..., 7], r[..., 8]
            lum = c @ [0.3, 0.59, 0.11]
            soft = ndimage.gaussian_filter(lum, 7)
            crease = np.clip((soft - lum) * 7, 0, 1)  # dirt settles where the photo is already darker than around it
            big, mid, fine = nz.fbm(p, 5), nz.fbm(p + 3, 19), nz.fbm(p + 9, 70, 3)
            drip = nz.fbm(p + 5, 26, 3, (1, 1, 0.16))
            x, y, z = p[..., 0], p[..., 1], p[..., 2]
            D = o['dirt']
            if k == 'head':
                skin = np.ones_like(z)
                hairline = s.hairline(x, y)
                skin *= 1 - sm(-0.004, 0.012, z - hairline)
                c = s.skin(c, lum, crease, big, mid, fine, p, D) * skin[..., None] + (c * (0.62 + 0.3 * mid[..., None])) * (1 - skin[..., None])
            else:
                bare = sm(0.35, 0.65, hand)
                if o.get('pants'):
                    hem = np.where(x > 0, 0.30, 0.17) + (mid - 0.5) * 0.09
                    waist = 1.0 + 0.012 * np.sin(x * 60)
                    cover = sm(-0.004, 0.004, z - hem) * (1 - sm(-0.004, 0.004, z - waist)) * (1 - bare)
                    hole = sm(0.60, 0.63, nz.fbm(p + 2, 26, 3) + 0.24 * np.exp(-(((x - 0.1) / 0.05) ** 2) - ((z - 0.53) / 0.055) ** 2) * (y < 0.03) - 0.03)
                    cover *= 1 - hole * sm(0.76, 0.70, z)  # the avatar wears printed shorts above that
                    bare = np.maximum(bare, 1 - cover)
                    fold = nz.fbm(p + 1, 13, 4, (1, 1, 0.45))
                    band = sm(0.945, 0.95, z)
                    weave = 0.96 + 0.05 * np.sin(x * 900) * np.sin(z * 900)
                    cloth = rgb(o['pants'])[None, None] * ((0.55 + 0.95 * (fold - 0.18)) * weave * (1 - 0.35 * band))[..., None]
                    edge = np.exp(-(((z - hem) / 0.012) ** 2)) + np.exp(-(((z - 0.947) / 0.004) ** 2))
                    cloth = cloth * (1 - 0.45 * np.clip(edge, 0, 1))[..., None]
                else:
                    cloth = lum[..., None] * (1 - o['sat']) + c * o['sat']
                    t = np.array(o['tint'])
                    if o.get('legs'):
                        L = (leg > 0.5) & (z < 0.62) & (foot < 0.5)
                        inner = nd = (z < 0.60)[..., None] * 1.0
                        t = np.array(o['legs']) * sm(0.60, 0.585, z)[..., None] * L[..., None] + t * (1 - sm(0.60, 0.585, z)[..., None] * L[..., None])
                    cloth = cloth * t
                    if o['src'] == 'Business_Female_01':
                        cloth = np.where((lum > 0.45)[..., None], cloth * 0.42 * np.array([1, 0.93, 0.8]), cloth + 0.012)
                cloth = s.cloth(cloth, crease, big, mid, fine, drip, p, n, leg, D)
                b2 = bare[..., None]
                c = s.skin(c, lum, crease, big, mid, fine, p, D, hand=hand, foot=foot) * b2 + cloth * (1 - b2)
            Image.fromarray((np.clip(c, 0, 1) * 255).astype(np.uint8)).save(s.out + k + '.png')
            f = glob.glob(T + f'*_{k}_normal.tga')
            Image.open(f[0]).convert('RGB').resize((512, 512), Image.LANCZOS).save(s.out + k + '_n.png')
        f = glob.glob(T + '*[0-9]_opacity_color.tga')
        if f and 'opacity' in s.m:
            Image.open(f[0]).convert('RGBA').resize((512, 512), Image.LANCZOS).save(s.out + 'opacity.png')

    def hairline(s, x, y):
        """Lowest height of the hair at this place on the head."""
        a = np.abs(np.arctan2(x, -(y - 0.0)))  # 0 is the face, pi the back
        return s.eye + np.interp(a, [0, 0.7, 1.15, 1.5, 1.9, 3.2], [0.068, 0.062, 0.035, 0.012, -0.03, -0.075])

    def skin(s, c, lum, crease, big, mid, fine, p, D, hand=0, foot=0):
        o = s.o
        pale = o['skin'] == 'pale'
        x, y, z = p[..., 0], p[..., 1], p[..., 2]
        c = c * (np.array([0.84, 0.77, 0.69]) if pale else np.array([0.88, 0.84, 0.80]))
        soot = rgb('#2a221b') if pale else rgb('#1a1613')
        # weathered cheeks and nose, tired eyes
        g = lambda cx, cz, rx, rz: np.exp(-(((np.abs(x) - cx) / rx) ** 2) - ((z - cz) / rz) ** 2) * (y < 0.0) * (z > s.mouth - 0.1)
        red = np.clip(g(0.036, s.eye - 0.035, 0.02, 0.02) + 1.1 * g(0, s.eye - 0.035, 0.013, 0.016), 0, 1) * (0.5 + mid)
        c = c * (1 - red[..., None] * (np.array([0.0, 0.13, 0.14]) if pale else np.array([0.0, 0.10, 0.12])))
        bag = g(0.032, s.eye - 0.014, 0.016, 0.007)
        c = c * (1 - bag[..., None] * np.array([0.26, 0.34, 0.26]))
        lips = g(0, s.mouth + 0.004, 0.026, 0.010) * (y < -0.02)
        c = c * (1 - lips[..., None]) + (c * 0.45 + c.mean(-1, keepdims=True) * np.array([0.52, 0.42, 0.38])) * lips[..., None]
        if o.get('beard'):  # stubble under the beard, so its edge is not a hard line
            ax = np.abs(x)
            top = s.mouth + np.interp(ax, [0, 0.028, 0.045, 0.062, 0.08], [-0.004, 0.0, 0.016, 0.045, 0.07])
            st = sm(0.012, -0.012, z - top) * sm(-0.115, -0.07, z - s.mouth) * (y < 0.05) + g(0, s.mouth + 0.018, 0.03, 0.008)
            st = np.clip(st, 0, 1) * (0.35 + 0.75 * sm(0.35, 0.65, s.nz.fbm(p + 4, 260, 2))) * (1 - lips)
            c = c * (1 - 0.62 * np.clip(st, 0, 1)[..., None]) + rgb(o['beard'][2]) * 0.30 * np.clip(st, 0, 1)[..., None]
        if not isinstance(foot, int):
            c = c * (1 - 0.1 * sm(0.4, 0.6, big))[..., None]
        ext = np.maximum(hand, foot)
        a = 0.50 * crease + 0.62 * sm(0.50, 0.72, 0.55 * mid + 0.45 * big) + 0.22 * sm(0.5, 0.62, fine)
        a = a * (0.95 + 0.6 * ext) + 0.24 * ext
        a = np.clip(a * D, 0, 0.8)[..., None]
        return c * (1 - a) + (c * 0.35 + soot * 0.55) * a

    def cloth(s, c, crease, big, mid, fine, drip, p, n, leg, D):
        x, y, z = p[..., 0], p[..., 1], p[..., 2]
        # sun-faded shoulders, then dirt climbing from the hems, on knees and seat, cuffs, belly
        c = c * (1 + 0.22 * np.clip(n[..., 2], 0, 1) * sm(1.1, 1.4, z))[..., None]
        hem = sm(0.42, 0.04, z + 0.16 * (mid - 0.5))
        knee = np.exp(-(((z - 0.50) / 0.09) ** 2)) * (n[..., 1] < 0) * leg
        seat = np.exp(-(((z - 0.86) / 0.10) ** 2)) * np.clip(n[..., 1], 0, 1)
        cuff = sm(0.42, 0.52, np.abs(x)) * (z > 0.9)
        belly = np.exp(-((x / 0.11) ** 2) - ((z - 1.18) / 0.16) ** 2) * (n[..., 1] < 0)
        where = 0.36 + 0.75 * hem + 0.5 * knee + 0.55 * seat + 0.55 * cuff + 0.4 * belly
        a = np.clip(where * (0.25 + 1.5 * sm(0.36, 0.72, 0.6 * mid + 0.4 * big)) + 0.35 * crease, 0, 1) * 0.72 * D
        mud = rgb('#3a2f24') * (0.6 + 0.8 * fine[..., None])
        c = c * (1 - a[..., None]) + (0.42 * c + 0.58 * mud) * a[..., None]
        # spills: a soft middle with a darker tide line, and a few runs
        q = 0.65 * s.nz.fbm(p + 11, 8, 3) + 0.35 * big
        c = c * (1 - 0.24 * sm(0.57, 0.62, q) - 0.26 * np.exp(-(((q - 0.585) / 0.008) ** 2)))[..., None]
        c = c * (1 - 0.28 * sm(0.60, 0.74, drip))[..., None]
        # dried salt and dust
        dust = sm(0.60, 0.78, s.nz.fbm(p + 21, 24, 4)) * (0.16 + 0.35 * hem)
        c = c * (1 - dust[..., None]) + rgb('#8d8474') * dust[..., None]
        # worn through: pale threads round a dark hole
        h = s.nz.fbm(p + 31, 30, 3) + 0.10 * knee + 0.05 * cuff
        thr = 0.755 if not s.o.get('pants') else 2
        c = c * (1 - 0.8 * sm(thr, thr + 0.02, h))[..., None]
        c = c + 0.16 * (np.exp(-(((h - thr + 0.008) / 0.010) ** 2)) * (0.4 + fine))[..., None]
        return c * (0.88 + 0.24 * fine[..., None])

    # ---- shapes
    def weigh(s, V, k=6, src=('body', 'head'), pts=None, only=None):
        """Bone weights borrowed from the nearest skin."""
        P = np.concatenate([s.m[q]['P'] if pts is None else pts[q] for q in src])
        J = np.concatenate([s.m[q]['j'] for q in src])
        w = np.concatenate([s.m[q]['w'] for q in src])
        if only is not None:
            keep = np.concatenate([1 - s.share(q, only) for q in src]) > 0.5
            P, J, w = P[keep], J[keep], w[keep]
        d, i = cKDTree(P).query(V, k)
        q = 1 / (d + 0.01) ** 2
        q /= q.sum(1, keepdims=True)
        full = np.zeros((len(V), len(s.joints)))
        for a in range(k):
            for b in range(4):
                np.add.at(full, (np.arange(len(V)), J[i[:, a], b]), q[:, a] * w[i[:, a], b])
        return full

    @staticmethod
    def top4(full):
        j = np.argsort(-full, 1)[:, :4]
        w = np.take_along_axis(full, j, 1)
        return j, w / w.sum(1, keepdims=True)

    def rigid(s, V, bone):
        f = np.zeros((len(V), len(s.joints)))
        f[:, s.J[bone]] = 1
        return f

    def add(s, mat, V, t, uv, full, N=None):
        V, t, uv = np.asarray(V, float), np.asarray(t, int), np.asarray(uv, float)
        if N is None:
            N = np.zeros_like(V)
            fn = np.cross(V[t[:, 1]] - V[t[:, 0]], V[t[:, 2]] - V[t[:, 0]])
            for a in range(3):
                np.add.at(N, t[:, a], fn)
            # share normals across coincident points so tubes and domes have no seam
            _, inv = np.unique(np.round(V, 5), axis=0, return_inverse=True)
            inv = inv.ravel()
            S = np.zeros((inv.max() + 1, 3))
            np.add.at(S, inv, N)
            N = S[inv]
        j, w = s.top4(full)
        s.extra.append(dict(mat=mat, P=V, N=unit(N), uv=uv, j=j, w=w, t=t))

    @staticmethod
    def grid(n, m):
        i, j = np.meshgrid(np.arange(n - 1), np.arange(m - 1), indexing='ij')
        a = (i * m + j).ravel()
        return np.concatenate([np.c_[a, a + m, a + 1], np.c_[a + 1, a + m, a + m + 1]])

    def sample(s, k, ok, n, w=None):
        """Random points on the triangles that pass a test."""
        m = s.m[k]
        A = m['P'][m['t']]
        c = A.mean(1)
        keep = ok(c)
        T = m['t'][keep]
        A = A[keep]
        area = np.linalg.norm(np.cross(A[:, 1] - A[:, 0], A[:, 2] - A[:, 0]), axis=1)
        i = s.rng.choice(len(T), n, p=area / area.sum())
        r = np.sort(s.rng.random((n, 2)), 1)
        b = np.c_[r[:, 0], r[:, 1] - r[:, 0], 1 - r[:, 1]][..., None]
        return (A[i] * b).sum(1), unit((m['N'][T[i]] * b).sum(1))

    def ribbons(s, P, N, length, width, comb, stiff, seg=4, collide=True, lift=0.8, mess=0.42):
        """Locks of hair: tapered strips that leave the skin, fall, and stay outside the skull."""
        n = len(P)
        g = s.rng
        H = s.m['head']['P']
        tree = cKDTree(H)
        d = unit(N * lift + comb + g.normal(size=(n, 3)) * mess)
        L = (length * g.uniform(0.5, 1.15, n))[:, None]
        pts, x = [P - N * 0.004], P.copy()
        curl = g.normal(size=(n, 3)) * 0.35
        for i in range(seg):
            d = unit(d + np.array([0, 0, -1]) * (0.75 - stiff) * (i + 1) / seg * 1.5 + curl * np.sin(i * 1.7 + 1)[..., None] * 0.55)
            x = x + d * L / seg
            if collide:
                dd, ii = tree.query(x)
                nn = s.m['head']['N'][ii]
                dep = ((x - H[ii]) * nn).sum(1)
                push = np.clip(0.010 - dep, 0, 0.05) * (dd < 0.07)
                x = x + nn * push[:, None]
            pts.append(x)
        pts = np.stack(pts, 1)  # n, seg+1, 3
        tan = np.gradient(pts, axis=1)
        c = np.array([0, 0.03, s.eye])
        out = unit(pts - c)
        side = unit(np.cross(tan, out) + g.normal(size=(n, 1, 3)) * 0.004)
        ws = (width * g.uniform(0.6, 1.3, n))[:, None, None] * np.linspace(1, 0.55, seg + 1)[None, :, None]
        V = np.stack([pts - side * ws / 2, pts + side * ws / 2], 2).reshape(-1, 3)
        col = g.integers(0, 4, n)
        flip = g.random(n) < 0.5
        u0 = np.where(flip, col + 0.97, col + 0.03) / 4
        u1 = np.where(flip, col + 0.03, col + 0.97) / 4
        v = np.linspace(0.02, 0.98, seg + 1)
        uv = np.zeros((n, seg + 1, 2, 2))
        uv[..., 0, 0], uv[..., 1, 0] = u0[:, None], u1[:, None]
        uv[..., 1] = v[None, :, None]
        q = np.arange(seg) * 2
        one = np.concatenate([np.c_[q, q + 1, q + 2], np.c_[q + 1, q + 3, q + 2]])
        t = (np.arange(n)[:, None, None] * (seg + 1) * 2 + one[None]).reshape(-1, 3)
        root = np.repeat(P, (seg + 1) * 2, 0)
        return V, t, uv.reshape(-1, 2), root, np.repeat(out, 2, 1).reshape(-1, 3)

    def hair(s):
        o, g = s.o, s.rng
        e, mo = s.eye, s.mouth
        got = False
        if o.get('hair'):
            n, L, _ = o['hair']
            hat = o.get('hat')

            def scalp(c):
                h = s.hairline(c[:, 0], c[:, 1])
                ok = c[:, 2] > h + 0.004
                if hat:
                    ok &= c[:, 2] < s.brim(c[:, 1]) + 0.012
                    ok &= np.abs(np.arctan2(c[:, 0], -c[:, 1])) > 0.9
                return ok

            P, N = s.sample('head', scalp, n)
            comb = np.c_[np.sign(P[:, 0]) * 0.35, 0.30 * np.ones(n), -0.35 * np.ones(n)]
            front = sm(0.06, -0.06, P[:, 1])  # keep it out of the eyes, mostly
            LL = L * (1 - 0.45 * front)
            V, t, uv, root, nn = s.ribbons(P, N, LL, 0.024, comb, 0.12 if not hat else 0.0, 5, lift=0.5, mess=0.26)
            s.add('hair', V, t, uv, s.rigid(V, 'Bip01 Head'), nn)
            got = True
        if o.get('beard'):
            n, L, _ = o['beard']

            def jaw(c):
                x, z = np.abs(c[:, 0]), c[:, 2]
                top = np.interp(x, [0, 0.028, 0.045, 0.062, 0.08], [-0.012, -0.010, 0.008, 0.035, 0.06])
                ok = (z < mo + top) & (z > mo - 0.085) & (c[:, 1] < 0.035)
                lip = (x < 0.03) & (z > mo + 0.006) & (z < mo + 0.018) & (c[:, 1] < -0.04)
                return ok | lip

            P, N = s.sample('head', jaw, n)
            comb = np.c_[P[:, 0] * 3, np.full(n, -0.15), np.full(n, -0.75)]
            V, t, uv, root, nn = s.ribbons(P, N, L, 0.017 if L > 0.06 else 0.011, comb, 0.15, 3, lift=0.55, mess=0.2)
            # the moustache stays short
            k = np.repeat(P[:, 2] > mo + 0.004, 8) & (np.abs(root[:, 0]) < 0.034)
            V = np.where(k[:, None], root + (V - root) * min(1, 0.022 / L), V)
            V[:, 2] = np.where(k & (V[:, 2] < mo - 0.001), mo - 0.001, V[:, 2])
            s.add('hair', V, t, uv, s.weigh(root, 3, ('head',)), nn)
            got = True
        if got:
            col = rgb((o.get('hair') or o['beard'])[2])
            col2 = rgb((o.get('beard') or o['hair'])[2])
            w = 512
            img = np.zeros((w, w, 4))
            img[..., :3] = (col + col2) / 2 * 0.6
            X = np.arange(w)
            for c in range(4):
                for _ in range(46):
                    x0 = g.uniform(c * 128 + 14, c * 128 + 114)
                    amp, ph, end = g.uniform(1, 7), g.uniform(0, 6), g.uniform(0.6, 1.0)
                    shade = (col if g.random() < 0.5 else col2) * g.uniform(0.45, 1.25)
                    for y in range(int(w * end)):
                        v = y / w
                        xx = x0 + amp * np.sin(v * g_f(c) + ph) * v + (x0 - c * 128 - 64) * (-0.35 * v)
                        a, b = int(xx - 1.6 * (1 - v / end * 0.7)), int(xx + 1.6 * (1 - v / end * 0.7)) + 1
                        a, b = max(a, c * 128 + 2), min(b, c * 128 + 126)
                        img[y, a:b, :3] = shade * (0.65 + 0.5 * v)
                        img[y, a:b, 3] = 1
            Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).save(s.out + 'hair.png')

    def brim(s, y):
        return s.eye + 0.046 - (y + 0.10) * 0.42

    def dome(s, rows, cols, off, el0=None):
        """Points of a cap round the skull, from the brim to the crown."""
        H = np.concatenate([s.m['head']['P']])
        c = np.array([0, 0.02, s.eye + 0.02])
        d = unit(H - c)
        r = np.linalg.norm(H - c, axis=1)
        keep = d[:, 2] > -0.75
        d, r = d[keep], r[keep]
        V = np.zeros((rows, cols, 3))
        for i in range(rows):
            for j in range(cols):
                a = j / (cols - 1) * 2 * np.pi
                h = np.array([np.sin(a), -np.cos(a)])
                # brim elevation at this azimuth
                yb = c[1] + h[1] * 0.10
                eb = np.arctan2(s.brim(yb) - c[2], 0.10)
                el = eb + (np.pi / 2 - eb) * (i / (rows - 1))
                q = np.array([h[0] * np.cos(el), h[1] * np.cos(el), np.sin(el)])
                w = np.exp((d @ q - 1) * 130)
                near = np.sort(r[(d @ q) > 0.985])
                R = max((w * r).sum() / w.sum(), near[-1] if len(near) else 0)
                V[i, j] = c + q * (R + off)
        V[:, -1] = V[:, 0]
        return V

    def hat(s):
        rows, cols = 9, 33
        V = s.dome(rows, cols, 0.011)
        up = np.linspace(0, 1, rows)
        slump = sm(0.35, 1, up)[:, None]
        V[..., 1] += slump * 0.030
        V[..., 2] += slump * 0.016 * (1 - 0.6 * up[:, None])
        wob = s.nz.fbm(V, 24, 2) - 0.5
        V += unit(V - np.array([0, 0.02, s.eye])) * wob[..., None] * 0.016
        V[:, -1] = V[:, 0]
        uv = np.stack(np.meshgrid(np.linspace(0, 1, rows), np.linspace(0, 1, cols), indexing='ij')[::-1], -1)
        put = lambda uv, x, y, w, h: np.c_[x + uv[..., 0].ravel() * w, y + uv[..., 1].ravel() * h]
        s.add('cloth', V.reshape(-1, 3), s.grid(rows, cols)[:, ::-1], put(uv, 0.76, 0.01, 0.23, 0.17), s.rigid(V.reshape(-1, 3), 'Bip01 Head'))
        # turned-up cuff
        c = np.array([0, 0.02, 0])
        lo = V[0].copy()
        d = unit((lo - c) * [1, 1, 0])
        prof = [(-0.002, -0.006), (0.011, -0.007), (0.014, 0.010), (0.013, 0.030), (0.004, 0.037)]
        up2 = V[1] - V[0]
        up2 = unit(up2 * 0.5 + np.array([0, 0, 1]))
        C = np.stack([lo + d * a + up2 * b for a, b in prof])
        uv = np.stack(np.meshgrid(np.linspace(0, 1, 5), np.linspace(0, 1, cols), indexing='ij')[::-1], -1)
        s.add('cloth', C.reshape(-1, 3), s.grid(5, cols)[:, ::-1], put(uv, 0.76, 0.18, 0.23, 0.06), s.rigid(C.reshape(-1, 3), 'Bip01 Head'))

    def crown(s):
        c = np.array([0, 0.012, 0])
        cols = 45
        a = np.linspace(0, 2 * np.pi, cols)
        z = s.eye + 0.092
        H = s.m['head']['P']
        ring = H[np.abs(H[:, 2] - z) < 0.012] - c
        R = np.array([(ring[:, :2] @ np.array([np.sin(t), -np.cos(t)])).max() for t in a]) + 0.013
        R = np.maximum(R, 0.3 * R + 0.7 * ndimage.uniform_filter1d(R, 9, mode='wrap'))
        h = 0.035 + 0.04 * np.abs(((np.arange(cols) % 8) / 4) - 1)
        h[np.arange(cols) % 16 == 8] *= 0.8
        d = np.c_[np.sin(a), -np.cos(a), 0 * a]
        tilt = lambda V: V + np.array([0, 0, 1]) * (V[:, 0:1] * 0.16 - V[:, 1:2] * 0.10)
        rows = [tilt(c + d * (R + k * 0.012)[:, None] + np.array([0, 0, z]) + np.array([0, 0, 1]) * (h * k)[:, None]) for k in (0, 0.5, 1)]
        V = np.concatenate(rows)
        uv = np.concatenate([np.c_[0.76 + 0.23 * a / 2 / np.pi, np.full(cols, 0.985 - 0.2 * k)] for k in (0, 0.5, 1)])
        s.add('cloth', V, s.grid(3, cols)[:, ::-1], uv, s.rigid(V, 'Bip01 Head'))

    def hang(s):
        """Matrices that drop the arms from the avatar's bind pose to the sides, which is how a blanket is put on."""
        G = {}
        for side, sg in (('L', 1), ('R', -1)):
            p = s.at[f'Bip01 {side} UpperArm']
            a = np.radians(33) * sg
            R = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
            for n in s.joints:
                if n.startswith(f'Bip01 {side} ') and any(q in n for q in ('UpperArm', 'Forearm', 'Hand', 'Finger')):
                    M = np.eye(4)
                    M[:3, :3], M[:3, 3] = R, p - R @ p
                    G[n] = M
        return np.stack([G.get(n, np.eye(4)) for n in s.joints])

    def drape(s, kind):
        M = s.hang()
        pose = {}
        for k in ('body', 'head'):
            m = s.m[k]
            B = (M[m['j']] * m['w'][..., None, None]).sum(1)
            pose[k] = np.einsum('nab,nb->na', B, np.c_[m['P'], np.ones(len(m['P']))])[:, :3]
        T = s.m['body']['t']
        A = pose['body'][T]
        pts = np.concatenate([pose['body'], A.mean(1)] + [(A[:, a] + A[:, b]) / 2 for a, b in ((0, 1), (1, 2), (0, 2))])
        neck = s.at['Bip01 Neck']
        top = neck[2] + 0.035
        c = np.array([0, 0.03, 0])
        rel = pts - c
        az = np.arctan2(rel[:, 0], -rel[:, 1])
        rad = np.hypot(rel[:, 0], rel[:, 1])
        hem = {'poncho': 0.80, 'cape': 0.52, 'shawl': 1.02}[kind]
        gap = {'poncho': (0.10, 0.16), 'cape': (0.22, 0.95), 'shawl': (0.12, 0.42)}[kind]
        rows, cols = {'poncho': (22, 61), 'cape': (26, 57), 'shawl': (16, 61)}[kind]
        prof = []
        base = np.linspace(-1, 1, cols)
        for u in base:
            th = np.pi + u * (np.pi - gap[1])  # from one front edge, round the back, to the other
            dd = np.abs(np.angle(np.exp(1j * (az - th))))
            near = (dd < 0.16) & (rel[:, 2] < top) & (rel[:, 2] > hem - 0.25)
            q = np.c_[rad[near], rel[near, 2]]
            # upper outline: start at the neck, keep the hull that a taut cloth would follow, then hang straight down
            out = [np.array([0.078, top])]
            while True:
                p0 = out[-1]
                f = q[(q[:, 0] > p0[0] + 0.004) & (q[:, 1] < p0[1] - 1e-4)]
                if not len(f):
                    break
                sl = (f[:, 1] - p0[1]) / (f[:, 0] - p0[0])
                out.append(f[np.argmax(sl)])
            out = np.array(out)
            R = out[-1][0]
            out = np.concatenate([out, [[R + 0.02, hem + 0.05 * np.sin(u * 5 + s.o['seed']) + 0.03 * np.sin(u * 17)]]])
            L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(out, axis=0), axis=1))]
            t = np.linspace(0, L[-1], rows)
            prof.append(np.c_[np.interp(t, L, out[:, 0]), np.interp(t, L, out[:, 1])])
        prof = np.array(prof)  # cols, rows, 2
        prof = ndimage.gaussian_filter1d(prof, 1.3, axis=0, mode='nearest')
        prof[:, 2:-1] = ndimage.gaussian_filter1d(prof, 0.8, axis=1, mode='nearest')[:, 2:-1]
        V = np.zeros((rows, cols, 3))
        for i in range(rows):
            f = i / (rows - 1)
            g = gap[0] + (gap[1] - gap[0]) * f
            th = np.pi + base * (np.pi - g)
            fold = np.sin(th * 9 + 2.1 * np.sin(th * 2 + s.o['seed'])) * 0.5 + np.sin(th * 17 + 1.3) * 0.3
            side = np.abs(np.sin(th)) ** 2 * sm(0.0, 0.2, f)  # room for the arms
            r = prof[:, i, 0] + 0.017 + 0.022 * side + sm(0.25, 1, f) * (0.020 + 0.020 * fold)
            V[i] = np.c_[c[0] + np.sin(th) * r, c[1] - np.cos(th) * r, prof[:, i, 1] + 0.012]
        roll = V[0] + np.array([0, 0, -0.02]) + unit(V[0] - np.array([0, c[1], top])) * -0.012  # turned edge at the neck
        V = np.concatenate([roll[None], V])
        rows += 1
        full = np.zeros((rows * cols, len(s.joints)))
        full = s.weigh(V.reshape(-1, 3), 14, ('body',), pose, only=('Hand', 'Finger', 'Forearm', 'Foot', 'Toe', 'Calf'))
        # blend weights along the cloth so an arm lifts it softly
        F = full.reshape(rows, cols, -1)
        F = ndimage.gaussian_filter(F, (1.6, 2.0, 0), mode='nearest')
        full = F.reshape(rows * cols, -1)
        j, w = s.top4(full)
        full = np.zeros_like(full)
        np.put_along_axis(full, j, w, 1)
        B = np.einsum('nj,jab->nab', full, M)
        P = np.einsum('nab,nb->na', np.linalg.inv(B), np.c_[V.reshape(-1, 3), np.ones(rows * cols)])[:, :3]
        uu, vv = np.meshgrid((base + 1) / 2, np.linspace(0, 1, rows))
        s.add('cloth', P, s.grid(rows, cols)[:, ::-1], np.c_[0.01 + 0.72 * uu.ravel(), 0.01 + 0.72 * vv.ravel()], full)

    def scarf(s):
        neck = s.at['Bip01 Neck']
        B = np.concatenate([s.m['body']['P'], s.m['head']['P']])
        cols, ring = 29, 9
        a = np.linspace(0, 2 * np.pi, cols)
        for lap, (dz, fat, tw) in enumerate(((0.012, 0.028, 0.3), (0.047, 0.024, 1.9))):
            z0 = neck[2] + dz
            slab = B[np.abs(B[:, 2] - z0) < 0.03]
            c = np.array([0, 0.035, z0])
            V = []
            for t in a:
                d = np.array([np.sin(t), -np.cos(t), 0])
                q = slab - c
                near = (q @ d > 0) & (np.abs(np.angle(np.exp(1j * (np.arctan2(q[:, 0], -q[:, 1]) - t)))) < 0.3) & (np.hypot(q[:, 0], q[:, 1]) < 0.16)
                R = np.percentile(np.hypot(q[near, 0], q[near, 1]), 80) if near.any() else 0.08
                V.append((d, R))
            Rs = ndimage.gaussian_filter1d(np.array([r for _, r in V]), 2.5, mode='wrap')
            pts = np.zeros((cols, ring, 3))
            for i, t in enumerate(a):
                d = V[i][0]
                f = fat * (1 + 0.22 * np.sin(3 * t + tw))
                m = c + d * (Rs[i] + 0.006) + np.array([0, 0, 0.012 * np.sin(t + tw) - 0.02 * np.cos(t)])
                for k, q in enumerate(np.linspace(0, 2 * np.pi, ring)):
                    ff = f * (1 + 0.16 * np.sin(q * 3 + t * 5))
                    pts[i, k] = m + d * np.cos(q) * ff * 0.8 + np.array([0, 0, 1]) * np.sin(q) * ff
            pts[-1], pts[:, -1] = pts[0], pts[:, 0]
            uv = np.stack(np.meshgrid(np.linspace(0, 1, cols), np.linspace(0, 1, ring), indexing='ij'), -1).reshape(-1, 2)
            Vv = pts.reshape(-1, 3)
            s.add('cloth', Vv, s.grid(cols, ring), np.c_[0.76 + 0.23 * uv[:, 1], 0.27 + 0.22 * uv[:, 0]], s.rigid(Vv, 'Bip01 Neck') * 0.5 + s.rigid(Vv, 'Bip01 Spine2') * 0.5)
        # the loose end lies down the chest
        rows = 9
        body = s.m['body']['P']
        x0 = 0.045
        Vv, uv = [], []
        for i in range(rows):
            f = i / (rows - 1)
            z = neck[2] + 0.02 - f * 0.40
            for k in range(3):
                x = x0 + (k - 1) * 0.045 + 0.012 * np.sin(f * 5)
                q = body[(np.abs(body[:, 2] - z) < 0.045) & (np.abs(body[:, 0] - x) < 0.045)]
                y = q[:, 1].min() if len(q) else -0.1
                Vv.append([x, y - 0.014 - (0.007 if k == 1 else 0) - 0.02 * (1 - f) ** 3, z])
                uv.append([0.76 + 0.23 * k / 2, 0.27 + 0.22 * f])
        Vv = np.array(Vv)
        Vv = Vv.reshape(rows, 3, 3)
        Vv[..., 1] = ndimage.gaussian_filter1d(np.minimum(Vv[..., 1], Vv[..., 1].min(1, keepdims=True) + 0.008), 1, axis=0, mode='nearest')
        Vv = Vv.reshape(-1, 3)
        s.add('cloth', Vv, s.grid(rows, 3), uv, s.weigh(Vv, 8, ('body',), only=('Arm', 'Clavicle', 'arm')))

    def shell(s, keep, off, uvbox, crumple=0.0, name='cloth', proj=None):
        """A second layer over part of the body, a little proud of it."""
        m = s.m['body']
        k = keep(m['P']) & True
        T = m['t'][k[m['t']].all(1)]
        ids, inv = np.unique(T, return_inverse=True)
        P, N = m['P'][ids], m['N'][ids]
        # the same point can appear twice along a texture seam: move both copies together
        _, a, b = np.unique(np.round(P, 4), axis=0, return_index=True, return_inverse=True)
        b = b.ravel()
        S = np.zeros((len(a), 3))
        np.add.at(S, b, N)
        N = unit(S)[b]
        o = off(P) if callable(off) else off
        V = P + N * np.asarray(o).reshape(-1, 1) * (1 + crumple * (s.nz.fbm(P, 55, 2) - 0.5))[:, None]
        q = proj(P)
        full = np.zeros((len(ids), len(s.joints)))
        for c in range(4):
            np.add.at(full, (np.arange(len(ids)), m['j'][ids, c]), m['w'][ids, c])
        x, y, w, h = uvbox
        s.add(name, V, inv.reshape(-1, 3), np.c_[x + q[:, 0] * w, y + q[:, 1] * h], full)

    def extras(s):
        o = s.o
        if o.get('pants'):
            m = s.m['body']
            P, N = m['P'], m['N']
            leg = s.share('body', ('Thigh', 'Calf', 'Pelvis', 'Spine'))
            hem = np.where(P[:, 0] > 0, 0.30, 0.17)
            k = sm(-0.02, 0.07, P[:, 2] - hem) * sm(1.0, 0.94, P[:, 2]) * (leg > 0.5)
            fold = s.nz.fbm(P, 16, 3, (1, 1, 0.5))
            _, b = np.unique(np.round(P, 4), axis=0, return_inverse=True)
            b = b.ravel()
            S = np.zeros((b.max() + 1, 3))
            np.add.at(S, b, N)
            N2 = unit(S)[b]
            inner = sm(0.0, 0.05, np.abs(P[:, 0]) + 0.02 * (P[:, 2] < 0.8))
            m['P'] = P + N2 * (k * inner * (0.013 + 0.026 * fold))[:, None]
            s.moved['body'] = m['P']
        if o.get('drape'):
            s.drape(o['drape'])
            # slimmer upper arms under the cloth, so they do not come through it when they swing
            m = s.m['body']
            k = s.share('body', ('UpperArm',))[:, None]
            for side, sg in (('L', 1), ('R', -1)):
                a, b = s.at[f'Bip01 {side} UpperArm'], s.at[f'Bip01 {side} Forearm']
                d = unit(b - a)
                t = np.clip((m['P'] - a) @ d, 0, np.linalg.norm(b - a))
                ax = a + t[:, None] * d
                f = 0.34 * k * (m['P'][:, :1] * sg > 0) * (1 - sm(0.17, 0.25, t)[:, None])
                m['P'] = m['P'] + (ax - m['P']) * f
            s.moved['body'] = m['P']
        if o.get('hat'):
            s.hat()
        if o.get('crown'):
            s.crown()
        if o.get('scarf'):
            s.scarf()
        if o.get('vest'):
            arm = s.share('body', ('UpperArm', 'Forearm', 'Hand', 'Finger'))
            k = arm < 0.2
            s.shell(lambda P: k & (P[:, 2] > 0.93) & (P[:, 2] < 1.52) & ((np.abs(P[:, 0]) > 0.035) | (P[:, 1] > 0)), 0.014, (0.01, 0.76, 0.72, 0.23), 0.6, proj=lambda P: np.c_[np.arctan2(P[:, 0], -P[:, 1] + 0.02) / 2 / np.pi + 0.5, (1.52 - P[:, 2]) / 0.6])
        if o.get('bagfeet'):
            s.shell(lambda P: P[:, 2] < 0.20, lambda P: 0.011 + 0.016 * sm(0.13, 0.2, P[:, 2]), (0.76, 0.51, 0.23, 0.23), 1.5, proj=lambda P: np.c_[np.clip((P[:, 1] + 0.22) / 0.4, 0, 1), np.clip(P[:, 2] / 0.21, 0, 1)])
        s.hair()
        if 'opacity' in s.m:
            m = s.m['opacity']
            c = m['P'][m['t']].mean(1)
            k = c[:, 2] < s.brim(c[:, 1]) + 0.004 if o.get('hat') else np.ones(len(c), bool)
            s.keep = m['t'][k]
        else:
            s.keep = None

    def cloth_tex(s):
        a, b, kind = s.o['cloth']
        a, b = rgb(a), rgb(b)
        n = 1024
        Y, X = np.mgrid[0:n, 0:n] / n
        p = np.stack([X * 2.4, Y * 2.4, 0 * X], -1)
        nz = s.nz
        f1, f2, f3 = nz.fbm(p + 1, 4), nz.fbm(p + 2, 20), nz.fbm(p + 3, 90, 2)
        img = np.ones((n, n, 3)) * a
        th = 0.9 + 0.12 * np.sin(X * n * 1.6) * np.sin(Y * n * 1.6)
        if kind == 'plaid':
            u, v = (X * 9) % 1, (Y * 9) % 1
            m = (0.5 * (u < 0.5) + 0.5 * (v < 0.5))[..., None]
            img = a * (1 - m) + b * m
            l = ((np.abs(u - 0.25) < 0.02) | (np.abs(v - 0.25) < 0.02))[..., None]
            img = np.where(l, rgb('#a59468'), img)
        elif kind == 'army':
            s1 = ((np.abs(Y - 0.60) < 0.012) | (np.abs(Y - 0.65) < 0.012))[..., None]
            img = np.where(s1, rgb('#8c3b33'), a * (0.85 + 0.3 * f3[..., None]))
        elif kind == 'knit':
            k = (0.5 + 0.5 * np.sin(Y * 420 + 1.4 * np.abs(((X * 60) % 1) - 0.5)))[..., None]
            img = b * (1 - k) + a * k
        img = img * th[..., None]
        R = lambda x, y, w, h: (X >= x) & (X < x + w) & (Y >= y) & (Y < y + h)
        if s.o.get('hat'):
            h = rgb(s.o['hat'])
            rib = 0.62 + 0.5 * np.abs(np.sin(X * np.pi * 180))
            img = np.where(R(0.745, 0, 0.26, 0.26)[..., None], h * rib[..., None], img)
        if s.o.get('scarf'):
            h = rgb(s.o['scarf'])
            rib = 0.7 + 0.4 * np.abs(np.sin(Y * np.pi * 120))
            img = np.where(R(0.745, 0.26, 0.26, 0.24)[..., None], h * rib[..., None], img)
        dirty = np.clip(1.25 * sm(0.40, 0.70, 0.5 * f1 + 0.5 * f2), 0, 1) * 0.7
        edge = sm(0.60, 0.74, Y) * (X < 0.74) * (Y < 0.75) * 0.4
        q = 0.6 * nz.fbm(p + 5, 7, 3) + 0.4 * f1
        dirty = np.clip(dirty + edge + 0.5 * np.exp(-(((q - 0.585) / 0.007) ** 2)), 0, 0.85)[..., None]
        img = img * (1 - dirty) + (0.35 * img + 0.62 * rgb('#30271f')) * dirty
        img = img * (0.8 + 0.4 * f3[..., None])
        # carrier bag, vest and card are painted after the dirt so each can wear its own
        bag = R(0.745, 0.5, 0.26, 0.255)
        g = 0.62 + 0.30 * f2 + 0.10 * f3
        pl = np.stack([g * 0.98, g * 0.97, g * 0.92], -1)
        red = bag & (np.abs(Y - 0.62) < 0.022) & (np.sin(X * 260) > -0.2)
        pl = np.where(red[..., None], pl * np.array([0.85, 0.35, 0.32]), pl)
        pl = pl * (1 - 0.55 * sm(0.60, 0.51, Y) * f1 * 1.4)[..., None]
        img = np.where(bag[..., None], pl, img)
        vest = R(0, 0.75, 0.745, 0.25)
        vv = np.ones((n, n, 3)) * rgb('#b4501c') * (0.7 + 0.5 * f2[..., None])
        st = (np.abs(Y - 0.885) < 0.014) | (np.abs(Y - 0.935) < 0.014)
        vv = np.where(st[..., None], rgb('#8f9184') * (0.7 + 0.5 * f2[..., None]), vv)
        vv = vv * (1 - 0.62 * sm(0.42, 0.68, 0.5 * f1 + 0.5 * f2)[..., None])
        img = np.where(vest[..., None], vv, img)
        card = R(0.745, 0.755, 0.26, 0.25)
        cc = rgb('#b58d2e') * (0.62 + 0.55 * f2[..., None])
        cc = cc * (1 - 0.35 * sm(0.5, 0.62, f1)[..., None])
        img = np.where(card[..., None], cc, img)
        Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).save(s.out + 'cloth.png')

    def save(s):
        meta = dict(src=s.o['src'], drop=s.o.get('drop'), joints=s.joints, parts=[])
        blob = b''
        # merge the pieces that share a material
        for mat in dict.fromkeys(e['mat'] for e in s.extra):
            E = [e for e in s.extra if e['mat'] == mat]
            o = np.cumsum([0] + [len(e['P']) for e in E])
            part = dict(mat=mat, n=int(o[-1]), a={})
            cat = lambda k, t: np.concatenate([e[k] for e in E]).astype(t)
            for k, t in (('P', '<f4'), ('N', '<f4'), ('uv', '<f4'), ('j', '<u2'), ('w', '<f4')):
                d = cat(k, t).tobytes()
                part['a'][k] = [len(blob), len(d)]
                blob += d
            d = np.concatenate([e['t'] + o[i] for i, e in enumerate(E)]).astype('<u4').tobytes()
            part['a']['t'] = [len(blob), len(d)]
            blob += d
            meta['parts'].append(part)
            print('  ', mat, part['n'], 'points', len(d) // 12, 'triangles')
        for k, P in s.moved.items():
            d = P.astype('<f4').tobytes()
            meta.setdefault('moved', {})[k] = [len(blob), len(d)]
            blob += d
        if s.keep is not None:
            d = s.keep.astype('<u4').tobytes()
            meta['keep'] = [len(blob), len(d)]
            blob += d
        open(s.out + 'extra.bin', 'wb').write(blob)
        json.dump(meta, open(s.out + 'extra.json', 'w'))


g_f = lambda c: 5 + 3 * c  # how wavy each of the four locks in the hair texture is

if __name__ == '__main__':
    for n in sys.argv[1:] or RIDERS:
        print(n)
        r = Rider(n)
        r.paint()
        r.extras()
        r.cloth_tex()
        r.save()
