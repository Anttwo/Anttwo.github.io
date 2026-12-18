/* =========================================================
   ls-data.js — LatentSurflo page data, shared by every page variant.

   Paths are relative to latentsurflo/ (the pages all live there).
   Numbers are copied from the paper's tables (evaluation run v5):
   tab/multiview.tex (Table 2), tab/single_view_completion.tex (Table 1),
   tab/autoencoder.tex (Table 3), tab/meshing.tex (Table 4). Do not edit
   the values; edit the tables' source first.
   ========================================================= */

export const M = './media/';
// versions of the 3D files (media/paper/{clouds,meshes}, tools/build_3d_assets.py): bump them when the files are rebuilt,
// so browsers do not keep the old ones
const CV = '?v=20261217b';
const MV = '?v=20261217b';

/* The older mock-ups' data (their scene renders, teaser) went with them; the riso pages' data is at the end
   (PAPER_SCENES, SCENES, PAPER_INPUTS, TILE_FIGS). Kept empty: the shared components still read them. */
export const GALLERY_ORDER = [];
export const TEASER = [];

/* ---------- Comparisons (the paper's comparison figure) ---------- */
export const COMPARISONS = {
  // the riso pages: the paper's comparison figure (Fig. 8), media/paper/compare/<scene>/<key>.webp (tools/build_paper_images.py)
  sv: {
    title: 'From a single image', group: 'From one image', views: 1,
    scenes: [{ id: 'totoro', label: 'Figurine' }, { id: 'room', label: 'Living room' }],   // Figurine first: the method's toy shows the room
    baselines: [{ key: 'volfill', label: 'VolFill' }, { key: 'nova3r', label: 'NOVA3R' }, { key: 'surflo', label: 'Surflo' }],
    file: (scene, key) => `${M}paper/compare/${scene}/${key}.webp`,
  },
  mv: {
    title: 'From 16 unposed views', group: 'From 16 views', views: 16,
    scenes: [{ id: 'garden', label: 'Garden' }, { id: 'ignatius', label: 'Ignatius' }],
    baselines: [{ key: 'vggt', label: 'VGGT' }, { key: 'vggt_omega', label: 'VGGT-\u03a9' }, { key: 'surflo', label: 'Surflo' }],
    file: (scene, key) => `${M}paper/compare/${scene}/${key}.webp`,
  },
  // the paper's Grog3D figure as a slider: Grog3D on the left, our mesh on the right (media/paper/grog3d/; 'reference'
  // is the input). Garden: Grog3D from 4 views, ours from 1; Ignatius: both from the same 16 views
  grog3d: {
    title: 'Comparison with Grog3D', views: 16,
    scenes: [{ id: 'garden', label: 'Garden', views: 1, viewsLabel: '1 or 4 views', labels: { grog3d: 'Grog3D · 4 views', ours_mesh: 'Ours · Mesh · 1 view' } },
             { id: 'ignatius', label: 'Ignatius', views: 16, labels: { grog3d: 'Grog3D · 16 views', ours_mesh: 'Ours · Mesh · 16 views' } }],
    baselines: [{ key: 'grog3d', label: 'Grog3D' }],
    ours: [['ours_mesh', 'Ours · Mesh']],
    file: (scene, key) => `${M}paper/grog3d/${scene}/${{ input: 'reference', ours_mesh: 'ours' }[key] || key}.webp`,
  },
};

/* ---------- Numbers ---------- */
export const VIEWS = [2, 4, 8, 16];

