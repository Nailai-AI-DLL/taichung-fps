// The west windows reflect a broad strip of low sun across the park.
// Integrate leaf coverage on the lawn plane. This only needs one channel,
// no depth test, and no extra shadow map for the surrounding city.
import * as THREE from '../vendor/three.module.min.js';

export function canopyLight(map, quality, bounce) {
  if (quality==='low' || !bounce) return null;
  const {x,z}=map.playerStart;
  const plot=map.blocks.find(b=>b.green && b.x0<x && b.x1>x && b.z0<z && b.z1>z);
  if (!plot) return null;
  const {x0,x1,z0,z1}=plot;
  const width=quality==='high' ? 1536 : 1024;
  const target=new THREE.WebGLRenderTarget(width,width/2,{
    format:THREE.RedFormat, depthBuffer:false, generateMipmaps:true,
    minFilter:THREE.LinearMipmapLinearFilter,
  });
  target.texture.name='park/canopy';
  const uniforms={
    canopyMask:{value:target.texture},
    parkRect:{value:new THREE.Vector4(x0,z0,1/(x1-x0),1/(z1-z0))},
    castSlope:{value:new THREE.Vector2(-bounce.x/bounce.y,-bounce.z/bounce.y)}
  };
  const scene=new THREE.Scene(), camera=new THREE.OrthographicCamera();
  scene.background=new THREE.Color(0);
  const materials=[];
  // The visible camera can look away from the trees casting these shadows.
  // Keep one fixed set of mid-distance meshes, sharing the original geometry,
  // texture and wind deformation, independent of camera culling and LOD.
  function add(batch, poses, wind) {
    const trees=poses.filter(p=>p.variant===batch.variant && p.x>=x0 && p.x<=x1 && p.z>=z0 && p.z<=z1);
    if (!trees.length) return;
    for (const [i,source] of [batch.trunks,batch.crowns].entries()) {
      const material=materials[i] ??= new THREE.ShaderMaterial({
        side:THREE.DoubleSide, depthTest:false, depthWrite:false,
        blending:THREE.CustomBlending, blendSrc:THREE.OneFactor, blendDst:THREE.OneMinusSrcColorFactor,
        uniforms:{parkRect:uniforms.parkRect, castSlope:uniforms.castSlope, leaves:{value:batch.crowns.material.map}},
        vertexShader:`
          uniform vec4 parkRect;
          uniform vec2 castSlope;
          varying vec2 leafUV;
          void main() {
            #include <begin_vertex>
            vec3 world=(instanceMatrix*vec4(transformed,1.)).xyz;
            vec2 ground=world.xz+max(0.,world.y-.06)*castSlope;
            leafUV=uv;
            gl_Position=vec4((ground-parkRect.xy)*parkRect.zw*2.-1.,0.,1.);
          }`,
        fragmentShader:`
          uniform sampler2D leaves;
          varying vec2 leafUV;
          void main() {
            // Overlap attenuates the remaining light multiplicatively.
            float opacity=${i ? '.74*texture2D(leaves,leafUV).a' : '1.'};
            gl_FragColor=vec4(opacity);
          }`
      });
      material.onBeforeCompile=wind;
      const mesh=new THREE.InstancedMesh(source.geometry,material,trees.length);
      mesh.frustumCulled=false;
      trees.forEach((p,index)=>mesh.setMatrixAt(index,p.transform));
      scene.add(mesh);
    }
  }
  let last;
  function update(renderer, time, eye) {
    if (last===time || eye.x<x0-45 || eye.x>x1+45 || eye.z<z0-45 || eye.z>z1+45) return;
    const previous=renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(target);
      renderer.render(scene,camera);
      last=time;
    } finally {
      renderer.setRenderTarget(previous);
    }
  }
  return {add,update,uniforms};
}

// Evaluate in world coordinates even on individual moving blades. The two
// filter widths model the bright core and the softer skirt of the reflection.
export const canopyGLSL = `
  uniform sampler2D canopyMask;
  uniform vec4 parkRect;
  uniform vec2 castSlope;
  vec2 parkSun(vec2 xz, float distanceToEye) {
    vec2 st=(xz-parkRect.xy)*parkRect.zw;
    vec2 edge=min(st,1.-st)/parkRect.zw;
    float weight=smoothstep(0.,2.,min(edge.x,edge.y))*(1.-smoothstep(31.,45.,distanceToEye));
    if(weight<=0.) return vec2(0.);
    float level=.48+smoothstep(6.,30.,distanceToEye)*1.26;
    float core=textureLod(canopyMask,st,level).r;
    float skirt=textureLod(canopyMask,st,level+1.85).r;
    // Retain coherent trunk shadows, but diffuse the isolated leaf holes
    // that flutter when a twig crosses the edge of a reflected beam.
    float shade=mix(core,skirt,.31+.20*abs(core-skirt));
    return vec2(weight,weight*(1.-smoothstep(.015,.977,shade)));
  }
`;
