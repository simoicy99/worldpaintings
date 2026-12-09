"""Project source/world landmarks using a perspective camera; no dependencies.

Usage: python3 project-landmarks.py input.json
Input: camera {position, target, fov, aspect, up?}, landmarks
[{name,position:[x,y,z],source:[u,v]}]. fov is vertical degrees.
Output uses top-left normalized image coordinates. This tests composition only.
"""
import json, math, sys

def sub(a,b): return [x-y for x,y in zip(a,b)]
def dot(a,b): return sum(x*y for x,y in zip(a,b))
def cross(a,b): return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
def unit(a):
    length=math.sqrt(dot(a,a))
    if length<1e-10: raise ValueError('Degenerate camera basis')
    return [v/length for v in a]
def project(data):
    c=data['camera']; f=unit(sub(c['target'],c['position']))
    right=unit(cross(f,c.get('up',[0,1,0]))); up=cross(right,f)
    scale=math.tan(math.radians(c['fov'])/2)
    if scale<=0 or c['aspect']<=0: raise ValueError('Invalid field of view or aspect')
    out=[]
    for p in data['landmarks']:
        v=sub(p['position'],c['position']); depth=dot(v,f)
        if depth<=0: raise ValueError('Landmark is behind camera: '+p['name'])
        uv=[.5+dot(v,right)/(2*depth*scale*c['aspect']),.5-dot(v,up)/(2*depth*scale)]
        error=math.dist(uv,p['source'])
        out.append({'name':p['name'],'projected':uv,'source':p['source'],'error':error})
    return out
if __name__=='__main__':
    with open(sys.argv[1]) as stream: data=json.load(stream)
    print(json.dumps(project(data),ensure_ascii=False,indent=2))
