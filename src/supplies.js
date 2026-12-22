// Supply models for DUSK: an ammunition can, a medical case and a transit crate. Each stands on the
// ground inside a faint ring, so it reads as a pickup without floating or glowing.
import * as THREE from '../vendor/three.module.min.js';
import { Model } from './prop-model.js';

const C = hex => new THREE.Color(hex);
const olive=C(0x7c8757), dark=C(0x474d38), steel=C(0x6d6f6c), cream=C(0xc9c3b2), green=C(0x2f7a4c), wood=C(0x75603f), black=C(0x1c1d1b), amber=C(0xe0a548), web=C(0x56543f);

function ammoCan() {
  const m=new Model();
  m.loft([[0,.27,.135,.008],[.012,.28,.145,.012],[.155,.28,.145,.012],[.162,.276,.14,.012]],olive);
  m.loft([[.160,.296,.160,.014],[.186,.296,.160,.014],[.194,.28,.146,.02]],olive);          // lid
  for (const y of [.05,.108]) m.box(0,y,0,.286,.008,.151,dark);                                // pressed ribs
  m.box(.147,.128,0,.012,.075,.05,steel); m.box(.151,.165,0,.014,.02,.062,steel);              // latch
  for (const x of [-.075,.075]) m.box(x,.204,0,.012,.026,.012,steel);
  m.box(0,.219,0,.166,.012,.022,dark);                                                         // handle
  for (const z of [-.0735,.0735]) { m.box(-.045,.092,z,.1,.02,.002,amber); m.box(-.063,.064,z,.064,.012,.002,amber); }
  return m.finish();
}
function medCase() {
  const m=new Model();
  m.loft([[0,.33,.2,.03],[.02,.36,.23,.04],[.105,.36,.23,.04]],cream);
  m.loft([[.109,.364,.234,.04],[.2,.36,.23,.04],[.222,.33,.2,.05]],cream);
  m.box(0,.107,0,.362,.007,.232,black);                                                        // seal between the halves
  for (const x of [-.1,.1]) m.box(x,.107,.119,.034,.04,.012,steel);
  m.box(0,.107,.126,.1,.02,.014,black);                                                        // grip
  m.box(0,.223,0,.15,.004,.046,green); m.box(0,.2235,0,.046,.0045,.15,green);                 // a green cross; the red one is a protected emblem
  m.box(0,.166,.1165,.082,.026,.003,green); m.box(0,.166,.117,.026,.082,.003,green);
  return m.finish();
}
function crate() {
  const m=new Model();
  m.box(0,.05,-.27,1.12,.08,.09,wood); m.box(0,.05,.27,1.12,.08,.09,wood);                     // skids
  m.loft([[.09,1.06,.70,.02],[.50,1.06,.70,.02]],olive);
  m.loft([[.505,1.10,.74,.03],[.60,1.10,.74,.03],[.625,1.05,.69,.04]],olive);
  for (const x of [-.36,.36]) { m.box(x,.36,0,.07,.55,.752,web); m.box(x,.63,0,.07,.012,.70,web); m.box(x,.46,.383,.085,.06,.022,steel); }
  for (const x of [-.545,.545]) { m.box(x,.33,0,.02,.10,.22,dark); m.box(x*1.02,.355,0,.02,.026,.17,black); }
  for (const [x,z] of [[-.52,-.34],[.52,-.34],[-.52,.34],[.52,.34]]) m.box(x,.3,z,.035,.42,.035,steel);
  for (const z of [-.3525,.3525]) { m.box(0,.34,z,.36,.045,.003,amber); m.box(-.06,.27,z,.24,.022,.003,amber); }
  return m.finish();
}

const KINDS = { ammo:[ammoCan,0x9fbf62,.36], med:[medCase,0x5fd08c,.42], supply:[crate,0xffb347,1.05] };

export function createSupplies() {
  const surface=new THREE.MeshStandardMaterial({vertexColors:true, roughness:.62, metalness:.12});
  surface.name='supplies';
  const plane=new THREE.PlaneGeometry(2,2); plane.rotateX(-Math.PI/2);
  const cache={};
  function parts(type) {
    const [build,colour,radius]=KINDS[type] ?? KINDS.ammo;
    return cache[type] ??= { geometry:build(), radius, ring:new THREE.ShaderMaterial({
      transparent:true, depthWrite:false, blending:THREE.CustomBlending, blendSrc:THREE.OneFactor, blendDst:THREE.OneFactor, blendSrcAlpha:THREE.ZeroFactor, blendDstAlpha:THREE.OneFactor,
      uniforms:{colour:{value:new THREE.Color(colour)}, time:{value:0}},
      vertexShader:'varying vec2 p; void main(){ p=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader:`uniform vec3 colour; uniform float time; varying vec2 p;
        void main(){
          float r=length(p), w=fwidth(r)+.012;
          float line=smoothstep(.93-w,.93,r)*(1.-smoothstep(.955,.955+w,r));
          float wash=smoothstep(.35,.93,r)*(1.-smoothstep(.93,1.,r))*.22;
          gl_FragColor=vec4(colour*(line+wash)*(.3+.1*sin(time*2.6)),0.);
          #include <colorspace_fragment>
        }`}) };
  }
  return {
    create(type) {
      const {geometry,ring,radius}=parts(type), group=new THREE.Group();
      const body=new THREE.Mesh(geometry,surface);
      body.castShadow=body.receiveShadow=true;
      body.rotation.y=type==='supply'?.18:Math.random()*6.3;
      const mark=new THREE.Mesh(plane,ring);
      mark.position.y=.02; mark.scale.setScalar(radius); mark.renderOrder=7;
      group.add(body,mark);
      group.userData.rest=.066;
      return group;
    },
    update(time) { for (const p of Object.values(cache)) p.ring.uniforms.time.value=time; },
  };
}
