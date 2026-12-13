// Bilingual sign plates, suspended traffic signals and pavement lighting.
// All dimensions and corner placements follow the original game streets.
import * as THREE from '../vendor/three.module.min.js';
import { mulberry32 } from './core.js';

const names = {
  'Taiwan Blvd': '臺灣大道', 'Shizheng N 2nd Rd': '市政北二路',
  'Shizheng Rd': '市政路', 'Shizheng S 1st Rd': '市政南一路',
  'Huilai Rd': '惠來路', 'Henan Rd': '河南路',
  'Huizhong Rd': '惠中路', 'Wenxin Rd': '文心路'
};

function signs(roads, detail) {
  const canvas = document.createElement('canvas');
  const columns = 2, rows = Math.ceil(roads.length / columns);
  const width = 512, height = 176;
  canvas.width = width * columns; canvas.height = height * rows;
  const ctx = canvas.getContext('2d');
  roads.forEach((road, index) => {
    ctx.save();
    ctx.translate(index % columns * width, Math.floor(index / columns) * height);
    const green = ctx.createLinearGradient(0, 0, 0, height);
    green.addColorStop(0, '#094b3b'); green.addColorStop(0.3, '#147059');
    green.addColorStop(1, '#0e624d');
    ctx.fillStyle = green; ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#f3efe2'; ctx.lineWidth = 4;
    ctx.strokeRect(10, 9, width - 20, height - 18);
    ctx.fillStyle = '#fcf9ef'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '700 82px "PingFang TC","Microsoft JhengHei","Noto Sans TC",sans-serif';
    ctx.fillText(names[road.name] || road.name, width / 2, 65, width - 60);
    ctx.font = '600 39px Arial,sans-serif';
    ctx.fillText(road.name, width / 2, 137, width - 60);
    ctx.restore();
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = detail ? 4 : 2;
  const position = [], uv = [], triangles = [];
  const corner = new THREE.Vector3();
  return {
    plate(frame, road) {
      const index = roads.indexOf(road), row = Math.floor(index / columns);
      const i = position.length / 3;
      for (const [s,t] of [[0,0], [1,0], [1,1], [0,1]]) {
        corner.set(-3.55 + 3.18*s, 4.53 + 1.09*t, 0.121).applyMatrix4(frame);
        position.push(corner.x, corner.y, corner.z);
        uv.push((index % columns + s)/columns, 1 - (row + 1 - t)/rows);
      }
      triangles.push(i, i+1, i+2, i+2, i+3, i);
    },
    finish() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(triangles);
      const plates = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map }));
      plates.name = 'streets/plates';
      return plates;
    },
  };
}

// A compact glow around the diffuser and a faint, wider veil in the damp
// air. Keep the glass itself solid. Only the signal lenses are directional.
function lampGlows(parts, signals=0) {
  const plane=new THREE.PlaneGeometry();
  const facing=new Float32Array(parts.length);
  facing.fill(1,0,signals);
  plane.setAttribute('directed',new THREE.InstancedBufferAttribute(facing,1));
  const material=new THREE.ShaderMaterial({
    transparent:true, depthWrite:false,
    // Add light without overwriting the dry fraction in HDR alpha.
    blending:THREE.CustomBlending, blendSrc:THREE.SrcAlphaFactor, blendDst:THREE.OneFactor,
    blendSrcAlpha:THREE.ZeroFactor, blendDstAlpha:THREE.OneFactor,
    vertexShader:`
      attribute float directed;
      varying vec3 tint;
      varying vec2 delta;
      void main() {
        vec4 centre=modelViewMatrix*instanceMatrix[3];
        vec3 normal=mat3(modelViewMatrix)*instanceMatrix[2].xyz;
        float facing=dot(normal,normalize(-centre.xyz));
        float amount=mix(1.,smoothstep(.04,.67,facing),directed);
        tint=instanceColor*amount*smoothstep(.3,1.6,-centre.z)
              *(1.-smoothstep(85.,180.,-centre.z));
        delta=position.xy*2.;
        vec2 size=vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz));
        centre.xy+=position.xy*size;
        gl_Position=projectionMatrix*centre;
      }`,
    fragmentShader:`
      varying vec3 tint;
      varying vec2 delta;
      void main() {
        float r2=dot(delta,delta);
        float halo=.50*exp2(-52.*r2)+.093*exp2(-9.*r2);
        gl_FragColor=vec4(tint,halo);
        #include <colorspace_fragment>
      }`
  });
  const lights=new THREE.InstancedMesh(plane,material,parts.length);
  parts.forEach(([matrix,tint],i)=>{
    lights.setMatrixAt(i,matrix);
    lights.setColorAt(i,new THREE.Color(tint));
  });
  return lights;
}

