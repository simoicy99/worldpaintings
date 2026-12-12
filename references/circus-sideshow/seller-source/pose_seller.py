from posing import *
D = np.radians

def hand_frame(b, s):
    w = b['wrist.' + s]['head']
    tip = (b['finger3-1.' + s]['head'] + b['finger2-1.' + s]['head']) / 2
    along = unit(tip - w)
    across = unit(b['finger5-1.' + s]['head'] - b['finger2-1.' + s]['head'])
    n = unit(np.cross(along, across)) * (1 if s == 'R' else -1)  # palm normal
    across = unit(np.cross(n, along))
    return np.stack([along, across, n], 1), n

def set_hand(P, b, s, along, palm, twist_share=0.5):
    F0, _ = hand_frame(b, s)
    along = unit(along); n = unit(palm - np.dot(palm, along) * along)
    F1 = np.stack([along, unit(np.cross(n, along)), n], 1)
    if np.linalg.det(F0) * np.linalg.det(F1) < 0: F1[:, 1] *= -1
    Rc = F1 @ F0.T  # desired cumulative rotation of the wrist
    # share the roll with the forearm's distal bone so the skin does not wring at the wrist
    Pc = P.parentcum('wrist.' + s)
    Rl = Pc.T @ Rc
    ang = np.arccos(np.clip((np.trace(Rl) - 1) / 2, -1, 1))
    fore = unit(b['wrist.' + s]['head'] - b['lowerarm02.' + s]['head'])
    if ang > 1e-4:
        ax = np.array([Rl[2, 1] - Rl[1, 2], Rl[0, 2] - Rl[2, 0], Rl[1, 0] - Rl[0, 1]]) / (2 * np.sin(ang))
        roll = np.dot(ax, fore) * ang
        P.set('lowerarm02.' + s, P.R.get('lowerarm02.' + s, np.eye(3)) @ rot(fore, roll * twist_share))
    Pc = P.parentcum('wrist.' + s)
    P.set('wrist.' + s, Pc.T @ Rc)

def curl(P, b, s, finger, angles, spread=0.0, extra_axis=None):
    _, n = hand_frame(b, s)
    for k, a in enumerate(angles, 1):
        nm = f'finger{finger}-{k}.{s}'
        d = unit(b[nm]['tail'] - b[nm]['head'])
        ax = extra_axis if extra_axis is not None else unit(np.cross(d, n))
        R = rot(ax, D(a))
        if k == 1 and spread: R = rot(n, D(spread)) @ R
        P.set(nm, R)

def seller_pose(bones):
    P = Poser(bones); b = bones
    for n, a in [('spine04', 4), ('spine03', 7), ('spine02', 7), ('spine01', 3)]:
        P.set(n, rot([1, 0, 0], D(a)))
    P.set('spine02', rot([0, 1, 0], D(-5)) @ P.R['spine02'])
    P.set('neck01', rot([1, 0, 0], D(-15)))
    P.set('neck02', rot([0, 1, 0], D(-9)))
    P.set('head', rot([0, 1, 0], D(-12)) @ rot([0, 0, 1], D(5)) @ rot([1, 0, 0], D(3)))
    # right arm: forearm out across the counter, ticket held between thumb and index
    P.aim('upperarm01.R', [-0.16, -0.72, 0.68], to=b['lowerarm01.R']['head'])
    P.aim('lowerarm01.R', [0.04, 0.10, 1.0], to=b['wrist.R']['head'])
    set_hand(P, b, 'R', [0.12, 0.05, 1.0], [1.0, -0.45, 0.0])
    curl(P, b, 'R', 2, [12, 22, 12])
    curl(P, b, 'R', 3, [45, 60, 40], spread=-4)
    curl(P, b, 'R', 4, [55, 66, 44], spread=-6)
    curl(P, b, 'R', 5, [62, 70, 48], spread=-8)
    # thumb across to meet the index's middle joint
    curl(P, b, 'R', 1, [-6, 14, 12])
    # left arm: forearm lying along the counter, hand flat on it
    P.aim('upperarm01.L', [0.12, -0.94, 0.32], to=b['lowerarm01.L']['head'])
    P.aim('lowerarm01.L', [-0.42, -0.04, 0.9], to=b['wrist.L']['head'])
    set_hand(P, b, 'L', [-0.3, -0.02, 0.95], [0.0, -1.0, 0.0])
    for f, a in [(2, [3, 6, 5]), (3, [5, 8, 6]), (4, [8, 10, 6]), (5, [12, 12, 8])]:
        curl(P, b, 'L', f, a, spread={2: 3, 3: 0, 4: -3, 5: -7}[f])
    curl(P, b, 'L', 1, [0, 8, 6])
    return P
