// Roadside vehicles. A single prototype per class is split by material so
// paint remains tintable and the detailed trim can still be culled by sector.
import * as THREE from '../vendor/three.module.min.js';
import { mulberry32 } from './core.js';
import { Model } from './prop-model.js';
import { AXLES, WHEEL, onFlank, shell, wreck } from './car-body.js';

const {sin,cos,PI} = Math;
const sides = [-1,1];
const color = hex => new THREE.Color(hex);
const paint = color(0xffffff), rubber = color(0x1a1a1d), tyre = color(0x222125);
const chrome = color(0xb1b0a9), steel = color(0x636469), glassTint = color(0x152735);
const tail = color(0x9f1e14), amber = color(0xff9b39), lamp = color(0xffebce);

// The wide gaps between marked UV islands keep them distinguishable without
// per-face material groups. Ordinary parts use the model's metric UVs.
const HUB=20, PLATE=22, FRONT=24, REAR=26, GRILLE=28, ROUTE=30, VENT=32;
function panel(m, a,b,c,d, tint, tag=0, span=1) {
  m.face(m.point(...a,tint,tag,0),m.point(...b,tint,tag+span,0),
    m.point(...c,tint,tag+span,1),m.point(...d,tint,tag,1));
}
function flank(m,s,x,y,z,w,h,tint,tag=0) {
  const u=x-w*s/2, v=x+w*s/2;
  panel(m,[u,y-h/2,z*s],[v,y-h/2,z*s],[v,y+h/2,z*s],[u,y+h/2,z*s],tint,tag);
}
function end(m,s,x,y,z,w,h,tint,tag=0) {
  const a=z+w*s/2,b=z-w*s/2;
  panel(m,[s*x,y-h/2,a],[s*x,y-h/2,b],[s*x,y+h/2,b],[s*x,y+h/2,a],tint,tag);
}

// A row gives height, rear/front extents, half-width and the two ends of the
// straight side panel. Quarter ellipses turn the corners into each bumper.
function skin(m, rows, steps, tint, open=false, lid=!open) {
  let last;
  for(const [y,rear,nose,width,start,stop,cut] of rows) {
    const ring=[];
    for(const s of [1,-1]) {
      for(let i=0;i<=steps;i++) {
        const a=i*PI/(2*steps), x=s===1 ? start : stop;
        ring.push([x+(s===1?rear-start:nose-stop)*cos(a),y,s*(width-cut+cut*sin(a))]);
      }
      for(let i=0;i<=steps;i++) {
        const a=i*PI/(2*steps), x=s===1 ? stop : start;
        ring.push([x+(s===1?nose-stop:rear-start)*sin(a),y,s*(width-cut+cut*cos(a))]);
      }
    }
    if(last) {
      const lower=last.map(p=>m.point(...p,tint)), upper=ring.map(p=>m.point(...p,tint));
      for(let i=0;i<ring.length;i++) {
        if(open && i%(ring.length/2)===steps) continue;
        const j=(i+1)%ring.length;
        m.face(lower[i],lower[j],upper[j],upper[i]);
      }
    }
    last=ring;
  }
  if(lid) {
    const top=last.map(p=>m.point(...p,tint));
    for(let i=1;i<top.length-1;i++) m.ix.push(top[0],top[i],top[i+1]);
  }
}

function wheel(m,x,r,offset,s,steps,bare=false) {
  // A rolled shoulder, raised sidewall and bright bead enclose a recessed
  // wheel face. The alloy spokes and lugs are resolved only at screen size.
  const profile=bare ? [[.94,-.72,wire],[1,-.66,wire],[.90,-.4,wire],[.90,-.16,wire],[1,-.02,wire],[.93,0,wire],[.88,-.1,soot]] : [[.97,-.59,tyre],[1,-.115,tyre],[.92,-.036,tyre],
    [.68,0,rubber],[.62,.004,chrome],[.58,-.056,steel]];
  // wreck() lets a burnt body settle by this much; its rims stay on the road.
  const rise=r+(bare ? .075 : 0);
  let last;
  for(const [rad,bias,tint] of profile) {
    const ring=[];
    for(let i=0;i<steps;i++) {
      const a=i*2*PI*s/steps;
      ring.push(m.point(x+r*rad*cos(a),rise+r*rad*sin(a),s*(offset+r*bias),tint));
    }
    if(last) for(let i=0;i<steps;i++) {
      const j=(i+1)%steps;
      m.face(last[i],last[j],ring[j],ring[i]);
    }
    last=ring;
  }
  if (bare) {
    // Five thick spokes remain of the wheel.
    for (let i=0;i<5;i++) m.box(x+r*.46*cos(i*1.2566),rise+r*.46*sin(i*1.2566),s*(offset-r*.16),r*.92,r*.24,r*.1,wire,i*1.2566);
    return;
  }
  const center=m.point(x,r,s*(offset-r*.056),chrome,HUB+.5,.5);
  const disc=[];
  for(let i=0;i<steps;i++) {
    const a=i*2*PI*s/steps;
    disc.push(m.point(x+r*.58*cos(a),rise+r*.58*sin(a),s*(offset-r*.056),
      chrome,HUB+.5+.5*cos(a),.5+.5*sin(a)));
  }
  for(let i=0;i<steps;i++) m.ix.push(center,disc[i],disc[(i+1)%steps]);
}

