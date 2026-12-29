"""Everyday clothes and complexions for the sellers, the people asking for change and the musicians (src/visitors.js).
Recolours the textures of a few Microsoft Rocketbox avatars (MIT), then visitors.mjs packs them.

  python visitors.py      reads /tmp/w/vendors/src/<avatar>/*.tga, writes /tmp/w/vendors/bake/<name>/
  node visitors.mjs       reads /tmp/w/vendors/fbx/<avatar>.fbx, writes public/assets/people/visitor_<name>.glb
"""
import glob, json, os
import numpy as np
from PIL import Image, ImageFilter

W = '/tmp/w/vendors/'
rgb = lambda h: np.array([int(h[i : i + 2], 16) for i in (1, 3, 5)], float) / 255
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
LUM = np.array([0.3, 0.59, 0.11])

# skin: multiplies skin. hair: multiplies the hair. top, leg: new cloth colour (None keeps it). worn: washed-out and lived-in, 0 to 1
WHO = {
    'rosa': dict(src='Female_Adult_11', skin=(0.88, 0.80, 0.74), hair=(0.8, 0.8, 0.85), top='#6e2c40', worn=0.1),
    'luz': dict(src='Female_Adult_02', skin=(0.82, 0.72, 0.60), hair=(0.42, 0.38, 0.38), top='#2c6468', worn=0.1),
    'nelly': dict(src='Female_Adult_09', skin=(0.84, 0.74, 0.62), hair=(0.4, 0.36, 0.38), top='#55426b', worn=0.1),
    'dani': dict(src='Male_Adult_10', skin=(0.95, 0.9, 0.88), hair=(0.9, 0.9, 0.95), top='#24483b', worn=0.05),
    'walt': dict(src='Male_Adult_14', skin=(0.92, 0.86, 0.82), hair=(1, 1, 1), grey=0.7, top='#5c6147', worn=0.7),
    'june': dict(src='Female_Adult_13', skin=(0.92, 0.87, 0.84), hair=(0.72, 0.70, 0.70), grey=0.75, top='#59606b', worn=0.6),
    'ray': dict(src='Male_Adult_13', skin=(0.56, 0.47, 0.40), hair=(0.45, 0.44, 0.45), grey=0.6, top=None, worn=0.6),
    'beto': dict(src='Wood_Male_01', skin=(1, 1, 1), hair=(1, 1, 1), top='#ece6d8', worn=0),
}


def cloth(c, lum, col, ref):
    t = rgb(col)
    k = np.clip(lum / ref, 0, 1.35)[..., None]
    return np.clip(t * (0.2 + 0.8 * k), 0, 1)


for n, o in WHO.items():
    d = f"{W}bake/{n}/"
    os.makedirs(d, exist_ok=True)
    S = f"{W}src/{o['src']}/"
    for part, size in (('head', 512), ('body', 1024)):
        im = Image.open(glob.glob(f'{S}*_{part}_color.tga')[0]).convert('RGB').resize((size, size), Image.LANCZOS)
        c = np.asarray(im, float) / 255
        lum = c @ LUM
        s = c.sum(-1) + 1e-4
        r, g = c[..., 0] / s, c[..., 1] / s
        warm = sm(0.055, 0.10, r - g) * sm(0.30, 0.42, lum) * (r < 0.62)  # skin: orange-pink and not dark
        yy, xx = np.mgrid[0:size, 0:size] / size
        if part == 'head':
            mouth = ((yy > 0.66) & (xx < 0.19)) | ((yy > 0.79) & (xx < 0.36))  # eyes, teeth and tongue live in this corner
            # hair is dark, or outside the oval of the face in blonde textures
            face = 1 - sm(0.9, 1.15, np.hypot((xx - 0.5) / 0.27, (yy - 0.37) / 0.29))
            neck = sm(0.40, 0.46, yy) * (yy < 0.80)
            skin = np.maximum(face, neck) * sm(0.24, 0.36, lum)
            if o['src'] in ('Male_Adult_13', 'Male_Adult_14'):
                skin = np.maximum(skin, warm)
            if n == 'june':  # a blonde fringe hangs over the forehead
                skin = skin * (1 - sm(0.78, 0.84, c[..., 1] / (c[..., 0] + 1e-3)) * (yy < 0.42))
            hc = c * np.array(o['hair'])
            if o.get('grey'):
                hc = hc * (1 - o['grey']) + (lum * np.mean(o['hair']))[..., None] * np.array([1.0, 0.97, 0.93]) * 1.12 * o['grey']
            out = c * np.array(o['skin']) * skin[..., None] + hc * (1 - skin[..., None])
            if n == 'beto':
                out = c
            out = np.where(mouth[..., None], c, out)
        else:
            b = np.asarray(Image.fromarray((warm * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2)), float)[..., None] / 255
            f = c.copy()
            # garment regions in the shared texture layout: the shirt is the middle cross, trouser legs top or bottom corners
            if o['top']:
                L = {
                    'rosa': (yy < 2),
                    'luz': ((xx > 0.32) & (xx < 0.68)) | ((yy > 0.27) & (yy < 0.5)),
                    'nelly': (((xx > 0.31) & (xx < 0.69)) | ((yy > 0.27) & (yy < 0.58))) & (g / (r + 1e-4) < 1.2),
                    'dani': ((yy > 0.42) | ((xx > 0.3) & (xx < 0.7))) & (r > 0.5),
                    'walt': (((xx > 0.29) & (xx < 0.71)) | (yy > 0.42)) & (yy < 0.86),
                    'june': (xx > 0.29) & (xx < 0.71) & (yy < 0.88),
                    'beto': (((xx > 0.31) & (xx < 0.69)) | (yy > 0.44)) & (yy < 0.84),
                }[n]
                L = L & (warm < 0.5) if n not in ('dani',) else L
                ref = np.median(lum[L & (lum > 0.08)])
                f = np.where(L[..., None], cloth(c, lum, o['top'], ref), f)
            w = o['worn']
            if w:
                rng = np.random.default_rng(3)
                blot = np.asarray(Image.fromarray((rng.random((9, 9)) * 255).astype(np.uint8)).resize((size, size), Image.BICUBIC), float) / 255
                fl = (f @ LUM)[..., None]
                f = f * (1 - 0.35 * w) + (fl * 0.86 + 0.05) * 0.35 * w  # washed many times
                f = f * (1 - 0.2 * w * sm(0.2, 0.9, blot))[..., None]
            out = c * np.array(o['skin']) * b + f * (1 - b)
        Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).resize((512, 512) if part == 'head' else (768, 768), Image.LANCZOS).save(d + part + '.png')
        nm = glob.glob(f'{S}*_{part}_normal.tga')
        Image.open(nm[0]).convert('RGB').resize((256, 256), Image.LANCZOS).save(d + part + '_n.png')
    op = glob.glob(f'{S}*_opacity_color.tga')
    if op:
        a = np.asarray(Image.open(op[0]).convert('RGBA').resize((256, 256), Image.LANCZOS), float) / 255
        l = (a[..., :3] @ LUM)[..., None]
        q = a[..., :3] * np.array(o['hair'])
        if o.get('grey'):
            q = q * (1 - o['grey']) + l * np.mean(o['hair']) * o['grey']
        Image.fromarray((np.dstack([np.clip(q, 0, 1), a[..., 3]]) * 255).astype(np.uint8)).save(d + 'opacity.png')
    print(n)
json.dump({n: o['src'] for n, o in WHO.items()}, open(W + 'bake/who.json', 'w'))
