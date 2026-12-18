"""Build every image of the riso pages from the paper's renders (provenance: render_provenance.md, Dec 15 2026; root
SurfloV2/outputs/renders/, written R below) and, for what is not rendered there, from the paper's own figure files:
the comparison baselines and the living room's renders of ours (img/<scene>/*.jpg of the Overleaf project).

Kept in step with the paper's own notes: _research/notes/render_provenance.md of the paper's project (LS_PAPER_DIR).

Output: latentsurflo/media/paper/ (WebP; transparent renders flattened on white, as in the paper)
  gallery/<id>/{input,points,mesh}.webp     the scenes gallery: Fig. 2 (12), teaser (3), Fig. 8 (2), Fig. 3 (9)
  gallery/<id>/{input2,points2,mesh2}.webp  16-view scenes: Fig. 3's "Mesh, view 2", the points rendered from that view,
                                            and its input photo
  compare/<scene>/<key>.webp                Fig. 8, at the baselines' 1024 x 576
  teaser/<scene>/<view>.webp                Fig. 1: input, points, mesh, closeup, back, overview
  turn/<scene>/{input,view1..view5}.webp    Fig. 10, views as in the paper's columns (the recoloured renders, Dec 15)
  diversity/<scene>/{input,seed1..seed3}.webp  Fig. 9: one photo, the meshes of three seeds
  grog3d/<scene>/{reference,grog3d,ours}.webp  Fig. 11
  inputs/<id>.webp                          16-view scenes: the 3D sections' input photo, view 00 (the camera the
                                            3D viewers open from; single-view scenes use the gallery's photo)
and ../../media/latentsurflo.jpg (the homepage card): the Abbey Road photo blended into its mesh (Dec 18; the Knight before).

Usage: LS_PAPER_DIR=<the paper's project folder> python3 -I build_paper_images.py [part ...]     (needs ffmpeg and cwebp; parts: gallery view2 compare teaser
       turn grog3d diversity inputs home; default: all)
"""
import os, sys, subprocess, glob, tempfile

R = '/Users/antoineguedon/Desktop/Research/Submissions/SurfloV2/outputs/renders/'
O = os.environ.get('LS_PAPER_DIR', '').rstrip('/') + '/img/'   # the paper's project folder (its figures' own files)
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'media', 'paper')
HOME_THUMB = os.path.join(HERE, '..', '..', 'media', 'latentsurflo.jpg')
FR = R + 'surflo_blender_picks_rgb/frames/'
SH = R + 'surflo_blender_picks_shaded/'
OWN = R + 'surflo_blender_picks_ownframe/'
PICK = R + 'surflo_blender_picks/'
MV = R + 'mv_surflo_blender_picks/'
Q = 80
TMP = tempfile.mkdtemp()
ONLY = set(sys.argv[1:])
assert os.path.isdir(O), 'set LS_PAPER_DIR to the paper\'s project folder (it holds img/)'
want = lambda part: not ONLY or part in ONLY


def webp(src, dst, w=1280, h=720, q=Q):
    """src (any format, alpha flattened on white) -> dst, w x h"""
    dst = os.path.join(OUT, dst)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    png = os.path.join(TMP, 'x.png')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', f'color=white:s={w}x{h}', '-i', src, '-filter_complex',
                    f'[1]scale={w}:{h}:flags=lanczos[b];[0][b]overlay=format=auto,format=rgb24', '-frames:v', '1', png], check=True)
    subprocess.run(['cwebp', '-quiet', '-q', str(q), '-m', '6', png, '-o', dst], check=True)
    return os.path.getsize(dst)


def one(pattern):
    m = glob.glob(pattern)
    assert len(m) == 1, (pattern, m)
    return m[0]


