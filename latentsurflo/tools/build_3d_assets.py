"""Build every 3D asset of the riso pages from the picked runs (outputs/meshes/webpage_assets, README.txt there: the
same runs as the paper's renders), into latentsurflo/media/paper/:

  clouds/<id>.bin             240K random points, 'LSPC' v1 (phones)
  clouds/<id>_full.bin.gz     all the points, Morton-sorted, 'LSPC' v3, gzipped (large screens)
  meshes/<id>.mesh.gz         the decimated mesh, packed and culled by convert_meshes.py: single view, the input camera's
                              frustum with a 10-degree margin and the cloud's far cut; 16 views, the far cut only
  hero/knight2_hero_lit.bin   the hero's cloud: 420K points, none behind the camera, light baked by bake_light.py
  hero/knight2_hero.mesh.gz   the hero's mesh, uncut (the picked run's; the page uses knight2_hero_clean.mesh.gz, the
                              authors' cleaned mesh, uncut too: see CLEAN below)

Clouds ('LSPC', read by js/ls-core.js loadCloud): positions in three.js axes (x right, y up, the camera at the origin
looking down -z), divided by the median depth; the farthest 1.5% from (0, 0, -1) dropped; colours = the normals as
(1 - n) / 2 (the PLYs' red green blue). The points behind the input camera's plane are kept (generated geometry too),
except in DROP_BEHIND (the authors' choice) and in the hero.
fovx: single view, the input camera of the run's render_setup.json (2 atan(cx / fx)); 16 views, the first camera's,
fitted by the silhouette of the run's points render from it (the 16-view model predicts its own intrinsics; the fit
recovers 65.00 / 39.70 for knight2 / joker, whose cameras are 64.98 / 39.70).

Not built here: clouds/wing_sv_deck.bin and wing_sv_deck_full.bin.gz, the points viewer's Mecha (one image), the
page's earlier cloud of that scene (the slide deck's gundam.ply, fovx 74.87; the authors' choice, Dec 18). The
picked run's wing_sv clouds are not used by the page and are not kept.

Usage (a Python with numpy, e.g. Blender's): python3 -I build_3d_assets.py [id ...]   (default: all, and the hero)
"""
import sys, os, gzip, struct, subprocess, tempfile, numpy as np

A = '/Users/antoineguedon/Desktop/Research/Submissions/SurfloV2/outputs/meshes/webpage_assets/'
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'media', 'paper')
KEEP_Q = 0.985
N_PHONE, N_HERO = 240000, 420000
DROP_BEHIND = {'robot', 'shrine', 'garden_sv'}   # the authors' choice (Dec 3): no points behind the camera there

# id: (folder in webpage_assets, fovx, views); the ids are those of the gallery (ls-data PAPER_SCENES)
SCENES = {
    'robot': ('single_view/robot', 63.739, 1), 'knight1': ('single_view/knight169', 60.772, 1), 'cat': ('single_view/catnoir', 64.371, 1),
    'daft': ('single_view/daft_1_top__s1-1_s2-1_UNDECIDED', 51.489, 1),          # the run of the images (Dec 16)
    'forrest': ('single_view/forrest_gump', 47.297, 1), 'hobbit': ('single_view/hobbit', 45.599, 1), 'joker': ('single_view/joker', 39.698, 1),
    'ratatouille': ('single_view/ratatouille', 34.894, 1), 'shrine': ('single_view/shrine', 95.663, 1),
    'ignatius_sv': ('single_view/Ignatius', 73.157, 1), 'garden_sv': ('single_view/garden', 77.328, 1), 'wing_sv': ('single_view/wing_ew', 74.867, 1),
    'shrek': ('single_view/shrek', 51.922, 1), 'abbey': ('single_view/abbey_road_merged', 49.727, 1), 'knight2': ('single_view/knight2', 64.984, 1),
    'totoro': ('single_view/totoro', 73.305, 1),
    'room': ('single_view/living_room__s1-42_s2-1_UNDECIDED', 97.381, 1),          # the run of the images (Dec 15)
    'garden_mv': ('multi_view/garden', 92.40, 16), 'ignatius_mv': ('multi_view/Ignatius', 80.30, 16), 'truck_mv': ('multi_view/Truck', 80.00, 16),
    'indoor_mv': ('multi_view/b1dc38', 95.90, 16), 'city_mv': ('multi_view/city', 69.95, 16), 'aerial_mv': ('multi_view/bcb18a', 70.30, 16),
    'woody_mv': ('multi_view/woody1', 59.45, 16), 'wing_mv': ('multi_view/wing_ew', 60.35, 16), 'rf_mv': ('multi_view/risingfreedom1', 60.90, 16),
}


