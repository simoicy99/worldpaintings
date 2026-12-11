"""Per-collection inputs: source sheet, cell layout, hand-calibrated landmarks, sculpt and pack options.

One bake process handles one collection (env PORTRAIT_COLLECTION, default 'socrates'). Landmarks are
sheet pixels (x, y[, weight]) read on gridded zooms of the sheet; keys name MakeHuman landmarks in
marks.MH. Views: front, side (exact profile, nose to the LEFT = the sitter's left side), back, and
optionally rside (the sitter's right side, nose to the right: Madame X's museum profile).
"""
import os

REFS = os.environ.get('PORTRAIT_REFS', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'references', 'figure-reconstruction'))

# Hand-calibrated painted landmarks on head-sheet.png (pixel x, y, weight), read at 3x zoom.
SOCRATES_MARKS = {
 'socrates': {
  'front': {'eyeR': (240, 108.3), 'eyeL': (295, 109), 'nose': (268.3, 134), 'mouthR': (250, 171.7), 'mouthL': (280, 171.7), 'stomion': (265, 172), 'menton': (266, 203, .3)},
  'side': {'eyeL': (653.3, 108.3), 'nose': (616.7, 138.3), 'subnasale': (633, 146.7), 'glabella': (626.7, 96.7), 'nasion': (628, 106.7), 'earL': (735, 133), 'earTopL': (735, 110), 'earLobeL': (738, 155)},
  'back': {},
 },
 'youth': {
  'front': {'eyeR': (226.7, 413.3), 'eyeL': (286.7, 413.3), 'nose': (255, 443.3), 'mouthR': (238.3, 468.3), 'mouthL': (273.3, 468.3), 'stomion': (255, 468.3), 'menton': (255, 496.7)},
  'side': {'eyeL': (646.7, 410), 'nose': (631.7, 450), 'subnasale': (651.7, 456.7), 'glabella': (630, 398.3), 'stomion': (657, 473, .5), 'pogonion': (678.3, 500), 'menton': (690, 503.3, .6), 'earL': (727, 398), 'earTopL': (727, 370), 'earLobeL': (732, 427)},
  'back': {'earL': (1123, 417, .5), 'earR': (1280, 410, .5)},
 },
 'crito': {
  'front': {'eyeR': (235, 628.7), 'eyeL': (288.3, 628), 'nose': (261.7, 653), 'mouthR': (246.7, 684.7), 'mouthL': (276.7, 684.7), 'stomion': (261.7, 684.7), 'menton': (262, 718, .3)},
  'side': {'eyeL': (655, 626.3), 'nose': (616, 646.3), 'subnasale': (626.7, 656.3), 'glabella': (651.7, 606.3), 'nasion': (648.3, 616.3), 'stomion': (621.7, 684.7, .4), 'earL': (713, 675), 'earTopL': (712, 650), 'earLobeL': (716, 698)},
  'back': {'earL': (1110, 678, .5), 'earR': (1292, 675, .3)},
 },
 'plato': {
  'front': {'eyeR': (228.3, 956.3), 'eyeL': (283.3, 956.3), 'nose': (256.7, 989.7), 'mouthR': (240, 1009.7), 'mouthL': (273.3, 1009.7), 'stomion': (256.7, 1009.7), 'menton': (256.7, 1038, .3)},
  'side': {'eyeL': (636.7, 943), 'nose': (616.7, 988), 'subnasale': (631.7, 994.7), 'glabella': (618.3, 933), 'earL': (721.7, 941), 'earTopL': (720, 901), 'earLobeL': (724, 971)},
  'back': {'earL': (1103, 921, .5), 'earR': (1277, 941, .5)},
 },
}
SOCRATES_CELLS = {'cols': {'front': (140, 370), 'side': (590, 862), 'back': (1080, 1312)},
         'rows': {'socrates': (0, 272), 'youth': (270, 541), 'crito': (538, 811), 'plato': (808, 1086)}}


