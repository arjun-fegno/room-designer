"""Import real ABC Emporio products (abcemporio.com public catalogue API) into the demo.

Writes src/lib/abc-catalogue.json and public/products/<id>.jpg.
Run from the project root:  python3 -I scripts/import_abc.py

The website publishes no prices ("Get a Quote"), so PRICE below is an INDICATIVE
estimate per product, flagged in the app. Replace with ABC's price list when available.
"""
import io, json, os, re, statistics, urllib.request
from PIL import Image

API = 'https://abcemporio.com/api/v1/catalogue/products/'
UA = {'User-Agent': 'Mozilla/5.0 (prototype importer)'}

# slug, category, visual kind, size(m)|None, indicative INR price, quality 1-10, looks 1-10, styles
P = [
  # Floor tiles (price per sq.ft)
  ('stainedconcretegrigio-ispira-stainedconcretegrigio0600-x-600', 'floorTile', 'concrete', 0.6, 145, 7, 7, ['modern']),
  ('prolithbeige-ispira-prolithbeige0600-x-600', 'floorTile', 'concrete', 0.6, 155, 7, 7, ['warm']),
  ('prolithgrigioscuro-ispira-prolithgrigioscuro0600-x-600', 'floorTile', 'concrete', 0.6, 160, 7, 8, ['modern']),
  ('urban-woodnatural-ispira-urban-woodnatural0200-x-1200', 'floorTile', 'wood', 1.2, 185, 8, 8, ['warm']),
  ('urban-wooddark-ispira-urban-wooddark0200-x-1200', 'floorTile', 'wood', 1.2, 185, 8, 8, ['warm', 'luxe']),
  ('stainedconcretenero-ispira-stainedconcretenero0600-x-1200', 'floorTile', 'concrete', 1.2, 210, 8, 9, ['modern']),
  ('statuario-ispira-statuario0600-x-1200', 'floorTile', 'marble', 1.2, 240, 9, 10, ['luxe', 'modern']),
  ('goldenportoro-ispira-goldenportoro0600-x-1200', 'floorTile', 'marble', 1.2, 265, 9, 10, ['luxe']),
  # Wall tiles (price per sq.ft)
  ('stainedconcretebianco-ispira-stainedconcretebianco0600-x-1200', 'wallTile', 'plain', 1.2, 150, 7, 6, ['modern', 'warm']),
  ('regalbeige-ispira-regalbeige0600-x-1200', 'wallTile', 'marble', 1.2, 195, 8, 8, ['warm', 'luxe']),
  ('carrara-ispira-carrara0600-x-1200', 'wallTile', 'marble', 1.2, 210, 8, 9, ['luxe', 'modern']),
  ('grace-o-white-wow', 'wallTile', 'subway', 0.3, 340, 9, 8, ['modern', 'luxe']),
  ('grace-o-sage-wow', 'wallTile', 'subway', 0.3, 360, 9, 9, ['warm', 'modern']),
  ('stripes-cotto-wow', 'wallTile', 'subway', 0.3, 380, 9, 9, ['warm']),
  ('stripes-graphite-wow', 'wallTile', 'subway', 0.3, 380, 9, 9, ['modern']),
  # Toilets
  ('s20-btw-cc-wc-pan-white-vitra', 'toilet', 'floor', None, 16500, 6, 5, ['warm', 'modern']),
  ('vitreous-china-close-coupled-rimless-wc-with-dual-outlet-roca-a3420a7000', 'toilet', 'floor', None, 21500, 7, 6, ['warm', 'modern']),
  ('rimless-one-piece-wc-with-uf-soft-closing-slim-seat-cover-fixing-accessories-s-trap-220-mm-with-trap-convertor-pipe-roca-the-gap', 'toilet', 'onepiece', None, 32000, 7, 7, ['modern', 'warm']),
  ('integra-rim-ex-w-hung-wc-white-vitra', 'toilet', 'wallhung', None, 29500, 7, 8, ['modern', 'warm']),
  ('memoria-rim-ex-w-hung-wc-taupe-vc-vitra', 'toilet', 'wallhung', None, 36000, 8, 9, ['warm']),
  ('vitreous-china-wall-hung-rimless-wc-roca-beyond-white', 'toilet', 'wallhung', None, 42000, 8, 8, ['modern', 'luxe']),
  ('square-vitreous-china-rimless-wall-hung-wc-with-horizontal-outlet-roca-inspira-onyx', 'toilet', 'wallhung', None, 52000, 9, 10, ['modern']),
  ('in-wash-wall-hung-smart-toilet-with-auto-opening-roca-a811357100', 'toilet', 'smart', None, 245000, 10, 9, ['modern', 'luxe']),
  # Basins
  ('s20-washbasin-50cm-white-vitra', 'basin', 'pedestal', None, 6800, 6, 4, ['warm', 'modern']),
  ('normus-washbasin-60cm-white-vitra', 'basin', 'pedestal', None, 8900, 6, 5, ['warm', 'modern']),
  ('nuo-bowl-basin-50cm-white-vitra', 'basin', 'vessel-round', None, 14500, 7, 7, ['modern', 'warm']),
  ('outline-bowl-45-cm-taupe-vc-vitra', 'basin', 'vessel-round', None, 19500, 8, 8, ['warm']),
  ('over-countertop-basin-roca-khroma-beige', 'basin', 'vessel-rect', None, 26500, 8, 9, ['warm', 'luxe']),
  ('over-countertop-basin-roca-khroma-onyx', 'basin', 'vessel-rect', None, 26500, 8, 10, ['modern']),
  # Faucets
  ('altair-high-neck-pillar-tap-roca-chrome', 'faucet', 'pillar', None, 3200, 6, 4, ['modern', 'warm']),
  ('origin-classic-basin-mixer-for-bowls-vitra', 'faucet', 'tall', None, 11500, 7, 7, ['warm', 'modern']),
  ('essence-1-handle-basin-mixer-without-pop-up-s-size-grohe-23590gl1', 'faucet', 'tall', None, 24500, 9, 9, ['luxe', 'warm']),
  ('single-lever-washbasin-faucet-tall-vessel-wo-pop-up-tlg02308bmbl-toto-tlg02308bmbl', 'faucet', 'tall', None, 32500, 9, 9, ['modern']),
  ('gessi-jacqueline-high-spout-basin-mixer-horn-effect-black-swivel', 'faucet', 'tall', None, 68000, 10, 10, ['luxe']),
  # Showers
  ('toobitm-single-function-showerhead-20-gpm-kohler', 'shower', 'basic', None, 7800, 7, 5, ['modern', 'warm']),
  ('over-head-shower-2-mode-square-220mm-with-pipe-tbw02004bbmbl-toto-tbw02004bbmbl', 'shower', 'rain-square', 0.22, 26500, 8, 8, ['modern']),
  ('rainshower-cosmopolitan-310-headshower-grohe-27477000', 'shower', 'rain-round', 0.31, 34500, 9, 8, ['modern', 'warm']),
  ('rain-max-256mm-square-rainhead-in-brushed-bronze-finish-kohler-26855in-bv', 'shower', 'rain-square', 0.26, 31000, 8, 9, ['warm', 'luxe']),
  ('11-classic-round-single-function-raincan-shower-head-25-gpm-brizo-83310-nk-25', 'shower', 'rain-round', 0.28, 46000, 9, 9, ['luxe', 'warm']),
  ('over-head-showerg-selection-300mm-1-mode-square-wall-mounted-bfg-toto-tbw08003abfg', 'shower', 'rain-square', 0.3, 64000, 10, 10, ['luxe']),
  # Bathtubs
  ('emerald-corner-whirlpool-kohler', 'bathtub', 'alcove', 1.5, 185000, 8, 7, ['warm', 'modern']),
  ('oval-freestanding-acrylic-one-piece-bath-with-bath-shower-mixer-roca-a248218000', 'bathtub', 'oval', 1.6, 145000, 8, 9, ['modern', 'luxe']),
  ('rosa-bath-xperience', 'bathtub', 'oval', 1.7, 175000, 9, 9, ['modern', 'warm']),
  ('cleo-kohler-11195t-0', 'bathtub', 'oval', 1.7, 225000, 9, 10, ['luxe']),
  # Vanity / furniture
  ('unik-furniture-with-two-drawers-roca-ra857764513', 'vanity', 'floating', 0.8, 48000, 8, 8, ['modern', 'warm']),
  ('1200mm-wall-hung-vanity-unit-over-countertop-washbasin', 'vanity', 'floating', 1.2, 265000, 10, 10, ['luxe']),
  ('1550mm-wall-hung-double-vanity-unit', 'vanity', 'floating', 1.55, 395000, 10, 10, ['luxe']),
  # Accessories: towel racks + LED mirror
  ('towel-rail-can-be-installed-with-screws-or-adhesive-roca-a816656001', 'accessories', 'rail', None, 3900, 6, 5, ['modern', 'warm']),
  ('roca-tempo-towel-rack-with-towel-rail-chrome', 'accessories', 'rack', None, 9800, 7, 7, ['modern', 'warm']),
  ('roca-tempo-towel-rack-with-towel-rail-titanium-black', 'accessories', 'rack', None, 12500, 8, 8, ['modern']),
  ('roca-tempo-double-towel-rail-rose-gold', 'accessories', 'rail', None, 11800, 8, 9, ['warm', 'luxe']),
  ('roca-tempo-towel-rack-with-towel-rail-gold', 'accessories', 'rack', None, 13900, 8, 9, ['luxe', 'warm']),
  ('mirror-with-perimetral-led-lighting-and-demister-device-roca-a812342000', 'accessories', 'rect-led', None, 36500, 9, 9, ['luxe', 'modern']),
  # Kitchen taps (whole-home planner)
  ('altair-wall-mounted-sink-mixer-roca-matt-black', 'kitchenFaucet', 'wall', None, 6500, 6, 6, ['modern', 'warm']),
  ('just-kitchen-mixer-tap-731378-gessi', 'kitchenFaucet', 'tall', None, 38000, 9, 8, ['modern']),
  ('cary-kitchen-mixer-tap-731378-gessi', 'kitchenFaucet', 'tall', None, 42000, 9, 8, ['warm', 'luxe']),
  ('oxygene-kitchen-mixer-tap-731378-gessi', 'kitchenFaucet', 'tall', None, 45000, 9, 9, ['warm', 'modern']),
  ('incline-kitchen-mixer-tap-with-pull-out-spray-731378-gessi', 'kitchenFaucet', 'pull-out', None, 58000, 10, 9, ['modern', 'luxe']),
]

