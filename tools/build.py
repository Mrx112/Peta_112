"""Bangun data Peta Semarang dari hasil Overpass (OSM).
Input  : geom.json (batas adm 6/7), p1/p2/p3.json (POI), roads.json (jalan bernama)
Output : <outdir>/wilayah.js, rtrw.js, tempat.js, jalan.js
"""
import json, sys, math, random, os
from collections import defaultdict
from shapely.geometry import LineString, Polygon, MultiPolygon, Point, mapping, box
from shapely.ops import polygonize, unary_union, linemerge
from shapely import voronoi_polygons, MultiPoint, make_valid
from shapely.strtree import STRtree

SRC = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
random.seed(42)

def load(n):
    return json.load(open(os.path.join(SRC, n), encoding='utf8'))

# ---------- batas administrasi ----------
def rel_to_geom(rel):
    outer, inner = [], []
    for m in rel.get('members', []):
        if m['type'] != 'way' or 'geometry' not in m:
            continue
        coords = [(p['lon'], p['lat']) for p in m['geometry'] if p]
        if len(coords) < 2:
            continue
        (inner if m.get('role') == 'inner' else outer).append(LineString(coords))
    if not outer:
        return None
    polys = list(polygonize(unary_union(outer)))
    if not polys:
        return None
    g = unary_union(polys)
    if inner:
        holes = list(polygonize(unary_union(inner)))
        if holes:
            g = g.difference(unary_union(holes))
    g = make_valid(g)
    if g.geom_type == 'GeometryCollection':
        g = unary_union([x for x in g.geoms if x.geom_type in ('Polygon', 'MultiPolygon')])
    return g

def area_km2(g):
    lat = g.centroid.y
    return g.area * (111.32 ** 2) * math.cos(math.radians(lat))

def rnd(geom, nd=5):
    def r(c):
        if isinstance(c, (list, tuple)) and c and isinstance(c[0], (int, float)):
            return [round(c[0], nd), round(c[1], nd)]
        return [r(x) for x in c]
    m = mapping(geom)
    return {'type': m['type'], 'coordinates': r(m['coordinates'])}

def clean(g, tol):
    g = g.simplify(tol, preserve_topology=True)
    if not g.is_valid:
        g = make_valid(g)
    if g.geom_type == 'GeometryCollection':
        g = unary_union([x for x in g.geoms if x.geom_type in ('Polygon', 'MultiPolygon')])
    return g

geo = load('geom.json')['elements']
kec_raw, kel_raw = [], []
for e in geo:
    lvl = e['tags'].get('admin_level')
    g = rel_to_geom(e)
    if g is None or g.is_empty:
        print('skip', e['tags'].get('name'))
        continue
    (kec_raw if lvl == '6' else kel_raw).append((e['tags'], g, e['id']))

kec_raw.sort(key=lambda x: x[0]['name'])
# 16 warna kecamatan yang mudah dibedakan
PALETTE = ['#e6194b', '#3cb44b', '#ffb000', '#4363d8', '#f58231', '#911eb4', '#2ec4c4', '#f032e6',
           '#9acd32', '#ff6f91', '#008080', '#c08a3e', '#7b2d26', '#5bc0eb', '#808000', '#1d3557']

def shade(hexc, f):
    """f<0 lebih gelap, f>0 lebih terang"""
    h = hexc.lstrip('#')
    r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    if f >= 0:
        r, g, b = [int(c + (255 - c) * f) for c in (r, g, b)]
    else:
        r, g, b = [int(c * (1 + f)) for c in (r, g, b)]
    return '#%02x%02x%02x' % (r, g, b)

kecs = []
for i, (t, g, oid) in enumerate(kec_raw):
    kecs.append({'id': 'K%02d' % (i + 1), 'name': t['name'], 'geom': g, 'color': PALETTE[i % 16], 'osm': oid})
kec_tree = STRtree([k['geom'] for k in kecs])

kels = []
for t, g, oid in kel_raw:
    rp = g.representative_point()
    hit = None
    for idx in kec_tree.query(rp):
        if kecs[idx]['geom'].contains(rp):
            hit = kecs[idx]
            break
    if hit is None:
        continue
    kels.append({'name': t['name'], 'geom': g.intersection(hit['geom']) if not hit['geom'].contains(g) else g,
                 'kec': hit, 'osm': oid})
kels.sort(key=lambda k: (k['kec']['id'], k['name']))
cnt = defaultdict(int)
for k in kels:
    cnt[k['kec']['id']] += 1
    n = cnt[k['kec']['id']]
    k['id'] = '%s-%02d' % (k['kec']['id'], n)
for k in kels:
    sibs = cnt[k['kec']['id']]
    n = int(k['id'][-2:])
    f = -0.25 + 0.6 * ((n - 1) / max(1, sibs - 1))
    k['color'] = shade(k['kec']['color'], f)
print('kecamatan', len(kecs), 'kelurahan', len(kels))

