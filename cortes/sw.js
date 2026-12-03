const V='cortes-v4';
const FILES=['./','index.html','three.min.js','GLTFLoader.js','modelos/cow.glb','modelos/pig.glb','modelos/sheep.glb','modelos/fish.glb','modelos/vaca.json','modelos/vaca.bin','modelos/cerdo.json','modelos/cerdo.bin','modelos/cordero.json','modelos/cordero.bin','modelos/pescado.json','modelos/pescado.bin','manifest.webmanifest','icons/icon-180.png','icons/icon-192.png','icons/icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;
  e.respondWith(fetch(r).then(res=>{if(res&&res.ok){const cp=res.clone();caches.open(V).then(c=>c.put(r,cp))}return res}).catch(()=>caches.match(r,{ignoreSearch:true})))});