// Table 2, top: means over six benchmarks. F1 at tau = 0.1% and 0.3% of the GT diagonal; spread in 1e-3 d.
export const MULTIVIEW = {
  f1_01: {
    ours:   [18.8, 24.5, 28.8, 32.1],
    surflo: [15.7, 17.4, 19.6, 21.1],
    vggt:   [13.3, 16.2, 19.4, 20.0],
    omega:  [13.1, 15.6, 19.7, 20.4],
    da3:    [8.0, 11.0, 14.5, 15.1],
  },
  f1_03: {
    ours:   [42.2, 49.5, 55.9, 59.3],
    surflo: [42.0, 45.6, 48.5, 51.1],
    vggt:   [31.9, 39.9, 46.5, 49.5],
    omega:  [30.8, 38.0, 46.3, 48.9],
    da3:    [20.3, 27.7, 36.0, 38.4],
  },
  spread: {
    ours:   [0.30, 0.31, 0.31, 0.29],
    surflo: [1.00, 0.99, 1.00, 1.00],
    vggt:   [0.27, 0.30, 0.34, 0.35],
    omega:  [0.28, 0.30, 0.35, 0.36],
    da3:    [0.28, 0.33, 0.36, 0.37],
  },
  // Table 2, bottom: median angular error of the normals (degrees).
  normal_err: {
    ours:   [24.8, 21.2, 19.7, 19.5],
    surflo: [36.9, 35.2, 35.0, 35.0],
    vggt:   [37.7, 35.7, 33.6, 32.5],
    omega:  [37.2, 34.7, 33.4, 31.8],
    da3:    [39.9, 37.0, 35.5, 34.4],
  },
};

export const METHODS = {
  ours:   { label: 'Ours',             role: 'ours' },   // the charts say "Ours"
  surflo: { label: 'Surflo',           role: 'surflo' },
  vggt:   { label: 'VGGT + fusion',    role: 'base1' },
  omega:  { label: 'VGGT-Ω + fusion', role: 'base2' },
  da3:    { label: 'DA3 + fusion',     role: 'base3' },
  nova3r: { label: 'NOVA3R',           role: 'base1' },
  volfill:{ label: 'VolFill',          role: 'base2' },
};

// Table 1: single view with scene completion (main model "Ours").
export const SINGLE = {
  pseudo: { // pseudo GT from dense captures: TNT, Mip-NeRF 360, DeepBlending, BlendedMVS, DL3DV held-out
    label: 'Pseudo ground truth (dense captures)',
    f1_01: { nova3r: 6.6, volfill: 5.6, surflo: 14.3, ours: 15.8 },
    p_01:  { nova3r: 5.5, volfill: 5.3, surflo: 10.3, ours: 18.2 },
    r_01:  { nova3r: 11.9, volfill: 8.0, surflo: 27.0, ours: 15.2 },
    f1_03: { nova3r: 19.7, volfill: 18.9, surflo: 40.7, ours: 37.9 },
    spread:{ nova3r: 0.85, volfill: 1.16, surflo: 0.99, ours: 0.34 },
    rank:  { nova3r: 4.7, volfill: 5.7, surflo: 2.8, ours: 2.4 },
  },
  measured: { // measured or synthetic GT: DTU, ML-Hypersim, SCRREAM
    label: 'Measured or synthetic ground truth',
    f1_01: { nova3r: 9.4, volfill: 7.6, surflo: 9.7, ours: 13.9 },
    p_01:  { nova3r: 8.4, volfill: 5.8, surflo: 6.8, ours: 14.7 },
    r_01:  { nova3r: 12.2, volfill: 12.9, surflo: 19.6, ours: 14.0 },
    f1_03: { nova3r: 23.6, volfill: 25.8, surflo: 30.5, ours: 33.1 },
    spread:{ nova3r: 1.10, volfill: 1.21, surflo: 1.16, ours: 0.39 },
    rank:  { nova3r: 4.4, volfill: 4.3, surflo: 3.6, ours: 2.5 },
  },
};

// Table 3: the autoencoder alone, on ground-truth crops of held-out DL3DV scenes.
export const AUTOENCODER = {
  rows: [
    { key: 'gt',   label: 'Ground truth, resampled', ref: true, r1: [95.6, 100.0], r3: [91.9, 99.9] },
    { key: 'dora', label: 'Dora, TSDF',              r1: [52.3, 70.7], r3: [32.9, 64.4] },
    { key: 'tsdf', label: 'Ours, TSDF',              r1: [58.0, 72.4], r3: [36.7, 64.4] },
    { key: 'pf',   label: 'Ours, point flow', ours: true, r1: [78.4, 98.3], r3: [66.5, 96.4] },
  ],
};

