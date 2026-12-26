import {parse} from './gtfs.js'
const root='https://proxy.busone.app/messina/'
const headers={'X-BusOne-Use':'personal','X-BusOne-Client':'MessinBus/1.0; https://andreoid87.github.io/messinbus/; prof.accordino@gmail.com'}
async function get(path){
 const r=await fetch(root+path,{headers,signal:AbortSignal.timeout(path==='gtfs.zip'?35000:10000),credentials:'omit'})
 if(!r.ok)throw Error(r.status)
 return r
}
export function decode(data,idx,now=Date.now()){
 let stamp=data.header.timestamp*1000,map=new Map,count=0
 if(!(Math.abs(now-stamp)<180000))throw Error('Feed scaduto')
 for(let {trip_update:u} of data.entity||[]){
 let q=u?.trip,t=idx.trips.get(q?.trip_id)
 if(!t||t.r!==q.route_id||!q.start_date||q.direction_id!=null&&String(q.direction_id)!==String(t.dir))continue
 let key=q.start_date+'/'+t.id
 if(q.schedule_relationship==='CANCELED'){map.set(key,-1);continue}
 if(!u.timestamp||Math.abs(now-u.timestamp*1000)>180000)continue
 for(let x of u.stop_time_update||[]){
 let i=x.stop_sequence-1
 if(t.st[i]!==x.stop_id||x.schedule_relationship==='NO_DATA')continue
 let v=(x.departure?.time||x.arrival?.time)*1000
 if(x.schedule_relationship==='SKIPPED')v=-1
 if(v){map.set(key+'/'+i,v);count++}
 }
 }
 return {stamp,map,count}
}
export async function fetchLive(idx){return decode(await (await get('gtfs-rt/trip-updates.json')).json(),idx)}
function saved(data){return new Promise((ok,no)=>{
 let req=indexedDB.open('messina-bus',1)
 req.onupgradeneeded=()=>req.result.createObjectStore('gtfs')
 req.onerror=req.onblocked=no
 req.onsuccess=()=>{let db=req.result,s=db.transaction('gtfs',data?'readwrite':'readonly').objectStore('gtfs'),q=data?s.put(data,'network'):s.get('network')
 q.onsuccess=()=>ok(q.result);q.onerror=no;db.close()}
})}
export async function load(){
 let db=await saved().catch(()=>null)
 if(db)return db
 let r=await fetch('./atm.bin')
 db=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json()
 await saved(db).catch(()=>{})
 return db
}
export async function check(db){
 if(!navigator.onLine||Date.now()-db.version<21600000)return
 let status=await (await get('status')).json(),build=status.gtfs.built_at
 if(build!==db.build&&!status.calendar.provisional){
 let next=await parse(await (await get('gtfs.zip')).arrayBuffer())
 if(next.until>=db.until){db=next;db.build=build}
 }
 db.version=Date.now();await saved(db).catch(()=>{});return db
}

export function positions(data,idx,now=Date.now()){
 const result=new Map()
 if(!(Math.abs(now-data.header.timestamp*1000)<180000))return result
 for(const {vehicle:v} of data.entity||[]){
  const q=v?.trip,t=idx.trips.get(q?.trip_id),ms=v?.timestamp*1000
  if(!t||q.route_id!==t.r||!q.start_date||!(Math.abs(now-ms)<180000))continue
  if(q.direction_id!=null&&String(q.direction_id)!==String(t.dir))continue
  let i=v.current_stop_sequence-1
  if(v.current_stop_sequence==null&&v.stop_id&&t.st.indexOf(v.stop_id)===t.st.lastIndexOf(v.stop_id))i=t.st.indexOf(v.stop_id)
  if(!t.st[i]||v.stop_id!=null&&v.stop_id!==t.st[i])continue
  const key=q.start_date+'/'+t.id
  if(!result.has(key)||result.get(key).ms<ms)result.set(key,{i,ms,status:v.current_status,position:v.position})
 }
 return result
}
export async function fetchPositions(idx){
 return positions(await (await get('gtfs-rt/vehicle-positions.json')).json(),idx)
}
