import{A as e,Lt as t,ar as n,j as r,qt as i,ro as a,ta as o}from"./three.core-DYovrwfO.js";import{n as s}from"./image-world-CIQJAHSY.js";var c=1.6,l=Math.PI*2,u=C(`#c99b7c`),d=C(`#6b4a2e`),f=C(`#7a5b3c`),p=C(`#b8905c`),m=.1,h=.08,g=.52,_={skirt:1.7,trousers:1.7,stoop:1.6,sit:1.34,row:1.34},v=[[.8,.17,.11],[.92,.18,.12],[1.02,.155,.105],[1.12,.16,.105],[1.24,.175,.115],[1.33,.19,.11],[1.37,.178,.1],[1.41,.13,.085],[1.43,.075,.065]],y=[[.74,.085,.07],[.82,.15,.1],[.92,.18,.118],...v.slice(2)];function b(e,t){let n=0;for(;n<e.length-2&&e[n+1][0]<t;)n+=1;let r=e[n],i=e[n+1],a=w((t-r[0])/(i[0]-r[0]),0,1);return[r[1]+(i[1]-r[1])*a,r[2]+(i[2]-r[2])*a]}var x=`
attribute vec3 aColor;
attribute float aSrc;
attribute float aAlpha;
varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vPos;
varying float vSrc;
varying float vAlpha;
void main() {
  vColor = aColor;
  vNormal = normal;
  vPos = position;
  vSrc = aSrc;
  vAlpha = aAlpha;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`,S=`
uniform sampler2D uPlate;
uniform vec3 uEye;
uniform vec3 uFwd;
uniform vec3 uUp;
uniform vec3 uRight;
uniform float uTan;
uniform float uTanAspect;
uniform vec3 uLight;
uniform float uAmbient;
varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vPos;
varying float vSrc;
varying float vAlpha;

vec3 srgbToLinear(vec3 c) {
  return c * c * (c * (c * 0.305306 + 0.682171) + 0.012523);
}

float hash3(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

// Value noise over eight hashed corners. Each call is one cheap tap.
float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(hash3(i), hash3(i + vec3(1.0, 0.0, 0.0)), f.x),
                mix(hash3(i + vec3(0.0, 1.0, 0.0)), hash3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y);
  float b = mix(mix(hash3(i + vec3(0.0, 0.0, 1.0)), hash3(i + vec3(1.0, 0.0, 1.0)), f.x),
                mix(hash3(i + vec3(0.0, 1.0, 1.0)), hash3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y);
  return mix(a, b, f.z);
}

void main() {
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  vec3 view = normalize(cameraPosition - vPos);

  // Projection from the opening camera. Picture rows run down, so v is flipped.
  vec3 d = vPos - uEye;
  float depth = dot(d, uFwd);
  float k = max(depth, 1e-3);
  vec2 img = vec2(dot(d, uRight) / k / uTanAspect, dot(d, uUp) / k / uTan);
  vec2 uv = vec2(0.5 + 0.5 * img.x, 0.5 - 0.5 * img.y);
  float inside = step(0.0, depth) * step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  vec3 photo = texture2D(uPlate, clamp(uv, 0.0, 1.0)).rgb;

  // Walker distance from the opening spot, height included. The photo is exact at
  // home and gone by 0.85 m, so a step or jump away never carries it onto the body.
  float dist = distance(cameraPosition, uEye);
  float fade = 1.0 - smoothstep(0.0, 0.85, dist);
  float atHome = 1.0 - smoothstep(0.0, 0.02, dist);
  // Away from home, only surfaces that face the opening camera keep the picture.
  float front = smoothstep(0.15, 0.6, dot(n, normalize(uEye - vPos)));
  float gate = mix(vSrc * front, 1.0, atHome);
  float w = inside * fade * gate;

  // Modelled look. The palette is sRGB, so it is shaded in linear light.
  vec3 base = srgbToLinear(vColor);
  float ndl = max(dot(n, uLight), 0.0);
  float lit = uAmbient + (1.0 - uAmbient) * ndl;
  float shade = 1.0 - smoothstep(0.0, 0.7, lit);
  vec3 col = base * mix(vec3(1.0), vec3(0.74, 0.83, 1.0), shade) * lit;

  // Irregular noise only, so no periodic stripes or ripples. Hue drift, broad pigment
  // pooling, mottling and paper tooth. The tooth shows only where a pixel can resolve it.
  float hue = noise3(vPos * 1.7 + 11.0);
  float fold = noise3(vec3(vPos.x * 3.1, vPos.y * 2.3, vPos.z * 3.1));
  float pool = noise3(vPos * 3.4 + 7.0);
  float mottle = noise3(vPos * 13.0 + 23.0);
  float tooth = noise3(vPos * 52.0 + 5.0);
  float resolve = 1.0 - smoothstep(0.008, 0.02, length(fwidth(vPos)));
  col *= mix(vec3(1.0, 0.97, 0.93), vec3(0.97, 1.0, 1.04), hue);
  col *= 1.0 + (pool - 0.5) * 0.16;
  col *= 1.0 + (mottle - 0.5) * 0.12;
  col *= 1.0 + (tooth - 0.5) * 0.22 * resolve;
  // Pigment settles a touch darker in the folds.
  col *= mix(1.0, 0.9, smoothstep(0.52, 0.8, fold));

  // Pigment sheen on the lit side, warm rim on the edges, cool shade underneath.
  float spec = pow(max(dot(n, normalize(uLight + view)), 0.0), 24.0);
  col += vec3(1.0, 0.9, 0.74) * spec * 0.07 * (0.6 + 0.8 * fold);
  float rim = pow(1.0 - max(dot(n, view), 0.0), 3.0);
  col += vec3(1.0, 0.56, 0.3) * rim * 0.12;

  vec3 outc = mix(max(col, 0.0), photo, w);
  gl_FragColor = vec4(outc, vAlpha);
  #include <colorspace_fragment>
}`;function C(e){let t=parseInt(e.slice(1),16);return[(t>>16&255)/255,(t>>8&255)/255,(t&255)/255]}function w(e,t,n){return Math.min(n,Math.max(t,e))}function T(e,t,n){let r=w((n-e)/(t-e),0,1);return r*r*(3-2*r)}function E(e,t){return[e[0]-t[0],e[1]-t[1],e[2]-t[2]]}function D(e,t,n){return[e[0]+(t[0]-e[0])*n,e[1]+(t[1]-e[1])*n,e[2]+(t[2]-e[2])*n]}function O(e,t){return[e[0]*t,e[1]*t,e[2]*t]}function k(e,t){return[e[1]*t[2]-e[2]*t[1],e[2]*t[0]-e[0]*t[2],e[0]*t[1]-e[1]*t[0]]}function A(e){let t=Math.hypot(e[0],e[1],e[2]);return t>1e-12?[e[0]/t,e[1]/t,e[2]/t]:[0,0,0]}function j(e,t,n){let r=1+.06*Math.sin(3.1*n[0]+1.7*n[1])*Math.cos(2.3*n[2]-.9*n[1])+.03*Math.sin(7.1*n[0]-5.3*n[2]+2),i=w(-t[2]/.1,0,1),a=r*(1-.1*i);return[(e[0]+(.62-e[0])*.16*i)*a,(e[1]+(.46-e[1])*.16*i)*a,(e[2]+(.26-e[2])*.16*i)*a]}var M=e=>()=>e,N=e=>(t,n)=>j(e,t,n);function P(e,t){return[e[3*t],e[3*t+1],e[3*t+2]]}function F(e,t,n,r){let i=[];for(let a=0;a<r;a+=1){let o=l*a/r;i.push([e[0]+t*Math.cos(o),e[1],e[2]+n*Math.sin(o)])}return i}function I(e,t,n,r=Math.PI,i=7){let a=[];for(let o=0;o<=i;o+=1){let s=r*o/i,c=Math.sin(s);a.push(F([e[0],e[1]+t[1]*Math.cos(s),e[2]],t[0]*c,t[2]*c,n))}return a}function L(e,t,n,r=1,i=3){let a=[],o=[];for(let n=0;n<e.length-1;n+=1){let r=e[n],s=e[n+1],c=t[n],l=t[n+1];for(let e=0;e<i;e+=1)a.push(D(r,s,e/i)),o.push(c+(l-c)*(e/i))}let s=e.length-1;a.push(e[s]),o.push(t[s]),a.unshift(a[0]),o.unshift(0),a.push(a[a.length-1]),o.push(0);let c=[],u=null,d=e=>{if(u){let t=u[0]*e[0]+u[1]*e[1]+u[2]*e[2],n=E(u,O(e,t));if(Math.hypot(n[0],n[1],n[2])>1e-6)return A(n)}return A(k(e,Math.abs(e[1])>.9?[1,0,0]:[0,1,0]))};for(let e=0;e<a.length;e+=1){let t=a[Math.max(0,e-1)],i=A(E(a[Math.min(a.length-1,e+1)],t)),s=d(i);u=s;let f=k(i,s),p=a[e],m=o[e],h=[];for(let e=0;e<n;e+=1){let t=l*e/n,i=m*Math.cos(t),a=m*r*Math.sin(t);h.push([p[0]+i*s[0]+a*f[0],p[1]+i*s[1]+a*f[1],p[2]+i*s[2]+a*f[2]])}c.push(h)}return c}function R(e,t){return e.map(e=>e.map(t))}function z(e,t){let n=e===`sit`||e===`row`?.36:0,r=e===`stoop`?.45:0,i=Math.cos(r),a=Math.sin(r);return([e,o,s])=>{let c=o,l=s;if(r){let e=T(.84,1,o),t=o-.9,n=.9+t*i-s*a,r=s*i+t*a;c=o+(n-o)*e,l=s+(r-s)*e}return[e+t*T(.98,1.36,o),c-n,l]}}function B(e,t,n,r=0){let i=[t*.19,1.33,0];return n?[i,[t*.31,1.2,.06],[t*.16,1.42,.14]]:e===`row`?[i,[t*.22,1.13,.2],[t*.1,1,.36]]:e===`stoop`?[i,[t*.23,1.1,.1],[t*.2,.8,.2]]:e!==`trousers`&&e!==`skirt`?[i,[t*.27,1.1,.07],[t*.2,.96,.08]]:t>0?[i,[t*(.23+.012*r),1.1,.03],[t*(.2+.008*r),.93,.1]]:[i,[t*(.21-.012*r),1.09,.05],[t*(.17-.008*r),.95,.16]]}function ee(e,t,n,r){let i=t[1],a=t[2],o=A(E(a,i)),s=(e,t=0,n=0)=>[a[0]+o[0]*e+t,a[1]+o[1]*e,a[2]+o[2]*e+n];e.grid(I(s(.04),[.034,.042,.022],10,Math.PI,5),r),e.grid(I(s(.03,-n*.028,.02),[.011,.026,.011],8,Math.PI,4),r),e.grid(L([s(.05),s(.11)],[.024,.018],8,.8,2),r)}function te(e,t,n){let r=e[0],i=e[1],a=e[2],[o,s,c]=t,l=[],u=[];for(let e=0;e<=n;e+=1){let t=e/n,d=1-t,f=e=>d*d*r[e]+2*d*t*i[e]+t*t*a[e];l.push([f(0),f(1),f(2)]);let p=t<.5?o+(s-o)*(t/.5):s+(c-s)*((t-.5)/.5);u.push(p+.01*Math.exp(-(((t-.5)/.22)**2))+.008*Math.exp(-((t/.18)**2)))}return{path:l,radii:u}}var V=class{xf=e=>e;srcWeight=0;pos=[];col=[];alpha=[];src=[];index=[];vertex(e,t,n){let r=this.xf(e),i=t(e,r);return this.pos.push(r[0],r[1],r[2]),this.col.push(i[0],i[1],i[2]),this.alpha.push(n),this.src.push(this.srcWeight),this.alpha.length-1}grid(e,t,n=()=>1){let r=e[0]?.length??0;if(e.length<2||r<3)return;let i=this.alpha.length;e.forEach((e,r)=>{for(let i of e)this.vertex(i,t,n(r))});for(let t=0;t<e.length-1;t+=1)for(let e=0;e<r;e+=1){let n=(e+1)%r,a=i+t*r+e,o=i+(t+1)*r+e,s=i+(t+1)*r+n,c=i+t*r+n;this.index.push(a,o,s,a,s,c)}}quad(e,t,n=1){let r=this.alpha.length;for(let r of e)this.vertex(r,t,n);this.index.push(r,r+1,r+2,r,r+2,r+3)}geometry(){let n=this.pos,i=new Float32Array(n.length),a=Uint32Array.from(this.index);for(let e=0;e<a.length;e+=3){let t=a[e],r=a[e+1],o=a[e+2],s=k(E(P(n,r),P(n,t)),E(P(n,o),P(n,t)));for(let e of[t,r,o])for(let t=0;t<3;t+=1)i[3*e+t]=i[3*e+t]+s[t]}for(let e=0;e<i.length/3;e+=1){let t=A([i[3*e],i[3*e+1],i[3*e+2]]),n=t[0]===0&&t[1]===0&&t[2]===0;i[3*e]=n?0:t[0],i[3*e+1]=n?1:t[1],i[3*e+2]=n?0:t[2]}let o=new r;return o.setAttribute(`position`,new t(n,3)),o.setAttribute(`normal`,new t(i,3)),o.setAttribute(`aColor`,new t(this.col,3)),o.setAttribute(`aSrc`,new t(this.src,1)),o.setAttribute(`aAlpha`,new t(this.alpha,1)),o.setIndex(new e(a,1)),o}};function H(e,t,n,r){let[i,a,o]=t,[s,c,l]=n,u=[[[i,c,o],[s,c,o],[s,c,l],[i,c,l]],[[i,a,o],[i,a,l],[s,a,l],[s,a,o]],[[i,a,l],[s,a,l],[s,c,l],[i,c,l]],[[i,a,o],[i,c,o],[s,c,o],[s,a,o]],[[s,a,o],[s,c,o],[s,c,l],[s,a,l]],[[i,a,o],[i,a,l],[i,c,l],[i,c,o]]];for(let t of u)e.quad(t,r)}function U(e,t,n,r,i,a=1,o=.004){let s=[];for(let e of[0,.55,1]){let a=[];for(let s=0;s<18;s+=1){let c=l*s/18,u=1+.08*Math.sin(2*c+i)+.05*Math.cos(3*c-i),d=1-.18*Math.max(0,Math.sin(c));a.push([t[0]+n*e*u*Math.cos(c),o,t[1]+r*e*u*d*Math.sin(c)])}s.push(a)}let c=[.42,.22,0];e.grid(s,M([.06,.05,.04]),e=>(c[e]??0)*a)}function W(e){return e===`trousers`?{len:.95,beam:.42,across:!0,hull:C(`#6d7f62`),stripe:null,rim:C(`#d9822f`),top:.4,sheer:.1,keel:-.01,lift:.14,flat:.6,strake:!0,pool:.2}:e===`sit`?{len:1.1,beam:.52,across:!1,hull:C(`#b9782f`),stripe:null,rim:C(`#5a3a1e`),top:g,sheer:.05,keel:0,lift:.05,flat:.5,strake:!1,pool:.2}:{len:1.15,beam:.5,across:!1,hull:C(`#dcc38c`),stripe:C(`#b08f55`),rim:d,top:g,sheer:.05,keel:0,lift:.05,flat:1,strake:!1,pool:0}}function G(e,t){let n=t/e.len;return n<0?e.beam*Math.sqrt(Math.max(0,1-n*n)):e.beam*(1-.2*n*n)}function K(e,t){return e.top+e.sheer*(t/e.len)**2}function q(e,t,n,r){let i=Math.cos(r),a=Math.sin(r);return r=>{let o=e.across?r[0]:r[2],s=e.across?r[2]:r[0];return[t+i*o+a*s,r[1],n-a*o+i*s]}}function J(e,t,n,r,i){let a=e=>Math.PI/2*(e/5),o=e=>Math.sin(a(e))**i,s=e=>n+(r-n)*(1-Math.cos(e)),c=e=>m+(r-t-m)*(1-Math.cos(e)),l=[];for(let t=0;t<=5;t+=1)l.push([-e*o(t),s(a(t))]);for(let n=5;n>=0;--n)l.push([-(e-t)*o(n),c(a(n))]);for(let n=1;n<=5;n+=1)l.push([(e-t)*o(n),c(a(n))]);for(let t=5;t>=1;--t)l.push([e*o(t),s(a(t))]);return l}function ne(e,t){let n=t.len,r=[];for(let e=0;e<=12;e+=1){let i=-n+2*n*e/12,a=G(t,i),o=Math.min(.035,a*.6),s=i/n;r.push(J(a,o,t.keel+t.lift*s*s,K(t,i),t.flat).map(([e,t])=>[i,t,e]))}let i=r[0]?.length??0;r.push(Array.from({length:i},()=>[n,.3,0])),e.grid(r,(e,n)=>{let r=K(t,e[0]);return e[1]>r-.04?j(t.rim,e,n):t.strake&&e[1]>r-.11?j(O(t.hull,.82),e,n):t.stripe&&e[1]>.16&&e[1]<r-.07&&e[1]*11%1<.16?j(t.stripe,e,n):j(t.hull,e,n)});for(let r of[-.62*n,.62*n]){let n=G(t,r)-.04,i=M(O(t.hull,.8));H(e,[r-.02,.09000000000000001,-n],[r+.02,.18,n],i)}if(t.strake){let r=G(t,n)-.03;H(e,[n-.03,t.keel,-r],[n+.01,K(t,n)-.02,r],M(O(t.hull,.9)));let i=n-.32,a=G(t,i)-.04;H(e,[i-.07,.22,-a],[i+.07,.26,a],M(d))}}function re(e,t,n){let r=t.len,i=e=>-r+2*r*e/12,a=(e,r)=>{let a=[];for(let o=0;o<=12;o+=1)a.push(n([i(o),.004,-(G(t,i(o))*e+r)]));for(let o=12;o>=0;--o)a.push(n([i(o),.004,G(t,i(o))*e+r]));return a};e.grid([a(.9,0),a(1.04,0)],M([.06,.05,.04]),e=>e===0?.36:0),t.pool>0&&e.grid([a(1,0),a(1.25,.02)],M([.06,.05,.04]),e=>e===0?t.pool:0);let o=[.45,.22,0];e.grid([a(1.12,.03),a(1.3,.03),a(1.55,.03)],M(C(`#efe6cc`)),e=>o[e]??0)}var Y=1.59,X=.075,Z=.122,ie=.095,Q=.084,ae=Q*1.25,oe=C(`#4a3426`),se=C(`#2e2019`),ce=[[.046,.031],[.031,.039],[.014,.034]],le=[[.046,.006],[.031,.016],[.016,.008]],ue={lady:{h:.115,curl:.014,top:.068},boater:{h:.11,curl:0,top:.082},straw:{h:.115,curl:.008,top:.064}};function $(e,t,n,r,i,a){let o=(e-n)/i,s=(t-r)/a;return Math.exp(-(o*o+s*s))}function de(e,t){return-.007*($(e,t,-.031,.008,.02,.013)+$(e,t,.031,.008,.02,.013))+.004*($(e,t,-.032,.03,.022,.007)+$(e,t,.032,.03,.022,.007))+.006*$(e,t,0,-.005,.008,.03)+.016*$(e,t,0,-.036,.011,.013)+.003*($(e,t,0,-.062,.014,.004)+$(e,t,0,-.075,.012,.004))-.003*$(e,t,0,-.068,.016,.0025)+.003*($(e,t,-.044,-.03,.03,.03)+$(e,t,.044,-.03,.03,.03))}function fe(e,t,n){let r=Math.sin(t),i=Math.cos(t),a=Math.sin(e),o=1-.3*T(.05,-.9,i),s=X*r*Math.cos(e)*o,c=Z*i,l=ie*r*a*o+.014*Math.sqrt(r)*T(-.55,-1,i)*Math.max(0,a);return n&&(l+=T(.02,.07,l)*de(s,c)),[s,Y+c,l]}function pe(e,t){let n=1-e/X*(e/X)-t/Z*(t/Z);return ie*Math.sqrt(Math.max(0,n))+de(e,t)}function me(e){let t=Math.sin(e);return 1.12*Math.max(0,t)+1.62*(1-Math.abs(t))+2.35*Math.max(0,-t)+.05*Math.cos(6*e)+.02*Math.cos(13*e)}function he(e,t){let n=e[1]-Y,r=Math.cos(t),i=Math.sin(t);return[e[0]*r-n*i,Y+e[0]*i+n*r,e[2]]}function ge(e,t,n){let r=[];for(let i=0;i<24;i+=1){let a=l*i/24;r.push([e*Math.cos(a),n(a),t*Math.sin(a)])}return r}function _e(e){let t=e[0],n=e[1]-Y,r=w(e[2]/.07,0,1),i=$(t,n,-.031,.008,.018,.011)+$(t,n,.031,.008,.018,.011),a=$(t,n,-.044,-.03,.03,.028)+$(t,n,.044,-.03,.03,.028),o=$(t,n,-.031,.012,.02,.0025)+$(t,n,.031,.012,.02,.0025),s=$(t,n,-.012,-.047,.006,.005)+$(t,n,.012,-.047,.006,.005),c=D(u,[.9,.56,.5],.3*r*a);return c=D(c,[.62,.42,.32],.22*r*i),c=D(c,[.93,.74,.64],.22*r*$(t,n,0,-.012,.007,.03)),c=D(c,[.93,.74,.64],.2*r*$(t,n,0,-.034,.011,.011)),c=D(c,[.55,.36,.3],.35*r*s),c=D(c,[.7,.4,.36],.6*r*$(t,n,0,-.066,.014,.011)),c=D(c,[.36,.2,.18],.7*r*$(t,n,0,-.068,.012,.0025)),c=D(c,[.3,.18,.14],.5*r*o),O(c,1-.12*T(-.3,-.9,n/Z))}function ve(e,t,n){let r=[];for(let e=0;e<=18;e+=1){let t=[];for(let n=0;n<24;n+=1)t.push(fe(l*n/24,Math.PI*e/18,!0));r.push(t)}e.grid(r,(e,t)=>j(_e(e),e,t));let i=[];for(let e=0;e<=7;e+=1){let t=e/7,n=[];for(let e=0;e<24;e+=1){let r=l*e/24,i=me(r)*t,a=fe(r,i,!1),o=.5+.5*Math.cos(9*r+3*i),s=(.5+.5*Math.cos(14*r))*T(.55,1,t),c=(.012*Math.sin(5*r+2*i)+.008*Math.cos(11*r-3*i))*t,u=1.1+.05*o+.03*s+c;n.push([a[0]*u,Y+(a[1]-Y)*u,a[2]*u])}i.push(n)}e.grid(i,(e,n)=>{let r=.5+.5*Math.sin(9*Math.atan2(e[2],e[0])+30*e[1]),i=.04*Math.sin(3*Math.atan2(e[2],e[0])+9*e[1]);return j(O(t,.8+.3*r+i),e,n)}),n&&e.grid(I([0,1.62,-.09],[.04,.037,.04],10,Math.PI,5),N(t));for(let t of[-1,1]){e.grid(I([t*.079,1.58,-.004],[.011,.025,.017],8,Math.PI,4),N(O(u,.93)));let n=ce.map(([e,n])=>[t*e,Y+n,pe(t*e,n)+.002]);e.grid(L(n,[.0034,.0042,.003],5,.7,2),M(oe));let r=le.map(([e,n])=>[t*e,Y+n,pe(t*e,n)+.0015]);e.grid(L(r,[.0018,.0025,.0016],4,1,2),M(se))}}function ye(e,t,n){let{h:r,curl:i,top:a}=ue[t],o=1.635,s=e=>Q+(a-Q)*T(0,.9,e),c=e=>o-i*Math.sin(e),l=t===`boater`?.22:t===`lady`?.2:.18,u=(l+Q)/2,d=(l+ae)/2,f=(e,t,n)=>ge(e,t,n);e.grid([f(l,l,c),f(u,d,e=>o+.5*(c(e)-o)+.001),f(Q,ae,()=>o)],N(n));let p=e=>ge(s(e),s(e)*1.25,()=>o+r*e);e.grid([p(0),p(.2)],N(O(n,.55))),e.grid([p(.2),p(.4),p(.6),p(.8),p(1),ge(0,0,()=>o+r)],N(n))}function be(e,t,n,r,i=.03,a=0){let o=C(t.coat),s=C(t.hem),c=C(t.hair),m=t.hat?C(t.hat):null,h=O(o,.72),g=O(s,.7),_=t.style===`skirt`,x=t.style===`sit`||t.style===`row`,S=(e,t)=>j(O(e[2]<0&&Math.abs(e[0])<.012?O(o,.8):o,1+.03*Math.sin(4.1*e[0]+5.3*e[1]+3*a)),e,t),E=N(u);if(_){let t=b(v,1.03),n=[t[0]+.006,t[1]+.006],r=e=>{let t=e**1.35;return[n[0]+.26*t,n[1]+.22*t]},i=(e,t)=>{let n=1.03-.94*e,[i,a]=r(e),o=1+(.05+.03*e)*(Math.abs(Math.sin(4.5*t+.85*e))-.6),s=Math.max(0,-Math.sin(t)),c=o*(1+.08*Math.exp(-(((n-.64)/.17)**2))*s*s);return[i*c*Math.cos(t),n,a*c*Math.sin(t)]},a=(e,t)=>Array.from({length:28},(n,r)=>{let a=i(e,l*r/28);return[a[0]*t,a[1],a[2]*t]}),o=[];for(let e=0;e<=14;e+=1)o.push(a(e/14,1));e.grid(o,(e,t)=>{let n=w((1.03-e[1])/.94,0,1),[i,a]=r(n),o=Math.atan2(e[2]/a,e[0]/i),c=.86+.14*Math.abs(Math.sin(4.5*o+.85*n));return j(O(D(g,s,T(.1,.14,e[1])),c),e,t)});let c=D(s,[.93,.86,.66],.5);for(let t of[Math.PI/2,-Math.PI/2,-Math.PI/2+.55,-Math.PI/2-.55]){let n=(e,n)=>{let r=i(e,t+n);return[r[0]*1.012,r[1],r[2]*1.012]};for(let t=0;t<14;t+=1)e.quad([n(t/14,-.022),n(t/14,.022),n((t+1)/14,.022),n((t+1)/14,-.022)],N(c))}e.grid([a(.95,1.01),a(1,1.014)],N(g))}for(let t of[-1,1]){if(!_){let n=x?[[t*.1,.53,0],[t*.1,.5,.4],[t*.1,.1,.44]]:[[t*.1,.92,0],[t*.11,.5,.01],[t*.1,.09,.02]];e.grid(L(n,x?[.1,.085,.065]:[.11,.085,.062],10,.9),N(s)),x||e.grid(L([[t*.1,.085,.02],[t*.1,.16,.02]],[.07,.07],10,.9),N(g))}let n=x?.5:.05;e.grid(I([t*.1,.07,n],[.066,.07,.12],10,Math.PI,5),(e,t)=>j(e[1]<.03?O(s,.2):O(s,.5),e,t)),H(e,[t*.1-.042,0,n-.1],[t*.1+.042,.04,n-.05],M(O(s,.2)))}if(x){let n=t.boat?e=>O(p,Math.floor(e[2]*14)%2==0?1:.84):M(f);H(e,[-.36,.36,-.15],[.36,.4,.18],n),H(e,[-.36,0,-.15],[-.31,.36,.18],n),H(e,[.31,0,-.15],[.36,.36,.18],n)}let k=t.style===`trousers`,A=(e,t)=>j(D(s,o,T(.9,.99,e[1])),e,t),P=k?y:v,z=[F([0,P[0][0]-.02,0],0,0,14)];for(let e=0;e<P.length-1;e+=1){let t=P[e],n=P[e+1];for(let e=0;e<4;e+=1){let r=e/4;z.push(F([0,t[0]+(n[0]-t[0])*r,0],t[1]+(n[1]-t[1])*r,t[2]+(n[2]-t[2])*r,14))}}let V=P[P.length-1];z.push(F([0,V[0],0],V[1],V[2],14));let U=z.filter(e=>e[0][1]<.98).length,W=R(z,n),G=e.srcWeight;e.srcWeight=k?0:G,e.grid(W.slice(0,U+1),k?A:S),e.srcWeight=G,e.grid(W.slice(U),S);let K=[.985,.995,1.02,1.045].map((e,t)=>{let[n,r]=b(P,e),i=t===0?-.004:.008;return F([0,e,0],n+i,r+i,14)});e.grid(R(K,n),N(h));let q=[{y:1.37,grow:.004},{y:1.41,grow:.02},{y:1.45,grow:.01}].map(({y:e,grow:t})=>{let[n,r]=b(P,e);return F([0,e,0],n+t,r+t,14)});e.grid(R(q,n),N(h));let J=D(o,h,.55),ne=t.style===`trousers`||t.style===`skirt`;for(let i of[-1,1]){let o=B(t.style,i,i===r,a).map(n),s=1+.03*a*i,c=te(o,[.066*s,.056*s,.052*s],10);e.grid(L(c.path,c.radii,10,1,1),S);let l=c.radii.slice(8).map((e,t)=>e+.006+.003*t);e.grid(L(c.path.slice(8),l,10,1,1),N(J)),e.grid(I(n([i*.178,1.32,0]),[.07,.068,.07],10,Math.PI,6),S),ne&&i!==r?ee(e,o,i,E):e.grid(I(o[2],[.03,.05,.026],8,Math.PI,4),E)}e.grid(L([n([0,1.36,0]),n([0,1.52,0])],[.05,.05],10),E);let re=-.8*(t.rear?-1:1)*w(t.lean??0,-.4,.4),Y=e.xf;if(e.xf=e=>Y(n(he(e,re))),ve(e,c,!m&&_),m&&ye(e,_?`lady`:t.style===`stoop`||t.style===`sit`?`straw`:`boater`,m),e.xf=Y,t.style===`row`)for(let t of[-1,1]){let r=n(B(`row`,t,!1)[2]),a=[+t,i,.2];e.grid(L([r,[t*.55,.32,.3],a],[.013,.012,.012],6,1,3),M(d)),e.grid(I([t*1.04,i,.2],[.1,.012,.04],8,Math.PI,4),N(h))}}function xe(e,t,r,u){let{view:f}=e,p=e.light.dir,m=new V,g=new V,v=[];for(let e of t){let[t,n,r,i]=e.box,a=(t+r)/2,o=(n+i)/2,y=e.boat?W(e.style):null,b=y?h:0,x=s(f,a,i,[0,0,0]),S=w(-(c-b)/Math.min(x[1],-.001),.5,40),T=S*x[0],E=S*x[2],D=Math.hypot(T,E),k=(e,t)=>{let n=s(f,e,t,[0,0,0]),r=D/Math.max(1e-6,Math.hypot(n[0],n[2]));return[r*n[0],c+r*n[1],r*n[2]]},A=w(k(a,n)[1]-b,.5,2.6),j=k(t,o),N=k(r,o),P=w(Math.hypot(N[0]-j[0],N[2]-j[2]),.1,2),F=A/_[e.style],I=w(P/(e.style===`skirt`?.7:.44),.75*F,1.3*F),R=e.rear?Math.PI:0,ee=Math.cos(R),te=Math.sin(R),V=e=>{let t=e[0]*I,n=e[2]*I;return[T+ee*t+te*n,e[1]*F+b,E-te*t+ee*n]},H=(e.rear?-1:1)*w(e.lean??0,-.4,.4)*P/I,G=z(e.style,H),K=0,J=null;if(e.parasol){let[t,n,r,i]=e.parasol,a=s(f,t,n,[0,0,0]),o=D/Math.max(1e-6,Math.hypot(a[0],a[2])),l=[o*a[0],w(c+o*a[1],A,3),o*a[2]];J={centre:l,radius:r*2*f.tan*f.aspect*o,colour:C(i)},K=(l[0]-T>=0?1:-1)*(e.rear?-1:1)}let Y=T*7.3+E*3.1,X=Math.sin(Y);m.srcWeight=+!e.rear,y&&(m.xf=q(y,T,E,R),ne(m,y)),m.xf=V;let Z=J?V(G(B(e.style,K,!0)[2])):null;if(be(m,e,G,K,y?(.02-b)/F:.03,X),J&&Z){let{centre:e,radius:t,colour:n}=J,r=[e[0],e[1]+.34*t,e[2]];m.xf=e=>e,m.srcWeight=0;let i=[];for(let n=0;n<=5;n+=1){let r=Math.PI/2*(n/5),a=Math.cos(r),o=[];for(let n=0;n<16;n+=1){let i=l*n/16,s=1+.04*Math.abs(Math.cos(4*i));o.push([e[0]+t*a*s*Math.cos(i),e[1]+.34*t*Math.sin(r),e[2]+t*a*s*Math.sin(i)])}i.push(o)}m.grid(i,t=>O(n,.84+.16*Math.abs(Math.cos(4*Math.atan2(t[2]-e[2],t[0]-e[0]))))),m.grid(L([Z,r],[.014,.012],6,1,3),M(d)),m.xf=V}if(g.xf=e=>e,y)re(g,y,q(y,T,E,R));else{let t=w(P*.55,.16,.55),n=e.style===`skirt`,r=e.style===`sit`||e.style===`row`,i=n?0:.05;if(U(g,[T-p[0]*i,E-p[2]*i],t,t*.8+.04,Y,.8,.002),!n){let e=r?.5:.05;for(let t of[-1,1]){let[n,,r]=V([t*.1,0,e]);U(g,[n,r],.08*I,.14*I,Y+t,.55,.005)}}if(e.style===`sit`){let[e,,t]=V([0,0,.02]);U(g,[e,t],.42*I,.2*I,Y*.5,.18,.003)}}if(u(T,E,w(P*.5+.12,.25,.8)),y){let e=q(y,T,E,R);for(let t of[-y.len+.15,y.len-.15]){let n=e([t,0,0]);Math.hypot(n[0],n[2])>1.5&&u(n[0],n[2],.22)}}v.push([T,b+A*2/3,E])}let y={uPlate:{value:r},uEye:{value:new a(0,c,0)},uFwd:{value:new a(0,Math.sin(f.pitch),-Math.cos(f.pitch))},uUp:{value:new a(0,Math.cos(f.pitch),Math.sin(f.pitch))},uRight:{value:new a(1,0,0)},uTan:{value:f.tan},uTanAspect:{value:f.tan*f.aspect},uLight:{value:new a(p[0],p[1],p[2])},uAmbient:{value:w(e.light.ambient,.25,.9)}},b=new o({uniforms:y,vertexShader:x,fragmentShader:S,side:2}),T=new o({uniforms:y,vertexShader:x,fragmentShader:S,side:2,transparent:!0,depthWrite:!1}),E=new i;return E.add(new n(m.geometry(),b)),E.add(new n(g.geometry(),T)),{group:E,dispose(){b.dispose(),T.dispose()},targets:v}}export{xe as buildStudyPeople};