function chassis(body,trim,bus,steps,low,burnt=false) {
  const r=bus ? .505 : .331, w=bus ? 1.28 : .932;
  const limit=bus ? 5.18 : 1.91, top=bus ? 1.13 : .755, base=bus ? .235 : .174;
  const axles=bus ? [-3.18,3.25] : [-1.371,1.371];
  const length=bus ? 5.465 : 2.17;
  const rings=[
    [base,-length+.07,length-.075,w,-limit,limit,.24],
    [base+.096,-length,length,w,-limit,limit,.22],
    [top-.21,-length-.011,length+.012,w,-limit,limit,.2],
    [top,-length+.009,length-.016,w,-limit,limit,.21],
  ];
  skin(body,rings,low?1:3,paint,true);
  trim.box(0,base+.19,0,limit*2+.08,.37,2*w-.43,rubber);
  for(const s of sides) {
    const profile=[[-limit,base]];
    for(const x of axles) {
      const bore=r+.05;
      profile.push([x-bore-.008,base]);
      for(let i=0;i<=steps/2;i++) {
        const a=i*2*PI/steps;
        profile.push([x-bore*cos(a),r+bore*sin(a)]);
      }
      profile.push([x+bore+.008,base]);
      wheel(trim,x,burnt ? r*.74 : r,w-.007,s,steps,burnt);
    }
    profile.push([limit,base]);
    const section=profile.map(([x,y])=>{
      return [body.point(x,y,s*w,paint),body.point(x,top,w*s,paint),
        trim.point(x,y,s*(w+.002),rubber),trim.point(x,y+.017,s*(w+.003),rubber)];
    });
    for(let i=1;i<section.length;i++) {
      const [a,b,c,d]=section[i-(s>0?1:0)], [e,f,g,h]=section[i-(s<0?1:0)];
      body.face(a,e,f,b);
      trim.face(c,g,h,d);
    }
    flank(trim,s,0,base+.04,w+.005,bus?4.95:1.95,.076,rubber);
  }
}

const soot = color(0x2a2623), seat = color(0x1d1b1c), wire = color(0x4a3a30);

// A thin strip that follows the side of the body through the given [x, height share] points.
function shutLine(m,s,points,width,tint) {
  for (let i=1;i<points.length;i++) {
    const [a,b]=[points[i-1],points[i]].map(p=>onFlank(...p));
    const dx=b[0]-a[0], dy=b[1]-a[1], k=width/2/Math.hypot(dx,dy), n=[-dy*k,dx*k];
    const q=[[a[0]-n[0],a[1]-n[1],a[2]*s],[b[0]-n[0],b[1]-n[1],b[2]*s],[b[0]+n[0],b[1]+n[1],b[2]*s],[a[0]+n[0],a[1]+n[1],a[2]*s]];
    if (s<0) q.reverse();
    panel(m,...q,tint);
  }
}

