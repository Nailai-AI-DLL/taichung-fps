// Use existing shader families. A mobile preset also sets geometry budgets,
// render target size, frame pacing and texture filtering independently.
export const presets = {
  'mobile-lite': {quality:'low', pixelRatio:1, pixels:360000, shadow:768, span:34, samples:1,
    fps:30, grass:'lite', treeRange:0, treeLimit:20, probe:0},
  mobile: {quality:'medium', pixelRatio:1.15, pixels:490000, shadow:1024, span:38, samples:2,
    fps:30, grass:'low', treeRange:12, treeLimit:27, probe:128},
  'mobile-high': {quality:'medium', pixelRatio:1.4, pixels:760000, shadow:1536, span:44, samples:4,
    fps:60, grass:'medium', treeRange:16, treeLimit:36, probe:256},
};

export function pixelBudget(profile,w,h,dpr,scale=1) {
  return Math.min(dpr, profile.pixelRatio, Math.sqrt((profile.pixels ?? Infinity)/Math.max(1,w*h))) * scale;
}

// Windows are measured in elapsed time rather than a fixed number of frames.
// A slow window cuts cost quickly, recovery requires sustained headroom.
export function resolutionController(fps) {
  let elapsed=0, frames=0, good=0, level=0;
  function reset() { elapsed=frames=good=0; }
  function sample(ms) {
    if(ms<=0 || ms>250) { reset(); return; }
    elapsed+=ms;
    frames++;
    if(elapsed<1800) return;
    const load=elapsed/frames*fps/1000;
    elapsed=frames=0;
    good=load<1.04 ? good+1 : 0;
    const next=load>1.16 ? Math.min(3,level+1) : good>=3 ? Math.max(0,level-1) : level;
    if(next===level) return;
    level=next;
    reset();
    return 1-level*.1;
  }
  return {sample,reset};
}

export function frameBudget(renderer,profile) {
  const adaptive=resolutionController(profile.fps);
  let due=0, previous=0, mode, scale=1;
  function apply() {
    const ratio=pixelBudget(profile,innerWidth,innerHeight,devicePixelRatio,scale);
    if(renderer.getPixelRatio()!==ratio) renderer.setPixelRatio(ratio);
  }
  addEventListener('resize',apply);
  return (now,state)=>{
    if(document.hidden) { previous=due=0; return false; }
    if(mode!==state) { mode=state; previous=due=0; adaptive.reset(); }
    if(now<due-1) return false;
    const step=1000/(state==='playing'?profile.fps:state==='menu'?24:8);
    due=due && now-due<step ? due+step : now+step;
    if(previous && state==='playing') {
      const next=adaptive.sample(now-previous);
      if(next) { scale=next; apply(); }
    }
    previous=now;
    return true;
  };
}
