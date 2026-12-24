// Install one coherent, scoped release. A new worker waits for clients using
// the previous build to close, so a match is never interrupted by activation.
const root=self.registration.scope;
const version=new URL(self.location.href).searchParams.get('build');
const prefix='last-block:'+root;
const name=prefix+version;
const home=new URL('index.html',root).href;

self.addEventListener('install',event=>event.waitUntil((async()=>{
  const page=await fetch(home,{cache:'no-cache'});
  if(!page.ok) throw Error('Missing application shell');
  const html=await page.clone().text();
  if(!version || !html.includes('id="build">Build '+version+'<')) throw Error('Release changed');
  const {imports}=JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
  const assets=JSON.parse(html.match(/window\.ASSET_V = (\{.*?\});/)[1]);
  const files=new Set([...Object.values(imports),'app.webmanifest','assets/app/mark.svg']);
  for(const [path,hash] of Object.entries(assets)){
    // Only phones install this worker, and they load the phone copies.
    if(assets[path.replace('assets/','assets/phone/')]) continue;
    if(path.startsWith('assets/app/')){
      if(!path.endsWith('share.jpg')) files.add(path);
    } else files.add(path+'?v='+hash);
  }
  const cache=await caches.open(name);
  try {
    const requests=Array.from(files,path=>{
      const url=new URL(path,root);
      if(!url.href.startsWith(root)) throw Error('Invalid game asset');
      return new Request(url,{cache:url.search?'default':'no-cache'});
    });
    await cache.addAll(requests);
    await cache.put(home,page);
  } catch(error) {
    await caches.delete(name);
    throw error;
  }
})()));

self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys()) if(key.startsWith(prefix)&&key!==name) await caches.delete(key);
  await self.clients.claim();
})()));

self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET'||!req.url.startsWith(root)||req.headers.has('range')) return;
  const path=req.url.split('?')[0];
  if(req.mode==='navigate' && (path===root||path===home)){
    event.respondWith((async()=>{
      try {
        const response=await fetch(req,{cache:'no-cache'});
        if(response.status<500) return response;
      } catch {}
      return (await caches.match(home,{cacheName:name})) || Response.error();
    })());
  } else if(req.mode!=='navigate') {
    event.respondWith(caches.match(req,{cacheName:name}).then(hit=>hit||fetch(req)));
  }
});