function passenger(body,trim,glass,{style,detail,burnt}) {
  const tints={paint,trim:rubber,glass:glassTint,front:lamp,rear:tail,grille:rubber,vent:rubber};
  const tags={front:FRONT,rear:REAR,grille:GRILLE,vent:VENT};
  const shaded=shell([body,trim,glass],style,detail,burnt?{...tints,front:soot,rear:soot}:tints,burnt?{}:tags,burnt);
  // Dark underbody and wheel housings close the arches.
  trim.box(0,.31,0,3.9,.26,1.24,rubber);
  for (const x of AXLES) trim.box(x,.45,0,.8,.5,1.3,rubber);
  trim.box(0,.225,0,3.5,.05,1.72,rubber);
  for (const s of sides) {
    for (const x of AXLES) {
      if (burnt) {
        // Bare rims standing in what is left of the tyre
        wheel(trim,x,.232,.885,s,detail?16:12,true);
      } else wheel(trim,x,WHEEL,.917,s,detail>1?28:detail?16:12);
    }
    if (!detail) continue;
    const lines=[[.94,.97],[.955,.72],[.93,.16]], mid=[[-.125,.98],[-.125,.16]];
    const rear=[[-1.05,.98],[-1.0,.74],[-.93,.55]];
    for (const line of [lines,mid,rear]) shutLine(trim,s,line,.009,rubber);
    shutLine(trim,s,[[.93,.165],[-.86,.165]],.008,rubber);
    if (burnt) continue;
    shutLine(trim,s,[[1.0,.245],[-.95,.245]],.012,chrome);
    for (const x of [-.86,.02]) {
      const [,y,z]=onFlank(x,.86);
      trim.box(x,y,z*s-.004*s,.19,.024,.026,chrome);
      trim.box(x,y-.021,z*s-.012*s,.15,.024,.02,rubber);
    }
    // Mirrors on a short foot, with a painted shell
    trim.box(.80,.955,.868*s,.05,.03,.07,rubber);
    body.box(.79,1.012,.897*s,.115,.098,.098,paint);
    trim.box(.728,1.012,.897*s,.012,.078,.08,steel);
    flank(trim,s,1.80,.705,.936*.985,.1,.022,amber);
    if (detail>1) {
      for (const [x0,f0,x1,f1] of [[-1.53,.92,-1.40,.92],[-1.40,.92,-1.40,.76],[-1.40,.76,-1.53,.76],[-1.53,.76,-1.53,.92]]) shutLine(trim,s,[[x0,f0],[x1,f1]],.006,rubber);
      // Wipers rest on the lower edge of the windscreen.
      panel(trim,[1.0,.962,.10*s+.05],[1.0,.962,.10*s-.012],[.90,1.012,.60*s-.012],[.90,1.012,.60*s+.0],rubber);
    }
  }
  if (burnt) {
    // Liners between the wheels and the open boot
    for (const x of AXLES) for (const s of sides) for (let i=0;i<8;i++) {
      const at=k=>[x+(WHEEL+.06)*cos(k*PI/8),WHEEL+(WHEEL+.06)*sin(k*PI/8)], [a,b]=at(i), [c,d]=at(i+1);
      panel(trim,[a,b,s*.60],[a,b,s*.90],[c,d,s*.90],[c,d,s*.60],soot);
    }
    // The cabin is open now: seat frames, a bare dashboard and a steering column.
    for (const [x,w] of [[.18,.44],[-.86,1.2]]) for (const s of w>1?[0]:sides) {
      trim.box(x,.47,s*.36,.46,.09,w,seat);
      trim.box(x-.25,.76,s*.36,.07,.56,w,seat,.16);
      for (const k of [-.3,0,.3]) trim.box(x-.2,.78,s*.36+k*w,.022,.6,.022,wire,.16);
    }
    trim.box(.79,.80,0,.24,.17,1.36,seat);
    trim.box(.56,.88,.36,.03,.03,.3,wire,.5);
    return shaded;
  }
  for (const s of sides) {
    end(trim,s,2.1925,.50,0,.44,.15,rubber);
    end(trim,s,2.196,.50,0,.426,.134,paint,PLATE);
  }
  if (detail) {
    end(trim,1,2.192,.612,0,.085,.05,chrome);
    // Joint between the bumper and the tailgate
    for (const y of [.345,.665]) end(trim,-1,2.1925,y,0,.94,.007,rubber);
    end(trim,-1,2.1,.80,0,.86,.028,chrome);
    trim.box(-.2,1.447,0,.05,.004,.9,rubber);
  }
  return shaded;
}

