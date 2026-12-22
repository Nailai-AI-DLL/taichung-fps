import { reloadCues } from './weapon-action.js';
// Presentation only. Selection and gameplay clocks stay with the simulation.
const profiles = {
  m16:    {out:.096, back:.134, arc:.098, tilt:.34, roll:.49, pulse:1},
  m9:     {out:.081, back:.121, arc:-.058, tilt:.22, roll:.32, pulse:.72},
  m24:    {out:.105, back:.143, arc:.135, tilt:.28, roll:.39, pulse:1.12},
  deagle: {out:.09,  back:.135, arc:-.085, tilt:.26, roll:.44, pulse:.88},
};
export const handStyle=id=>profiles[id]??profiles.m16;

export function createHandAction(sound) {
  const state={};
  let lastPhase, lowering, release, held;
  function reset(){
    Object.assign(state,{visual:null,swap:0,phase:0,blend:0});
    lastPhase=release=held=0;
    lowering=false;
  }
  reset();
  function update(id,phase,dt,empty=false){
    state.visual??=id;
    const down=state.visual!==id;
    const style=handStyle(state.visual);
    if(down!==lowering && down) sound('cloth');
    lowering=down;
    const before=state.swap;
    state.swap=Math.max(0,Math.min(1,before+(down?dt/style.out:-dt/style.back)));
    if(down && state.swap===1){
      state.visual=id;
      lastPhase=release=held=0;
      lowering=false;
    }
    if(!down && before>.2 && state.swap<=.2) sound('grip');
    // Carry a cancelled gesture into the descent. Resuming the same
    // model mid-swap must not resurrect the cancelled audio markers.
    if(down) phase=0;
    if(phase>0){
      if(phase<lastPhase) lastPhase=0;
      for(const [at,cue] of reloadCues(state.visual,empty))
        if(lastPhase<at && phase>=at) sound(cue);
      held=phase;
      release=1;
    } else {
      if(lastPhase>.9) release=0;
      else release=Math.max(0,release-dt/.14);
    }
    lastPhase=phase;
    state.phase=release?held:0;
    state.blend=release*(1-state.swap*state.swap);
    return state;
  }
  return {reset,update};
}
