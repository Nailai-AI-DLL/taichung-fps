// Broadleaf park trees. Geometry, bark and the foliage atlas are generated
// once and shared. The map remains the sole source of positions and scale.
import * as THREE from '../vendor/three.module.min.js';
import { mulberry32 } from './core.js';
import { windGLSL } from './breeze.js';
import { receiveBounce } from './bounce.js';

const TAU = 2 * Math.PI;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const radial = (angle, radius, y) => V(Math.cos(angle) * radius, y, Math.sin(angle) * radius);

function canvasTexture(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Store the inclination, brightness and folded edge of each leaf in RGB.
// This gives the individual blades their own lighting without a second atlas.
function sprays(detailed) {
  const random = mulberry32(3102);
  const atlas = canvasTexture(1024, ctx => {
    function leaf(x, y, angle, length) {
      const w = length * (.136 + random()*.157);
      const l = length * (.71 + random()*.46);
      const sag = (random() - 0.44) * l * 0.65;
      const c = 135 + random() * 104;
      const roll = 32 + random() * 192;
      const fold = 91 + random() * 89;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(l * 0.42, -w, l * 0.65, -w + sag * 0.3, l, sag);
      ctx.bezierCurveTo(l * 0.56, w + sag * 0.3, l * 0.28, w, 0, 0);
      const grad = ctx.createLinearGradient(0, 0, l, sag);
      grad.addColorStop(0, `rgb(${roll},${c*.59},${fold+53})`);
      grad.addColorStop(.54, `rgb(${roll},${c},${fold})`);
      grad.addColorStop(1, `rgb(${roll},${c*.87},${fold-38})`);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(l * 0.5, -w * 0.1, l, sag);
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = `rgba(${roll},255,173,.55)`;
      ctx.stroke();
      ctx.bezierCurveTo(l * 0.56, w + sag * 0.3, l * 0.28, w, 0, 0);
      ctx.fillStyle = `rgba(${255-roll},${c*.89},${fold+58},.52)`;
      ctx.fill();
      ctx.restore();
    }

    for (let i = 0; i < (detailed ? 3 : 4); i++) {
      ctx.save();
      ctx.translate((i % 2) * 512, (i >> 1) * 512);
      ctx.beginPath();
      ctx.rect(5, 5, 502, 502);
      ctx.clip();
      const lean = (random() - 0.5) * 81;
      ctx.strokeStyle = '#804600';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(256, 511);
      ctx.quadraticCurveTo(256, 340, 256 + lean, 112);
      ctx.stroke();
      // Stagger dense young growth, sparse pendant sprays and ascending
      // fans. The fine leaves share a stem so the gaps between shoots stay
      // open even where several sprays overlap in projection.
      const branches = detailed ? [18,14,21][i] : [14,16,12,16][i];
      for (let j = 0; j < branches; j++) {
        const u = (j + random()*.8) / branches, x = 256 + lean * u * u, y = 455 - u * 340;
        const sign = j % 2 ? -1 : 1;
        // Alternate arching lower shoots with ascending fans, breaking the
        // regular pairs along the spine. Open space between sprays survives
        // the foliage alpha test from the street.
        const dx = sign * (78 + random() * (detailed ? 114 : 95)) * (1 - u ** 3.4);
        const rise = (i===2 ? -38 : -18) - random() * 70 + (1 - u) * (detailed && i===1 ? 91 : 48);
        const dy = detailed ? THREE.MathUtils.clamp(rise,27-y,482-y) : rise;
        const angle = Math.atan2(dy, dx);
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + dx * 0.48, y + dy * 0.8, x + dx, y + dy);
        ctx.stroke();
        const count = (detailed ? 11 : 7) + Math.ceil(random() * 5);
        for (let k = 0; k < count; k++) {
          const t = .12+.87*(k + random()) / count;
          const tilt = (k % 2 ? -1 : 1) * (1.26 - t * .59) + (random()-.5) * 1.26;
          const px=x+t*(.96+.04*t)*dx, py=y+t*(1.6-t*.6)*dy;
          const size = detailed ? (i===2 ? 25 : 32) + random()*17 : (i===2 ? 39 : 50) + random()*24;
          // Taper the last blades before the tile border cuts their tips.
          const margin = Math.min(px,py,512-px,512-py)-5;
          leaf(px,py,angle+tilt,detailed ? Math.min(size,.81*margin) : size);
        }
      }
      ctx.restore();
    }
    // The last tile is opaque. The outer shoots have actual blade geometry,
    // so this only needs the vein relief and the brighter ridge of the fold.
    if (detailed) {
      const g = ctx.createLinearGradient(512,0,1024,0);
      g.addColorStop(0,'#4f965a');
      g.addColorStop(.11,'#54b575');
      g.addColorStop(.475,'#74ca95');
      g.addColorStop(.5,'#84eba2');
      g.addColorStop(.525,'#85956a');
      g.addColorStop(.87,'#abb474');
      g.addColorStop(1,'#bf9752');
      ctx.fillStyle = g;
      ctx.fillRect(543,543,450,450);
      // Draw secondary veins with a shaded lip. Their curvature flattens
      // towards the tip, where the blade is already folded around the rib.
      for (const side of [-1,1]) for (let j=0; j<10; j++) {
        const y = 635 + j*36 + random()*19;
        for (const lip of [4,0]) {
          ctx.beginPath();
          ctx.moveTo(768,y+lip);
          ctx.quadraticCurveTo(768+side*150,y+lip-82,768+side*219,y+lip-87-j*4);
          ctx.lineWidth = lip ? 7 : 3;
          ctx.strokeStyle = lip ? 'rgba(111,82,61,.29)' : 'rgba(160,250,203,.54)';
          ctx.stroke();
        }
      }
    }
  });
  atlas.colorSpace = THREE.NoColorSpace;
  atlas.premultiplyAlpha = true;
  return atlas;
}

