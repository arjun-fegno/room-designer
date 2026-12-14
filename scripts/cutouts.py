# Cut products out of their catalogue photos (background flood-filled from the edges) for the showcase photo.
# Run: python3 scripts/cutouts.py  -> public/cutouts/<id>.png
import json
from PIL import Image, ImageDraw, ImageFilter, ImageChops

CATS = ('toilet', 'basin', 'faucet')
# bright white ceramics on white: tighter colour match and a more sensitive edge wall
STRICT = {'vtr335': (3, 12), 'p9723': (3, 12), 'vtr425': (3, 12)}
products = json.load(open('src/lib/abc-catalogue.json'))['products']
for p in products:
    if p['category'] not in CATS: continue
    im = Image.open('public/' + p['image']).convert('RGB')
    w, h = im.size
    corners = [im.getpixel(xy) for xy in [(2, 2), (w - 3, 2), (2, h - 3), (w - 3, h - 3)]]
    bg = tuple(sorted(c[i] for c in corners)[2] for i in range(3))
    # pixels close to the background colour
    diff = ImageChops.difference(im, Image.new('RGB', im.size, bg)).convert('L')
    tol, ew = STRICT.get(p['id'], (10, 28))
    # edges act as a wall so white ceramics on a white background don't leak into it
    edges = im.convert('L').filter(ImageFilter.FIND_EDGES).point(lambda v: 255 if v > ew else 0)
    ImageDraw.Draw(edges).rectangle((0, 0, w - 1, h - 1), outline=0, width=3)  # the edge filter marks the image border itself
    near = ImageChops.subtract(diff.point(lambda v: 255 if v < tol else 0), edges)
    # background = the near-colour region connected to the border
    for x in range(0, w, 4):
        for y in (0, h - 1):
            if near.getpixel((x, y)) == 255: ImageDraw.floodfill(near, (x, y), 128)
    for y in range(0, h, 4):
        for x in (0, w - 1):
            if near.getpixel((x, y)) == 255: ImageDraw.floodfill(near, (x, y), 128)
    alpha = near.point(lambda v: 0 if v == 128 else 255).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    if p['category'] != 'faucet':  # ceramics are solid: fill gaps the flood fill bit into (row span AND column span)
        m = alpha.point(lambda v: 255 if v > 128 else 0); px = m.load(); rows = Image.new('L', m.size); cols = Image.new('L', m.size)
        dr, dc = ImageDraw.Draw(rows), ImageDraw.Draw(cols)
        for y in range(h):
            xs = [x for x in range(w) if px[x, y]]
            if xs: dr.line((xs[0], y, xs[-1], y), fill=255)
        for x in range(w):
            ys = [y for y in range(h) if px[x, y]]
            if ys: dc.line((x, ys[0], x, ys[-1]), fill=255)
        alpha = ImageChops.lighter(alpha, ImageChops.darker(rows, cols).filter(ImageFilter.GaussianBlur(0.8)))
    out = im.convert('RGBA'); out.putalpha(alpha)
    box = alpha.point(lambda v: 255 if v > 40 else 0).getbbox()
    out = out.crop(box)
    if p['visual']['kind'] == 'pedestal':  # keep the bowl only: it sits on the counter in the photo
        a = out.getchannel('A'); W, H = out.size
        widths = [sum(1 for x in range(W) if a.getpixel((x, y)) > 128) for y in range(H)]
        top = widths.index(max(widths))
        cut = next((y for y in range(top, H) if widths[y] < 0.45 * max(widths)), H)
        out = out.crop((0, 0, W, cut + 2))
    out.save(f"public/cutouts/{p['id']}.png", optimize=True)
    print(p['id'], out.size)