// What fire leaves of a bus: the shell, roof hoops, a floor and rows of seat frames.
function gutted(body,trim,low) {
  const cuts=low?1:3;
  skin(body,[[1.13,-5.456,5.449,1.28,-5.18,5.18,.21],[1.36,-5.45,5.454,1.283,-5.16,5.16,.214]],cuts,paint,false,false);
  skin(body,[[2.62,-5.42,5.38,1.27,-5.19,5.13,.2],[2.797,-5.443,5.406,1.278,-5.17,5.12,.226],
    [2.916,-5.402,5.346,1.245,-5.14,5.087,.208],[2.977,-5.30,5.245,1.143,-5.07,4.98,.182]],cuts,paint);
  trim.box(0,.60,0,10.5,.06,2.4,soot);
  for(const x of [-3.18,3.25]) for(const s of sides) trim.box(x,.86,s*.98,1.22,.5,.5,soot);
  for(const s of sides) {
    for(let i=0;i<=8;i++) {
      if(s===1 && (i===4 || i===8)) continue;                // the two doorways
      trim.box(-5.1+i*1.275,2.0,s*1.245,.07,1.34,.05,wire,.03*Math.sin(i*2.3+s));
    }
    for(const x of [-5.40,5.36]) trim.box(x,2.0,s*1.0,.07,1.34,.09,wire);
    trim.box(0,1.385,s*1.265,10.2,.05,.05,wire);
    if(low) continue;
    trim.box(0,2.38,s*.62,9.6,.03,.03,wire,.004*s);           // grab rails
    for(let i=0;i<7;i++) {
      const x=-4.35+i*1.12, z=s*.72, lean=.14+.07*Math.sin(i*4.1+s);
      if(s===1 && i===4) continue;
      trim.box(x,1.02,z,.42,.05,.86,seat,.05*Math.sin(i*3.7));
      for(const k of [-.40,0,.40]) { trim.box(x-.24,1.36,z+k,.028,.7,.028,wire,lean); trim.box(x-.02,.82,z+k,.028,.4,.028,wire); }
      for(const y of [1.25,1.48,1.69]) trim.box(x-.24-(y-1.36)*lean,y,z,.026,.026,.86,wire);
    }
  }
  if(low) return;
  trim.box(4.9,1.18,-.1,.42,.36,1.9,seat); trim.box(4.55,1.42,-.6,.035,.035,.44,wire,.6);
  trim.box(4.0,1.05,-.6,.45,.06,.46,seat); trim.box(3.78,1.4,-.6,.05,.7,.46,wire,.12);
  // Panels of the ceiling hang down.
  trim.box(-1.7,2.44,.2,1.5,.02,1.1,seat,.34); trim.box(2.3,2.52,-.35,1.1,.02,.8,seat,-.27);
}

function transit(body,trim,glass,low) {
  const cuts=low?1:3, ivory=color(0xd4d0be);
  skin(body,[[1.13,-5.456,5.449,1.28,-5.18,5.18,.21],
    [1.36,-5.45,5.454,1.283,-5.16,5.16,.214]],cuts,paint);
  skin(glass,[[1.35,-5.46,5.45,1.264,-5.21,5.21,.211],
    [2.853,-5.412,5.364,1.264,-5.196,5.134,.193]],cuts,glassTint);
  skin(trim,[[2.797,-5.443,5.406,1.278,-5.17,5.12,.226],
    [2.916,-5.402,5.346,1.245,-5.14,5.087,.208],
    [2.977,-5.30,5.245,1.143,-5.07,4.98,.182]],cuts,ivory);
  trim.box(-.65,3.034,0,4.13,.132,1.762,steel);
  for(const s of sides) {
    flank(trim,s,0,1.238,1.285,10.43,.225,ivory);
    flank(trim,s,0,1.084,1.285,10.46,.047,amber);
    flank(trim,s,0,1.367,1.279,10.38,.059,rubber);
    flank(trim,s,0,2.457,1.273,10.41,.046,rubber);
    flank(trim,s,0,2.818,1.286,10.47,.058,steel);
    for(let i=0;i<=8;i++) {
      const x=-5.136+i*1.281;
      flank(trim,s,x,2.08,1.276,.081,1.46,rubber);
      if (!low && Math.abs(x)<2.57) flank(trim,s,x,.685,1.285,.013,.808,rubber);
      if (i%2===0) flank(trim,s,x,2.84,1.287,.074,.044,amber);
    }
    // Paired folding doors on the kerb side. Short windows on the end bays.
    if (s===1) for (const x of [.63,4.482]) {
      flank(trim,s,x,1.512,1.291,1.263,2.423,rubber);
      for (const offset of [-.282,.282]) {
        flank(glass,s,x+offset,1.655,1.295,.488,1.96,glassTint);
        flank(trim,s,x+offset,.51,1.298,.408,.053,amber);
      }
    }
    flank(trim,s,-4.493,.723,1.283,1.061,.537,rubber,VENT);
    flank(trim,s,-3.7,2.56,1.281,2.371,.313,rubber,ROUTE);
    end(trim,1,5.48,.774,.827*s,.471,.233,rubber);
    end(trim,1,5.49,.791,.827*s,.418,.157,lamp,FRONT);
    end(trim,-1,5.483,.881,.943*s,.16,.583,tail,REAR);
    end(trim,1,5.465,2,.995*s,.096,1.37,rubber);
    if (!low) {
      end(trim,1,5.47,1.552,.491*s,.739,.023,rubber);
      panel(trim,[5.469,1.387,.057*s+.012],[5.469,1.387,.057*s-.012],
        [5.469,1.553,.492*s-.012],[5.469,1.553,.492*s+.012],rubber);
      flank(trim,s,-.65,3.044,.884,3.813,.078,rubber,VENT);
      flank(trim,s,3.099,1.226,1.289,.565,.162,steel,GRILLE);
      flank(trim,s,-4.245,.376,1.282,.183,.063,amber);
      end(trim,1,5.47,2.89,.915*s,.114,.043,amber);
      end(trim,-1,5.46,2.88,.935*s,.114,.04,tail);
    }
    end(trim,s,5.488,.363,0,2.081,.195,rubber);
    end(trim,s,5.494,.486,0,.466,.146,paint,PLATE);
  }
  end(trim,1,5.431,2.572,0,1.826,.314,rubber,ROUTE);
  end(trim,1,5.479,.919,0,1.064,.142,rubber,GRILLE);
  end(trim,-1,5.487,.901,0,1.325,.512,rubber,VENT);
}

