// The perimeter is visual only. All tower parts fit inside the base footprint
// checked here, and the narrow northern sightline stays open behind City Hall.
import * as THREE from '../vendor/three.module.min.js';
import { HALF, mulberry32 } from './core.js';

export function skylineDistrict(rng, low) {
  const parts = [], sites = [];
  const detail = mulberry32(3107);
  const stone = [0x67636b, 0x585861, 0x766c67, 0x494955, 0x635e5f];
  function tower(x,z,w,d,h,color,tiers=1,landmark=false) {
    if (Math.abs(x)-w/2<=HALF && Math.abs(z)-d/2<=HALF) return;
    if (!landmark && z<0 && Math.abs(x)-w/2<(-z+d/2+20)*.213) return;
    if (sites.some(b=>Math.abs(x-b.x)<(w+b.w)*.5+3 && Math.abs(z-b.z)<(d+b.d)*.5+3)) return;
    sites.push({x,z,w,d});
    const part = (x,y,z,w,h,d,color) => parts.push({x,y,z,w,h,d,color});
    let base=0, width=w, depth=d;
    const direction = detail()<.5 ? -1 : 1;
    for(let i=0;i<tiers;i++) {
      const top = h*(i===tiers-1 ? 1 : i===0 ? .71 : .89);
      const centre = x + direction*(w-width)*.31;
      part(centre,(base+top)*.5,z,width-.10,top-base,depth-.10,color);
      if (!low || landmark) part(centre,top-.44,z,width,.88,depth,0x948378);
      width*=.79;
      depth*=.77;
      base=top;
    }
    const crown = Math.min(5,h*.052);
    part(x,h+crown*.5,z,width*.62,crown,depth*.71,0x56525c);
    // Consume the same seed on LOW so only roof fixtures change.
    const aerial = landmark || detail()>.6;
    if (landmark || (!low && aerial)) {
      part(x+width*.18,h+crown+1.65,z,.42,3.4,.42,0x504951);
      part(x-width*.19,h+crown+.43,z,2.5,.9,3.2,0x70645d);
    }
  }

  // A few low buildings through the portal and stepped rooflines behind the
  // two shopping blocks to the west. The western terraces overlap in projection.
  for(const [x,z,w,h] of [[34,-279,18,54],[55,-316,22,45],[14,-302,13,34],[-59,-328,23,39]]) {
    tower(x,z,w,w,h,0x615c60,1,true);
  }
  tower(-321,-220,35,26,201,0x494653,2,true);
  tower(-287,-218,25,22,139,0x52515b,1,true);
  tower(-226,-223,41,32,126,0x8c817e,1,true);
  tower(-195,-267,35,31,152,0x74696d,2,true);
  tower(-269,-265,32,39,133,0x615c66,3,true);

  // A near row lining the outer avenues hides the blank map edge. The much
  // farther ring uses the original seeds so the room atlas stays unchanged.
  for (let side=0;side<4;side++) for (let i=-6;i<=6;i++) {
    const a = i*34+(detail()-.5)*5, b = HALF+36+detail()*17;
    const x = side%2 ? b : a, z = side%2 ? a : b;
    const h = 28+detail()*83;
    tower(side<2 ? x:-x,side<2 ? z:-z,21+detail()*11,19+detail()*13,h,
      stone[Math.floor(detail()*stone.length)],h>80 ? 2 : 1);
  }
  for (let i=0;i<84;i++) {
    const a=rng()*Math.PI*2, r=258+rng()*198;
    const x=Math.cos(a)*r, z=Math.sin(a)*r;
    if(Math.max(Math.abs(x),Math.abs(z))<225 || (z<0 && Math.abs(x)<r*.205)) continue;
    const w=16+rng()*32, h=22+rng()*108;
    const color = rng()<.5 ? 0x4c4d5a : 0x68606a;
    tower(x,z,w,w*.86,h,color,h>101 ? 2 : 1);
  }
  // Denser, lower northern neighbourhood. The sun remains clear from both
  // the south of the park and the water's edge at Maple Garden.
  for(let i=-5;i<=5;i++) {
    const x = i*23;
    const open = x>=-46 && x<=0;
    tower(x,-366+detail()*17,18+detail()*4,22,
      open ? 8+detail()*4 : 24+detail()*29,stone[Math.floor(detail()*stone.length)],1,true);
  }
  for(let i=-4;i<=4;i++) {
    const x=i*22;
    tower(x,-254,18,15,Math.abs(x)<33 ? 5 : 12+detail()*16,0x746666,1,true);
  }
  for (const side of [-1,1]) {
    tower(67*side,-286,23,27,41,0x6c6975,1,true);
    tower(90*side,-306,19,31,53,0x585461,2,true);
    tower(115*side,-322,23,25,37,0x79706e,1,true);
  }
  return parts;
}

