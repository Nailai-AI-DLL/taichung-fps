// Coordinates are fractions of the safe landscape viewport, before mirroring.
export const actions=['pause','buy','grenade','swap','reload','fire','aim','jump','low'];
export const ranges={
  horizontal:[40,180,100], vertical:[40,180,100], dead:[0,30,10], sprint:[60,100,86],
  size:[80,140,100], opacity:[30,100,82]
};
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));
function setting(key,value) {
  const [min,max,fallback]=ranges[key];
  return Number.isFinite(value)?clamp(value,min,max):fallback;
}
export function preferences(data) {
  const cfg={left:data?.left===true,fingers:[3,4].includes(data?.fingers)?data.fingers:2,layouts:{}};
  for(const key of ['horizontal','vertical','dead','sprint']) cfg[key]=setting(key,data?.[key]);
  for(const n of [2,3,4]){
    const layout=cfg.layouts[n]={};
    for(const id of actions){
      const item=data?.layouts?.[n]?.[id];
      const control=layout[id]={size:setting('size',item?.size),opacity:setting('opacity',item?.opacity??(id==='fire'?100:82))};
      if(Number.isFinite(item?.x)&&Number.isFinite(item?.y)){
        control.x=clamp(item.x,0,1); control.y=clamp(item.y,0,1);
      }
    }
  }
  return cfg;
}

export function joystick(dx,dy,radius,dead) {
  const len=Math.hypot(dx,dy);
  const gain=clamp((len/radius-dead)/(1-dead),0,1)/(len||1);
  return [dx*gain,-dy*gain];
}

export function anchors(n,w,h){
  const u=h/w;
  return {
    pause:[.05*u,.06],buy:[.105*u,.94],grenade:[Math.max(.33*h,104)/w,.94],
    swap:[1-.40*u,.94],reload:[1-.055*u,.94],
    fire:n>=3?[.14*u,.32]:[1-.237*u,.70],
    aim:n===4?[1-.25*u,.31]:[1-.42*u,.56],
    jump:[1-.065*u,.487],low:[1-.065*u,.76]
  };
}