// +X is the front. All optional detail fits the same map-space envelope.
// style: hatch or sedan. burnt: no glass, dented panels and bare rims, drawn with vehicleMaterials().burnt.
export function vehicle(bus, quality='medium', {style='hatch', burnt=false, far=false}={}) {
  const body=new Model(), trim=new Model(), glass=new Model();
  const low=quality==='low'||far, steps=low?12:quality==='high'?24:16;
  let shaded;
  if(bus) { chassis(body,trim,bus,steps,low,burnt); burnt ? gutted(body,trim,low) : transit(body,trim,glass,low); }
  else shaded=passenger(body,trim,glass,{style,detail:low?0:quality==='high'?2:1,burnt});
  const parts=(burnt ? [body,trim] : [body,trim,glass]).map(m=>{
    const geo=m.finish();
    // Neighbouring cells of paint, glass and lamps share one smooth surface.
    if(!burnt) for(const [k,...n] of shaded?.get(m) ?? []) geo.attributes.normal.setXYZ(k,...n);
    const fleet=new Float32Array(geo.attributes.position.count);
    if(bus) fleet.fill(1);
    geo.setAttribute('fleet',new THREE.BufferAttribute(fleet,1));
    if(burnt) wreck(geo,bus?3:style==='sedan'?1:2);
    return geo;
  });
  return parts;
}