// Windows, projecting slab shadows and service bands are rendered in the
// same instanced batch as all roofs. Fade the grid before it becomes subpixel.
export function skylineMaterial() {
  const material = new THREE.MeshLambertMaterial();
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec4 facade; varying vec2 margins, viewAngle;\n'+shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vec3 p = (instanceMatrix*vec4(position,1.)).xyz;
      float style = fract(dot(instanceMatrix[3].xz,vec2(.175,.192)));
      float scale = mix(2.25,3.3,style);
      float lateral = abs(normal.x)>.5 ? position.z : position.x;
      float span = abs(normal.x)>.5 ? instanceMatrix[2].z : instanceMatrix[0].x;
      margins = span * vec2(.5-lateral,.5+lateral);
      vec3 refl = reflect(normalize(p-cameraPosition),normal);
      viewAngle = vec2(refl.y,max(-refl.z,0.)*abs(normal.x));
      facade = vec4((abs(normal.x)>.5?p.z:p.x)/scale,p.y/3.55,
        abs(normal.y)<.5 && instanceMatrix[1].y>4.8 ? 1. : 0.,style);
    `);
    shader.fragmentShader = 'varying vec4 facade; varying vec2 margins, viewAngle;\n'+shader.fragmentShader
      .replace('#include <opaque_fragment>', `
        vec2 coord = fract(facade.xy);
        vec2 aa = fwidth(facade.xy);
        float facing = facade.z*(1.-smoothstep(.5,1.3,max(aa.x,aa.y)));
        aa = clamp(aa*.43,.008,.23);
        vec2 inset = mix(vec2(.33,.29),vec2(.456,.397),step(.49,facade.w));
        vec2 glass = 1.-smoothstep(inset-aa,inset+aa,abs(coord-.5));
        vec2 slot = floor(facade.xy);
        float seed = fract(dot(slot,fract(slot.yx*vec2(.173,.119)+vec2(.614,.296))));
        float frame = smoothstep(.24,.67,min(margins.x,margins.y));
        float pane = glass.x*glass.y*facing*frame;
        float ledge = smoothstep(.88-aa.y,.92+aa.y,coord.y)*facing;
        float rib = step(.54,facade.w)*step(.75,fract(slot.x*.25));
        float post = smoothstep(.37,.47,abs(coord.x-.5));
        float ambient = .31+.69*smoothstep(.08,.65,coord.y);
        float ceiling = 1.-smoothstep(.02,.053+aa.y,abs(coord.y-.635));
        // Neighbouring bays share a tenant and a colour temperature. A
        // few desks stay lit on otherwise dark floors. Keep the lights
        // fixed in facade space, including during a turn or a zoom.
        vec2 suite = vec2(floor(slot.x/3.),slot.y);
        float tenant = fract(dot(suite,fract(suite.yx*.183+vec2(.367,.268)))+facade.w*7.3);
        float occupied = smoothstep(.8,.94,tenant)*(.62+.38*seed);
        float lit = max(occupied,smoothstep(.927,.999,seed)*.78);
        float office = smoothstep(.46,.64,fract(slot.y*.349+facade.w*3.2));
        vec3 lamp = mix(vec3(.31,.133,.043),vec3(.184,.168,.147),office);
        vec3 room = lamp*lit*(.72+ceiling) + vec3(.019,.027,.043)*seed;
        float sunset = 1.-smoothstep(.015,.155,abs(viewAngle.x-.256+.038*(seed-.5)));
        room += vec3(.39,.115,.023)*sunset*viewAngle.y*(.28+.68*seed);
        outgoingLight *= 1.-.94*pane;
        outgoingLight += room*pane*ambient;
        outgoingLight += vec3(.037,.034,.03)*ledge;
        outgoingLight *= 1.-(.46*rib+.44*post)*facing;
        outgoingLight += vec3(.015,.013,.012)*(1.-frame)*facing;
        #include <opaque_fragment>
      `)
      .replace('#include <fog_fragment>', `
        #ifdef USE_FOG
          // Allow some depth separation between neighbouring rows of towers.
          float veil = smoothstep(120.,515.,vFogDepth);
          gl_FragColor.rgb = mix(gl_FragColor.rgb,fogColor,veil*.53);
        #endif
      `);
  };
  return material;
}
