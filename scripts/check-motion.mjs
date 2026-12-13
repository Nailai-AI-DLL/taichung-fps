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
      if(target && mesh.material?.uniforms?.eyeWorld && target.width===w && target.height===h) graded=target;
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
        renderer.readRenderTargetPixels(graded,0,0,w,h,pixels);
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