export function buildStreets(scene, MAP, { quality }) {
  const detail = quality !== 'low', rand = mulberry32(297), turn = Math.PI / 2;
  const lettering = signs(MAP.roads, detail);
  const frame = new THREE.Matrix4(), local = new THREE.Object3D();
  const boxes = [], poles = [], lenses = [], lamps = [], glows = [];
  const zinc = 0x818184, asphalt = 0x353537;
  function at(x, z, yaw) { frame.makeRotationY(yaw).setPosition(x, 0.06, z); }
  function add(parts, tint, x, y, z, w, h, d, roll = 0, yaw = 0) {
    local.position.set(x, y, z);
    local.scale.set(w, h, d);
    local.rotation.set(0, yaw, roll, 'YXZ');
    local.updateMatrix();
    parts.push([new THREE.Matrix4().multiplyMatrices(frame, local.matrix), tint]);
  }
  function pole(h, width) {
    add(poles, zinc, 0,h/2,0, width,h,width);
    add(poles, asphalt, 0,0.37,0, width*1.41,0.74,width*1.41);
    add(boxes, 0x787577, 0,0.08,0, width*2,0.16,width*2);
    add(poles, 0xd0b785, 0,0.74,0, width*1.28,0.08,width*1.28);
  }
  // Local +Z faces the viewer. The arm always reaches left over the road.
  function signal(cross, red) {
    pole(6.15, 0.18);
    add(boxes, zinc, -2.79,5.84,0, 5.76,0.137,0.144);
    add(boxes, zinc, -0.48,5.41,0, 1.26,0.086,0.09,-0.69);
    add(boxes, 0x4b5050, -1.96,5.075,0.056, 3.23,1.14,0.113);
    lettering.plate(frame, cross);
    for (const x of [-0.73,-3.17,-4.44,-5.19]) {
      add(boxes, zinc, x,5.626,0, 0.057,0.442,0.068);
    }
    add(boxes, 0x232528, -4.805,5.177,0.033, 1.63,0.57,0.31);
    add(boxes, asphalt, -4.805,5.471,0.166, 1.64,0.038,0.495);
    const active = red ? 0 : 2;
    for (let i=0; i<3; i++) {
      const x = -5.31 + i*0.505;
      const tint = i === active ? red ? 0xff4425 : 0x47e3aa : 0x171d20;
      add(lenses, tint, x,5.177,0.195, 0.354,0.354,1);
      if (i === active && detail) add(glows,tint,x,5.177,0.212, 0.91,0.91,1);
    }
  }
  for (const east of MAP.roads.filter(r => r.axis === 'x')) {
    for (const north of MAP.roads.filter(r => r.axis === 'z')) {
      const dx = north.w/2 + 0.82, dz = east.w/2 + 0.82;
      const red = rand() < 0.5;
      for (const side of [-1,1]) {
        at(north.c + side*dx, east.c - side*dz, side > 0 ? 0 : Math.PI);
        signal(east, red);
        at(north.c + side*dx, east.c + side*dz, -side*turn);
        signal(north, !red);
      }
    }
  }

  // Keep the whole crossing and its zebra markings clear. Street posts sit
  // just inside the raised sidewalk and project their heads over the kerb.
  const signalCount=glows.length;
  for (const r of MAP.roads) {
    const alongX = r.axis === 'x';
    // The main avenues have cooler replacement lamps. The smaller
    // streets still use amber fixtures, including the row by City Hall.
    const avenue=r.w>=16;
    const others = MAP.roads.filter(o => o.axis !== r.axis);
    for (const side of [-1,1]) {
      const edge = r.c + (r.w/2 + 0.69)*side;
      for (let t=-186 + (side > 0 ? 9 : 0); t < 195; t += 31) {
        if (others.some(o => Math.abs(t-o.c) < o.w/2 + 7)) continue;
        const x = alongX ? t : edge, z = alongX ? edge : t;
        if (MAP.props.some(p => Math.abs(p.x-x) < p.w/2+0.47 && Math.abs(p.z-z) < p.d/2+0.47)) continue;
        if (MAP.trees.some(p => Math.hypot(p.x-x,p.z-z) < 1.5)) continue;
        at(x,z,alongX ? -side*turn : side > 0 ? 0 : Math.PI);
        pole(6.93, 0.14);
        add(boxes, zinc, -0.872,7.144,0, 1.86,0.095,0.095,-0.286);
        add(boxes, 0x575654, -2.033,7.381,0, 0.78,0.14,0.344);
        add(lamps, avenue ? 0xfff1d9 : 0xffcb84, -2.07,7.298,0, 0.59,0.061,0.276);
        if (detail) {
          add(glows, avenue ? 0xffd89f : 0xff9843, -2.07,7.239,0, 2.3,1.76,1);
        }
      }
    }
  }
  function batch(name, data, geometry, material, shadow = false) {
    const mesh = new THREE.InstancedMesh(geometry,material,data.length);
    mesh.name = 'streets/' + name;
    data.forEach(([matrix, tint], i) => {
      mesh.setMatrixAt(i,matrix); mesh.setColorAt(i,new THREE.Color(tint));
    });
    mesh.castShadow = mesh.receiveShadow = shadow;
    scene.add(mesh);
  }
  const steel = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.32 });
  const lit = new THREE.MeshBasicMaterial(), box = new THREE.BoxGeometry();
  batch('steel',boxes,box,steel,detail);
  batch('poles',poles,new THREE.CylinderGeometry(0.388,0.5,1,detail ? 8 : 6),steel,detail);
  batch('signals',lenses,new THREE.CircleGeometry(0.5,12),lit);
  batch('bulbs',lamps,box,new THREE.MeshBasicMaterial({color:new THREE.Color(2.2,2.2,2.2)}));
  if (glows.length) {
    const halos=lampGlows(glows,signalCount);
    halos.name='streets/glows';
    scene.add(halos);
  }
  scene.add(lettering.finish());
  return lamps.map(([matrix])=>[matrix.elements[12],matrix.elements[14]]);
}

