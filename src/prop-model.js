import * as THREE from '../vendor/three.module.min.js';
const {min,max,sin,cos}=Math;
const sides=[-1,1];

// Pack a prototype into one indexed mesh without material groups. Face colours
// give local contrast while instancing can still tint a whole object.
export class Model {
  p = [];
  uv = [];
  rgb = [];
  ix = [];

  point(x, y, z, c, u = 0, v = 0) {
    this.p.push(x, y, z); this.uv.push(u, v);
    this.rgb.push(c.r, c.g, c.b);
    return this.p.length / 3 - 1;
  }

  face(a, b, c, d) { this.ix.push(a, b, c, c, d, a); }

  quad(a, b, c, d, tint, w = 1, h = 1) {
    const i = this.point(...a, tint, 0, 0);
    this.point(...b, tint, w, 0);
    this.point(...c, tint, w, h);
    this.point(...d, tint, 0, h);
    this.face(i, i + 1, i + 2, i + 3);
  }

  box(x, y, z, w, h, d, tint, angle = 0) {
    const corners = [];
    for (const dy of sides) for (const [dx, dz] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
      corners.push([x + (dx * w * cos(angle) - dy * h * sin(angle)) / 2,
        y + (dy * h * cos(angle) + dx * w * sin(angle)) / 2, z + dz * d / 2]);
    }
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.quad(corners[i], corners[j], corners[j + 4], corners[i + 4], tint, i % 2 ? d : w, h);
    }
    this.quad(corners[4], corners[5], corners[6], corners[7], tint, w, d);
    this.quad(corners[0], corners[3], corners[2], corners[1], tint, w, d);
  }

  // Each horizontal ring has [elevation, length, depth, cut corner, X offset].
  loft(rings, tint) {
    let last;
    for (const [y, w, d, r, x = 0] of rings) {
      const l = x - w / 2, h = x + w / 2, z = d / 2;
      const ring = [[l+r,y,z], [h-r,y,z], [h,y,z-r], [h,y,-z+r],
        [h-r,y,-z], [l+r,y,-z], [l,y,-z+r], [l,y,z-r]];
      if (last) {
        for (let i = 0; i < 8; i++) {
          const j = (i + 1) % 8;
          this.quad(last[i], last[j], ring[j], ring[i], tint,
            Math.hypot(ring[i][0] - ring[j][0], ring[i][2] - ring[j][2]), y - last[i][1]);
        }
      }
      if (!last || y === rings[rings.length - 1][0]) {
        const ids = ring.map(p => this.point(...p, tint, p[0], p[2]));
        if (!last) ids.reverse();
        for (let i = 1; i < 7; i++) this.ix.push(ids[0], ids[i], ids[i + 1]);
      }
      last = ring;
    }
  }

  // Cord or folded piping following a seam in the XZ plane.
  seam(points, radius, tint) {
    let prev;
    for (let i = 0; i < points.length; i++) {
      const p = points[i], a = points[max(0, i - 1)], b = points[min(i + 1, points.length - 1)];
      const angle = Math.atan2(b[2] - a[2], b[0] - a[0]);
      const k = radius * sin(angle), m = radius * cos(angle);
      const u = .4 + .02*(i%8);
      const next = this.point(p[0] - k, p[1], p[2] + m, tint,u,.46);
      this.point(p[0], p[1] + radius, p[2], tint,u,.47);
      this.point(p[0] + k, p[1], p[2] - m, tint,u,.48);
      this.point(p[0], p[1] - radius, p[2], tint,u,.49);
      if (i > 0) for (let n = 0; n < 4; n++) {
        const j = (n + 1) % 4;
        this.face(prev + n, next + n, next + j, prev + j);
      }
      prev = next;
    }
  }

  finish() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.rgb, 3));
    g.setIndex(this.ix); g.computeVertexNormals();
    return g;
  }
}
