import {raycastWorld, resolveCircle, flowTarget, flowField, cellIx, GRID_N} from './core.js';

export function visibleFrom(p,yaw,height,target,eye,colliders) {
  const x=target.x-p.x, z=target.z-p.z;
  if(x*Math.sin(yaw)+z*Math.cos(yaw)<Math.cos(70*Math.PI/180)*Math.hypot(x,z)) return false;
  return raycastWorld(p.x,p.y+height,p.z,x,target.y+eye-.25-p.y-height,z,colliders)>=1;
}

// Share the route between actors who want to reach the same grid cell.
export function rememberedRoutes(grid, keep=48) {
  const fields=new Map();
  return (p,x,z,out,ahead=0)=>{
    const ix=cellIx(x), iz=cellIx(z), key=ix+iz*GRID_N;
    let field=fields.get(key);
    if(field) fields.delete(key);
    else {
      if(fields.size>=keep) fields.delete(fields.keys().next().value);
      field=flowField(grid,ix,iz,new Int16Array(grid.length));
    }
    fields.set(key,field); // the most recently used stay
    flowTarget(grid,field,p.x,p.z,x,z,out);
    // Cut across the steps of the grid: aim for the farthest cell with free ground all the way there.
    if(ahead && !grid[cellIx(p.x)+cellIx(p.z)*GRID_N]) {
      const at={...out}, next={x:0,z:0};
      for(let i=0;i<ahead;i++) {
        flowTarget(grid,field,at.x,at.z,x,z,next);
        if((next.x===at.x && next.z===at.z) || !openGround(grid,p,next)) break;
        out.x=at.x=next.x; out.z=at.z=next.z;
      }
    }
    return out;
  };
}

export function openGround(grid,a,b) {
  const steps=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.5);
  for(let i=1;i<=steps;i++) {
    const t=i/steps;
    if(grid[cellIx(a.x+(b.x-a.x)*t)+cellIx(a.z+(b.z-a.z)*t)*GRID_N]) return false;
  }
  return true;
}

export function moveActor(p,dx,dz,walls) {
  const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.2));
  for(let i=0;i<steps;i++){
    p.x+=dx/steps; p.z+=dz/steps;
    resolveCircle(p,.4,0,1.7,walls);
  }
}

export function separateActors(a,b,walls){
  const x=b.x-a.x,z=b.z-a.z,d=Math.hypot(x,z);
  if(d>=.9)return;
  const nx=d>1e-5?x/d:1,nz=d>1e-5?z/d:0;
  const amount=(.9-d)*.5;
  moveActor(a,-nx*amount,-nz*amount,walls);
  moveActor(b,nx*amount,nz*amount,walls);
}