def files(folder):
    d = A + folder + '/'
    pts = [f for f in os.listdir(d) if f.startswith('points_') and f.endswith('_normals.ply')][0]
    mesh = [f for f in os.listdir(d) if f.startswith('mesh_') and f.endswith('.ply')][0]
    return d + pts, d + mesh


def read_cloud(path):
    b = open(path, 'rb').read()
    e = b.index(b'end_header\n') + len(b'end_header\n')
    head = b[:e].decode('latin1')
    n = int(head.split('element vertex ')[1].split()[0])
    props = [l.split()[1:3] for l in head.split('element vertex')[1].splitlines() if l.startswith('property')]
    T = {'float': '<f4', 'double': '<f8', 'uchar': 'u1'}
    return np.frombuffer(b, np.dtype([(nm, T[t]) for t, nm in props]), n, e)


def prepare(path):
    """three.js axes, divided by the median depth; the far-cut mask and the behind-the-camera mask"""
    P = read_cloud(path)
    z50 = P['z'][::50]
    zs = np.sort(z50[z50 > 0])
    k = 1.0 / zs[len(zs) // 2]
    X, Y, Z = P['x'] * k, -P['y'] * k, -P['z'] * k
    d2 = X * X + Y * Y + (Z + 1) ** 2
    lim = np.sort(d2[::20])[int(len(d2[::20]) * KEEP_Q)]
    C = np.stack([P['red'], P['green'], P['blue']], 1).astype(np.uint8)
    return np.stack([X, Y, Z], 1).astype(np.float64), C, d2 <= lim, Z < -0.02, k


def write_v1(dst, V, C, fovx):
    mn = V.min(0); ext = np.maximum(V.max(0) - mn, 1e-6)
    Q = np.round((V - mn) / ext * 65535).astype('<u2')
    with open(dst, 'wb') as f:
        f.write(b'LSPC' + struct.pack('<IIf3f3f', 1, len(V), fovx, *mn, *ext)); f.write(Q.tobytes()); f.write(C.tobytes())


def morton(q):
    def spread(x):
        x = x & 0x1fffff
        x = (x | x << 32) & 0x1f00000000ffff
        x = (x | x << 16) & 0x1f0000ff0000ff
        x = (x | x << 8) & 0x100f00f00f00f00f
        x = (x | x << 4) & 0x10c30c30c30c30c3
        x = (x | x << 2) & 0x1249249249249249
        return x
    return spread(q[:, 0]) | spread(q[:, 1]) << np.uint64(1) | spread(q[:, 2]) << np.uint64(2)


def write_v3(dst, V, C, fovx):
    mn = V.min(0); ext = np.maximum(V.max(0) - mn, 1e-9)
    Qi = np.round((V - mn) / ext * 65535).astype(np.uint64)
    o = np.argsort(morton(Qi), kind='stable')
    Q = Qi[o].astype('<u2').ravel(); C = C[o]
    planes = np.ascontiguousarray(Q.view(np.uint8).reshape(-1, 2).T).tobytes()
    dC = (np.diff(np.vstack([np.zeros((1, 3), np.int16), C.astype(np.int16)]), axis=0) % 256).astype(np.uint8)
    cols = b''.join(np.ascontiguousarray(dC[:, a]).tobytes() for a in range(3))
    data = b'LSPC' + struct.pack('<IIf3f3f', 3, len(V), float(fovx), *mn, *ext) + planes + cols
    open(dst, 'wb').write(gzip.compress(data, compresslevel=9, mtime=0))


def convert_mesh(name, mesh, fovx, out, cut, cloud=None):
    spec = f'{name}={mesh}:{fovx}' + ('' if cut else ':nocull') + (f':cloud={cloud}' if cloud else '')
    r = subprocess.run([sys.executable, '-I', os.path.join(HERE, 'convert_meshes.py'), f'--out={out}', spec], capture_output=True, text=True, check=True)
    return r.stdout.strip()


ONLY = set(sys.argv[1:])
for d in ('clouds', 'meshes', 'hero'):
    os.makedirs(os.path.join(OUT, d), exist_ok=True)
for sid, (folder, fovx, views) in SCENES.items():
    if ONLY and sid not in ONLY:
        continue
    pts, mesh = files(folder)
    V, C, far, front, k = prepare(pts)
    keep = far & (front if sid in DROP_BEHIND else True)
    idx = np.where(keep)[0]
    ph = np.random.default_rng(7).permutation(idx)[:N_PHONE]
    write_v1(os.path.join(OUT, 'clouds', sid + '.bin'), V[ph], C[ph], fovx)
    write_v3(os.path.join(OUT, 'clouds', sid + '_full.bin.gz'), V[idx], C[idx], fovx)
    # single view: frustum + far cut; 16 views: far cut only (their frustum is the union of 16 cameras)
    m = convert_mesh(sid, mesh, fovx, os.path.join(OUT, 'meshes'), views == 1, pts)
    print(f'{sid:12s} fovx {fovx:6.2f}  cloud {len(idx)} pts ({int((~front[idx]).sum())} behind)  | {m}', flush=True)

# The authors' cleaned meshes (Dec 18, outputs/meshes/clean: the picked runs' meshes, same frame, floaters removed),
# for the mesh viewer's Knight and Shrek: meshes/<id>_clean.mesh.gz, culled as the others (the picked meshes are kept).
# Build them alone with the argument 'clean'.
CLEAN = {'knight2': '/Users/antoineguedon/Desktop/Research/Submissions/SurfloV2/outputs/meshes/clean/knight2_mesh_clean.ply',
         'shrek': '/Users/antoineguedon/Desktop/Research/Submissions/SurfloV2/outputs/meshes/clean/shrek_mesh_clean.ply'}
if not ONLY or 'clean' in ONLY:
    for sid, path in CLEAN.items():
        folder, fovx, views = SCENES[sid]
        pts, _ = files(folder)
        m = convert_mesh(sid + '_clean', path, fovx, os.path.join(OUT, 'meshes'), views == 1, pts)
        print(f'{sid} (clean): {m}', flush=True)
        if sid == 'knight2':   # the hero's mesh too (Dec 18, the authors' request): uncut, as the hero's always is
            m = convert_mesh('knight2_hero_clean', path, fovx, os.path.join(OUT, 'hero'), False)
            print(f'hero (clean): {m} | same frame as the picked run: data-hero-mesh-scale unchanged', flush=True)

# New seeds of the single-view Garden and Ignatius (Dec 18, outputs/meshes/garden_ignatius_newseeds, same input images
# and frames as the picked runs), as <id>_seed1 clouds and meshes, built like the others (Garden: no points behind the
# camera, as its picked cloud). The page's Ignatius (one image) uses its new seed (the authors' choice); Garden's is
# not used for now (the authors kept the picked run; its files are gitignored). Build them alone with 'newseeds'.
NS = '/Users/antoineguedon/Desktop/Research/Submissions/SurfloV2/outputs/meshes/garden_ignatius_newseeds/'
NEWSEEDS = {'garden_sv_seed1': (NS + 'garden_seed1_cloud_1M.ply', NS + 'garden_seed1_mesh_750k.ply', 77.328, True),
            'ignatius_sv_seed1': (NS + 'Ignatius_seed1_cloud_1M.ply', NS + 'Ignatius_seed1_mesh_750k.ply', 73.157, False)}
if 'newseeds' in ONLY:
    for sid, (pts, mesh, fovx, drop_behind) in NEWSEEDS.items():
        V, C, far, front, k = prepare(pts)
        idx = np.where(far & (front if drop_behind else True))[0]
        ph = np.random.default_rng(7).permutation(idx)[:N_PHONE]
        write_v1(os.path.join(OUT, 'clouds', sid + '.bin'), V[ph], C[ph], fovx)
        write_v3(os.path.join(OUT, 'clouds', sid + '_full.bin.gz'), V[idx], C[idx], fovx)
        m = convert_mesh(sid, mesh, fovx, os.path.join(OUT, 'meshes'), True, pts)
        print(f'{sid:18s} fovx {fovx:6.2f}  cloud {len(idx)} pts ({int((~front[idx]).sum())} behind)  | {m}', flush=True)

if not ONLY or 'hero' in ONLY:
    folder, fovx, _ = SCENES['knight2']
    pts, mesh = files(folder)
    V, C, far, front, k = prepare(pts)
    idx = np.random.default_rng(7).permutation(np.where(far & front)[0])[:N_HERO]
    tmp = os.path.join(tempfile.mkdtemp(), 'hero.bin')
    write_v1(tmp, V[idx], C[idx], fovx)
    subprocess.run([sys.executable, '-I', os.path.join(HERE, 'bake_light.py'), tmp, os.path.join(OUT, 'hero', 'knight2_hero_lit.bin')], check=True,
                   capture_output=True)
    m = convert_mesh('knight2_hero', mesh, fovx, os.path.join(OUT, 'hero'), False)
    print(f'hero: {len(idx)} points, light baked | {m} | data-hero-mesh-scale = {k:.6f} (1 / the median depth)')
