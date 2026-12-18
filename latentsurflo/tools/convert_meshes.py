"""Pack decimated meshes (binary PLY, triangles, in the input camera's frame, OpenCV axes) for the web, culled to the
input camera's view frustum with an angular margin.

Output: media/meshes/<name>.mesh.gz (or --out=<dir>; tools/build_3d_assets.py: media/paper/meshes, media/paper/hero),
a gzipped 'LSMS' file read by js/ls-core.js (MeshViewer):
  'LSMS' | u32 version=1 | u32 nv | u32 nf | f32 min[3] | f32 ext[3] | f32 fovx (degrees; > 0: camera frame)
  | pos: u16 x,y,z quantized over the box, stored as 2 byte planes (low bytes, then high bytes) of 3 nv values
  | idx: u32 triangle indices, stored as 4 byte planes of 3 nf values
Byte planes compress much better than interleaved values (~4 MB instead of 15 MB for 700K triangles).

THE HERO'S MESH IS UNCUT: media/paper/hero/knight2_hero.mesh.gz is converted with ':nocull' and no far cut
(tools/build_3d_assets.py); never cull or overwrite it with a culled mesh.

Culling (single-view meshes, fovx > 0): a triangle stays if its centroid is in front of the camera and inside the
frustum widened by CULL_DEG degrees on each side; the margin is an angle, so the band kept outside the frame grows
with the distance to the camera. The page says the meshes are simplified and culled for the web: the mesher itself
is not limited to the frustum.
Far cut (':cloud=<the scene's point PLY>'): the same sphere as the point clouds' (build_3d_assets.py): centred one median
depth in front of the camera, through the farthest 1.5% of the points; triangles whose centroid lies outside it go.

Usage (any Python with numpy, e.g. Blender's):
  python3 -I convert_meshes.py <name>=<path.ply>:<fovx>[:flip][:nocull][:aspect=<w/h>] [...]
  python3 -I convert_meshes.py <name>=<path.mesh.gz>[:...]     re-pack (and cull) a file already packed: its own fovx
fovx = 0: the mesh is not in an input camera's frame (e.g. a multi-view scene); the viewer centres it and shows it
from three quarters. ':flip' turns OpenCV axes (y down, z forward) into the viewer's (y up, z backward). ':nocull'
keeps the whole mesh (multi-view meshes: their frustum is the union of all the input cameras'). ':aspect' is the input
image's width / height (default 16/9). ':cloud=' adds the far cut (the mesh and the PLY in the same camera frame and
units).
"""
import sys, gzip, struct, os, numpy as np

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'media', 'meshes')
os.makedirs(OUT, exist_ok=True)
CULL_DEG = 10.0   # the margin around the input camera's frustum, in degrees on each side
KEEP_Q = 0.985    # the far cut: as build_3d_assets.py, the farthest 1.5% of the points


def read_ply(path):
    b = open(path, 'rb').read()
    e = b.index(b'end_header\n') + len(b'end_header\n')
    head = b[:e].decode('latin1')
    assert 'binary_little_endian' in head, 'binary little-endian PLY only'
    nv = int(head.split('element vertex ')[1].split()[0])
    nf = int(head.split('element face ')[1].split()[0])
    vprops = [l.split()[2] for l in head.split('element vertex')[1].split('element face')[0].splitlines() if l.startswith('property')]
    assert vprops[:3] == ['x', 'y', 'z'] and len(vprops) == 3, 'expects x y z float vertices only: %s' % vprops
    V = np.frombuffer(b, np.float32, nv * 3, e).reshape(nv, 3).astype(np.float64)
    F = np.frombuffer(b, np.dtype([('n', 'u1'), ('i', '<i4', 3)]), nf, e + nv * 12)
    assert (F['n'] == 3).all(), 'triangles only'
    return V, F['i'].astype(np.uint32), None


def read_lsms(path):
    """a packed file, as the viewer decodes it: (vertices, triangles, fovx)"""
    d = gzip.decompress(open(path, 'rb').read())
    assert d[:4] == b'LSMS'
    ver, nv, nf = struct.unpack_from('<III', d, 4)
    mn, ext = np.array(struct.unpack_from('<3f', d, 16)), np.array(struct.unpack_from('<3f', d, 28))
    fovx = struct.unpack_from('<f', d, 40)[0]
    o = 44
    pl = np.frombuffer(d, np.uint8, 6 * nv, o).reshape(2, 3 * nv).astype(np.uint32)
    Q = (pl[0] | pl[1] << 8).reshape(nv, 3)
    o += 6 * nv
    ip = np.frombuffer(d, np.uint8, 12 * nf, o).reshape(4, 3 * nf).astype(np.uint32)
    F = (ip[0] | ip[1] << 8 | ip[2] << 16 | ip[3] << 24).reshape(nf, 3)
    return mn + Q / 65535.0 * ext, F, fovx


