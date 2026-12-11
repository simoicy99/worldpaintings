#!/usr/bin/env python3
"""Bake the painted portrait head packs used by src/atelier/portrait (public/art/portrait/**).

One pack per collection (tools/portrait_bake/collections_cfg.py):
  socrates      public/art/portrait/               socrates, youth, crito, plato    (loadPortraits())
  card-players  public/art/portrait/card-players/  left-player, center-player, right-player, observer
  madame-x      public/art/portrait/madame-x/      gautreau

Inputs:
  --src (default references/figure-reconstruction/makehuman): base.obj, default_weights.mhw, default.mhskel
      MakeHuman base mesh / weights / skeleton, CC0 assets of
      https://github.com/makehumancommunity/makehuman @ a8bc2d54ff0ac92e78ff71431b1023eda42bf482
      (the tracked copy is byte-identical to upstream; see its LICENSE.md)
  --refs (default references/figure-reconstruction): the generated head study sheets, columns front /
      exact left profile (nose to the left) / back, one row per role:
      socrates-heads.webp, card-players-heads.webp, madame-x-head.webp
  public/art/madame-x/original.jpg: Sargent's own painted profile of the sitter, pasted beside her sheet
      as a fourth cell (her right side) and given the authority over that side of the face.
Also writes references/portrait-bake/<collection>-guide.webp: the source exactly as baked (half size) with
every calibrated landmark, cell, chignon and crescent outline drawn on it.

Steps (modules in tools/portrait_bake/):
  extract   cut the anatomical head (cranium, brow, eye sockets + eyeballs, nose, lips, jaw, ears,
            short neck) from the base mesh, keeping its own UV islands
  classify  separate each sheet cell's head from its ground (flood fill from the cell's inner ring),
            soft hair/skin map; Madame X's crescent pin is cut out of the hair (it becomes its own mesh)
  fit       per cell orthographic camera (shared scale, own pitch/yaw/roll) from hand-calibrated
            landmarks (collections_cfg.py), with a bounded landmark warp of the anatomy toward each head
  pipeline  role anatomy (roles.py), hair, chignon, beard or moustache grown as one surface to the painted
            silhouettes (sculpt.py), paint baked once into the surface UV from the views that see each
            point (depth tested, cosine^4 weights, ground never sampled), curl relief, grading toward the
            museum painting's own colours (finish.py), neck cap, export.

Usage:  python3 tools/bake_portrait_assets.py --collection card-players|madame-x|socrates [--out DIR]
The Socrates pack is only rewritten when --collection socrates is given explicitly.
Scratch files go to <system temp>/portrait-bake-work/<collection> (--work), nothing is read from or written
to a machine-specific directory. Needs numpy and Pillow (WebP). A few minutes per collection.
"""
import argparse, hashlib, os, shutil, sys, tempfile, time

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


PAINT = {
    'socrates': 'socrates-heads.webp, a generated painted head study sheet (front / profile / back per role), '
                'graded toward Jacques-Louis David, The Death of Socrates (1787, The Met 31.45, public domain)',
    'card-players': 'card-players-heads.webp, a generated head study sheet after the four men (front / left profile / back), '
                    'graded toward Paul Cezanne, The Card Players (1890-92, The Met 61.101.1, public domain), '
                    'public/art/card-players/original.jpg',
    'madame-x': 'madame-x-head.webp, a generated head study sheet of the sitter (front / left profile / back), with her right '
                'profile painted from John Singer Sargent, Madame X (Madame Pierre Gautreau) (1883-84, The Met 16.53, '
                'public domain), public/art/madame-x/original.jpg, which also sets the colour grade',
}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--collection', required=True, choices=sorted(PAINT))
    ap.add_argument('--src', default=os.path.join(REPO, 'references', 'figure-reconstruction', 'makehuman'),
                    help='directory with base.obj, default_weights.mhw, default.mhskel (default: the tracked CC0 copy)')
    ap.add_argument('--refs', default=os.path.join(REPO, 'references', 'figure-reconstruction'))
    ap.add_argument('--work', default=None, help='scratch directory (default <system temp>/portrait-bake-work/<collection>)')
    ap.add_argument('--out', default=os.path.join(REPO, 'public', 'art', 'portrait'),
                    help='packs root; non-Socrates packs go to a subdirectory named after the collection')
    a = ap.parse_args()
    src = os.path.abspath(a.src); out = os.path.abspath(a.out); refs = os.path.abspath(a.refs)
    work = os.path.abspath(a.work or os.path.join(tempfile.gettempdir(), 'portrait-bake-work', a.collection))
    os.environ['PORTRAIT_SRC'] = src; os.environ['PORTRAIT_REFS'] = refs; os.environ['PORTRAIT_COLLECTION'] = a.collection
    sys.path.insert(0, os.path.join(HERE, 'portrait_bake'))
    import collections_cfg  # noqa: E402  (after the environment is set)
    cfg = collections_cfg.ACTIVE
    need = [os.path.join(src, f) for f in ('base.obj', 'default_weights.mhw')] + [os.path.join(refs, cfg['sheet'])]
    if cfg.get('extra'): need.append(os.path.join(REPO, cfg['extra']['file']))
    for f in need:
        if not os.path.exists(f): sys.exit(f'missing input {f}')
    os.makedirs(work, exist_ok=True)
    os.chdir(work)
    import extract, classify, fit, pipeline  # noqa: E402
    t = time.time()
    extract.main(); print(f'extract {time.time() - t:.0f}s')
    classify.main(); print(f'classify {time.time() - t:.0f}s')
    fit.main(); print(f'fit {time.time() - t:.0f}s')
    inputs = {os.path.basename(f) if not f.startswith(REPO) else os.path.relpath(f, REPO): sha256(f)
              for f in need + [os.path.join(src, 'default.mhskel')] if os.path.exists(f)}
    provenance = {
        'collection': a.collection,
        'geometry': 'MakeHuman base mesh head (body group above the neck cut + helper eyes), CC0 asset; '
                    'https://github.com/makehumancommunity/makehuman commit a8bc2d54ff0ac92e78ff71431b1023eda42bf482',
        'paint': PAINT[a.collection],
        'tool': f'tools/bake_portrait_assets.py --collection {a.collection}',
        'inputs_sha256': inputs,
    }
    pipeline.main(out, provenance); print(f'done {time.time() - t:.0f}s -> {out}')
    if a.collection != 'socrates':
        # the calibration guide (source as baked + landmarks + chignon/crescent outlines) kept beside the sheets
        gdir = os.path.join(REPO, 'references', 'portrait-bake'); os.makedirs(gdir, exist_ok=True)
        shutil.copyfile(os.path.join(work, 'guide.webp'), os.path.join(gdir, f'{a.collection}-guide.webp'))


if __name__ == '__main__':
    main()