# colours checked by eye against the product photos where the name doesn't say
OVERRIDE = {
  'origin-classic-basin-mixer-for-bowls-vitra': {'color': '#c98b6b'},           # rose gold
  'roca-tempo-double-towel-rail-rose-gold': {'color': '#c98b6b'},
  'unik-furniture-with-two-drawers-roca-ra857764513': {'color': '#4a5550', 'accent': '#f3f1ec'},
  '1200mm-wall-hung-vanity-unit-over-countertop-washbasin': {'color': '#cfc6b3', 'accent': '#e9e2d4'},
  '1550mm-wall-hung-double-vanity-unit': {'color': '#cfc6b3', 'accent': '#e9e2d4'},
  'over-head-showerg-selection-300mm-1-mode-square-wall-mounted-bfg-toto-tbw08003abfg': {'color': '#c9b28a'},
  # Gessi kitchen taps: chrome
  'just-kitchen-mixer-tap-731378-gessi': {'color': '#c9ccd0'},
  'cary-kitchen-mixer-tap-731378-gessi': {'color': '#c9ccd0'},
  'oxygene-kitchen-mixer-tap-731378-gessi': {'color': '#c9ccd0'},
  'incline-kitchen-mixer-tap-with-pull-out-spray-731378-gessi': {'color': '#c9ccd0'},
}
# Ispira tile photos are clean single-tile swatches: use them as the 3D texture.
PHOTO_TEXTURE = 'ispira'

