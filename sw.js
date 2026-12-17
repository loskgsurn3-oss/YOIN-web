const CACHE='yoin-shell-v26-core';
const SHELL=['./','./index.html','./weread.js','./weread-core.js','./weread-mobile.js','./weread-provider.js','./weread.css','./discovery.js','./book-catalog.js','./book-covers.js','./supabase/functions/discovery/core.js','./manifest.webmanifest','./yoin-192.png','./yoin-512.png','./cover.webp.png','./yoin-180.png','./yoin-logo.svg'];
// Serve the HTML and its modules from one installed release. Never cache API responses.
self.addEventListener('install', event => event.waitUntil(
 caches.open(CACHE).then(cache=>cache.addAll(SHELL.map(url=>new Request(url,{cache:'reload'}))))
 .then(()=>self.skipWaiting())
));
self.addEventListener('activate', event => event.waitUntil(
 caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('yoin-shell-')&&k!==CACHE).map(k=>caches.delete(k))))
 .then(()=>self.clients.claim())
));
self.addEventListener('fetch',event=>{
 const r=event.request;
 if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
 const url=new URL(r.url);
 const entry=r.mode==='navigate'&&['./','./index.html'].some(path=>new URL(path,self.registration.scope).pathname===url.pathname);
 event.respondWith(caches.open(CACHE).then(cache=>cache.match(entry?'./index.html':r))
  .catch(()=>null).then(hit=>hit||fetch(r)));
});
