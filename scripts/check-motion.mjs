// Passed to Playwright's page.evaluate. Hold simulation time fixed while
// panning by a quarter pixel per frame at the centre of a 75 degree view.
// Measure changes in consecutive luma differences (including real edges),
// alongside retained horizontal detail. This is not a frame-time benchmark.
export function measureMotion() {
  const g=window.__game, renderer=window.engine, gl=renderer.getContext();
  if(!g.postProcessing) return null;
  const w=gl.drawingBufferWidth, h=gl.drawingBufferHeight;
  const frames=24;
  const regions=[
    ['foliage',.113,.15,.345,.442],
    ['windows',.566,.069,.73,.343],
    ['grass',.063,.716,.413,.935]
  ].map(([name,left,top,right,bottom])=>{
    const x0=Math.floor(w*left), y0=Math.floor(h*(1-bottom));
    const x1=Math.floor(w*right), y1=Math.floor(h*(1-top));
    const count=(x1-x0)*(y1-y0);
    const series=()=>({ previous:new Float32Array(count), delta:new Float32Array(count), variation:0, detail:0 });
    return {name,x0,y0,x1,y1,count,graded:series(),output:series()};
  });
  const pixels=new Uint8Array(w*h*4);
  function measure(key,frame) {
    for(const area of regions) {
      const s=area[key];
      let k=0;
      for(let y=area.y0;y<area.y1;y++) {
        let left=0;
        for(let x=area.x0;x<area.x1;x++,k++) {
          const i=4*(x+y*w);
          const luma=.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2];
          const delta=luma-s.previous[k];
          if(frame>=2) s.variation+=Math.abs(delta-s.delta[k]);
          if(x>area.x0) s.detail+=Math.abs(luma-left);
          s.previous[k]=left=luma;
          s.delta[k]=delta;
        }
      }
    }
  }
  const render=renderer.render;
  let graded;
  try {
    g.startGame();
    g.S.interT=300;
    g.step(810);
    const start=g.S.time;
    renderer.render=function(mesh,camera) {
      const target=this.getRenderTarget();
      if(target && mesh.material?.uniforms?.meter && !mesh.material.uniforms.response) graded=target;
      render.call(this,mesh,camera);
    };
    const step=.5*Math.tan(75*Math.PI/360)/h;
    for(let i=0;i<frames;i++) {
      g.P.yaw=i*step;
      g.step(1,0);
      if(g.S.time!==start) throw Error('Motion probe advanced the simulation');
      gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      measure('output',i);
      if(graded) {
        // The scene may be drawn smaller than the canvas. Repeat its pixels to compare on one grid.
        const gw=graded.width, gh=graded.height, small=gw===w && gh===h ? pixels : new Uint8Array(gw*gh*4);
        renderer.readRenderTargetPixels(graded,0,0,gw,gh,small);
        if(small!==pixels) {
          const from=new Uint32Array(small.buffer), to=new Uint32Array(pixels.buffer);
          for(let y=0,k=0;y<h;y++) {
            const row=Math.floor((y+.5)*gh/h)*gw;
            for(let x=0;x<w;x++) to[k++]=from[row+Math.floor((x+.5)*gw/w)];
          }
        }
        measure('graded',i);
      }
    }
    const metrics=regions.map(({name,count,graded:before,output})=>{
      const mean=s=>+(s.variation/(count*(frames-2))).toFixed(3);
      return {name,variation:mean(output),before:graded && mean(before),
        retained:graded && +(output.detail/before.detail).toFixed(3)};
    });
    return {w,h,frames,metrics,error:gl.getError()};
  } finally {
    renderer.render=render;
    g.startGame(); g.step(1);
  }
}

// Isolate history from the scene and grading by replaying just the resolve
// from the same inputs with its weight zero, and comparing the two images.
export function measureHistory() {
  const g=window.__game, renderer=window.engine, gl=renderer.getContext();
  if(!g.postProcessing) return null;
  const w=gl.drawingBufferWidth, h=gl.drawingBufferHeight;
  const a=new Uint16Array(w*h*4), b=new Uint16Array(w*h*4);
  const render=renderer.render;
  let quad, ortho, image;
  renderer.render=function(mesh,camera) {
    if(mesh.material?.uniforms?.historyWeight) { quad=mesh.material; image=this.getRenderTarget(); }
    if(mesh.material?.uniforms) ortho=[mesh,camera];
    render.call(this,mesh,camera);
  };
  function probe(yaw,dt=0) {
    g.P.yaw=yaw;
    g.step(1,dt);
    const {historyWeight,history}=quad.uniforms;
    const saved=historyWeight.value;
    if(saved>0 && (!history.value || history.value===image.texture)) throw Error('Invalid history');
    renderer.readRenderTargetPixels(image,0,0,w,h,a);
    const [mesh,camera]=ortho, shown=mesh.material;
    try {
      historyWeight.value=0;
      mesh.material=quad;
      renderer.setRenderTarget(image);
      render.call(renderer,mesh,camera);
      renderer.readRenderTargetPixels(image,0,0,w,h,b);
    } finally { historyWeight.value=saved; mesh.material=shown; renderer.setRenderTarget(null); }
    let changed=0;
    for(let i=0;i<a.length;i+=4) if(a[i]!==b[i] || a[i+1]!==b[i+1] || a[i+2]!==b[i+2]) changed++;
    return {active:saved>0,changed};
  }
  try {
    g.startGame();
    g.S.interT=300;
    g.step(810);
    const pan=probe(.0004), fast=probe(.068), cut=probe(-1.2);
    const stopped=probe(-1.2,1/60);
    g.startGame();
    const restart=probe(0,1/60);
    return {pan,fast,cut,stopped,restart,error:gl.getError()};
  } finally {
    renderer.render=render;
    g.startGame(); g.step(1);
  }
}