// Table 4: from points to meshes (held-out DL3DV). [F1_0.1, F1_0.3, F1_1, spread]
export const MESHING = {
  rows: [
    { key: 'points', label: 'Decoded points', ref: true, mv: [45.4, 73.7, 90.6, 0.24], sv: [22.6, 47.1, 72.4, 0.21] },
    { key: 'tsdf',   label: 'TSDF mesh',                mv: [35.5, 60.9, 84.8, 0.14], sv: [15.1, 32.5, 58.4, 0.17] },
    { key: 'g512',   label: 'Generative mesher, 512³',  ours: true, mv: [41.2, 69.1, 88.1, 0.15], sv: [17.4, 37.0, 60.5, 0.15] },
    { key: 'g1024',  label: 'Generative mesher, 1024³', ours: true, mv: [42.0, 70.1, 88.5, 0.15], sv: [17.3, 37.2, 60.3, 0.15] },
  ],
};

export const BIBTEX = `@article{guedon2026latentsurflo,
    title={LatentSurflo: Generative Model of Consistent 3D Surface Flows},
    author={Gu{\\'e}don, Antoine and Dufour, Nicolas and Loiseau, Thibaut and Kanazawa, Angjoo},
    journal={arXiv preprint arXiv:2612.29386},
    year={2026}
}`;

/* The paper's spider graphs (fig/spider_single_view.tex, fig/spider_multiview.tex; 16 views for 'mv'), extracted by
   tools/extract_spiders.py: per benchmark, each value divided by the best method's (1 = the best; for the spread
   and the normal error, the lowest value). Axes at the paper's angles (degrees, counter-clockwise from the right). */
