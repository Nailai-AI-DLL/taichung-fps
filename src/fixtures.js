// Static site furniture. All prototypes end in unit space with the base
// at y=0, so the same map measurements drive both the render and the game.
import * as THREE from '../vendor/three.module.min.js';
import { Model } from './prop-model.js';
import { mulberry32 } from './core.js';

const rgb = (hex, gain=1) => new THREE.Color(hex).multiplyScalar(gain);
const sides = [-1, 1];
const rubber = rgb(0x242728), shadow = rgb(0x121515), zinc = rgb(0xa59f92);
const coal = rgb(0x48483e), iron = rgb(0x5f5f59), tan = rgb(0xe1d5ac);
const yellow = rgb(0xffc62b,1.36);

// Draw details in the local XY plane of any of the four faces.
class Fixture extends Model {
  turn = 0;
  point(x,y,z,tint,u,v) {
    if (this.turn===1) return super.point(z,y,-x,tint,u,v);
    if (this.turn===2) return super.point(-x,y,-z,tint,u,v);
    if (this.turn===3) return super.point(-z,y,x,tint,u,v);
    return super.point(x,y,z,tint,u,v);
  }
  patch(x,y,z,w,h,tint) {
    const a=w/2, b=h/2;
    this.quad([x-a,y-b,z],[x+a,y-b,z],[x+a,y+b,z],[x-a,y+b,z],tint,w,h);
  }
  disc(x,y,z,r,tint,n=6) {
    let first;
    for (let i=0; i<n; i++) {
      const a = 2*Math.PI*i/n;
      const k = this.point(x+Math.cos(a)*r,y+Math.sin(a)*r,z,tint);
      if (i===0) first = k;
      else if (i>1) this.ix.push(first,k-1,k);
    }
  }
  // Sloped rain blades over a recess.
  grille(x,y,z,w,count,step,tint) {
    this.patch(x,y,z,w+.019,step*count+.009,shadow);
    for (let i=0;i<count;i++) {
      const t=y+step*(i-count/2);
      this.quad([x-w/2,t+.44*step,z+.012],[x+w/2,t+.44*step,z+.012],
        [x+w/2,t+.86*step,z+.002],[x-w/2,t+.86*step,z+.002],tint,w,step);
    }
  }
  warning(x,y,z,w) {
    for (const [k,d,col] of [[1,0,yellow],[.93,.0015,rubber],[.78,.003,yellow]]) {
      const i=this.point(x-w*.5*k,y-w*.38*k,z+d,col);
      this.point(x+w*.5*k,y-w*.38*k,z+d,col);
      this.point(x,y+w*.48*k,z+d,col);
      this.ix.push(i,i+1,i+2);
    }
    const p = (a,b) => [x+w*a,y+w*b,z+.005];
    this.quad(p(-.116,-.067),p(-.026,-.041),p(.044,.178),p(-.031,.178),shadow);
    this.quad(p(-.116,-.067),p(.045,-.026),p(.092,.048),p(-.087,.007),shadow);
    this.quad(p(-.081,-.248),p(-.059,-.248),p(.092,.048),p(.009,.009),shadow);
  }
}

// Each character is a small stencil of horizontal runs. Use the same vertex
// colours as the panels so worn paint crosses the markings without extra draws.
const glyphs = {
  T:[7,2,2,2,2], C:[7,4,4,4,7], U:[5,5,5,5,7],
  0:[7,5,5,5,7], 1:[2,6,2,2,7], 2:[7,1,7,4,7], 4:[5,5,7,1,1],
  6:[7,4,7,5,7], 7:[7,1,1,2,2], 8:[7,5,7,5,7], '-':[0,0,7,0,0],
};
function stencil(m,code,x,y,z,size,tint) {
  for (const ch of code) {
    glyphs[ch].forEach((row,i) => {
      if (row===7) m.patch(x+size,y-i*size,z,3*size,size,tint);
      else for (let j=0;j<3;j++) if (row & (4>>j)) m.patch(x+j*size,y-i*size,z,size,size,tint);
    });
    x += 4*size;
  }
}