# ---------- RW / RT (perkiraan, Voronoi) ----------
def sample_points(poly, n):
    minx, miny, maxx, maxy = poly.bounds
    pts, tries = [], 0
    while len(pts) < n and tries < n * 400:
        tries += 1
        p = Point(random.uniform(minx, maxx), random.uniform(miny, maxy))
        if poly.contains(p):
            pts.append(p)
    return pts

def split(poly, n):
    if n <= 1:
        return [poly]
    pts = sample_points(poly, n)
    if len(pts) < 2:
        return [poly]
    env = box(*poly.buffer(0.01).bounds)
    # 2x relaksasi Lloyd agar ukuran sel lebih merata
    for _ in range(2):
        cells = voronoi_polygons(MultiPoint(pts), extend_to=env)
        newpts = []
        for c in cells.geoms:
            ci = c.intersection(poly)
            if not ci.is_empty:
                newpts.append(ci.representative_point() if ci.geom_type != 'Polygon' else ci.centroid)
        pts = [p for p in newpts if poly.contains(p)] or pts
    cells = voronoi_polygons(MultiPoint(pts), extend_to=env)
    out = []
    for c in cells.geoms:
        ci = make_valid(c.intersection(poly))
        if ci.geom_type == 'GeometryCollection':
            ci = unary_union([x for x in ci.geoms if x.geom_type in ('Polygon', 'MultiPolygon')])
        if not ci.is_empty and ci.area > 0:
            out.append(ci)
    # urutkan utara->selatan, barat->timur agar penomoran rapi
    out.sort(key=lambda g: (-round(g.centroid.y, 3), g.centroid.x))
    return out

rw_feats, rt_feats = [], []
for k in kels:
    a = area_km2(k['geom'])
    k['area'] = a
    n_rw = max(3, min(14, int(round(3 + a * 0.9))))
    rws = split(k['geom'], n_rw)
    k['n_rw'] = len(rws)
    k['n_rt'] = 0
    for i, rw in enumerate(rws, 1):
        rwid = '%s-RW%02d' % (k['id'], i)
        n_rt = random.randint(4, 8)
        rts = split(rw, n_rt)
        rw_feats.append({'type': 'Feature', 'geometry': rnd(clean(rw, 0.00004)),
                         'properties': {'id': rwid, 'name': 'RW %02d' % i, 'kel': k['id'], 'kec': k['kec']['id'],
                                        'nrt': len(rts), 'color': k['color']}})
        for j, rt in enumerate(rts, 1):
            rt_feats.append({'type': 'Feature', 'geometry': rnd(clean(rt, 0.00003)),
                             'properties': {'id': '%s-RT%03d' % (rwid, j), 'name': 'RT %03d' % j, 'rw': rwid,
                                            'kel': k['id'], 'kec': k['kec']['id'], 'color': k['color']}})
        k['n_rt'] += len(rts)
print('RW', len(rw_feats), 'RT', len(rt_feats))

for kc in kecs:
    mine = [k for k in kels if k['kec'] is kc]
    kc['area'] = area_km2(kc['geom'])
    kc['n_kel'] = len(mine)
    kc['n_rw'] = sum(k['n_rw'] for k in mine)
    kc['n_rt'] = sum(k['n_rt'] for k in mine)

def lab(g):
    p = g.representative_point()
    return [round(p.x, 5), round(p.y, 5)]

kec_fc = {'type': 'FeatureCollection', 'features': [
    {'type': 'Feature', 'geometry': rnd(clean(k['geom'], 0.00015)),
     'properties': {'id': k['id'], 'name': k['name'], 'color': k['color'], 'area': round(k['area'], 2),
                    'nkel': k['n_kel'], 'nrw': k['n_rw'], 'nrt': k['n_rt'], 'label': lab(k['geom']), 'osm': k['osm']}}
    for k in kecs]}
kel_fc = {'type': 'FeatureCollection', 'features': [
    {'type': 'Feature', 'geometry': rnd(clean(k['geom'], 0.00008)),
     'properties': {'id': k['id'], 'name': k['name'], 'kec': k['kec']['id'], 'color': k['color'],
                    'area': round(k['area'], 2), 'nrw': k['n_rw'], 'nrt': k['n_rt'], 'label': lab(k['geom']), 'osm': k['osm']}}
    for k in kels]}

kel_tree = STRtree([k['geom'] for k in kels])
def locate(x, y):
    p = Point(x, y)
    for idx in kel_tree.query(p):
        if kels[idx]['geom'].contains(p):
            return kels[idx]['id']
    return None