# ---------------- the single-view scenes: (id, frame, points, mesh) ----------------
# Fig. 2: meshes _shaded/<scene>/<run>/input00_v4.png; points _ownframe, except Daft Punk and the four movie shots (picks)
FIG2 = [('robot', 'robot', 's1-0_s2-0', 'own'), ('knight1', 'knight169', 's1-42_s2-42', 'own'), ('cat', 'catnoir', 's1-42_s2-1', 'own'),
        ('daft', 'daft_1_top', 's1-1_s2-1', 'own'),   # Dec 16 (s1-42_s2-1, picks, before)
        ('forrest', 'forrest_gump', 's1-42_s2-42', 'pick'), ('hobbit', 'hobbit', 's1-42_s2-42', 'pick'),
        ('joker', 'joker', 's1-42_s2-42', 'pick'), ('ratatouille', 'ratatouille', 's1-42_s2-42', 'pick'), ('shrine', 'shrine', 's1-42_s2-42', 'own'),
        ('ignatius_sv', 'Ignatius', 's1-42_s2-42', 'own'), ('garden_sv', 'garden', 's1-42_s2-42', 'own'), ('wing_sv', 'wing_ew', 's1-42_s2-42', 'own')]
SV = [(i, FR + f + '.png', (OWN if p == 'own' else PICK) + f'{f}/{r}/points/input00.png', SH + f'{f}/{r}/input00_v4.png') for i, f, r, p in FIG2]
# teaser (Shrek and Abbey Road: points from picks; Abbey Road: the v5 shading)
SV += [('shrek', FR + 'shrek.png', PICK + 'shrek/s1-1_s2-1/points/input00.png', SH + 'shrek/s1-1_s2-1/input00_v4.png'),
       ('abbey', FR + 'abbey_road_merged.png', PICK + 'abbey_road_merged/s1-0_s2-0/points/input00.png', SH + 'abbey_road_merged/s1-0_s2-0/input00_v5.png'),
       ('knight2', FR + 'knight2.png', OWN + 'knight2/s1-42_s2-42/points/input00.png', SH + 'knight2/s1-42_s2-42/input00_v4.png')]
# Fig. 8, single view: Totoro (renders here), the living room (the paper's JPGs: its renders are only in the authors' bucket)
SV += [('totoro', FR + 'totoro.png', OWN + 'totoro/s1-42_s2-42/points/input00.png', SH + 'totoro/s1-42_s2-42/input00_v4.png'),
       ('room', FR + 'living_room.png', O + 'room/ours_points.jpg', SH + 'living_room/s1-42_s2-1/input00_v4.png')]   # mesh: Dec 15 (v4)

# ---------------- the 16-view scenes (Fig. 3): (id, folder/run, main view) ----------------
FIG3 = [('garden_mv', 'garden/dec14_maps380k_s2', '03', '01'), ('ignatius_mv', 'Ignatius/dec2_omegamoge_s0', '06', '13'),
        ('truck_mv', 'Truck/dec13_maps350k', '04', '12'), ('indoor_mv', 'b1dc38/dec13_maps350k', '00', '07'),
        ('city_mv', 'city/dec14_vggt960_100k', '00', '09'), ('aerial_mv', 'bcb18a/dec13_maps350k', '00', '08'),
        ('woody_mv', 'woody1/dec13_maps350k', '03', '07'), ('wing_mv', 'wing_ew/dec2_omegamoge_s1', '00', '08'),
        ('rf_mv', 'risingfreedom1/dec2_omegamoge_s0', '09', '02')]   # (id, folder/run, main view, view 2)

total = 0
if want('gallery'):
    for i, inp, pts, mesh in SV:
        total += webp(inp, f'gallery/{i}/input.webp') + webp(pts, f'gallery/{i}/points.webp') + webp(mesh, f'gallery/{i}/mesh.webp')
    for i, fr, m, v2 in FIG3:
        b = MV + fr
        total += (webp(one(f'{b}/rgb_inputs/input{m}.*'), f'gallery/{i}/input.webp') + webp(f'{b}/points_1M/input{m}.png', f'gallery/{i}/points.webp')
                  + webp(f'{b}/v4/input{m}.png', f'gallery/{i}/mesh.webp'))
    print('gallery done', flush=True)