// A single small linear texture packs road dust, vertical rain trails,
// lettering and surface grain for all three instanced materials.
function vehicleAtlas() {
  const rng=mulberry32(291);
  const size=256, pixels=new Uint8Array(size*size*4);
  const grain=Float32Array.from({length:size*size},rng);
  const rand=(x,y)=>grain[(x&255)+((y&255)<<8)];
  const mix=(a,b,t)=>a+(b-a)*t;
  function noise(x,y) {
    const i=Math.floor(x), j=Math.floor(y);
    return mix(mix(rand(i,j),rand(i+1,j),x-i),mix(rand(i,j+1),rand(i+1,j+1),x-i),y-j);
  }
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const n=(y*size+x)*4, a=rand(x,y);
    pixels[n]=Math.floor(255*(.31*noise(x/8,y/8)+.39*noise(x/3,y/3)+.3*a));
    pixels[n+1]=Math.floor(255*(.26*noise(x/3,y/29)+.74*noise(x,y/41)));
    pixels[n+3]=Math.floor(255*a);
  }
  // Compact five-column letterforms for the public route and mock plates.
  const glyphs={
    '0':[14,17,19,21,25,17,14],'1':[4,12,4,4,4,4,14],'2':[14,17,1,2,4,8,31],
    '3':[30,1,1,14,1,1,30],'4':[2,6,10,18,31,2,2],'5':[31,16,16,30,1,1,30],
    '6':[14,16,16,30,17,17,14],'7':[31,1,2,4,8,8,8],'8':[14,17,17,14,17,17,14],
    '9':[14,17,17,15,1,1,14],'-':[0,0,0,14,0,0,0],A:[14,17,17,31,17,17,17],
    C:[14,17,16,16,16,17,14],F:[31,16,16,30,16,16,16],H:[17,17,17,31,17,17,17],
    I:[14,4,4,4,4,4,14],L:[16,16,16,16,16,16,31],T:[31,4,4,4,4,4,4],
    Y:[17,17,10,4,4,4,4],
  };
  function print(text,x0,y0,scale) {
    for (const c of text) {
      if (glyphs[c]) for(let y=0;y<7*scale;y++) for(let x=0;x<5*scale;x++) {
        if (glyphs[c][Math.floor(y/scale)] & (16>>Math.floor(x/scale))) {
          pixels[((y0+7*scale-1-y)*size+x+x0)*4+2]=255;
        }
      }
      x0+=scale*6;
    }
  }
  for(let i=0;i<8;i++) print('TCF-'+(2308+i*911),17,5+24*i,2);
  print('75 CITY HALL',22,215,3);
  const atlas=new THREE.DataTexture(pixels,size,size);
  atlas.wrapS=atlas.wrapT=THREE.RepeatWrapping;
  atlas.magFilter=THREE.LinearFilter;
  atlas.minFilter=THREE.LinearMipmapLinearFilter;
  atlas.generateMipmaps=true;
  atlas.needsUpdate=true;
  return atlas;
}

const surfaceGLSL=`
  varying vec3 localPoint;
  varying vec4 detail;
  varying vec3 cabinView;
`;

const glassGLSL=`
  vec3 V=inverseTransformDirection(normalize(vViewPosition),viewMatrix);
  vec3 N=inverseTransformDirection(normal,viewMatrix);
  vec3 ray=reflect(-V,N);
  float angle=atan(ray.x,-ray.z);
  float street=floor(angle*7.4);
  float roof=.136+.46*fract(street*.623+street*street*.186);
  float light=pow(max(0.,dot(ray,normalize(vec3(-.105,.149,-1.)))),10.);
  float h=ray.y-.085*abs(N.y)+.018*(surface.r-.5);
  vec3 sky=mix(vec3(.288,.258,.266),vec3(.044,.079,.142),smoothstep(.15,.88,h));
  sky+=vec3(1.05,.318,.049)*light;
  vec2 bays=vec2(angle*46.,h*35.);
  vec2 cell=floor(bays);
  float window=step(.94,fract(dot(cell,vec2(.1073,.684))+.117*cell.x*cell.y));
  window*=step(.3,fract(bays.x))*step(.56,fract(bays.y));
  vec3 buildings=vec3(.016,.024,.039)*(.7+.7*fract(.432*street))+
    vec3(.075,.038,.013)*window+.23*sky;
  vec3 city=mix(buildings,sky,smoothstep(roof-.12,roof+.12,h));
  // Project the sight line through the smoked glass onto the seats, their
  // headrests and the far window. Keep this layer opaque for stable depth.
  vec3 seat=localPoint+normalize(cabinView)*.39;
  float edge=mix(.754-.26*(localPoint.y-.88),1.139,detail.w);
  float sideWindow=smoothstep(edge-.011,edge+.011,abs(localPoint.z));
  float u=mix(abs(seat.z)-.39,min(abs(seat.x-.19),abs(seat.x+.83)),sideWindow);
  float y=seat.y;
  float silhouette;
  if(detail.w>.5) {
    u=mix(abs(seat.z)-.62,fract(seat.x*.86)-.5,sideWindow);
    silhouette=(1.-smoothstep(1.68,1.739,y))*(1.-smoothstep(.228,.26,abs(u)));
    silhouette=max(silhouette,1.-smoothstep(.012,.026,abs(u-.24)));
    silhouette=max(silhouette,smoothstep(2.26,2.34,y));
  } else {
    vec2 rest=max(abs(vec2(u,y-1.083))-vec2(.088,.042),vec2(0.));
    silhouette=1.-smoothstep(.018,.052,length(rest));
    silhouette=max(silhouette,(1.-smoothstep(.985,1.018,y))*(1.-smoothstep(.193,.238,abs(u))));
    silhouette=max(silhouette,smoothstep(1.17,1.238,y));
    silhouette=max(silhouette,1.-smoothstep(.81,.878,y));
  }
  float transmission=1.-silhouette;
  float fresnel=pow(1.-clamp(dot(V,N),0.,1.),3.);
  vec3 cabin=vec3(.004,.006,.009)+transmission*vec3(.012,.016,.019);
  outgoingLight=cabin+city*(.137+.33*fresnel)*(.79+.42*surface.r);
  outgoingLight+=min(totalSpecular,vec3(.29,.241,.192))*.29;
`;

