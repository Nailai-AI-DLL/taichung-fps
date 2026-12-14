// Each contact owns one action until release, even when it slides over other controls.
export function installTouch({P,S,input,movement,weapons,shop,setMode,look}) {
  const pad=document.getElementById('pad'), stick=document.getElementById('stick');
  for(const id of ["hpnum","money","ammo"]) pad.append(document.getElementById(id));
  const active=new Map(), portrait=matchMedia('(orientation:portrait)');
  const button=id=>pad.querySelector('[data-act="'+id+'"]');
  function reset() {
    active.clear();
    movement.release();
    input.firing=input.fireQueued=input.fireLatch=P.ads=false;
    stick.removeAttribute('style');
    stick.firstElementChild.removeAttribute('style');
    for(const el of pad.querySelectorAll('.held')) el.classList.remove('held');
  }
  function pause() { if(S.mode==='playing') setMode('paused'); }
  if(portrait.addEventListener) portrait.addEventListener('change',pause);
  else portrait.addListener(pause);
  window.addEventListener('pagehide',pause);
  window.addEventListener('pageshow',()=>window.dispatchEvent(new Event('resize')));
  // Browser chrome can move independently of the layout viewport in app browsers.
  window.visualViewport?.addEventListener('resize',()=>{
    if(window.visualViewport.scale===1) window.dispatchEvent(new Event('resize'));
  });
  window.addEventListener('blur',pause);
  function move(e) {
    const a=active.get(e.pointerId);
    if(!a) return;
    const dx=e.clientX-a.x,dy=e.clientY-a.y;
    if(a.id==='move') {
      const radius=stick.offsetWidth*.42;
      const len=Math.hypot(dx,dy), scale=Math.min(1,radius/(len||1));
      stick.firstElementChild.style.transform='translate('+dx*scale+'px,'+dy*scale+'px)';
      const gain=Math.min(1,Math.max(0,(len/radius-.1)/.9))/(len||1);
      movement.steer(dx*gain,-dy*gain);
    } else if(a.id==='look'||a.id==='fire') {
      look(dx,dy,900/innerHeight);
      a.x=e.clientX; a.y=e.clientY;
    }
  }
  pad.onpointerdown=e=>{
    if(S.mode!=='playing') return;
    e.preventDefault();
    const el=e.target.closest('[data-act]');
    const id=el?.dataset.act || (e.clientX<innerWidth*.4?'move':'look');
    if([...active.values()].some(a=>a.id===id)) return;
    pad.setPointerCapture(e.pointerId);
    active.set(e.pointerId,{id,x:e.clientX,y:e.clientY,t:performance.now(),el});
    el?.classList.add('held');
    switch(id) {
      case 'move':
        stick.style.left=e.clientX+'px'; stick.style.top=e.clientY+'px'; break;
      case 'pause': pause(); break;
      case 'buy': shop.openShop(); break;
      case 'aim': P.ads=!P.ads; break;
      case 'fire': input.fireLatch=false; input.firing=input.fireQueued=true; break;
      case 'jump': movement.down('Space'); break;
      case 'low': movement.down('ControlLeft'); break;
      case 'reload': weapons.startReload(); break;
      case 'grenade': weapons.throwGrenade(); break;
      case 'swap': {
        const list=weapons.getW();
        for(let n=1;n<list.length;n++){
          const i=(P.wi+n)%list.length;
          if(list[i].owned){ weapons.switchWeapon(i); break; }
        }
        break;
      }
    }
  };
  pad.onpointermove=move;
  pad.onpointerup=pad.onpointercancel=pad.onlostpointercapture=e=>{
    const a=active.get(e.pointerId);
    if(!a) return;
    active.delete(e.pointerId);
    a.el?.classList.remove('held');
    if(a.id==='move'){
      movement.steer(0,0);
      stick.removeAttribute('style'); stick.firstElementChild.removeAttribute('style');
    }
    if(a.id==='fire') input.firing=false;
    if(a.id==='jump') movement.up('Space');
    if(a.id==='low'){
      movement.finishTouchCrouch(e.type==='pointerup' && performance.now()-a.t<260);
    }
  };
  function update(){

    button('low').classList.toggle('on',P.crouch);
    button('aim').classList.toggle('on',P.ads);
    stick.classList.toggle('on',P.sprinting);

  }
  return {reset,update};
}
