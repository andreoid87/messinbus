const key='messinbus-pages-v1',files=['./','./index.html','./manifest.webmanifest','./messinbus.png','./bus-32.png','./bus-64.png','./bus-192.png','./bus-512.png','./bus-maskable.png','./apple-touch-icon.png','./porto.svg','./app.js','./ride.js','./ride.css','./leaflet-LICENSE.txt','./leaflet.js','./leaflet.css','./app.css','./gtfs.js','./provider.js','./atm.bin']
self.oninstall=e=>e.waitUntil(caches.open(key).then(c=>c.addAll(files)).then(()=>self.skipWaiting()))
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('messinbus-pages-')&&k!==key).map(k=>caches.delete(k)))).then(()=>clients.claim()))
const assets=new Set(files.map(path=>new URL(path,self.registration.scope).href))
self.onfetch=e=>{
 if(e.request.method!=='GET'||!assets.has(e.request.url))return
 e.respondWith(caches.open(key).then(c=>c.match(e.request)).then(r=>r||fetch(e.request)))
}
