// People towers: each one is a soft beam, a flat strip that always faces the screen, bright in the middle and fading at the edges.
import { C, KM } from './util.js';
const VS = `in vec2 corner; in vec3 posH; in vec3 posL; in vec2 val; uniform float uTall; uniform float uNear; uniform float uWide; out vec3 vC; out vec4 vP; out float vT; out vec4 vA; out float vW;
vec3 heat(float t){ vec3 c=mix(vec3(.62,.30,.86),vec3(.93,.30,.60),smoothstep(.0,.4,t)); c=mix(c,vec3(1.,.55,.36),smoothstep(.35,.65,t)); return mix(c,vec3(1.,.93,.72),smoothstep(.65,.98,t)); }
void main(){
  vec4 rel=czm_translateRelativeToEye(posH,posL); vec3 up=normalize(posH); float h=val.x*uTall;
  vec4 av=czm_modelViewRelativeToEye*rel, bv=czm_modelViewRelativeToEye*vec4(rel.xyz+up*h,1.); vec4 A=czm_projection*av, B=czm_projection*bv; vec2 res=czm_viewport.zw;
  vT=clamp((log(1.+val.x*12900.)/log(10.)-1.)/3.2,0.,1.); vC=heat(vT); vP=vec4(0.); vA=vec4(0.); vW=1.;
  if(A.w<1.||B.w<1.||val.x<=0.||uTall<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  vec2 a=A.xy/A.w*res*.5, b=B.xy/B.w*res*.5, d=b-a; float len=length(d); d=len>.01?d/len:vec2(0.,1.);
  float k=czm_projection[1][1]*res.y*.5; len=max(len,.5*h*k/A.w); b=a+d*len; // seen from straight above, a beam still leans out so it can be read
  float lo=res.y*mix(.0011,.0024,vT), hi=res.y*mix(.0045,.013,vT), wide=val.y*uWide, ra=clamp(wide*k/A.w,lo,hi), rb=clamp(wide*.45*k/B.w,lo*.6,hi*.45);
  vec2 q=mix(a-d*ra,b+d*rb,corner.y)+vec2(-d.y,d.x)*corner.x*max(ra,rb);
  float z=min(mix(av.z,bv.z,corner.y)+uNear,-1.); vec4 c=czm_projection*vec4(0.,0.,z,1.); // pulled a little toward the eye so the ground does not cut the glow
  vP=vec4((q-a)*c.w,0.,0.); vA=vec4(b-a,ra,rb); vW=c.w; gl_Position=vec4(q/res*2.*c.w,c.z,c.w);
}`, FS = `in vec3 vC; in vec4 vP; in float vT; in vec4 vA; in float vW;
void main(){
  vec2 p=vP.xy/vW; float l=dot(vA.xy,vA.xy), h=l>.0001?clamp(dot(p,vA.xy)/l,0.,1.):0., d=length(p-vA.xy*h)/mix(vA.z,vA.w,h);
  float a=exp(-d*d*3.2)*smoothstep(1.,.75,d); if(a<.01) discard; float core=exp(-d*d*9.); out_FragColor=vec4(mix(vC,vec3(1.,.97,.9),core*.35*(.35+.65*h)),a*mix(.5,.92,vT)*mix(1.,.62,h));
}`;
// what every group of towers shares: height of a full tower, pull toward the eye, both in meters
export const beamLook = { tall: 0, near: 0 };
export class Beams {
  constructor(rows, width) { this.rows = rows; this.width = width; this.val = new Float32Array(rows.length * 2); this.show = true; this.stale = true; }
  set(f) { for (let i = 0; i < this.rows.length; i++) this.val[i * 2] = f(this.rows[i], i); this.stale = true; }
  update(fs) {
    if (!this.show || !fs.passes.render || !this.rows.length || beamLook.tall <= 0) return; if (!this.cmd) this.build(fs.context); if (this.stale) { this.buf.copyFromArrayView(this.val); this.stale = false; } fs.commandList.push(this.cmd);
  }
  build(context) {
    const n = this.rows.length, hi = new Float32Array(n * 3), lo = new Float32Array(n * 3), p = new C.Cartesian3(), e = new C.EncodedCartesian3(), B = C.Buffer, S = C.BufferUsage, F = C.ComponentDatatype.FLOAT;
    this.rows.forEach((r, i) => { C.Cartesian3.fromDegrees(r.lng, r.lat, (r.h || 0) + 5, C.Ellipsoid.WGS84, p); C.EncodedCartesian3.fromCartesian(p, e); hi.set([e.high.x, e.high.y, e.high.z], i * 3); lo.set([e.low.x, e.low.y, e.low.z], i * 3); this.val[i * 2 + 1] = r.city ? 1.9 : 1; });
    const vb = (typedArray, usage = S.STATIC_DRAW) => B.createVertexBuffer({ context, typedArray, usage }); this.buf = vb(this.val, S.DYNAMIC_DRAW);
    this.va = new C.VertexArray({ context, attributes: [{ index: 0, vertexBuffer: vb(new Float32Array([-1, 0, 1, 0, 1, 1, -1, 1])), componentsPerAttribute: 2, componentDatatype: F }, { index: 1, vertexBuffer: vb(hi), componentsPerAttribute: 3, componentDatatype: F, instanceDivisor: 1 }, { index: 2, vertexBuffer: vb(lo), componentsPerAttribute: 3, componentDatatype: F, instanceDivisor: 1 }, { index: 3, vertexBuffer: this.buf, componentsPerAttribute: 2, componentDatatype: F, instanceDivisor: 1 }], indexBuffer: B.createIndexBuffer({ context, typedArray: new Uint16Array([0, 1, 2, 0, 2, 3]), usage: S.STATIC_DRAW, indexDatatype: C.IndexDatatype.UNSIGNED_SHORT }) });
    this.sp = C.ShaderProgram.fromCache({ context, vertexShaderSource: VS, fragmentShaderSource: FS, attributeLocations: { corner: 0, posH: 1, posL: 2, val: 3 } });
    this.cmd = new C.DrawCommand({ owner: this, vertexArray: this.va, shaderProgram: this.sp, primitiveType: C.PrimitiveType.TRIANGLES, count: 6, instanceCount: n, modelMatrix: C.Matrix4.IDENTITY, pass: C.Pass.TRANSLUCENT, cull: false, boundingVolume: new C.BoundingSphere(C.Cartesian3.ZERO, KM * 1300), uniformMap: { uTall: () => beamLook.tall, uNear: () => beamLook.near, uWide: () => this.width }, renderState: C.RenderState.fromCache({ depthTest: { enabled: true }, depthMask: false, blending: C.BlendingState.ALPHA_BLEND }) }); this.stale = true;
  }
  isDestroyed() { return false; }
  destroy() { this.va?.destroy(); this.sp?.destroy(); return C.destroyObject(this); }
}
