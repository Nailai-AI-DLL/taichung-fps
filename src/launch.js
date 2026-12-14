const $=id=>document.getElementById(id);
const all=attr=>document.querySelectorAll('['+attr+']');
const root=new URL('./',location.href);
const build=()=>$('build').textContent.split(' ')[1];

export function setupLaunch(touch,scenery) {
  if(!touch) return;
  const standalone=matchMedia('(display-mode: standalone)');
  const installed=()=>standalone.matches || navigator.standalone;
  const fullscreen=()=>document.fullscreenElement || document.webkitFullscreenElement;
  function refresh(){
    for(const b of all('data-install')) b.hidden=!!installed();
    for(const b of all('data-full')) {
      b.hidden=!!installed();
      b.textContent=fullscreen()?'EXIT FULLSCREEN':'FULLSCREEN';
    }
  }
  function help(title,text){
    $('helpTitle').textContent=title;
    $('helpBody').textContent=text;
    $('appLink').value=root.href;
    $('copyGame').textContent='COPY LINK';
    $('appHelp').hidden=false;
  }
  $('helpContinue').onclick=$('helpClose').onclick=()=>{ $('appHelp').hidden=true; };
  $('copyGame').onclick=async()=>{
    try { await navigator.clipboard.writeText(root.href); $('copyGame').textContent='COPIED'; }
    catch { $('appLink').select(); $('copyGame').textContent='SELECTED'; }
  };
  const instructions=/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1
    ? 'Open in Safari, tap Share, then Add to Home Screen. Launch from the new icon for a standalone view.'
    : 'Open in your browser and choose Install app or Add to Home screen from its menu.';
  for(const b of all('data-install')) b.onclick=async()=>{
    const offer=window.installOffer;
    if(offer){
      window.installOffer=null;
      try { await offer.prompt(); return; } catch {}
    }
    help('Install game',instructions);
  };
  for(const b of all('data-full')) b.onclick=async()=>{
    const el=document.documentElement;
    try {
      if(fullscreen()){
        await (document.exitFullscreen||document.webkitExitFullscreen).call(document);
      } else {
        await (el.requestFullscreen||el.webkitRequestFullscreen).call(el,{navigationUI:'hide'});
        try { await screen.orientation.lock('landscape'); } catch {}
      }
    } catch { help('Full screen unavailable',instructions); }
  };
  for(const event of ['fullscreenchange','webkitfullscreenchange']) document.addEventListener(event,refresh);
  window.addEventListener('appinstalled',()=>{window.installOffer=null;for(const b of all('data-install')) b.hidden=true;});
  refresh();
  if(!installed() && /Twitter|XWebView|\bXApp\b/i.test(navigator.userAgent)){
    help('Playing inside X','For fullscreen and installation, open this link in Safari or Chrome from the X menu. You can also continue here.');
  }
  // Prioritise interactive assets before populating the offline copy.
  if('serviceWorker' in navigator && isSecureContext){
    Promise.resolve(scenery).catch(()=>{}).then(cacheGame);
  }
}

async function cacheGame(){
  const status=text=>{ $('appStatus').textContent=text; };
  try{
    const reg=await navigator.serviceWorker.register('./sw.js?build='+build(),{updateViaCache:'none'});
    function check(){
      if(reg.waiting && reg.active) status('UPDATE READY · CLOSE GAME TABS TO APPLY');
      else if(reg.active?.state==='activated') status('OFFLINE READY');
      else status('SAVING FOR OFFLINE PLAY');
    }
    function watch(){
      const worker=reg.installing;
      worker?.addEventListener('statechange',()=>{
        if(worker.state==='redundant') status('ONLINE ONLY');
        else check();
      });
      check();
    }
    reg.addEventListener('updatefound',watch);
    watch();
    await navigator.serviceWorker.ready;
    check();
  }catch{status('ONLINE ONLY');}
}