// A walk-up cabinet occupies exactly the two adjacent tall map cells.
// The lower crate beside it remains a separate object with its own lid.
function cabinet(m, detail) {
  const green=rgb(0x536448), door=rgb(0x606f4c), rim=rgb(0x6b785b);
  m.loft([[0,2.1,1.02,.026],[.12,2.1,1.02,.026],[.15,2.04,.96,.02]],rgb(0x858070));
  m.loft([[.15,2.12,1.015,.024],[2.08,2.12,1.015,.024]],green);
  m.loft([[2.07,2.15,1.07,.019],[2.105,2.15,1.07,.019]],coal);
  m.loft([[2.105,2.2,1.1,.02],[2.167,2.2,1.1,.02],[2.2,2.146,1.046,.012]],rim);
  m.patch(0,1.126,.509,2.045,1.85,rubber);
  for (const s of sides) {
    const x=s*.508;
    m.box(x,1.125,.52,.998,1.824,.023,s<0 ? door : green);
    m.patch(x,2.022,.532,.994,.026,coal);
    m.grille(x,.394,.534,.76,detail ? 6 : 4,detail ? .03 : .045,door);
    for (const y of [.44,1.08,1.84]) {
      m.box(.996*s,y,.535,.064,.101,.024,iron);
      if (detail) {
        m.box(1.012*s,y,.547,.018,.12,.018,zinc);
        m.disc(.979*s,y,.548,.009,zinc);
      }
    }
    m.box(.076*s,1.01,.539,.064,.23,.018,rubber);
    m.box(.076*s,1.039,.556,.022,.14,.029,iron);
    m.disc(.076*s,.933,.551,.013,zinc);
  }
  m.warning(.18,1.783,.536,.28);
  if (detail) {
    m.patch(-.803,1.916,.534,.264,.084,coal);
    stencil(m,'TC-08',-.915,1.94,.537,.012,tan);
  }
  for (const turn of [1,3]) {
    m.turn=turn;
    m.patch(0,1.1,1.062,.954,1.78,coal);
    m.patch(0,1.1,1.064,.922,1.749,green);
    m.grille(0,1.764,1.067,.714,detail ? 8 : 5,.03,rim);
    m.grille(0,.467,1.067,.714,detail ? 8 : 5,.03,green);
    if (detail) for (const x of [-.425,.425]) for (const y of [.27,1.932]) m.disc(x,y,1.067,.012,zinc);
  }
  m.turn=2;
  m.patch(0,1.1,.51,.018,1.865,coal);
  for (const s of sides) m.grille(s*.495,1.79,.51,.78,6,.033,rim);
  return m.finish().scale(1/2.2,1/2.2,1/1.1);
}

function container(m, blue, detail) {
  const paint = blue ? 0x3a677a : 0x984636;
  const top=rgb(paint,1.21), panel=rgb(paint), recess=rgb(paint,.63);
  // A continuous folded sheet, including the shadowed return between ribs.
  function corrugate(w,ribs,depth) {
    const pitch=w/ribs;
    for (let i=0;i<ribs;i++) {
      const x=i*pitch-w/2, ridge=depth+.047;
      let a=[x,.105,depth];
      for (const [t,z,c] of [[.15,ridge,panel],[.63,ridge,top],[.78,depth,panel],[1,depth,recess]]) {
        const b=[x+pitch*t,.105,z];
        m.quad(a,b,[b[0],2.488,z],[a[0],2.488,a[2]],c);
        a=b;
      }
    }
  }
  m.box(0,1.3,0,5.75,2.49,2.256,recess);
  for (const turn of [0,2]) {
    m.turn=turn;
    corrugate(5.72, detail ? 22 : 17, 1.132);
    for (const y of [.068,2.532]) {
      m.box(0,y,1.149,5.786,.115,.097,panel);
      for (const s of sides) {
        m.box(2.925*s,y,1.133,.15,.136,.134,iron);
        m.patch(2.925*s,y,1.202,.073,.041,shadow);
        m.patch(2.616*s,y,1.2,.224,.06,yellow);
      }
    }
    for (const s of sides) {
      m.box(2.925*s,1.3,1.137,.148,2.33,.124,top);
      m.patch(s*.95,.074,1.199,.257,.082,rubber);
    }
    if (detail) {
      m.patch(2.205,2.241,1.181,1.054,.217,recess);
      stencil(m,blue ? 'TCU-7014' : 'TCU-6248',1.731,2.302,1.185,.03,tan);
    }
  }
  for (const turn of [1,3]) {
    m.turn=turn;
    m.box(0,1.3,2.889,2.265,2.56,.062,rubber);
    for (const y of [.08,2.521]) m.box(0,y,2.932,2.145,.13,.084,panel);
    if (turn===3) {
      corrugate(2.16,8,2.923);
      continue;
    }
    for (const s of sides) {
      const x=.546*s;
      m.box(x,1.3,2.922,1.058,2.27,.048,panel);
      for (let j=0;j<4;j++) {
        const y=.46+j*.558;
        m.patch(x,y,2.948,.94,.346,recess);
        m.patch(x,y,2.95,.883,.287,top);
        m.box(1.072*s,y,2.965,.181,.085,.049,iron);
      }
      for (const dx of [-.35,.35]) {
        const bar=x+dx;
        m.box(bar,1.3,2.966,.036,2.393,.03,zinc);
        for (const y of [.217,1.213,2.386]) m.box(bar,y,2.972,.083,.074,.051,iron);
        m.box(bar-Math.sign(dx)*.119,.854,2.985,.263,.049,.03,zinc);
      }
    }
    if (detail) {
      m.patch(.55,1.59,2.954,.355,.19,coal);
      for (let j=0;j<4;j++) m.patch(.54,1.652-.038*j,2.957,.298-.04*(j%2),.014,tan);
      m.warning(-.56,1.57,2.953,.226);
    }
  }
  return m.finish().scale(1/6,1/2.6,1/2.4);
}

