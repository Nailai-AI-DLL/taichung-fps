import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const browser = await chromium.launch({channel:'chromium',args:['--mute-audio']});
try {
  const page = await browser.newPage({viewport:{width:960,height:540}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto((process.env.GAME_URL || 'http://127.0.0.1:5273/')+'?quality=classic&nolock=1');
  for (const [key,hp,damage,price,retries,counts] of [
    ['casual',150,7,1700,2,[6,8,11,14,18,23]],
    ['standard',100,10,2000,1,[8,12,16,21,27,36]],
    ['hardcore',100,12,2200,0,[10,15,21,28,36,46]],
  ]) {
    await page.click('#btnStart');
    assert.equal(await page.getAttribute('[aria-pressed=true][data-difficulty]','data-difficulty'),'standard');
    await page.click('[data-difficulty='+key+']');
    await page.click('#btnDeploy');
    const result = await page.evaluate(()=>{
      const g=__game, {S,P}=g;
      const hp=P.hp;
      g.damagePlayer(10);
      const damage=hp-P.hp;
      S.money=3000;
      g.openShop(); g.buy('m24'); g.closeShop();
      const price=3000-S.money;
      S.interT=.001;
      g.step();
      const retries=S.retries;
      while(S.retries>0){
        S.money+=200; S.kills++; g.W()[2].mag=0;
        g.damagePlayer(999);
        document.querySelector('#btnContinue').click();
        if(S.mode!=='playing'||S.money!==3000-price||S.kills||g.W()[2].mag!==5||!g.W()[2].owned) throw Error('checkpoint');
      }
      g.damagePlayer(999);
      if(document.querySelector('#btnContinue').offsetWidth) throw Error('extra retry');
      document.querySelector('#btnRestart').click();
      const counts=[];
      for(let i=0;i<550 && S.mode==='playing';i++){
        g.step(60);
        for(const e of g.enemies) if(e.alive) {
          counts[S.wave]=(counts[S.wave]||0)+1;
          g.damageEnemy(e,10000,false);
        }
      }
      return {hp,damage,price,retries,counts,mode:S.mode};
    });
    console.log(key,result);
    assert.deepEqual(result,{hp,damage,price,retries,counts,mode:'won'});
    await page.click('#btnEndMenu');
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
