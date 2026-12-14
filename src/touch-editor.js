import {actions,preferences,ranges,anchors} from './touch-layout.js';

const key='lastblock_touch_v1', intro=key+'_intro';
const $=id=>document.getElementById(id);
const names={pause:'Pause',buy:'Shop',grenade:'Grenade',swap:'Switch',reload:'Reload',fire:'Fire',aim:'Aim',jump:'Jump',low:'Crouch'};
function read(id) { try { return JSON.parse(localStorage.getItem(id)); } catch { return null; } }
function save(id,value) {
  try { localStorage.setItem(id,JSON.stringify(value)); return true; } catch { return false; }
}

export function touchEditor(pad) {
  let saved=preferences(read(key)), draft, selected='fire', drag, launch;
  const controls=$('touchControls'), bar=$('toolstrip'), guide=$('guide');
  const buttons=Object.fromEntries(actions.map(id=>[id,pad.querySelector('[data-act="'+id+'"]')]));
  buttons.buy.append($('money'));
  const current=()=>draft||saved;
  const item=()=>current().layouts[current().fingers][selected];
  const bounds=()=>$('safePad').getBoundingClientRect();
  function layout(fallback=false){
    if(innerHeight>innerWidth || !pad.offsetWidth) return;
    const cfg=current(), area=bounds(), {width:w,height:h}=area;
    const base=anchors(cfg.fingers,w,h);
    pad.classList.toggle('southpaw',cfg.left);
    const boxes=[];
    for(const id of actions){
      const el=buttons[id], value=fallback?{size:100,opacity:82}:cfg.layouts[cfg.fingers][id];
      const [x,y]=base[id];
      const factor=value.size/100;
      const diameter=Math.max(36,(id==='fire'?(cfg.fingers===2?.217:.174):id==='pause'?.095:.12)*h*factor);
      const width=id==='buy'?Math.max(76,h*.24*factor):diameter;
      const cx=Math.min(w-width/2,Math.max(width/2,(value.x??x)*w));
      const cy=Math.min(h-diameter/2,Math.max(diameter/2,(value.y??y)*h));
      Object.assign(el.style,{width:width+'px',height:diameter+'px',left:(area.left+cx-width/2)+'px',
        top:(area.top+cy-diameter/2)+'px',right:'auto',bottom:'auto',transform:'none'});
      el.style.setProperty('--alpha',value.opacity/100);
      el.classList.toggle('selected',!bar.hidden && selected===id);
      boxes.push({id,cx,cy,width,diameter});
    }
    if(!fallback){
      const collision=boxes.some((a,i)=>boxes.slice(i+1).some(b=>{
        const dx=Math.max(0,Math.abs(a.cx-b.cx)-(a.width-a.diameter+b.width-b.diameter)/2);
        return Math.hypot(dx,a.cy-b.cy)<(a.diameter+b.diameter)/2-1;
      }));
      if(bar.hidden && collision) return layout(true);
      $('editDone').disabled=collision;
      $('chosen').textContent=collision?'Overlap':names[selected];
      $('chosen').classList.toggle('warning',collision);
    }
  }
  function sync(){
    const cfg=current();
    for(const b of controls.querySelectorAll('[data-count]')) b.setAttribute('aria-pressed',Number(b.dataset.count)===cfg.fingers);
    for(const b of controls.querySelectorAll('[data-side]')) b.setAttribute('aria-pressed',(b.dataset.side==='left')===cfg.left);
    for(const k of Object.keys(ranges)){
      const el=$('t-'+k);
      el.value=cfg[k]??item()[k];
      el.nextElementSibling.textContent=el.value+'%';
    }
    layout();
  }
  for(const [k,[min,max]] of Object.entries(ranges)){
    const el=$('t-'+k);
    el.min=min; el.max=max;
    el.oninput=()=>{
      (k in draft?draft:item())[k]=Number(el.value);
      el.nextElementSibling.textContent=el.value+'%';
      layout();
    };
  }
  function open(){
    draft=preferences(saved); controls.hidden=false; sync();
  }
  for(const el of document.querySelectorAll('[data-controls]')) el.onclick=open;
  for(const b of controls.querySelectorAll('[data-count]')) b.onclick=()=>{draft.fingers=Number(b.dataset.count);sync();};
  for(const b of controls.querySelectorAll('[data-side]')) b.onclick=()=>{draft.left=b.dataset.side==='left';sync();};
  $('touchReset').onclick=()=>{draft=preferences();sync();};
  function close(commit){
    if(commit){
      saved=draft;
      if(!save(key,saved)) $('storageAlert').hidden=false;
    }
    draft=null; controls.hidden=true; layout();
  }
  $('touchCancel').onclick=()=>close(false);
  $('touchSave').onclick=()=>close(true);
  function edit(on){
    drag=null;
    document.body.classList.toggle('editing',on);
    bar.hidden=!on; controls.hidden=on;
    sync();
  }
  $('layoutEdit').onclick=()=>edit(true);
  $('editDone').onclick=()=>edit(false);
  $('editReset').onclick=()=>{draft.layouts[draft.fingers]=preferences().layouts[draft.fingers];sync();};
  $('dock').onclick=()=>bar.classList.toggle('bottom');
  pad.addEventListener('pointerdown',e=>{
    if(bar.hidden || drag) return;
    const target=e.target.closest('[data-act]');
    if(!target) return;
    e.preventDefault();
    selected=target.dataset.act;
    const rect=target.getBoundingClientRect();
    drag={id:e.pointerId,dx:rect.left+rect.width/2-e.clientX,dy:rect.top+rect.height/2-e.clientY};
    pad.setPointerCapture(e.pointerId); sync();
  });
  pad.addEventListener('pointermove',e=>{
    if(drag?.id!==e.pointerId) return;
    const area=bounds(), x=e.clientX+drag.dx;
    item().x=((draft.left?innerWidth-x:x)-area.left)/area.width;
    item().y=(e.clientY+drag.dy-area.top)/area.height;
    layout();
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture']) pad.addEventListener(event,e=>{
    if(drag?.id===e.pointerId) drag=null;
  });
  function teach(callback){
    launch=callback;
    const cfg=current();
    $('handHint').textContent=cfg.left?'RIGHT SIDE':'LEFT SIDE';
    $('viewHint').textContent=cfg.left?'LEFT SIDE':'RIGHT SIDE';
    $('guideLow').textContent=document.querySelector('[data-crouch-help]').textContent;
    $('guideGo').textContent=callback?'DEPLOY':'GOT IT';
    guide.hidden=false;
  }
  $('replayGuide').onclick=()=>teach(null);
  $('guideGo').onclick=()=>{
    guide.hidden=true;
    if(launch){save(intro,true);launch();}
  };
  addEventListener('resize',()=>layout());
  return {current,layout,start(fn){if(read(intro)===true) fn(); else teach(fn);}};
}