function concrete(m, barrier, detail) {
  const body = rgb(barrier ? 0xaba89e : 0xa4a094);
  if (barrier) {
    m.loft([[0,2.36,.556,.039],[.027,2.4,.6,.04],[.16,2.4,.6,.04],[.455,2.366,.297,.024],
      [.503,2.364,.275,.026],[.925,2.34,.23,.025],[.95,2.304,.186,.02]],body);
    for (const turn of [0,2]) {
      m.turn=turn;
      for (const s of sides) {
        m.patch(s*.657,.063,.302,.28,.108,coal);
        m.patch(s*.657,.048,.303,.235,.09,shadow);
        m.box(s*.914,.723,.129,.36,.185,.02,rubber);
        for (const x of [-.098,.098]) {
          const left=s*.914+x;
          m.quad([left-.09,.64,.141],[left+.003,.64,.141],[left+.09,.806,.141],[left-.003,.806,.141],yellow);
        }
        if (detail) {
          m.disc(s*.521,.719,.13,.024,iron);
          m.disc(s*.521,.716,.132,.016,rubber);
        }
      }
    }
    return m.finish().scale(1/2.4,1/.95,1/.6);
  }
  m.loft([[0,.94,.94,.023],[.033,1,1,.026],[.964,1,1,.026],[1,.94,.94,.015]],body);
  for (let turn=0;turn<4;turn++) {
    m.turn=turn;
    for (const x of [-.288,.288]) for (const y of [.239,.763]) {
      m.disc(x,y,.501,.016,rgb(0x777469));
      if (detail) m.disc(x,y+.002,.502,.009,coal);
    }
  }
  return m.finish();
}

function crate(m, detail) {
  const shell=rgb(0x66744b), lid=rgb(0x788263), band=rgb(0x484f39);
  m.loft([[0,.92,.92,.055],[.06,.986,.986,.05],[.114,.943,.943,.044],
    [.82,.943,.943,.044],[.842,.967,.967,.043]],shell);
  m.loft([[.839,.979,.979,.04],[.868,.979,.979,.04]],rubber);
  m.loft([[.867,.99,.99,.04],[.967,.99,.99,.04],[1,.925,.925,.03]],lid);
  for (const turn of [0,2]) {
    m.turn=turn;
    for (const x of [-.33,.33]) {
      m.box(x,.511,.481,.072,.932,.022,band);
      m.box(x,.85,.491,.106,.148,.026,iron);
      m.patch(x,.866,.505,.071,.074,rubber);
      m.patch(x,.839,.507,.054,.038,zinc);
    }
    for (let j=0;j<3;j++) m.patch(0,.272+.159*j,.474,.489,.024,band);
    if (detail) stencil(m,'TC-24',-.152,.733,.474,.016,tan);
  }
  for (const turn of [1,3]) {
    m.turn=turn;
    m.patch(0,.585,.474,.352,.154,band);
    m.patch(0,.585,.475,.291,.088,shadow);
    m.box(0,.622,.482,.259,.032,.03,iron);
    if (detail) for (const s of sides) m.disc(.155*s,.59,.477,.013,zinc);
  }
  return m.finish();
}

function basket(m, detail) {
  const shell=rgb(0x968661), rim=rgb(0x756748);
  m.loft([[0,.967,.967,.027],[.157,.988,.988,.034],[.59,1,1,.04],
    [.884,.986,.986,.033],[.958,.971,.971,.025]],shell);
  for (let turn=0;turn<4;turn++) {
    m.turn=turn;
    m.box(.479,.502,.479,.025,.996,.025,iron);
    m.box(0,.972,.483,.972,.039,.023,rim);
    m.patch(0,.979,.497,.957,.009,zinc);
  }
  // Half-buried pieces of aggregate on the open top.
  const rng=mulberry32(271);
  for (let i=0;i<(detail ? 27 : 8);i++) {
    const x=(rng()-.5)*.82, z=(rng()-.5)*.82, r=.022+.042*rng();
    const tint = rgb(i%3 ? 0x968366 : 0xa79572,.53+.71*rng());
    const k=m.point(x,.971+.027*rng(),z,tint);
    for (let j=0;j<5;j++) {
      const a=j*Math.PI*.4;
      m.point(x+r*Math.sin(a),.951,z+r*Math.cos(a),rim);
      m.ix.push(k,k+1+j,k+1+(j+1)%5);
    }
  }
  return m.finish();
}

