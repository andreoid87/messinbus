import {index,arrivals,day,clock,shift,base,service,local} from './gtfs.js'
import {load,check,fetchLive,fetchPositions} from './provider.js'
const $=s=>document.querySelector(s), main=$('main'),query=$('#query'),priority=['20','20 BIS','22','22 BIS','23']
const paths={star:'M12 2 15 8.5 22 9.5 17 14.5 18.2 22 12 18.3 5.8 22 7 14.5 2 9.5 9 8.5Z',near:'M3 11 21 3 13 21 11 13Z',lines:'M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1',pin:'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',live:'M8 7a7 7 0 0 0 0 10M16 7a7 7 0 0 1 0 10M5 4a11 11 0 0 0 0 16M19 4a11 11 0 0 1 0 16M11 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0',time:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 6v6l4 2',date:'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4',chev:'m9 6 6 6-6 6',back:'m15 6-6 6 6 6'}
const icon=(k)=>`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[k]}"/></svg>`
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'),enc=encodeURIComponent
const get=k=>{try{return localStorage.getItem(k)}catch{}},save=(k,v)=>{try{localStorage.setItem(k,v)}catch{}}
let db,idx,live=new Map,stamp=0,state='Connessione…',busy=false,limit=12,date='',pos,geo='',fav=new Set(JSON.parse(get('saved')||'[]')),station=get('stop')||'100',routes,search
const favBtn=k=>`<button class="star" data-fav="${esc(k)}" aria-pressed="${fav.has(k)}" aria-label="${fav.has(k)?'Rimuovi dai preferiti':'Aggiungi ai preferiti'}">${icon('star')}</button>`
const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9/]/g,'')
const label=id=>db.stops[id][0].trim(),tag=r=>`<strong class="badge">${esc(db.routes[r][0].toUpperCase())}</strong>`
function dest(t){
 let name=db.stops[t.st.at(-1)]
 const names={'Torr. Faro':'Torre Faro','Staz. Centrale':'Stazione Centrale','Caval.tti':'Terminal Cavallotti','Mus.':'Terminal Museo','Citt.lla Universitaria':'Cittadella Universitaria','V. Pietro Nenni':'Via Pietro Nenni','Camaro Sup.':'Camaro Superiore','S. Michele':'San Michele','piazza Gonzaga':'Piazza Gonzaga',"VD'Alcontres-Papardo":"Viale D’Alcontres · Papardo"}
 return esc(names[t.h]||t.h||name[0])
}
function setup(data){
 db=data;idx=index(db)
 if(!db.stops[station])station=db.stops[100]?'100':idx.stops.keys().next().value
 routes=[...new Set([...priority,...Object.keys(db.routes).sort((a,b)=>a.localeCompare(b,'it',{numeric:true}))])].filter(r=>db.routes[r])
 search=[...routes.map(id=>['r',id,norm(id),norm(db.routes[id][1])]),...Object.keys(db.stops).map(id=>['s',id,norm(label(id)),norm(db.stops[id][1])])]
 $('#valid').textContent='Orari fino al '+pretty(db.until)+' · Verificati il '+pretty(day(db.version))
}
const pretty=d=>d.split('-').reverse().join('/')
function row(type,id,meta=''){
 let stop=type==='s'
 if(!(stop?db.stops[id]:db.routes[id]))return ''
 return `<div class="item"><a href="#${type}/${enc(id)}">${stop?icon('pin'):tag(id)}<span>${esc(stop?label(id):db.routes[id][1])}${stop?`<small>Fermata ${esc(id)}${meta}</small>`:''}</span></a>${favBtn(type+'/'+id)}</div>`
}
function fuzzy(q,s){
 if(q.length<4||/^\d+$/.test(q))return false
 for(let j=0;j<=s.length-q.length+1;j++){
 let i=0;while(i<q.length&&q[i]===s[j+i])i++
 for(let [a,b] of [[1,1],[0,1],[1,0]])if(s.startsWith(q.slice(i+a),j+i+b))return true
 if(q[i]===s[j+i+1]&&q[i+1]===s[j+i]&&s.startsWith(q.slice(i+2),j+i+2))return true
 }
 return false
}
function results(){
 let q=norm(query.value.trim()).slice(0,80),matches=[]
 for(let [k,id,n,l] of search){
 let score=n===q||id===q?0:n.startsWith(q)?1:n.includes(q)||l.includes(q)?2:fuzzy(q,n)||fuzzy(q,l)?3:4
 if(score<4)matches.push([k,id,score])
 }
 matches.sort((a,b)=>a[2]-b[2])
 main.innerHTML=section('Risultati')+(matches.length?matches.slice(0,limit).map(([k,id])=>row(k,id)).join('')+more(matches.length):'<p>Nessun risultato. Prova il nome della via o il numero della linea.</p>')
}
const section=s=>`<div class="section"><h1>${s}</h1><a href="#" data-home>Chiudi</a></div>`
const more=n=>n>limit?'<button class="wide" data-more>Mostra altri</button>':''
function nearby(){
 let html=section('Fermate vicine')
 if(pos){
 let [x,y]=pos
 html+=[...idx.stops.keys()].map(id=>{let [,,a,b]=db.stops[id];return [id,Math.round(Math.hypot((a-x)*111195,(b-y)*111195*Math.cos(x*Math.PI/180)))]}).sort((a,b)=>a[1]-b[1]).slice(0,limit).map(([id,m])=>row('s',id,' · '+(m>999?(m/1000).toFixed(1)+' km':m+' m'))).join('')+more(idx.stops.size)
 }else html+=`<p>${geo||'Usa la posizione per ordinare le fermate per distanza. La posizione resta sul dispositivo.'}</p><button class="wide" data-locate>Usa la mia posizione</button>`
 main.innerHTML=html
}
function picker(d){
 return `<label class="picker">${icon('date')}${d===day()?'Oggi':pretty(d)}${icon('chev')}<input aria-label="Data del servizio" type="date" min="${day()}" max="${db.until}" value="${d}"></label>`
}
function stopPage(id){
 station=id;save('stop',id)
 main.innerHTML=`<div class="place"><div><div class="eyebrow">${icon('pin')} Fermata ${esc(id)}</div><div class="name"><h1>${esc(label(id))}</h1>${favBtn('s/'+id)}</div></div></div>
 <div class="section"><h2>${date?'Passaggi':'Prossimi arrivi'}</h2>${picker(date||day())}</div><div id="board"></div>`
 board()
}
function board(){
 let now=Date.now(),a=arrivals(db,idx,station,now,live,date),last=date||day(),html=''
 for(let {t,ms,rt,i,d} of a.slice(0,limit)){
 let diff=Math.max(0,Math.ceil((ms-now)/60000))
 if(day(ms)!==last){last=day(ms);html+=`<h3>${pretty(last)}</h3>`}
 html+=`<a class="arrival" href="#r/${enc(t.r)}/${enc(t.id)}/${d}/${i}">${tag(t.r)}<span class="dest">${dest(t)}</span><span class="hour ${date?'future':''}">${clock(ms)}</span><span class="wait ${rt?'rt':''}"><span role="img" aria-label="${rt?'Stima in tempo reale':'Programmato'}">${icon(rt?'live':'time')}</span>${date?'':diff>180?Math.floor(diff/60)+' h '+(diff%60):diff===0?'Ora':diff+' <small>min</small>'}</span>${icon('chev')}</a>`
 }
 $('#board').innerHTML=`<div class="legend"><span class="rt">${icon('live')} Tempo reale</span><span>${icon('time')} Programmato</span></div>`+(html?html+more(a.length):`<p>${day()>db.until?'Calendario ATM scaduto. In attesa dei nuovi orari.':date?'Nessuna partenza in questa data.':'Nessuna partenza nei prossimi giorni. Controlla le fermate di sola discesa sul percorso.'}</p>`)
}