def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40).read()

def hexc(rgb):
    return '#%02x%02x%02x' % tuple(int(v) for v in rgb)

def tile_colours(img):
    # median colour of the central area, plus a darker accent (veins/grout)
    w, h = img.size
    px = list(img.crop((w // 4, h // 4, 3 * w // 4, 3 * h // 4)).convert('RGB').resize((48, 48)).getdata())
    lum = sorted(px, key=sum)
    med = [statistics.median(c[i] for c in px) for i in range(3)]
    # accent = darkest decile on light tiles, brightest decile on dark tiles (e.g. gold veins on Portoro)
    part = lum[-len(lum) // 10:] if sum(med) < 240 else lum[: len(lum) // 10]
    acc = [statistics.median(c[i] for c in part) for i in range(3)]
    return hexc(med), hexc(acc)

FINISH = [(r'#?MBL|black|onyx|nero|titanium black', '#232427'), (r'GL1|#?BFG|#?PFG|gold', '#c9a55c'),
          (r'bronze|-BV\b', '#8c6a4a'), (r'NK\b|nickel', '#b9b4aa'), (r'taupe', '#8f8277'), (r'beige', '#cbb89c')]

def finish_colour(text, default):
    for pat, c in FINISH:
        if re.search(pat, text, re.I):
            return c
    return default

def main():
    os.makedirs('public/products', exist_ok=True)
    out = []
    for slug, cat, kind, size, price, q, looks, styles in P:
        d = json.loads(get(f'{API}{slug}/'))
        attrs = {a['name'].lower().replace('_', ' '): a['value'] for a in d.get('attributes', []) if a.get('value')}
        pid = re.sub(r'[^a-z0-9]', '', (d.get('item_no') or '').lower()) or f"p{d['id']}"
        assert pid not in {o['id'] for o in out}, pid
        visual = {'kind': kind}
        if size: visual['size'] = size
        if cat == 'floorTile' or cat == 'wallTile':
            visual['size2'] = 0.075 if kind == 'subway' else (0.2 if kind == 'wood' else 0.6)
            if kind == 'concrete' and size == 0.6: visual['size2'] = 0.6
        img = None
        for img_url in d.get('images') or []:  # some listed images 404 on the bucket; use the first that loads
            try:
                img = Image.open(io.BytesIO(get(img_url))).convert('RGB')
                break
            except Exception as e:
                print('  image failed', img_url, e)
        if img:
            img.thumbnail((720, 720))
            img.save(f'public/products/{pid}.jpg', quality=85)
        text = d['title'] + ' ' + slug + ' ' + attrs.get('finish', '') + ' ' + attrs.get('colour', '') + ' ' + attrs.get('color', '')
        if cat in ('floorTile', 'wallTile'):
            visual['color'], visual['accent'] = tile_colours(img) if img else ('#cccccc', '#999999')
        elif cat in ('faucet', 'shower', 'accessories'):
            visual['color'] = finish_colour(text, '#d4d8dc')
        elif cat == 'vanity':
            visual['color'], visual['accent'] = ('#2f2b28', '#e9e4dc') if 'wall-hung' in slug and kind == 'fluted' else ('#b0875b', '#e8e4dd')
        else:
            visual['color'] = finish_colour(text, '#f6f6f3')
        visual.update(OVERRIDE.get(slug, {}))
        if img and cat in ('floorTile', 'wallTile') and PHOTO_TEXTURE in slug:
            visual['texture'] = f'products/{pid}.jpg'
        specs = [v for k, v in attrs.items() if k in ('dimensions', 'size', 'finish', 'mounting type', 'flush type', 'material', 'colour', 'color', 'trap type')][:3]
        out.append({
            'id': pid, 'sku': d.get('item_no') or str(d['id']), 'name': d['title'].strip().replace('\n', ' '), 'category': cat,
            'brand': d.get('brand') or '', 'collection': d.get('collection') or '', 'price': price, 'quality': q, 'looks': looks,
            'styles': styles, 'specs': specs or [d.get('category') or ''], 'visual': visual,
            'image': f'products/{pid}.jpg' if img else None, 'url': f'https://www.abcemporio.com/product/{slug}',
        })
        print('ok', cat, pid, d['title'][:60])
    json.dump({'source': 'https://www.abcemporio.com', 'priceNote': 'indicative', 'products': out}, open('src/lib/abc-catalogue.json', 'w'), indent=1)
    print(len(out), 'products')

main()