export const SPIDERS = {
 'sv': {
  'f1': {
   'label': 'F-score',
   'axes': [
    {
     'name': 'SCRREAM',
     'angle': 90
    },
    {
     'name': 'Mip-NeRF',
     'angle': 45
    },
    {
     'name': 'DTU',
     'angle': 0
    },
    {
     'name': 'BMVS',
     'angle': 315
    },
    {
     'name': 'Hypersim',
     'angle': 270
    },
    {
     'name': 'DeepBl.',
     'angle': 225
    },
    {
     'name': 'TNT',
     'angle': 180
    },
    {
     'name': 'DL3DV',
     'angle': 135
    }
   ],
   'values': {
    'surflo': [
     0.5942,
     1.0,
     0.7081,
     0.8062,
     0.7338,
     0.9043,
     0.8134,
     0.8683
    ],
    'volfill': [
     0.6375,
     0.381,
     0.7477,
     0.3519,
     0.3704,
     0.4454,
     0.2776,
     0.3146
    ],
    'nova3r': [
     1.0,
     0.5914,
     0.1719,
     0.3129,
     0.5433,
     0.5117,
     0.2951,
     0.3867
    ],
    'ours': [
     0.9232,
     0.8329,
     1.0,
     1.0,
     1.0,
     1.0,
     1.0,
     1.0
    ]
   }
  },
  'spread': {
   'label': 'Spread',
   'axes': [
    {
     'name': 'SCRREAM',
     'angle': 90
    },
    {
     'name': 'Mip-NeRF',
     'angle': 45
    },
    {
     'name': 'DTU',
     'angle': 0
    },
    {
     'name': 'BMVS',
     'angle': 315
    },
    {
     'name': 'Hypersim',
     'angle': 270
    },
    {
     'name': 'DeepBl.',
     'angle': 225
    },
    {
     'name': 'TNT',
     'angle': 180
    },
    {
     'name': 'DL3DV',
     'angle': 135
    }
   ],
   'values': {
    'surflo': [
     0.4156,
     0.3424,
     0.3956,
     0.4621,
     0.1507,
     0.6751,
     0.2286,
     0.2292
    ],
    'volfill': [
     0.4358,
     0.2617,
     0.3951,
     0.3028,
     0.1181,
     0.6094,
     0.3011,
     0.1779
    ],
    'nova3r': [
     0.6684,
     0.3276,
     0.2648,
     0.386,
     0.2513,
     0.7985,
     0.3752,
     0.3439
    ],
    'ours': [
     1.0,
     1.0,
     1.0,
     1.0,
     1.0,
     1.0,
     1.0,
     1.0
    ]
   }
  }
 },
 'mv': {
  'f1': {
   'label': 'F-score',
   'axes': [
    {
     'name': 'Mip-NeRF',
     'angle': 90
    },
    {
     'name': 'DTU',
     'angle': 30
    },
    {
     'name': 'DL3DV',
     'angle': 330
    },
    {
     'name': 'Hypersim',
     'angle': 270
    },
    {
     'name': 'BMVS',
     'angle': 210
    },
    {
     'name': 'TNT',
     'angle': 150
    }
   ],
   'values': {
    'surflo': [
     0.7028,
     0.5207,
     0.708,
     0.671,
     0.6229,
     0.6097
    ],
    'da3': [
     0.4601,
     0.2466,
     0.4819,
     0.6647,
     0.4582,
     0.429
    ],
    'vggt': [
     0.5484,
     0.8142,
     0.5526,
     0.8129,
     0.7175,
     0.5406
    ],
    'omega': [
     0.5723,
     0.9081,
     0.5505,
     0.7675,
     0.6568,
     0.6082
    ],
    'ours': [
     1.0,
     1.0,
     1.0,
     1.0,
     1.0,
     1.0
    ]
   }
  },
  'precision': {
   'label': 'Precision',
   'axes': [
    {
     'name': 'Mip-NeRF',
     'angle': 90
    },
    {
     'name': 'DTU',
     'angle': 30
    },
    {
     'name': 'DL3DV',
     'angle': 330
    },
    {
     'name': 'Hypersim',
     'angle': 270
    },
    {
     'name': 'BMVS',
     'angle': 210
    },
    {
     'name': 'TNT',
     'angle': 150
    }
   ],
   'values': {
    'surflo': [
     0.4778,
     0.3731,
     0.5321,
     0.5074,
     0.4282,
     0.4492
    ],
    'da3': [
     0.5539,
     0.2506,
     0.4682,
     0.7421,
     0.4569,
     0.4882
    ],
    'vggt': [
     0.6916,
     0.7877,
     0.5383,
     0.8955,
     0.6993,
     0.612
    ],
    'omega': [
     0.688,
     0.8314,
     0.5377,
     0.8618,
     0.6488,
     0.6946
    ],
    'ours': [
     1.0,
     1.0,
     1.0,
     1.0,
     1.0,
     1.0
    ]
   }
  },
  'recall': {
   'label': 'Recall',
   'axes': [
    {
     'name': 'Mip-NeRF',
     'angle': 90
    },
    {
     'name': 'DTU',
     'angle': 30
    },
    {
     'name': 'DL3DV',
     'angle': 330
    },
    {
     'name': 'Hypersim',
     'angle': 270
    },
    {
     'name': 'BMVS',
     'angle': 210
    },
    {
     'name': 'TNT',
     'angle': 150
    }
   ],
   'values': {
    'surflo': [
     1.0,
     1.0,
     1.0,
     1.0,
     1.0,
     0.9618
    ],
    'da3': [
     0.3873,
     0.2269,
     0.4523,
     0.5314,
     0.4081,
     0.387
    ],
    'vggt': [
     0.4564,
     0.7499,
     0.5133,
     0.6521,
     0.678,
     0.4876
    ],
    'omega': [
     0.481,
     0.8993,
     0.5091,
     0.6099,
     0.6061,
     0.5454
    ],
    'ours': [
     0.9301,
     0.8648,
     0.9181,
     0.8858,
     0.8703,
     1.0
    ]
   }
  },
  'spread': {
   'label': 'Spread',
   'axes': [
    {
     'name': 'Mip-NeRF',
     'angle': 90
    },
    {
     'name': 'DTU',
     'angle': 30
    },
    {
     'name': 'DL3DV',
     'angle': 330
    },
    {
     'name': 'Hypersim',
     'angle': 270
    },
    {
     'name': 'BMVS',
     'angle': 210
    },
    {
     'name': 'TNT',
     'angle': 150
    }
   ],
   'values': {
    'surflo': [
     0.2835,
     0.4093,
     0.2814,
     0.1617,
     0.3752,
     0.2508
    ],
    'da3': [
     0.8729,
     0.7954,
     0.8252,
     0.6744,
     0.7417,
     0.8335
    ],
    'vggt': [
     0.9811,
     0.8209,
     0.8142,
     0.7277,
     0.7992,
     0.8408
    ],
    'omega': [
     1.0,
     0.732,
     0.823,
     0.7432,
     0.7585,
     0.8694
    ],
    'ours': [
     0.9926,
     1.0,
     1.0,
     1.0,
     1.0,
     1.0
    ]
   }
  },
  'normal_err': {
   'label': 'Normal error',
   'axes': [
    {
     'name': 'Mip-NeRF',
     'angle': 90
    },
    {
     'name': 'TNT',
     'angle': 0
    },
    {
     'name': 'Hypersim',
     'angle': 270
    },
    {
     'name': 'DL3DV',
     'angle': 180
    }
   ],
   'values': {
    'surflo': [
     0.5681,
     0.5006,
     0.5083,
     0.5096
    ],
    'da3': [
     0.5972,
     0.4454,
     0.5531,
     0.5328
    ],
    'vggt': [
     0.6947,
     0.4619,
     0.579,
     0.5199
    ],
    'omega': [
     0.7212,
     0.4719,
     0.5806,
     0.5334
    ],
    'ours': [
     1.0,
     1.0,
     1.0,
     1.0
    ]
   }
  }
 }
};