import {createRide} from './ride.js'
const ride=createRide({main,esc,tag,dest,label,norm,icon,read:()=>({db,idx,vehicles,live,gpsPending})})
let vehicles=new Map(),gpsPending=false,gpsLast=0,currentKey=''
async function locateBus(){
 if((!$('[data-jump=bus]')&&!$('#ride'))||gpsPending||document.hidden||!navigator.onLine||Date.now()-gpsLast<29500)return
 gpsPending=true;gpsLast=Date.now()
 try{vehicles=await fetchPositions(idx)}catch{vehicles.clear()}
 gpsPending=false;paintBus();ride.update()
}
function paintBus(){
 const tracker=$('#tracker')
 if(!tracker||!$('[data-jump=bus]'))return
 const v=vehicles.get(currentKey)
 const valid=navigator.onLine&&v&&Math.abs(Date.now()-v.ms)<180000&&!live.has(currentKey)
 const row=valid?$('#step-'+v.i):null
 const btn=$('[data-jump="bus"]')
 const old=$('.step.bus')
 if(old&&old!==row){old.classList.remove('bus');old.querySelector('.busLabel').remove()}
 btn.disabled=!row
 if(!row){btn.textContent=gpsPending?'Cerco il bus…':'Posizione bus non disponibile';return}
 const status=v.status==='STOPPED_AT'?'Bus fermo a':v.status==='INCOMING_AT'?'Bus in arrivo a':'Bus verso'
 const name=row.querySelector('.stopName').textContent
 btn.innerHTML=icon('live')+'<span>'+status+' '+esc(name)+'</span><small>'+clock(v.ms)+'</small>'
 row.classList.add('bus')
 if(!row.querySelector('.busLabel'))row.querySelector('span').insertAdjacentHTML('beforeend','<small class="busLabel"></small>')
 row.querySelector('.busLabel').textContent=status==='Bus fermo a'?'Bus qui':status==='Bus verso'?'Prossima fermata del bus':'Bus in arrivo'
}
function centerStop(target='mine'){
 const el=$(target==='bus'?'.step.bus':'.step.selected')
 el?.scrollIntoView({block:'center',behavior:'instant'})
}
let chosen='',matrix=false,routeDay='',group='',origin=''
function linePage(r,tid,d,focus){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d)))d=''
 let ts=idx.lines.get(r)||[],sel=idx.trips.get(chosen||tid)
 let dateKey=routeDay||d||day(),active=service(db,dateKey)
 let groups=new Map
 for(let t of ts){
 let k=t.dir+'|'+t.st.join(',')
 if(!groups.has(k))groups.set(k,[])
 groups.get(k).push(t)
 }
 let options=[...groups].sort((a,b)=>a[1][0].dir.localeCompare(b[1][0].dir)||b[1].length-a[1].length)
 let selected=options.find(([k])=>k===group)||options.find(([,g])=>g.includes(sel))||options.find(([,g])=>g.some(t=>active.has(t.s)))||options[0]
 if(!selected){main.innerHTML=section('Nessuna corsa');return}
 group=selected[0]
 let g=selected[1],t=g[0],runs=g.filter(x=>active.has(x.s)).sort((a,b)=>a.times[0]-b.times[0]),start=base(dateKey)
 if(!runs.includes(sel))sel=runs.find(x=>start+x.times[0]*1000>=Date.now())||runs[0]
 chosen=sel?.id||''
 const source=idx.trips.get(tid),from=source?.r===r?source.st[focus]:null
 const mine=from&&t.st[focus]===from?Number(focus):from?t.st.indexOf(from):-1
 currentKey=dateKey.replaceAll('-','')+'/'+chosen
 const track=sel&&[day(),shift(day(),-1)].includes(dateKey)
 let tm=(x,i)=>clock(start+x.times[i]*1000)+(x.times[i]>=86400?'⁺':'')
 let pick=(x,i)=>`<option value="${esc(x.id)}" ${x===sel?'selected':''}>${tm(x,0)} · ${dest(x)}</option>`
 let variants=options.map(([k,a],i)=>{let x=a[0],n=a.filter(v=>active.has(v.s)).length;return `<option value="${esc(k)}" ${k===group?'selected':''}>${esc(label(x.st[0]))} – ${dest(x)} · ${x.st.length} fermate · ${n} ${n===1?'corsa':'corse'} (${i+1})</option>`}).join('')
 main.innerHTML=`<div class="section"><a href="#s/${enc(station)}">${icon('back')} Fermata</a>${picker(dateKey)}</div>
 <div class="name">${tag(r)}<h1>${esc(db.routes[r][1])}</h1>${favBtn('r/'+r)}</div>
 <label class="control">Direzione e variante<select id="variant">${variants}</select></label>
 <div class="tabs"><button data-mode="list" aria-pressed="${!matrix}">Fermate</button><button data-mode="table" aria-pressed="${matrix}">Tabellone</button></div>
 ${!runs.length?'<p>Nessuna corsa per questa variante nella data selezionata. Cambia direzione o data.</p>':''}
 ${matrix&&runs.length?`<div class="scroll" tabindex="0"><table><caption>Orari programmati · ${runs.length} corse</caption><thead><tr><th>Fermata</th>${runs.map(x=>`<th><button data-run="${esc(x.id)}">${tm(x,0)}</button></th>`).join('')}</tr></thead><tbody>${t.st.map((s,i)=>`<tr><th><a href="#s/${enc(s)}">${esc(label(s))}</a></th>${runs.map(x=>`<td>${tm(x,i)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:
 (sel?`<label class="control">Partenza programmata<select id="run">${runs.map(pick).join('')}</select></label>`:'')+`<div class="journey">${track||mine>=0?`<div id="tracker">${track?'<button data-jump="bus" disabled>Posizione bus non disponibile</button>':''}${mine>=0?`<button data-jump="mine">${icon('pin')}La tua fermata</button>`:''}</div>`:''}`+t.st.map((s,i)=>`<a id="step-${i}" class="step ${i===mine?'selected':''}" href="#s/${enc(s)}"><span><span class="stopName">${esc(label(s))}</span>${i===mine?'<small>La tua fermata</small>':''}</span><b>${sel?tm(sel,i):''}</b></a>`).join('')+'</div>'}
 ${runs.some(x=>x.times.at(-1)>=86400)?'<p>⁺ Giorno successivo</p>':''}`
 locateBus();paintBus()
}
const route=()=>location.hash.slice(1).split('/').map(x=>{try{return decodeURIComponent(x)}catch{return ''}})
function render(){
 if(!db)return
 let [k,id,...rest]=route()
 $('nav').innerHTML=[['vicine','near','Vicine'],['preferiti','star','Preferiti'],['linee','lines','Linee']].map(([key,i,title])=>`<a class="${k===key&&!query.value?'on':''}" href="#${key}">${icon(i)}${title}</a>`).join('')
 const aboard=k==='bus'&&!query.value.trim()
 $('#aboard').hidden=aboard||!!query.value.trim()
 if(aboard){ride.open();locateBus();return}
 ride.close()
 if(query.value.trim())return results()
 if(k==='linee')main.innerHTML=section('Tutte le linee')+routes.map(r=>row('r',r)).join('')
 else if(k==='preferiti')main.innerHTML=section('Preferiti')+([...fav].map(s=>row(s[0],s.slice(2))).join('')||'<p>Tocca la stella accanto a una fermata o a una linea per salvarla qui.</p>')
 else if(k==='vicine')nearby()
 else if(k==='r'&&idx.lines.has(id))linePage(id,...rest)
 else stopPage(k==='s'&&Object.hasOwn(db.stops,id)?id:station)
}
function navigate(){
 limit=12;query.value='';date=routeDay=chosen=group='';matrix=false;render();window.scrollTo(0,0);centerStop()
}
window.onhashchange=navigate
query.oninput=()=>{limit=12;render()}
query.onkeydown=e=>{if(e.key==='Escape'){query.value='';render()}if(e.key==='Enter')$('main .item a')?.click()}
document.addEventListener('change',e=>{
 let x=e.target
 if(x.type==='date'){if(!x.value||!x.validity.valid)return
 if($('#board')){date=x.value===day()?'':x.value;limit=12}else routeDay=x.value}
 else if(x.id==='variant'){group=x.value;chosen=''}
 else if(x.id==='run')chosen=x.value
 else return
 render();$(x.type==='date'?'input[type=date]':'#'+x.id)?.focus({preventScroll:true});centerStop()
})
document.addEventListener('click',e=>{
 let b=e.target.closest('button,a');if(!b)return
 let a=b.dataset
 if(a.jump){centerStop(a.jump);return}
 if(b.tagName==='A'&&b.hash===location.hash&&b.origin===location.origin){navigate();return}
 if(a.fav){let k=a.fav;fav.has(k)?fav.delete(k):fav.add(k);save('saved',JSON.stringify([...fav]));render();[...document.querySelectorAll('[data-fav]')].find(x=>x.dataset.fav===k)?.focus({preventScroll:true})}
 if('more'in a){limit+=40;render()}
 if(a.mode||a.run){matrix=a.mode==='table';if(a.run)chosen=a.run;render();$('.tabs [aria-pressed=true]').focus({preventScroll:true});centerStop()}
 if('locate'in a){
 geo='Ricerca posizione…';render()
 let fail=()=>{geo='Posizione non disponibile. Controlla i permessi o cerca una fermata.';render()}
 if(!navigator.geolocation)return fail()
 navigator.geolocation.getCurrentPosition(p=>{pos=[p.coords.latitude,p.coords.longitude];render()},fail,{timeout:10000,maximumAge:60000})
 }
})
function update(){
 paintBus();ride.update()
 if(!navigator.onLine||stamp&&Date.now()-stamp>=180000){live.clear();stamp=0;state=navigator.onLine?'Solo orari programmati':'Offline · orari programmati'}
 $('#status').textContent=state
 $('#status').className=stamp?'ok':''
 if($('#board')&&!$('#board').contains(document.activeElement))board()
}
let last=0
async function refresh(){
 locateBus()
 if(!db||busy||document.hidden||!navigator.onLine||Date.now()-last<29500)return update()
 busy=true;last=Date.now();$('#status').textContent='Aggiornamento…'
 try{let info=await fetchLive(idx);live=info.map;stamp=info.count?info.stamp:0;state=stamp?'Aggiornato alle '+clock(stamp):'Solo orari programmati'}
 catch{stamp=0;live.clear();state='Solo orari programmati'}
 busy=false;update()
}
$('#refresh').onclick=()=>{if(Date.now()-last<29500&&stamp){$('#status').textContent='Dati delle '+local(stamp).slice(11);return}refresh()}
async function sync(){try{let fresh=await check(db);if(fresh&&fresh!==db){setup(fresh);render();refresh()}}catch{}}
async function init(){
 setup(await load());render();centerStop();refresh();sync()
 setInterval(refresh,30000);setInterval(update,15000);setInterval(sync,21600000)
 window.ononline=()=>{last=gpsLast=0;refresh();sync()};window.onoffline=update
 document.onvisibilitychange=()=>{if(!document.hidden){update();refresh()}}
}
init().catch(e=>{console.error(e);main.innerHTML='<p>Orari non disponibili. Riconnettiti e ricarica la pagina.</p>'})
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(()=>$('#offline').textContent='Orari salvati per l’uso offline.').catch(()=>$('#offline').textContent='Accesso offline non disponibile.')