# ---- Cezanne, The Card Players (Met 61.101.1): references/figure-reconstruction/card-players-heads.webp
# 3 x 4 cells of 362 px separated by dark rules; read at 2x zoom.
CARDS_CELLS = {'cols': {'front': (4, 358), 'side': (366, 720), 'back': (728, 1082)},
               'rows': {'left-player': (4, 358), 'center-player': (366, 720), 'right-player': (728, 1082), 'observer': (1090, 1444)}}
CARDS_MARKS = {
 'left-player': {
  'front': {'eyeR': (165, 185), 'eyeL': (240, 185), 'nose': (200, 235), 'mouthR': (175, 270, .6), 'mouthL': (225, 270, .6), 'stomion': (200, 270, .6), 'menton': (200, 325, .3)},
  'side': {'eyeL': (452.5, 187.5), 'nose': (402.5, 227.5), 'subnasale': (422.5, 235), 'glabella': (420, 162.5), 'nasion': (425, 172), 'stomion': (425, 260, .4), 'earL': (577.5, 180), 'earTopL': (577.5, 140), 'earLobeL': (580, 220)},
  'back': {'earL': (795, 185, .5), 'earR': (1010, 185, .5)},
 },
 'center-player': {
  'front': {'eyeR': (150, 557), 'eyeL': (230, 559.5), 'nose': (185, 617), 'mouthR': (160, 639.5), 'mouthL': (220, 639.5), 'stomion': (190, 639.5), 'menton': (190, 692)},
  'side': {'eyeL': (467.5, 554.5), 'nose': (412.5, 597), 'subnasale': (435, 612), 'glabella': (430, 527), 'stomion': (450, 634.5, .6), 'pogonion': (465, 674.5, .6), 'menton': (487.5, 689.5, .6), 'earL': (595, 552), 'earTopL': (595, 509.5), 'earLobeL': (597, 589.5)},
  'back': {'earL': (795, 552, .5), 'earR': (1012.5, 552, .5)},
 },
 'right-player': {
  'front': {'eyeR': (150, 921.5), 'eyeL': (230, 921.5), 'nose': (187.5, 969), 'mouthR': (155, 1006.5, .6), 'mouthL': (220, 1006.5, .6), 'stomion': (187.5, 1006.5, .6), 'menton': (187.5, 1054, .6)},
  'side': {'eyeL': (435, 916.5), 'nose': (400, 949), 'subnasale': (425, 959), 'glabella': (417.5, 889), 'stomion': (430, 989, .4), 'pogonion': (460, 1034, .5), 'earL': (570, 914), 'earTopL': (570, 869), 'earLobeL': (573, 956.5)},
  'back': {'earL': (795, 909, .5), 'earR': (1015, 909, .5)},
 },
 'observer': {
  'front': {'eyeR': (165, 1263.5), 'eyeL': (245, 1258.5), 'nose': (210, 1311), 'mouthR': (180, 1346, .6), 'mouthL': (250, 1346, .6), 'stomion': (215, 1346, .6), 'menton': (210, 1406, .5)},
  'side': {'eyeL': (460, 1258.5), 'nose': (400, 1306), 'subnasale': (422.5, 1316), 'glabella': (425, 1233.5), 'stomion': (430, 1336, .4), 'pogonion': (452.5, 1386, .4), 'earL': (580, 1266), 'earTopL': (580, 1228.5), 'earLobeL': (583, 1306)},
  'back': {'earL': (795, 1251, .5), 'earR': (1015, 1251, .5)},
 },
}

# ---- Sargent, Madame X (Met 16.53): references/figure-reconstruction/madame-x-head.webp (front, left profile,
# back; 724 px cells) with the museum painting's own right profile pasted beside it as a fourth cell:
# public/art/madame-x/original.jpg crop (340, 170)-(540, 420), scaled 2.8x, placed at (2172, 12).
MX_ORIG = dict(file='public/art/madame-x/original.jpg', box=(340, 170, 540, 420), scale=2.8, at=(2172, 12))
def _o(x, y, w=1.0):
    bx, by = MX_ORIG['box'][:2]; s = MX_ORIG['scale']; ax, ay = MX_ORIG['at']
    return (ax + (x - bx) * s, ay + (y - by) * s, w)