/* =========================================================
   The riso pages' images: the paper's renders (render_provenance.md, Dec 15 2026), built into media/paper/ by
   tools/build_paper_images.py. The other mock-ups keep the older images above.
   ========================================================= */
const P = `${M}paper/`;
const PG = (id) => ({ input: `${P}gallery/${id}/input.webp`, points: `${P}gallery/${id}/points.webp`, mesh: `${P}gallery/${id}/mesh.webp` });
// 16-view scenes: also Fig. 3's "Mesh, view 2", the points rendered from that view, and its input photo
const PG2 = (id) => ({ ...PG(id), input2: `${P}gallery/${id}/input2.webp`, points2: `${P}gallery/${id}/points2.webp`, mesh2: `${P}gallery/${id}/mesh2.webp` });

// the scenes gallery: the paper's 12 single-view scenes (Fig. 2), its teaser (3) and the single-view scenes of its
// comparison (2), then its 9 multi-view scenes (Fig. 3, shown from their main view)
export const PAPER_SCENES = {
  robot:       { label: 'Robot',        views: 1,  ...PG('robot') },
  knight1:     { label: 'Forest path',  views: 1,  ...PG('knight1') },
  cat:         { label: 'Neon street',  views: 1,  ...PG('cat') },
  daft:        { label: 'Sofa',         views: 1,  ...PG('daft') },
  forrest:     { label: 'Forrest Gump', views: 1,  ...PG('forrest') },
  hobbit:      { label: 'The Hobbit',   views: 1,  ...PG('hobbit') },
  joker:       { label: 'Joker',        views: 1,  ...PG('joker') },
  ratatouille: { label: 'Ratatouille',  views: 1,  ...PG('ratatouille') },
  shrine:      { label: 'Pavilion',     views: 1,  ...PG('shrine') },
  ignatius_sv: { label: 'Ignatius',     views: 1,  ...PG('ignatius_sv') },
  garden_sv:   { label: 'Garden',       views: 1,  ...PG('garden_sv') },
  wing_sv:     { label: 'Mecha',        views: 1,  ...PG('wing_sv') },
  shrek:       { label: 'Shrek',        views: 1,  ...PG('shrek') },
  abbey:       { label: 'Abbey Road',   views: 1,  ...PG('abbey') },
  knight2:     { label: 'Knight',       views: 1,  ...PG('knight2') },
  totoro:      { label: 'Figurine',     views: 1,  ...PG('totoro') },
  room:        { label: 'Living room',  views: 1,  ...PG('room') },
  garden_mv:   { label: 'Garden',       views: 16, ...PG2('garden_mv') },
  ignatius_mv: { label: 'Ignatius',     views: 16, ...PG2('ignatius_mv') },
  truck_mv:    { label: 'Truck',        views: 16, ...PG2('truck_mv') },
  indoor_mv:   { label: 'DL3DV indoor', views: 16, ...PG2('indoor_mv') },
  city_mv:     { label: 'City',         views: 16, ...PG2('city_mv') },
  aerial_mv:   { label: 'DL3DV aerial', views: 16, ...PG2('aerial_mv') },
  woody_mv:    { label: 'Toy',          views: 16, ...PG2('woody_mv') },
  wing_mv:     { label: 'Mecha',        views: 16, ...PG2('wing_mv') },
  rf_mv:       { label: 'Mecha II',     views: 16, ...PG2('rf_mv') },
};
export const PAPER_ORDER = Object.keys(PAPER_SCENES);