const trimGLSL=`
  float selector=2.*floor(detail.x*.5);
  vec2 st=vec2(detail.x-selector,detail.y);
  if (selector==20.) {
    vec2 p=2.*st-1.;
    float r=length(p), a=atan(p.y,p.x);
    float repeats=detail.w>.5?8.:detail.z>.55?5.:6.;
    float phase=a*repeats;
    float spoke=smoothstep(.74,.86,cos(phase+.34*r));
    float lug=length(vec2(r-.28,.3*abs(sin(phase*.5))));
    float metal=max(spoke,1.-smoothstep(.31,.36,r));
    float glint=.52+.26*cos(a-1.)+.16*cos(phase+.61);
    vec3 rotor=vec3(.027,.024,.021)*(.65+.32*sin(r*38.))*(1.-smoothstep(.74,.83,r));
    vec3 hub=mix(vec3(.009,.01,.014)+rotor,vec3(.31,.324,.36)*glint,metal);
    hub=mix(hub,vec3(.034),1.-smoothstep(.018,.056,lug));
    hub+=vec3(.34)*(1.-smoothstep(.006,.023,abs(r-.144)));
    if(detail.w>.5) {
      float hole=1.-smoothstep(.095,.135,length(vec2(r-.743,.21*sin(phase*.5))));
      float dish=.143+.063*sin(13.*r)+.043*sin(a)*r;
      hub=mix(vec3(dish),vec3(.007),max(hole,1.-smoothstep(.021,.064,lug)));
    }
    outgoingLight=hub*(.61+.45*surface.r);
  } else if (selector==22.) {
    float row=floor(detail.z*8.);
    float text=texture2D(finishAtlas,vec2(st.x*.5,(row+st.y)*.09375)).b;
    outgoingLight=mix(vec3(.399,.375,.334),vec3(.012),smoothstep(.14,.58,text))*(.78+.29*surface.r);
  } else if (selector==24. || selector==26.) {
    float head=selector==24.?1.:0.;
    float band=1.-smoothstep(.028,.075,abs(st.y-.28));
    vec2 p=vec2(fract(st.x*2.)-.5,st.y-.56);
    float lens=1.-smoothstep(.28,.41,length(p*vec2(1.24,1.)));
    float shine=pow(max(0.,1.-length((p-vec2(-.08,.09))*3.7)),3.);
    vec3 light=mix(vec3(.34,.011,.007),vec3(.26,.255,.236),head);
    outgoingLight=light*(.36+.64*lens+.53*band+.41*st.y)+shine*.47;
    outgoingLight*=.81+.19*cos(st.x*94.)*cos(st.y*25.);
  } else if(selector==28. || selector==32.) {
    float slat=smoothstep(.65,.9,fract(st.y*7.));
    outgoingLight=vec3(.007,.008,.01)+vec3(.045)*slat;
    if(selector==28.) {
      vec2 p=(st-.5)*vec2(3.2,1.);
      outgoingLight+=vec3(.25)*(1.-smoothstep(.012,.052,abs(length(p)-.246)));
    }
  } else if(selector==30.) {
    float text=texture2D(finishAtlas,vec2(st.x,(205.+40.*st.y)/256.)).b;
    outgoingLight=vec3(.006,.009,.008)+vec3(.96,.377,.046)*text;
  }
`;