if want('gallery') or want('view2'):
    for i, fr, m, v2 in FIG3:   # Fig. 3's second mesh view, the points from that view, and its input photo
        b = MV + fr
        total += (webp(one(f'{b}/rgb_inputs/input{v2}.*'), f'gallery/{i}/input2.webp') + webp(f'{b}/points_1M/input{v2}.png', f'gallery/{i}/points2.webp')
                  + webp(f'{b}/v4/input{v2}.png', f'gallery/{i}/mesh2.webp'))
    print('view 2 done', flush=True)

# ---------------- Fig. 8: the comparisons, at the baselines' size ----------------
if want('compare'):
    CW, CH = 1024, 576
    CMP = {
        'room': {'input': FR + 'living_room.png', 'volfill': O + 'room/volfill.jpg', 'nova3r': O + 'room/nova3r.jpg', 'surflo': O + 'room/surflo.jpg',
                 'ours_points': O + 'room/ours_points.jpg', 'ours_mesh': SH + 'living_room/s1-42_s2-1/input00_v4.png'},
        'totoro': {'input': FR + 'totoro.png', 'volfill': O + 'totoro/volfill.jpg', 'nova3r': O + 'totoro/nova3r.jpg', 'surflo': O + 'totoro/surflo.jpg',
                   'ours_points': OWN + 'totoro/s1-42_s2-42/points/input00.png', 'ours_mesh': SH + 'totoro/s1-42_s2-42/input00_v4.png'},
        'garden': {'input': one(MV + 'garden/dec14_maps380k_s2/rgb_inputs/input00.*'), 'vggt': O + 'garden/vggt.jpg', 'vggt_omega': O + 'garden/vggt_omega.jpg',
                   'surflo': O + 'garden/surflo.jpg', 'ours_points': MV + 'garden/dec14_maps380k_s2/points_1M/input00.png',
                   'ours_mesh': MV + 'garden/dec14_maps380k_s2/v4/input00.png'},
        'ignatius': {'input': one(MV + 'Ignatius/dec2_omegamoge_s0/rgb_inputs/input00.*'), 'vggt': O + 'ignatius/vggt.jpg', 'vggt_omega': O + 'ignatius/omega.jpg',
                     'surflo': O + 'ignatius/surflo.jpg', 'ours_points': MV + 'Ignatius/dec2_omegamoge_s0/points_1M/input00.png',
                     'ours_mesh': MV + 'Ignatius/dec2_omegamoge_s0/v4/input00.png'},
    }
    for sc, files in CMP.items():
        for k, src in files.items():
            total += webp(src, f'compare/{sc}/{k}.webp', CW, CH)
    print('comparisons done', flush=True)

# ---------------- Fig. 1: the teaser ----------------
if want('teaser'):
    # the paper's extrapolation figure (img/extrapolation_fig/): the shaded views of custom_pov_shaded, in the mesh's
    # shading (Abbey Road: v5), byte-identical to the paper's copies (img/extrapolation_shaded/). Abbey Road's middle
    # view is "from above" since Dec 17: abbey_road_teaser/Teaser2_v4 (v4), no longer the Overview render
    CP = R + 'custom_pov_shaded/'
    TEASER = {'shrek': (CP + 'shrek/Close-up_v4.png', CP + 'shrek/Behind_v4.png', CP + 'shrek/Overview_v4.png'),
              'abbey': (CP + 'abbey_road/Closeup_v5.png', R + 'abbey_road_teaser/Teaser2_v4.png', CP + 'abbey_road/Above_v5.png'),
              'knight2': (CP + 'knight2/Closeup_v4.png', CP + 'knight2/Behind_v4.png', CP + 'knight2/Overview_v4.png')}
    for sc, (closeup, back, overview) in TEASER.items():
        i, inp, pts, mesh = [s for s in SV if s[0] == sc][0]
        for k, src in [('input', inp), ('points', pts), ('mesh', mesh), ('closeup', closeup), ('back', back), ('overview', overview)]:
            total += webp(src, f'teaser/{sc}/{k}.webp')
    print('teaser done', flush=True)