// the 3D viewers (points, meshes): the picked runs of the same scenes (outputs/meshes/webpage_assets), built by
// tools/build_3d_assets.py into media/paper/clouds (240K points for phones, all of them for large screens) and
// media/paper/meshes (single view: culled to the input camera's frustum with a margin and to the cloud's far cut)
const FACES = { robot: 448106, knight1: 448638, cat: 501047, daft: 460628, forrest: 384670, hobbit: 629296, joker: 470752, ratatouille: 571986, shrine: 521626, ignatius_sv: 264641, garden_sv: 370731, wing_sv: 505394, shrek: 388329, abbey: 454635, knight2: 439470, totoro: 549719, room: 301869, garden_mv: 693393, ignatius_mv: 678837, truck_mv: 656876, indoor_mv: 718118, city_mv: 713529, aerial_mv: 706625, woody_mv: 723589, wing_mv: 607105, rf_mv: 630934 };
export const SCENES = Object.fromEntries(PAPER_ORDER.map((id) => [id, {
  label: PAPER_SCENES[id].label, views: PAPER_SCENES[id].views, wiggle: null,
  cloud: `${P}clouds/${id}.bin${CV}`, cloudFull: `${P}clouds/${id}_full.bin.gz${CV}`,
  mesh3d: { paper: `${P}meshes/${id}.mesh.gz${MV}` }, meshFaces: { paper: FACES[id] },
}]));

// the 3D sections' input photos: the gallery's; 16-view scenes, view 00 (the camera the 3D viewers open from)
export const PAPER_INPUTS = Object.fromEntries(PAPER_ORDER.map((id) => [id, PAPER_SCENES[id].views === 1 ? PAPER_SCENES[id].input : `${P}inputs/${id}.webp`]));