function finish(kind,atlas,quality) {
  const body=kind==='paint', glass=kind==='glass';
  const mat=new THREE.MeshStandardMaterial({
    vertexColors:true, roughness:body ? .222 : glass ? .15 : .42,
    metalness:body ? .39 : glass ? .18 : .25,envMapIntensity:glass ? 1.2 : 1
  });
  mat.customProgramCacheKey=()=> 'street-'+kind+'-'+quality;
  mat.onBeforeCompile=shader=>{
    shader.uniforms.finishAtlas={value:atlas};
    shader.vertexShader=surfaceGLSL+'attribute float fleet;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        // A stable seed per vehicle, shared by all of its batches.
        #ifdef USE_INSTANCING
          vec3 centre=instanceMatrix[3].xyz;
          mat3 basis=mat3(instanceMatrix);
        #else
          vec3 centre=modelMatrix[3].xyz;
          mat3 basis=mat3(modelMatrix);
        #endif
        float seed=fract(dot(centre.xz,vec2(.293,.443)));
        localPoint=position;
        detail=vec4(uv,seed,fleet);
        cabinView=transformed-(cameraPosition-centre)*basis;
      `);
    shader.fragmentShader=surfaceGLSL+'uniform sampler2D finishAtlas;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 sheet=vec2(localPoint.x+localPoint.z,localPoint.y);
        vec4 surface=texture2D(finishAtlas,sheet*vec2(.64,.827)+detail.z);
        float grime=(1.-smoothstep(.18,.68+surface.r*.38,localPoint.y))*(.35+.65*surface.a);
        float trail=smoothstep(.49,.92,surface.g);
        ${body?`
          diffuseColor.rgb*=.86+.25*surface.r-.084*trail;
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.109,.078,.054)*surface.r,grime*.69);
        `:''}
      `)
      .replace('#include <roughnessmap_fragment>',`
        float roughnessFactor=clamp(roughness+.21*grime+.092*(surface.g-.5),.104,.87);
      `)
      .replace('#include <opaque_fragment>',`
        ${glass ? glassGLSL : body ? '' : trimGLSL}
        outgoingLight*=1.-.074*trail;
        #include <opaque_fragment>
      `);
  };
  return mat;
}

// Bare steel after a fire: soot where the flames stood, orange rust on the outside and pale ash on top.
function charred(atlas,quality) {
  const mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.93,metalness:.12,side:THREE.DoubleSide,envMapIntensity:.5});
  mat.customProgramCacheKey=()=>'street-burnt-'+quality;
  mat.onBeforeCompile=shader=>{
    shader.uniforms.finishAtlas={value:atlas};
    shader.vertexShader=surfaceGLSL+'attribute float fleet;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 centre=instanceMatrix[3].xyz;
      #else
        vec3 centre=modelMatrix[3].xyz;
      #endif
      localPoint=position;
      detail=vec4(uv,fract(dot(centre.xz,vec2(.293,.443))),fleet);
      cabinView=vec3(0.);
    `);
    shader.fragmentShader=surfaceGLSL+'uniform sampler2D finishAtlas;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        // Laid on from three sides, so no face is seen edge-on by the pattern.
        vec3 facing=abs(normalize(cross(dFdx(localPoint),dFdy(localPoint)))); facing*=facing; facing*=facing; facing/=facing.x+facing.y+facing.z;
        vec4 broad=facing.x*texture2D(finishAtlas,localPoint.zy*.071+detail.z)+facing.y*texture2D(finishAtlas,localPoint.xz*.071+detail.z)+facing.z*texture2D(finishAtlas,localPoint.xy*.071+detail.z);
        vec4 fine=facing.x*texture2D(finishAtlas,localPoint.zy*.61+detail.z)+facing.y*texture2D(finishAtlas,localPoint.xz*.61+detail.z)+facing.z*texture2D(finishAtlas,localPoint.xy*.61+detail.z);
        float patches=broad.r*.62+fine.r*.38;
        float up=max(0.,inverseTransformDirection(normalize(vNormal),viewMatrix).y);
        float bare=step(.5,vColor.r);
        float rust=smoothstep(.40,.60,patches+.10*(1.-localPoint.y))*bare;
        vec3 char_=mix(vec3(.017,.015,.014),vec3(.060,.052,.047),fine.r);
        vec3 oxide=mix(vec3(.105,.036,.014),vec3(.245,.098,.036),fine.g*.6+fine.r*.5);
        diffuseColor.rgb=mix(char_,oxide,rust*.86);
        // Paint blisters away from islands that keep a trace of their colour.
        float ash=smoothstep(.46,.72,fine.r+.32*up*broad.g)*up;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.235,.222,.205),ash*.62);
        diffuseColor.rgb*=mix(vColor*3.5,vec3(1.),bare);
      `)
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=clamp(roughness-.1*fine.a,.6,1.);');
  };
  return mat;
}

export function vehicleMaterials(quality='medium') {
  const atlas=vehicleAtlas();
  return {paint:finish('paint',atlas,quality),trim:finish('trim',atlas,quality),glass:finish('glass',atlas,quality),burnt:charred(atlas,quality)};
}