// Bake the falloff at the top and bottom of the fluted glass into the
// shared mesh. The middle stays ivory and the rims pick up amber light.
function lanternGlass() {
  const shell=new THREE.CylinderGeometry(.12,.097,.28,16,6);
  const {uv}=shell.attributes;
  const rgb=[];
  for(let i=0;i<uv.count;i++) {
    const band=Math.sin(Math.PI*uv.getY(i));
    const flute=1+.079*Math.cos(16*Math.PI*uv.getX(i));
    rgb.push((1.25+3.05*band)*flute,(.33+1.73*band*band)*flute,.052+.63*band**3);
  }
  shell.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  return shell;
}

// The same post centres drive the pooled lighting baked onto the ground.
export function parkLanterns(scene) {
  const places = [[-10.4,9.4],[13.8,6],[-14,-5],[16,-6],[-35,-7],[37,-7],
    [-22,32],[24,32],[-44,32],[46,32],[-37,-159],[37,-159],[-16,-145],[16,-145]];
  const dark = new THREE.MeshStandardMaterial({color:0x383432,metalness:.58,roughness:.52});
  const bulb = new THREE.MeshBasicMaterial({vertexColors:true});
  const mat = new THREE.Matrix4();
  const post = new THREE.InstancedMesh(new THREE.CylinderGeometry(.044,.071,1.96,8), dark, places.length);
  const cap = new THREE.InstancedMesh(new THREE.CylinderGeometry(.074,.176,.12,8),dark,places.length);
  const lens = new THREE.InstancedMesh(lanternGlass(), bulb, places.length);
  lens.name='park/lantern-glass';
  const metal = new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),dark,places.length*6);
  const glows=[];
  for (const [i,[x,z]] of places.entries()) {
    post.setMatrixAt(i,mat.makeTranslation(x,1.04,z));
    cap.setMatrixAt(i,mat.makeTranslation(x,2.32,z));
    lens.setMatrixAt(i,mat.makeTranslation(x,2.13,z));
    lens.setColorAt(i,new THREE.Color(1,.91+.08*Math.sin(x+z),.72+.16*Math.cos(x-z)));
    metal.setMatrixAt(i*6,mat.makeScale(.19,.35,.19).setPosition(x,.235,z));
    metal.setMatrixAt(i*6+1,mat.makeScale(.254,.055,.254).setPosition(x,1.99,z));
    for (let j=0;j<4;j++) metal.setMatrixAt(i*6+2+j,mat.makeScale(.017,.315,.017)
      .setPosition(x+(j%2?1:-1)*.08,2.13,z+(j<2?1:-1)*.08));
    glows.push([new THREE.Matrix4().makeScale(1.92,1.98,1).setPosition(x,2.13,z),0xff8e3c]);
  }
  post.castShadow=true;
  const halos=lampGlows(glows);
  halos.name='park/lantern-glows';
  scene.add(post,cap,lens,metal,halos);
  return places;
}