// tile figures (data-ls-tiles): scenes to pick from, and the tiles of each
export const TILE_FIGS = {
  // the paper's Fig. 7 (extrapolation; Fig. 1 keeps a simpler version): generated from one image, seen from the input
  // view and from where the photo never was
  teaser: {
    // the fifth view: from behind (Shrek, Knight) or, for Abbey Road, from above (the paper's labels, Dec 17)
    scenes: [{ id: 'abbey', label: 'Abbey Road', tiles: [['input', 'Input'], ['points', 'Points'], ['mesh', 'Mesh'],
               ['closeup', 'Close-up'], ['back', 'From above'], ['overview', 'Bird’s-eye view']] },
             { id: 'shrek', label: 'Shrek' },
             { id: 'knight2', label: 'Knight' }],
    // the layout and names of the paper's extrapolation figure (Fig. 7, Dec 16), which the teaser's views moved to
    tiles: [['input', 'Input'], ['points', 'Points'], ['mesh', 'Mesh'],
            ['closeup', 'Close-up'], ['back', 'From behind'], ['overview', 'Bird’s-eye view']],
    file: (id, k) => `${P}teaser/${id}/${k}.webp?v=20261218b`,   // bump when the images are rebuilt
  },
  // Fig. 10: the mesh seen from all around (the background culled, as in the paper)
  turn: {
    scenes: [{ id: 'shrek', label: 'Shrek' }, { id: 'knight2', label: 'Knight' }, { id: 'totoro', label: 'Figurine' },
             { id: 'robot', label: 'Robot' }, { id: 'forrest', label: 'Forrest Gump' }, { id: 'joker', label: 'Joker' }],
    tiles: [['input', 'Input'], ['view1', 'Mesh'], ['view2', 'Orbit 1'],
            ['view3', 'Orbit 2'], ['view4', 'Orbit 3'], ['view5', 'From above']],
    file: (id, k) => `${P}turn/${id}/${k}.webp`,
  },
  // Fig. 9: diversity of the samples, one scene at a time (scene buttons above): the input, then one mesh, with the
  // seed buttons under it (switch.under); the figure's captions follow the scene (data-caption-for)
  diversity: {
    cols: 2,
    scenes: [{ id: 'knight2', label: 'Knight' }, { id: 'cat', label: 'Neon street' }],
    tiles: [['input', 'Input'], ['mesh', 'Mesh']],
    switch: { label: 'Seed', tile: 'mesh', under: true, options: [['seed1', 'Seed 1'], ['seed2', 'Seed 2'], ['seed3', 'Seed 3']] },
    file: (id, k) => `${P}diversity/${id}/${k}.webp`,
  },
  // Fig. 11: against Grog3D, both scenes at once (one row each)
  grog3d: {
    rows: true,
    scenes: [{ id: 'garden', label: 'Garden', tiles: [['reference', 'Reference'], ['grog3d', 'Grog3D, from 4 views'], ['ours', 'Ours, from 1 view']] },
             { id: 'ignatius', label: 'Ignatius', tiles: [['reference', 'Reference'], ['grog3d', 'Grog3D, from 16 views'], ['ours', 'Ours, from 16 views']] }],
    file: (id, k) => `${P}grog3d/${id}/${k}.webp`,
  },
};

/* The mesh viewer's candidate sets (data-mesh-sets): none on the riso pages; the paper's meshes ('paper') only. */
export const MESH_SETS = [{ key: 'paper', label: 'Paper picks' }];

/* Mecha, from one image: the points viewer shows the cloud of the page's earlier version (the slide deck's
   gundam.ply, fovx 74.87; chosen by the authors on Dec 18, it looks better than the picked run's), built as the other
   clouds (240K shuffled points, and all of them Morton-sorted, the farthest 1.5% dropped, the points behind the camera
   kept). The mesh, the renders and the input photo stay those of the picked run. */
/* Knight and Shrek, in the mesh viewer: the authors' cleaned meshes (Dec 18, outputs/meshes/clean; same frame, floaters
   removed), culled as the others by tools/build_3d_assets.py ('clean'). The picked runs' meshes stay in media/paper/meshes. */
Object.assign(SCENES.knight2.mesh3d, { paper: `${P}meshes/knight2_clean.mesh.gz${MV}` }); SCENES.knight2.meshFaces.paper = 436224;
Object.assign(SCENES.shrek.mesh3d, { paper: `${P}meshes/shrek_clean.mesh.gz${MV}` }); SCENES.shrek.meshFaces.paper = 373149;
Object.assign(SCENES.wing_sv, { cloud: `${P}clouds/wing_sv_deck.bin${CV}`, cloudFull: `${P}clouds/wing_sv_deck_full.bin.gz${CV}` });

/* Ignatius, from one image, in the 3D viewers: a new seed (Dec 18, the authors' choice; outputs/meshes/
   garden_ignatius_newseeds, tools/build_3d_assets.py 'newseeds'). The gallery and the comparison keep the paper's renders. */
Object.assign(SCENES.ignatius_sv, { cloud: `${P}clouds/ignatius_sv_seed1.bin${CV}`, cloudFull: `${P}clouds/ignatius_sv_seed1_full.bin.gz${CV}` });
Object.assign(SCENES.ignatius_sv.mesh3d, { paper: `${P}meshes/ignatius_sv_seed1.mesh.gz${MV}` }); SCENES.ignatius_sv.meshFaces.paper = 305864;
