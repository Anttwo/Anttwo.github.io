"""Bake per-point ambient occlusion and key-light shadows into an LSPC cloud (v1 -> v2).

v2 layout (little-endian): 'LSPC' | u32 version=2 | u32 count | f32 fovx | f32 min[3] | f32 ext[3]
  | f32 light[3] (unit vector towards the key light, three.js axes: x right, y up, z towards the camera)
  | u16 pos[3n] | u8 col[3n] (normal colours (1 - n) / 2, OpenCV axes) | u8 lit[2n] (ao, shadow; 255 = lit)

Both terms are ray-marched through a voxelisation of the cloud itself:
  ao     : 14 cosine-weighted directions in the normal's hemisphere, 5 steps out to ~8 voxels
  shadow : 5 jittered rays towards the key light (soft edge), out to SHADOW_DIST
Run with a Python that has numpy: python3 -I bake_light.py in.bin out.bin
"""
import sys, struct, numpy as np

SRC, DST = sys.argv[1], sys.argv[2]
VOX = 0.012            # voxel size, in median-depth units (the subject sits at depth ~1)
SHADOW_DIST = 0.6
LIGHT = np.array([-0.62, 0.58, 0.53]); LIGHT /= np.linalg.norm(LIGHT)   # upper left, in front of the subject

buf = open(SRC, 'rb').read()
assert buf[:4] == b'LSPC'
ver, n = struct.unpack_from('<II', buf, 4)
assert ver == 1, 'expects a v1 file'
fovx = struct.unpack_from('<f', buf, 12)[0]
mn = np.array(struct.unpack_from('<3f', buf, 16)); ex = np.array(struct.unpack_from('<3f', buf, 28))
q = np.frombuffer(buf, np.uint16, 3 * n, 40).reshape(n, 3)
col = np.frombuffer(buf, np.uint8, 3 * n, 40 + 6 * n).reshape(n, 3)
P = mn + q.astype(np.float64) / 65535.0 * ex
ncv = 1.0 - 2.0 * col.astype(np.float64) / 255.0
N = np.stack([ncv[:, 0], -ncv[:, 1], -ncv[:, 2]], 1)
N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-6)

# ---- occupancy grid (plus a dilated copy for the shadow rays, so sparse surfaces still block light) ----
lo = P.min(0) - 4 * VOX
dims = np.ceil((P.max(0) + 4 * VOX - lo) / VOX).astype(int)
print('grid', dims, '=', np.prod(dims) / 1e6, 'M voxels', flush=True)
occ = np.zeros(dims, np.uint8)
I = np.floor((P - lo) / VOX).astype(int)
occ[I[:, 0], I[:, 1], I[:, 2]] = 1
dil = occ.copy()
for ax in range(3):
    for s in (-1, 1):
        dil |= np.roll(occ, s, axis=ax)

def hits(grid, X):
    """occupancy at world points X (m, 3); outside the grid counts as empty"""
    J = np.floor((X - lo) / VOX).astype(int)
    ok = np.all((J >= 0) & (J < dims), axis=1)
    out = np.zeros(len(X), bool)
    J = J[ok]
    out[ok] = grid[J[:, 0], J[:, 1], J[:, 2]] > 0
    return out

# ---- tangent frames ----
a = np.where(np.abs(N[:, 1:2]) < 0.9, np.array([[0, 1, 0]]), np.array([[1, 0, 0]]))
T = np.cross(N, a); T /= np.linalg.norm(T, axis=1, keepdims=True)
B = np.cross(N, T)

# ---- ambient occlusion ----
K = 14
g = (1 + 5 ** 0.5) / 2
dirs = []
for k in range(K):                       # cosine-weighted Fibonacci hemisphere, grazing directions removed
    u = (k + 0.5) / K
    r = np.sqrt(u) * 0.95                # sin(theta) <= 0.95: skip the most grazing rays
    phi = 2 * np.pi * k / g
    dirs.append((r * np.cos(phi), r * np.sin(phi), np.sqrt(1 - r * r)))
steps = np.array([1.5, 2.5, 4.0, 6.0, 8.5]) * VOX
ao = np.zeros(n)
CH = 60000
for s0 in range(0, n, CH):
    sl = slice(s0, min(n, s0 + CH))
    p, nn, t, b = P[sl], N[sl], T[sl], B[sl]
    occl = np.zeros(len(p))
    for dx, dy, dz in dirs:
        d = t * dx + b * dy + nn * dz
        hit = np.zeros(len(p), bool)
        for st in steps:
            hit |= hits(occ, p + nn * (0.8 * VOX) + d * st)
        occl += hit
    ao[sl] = 1.0 - occl / K
    print('ao', s0, flush=True)

# ---- shadows from the key light (soft: 5 rays in a ~3 degree cone) ----
jit = [np.zeros(3)]
perp1 = np.cross(LIGHT, [0, 0, 1]); perp1 /= np.linalg.norm(perp1)
perp2 = np.cross(LIGHT, perp1)
for c in [(1, 0), (-1, 0), (0, 1), (0, -1)]:
    jit.append(0.055 * (c[0] * perp1 + c[1] * perp2))
ray_steps = np.arange(3.0, SHADOW_DIST / VOX, 1.0) * VOX
lit = np.zeros(n)
for s0 in range(0, n, CH):
    sl = slice(s0, min(n, s0 + CH))
    p, nn = P[sl], N[sl]
    acc = np.zeros(len(p))
    for j in jit:
        L = LIGHT + j; L = L / np.linalg.norm(L)
        start = p + nn * (2.5 * VOX)               # clear of the point's own (dilated) surface
        blocked = np.zeros(len(p), bool)
        for st in ray_steps:
            live = ~blocked
            if not live.any():
                break
            grid = occ if st < 6 * VOX else dil       # near the start, the thin grid: no self-shadow acne
            blocked[live] |= hits(grid, start[live] + L * st)
        acc += ~blocked
    lit[sl] = acc / len(jit)
    print('shadow', s0, flush=True)

facing = (N @ LIGHT) > 0.2
print('ao mean %.3f, shadow mean %.3f, lit among light-facing points %.3f (%d%% face the light)'
      % (ao.mean(), lit.mean(), lit[facing].mean(), 100 * facing.mean()))
L8 = np.stack([np.clip(ao * 255 + 0.5, 0, 255), np.clip(lit * 255 + 0.5, 0, 255)], 1).astype(np.uint8)
with open(DST, 'wb') as f:
    f.write(b'LSPC')
    f.write(struct.pack('<IIf3f3f3f', 2, n, fovx, *mn, *ex, *LIGHT))
    f.write(q.tobytes()); f.write(col.tobytes()); f.write(L8.tobytes())
print('wrote', DST)