# ---------- Tempat / bangunan ----------
def category(t):
    a, s = t.get('amenity'), t.get('shop')
    if a == 'place_of_worship':
        rel = t.get('religion', '')
        return {'muslim': 'masjid', 'christian': 'gereja', 'buddhist': 'vihara', 'hindu': 'pura',
                'confucian': 'klenteng', 'taoist': 'klenteng', 'chinese_folk': 'klenteng'}.get(rel, 'ibadah')
    if a in ('hospital', 'clinic'): return 'kesehatan'
    if a in ('university', 'college'): return 'kampus'
    if a == 'school': return 'sekolah'
    if a in ('townhall', 'courthouse', 'police', 'fire_station', 'post_office', 'community_centre', 'library') or t.get('office') == 'government':
        return 'pemerintahan'
    if a == 'marketplace' or s in ('mall', 'supermarket', 'department_store'): return 'belanja'
    if a == 'bus_station' or t.get('railway') == 'station' or t.get('aeroway'): return 'transportasi'
    if t.get('tourism') in ('hotel', 'guest_house', 'hostel', 'motel'): return 'hotel'
    if t.get('historic'): return 'sejarah'
    if t.get('tourism'): return 'wisata'
    if t.get('leisure'): return 'taman'
    if a == 'cinema': return 'wisata'
    return 'lainnya'

TYPE_NAME = {'masjid': 'Masjid / Musala', 'gereja': 'Gereja', 'vihara': 'Vihara', 'pura': 'Pura', 'klenteng': 'Klenteng',
             'ibadah': 'Tempat Ibadah'}
seen, places = set(), []
for fn in ('p1.json', 'p2.json', 'p3.json'):
    for e in load(fn)['elements']:
        t = e.get('tags', {})
        nm = t.get('name', '').strip()
        if not nm:
            continue
        if e['type'] == 'node':
            x, y = e['lon'], e['lat']
        elif 'center' in e:
            x, y = e['center']['lon'], e['center']['lat']
        else:
            continue
        if t.get('tourism') in ('information',) or t.get('historic') in ('memorial',) and not t.get('name'):
            continue
        kel = locate(x, y)
        if not kel:
            continue
        cat = category(t)
        key = (nm.lower(), cat, round(x, 3), round(y, 3))
        if key in seen:
            continue
        seen.add(key)
        sub = t.get('amenity') or t.get('tourism') or t.get('historic') or t.get('shop') or t.get('leisure') or t.get('railway') or t.get('aeroway') or t.get('office') or ''
        rec = {'n': nm, 'c': cat, 's': sub, 'x': round(x, 6), 'y': round(y, 6), 'k': kel, 'o': '%s/%s' % (e['type'][0], e['id'])}
        st = t.get('addr:street')
        if st: rec['a'] = st + ((' ' + t['addr:housenumber']) if t.get('addr:housenumber') else '')
        lv = t.get('building:levels')
        if lv: rec['l'] = lv
        for src, dst in (('operator', 'op'), ('website', 'w'), ('phone', 'p'), ('opening_hours', 'h'), ('name:en', 'en'), ('wikipedia', 'wp')):
            if t.get(src): rec[dst] = t[src][:120]
        places.append(rec)
print('tempat', len(places))

# ---------- Jalan ----------
RANK = {'motorway': 7, 'trunk': 6, 'primary': 5, 'secondary': 4, 'tertiary': 3, 'unclassified': 2, 'residential': 1, 'living_street': 0}
agg = {}
for e in load('roads.json')['elements']:
    t = e.get('tags', {})
    nm = t.get('name', '').strip()
    if not nm or 'center' not in e:
        continue
    x, y = e['center']['lon'], e['center']['lat']
    kel = locate(x, y)
    if not kel:
        continue
    key = (nm, kel)
    r = agg.setdefault(key, {'n': nm, 'k': kel, 'h': t['highway'], 'xs': [], 'ys': [], 'seg': 0})
    if RANK.get(t['highway'], 0) > RANK.get(r['h'], 0):
        r['h'] = t['highway']
    r['xs'].append(x); r['ys'].append(y); r['seg'] += 1
roads = []
for r in agg.values():
    roads.append({'n': r['n'], 'k': r['k'], 'h': r['h'], 'x': round(sum(r['xs']) / len(r['xs']), 6),
                  'y': round(sum(r['ys']) / len(r['ys']), 6), 'g': r['seg']})
roads.sort(key=lambda r: (r['k'], -RANK.get(r['h'], 0), r['n']))
print('jalan (per kelurahan)', len(roads), 'nama unik', len({r['n'] for r in roads}))

def dump(name, var, obj):
    with open(os.path.join(OUT, name), 'w', encoding='utf8') as f:
        f.write('/* Sumber: (c) kontributor OpenStreetMap (ODbL). Dibangun otomatis. */\n')
        f.write('window.%s = ' % var)
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))
        f.write(';\n')
    print(name, os.path.getsize(os.path.join(OUT, name)) // 1024, 'KB')

dump('wilayah.js', 'DATA_WILAYAH', {'kecamatan': kec_fc, 'kelurahan': kel_fc})
dump('rtrw.js', 'DATA_RTRW', {'rw': {'type': 'FeatureCollection', 'features': rw_feats},
                               'rt': {'type': 'FeatureCollection', 'features': rt_feats}})
dump('tempat.js', 'DATA_TEMPAT', places)
dump('jalan.js', 'DATA_JALAN', roads)
