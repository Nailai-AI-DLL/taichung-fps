import { PLAYER, WAVES, expandWave } from './config.js';

export const modes = {
  casual: {
    name:'Casual', hp:150, damage:.7, enemyHP:.9, regenDelay:3, regenCap:150,
    drops:1.5, income:1.25, price:.85, intermission:18, firstDelay:8, retries:2,
    gap:1.15, limit:10, shooters:4, counts:[6,8,11,14,18,23],
  },
  standard: {
    name:'Standard', hp:PLAYER.hp, damage:1, enemyHP:1, regenDelay:5, regenCap:70,
    drops:1, income:1, price:1, intermission:14, firstDelay:5, retries:1,
    gap:.9, limit:14, shooters:5, counts:[8,12,16,21,27,36],
  },
  hardcore: {
    name:'Hardcore', hp:100, damage:1.2, enemyHP:1, regenDelay:Infinity, regenCap:0,
    drops:.8, income:1, price:1.1, intermission:10, firstDelay:3, retries:0,
    gap:.78, limit:14, shooters:7, counts:[10,15,21,28,36,46],
  },
};

// Largest remainders preserve each wave's mix and exact budget.
export function waveQueue(mode, n) {
  const wave = WAVES[n], entries = Object.entries(wave.units);
  const total = entries.reduce((sum,[,count])=>sum+count,0);
  const scaled = entries.map(([type,count])=>[type,count*mode.counts[n]/total]);
  const units = Object.fromEntries(scaled.map(([type,v])=>[type,Math.floor(v)]));
  const extra = mode.counts[n] - Object.values(units).reduce((a,b)=>a+b,0);
  scaled.sort((a,b)=>b[1]%1-a[1]%1);
  for (const [type] of scaled.slice(0,extra)) units[type]++;
  return expandWave({...wave, units});
}

export function spawnGap(mode,n,remaining) {
  const progress = 1 - remaining/mode.counts[n];
  const factor = progress < .2 ? 1.25 : progress < .5 ? .9 : progress < .65 ? 1.8 : .75;
  return mode.gap * (n < 3 ? 1 : factor);
}

export function checkpoint(S,P,weapons,pickups) {
  const {wave,queue,time,kills,heads,shots,hits,money,earned} = S;
  const {wi,hp,lastHurt,grenades,yaw,pitch,pos} = P;
  return {
    run:{wave,queue:[...queue],time,kills,heads,shots,hits,money,earned},
    player:{wi,hp,lastHurt,grenades,yaw,pitch}, x:pos.x,z:pos.z,
    inventory:weapons.map(({owned,mag,reserve})=>({owned,mag,reserve})),
    pickups:pickups.map(({type,t,mesh})=>({type,t,x:mesh.position.x,z:mesh.position.z})),
  };
}