// Growth splits the bark into long irregular plates. The second-nearest
// seed is closest along the cracks. Wrap the seed IDs but measure distance
// in the unwrapped grid so both the colour and the relief repeat seamlessly.
function barkPlates(random) {
  const w=31, h=9;
  const seeds=Float32Array.from({length:w*h*3},()=>.12+.76*random());
  return (u,v)=>{
    const x=u*w, y=v*h, col=Math.floor(x), row=Math.floor(y);
    let first=9, second=9, tint=0;
    for (let j=row-1;j<=row+1;j++) for(let i=col-1;i<=col+1;i++) {
      const k=3*((j+h)%h*w+(i+w)%w);
      const dx=i+seeds[k]-x, dy=j+seeds[k+1]-y;
      const d=dx*dx+dy*dy;
      if(d<first) {
        second=first;
        first=d;
        tint=seeds[k+2];
      } else second=Math.min(second,d);
    }
    const edge=Math.sqrt(second)-Math.sqrt(first);
    return THREE.MathUtils.smoothstep(edge,.006,.21)*(.51+.51*tint);
  };
}

function bark(detailed) {
  const random = mulberry32(1189);
  // Tileable, vertically stretched bands of noise for grooves and mottling.
  const size = detailed ? 512 : 256, data = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  const patches = new Float32Array(size * size);
  const wave = Float32Array.from({ length: size }, (_,i) => Math.sin(TAU*i/size));
  const layers = [[8, 6, 17], [27, 10, 25], [76, 20, 34], [139, 42, 42], [183,123,29]];
  if (detailed) layers.push([319,84,26],[448,210,19]);
  for (const [w, h, strength] of layers) {
    const n = Float32Array.from({length: w * h}, () => (random() - 0.5) * strength);
    for (let z = 0; z < size; z++) {
      const y = h * z / size, a = Math.floor(y), b = (a + 1) % h;
      for (let x = 0; x < size; x++) {
        const warp = (wave[(x + z*3) % size] * 2 + wave[(x*4 - z*7 + size*7) % size])*size/256;
        const t = (1 + (x + warp) / size) * w, l = Math.floor(t) % w, r = (l + 1) % w;
        const lower = THREE.MathUtils.lerp(n[a * w + l], n[a * w + r], t % 1);
        const upper = THREE.MathUtils.lerp(n[b * w + l], n[b * w + r], t % 1);
        const value = THREE.MathUtils.lerp(lower, upper, y - a);
        height[z * size + x] += value;
        if (w<=27) patches[z * size + x] += value;
      }
    }
  }
  const plate=detailed ? barkPlates(random) : null;
  for (let i = 0; i < height.length; i++) {
    const value = height[i] + (random() - 0.5) * 18;
    const crack = Math.max(0, 1 - Math.abs(value + 12) / 8);
    let relief=0, c;
    if(detailed) {
      // Carry the grain around the plates and chip away at their edges.
      const u=(i%size)/size+.0011*patches[i]+.00013*height[i];
      const v=Math.floor(i/size)/size+.0018*patches[i]+.00031*height[i];
      relief=plate(u,v);
      c=42+65*relief+.91*value-28*crack;
    } else c=86+value*.92+14*Math.sin(value/8)-34*crack;
    c=Math.max(17,c);
    const lichen = THREE.MathUtils.smoothstep(patches[i]+value*.16,9,17);
    data[i*4] = c * 1.16 + 11*lichen;
    data[i*4+1] = c * .98 + 35*lichen;
    data[i*4+2] = c * .82 + 28*lichen;
    // Linear height in alpha, independent of the sRGB pigment and lichen.
    data[i*4+3] = detailed ? THREE.MathUtils.clamp(44+184*relief+value-23*crack,0,255) : 255;
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function geometryBuilder(detailed) {
  const p = [], n = [], uv = [], color = [], indices = [], bend = [], offsets = [];
  return {
    vertex(v, normal, u, t, light, sway = 0, moss = 0, anchor = v) {
      p.push(v.x, v.y, v.z);
      n.push(normal.x, normal.y, normal.z);
      uv.push(u, t);
      color.push(light*(1-moss*.36), light*(1+moss*.21), light*(1-moss*.17));
      bend.push(sway);
      if (detailed) offsets.push(v.x-anchor.x, v.y-anchor.y, v.z-anchor.z);
      return p.length / 3 - 1;
    },
    quad(a, b, c, d) { indices.push(a, b, d, b, c, d); },
    triangle(a, b, c) { indices.push(a, b, c); },
    fan(center, rim) {
      for (let i=0; i<rim.length; i++) indices.push(center,rim[i],rim[(i+1)%rim.length]);
    },
    finish() {
      const g = new THREE.BufferGeometry();
      for (const [name, data, stride] of [['position',p,3], ['normal',n,3], ['uv',uv,2], ['color',color,3]]) {
        g.setAttribute(name, new THREE.Float32BufferAttribute(data, stride));
      }
      g.setAttribute('bend', new THREE.Float32BufferAttribute(bend, 1));
      if (detailed) g.setAttribute('shootOffset', new THREE.Float32BufferAttribute(offsets, 3));
      g.setIndex(indices);
      g.computeBoundingSphere();
      g.boundingSphere.radius += .58; // upper branch lean and wind
      return g;
    },
  };
}

function treeGeometry(seed, near, detailed, stemsPerFlush) {
  const random = mulberry32(seed);
  const detail = mulberry32(seed+806);
  const wood = geometryBuilder(detailed), leaves = geometryBuilder(detailed);

  // A tapered tube with a continuous local frame, also used for flared roots.
  function stem(points, radii, sides, anchor) {
    const axis = points.at(-1).clone().sub(points[0]).normalize();
    let u = V(0, 0, 1).cross(axis).normalize();
    // Keep the grain aligned along each limb, with a different section of
    // the wrap at every fork. Instances share UVs across detail transitions.
    const offset = detailed ? (.37*seed + .46*axis.x - .19*axis.z)%1 : 0;
    const repeat = detailed ? Math.min(2.4,1.46 / (radii[0]*TAU)) : sides<10 ? 1.64 : .72;
    let distance = 0;
    points.forEach((p, i) => {
      if (i) distance += p.distanceTo(points[i - 1]);
      const tangent = points[Math.min(i+1, points.length-1)].clone().sub(points[Math.max(0,i-1)]).normalize();
      const v = tangent.clone().cross(u).normalize();
      u = v.clone().cross(tangent);
      for (let j = 0; j <= sides; j++) {
        const a = TAU * j / sides;
        const ridge = Math.cos(5*a + 0.42*i);
        const flare = sides>10 ? .08 + .095*Math.max(0,1-p.y) : .044;
        const radius = radii[i] * (1 + flare*ridge);
        const pos = p.clone().addScaledVector(u,radius*Math.cos(a)).addScaledVector(v,radius*Math.sin(a));
        const twist = a + Math.sin(5*a+.42*i)*flare*2.6;
        const normal = u.clone().multiplyScalar(Math.cos(twist)).addScaledVector(v, Math.sin(twist));
        const moss = Math.max(0, 1-p.y*1.35) * (.45 + .4*Math.cos(a*3));
        const light = Math.min(1, 0.37 + p.y) * (0.92 + 0.17 * ridge);
        const id = wood.vertex(pos, normal, j / sides + offset, distance * repeat + offset, light, 0, moss, anchor);
        if (i && j) wood.quad(id-sides-2, id-sides-1, id, id-1);
      }
    });
  }

  // The perimeter of the crown has loose, pendant flushes of new growth.
  // Each blade has its own midrib, two curved flanks and a tapered point.
  function blade(base, anchor, angle, slope, length, tint) {
    const forward = radial(angle,1,slope);
    const axis = forward.clone().normalize();
    const right = radial(angle+Math.PI/2,1,0).applyAxisAngle(axis,detail()*2.16-1.08);
    const up = right.clone().cross(forward).normalize();
    const width = .19+.124*detail(), drop = .38+.48*detail();
    const curl = .49*(detail()-.5);
    const twist = .78*Math.sin(angle*3.7 + length*46);
    const shoulder = .05*Math.cos(slope*6.5 + angle*2);
    function point(t, side) {
      const pos = base.clone().addScaledVector(forward,t*length);
      // Roll around the midrib, turning the two halves in opposite
      // directions. Keep the base pinned to its twig as the tip twists.
      const roll = twist*t;
      pos.addScaledVector(right,length*(width*side*Math.cos(roll)+curl*t*t));
      pos.addScaledVector(up,-length*(width*side*Math.sin(roll)+.074*Math.abs(side)));
      pos.y += length*t*(.27-drop*t);
      const normal = up.clone().addScaledVector(right,side*.52).applyAxisAngle(axis,roll);
      normal.addScaledVector(forward,t*drop*1.84-.27).normalize();
      return leaves.vertex(pos,normal,.75+.19*side,.061+.38*t,tint*(.51+.57*t),
        t*.21,0,anchor);
    }
    const start = point(0,0), tip = point(1,0);
    const a = point(.33,0), b = point(.69,0);
    for (const side of [-1,1]) {
      const l = point(.29+side*shoulder,side*.91), r = point(.66+side*shoulder,side*(.86+shoulder));
      leaves.triangle(start,l,a);
      leaves.quad(a,l,r,b);
      leaves.triangle(b,r,tip);
    }
  }

  // Distribute the same number of stem segments over a pair of unequal
  // forks. Their tips clear the inner sprays. Each side branch collapses
  // towards the parent, so the Y stays connected throughout the LOD fade.
  function flush(base, heading, lift) {
    const paired = stemsPerFlush===2;
    const turn = detail()>.5 ? 1 : -1;
    for (let i=0; i<stemsPerFlush; i++) {
      const side = i ? -turn : turn;
      const a = heading - (paired ? side*.74 : 0) + detail()*.6-.3;
      const rise = lift+.24*detail()-(i ? .25 : 0);
      const joint = base.clone().add(radial(a,.32+.21*detail(),rise));
      const tint = .65+.49*detail();
      const exposed = THREE.MathUtils.smoothstep(Math.hypot(base.x,base.z),1.36,2.9);
      for (let j=0; j<(paired ? 2 : 1); j++) {
        const az = a+side*(j ? .47+.43*detail() : -.11-.36*detail());
        const reach = j ? .43+.25*detail() : .64+.28*detail();
        // The lower, exposed shoots hang under their own weight. The
        // central ones push upwards, softening the top of the crown.
        const end = joint.clone().add(radial(az,reach,(j ? .11-.48*detail() : .41*detail()-.14)-.28*exposed));
        end.y = Math.max(2.41,end.y);
        if (j) stem([joint,end],[.008,.002],3,base);
        else {
          stem([base,joint,end],[.018,.01,.003],3,base);
          // A small, loose tuft grows behind the long blades. Offset it
          // towards the side shoot, leaving the leading tips uncovered.
          if (paired) {
            const level = Math.atan2(end.y-joint.y,reach);
            spray(joint,az+side*.27,level+.24,
              side*.59,.91+.13*Math.sin(az*6),3,tint,base);
          }
        }
        // Mature leaves spread out around the joint. The leaves in the
        // terminal bud are close together and turn towards the twig tip.
        for (let k=0; k<9; k++) {
          const t = 1-((8.85-k+.28*detail())/9.2)**1.42;
          const along = joint.clone().lerp(end,t);
          const azimuth = az + (k%2 ? -1 : 1)*(1.83-t*1.23)+detail()*.68-.34;
          blade(along,base,azimuth,detail()*.71-.46-.18*exposed,
            (.119+.086*detail())*(1-.39*t*t),tint*(.83+.26*t));
        }
      }
    }
  }

  function spray(base, a, elevation, roll, len, quadrant, tint, anchor) {
    // Canvas y=0 is UV y=1. The bottom right tile holds the blade relief.
    if (detailed && quadrant===1) quadrant=3;
    const up = radial(a, Math.cos(elevation), Math.sin(elevation));
    const right = radial(a + Math.PI/2, 1, 0).applyAxisAngle(up, roll);
    const u = (quadrant % 2) / 2, v = (quadrant >> 1) / 2;
    const arch = right.clone().cross(up);
    // Vary the hang and curl of each spray independently. Reusing its
    // direction keeps the lower silhouette stable across detail levels.
    const drape = detailed ? .415+.175*Math.sin(4.38*a+3.8*roll) : .41;
    const curlY = detailed ? 2.77+.17*Math.sin(5.76*a+3.28*len) : 2.72;
    // Each shoot arches over its own spine. The margins droop and twist, with
    // a different silhouette from above, below and across the canopy.
    function corner(side, t) {
      const pos = base.clone().addScaledVector(up, t*len);
      // Fold the margins in towards the end of the spray. Their different
      // depths break up the outline without adding another sheet of leaves.
      const width = detailed ? .41 + .65*t*(1-t)-.084*t : .42+.14*t;
      pos.addScaledVector(right, side*len*width);
      pos.addScaledVector(arch, len*t*(1-t)*(side ? .21 : .66));
      pos.y -= len*t*(drape*t + side*roll*(detailed ? .29 : .18));
      // The lowest tips curl outwards above eye height on the smaller trees.
      if (t && pos.y<curlY) pos.y = curlY - .43*Math.tanh((curlY-pos.y)/.43);
      const normal = pos.clone().sub(V(0, 3.88, 0)).normalize().addScaledVector(up, .54);
      normal.addScaledVector(arch,.46-t*.59).addScaledVector(right,side*.29);
      const shade = THREE.MathUtils.clamp(.28 + .175*(pos.y-3.3) + t*.49, .18, 1.31);
      return leaves.vertex(pos, normal.normalize(), u + .25 + side*.245, v + .005 + t*.49,
        shade*tint, anchor ? .02+.28*t : t, 0, anchor);
    }
    const l = corner(-1,0), r = corner(1,0);
    if (near && !anchor) {
      leaves.fan(corner(0,.49),[l,r,corner(1,.54),corner(1,1),corner(-1,1),corner(-1,.62)]);
    } else leaves.quad(l, r, corner(1,1), corner(-1,1));
  }

  // A short, bent bole splits into four unequal scaffold limbs. A separate
  // seed stream keeps their junctions and terminal positions identical in
  // every mesh, including the one used for the park's lateral shadows.
  const form=mulberry32(seed+253);
  const lean=form()*TAU, forkHeight=1.42+form()*.37;
  const trunk = [V(0,-.07,0), radial(lean,.029,.29), radial(lean+.45,.082,.89),
    radial(lean+.66,.128,forkHeight), radial(lean-.2,.133,forkHeight+.36),
    radial(lean-.65,.22,forkHeight+.76)];
  if (near) stem(trunk,[.39,.256,.21,.203,.164,.09],detailed ? 20 : 16);
  else stem([trunk[0],...trunk.slice(3)],[.26,.19,.155,.089],5);
  const roots = mulberry32(seed+33);
  if (near) for (let i = 0; i < 6; i++) {
    const a = i * 2.4 + roots()*.32, len = .62+roots()*.5;
    const base = V(0,.32+roots()*.26,0);
    if (stemsPerFlush===2) {
      const turn = .17*Math.sin(3.33*a);
      stem([base, radial(a-turn,.224,.224), radial(a,.32,.12), radial(a+turn,len*.72,.008),
        radial(a-turn,len,-.065)], [.153,.119,.084,.05,.008], 6);
    } else stem([base, radial(a,.265,.13), radial(a+.19,len*.69,.008),
        radial(a-.05,len,-.065)], [.135,.115,.062,.008], 4);
  }

  const leaders=[];
  for (let i=0;i<4;i++) {
    const a=lean+i*TAU/4+(form()-.5)*.54;
    const start=trunk[[3,4,5,5][i]];
    const run=.64+form()*.47;
    const joint=start.clone().add(radial(a,run,.59+form()*.39));
    const bend=start.clone().lerp(joint,.53).add(radial(a+1.57,.16*form()-.07,-.081));
    const girth=.14+.026*form()-.011*i;
    if (near) {
      const collar=start.clone().lerp(bend,.41).add(radial(a,.04,-.015));
      stem([start,collar,bend,joint],[girth*1.27,girth,girth*.86,.083],7);
    } else stem([start,joint],[girth,.083],3);
    leaders.push({a,joint,spread:.79+form()*.34, lift:(form()-.5)*.38});
  }

  // Each fork feeds a low spreading arm, a lateral and an upright shoot.
  // One side can grow wider while the opposite one leaves a window of sky.
  for (let i = 0; i < 12; i++) {
    const {a:axis,joint:start,spread,lift}=leaders[i%4];
    const tier=Math.floor(i/4);
    const a=axis+[-.42,.41,.17][tier]+(form()-.5)*.49;
    const reach=([2.06,1.74,.92][tier]+(form()-.5)*.46)*spread;
    const reachY=Math.max(start.y+.08, [2.72,3.65,4.48][tier]+lift+.48*form());
    const fork=radial(a,reach,reachY);
    const crook=start.clone().lerp(fork,.49).add(radial(a+1.57,form()*.49-.21,form()*.28-.1));
    // Short secondary twigs hang below the main crown.
    if (stemsPerFlush && i<4) flush(crook,a+.85,.26);
    const width=.073+form()*.025;
    if (near) {
      const collar = start.clone().lerp(crook,.39).add(radial(a - 1.57,.075, .125));
      const bend = crook.clone().lerp(fork,.56).add(radial(a+1.26,.14,-.09));
      stem([start,collar,crook,bend,fork],[width,.069,.047,.03,.017],4);
    } else stem([start,fork],[width,.02],3);
    for (let j = -1; j <= 1; j++) {
      const angle = a + j * 1.18 + random()*.57-.21;
      const origin = j === -1 ? crook : fork;
      const tip = origin.clone().add(radial(angle,.33+random()*.4,.15+random()*.48));
      const elbow = origin.clone().lerp(tip,0.5).add(radial(angle+1.57,0.11,0.07));
      if (near) stem([origin, elbow, tip], [0.042,0.027,0.008], 3);
      else stem([j === -1 ? start.clone().lerp(fork, .5) : origin, tip], [0.039,0.008], 3);
      const density = .94 + random()*.18;
      const fresh = .73+.47*form();
      for (let k = 0; k < 6; k++) {
        const dir = angle + k * 2.4 + random()*.83;
        const elevation = (k%3)*.41 - .37 + random()*.49 + tier*.17;
        const roll = (random()-.5)*2.1;
        const length = (1.04 + random()*.32)*density, quadrant = Math.floor(random()*(detailed ? 3 : 4));
        const size = detailed ? length*(.92+.106*Math.sin(a+3.6*dir)) : length;
        const tint = (.74 + random()*.58)*fresh;
        const farCount = j<0 ? 2 : 4;
        if (near || k<farCount) spray(tip, dir, elevation, roll, size, quadrant, tint);
      }
      if (near && i<8) {
        // An occasional low flush grows back towards the scaffold. Its
        // irregular fringe interrupts the open space around the trunk.
        if (detailed && j<0) spray(tip, a+2.75, -.17, .87-i%2*1.72, 1.24, i%3, .92);
        else if (j===0 || (!detailed && j>0)) {
          spray(tip,angle-.28,-.19,.73-j*1.47,.95,i%(detailed ? 3 : 4),1.08);
        }
      }
      if (stemsPerFlush) flush(tip,angle,.048+tier*.138);
    }
  }
  return { trunk: wood.finish(), crown: leaves.finish() };
}

function treeMaterials(time, quality, eye, range) {
  const detailed = quality !== 'low';
  // Smaller blades cover less of each mip texel. Both sun and eye use the
  // same threshold to preserve narrow twigs in the distance.
  const options = { map: sprays(detailed), side: THREE.DoubleSide, alphaTest: detailed ? .245 : .3 };
  if (quality==='high') options.map.anisotropy = 2;
  const foliage = new THREE.MeshLambertMaterial({ ...options, vertexColors: true });
  const leafDepth = new THREE.MeshDepthMaterial({ ...options, depthPacking: THREE.RGBADepthPacking });
  const woodDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  // The sun and camera passes use one deformation and the same clock. Bend
  // in world space to keep neighbouring trees in the same gust.
  function wind(shader) {
    shader.uniforms.windTime = time;
    shader.uniforms.treeEye = eye;
    const offsets = detailed ? 'attribute vec3 shootOffset; uniform vec2 treeEye;\n' : '';
    shader.vertexShader = windGLSL + offsets + 'uniform float windTime; attribute float bend;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      float flex = bend;
      ${detailed ? `
        // Collapse the extra shoots into their parent forks before swapping
        // meshes. Both passes use the player's eye, including the sun pass.
        float fade = smoothstep(${(range*.68).toFixed(1)},${range}.0,distance(treeEye,instanceMatrix[3].xz));
        transformed -= shootOffset*fade;
        if (dot(shootOffset,shootOffset)>0.) flex *= 1.-fade;
        // Round off the leading tips and let the outer boughs hang below
        // the centre. Apply this to every detail level and shadow caster.
        float outer = smoothstep(1.3,3.95,length(transformed.xz));
        transformed.y -= smoothstep(3.72,6.3,transformed.y)*(.09+.58*outer);
        transformed.xz *= 1.-.092*outer;
      ` : ''}
      vec3 p = (instanceMatrix * vec4(transformed, 1.)).xyz;
      float growth = smoothstep(1.6,6.35,transformed.y);
      float seed = dot(instanceMatrix[3].xz,vec2(1.23,.61));
      transformed.y += growth * .18 * sin(seed + transformed.x*1.7 + transformed.z);
      transformed.xz += growth * .29 * vec2(cos(seed),sin(seed));
      float gust = gustAt(p.xz,windTime);
      float breeze = sin(windTime * 1.83 - p.x * .53 - p.z * .19);
      float flutter = sin(windTime * 4.4 + p.x * 3.5 + p.y * 2.5);
      vec3 sway = vec3(.118,-.018,.044) * (gust-.4) * growth;
      sway += flex * (.58+gust) * (vec3(.052,.018,.02)*breeze + vec3(.017,.033,-.01)*flutter);
      // Invert the rotation and non-uniform instance scale so large trees
      // do not amplify a world-space gust twice.
      mat3 axes = mat3(instanceMatrix);
      vec3 scale2 = vec3(dot(axes[0],axes[0]),dot(axes[1],axes[1]),dot(axes[2],axes[2]));
      transformed += (sway * axes) / scale2;
    `);
  }
  leafDepth.onBeforeCompile = woodDepth.onBeforeCompile = wind;
  // Three r160 writes alpha=1 for opaque materials. Preserve that on the
  // cubemap, ordinary single-sample targets and the packed depth path.
  const coverage = { value: false };
  if (detailed) {
    // Replace RGB in each covered sample. Source-over for alpha alone keeps
    // the dry mask opaque over dry surfaces and attenuates wet ground behind.
    foliage.blending = THREE.CustomBlending;
    foliage.blendSrc = foliage.blendSrcAlpha = THREE.OneFactor;
    foliage.blendDst = THREE.ZeroFactor;
    foliage.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
    foliage.onBeforeRender = renderer => {
      coverage.value = foliage.alphaToCoverage = renderer.getRenderTarget()?.samples>1;
    };
  }
  foliage.onBeforeCompile = shader => {
    wind(shader);
    shader.uniforms.leafCoverage = coverage;
    if (detailed) {
      // Approximate the crown by an ellipsoid. Express the leaf's offset
      // from its centre in crown radii, rotating it into the lights' view
      // space without applying the instance size twice.
      const varying = 'varying vec3 crownOffset;\n';
      shader.vertexShader = varying + shader.vertexShader.replace('#include <project_vertex>', `
        vec3 radius = (transformed-vec3(0.,3.96,0.))*vec3(.35,.56,.35);
        crownOffset = mat3(modelViewMatrix)*axes*(radius*inversesqrt(scale2));
        #include <project_vertex>
      `);
      shader.fragmentShader = varying + shader.fragmentShader;
    }
    shader.fragmentShader = 'uniform bool leafCoverage;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      // Integrate the smallest gaps before the alpha test. A slightly
      // wider footprint prevents distant leaf tips alternating on and off.
      vec4 texel = texture2D(map,vMapUv${detailed ? ',.96' : ''});
      // The coverage ramp extends below zero. Skip empty atlas texels
      // explicitly, before evaluating normals, transmission and shadows.
      if (texel.a<=0.) discard;
      vec3 blade = texel.rgb / max(.10,texel.a);
      float green = smoothstep(.06,.24,blade.b);
      diffuseColor.a *= texel.a;
      diffuseColor.rgb *= mix(vec3(.19,.075,.05),vec3(1.,1.,.84)*blade.g*blade.g,green);
    `).replace('#include <alphatest_fragment>', `
      float cutout = diffuseColor.a;
      #if __VERSION__ >= 300
      if (leafCoverage) {
        float width = .31;
        cutout = smoothstep(alphaTest-width,alphaTest+width,cutout);
        if (cutout<.01) discard;
      } else
      #endif
      {
        #include <alphatest_fragment>
      }
    `).replace('#include <normal_fragment_begin>', `
      vec3 normal = normalize(vNormal);
      vec3 sky = viewMatrix[1].xyz;
      normal = normalize(normal + cross(normal,sky)*(blade.r-.5)*1.36 + sky*(blade.b-.51)*1.24);
    `).replace('#include <opaque_fragment>', `
      // Sunlit leaf edges transmit warm light towards the observer.
      #if NUM_DIR_LIGHTS > 0
        float facing = dot(normal, directionalLights[0].direction);
        float scattering = max(0., -dot(normalize(vViewPosition), directionalLights[0].direction));
        float glint = smoothstep(.56,.91,blade.g) * green;
        ${detailed ? 'glint *= .39+.61*smoothstep(.21,.72,texel.a);' : ''}
        float rim = smoothstep(.02,.91,facing) * pow(scattering, 4.);
        #if NUM_DIR_LIGHTS > 1
          float sideLight = dot(normal,directionalLights[1].direction);
          float edge = 1. - abs(dot(normal,normalize(vViewPosition)));
          ${detailed ? `
            // Distance through the crown towards the sun and west windows.
            // Dense inner foliage absorbs light while thin edges transmit
            // it, including the back face of a folded blade.
            vec2 along = vec2(dot(crownOffset,directionalLights[0].direction),
                              dot(crownOffset,directionalLights[1].direction));
            float inside = max(0.,1.-dot(crownOffset,crownOffset));
            vec2 path = sqrt(inside+along*along)-along;
            vec2 through = exp2(-2.15*path);
            rim *= .39+.62*through.x;
            float west = smoothstep(.36,.98,sideLight) * (.43+edge*.77);
            rim += west * (.23+1.13*through.y);
            float thin = smoothstep(.45,.88,blade.g)*green;
            float transmitted = through.y * (.26+.74*abs(sideLight)) * (.36+.64*edge);
            outgoingLight += vec3(1.17,.585,.052)*thin*transmitted*diffuseColor.g;
          ` : `
            rim += smoothstep(.49, .99, sideLight) * (.5+edge*.66);
          `}
        #endif
        vec3 sunlight = diffuseColor.rgb*.45 + reflectedLight.directDiffuse*1.54;
        outgoingLight += sunlight * vec3(3.66,1.02,.16) * rim * (.085 + 1.34*glint);
        outgoingLight += diffuseColor.g * vec3(.12,.16,.18) * glint * max(0.,dot(normal,sky));
        ${quality==='low' ? '' : `
          // A wet waxy cuticle catches the sky on the convex side of a leaf.
          // Only exposed leaf tips show the narrow grazing reflection.
          vec3 view=normalize(vViewPosition);
          vec3 reflected=reflect(-view,normal);
          float sheen=smoothstep(.21,.89,dot(reflected,sky));
          float fresnel=1.-abs(dot(view,normal));
          float sunTip=smoothstep(.87,.99,dot(reflected,directionalLights[0].direction));
          float exposed=glint*smoothstep(.022,.135,diffuseColor.g);
          outgoingLight+=exposed*(vec3(.034,.046,.056)*sheen*fresnel*fresnel
                         +vec3(.31,.149,.047)*sunTip*(.22+.78*fresnel));
        `}
      #endif
      #include <opaque_fragment>
      gl_FragColor.a = leafCoverage ? cutout : 1.;
    `);
  };
  const map = bark(quality === 'high');
  const wood = new THREE.MeshLambertMaterial({
    vertexColors: true, map, bumpMap: quality === 'medium' ? map : null, bumpScale: .024,
  });
  wood.onBeforeCompile = shader => {
    wind(shader);
    if (quality==='high') {
      // Reuse the existing pigment sample. Height varies by up to 9 mm
      // across a crack. Measure the pixel footprint in metres so relief
      // fades naturally with distance and stays bounded at a grazing angle.
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
        vec4 barkSample = texture2D(map,vMapUv);
        diffuseColor.rgb *= barkSample.rgb;
      `).replace('#include <normal_fragment_maps>', `
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
        vec2 rise = vec2(dFdx(barkSample.a),dFdy(barkSample.a)) * .009;
        vec2 slope = rise / max(vec2(.008),vec2(length(sx),length(sy)));
        normal = normalize(normal - normalize(sx)*slope.x - normalize(sy)*slope.y);
      `);
    }
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      #if NUM_DIR_LIGHTS > 1
        float edge = 1. - max(0., dot(normalize(vViewPosition),normal));
        float sideLight = max(0.,dot(normal,directionalLights[1].direction));
        outgoingLight += diffuseColor.rgb * vec3(2.65, 1.13, .31) * sideLight * edge * edge;
      #endif
      #include <opaque_fragment>
    `);
  };
  return { foliage, leafDepth, wood, woodDepth, wind };
}

function addContacts(scene, trees) {
  const map = canvasTexture(128, (ctx, size) => {
    const g = ctx.createRadialGradient(64,64,0,64,64,64);
    g.addColorStop(0,'rgba(10,7,3,.9)');
    g.addColorStop(0.17,'rgba(15,12,8,.58)');
    g.addColorStop(0.45,'rgba(20,17,11,.22)');
    g.addColorStop(1,'rgba(20,17,11,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0,0,size,size);
  });
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const ground = new THREE.InstancedMesh(new THREE.PlaneGeometry(3.1,3.1).rotateX(-Math.PI/2), material, trees.length);
  const m = new THREE.Matrix4();
  trees.forEach(({x, z, s}, i) => ground.setMatrixAt(i, m.makeScale(s,1,s).setPosition(x, z === -125 ? 0.122 : 0.062, z)));
  scene.add(ground);
}

export function buildTrees(scene, MAP, { quality = 'medium', canopy, bounceLight, treeRange, treeLimit } = {}) {
  const random = mulberry32(3291), time = { value: 0 };
  const eye = { value:new THREE.Vector2() };
  const range = treeRange ?? (quality === 'high' ? 25 : quality === 'medium' ? 17 : 0);
  const { foliage, leafDepth, wood, woodDepth, wind } = treeMaterials(time,quality,eye,range);
  receiveBounce(wood,bounceLight);
  const limit = treeLimit ?? (quality === 'low' ? 25 : quality === 'high' ? 65 : 42);
  const batches = [];
  const projection = new THREE.Matrix4(), frustum = new THREE.Frustum();
  // The sun moves with the camera at a fixed angle. Include the entire
  // projected shadow in each culling box so offscreen trees can cast into view.
  const sun = scene.children.find(child => child.isDirectionalLight && child.castShadow);
  const shadow = sun ? sun.target.position.clone().sub(sun.position) : V(0,-1,0);
  shadow.divideScalar(Math.max(.01,-shadow.y));
  const variants = quality==='low' ? 2 : 4;
  const poses = MAP.trees.map(({x, z, s, red}) => {
    const atCenter = Math.abs(x) < 5 && z < 0 && z > -13;
    const height = (0.96 + random()*.13) * s * (atCenter ? .74 : 1);
    const width = (.91 + random()*.13) * s * (atCenter ? .68 : 1);
    const depth = width * (.96 + .12*Math.sin(x+z*.5));
    const transform = new THREE.Matrix4().makeRotationY((random()+.25)*TAU).scale(V(width,height,depth)).setPosition(x, z === -125 ? 0.12 : 0.06, z);
    const tint = new THREE.Color(red ? 0xc16638 : 0x859e64).offsetHSL((random()-0.5)*.042, 0, (random()-0.5)*.085);
    const r = 5.55*Math.max(width,depth), h = 7.7*height;
    const bounds = new THREE.Box3(V(x-r,0,z-r), V(x+r,h,z+r));
    bounds.expandByPoint(V(x-r,h,z-r).addScaledVector(shadow,h));
    bounds.expandByPoint(V(x+r,h,z+r).addScaledVector(shadow,h));
    return { x, z, transform, tint, bounds, visible: true, lod: 0, variant: Math.floor(random()*variants) };
  });

  for (let variant=0;variant<variants;variant++) for (let lod=0; lod<=(range ? 2 : 1); lod++) {
    const stemsPerFlush = lod===2 ? (quality==='high' ? 2 : 1) : 0;
    const geometry = treeGeometry(52 + 119 * variant, lod>0, range>0, stemsPerFlush);
    const trunks = new THREE.InstancedMesh(geometry.trunk, wood, poses.length);
    const crowns = new THREE.InstancedMesh(geometry.crown, foliage, poses.length);
    trunks.customDepthMaterial = woodDepth;
    crowns.customDepthMaterial = leafDepth;
    trunks.castShadow = crowns.castShadow = lod>0 || quality !== 'low';
    trunks.receiveShadow = crowns.receiveShadow = true;
    scene.add(trunks, crowns);
    const batch = { trunks, crowns, variant, lod };
    batches.push(batch);
    if (lod===1) canopy?.add(batch,poses,wind);
  }
  addContacts(scene, MAP.trees);

  function distribute() {
    for (const {trunks, crowns, variant, lod} of batches) {
      let i = 0;
      for (const t of poses) if (t.visible && t.variant === variant && t.lod === lod) {
        trunks.setMatrixAt(i, t.transform);
        crowns.setMatrixAt(i, t.transform);
        crowns.setColorAt(i++, t.tint);
      }
      for (const mesh of [trunks, crowns]) {
        mesh.count = i;
        mesh.visible = i > 0;
        mesh.instanceMatrix.needsUpdate = true;
        if (i) mesh.computeBoundingSphere();
      }
      if (i) crowns.instanceColor.needsUpdate = true;
    }
  }
  distribute();
  return (seconds, camera) => {
    time.value = seconds;
    const {x,z} = camera.position;
    eye.value.set(x,z);
    // The water probe looks in six directions. A camera frustum from a
    // previous frame would omit trees reflected behind the viewer.
    const allSides = camera instanceof THREE.CubeCamera;
    if (!allSides) {
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    }
    let dirty = false;
    for (const tree of poses) {
      // Hysteresis prevents LOD flicker around the transition distance.
      const d2 = (tree.x - x)**2 + (tree.z - z)**2;
      const visible = allSides || frustum.intersectsBox(tree.bounds);
      const near = d2 < (limit + (tree.lod>0 ? 3 : 0))**2;
      const detail = d2 < (range + (tree.lod===2 ? 2 : 0))**2;
      const lod = detail ? 2 : near ? 1 : 0;
      if (lod !== tree.lod || visible !== tree.visible) {
        tree.lod = lod;
        tree.visible = visible;
        dirty = true;
      }
    }
    if (dirty) distribute();
  };
}