MX_CELLS = {'cols': {'front': (2, 722), 'side': (726, 1446), 'back': (1450, 2170), 'rside': (2172, 2732)},
            'rows': {'gautreau': (0, 724)}}
MX_MARKS = {
 'gautreau': {
  'front': {'eyeR': (300, 347.5), 'eyeL': (437.5, 347.5), 'nose': (370, 437), 'mouthR': (325, 502.5), 'mouthL': (422.5, 502.5), 'stomion': (372.5, 502.5), 'menton': (372.5, 612.5), 'glabella': (370, 300, .5), 'earR': (190, 425, .4), 'earL': (535, 425, .4)},
  # the sheet's own midline profile is only advisory: Sargent's (rside) owns her profile line
  'side': {'eyeL': (885, 343), 'nose': (760, 435, .3), 'subnasale': (805, 455, .3), 'glabella': (845, 280, .25), 'nasion': (835, 315, .25), 'stomion': (815, 500, .25), 'pogonion': (815, 580, .3), 'menton': (835, 605, .3), 'earL': (1090, 390), 'earTopL': (1090, 315), 'earLobeL': (1092, 460)},
  'back': {'earL': (1620, 430, .5), 'earR': (2000, 430, .5)},
  # the museum profile: weighted up, it is the authority for her profile line
  'rside': {'eyeR': _o(471, 304, 1.5), 'nose': _o(501, 330, 2.0), 'glabella': _o(480, 290, 1.2), 'nasion': _o(481, 300, 1.2), 'subnasale': _o(487, 338, 1.2), 'stomion': _o(481, 353, 1.2), 'pogonion': _o(480, 377.5, 1.5), 'menton': _o(470, 385, .8), 'earR': _o(407, 310, 1.2), 'earTopR': _o(406, 288), 'earLobeR': _o(410, 334)},
 },
}

COLLECTIONS = {
 'socrates': dict(sheet='socrates-heads.webp', cells=SOCRATES_CELLS, marks=SOCRATES_MARKS, out='',
                  bearded={'socrates', 'crito', 'plato'}, beard_seed={'socrates', 'crito', 'plato'},
                  hair_seed_frac=0.5, neck_seed=True, hair_max=0.65, crown='top',
                  # as first baked: one flat gray ground, flooded from the sheet border
                  ground=(95, 92, 93), flood='border'),
 'card-players': dict(sheet='card-players-heads.webp', cells=CARDS_CELLS, marks=CARDS_MARKS, out='card-players',
                      bearded={'left-player', 'right-player', 'observer'}, beard_seed={'left-player'},
                      moustache_only={'right-player', 'observer'}, beard_max={'left-player': 0.4, 'right-player': 0.14, 'observer': 0.12},
                      hatBand=0.3, cheek_seed=True, crown_fill=0.03,
                      hair_seed_frac=0.33, neck_seed=False, hair_max=0.5, crown='top'),
 'madame-x': dict(sheet='madame-x-head.webp', cells=MX_CELLS, marks=MX_MARKS, out='madame-x', extra=MX_ORIG,
                  bearded=set(), beard_seed=set(), hair_seed_frac=0.35, neck_seed=True, hair_max=1.6, crown='front', cheek_seed=True, crown_fill=0.03, subdivide=1,
                  # the chignon's painted outline (centre x, y, radius x, y): profile and back
                  bun={'side': (1265, 130, 125, 115), 'back': (1820, 165, 140, 150)},
                  # the jewelled crescent: kept out of the hair silhouette and paint, rebuilt as its own small mesh
                  crescent={'front': (440, 55, 54, 50), 'side': (1142, 46, 34, 42), 'back': (1735, 60, 58, 50)},
                  nape_taper=(6.4, 6.95), hull_all=True, bun_fillet=0.05, coil_relief=0.045, nape_locks=dict(center=(0, 6.85, 0.3), top=7.1, bottom=6.35, slope=0.35, max=0.22),
                  refine=dict(axis=(0, 0.71, -0.70), cone=50, knot=0.035, nape=0.06, scalp=float('inf'), passes=2)),
}
NAME = os.environ.get('PORTRAIT_COLLECTION', 'socrates')
ACTIVE = COLLECTIONS[NAME]
