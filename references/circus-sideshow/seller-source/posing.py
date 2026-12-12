import numpy as np, warnings
warnings.filterwarnings('ignore')
from mh import *

def unit(v): v = np.asarray(v, float); return v / np.linalg.norm(v)

def between(a, b):
    a, b = unit(a), unit(b); c = np.cross(a, b); s = np.linalg.norm(c); d = np.dot(a, b)
    if s < 1e-9: return np.eye(3)
    return rot(c, np.arctan2(s, d))

class Poser:
    def __init__(self, bones):
        self.b = bones; self.R = {}
    def cum(self, name):
        M = np.eye(3); n = name; chain = []
        while n: chain.append(n); n = self.b[n]['parent']
        for c in reversed(chain): M = M @ self.R.get(c, np.eye(3))
        return M
    def parentcum(self, name):
        p = self.b[name]['parent']; return self.cum(p) if p else np.eye(3)
    def set(self, name, R):
        self.R[name] = R
    def aim(self, name, desired, twist=0.0, to=None):
        """rotate bone so its rest head->tail (or head->joint `to`) points along desired (posed world); twist about it"""
        b = self.b[name]
        r = (to if to is not None else b['tail']) - b['head']
        Pc = self.parentcum(name)
        local = Pc.T @ unit(desired)
        R = between(r, local)
        if twist: R = rot(local, twist) @ R
        self.R[name] = R
    def rel(self, name, axis_rest, ang):
        """extra rotation about an axis given in the bone's posed frame (expressed in rest axes of the bone)"""
        self.R[name] = rot(axis_rest, ang) @ self.R.get(name, np.eye(3))
    def posed_pt(self, name, p):
        """posed position of a rest point rigidly attached to bone"""
        # accumulate translations: T = P @ M
        n = name; chain = []
        while n: chain.append(n); n = self.b[n]['parent']
        M = np.eye(4)
        for c in reversed(chain):
            r = self.R.get(c)
            if r is None: continue
            h = self.b[c]['head']; X = np.eye(4); X[:3, :3] = r; X[:3, 3] = h - r @ h
            M = M @ X
        return (M @ np.r_[p, 1])[:3]