# ---------------- Fig. 10: turn-around (columns: input view, three views around, from above) ----------------
if want('turn'):
    TURN = [('shrek', 'shrek__s1-1_s2-1', 'shrek', 'front yaw-45 yaw+45 behind180 above45'),
            ('knight2', 'knight2', 'knight2', 'front yaw-45 right+90 behind180 above45'),
            ('totoro', 'totoro', 'totoro', 'front yaw-45 yaw+45 right+90 above45'),
            ('robot', 'robot', 'robot', 'front yaw+45 right+90 behind180 above45'),
            ('forrest', 'forrest_gump', 'forrest_gump', 'front yaw-45 left-90 behind180 above45'),
            ('joker', 'joker', 'joker', 'front yaw-45 yaw+45 right+90 above45')]
    for sc, folder, frame, views in TURN:
        total += webp(FR + frame + '.png', f'turn/{sc}/input.webp', 960, 540)
        for n, v in enumerate(views.split(), 1):
            total += webp(R + f'sv_surflo_blender_picks_orbit_colors/{folder}/v4/{v}.png', f'turn/{sc}/view{n}.webp', 960, 540)
    print('turn-around done', flush=True)

# ---------------- Fig. 11: Grog3D ----------------
if want('grog3d'):
    GROG = {'garden': (FR + 'garden.png', R + 'grog3d_renders/garden/v4/input00.png', SH + 'garden/s1-42_s2-42/input00_v4.png'),
            'ignatius': (one(MV + 'Ignatius/dec2_omegamoge_s0/rgb_inputs/input00.*'), R + 'grog3d_renders/Ignatius/v4/input00.png',
                         MV + 'Ignatius/dec2_omegamoge_s0/v4/input00.png')}
    for sc, (ref, gr, ours) in GROG.items():
        total += webp(ref, f'grog3d/{sc}/reference.webp') + webp(gr, f'grog3d/{sc}/grog3d.webp') + webp(ours, f'grog3d/{sc}/ours.webp')
    print('grog3d done', flush=True)

# ---------------- the 3D sections' input photos ----------------
if want('inputs'):
# single view: the gallery's photos (ls-data PAPER_INPUTS); 16 views: view 00 (the 3D viewers open from the first camera)
    for i, fr, m, v2 in FIG3:
        total += webp(one(MV + fr + '/rgb_inputs/input00.*'), f'inputs/{i}.webp')
    print('inputs done', flush=True)

# ---------------- Fig. 9: diversity of the samples (one photo, the meshes of three seeds, from a wider viewpoint) ----------------
if want('diversity'):
    DIV = {'knight2': ('knight2', 'knight2_user_cam_normals/knight2_seed{}_scene_normals.png', (0, 42, 2)),
           'cat': ('catnoir', 'catnoir_user_cam_normals/catnoir_seed{}_scene_normals.png', (9, 8, 6))}
    for sc, (frame, pattern, seeds) in DIV.items():
        total += webp(FR + frame + '.png', f'diversity/{sc}/input.webp')
        for n, seed in enumerate(seeds, 1):
            total += webp(R + pattern.format(seed), f'diversity/{sc}/seed{n}.webp')
    print('diversity done', flush=True)

# ---------------- the homepage card: the photo, wiping into the mesh ----------------
if want('home'):
    # Abbey Road: its photo (976 x 549, upscaled) and its v5 mesh render (the gallery's); the wipe from 36% to 56% of
    # the width, between the second and the third Beatle: two in the photo, two in the mesh
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', FR + 'abbey_road_merged.png', '-f', 'lavfi', '-i', 'color=white:s=1920x1080',
                    '-i', SH + 'abbey_road_merged/s1-0_s2-0/input00_v5.png', '-filter_complex',
                    "[0]scale=1920:1080:flags=lanczos,format=rgb24[a];[1][2]overlay=format=auto,format=rgb24[b];"
                    "[a][b]blend=all_expr='A*(1-clip((X-W*0.36)/(W*0.20)\\,0\\,1))+B*clip((X-W*0.36)/(W*0.20)\\,0\\,1)'",
                    '-frames:v', '1', '-q:v', '3', HOME_THUMB], check=True)
    print('homepage card done')
print('total %.1f MB' % (total / 1e6))
