const tz='Europe/Rome', fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'})
export const local=(ms=Date.now())=>fmt.format(ms), day=(ms)=>local(ms).slice(0,10), clock=ms=>local(ms).slice(11,16)
export function shift(d,n){return new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10)}
export function base(d){let m=Date.parse(d+'T12:00Z');return m-3600000*Number(local(m).slice(11,13))}
export function service(db,d){
 let key=d.replaceAll('-',''),i=(new Date(d).getUTCDay()+6)%7+1
 let active=new Set(db.cal.filter(c=>c[i]=='1'&&key>=c[8]&&key<=c[9]).map(c=>c[0]))
 for(let [s,k,v] of db.exceptions)if(k==key) v=='1'?active.add(s):active.delete(s)
 return active
}
export function index(db){
 let stops=new Map,lines=new Map,trips=new Map
 for(let t of db.trips){
  trips.set(t.id,t)
  if(!lines.has(t.r))lines.set(t.r,[])
  lines.get(t.r).push(t)
  t.st.forEach((s,i)=>{if(!stops.has(s))stops.set(s,[]);stops.get(s).push([t,i])})
 }
 return {stops,lines,trips}
}
export function arrivals(db,idx,id,now,live,date=''){
 let out=[],today=date||day(now)
 for(let n of date?[-1,0,1]:[-1,0,1,2,3,4,5,6,7]){
 let d=shift(today,n),k=d.replaceAll('-',''),start=base(d),active=service(db,d)
 for(let [t,i] of idx.stops.get(id)||[]){
 if(!active.has(t.s)||t.skip.includes(i))continue
 let key=k+'/'+t.id,rt=live.get(key+'/'+i)
 if(live.has(key)||rt===-1)continue
 let ms=rt||start+t.times[i]*1000
 if(date?day(ms)!==date:ms<now-30000)continue
 out.push({t,i,d,ms,rt:!!rt})
 }
 if(!date&&n>=1&&out.length>0)break
 }
 return out.sort((a,b)=>a.ms-b.ms)
}
function csv(str){
 return str.trimEnd().split(/\r?\n/).slice(1).map(l=>l.includes('"')?Array.from(l.matchAll(/(?:^|,)("(?:[^"]|"")*"|[^,]*)/g),m=>m[1].replace(/^"|"$/g,'').replaceAll('""','"')):l.split(','))
}
export async function parse(buffer){
 let v=new DataView(buffer),u=p=>v.getUint16(p,true),w=p=>v.getUint32(p,true),dec=new TextDecoder, files={}
 let end=buffer.byteLength-22
 while(end>0&&w(end)!=0x06054b50)end--
 for(let p=w(end+16);p<end&&w(p)==0x02014b50;p+=46+u(p+28)+u(p+30)+u(p+32)){
 let name=dec.decode(buffer.slice(p+46,p+46+u(p+28))).split('.')[0]
 if(!['calendar','calendar_dates','trips','routes','stops','stop_times','feed_info'].includes(name))continue
 let off=w(p+42),a=off+30+u(off+26)+u(off+28),b=buffer.slice(a,a+w(p+20))
 if(u(p+10)==8)b=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()
 if(b.byteLength!==w(p+24)||b.byteLength>30000000)throw Error('ZIP')
 files[name]=csv(dec.decode(b))
 }
 let stops={},routes={},map=new Map
 for(let [id,c,n,desc,x,y] of files.stops)stops[id]=[desc||n,n,+x,+y]
 for(let [id,,n,l] of files.routes)routes[id]=[n,l]
 for(let [id,s,t,h,,dir] of files.trips)map.set(t,{id:t,r:id,s,h,dir,st:[],times:[],skip:[]})
 for(let [id,arr,dep,s,q,,pick] of files.stop_times){
 let t=map.get(id),i=+q-1
 if(!t||!stops[s]||!routes[t.r]||i<0)throw Error('GTFS')
 t.st[i]=s;t.times[i]=(dep||arr).split(':').reduce((a,b)=>a*60+Number(b),0)
 if(pick==='1')t.skip.push(i)
 }
 let trips=[...map.values()],until=files.feed_info[0][6]
 if(!trips.length||!/^\d{8}$/.test(until)||trips.some(t=>!t.st.length||Array.from(t.st).includes(undefined)))throw Error('Formato GTFS')
 return {stops,routes,trips,cal:files.calendar,exceptions:files.calendar_dates||[],until:until.replace(/(....)(..)(..)/,'$1-$2-$3'),version:Date.now()}
}
