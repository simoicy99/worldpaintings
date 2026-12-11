import numpy as np
# MakeHuman base-mesh landmarks (dm; +x = the person's left, +z = nose)
MH = {
 'eyeR': (-0.308, 7.284, 1.392), 'eyeL': (0.308, 7.284, 1.392),
 'nose': (0, 6.938, 1.68), 'subnasale': (0, 6.827, 1.603), 'stomion': (0, 6.649, 1.589),
 'mouthR': (-0.282, 6.664, 1.426), 'mouthL': (0.282, 6.664, 1.426),
 'nasion': (0, 7.323, 1.506), 'glabella': (0, 7.466, 1.524),
 'menton': (0, 6.168, 1.378), 'pogonion': (0, 6.388, 1.498),
 'earL': (0.80, 7.17, 0.47), 'earR': (-0.80, 7.17, 0.47),
 'earTopL': (0.80, 7.40, 0.45), 'earLobeL': (0.78, 6.97, 0.52),
 'earTopR': (-0.80, 7.40, 0.45), 'earLobeR': (-0.78, 6.97, 0.52),
}
CENTER = np.array([0.0, 7.33, 0.57])
# the collection being baked (one process per collection): its sheet cells and painted landmarks
from collections_cfg import ACTIVE as COLLECTION
SHEET = COLLECTION['marks']
CELLS = COLLECTION['cells']