export function fixtureGeometry(key, quality) {
  const m = new Fixture(), detail = quality!=='low';
  switch (key) {
    case 'cabinet': return cabinet(m,detail);
    case 'container':
    case 'container-blue': return container(m,key==='container-blue',detail);
    case 'block':
    case 'barrier': return concrete(m,key==='barrier',detail);
    case 'crate': return crate(m,detail);
    case 'hesco': return basket(m,detail);
    default: throw new Error('Unknown fixture ' + key);
  }
}

// Bias the shared dirt field along the vertical axis for rain tracks. Project
// it in world metres, so small pieces of trim don't stretch the surface detail
// and two instances of the same shape do not acquire identical stains.
export function fixtureMaterial(finish, noise, quality) {
  const paint=finish==='paint', wire=finish==='wire';
  const mat=new THREE.MeshStandardMaterial({
    vertexColors:true, map:noise, bumpMap:quality==='low' ? null : noise,
    bumpScale:paint ? .003 : .012, roughness:paint ? .67 : .88, metalness:paint ? .16 : .025
  });
  mat.customProgramCacheKey = () => 'fixture/' + finish;
  mat.onBeforeCompile = s => {
    const varying = 'varying vec4 panel;\n';
    s.vertexShader = varying + s.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      vec3 p = (instanceMatrix * vec4(position, 1.)).xyz;
      bool horizontal = abs(normal.y) > .78;
      // Project along the face, including the diagonal returns on the ribs.
      // Summing X and Z directly would stretch a 45-degree face to one texel.
      mat3 axes = mat3(instanceMatrix);
      vec2 scale2 = vec2(dot(axes[0],axes[0]),dot(axes[2],axes[2]));
      vec2 axis = abs(mat2(axes[0].xz,axes[2].xz)*(normal.xz/scale2));
      float u = (axis.x>axis.y ? p.z : p.x) + dot(instanceMatrix[3].xz,vec2(.37,.73));
      vMapUv = (horizontal ? p.xz : vec2(u,p.y))*.74;
      #ifdef USE_BUMPMAP
        vBumpMapUv = vMapUv;
      #endif
      vec2 side = abs(normal.x)>.65 ? position.zx : position.xz;
      panel = vec4(side.x, position.y, abs(normal.y), side.y);
    `);
    s.fragmentShader = varying + s.fragmentShader
      .replace('#include <map_fragment>', '')
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        vec4 grit = texture2D(map,vMapUv);
        vec4 rain = texture2D(map,vMapUv*vec2(3.1,.28));
        float base = 1.-smoothstep(.01,.23,panel.y+grit.r*.06);
        float border = panel.z>.78 ? .5-max(abs(panel.x),abs(panel.w)) :
          min(.5-min(abs(panel.x),abs(panel.w)),min(panel.y,1.-panel.y));
        float edge = 1.-smoothstep(.003,.064,border);
        float streak = smoothstep(.53,.84,rain.r+.25*grit.r-.14)*(1.-.7*panel.z);
        float chip = smoothstep(.79,.92,grit.r+.39*(grit.g-.5)+.23*edge);
        diffuseColor.rgb *= (.77+.48*grit.r+.42*(grit.g-.5))*(1.-.39*base-.42*streak);
        ${paint ? `
          vec3 rust = mix(vec3(.086,.035,.016),vec3(.37,.194,.084),grit.g);
          diffuseColor.rgb = mix(diffuseColor.rgb, rust, .32*streak*base+.82*chip);
          diffuseColor.rgb += .046*edge*max(0.,grit.g-.4);
        ` : `
          diffuseColor.rgb *= 1. + .34*(rain.b-.5) - .41*chip - .55*grit.a;
          diffuseColor.rgb *= mix(vec3(1.),vec3(.86,.73,.57),base);
        `}
        ${wire ? `
          vec2 lattice = vec2(panel.x+.5,panel.y)*vec2(15.,14.);
          vec2 dist = abs(fract(lattice+.5)-.5);
          vec2 width = max(fwidth(lattice), vec2(.001));
          vec2 lines = (1.-smoothstep(vec2(.014),.046+.55*width,dist))
                       * (1.-smoothstep(vec2(.12),vec2(.55),width));
          float wire = max(lines.x,lines.y)*(1.-step(.94,panel.y))*(1.-step(.65,panel.z));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.078,.072,.058)*(grit.r+.44),wire);
        ` : ''}
      `);
  };
  return mat;
}