def cull(V, F, fovx, aspect, margin_deg):
    """the triangles whose centroid is in front of the camera (OpenCV axes: z forward) and inside the frustum widened
    by margin_deg on each side; the unused vertices go"""
    hx = np.radians(fovx) / 2
    hy = np.arctan(np.tan(hx) / aspect)
    m, cap = np.radians(margin_deg), np.radians(89)
    tx, ty = np.tan(min(hx + m, cap)), np.tan(min(hy + m, cap))
    C = V[F].mean(1)
    z = C[:, 2]
    keep = (z > 0) & (np.abs(C[:, 0]) <= tx * z) & (np.abs(C[:, 1]) <= ty * z)
    F = F[keep]
    used = np.unique(F)
    remap = np.zeros(len(V), np.int64)
    remap[used] = np.arange(len(used))
    return V[used], remap[F].astype(np.uint32)


def far_sphere(cloud_ply):
    """the point clouds' far cut (build_3d_assets.py), in the PLY's own frame and units (OpenCV axes): (centre, radius)"""
    b = open(cloud_ply, 'rb').read()
    e = b.index(b'end_header\n') + len(b'end_header\n')
    head = b[:e].decode('latin1')
    n = int(head.split('element vertex ')[1].split()[0])
    props = [l.split()[1:3] for l in head.split('element vertex')[1].splitlines() if l.startswith('property')]
    T = {'float': '<f4', 'double': '<f8', 'uchar': 'u1', 'int': '<i4'}
    P = np.frombuffer(b, np.dtype([(nm, T[t]) for t, nm in props]), n, e)   # any vertex layout (x y z first)
    z50 = P['z'][::50]
    zmed = np.sort(z50[z50 > 0])[len(z50[z50 > 0]) // 2]
    k = 1.0 / zmed
    d2 = (P['x'] * k) ** 2 + (P['y'] * k) ** 2 + (P['z'] * k - 1) ** 2
    lim = np.sort(d2[::20])[int(len(d2[::20]) * KEEP_Q)]
    return np.array([0.0, 0.0, zmed]), float(np.sqrt(lim) * zmed)


def far_cut(V, F, centre, radius):
    C = V[F].mean(1)
    F = F[((C - centre) ** 2).sum(1) <= radius * radius]
    used = np.unique(F)
    remap = np.zeros(len(V), np.int64)
    remap[used] = np.arange(len(used))
    return V[used], remap[F].astype(np.uint32)


def planes(a):
    return np.ascontiguousarray(a.view(np.uint8).reshape(-1, a.dtype.itemsize).T).tobytes()


ARGS = []
for a_ in sys.argv[1:]:   # --out=<dir>: write there instead of media/meshes
    if a_.startswith('--out='):
        OUT = a_[len('--out='):]; os.makedirs(OUT, exist_ok=True)
    else:
        ARGS.append(a_)
for arg in ARGS:
    name, rest = arg.split('=', 1)
    parts = rest.split(':')
    path, opts = parts[0], parts[1:]
    flags = {o for o in opts if not o.replace('.', '', 1).isdigit() and '=' not in o}
    kv = dict(o.split('=', 1) for o in opts if '=' in o)
    nums = [o for o in opts if o.replace('.', '', 1).isdigit()]
    if path.endswith('.mesh.gz'):
        V, F, fovx = read_lsms(path)
    else:
        V, F, _ = read_ply(path)
        fovx = float(nums[0])
    if nums:
        fovx = float(nums[0])
    nf0 = len(F)
    if fovx > 0 and 'nocull' not in flags:
        V, F = cull(V, F, fovx, float(kv.get('aspect', 16 / 9)), CULL_DEG)
    if 'cloud' in kv:
        V, F = far_cut(V, F, *far_sphere(kv['cloud']))
    if 'flip' in flags:
        V = V * np.array([1, -1, -1])
        # (x, -y, -z) is a rotation (180 degrees about x), so the winding is unchanged
    mn = V.min(0); ext = np.maximum(V.max(0) - mn, 1e-9)
    Q = np.round((V - mn) / ext * 65535).astype(np.uint16)
    data = (b'LSMS' + struct.pack('<III3f3ff', 1, len(V), len(F), *mn, *ext, float(fovx))
            + planes(Q.ravel()) + planes(F.ravel()))
    dst = os.path.join(OUT, name + '.mesh.gz')
    with open(dst, 'wb') as fh:
        fh.write(gzip.compress(data, compresslevel=9, mtime=0))
    print('%s: %d vertices, %d -> %d triangles (%.0f%%) -> %s (%.2f MB)' % (
        name, len(V), nf0, len(F), 100 * len(F) / max(nf0, 1), os.path.basename(dst), os.path.getsize(dst) / 1e6), flush=True)
