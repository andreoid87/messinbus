import {base,day,clock,shift,service} from './gtfs.js'
const meters=([a,b],[x,y])=>Math.hypot((a-x)*111195,(b-y)*111195*Math.cos(a*Math.PI/180))
const distance=m=>m<1000?Math.round(m)+' m':(m/1000).toFixed(1)+' km'
const dateOf=k=>k.slice(0,8).replace(/(....)(..)(..)/,'$1-$2-$3')
const minute=ms=>Math.max(0,Math.ceil(ms/60000))
export function score(g,v){
 const p=v?.position
 if(!g||!Number.isFinite(p?.latitude)||!Number.isFinite(p.longitude))return {rank:Infinity}
 const m=meters([g.latitude,g.longitude],[p.latitude,p.longitude])
 let rank=m
 if(g.speed>1.5&&p.speed>1.5&&Number.isFinite(g.heading)&&Number.isFinite(p.bearing))
  rank+=180*(1-Math.cos((g.heading-p.bearing)*Math.PI/180))
 if(Number.isFinite(g.speed)&&Number.isFinite(p.speed))rank+=Math.abs(g.speed-p.speed)*6
 return {m,rank}
}
export function progress(t,key,live,v,now=Date.now()){
 const start=base(dateOf(key)),eta=i=>live.get(key+'/'+i)??start+t.times[i]*1000
 const at=v?.status==='STOPPED_AT'
 const i=v?v.i:t.st.findIndex((_,j)=>eta(j)>=now)
 const next=i<0?t.st.length:i
 const remaining=end=>t.st.slice(next,end+1).reduce((n,_,j)=>n+Number(!(at&&!j)&&eta(next+j)!==-1),0)
 return {eta,next,remaining,at}
}
let leaflet
function loadMap(){
 if(!leaflet)leaflet=Promise.all(['css','js'].map(type=>new Promise((resolve,reject)=>{
  const el=document.createElement(type==='css'?'link':'script')
  if(type==='css'){el.rel='stylesheet';el.href='./leaflet.css'}else el.src='./leaflet.js'
  el.onload=resolve;el.onerror=reject;document.head.append(el)
 }))).catch(e=>{leaflet=null;throw e})
 return leaflet
}
export function createRide({main,esc,tag,dest,label,norm,icon,read}){
 const $=s=>main.querySelector(s)
 let root,watch,geo,why,key,t,end,walk,map,seq=0,timer,audio,alarm=false,fired=false,initial=0,mode,limit,lastList=0
 const name=i=>esc(label(t.st[i])),coords=i=>read().db.stops[t.st[i]].slice(2,4)
 const fresh=k=>{const v=read().vehicles.get(k);return navigator.onLine&&v&&Math.abs(Date.now()-v.ms)<180000?v:null}
 const state=()=>progress(t,key,read().live,fresh(key))
 const cancelled=k=>read().live.get(k)===-1
 const departure=(trip,k)=>clock(base(dateOf(k))+trip.times[0]*1000)
 const btn=(action,text,cls='link')=>`<button class="${cls}" data-act="${action}">${text}</button>`
 const filter=(hint)=>`<input type="search" class="filter" placeholder="${hint}" aria-label="${hint}" autocomplete="off">`
 const info=()=>`<div class="trip">${tag(t.r)}<span>${dest(t)}<small>Partenza delle ${departure(t,key)}</small></span>${btn('list','Cambia bus')}</div>`
 function unwatch(){if(watch!=null)navigator.geolocation.clearWatch(watch);watch=null;geo=null}
 function reset(){
  ++seq;map?.remove();map=null;unwatch();alarm=fired=false
  if(audio){audio.close().catch(()=>{});audio=null}
 }
 function close(){
  if(!root)return
  reset();clearInterval(timer);root=null;mode='';walk=null;t=null
 }
 function open(){
  if(root?.isConnected)return
  close()
  main.innerHTML='<section id="ride"></section>';root=$('#ride')
  root.onclick=click;root.oninput=e=>{if(e.target.matches('.filter')){limit=12;mode==='list'?list():stops()}}
  picker();timer=setInterval(()=>{if(mode==='travel'&&!document.hidden)tick()},1000)
 }
 function page(title,body){
  root.innerHTML=`<div class="section"><h1>${title}</h1><a href="#">${mode==='travel'?'Termina':'Chiudi'}</a></div>${body}`
  root.scrollIntoView({block:'start'})
 }
 function picker(){
  reset();mode='list';limit=12;lastList=0;why='Cerco la tua posizione…'
  page('Sono sul bus',`<div id="geo" class="sub"></div>${filter('Filtra per linea o direzione')}<div id="candidates"></div><p class="sub">Il GPS serve solo a ordinare i bus e resta sul dispositivo. Verifica linea e direzione prima di scegliere.</p>`)
  list()
  const token=seq
  function fail(){if(token===seq){why='GPS non disponibile. Scegli la linea manualmente.';geo=null;list()}}
  if(!navigator.geolocation)return fail()
  watch=navigator.geolocation.watchPosition(p=>{
   if(token!==seq)return
   geo=p.coords
   if(!lastList||Date.now()-lastList>5000)list()
  },fail,{enableHighAccuracy:true,maximumAge:10000,timeout:10000})
 }
 function list(){
  if(mode!=='list')return
  const {db,live,vehicles,gpsPending}=read(),now=Date.now(),q=norm($('.filter').value)
  const rows=[]
  for(const d of [day(now),shift(day(now),-1)]){
   const active=service(db,d),start=base(d)
   for(const trip of db.trips){
    const k=d.replaceAll('-','')+'/'+trip.id,v=fresh(k)
    if(cancelled(k)||(!v&&(!active.has(trip.s)||start+trip.times[0]*1000>now||start+trip.times.at(-1)*1000<now)))continue
    if(q&&!norm(trip.r+' '+dest(trip)+' '+db.routes[trip.r][1]).includes(q))continue
    const {rank,m}=score(geo,v)
    rows.push({k,trip,v,rank,m,exact:q===norm(trip.r)})
   }
  }
  rows.sort((a,b)=>b.exact-a.exact||!!b.v-!!a.v||a.rank-b.rank||a.trip.r.localeCompare(b.trip.r,'it',{numeric:true})||a.trip.times[0]-b.trip.times[0])
  $('#geo').textContent=geo?(rows[0]?.m!=null?'Bus ordinati per compatibilità · GPS ±'+Math.round(geo.accuracy)+' m':'Nessun GPS del mezzo disponibile. Scegli la corsa.') :why
  const html=rows.slice(0,limit).map(({k,trip,v,m})=>{
   const n=progress(trip,k,live,v,now).next
   const prefix=v?.status==='STOPPED_AT'?'Fermo a ':v?'Verso ':'Orario previsto · '
   return `<button class="choice" data-key="${esc(k)}">${tag(trip.r)}<span>${dest(trip)}<small>${prefix}${esc(label(trip.st[n]||trip.st.at(-1)))}</small><small>Partenza ${departure(trip,k)} · ${v?'GPS '+clock(v.ms):'Programmata'}</small></span>${m==null?'':'<small>'+distance(m)+'</small>'}${icon('chev')}</button>`
  }).join('')
  const out=$('#candidates')
  if(!out.contains(document.activeElement)||document.activeElement?.dataset.act==='more')out.innerHTML=(html||'<p>Nessun bus trovato.</p>')+(rows.length>limit?btn('more','Mostra altri','wide'):'')
  if(geo)lastList=now
 }
 function choose(){
  reset();mode='choose';walk=null
  page('Dove scendi?',info()+'<div class="tabs">'+btn('choose','Fermate','')+btn('map','Sulla mappa','')+'</div><div id="target"></div>')
  $('.tabs button').setAttribute('aria-pressed','true')
  $('#target').innerHTML=filter('Cerca tra le prossime fermate')+'<div id="stops"></div>'
  stops()
 }
 function options(){
  const {next,eta}=state()
  return t.st.map((s,i)=>i).filter(i=>i>=next&&eta(i)!==-1&&!cancelled(key))
 }
 function stops(){
  const q=norm($('.filter').value),{eta,next}=state()
  $('#stops').innerHTML=options().filter(i=>norm(label(t.st[i])+' '+t.st[i]).includes(q)).map(i=>
   `<button class="choice" data-stop="${i}"><span>${name(i)}${i===next?'<small>'+(fresh(key)?'Fermata segnalata dal bus':'Da orario')+'</small>':''}</span><small>${clock(eta(i))}</small>${icon('chev')}</button>`).join('')||'<p>Nessuna fermata disponibile. Controlla la corsa o il filtro.</p>'
 }
 async function showMap(){
  reset();mode='map'
  const token=seq,ids=options()
  $('.tabs button').setAttribute('aria-pressed','false')
  $('.tabs button:last-child').setAttribute('aria-pressed','true')
  $('#target').innerHTML='<p class="sub">Tocca la destinazione sulla mappa. I punti blu sono le fermate disponibili.</p><div class="tripmap" aria-label="Mappa delle fermate"></div><div id="result" aria-live="polite"></div><p class="sub">Per calcolare il tratto a piedi, il punto scelto e le fermate vicine vengono inviati a routing.openstreetmap.de (OSRM).</p>'
  if(!ids.length){$('#target').textContent='Nessuna fermata rimasta.';return}
  try{
   await loadMap();if(token!==seq)return
   const L=window.L
   map=L.map($('.tripmap'),{attributionControl:true})
   map.attributionControl.setPrefix(false)
   L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'}).addTo(map)
   const points=ids.map(coords)
   map.fitBounds(points,{padding:[22,22],maxZoom:16})
   L.polyline(points,{color:'#1256cc',weight:3,opacity:.65,interactive:false,dashArray:'6 5'}).addTo(map)
   for(const i of ids)L.circleMarker(coords(i),{radius:5,color:'#1256cc',fillColor:'#fff',fillOpacity:1,weight:2,interactive:false}).addTo(map)
   let pin,stopPin,point
   map.on('click',e=>{
    point=[e.latlng.lat,e.latlng.lng]
    pin?.remove();stopPin?.remove();walk=null;seq++
    pin=L.circleMarker(point,{radius:9,color:'#fff',weight:3,fillColor:'#c63248',fillOpacity:1,interactive:false}).addTo(map)
    $('#result').innerHTML=btn('route','Calcola la fermata migliore','primary')
   })
   $('#result').onclick=async e=>{
    if(e.target.dataset.act!=='route')return
    const id=++seq
    $('#result').innerHTML='<p>Calcolo del percorso a piedi…</p>'
    const candidates=options().map(i=>({i,m:meters(coords(i),point)})).sort((a,b)=>a.m-b.m).slice(0,8)
    if(!candidates.length){$('#result').textContent='Corsa terminata';return}
    const pairs=[...candidates.map(c=>coords(c.i)),point].map(([x,y])=>y.toFixed(5)+','+x.toFixed(5)).join(';')
    let best
    try{
     const r=await fetch('https://routing.openstreetmap.de/routed-foot/table/v1/driving/'+pairs+'?annotations=distance,duration&destinations='+candidates.length,{signal:AbortSignal.timeout(8500),credentials:'omit'})
     const data=await r.json()
     if(id!==seq)return
     if(data.code==='Ok'&&data.destinations[0].distance<100){
      const {eta}=state()
      best=candidates.map(({i},j)=>({i,m:data.distances[j][0],sec:data.durations[j][0],snap:data.sources[j].distance}))
       .filter(c=>c.snap<100&&Number.isFinite(c.sec)&&Number.isFinite(c.m)&&options().includes(c.i))
       .sort((a,b)=>Math.max(Date.now(),eta(a.i))+a.sec*1000-Math.max(Date.now(),eta(b.i))-b.sec*1000)[0]
     }
    }catch{}
    if(id!==seq)return
    walk={...(best||candidates[0]),point}
    stopPin=L.circleMarker(coords(walk.i),{radius:8,color:'white',fillColor:'#007659',fillOpacity:1,weight:3,interactive:false}).addTo(map)
    $('#result').innerHTML=`<div class="walk"><b>${name(walk.i)}</b><small>${walking()}</small></div><button class="primary" data-stop="${walk.i}">Scendi qui</button>`
    $('#result').scrollIntoView({block:'nearest'})
   }
  }catch{if(token===seq)$('#target').textContent='Mappa non disponibile. Seleziona una fermata dall’elenco.'}
 }
 function walking(){
  return walk.sec==null?'Percorso non disponibile · '+distance(walk.m)+' in linea d’aria':distance(walk.m)+' a piedi · circa '+minute(walk.sec*1000)+' min'
 }
 function travel(i){
  if(!options().includes(i)){choose();return}
  if(mode!=='map')walk=null
  reset();mode='travel';end=i;initial=state().remaining(end)
  page('In viaggio',info()+'<div id="eta"></div>'+btn('choose','Cambia destinazione')+'<div id="signal" class="notice" role="status"></div>'+btn('alarm','Avvisami 2 fermate prima','primary')+'<p class="sub">Tieni la pagina aperta e lo schermo acceso. L’avviso usa suono e vibrazione se supportati. Senza GPS del bus si basa sugli orari stimati.</p>')
  tick()
 }
 function sound(){
  navigator.vibrate?.([350,180,350])
  if(!audio)return
  for(const [j,hz] of [660,880,990].entries()){
   const osc=audio.createOscillator(),gain=audio.createGain(),a=audio.currentTime+j*.28
   osc.frequency.value=hz;osc.connect(gain);gain.connect(audio.destination)
   gain.gain.setValueAtTime(.001,a);gain.gain.exponentialRampToValueAtTime(.25,a+.025);gain.gain.exponentialRampToValueAtTime(.001,a+.26)
   osc.start(a);osc.stop(a+.27)
  }
 }
 function tick(){
  const {eta,next,remaining,at}=state(),ms=eta(end),now=Date.now(),v=fresh(key),n=remaining(end)
  const skipped=cancelled(key)||ms===-1,passed=next>end,here=next===end&&at
  const done=skipped||passed||here
  const button=$('[data-act=alarm]')
  const real=read().live.has(key+'/'+end)
  const status=skipped?'Corsa annullata o fermata saltata':passed?(v?'Fermata superata':'Orario di arrivo superato'):here?'Scendi qui':ms<=now?'Orario previsto superato':minute(ms-now)+' min'
  const extra=walk?`<div class="walk">${walking()}${walk.sec!=null&&!done&&ms>=now?'<br>Arrivo a destinazione verso le '+clock(ms+walk.sec*1000):''}<a class="link" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/dir/?api=1&origin=${coords(end).join(',')}&destination=${walk.point.join(',')}&travelmode=walking">Indicazioni a piedi</a></div>`:''
  let nextId=at?next+1:next;while(nextId<=end&&eta(nextId)===-1)nextId++
  const content=`<div class="eta"><small>Scendi a</small><h2>${name(end)}</h2><strong>${status}</strong>${done?'':`<b>${n} ${n===1?'fermata':'fermate'} · arrivo ${clock(ms)}</b><div class="progress"><div style="width:${100*Math.max(0,1-n/Math.max(1,initial))}%"></div></div><small>${real?'Stima in tempo reale':'Orario programmato'} · ${v?'GPS bus '+clock(v.ms):'Posizione bus non disponibile'}</small>`}</div>${!done&&nextId<=end?'<small>Prossima fermata'+(v?'':' prevista')+'</small><b>'+name(nextId)+'</b>':''}${skipped?'':extra}`
  if($('#eta').dataset.last!==content){$('#eta').innerHTML=content;$('#eta').dataset.last=content}
  if(alarm&&!fired&&!skipped&&!passed&&n<=2){fired=true;sound()}
  $('#signal').textContent=done?'':n<=2?(n===1?'Scendi alla prossima fermata':'Preparati a scendere tra 2 fermate'):''
  button.hidden=done||fired;button.textContent=alarm?'Disattiva avviso':'Avvisami 2 fermate prima'
 }
 function click(e){
  const b=e.target.closest('button');if(!b)return
  const a=b.dataset
  if(a.key){
   key=a.key;t=read().idx.trips.get(key.slice(9))
   if(t)choose()
  }else if(a.stop!=null)travel(+a.stop)
  else if(a.act==='list')picker()
  else if(a.act==='more'){limit+=25;b.blur();list()}
  else if(a.act==='choose')choose()
  else if(a.act==='map')showMap()
  else if(a.act==='alarm'){
   alarm=!alarm
   if(alarm)try{audio??=new (window.AudioContext||window.webkitAudioContext)();audio.resume().catch(()=>{})}catch{}
   tick()
  }
 }
 function update(){
  if(!root?.isConnected)return
  if(mode==='list')list()
  if(mode==='travel')tick()
  if(mode==='choose')stops()
 }
 return {open,close,update}
}
