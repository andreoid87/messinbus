import {parse,base,service,index,arrivals,day} from './dist/gtfs.js'
import {decode} from './dist/provider.js'
import fs from 'node:fs'
import assert from 'node:assert/strict'
let read=f=>new Uint8Array(fs.readFileSync(f)).buffer
let db=await parse(read(process.argv[2])),alt=await parse(read(process.argv[3])),idx=index(db)
assert.deepEqual(db.trips,alt.trips)
let data=JSON.parse(fs.readFileSync(process.argv[4])),now=data.header.timestamp*1000,live=decode(data,idx,now)
let total=0
for(let {trip_update:u} of data.entity){
 let t=idx.trips.get(u.trip.trip_id)
 assert.equal(t.r,u.trip.route_id)
 assert.equal(t.dir,String(u.trip.direction_id))
 for(let x of u.stop_time_update||[]){assert.equal(t.st[x.stop_sequence-1],x.stop_id);total++}
}
console.log('trips, stop matches, fresh updates, stops',data.entity.length,total,live.count,idx.stops.size)
for(let r of ['20','20 BIS','22','22 BIS','23','1','24','31','32']){
 let ts=idx.lines.get(r)
 for(let dir of ['0','1']){
 let t=ts.find(t=>t.dir==dir&&service(db,day(now)).has(t.s))
 assert(t,r+dir);assert(arrivals(db,idx,t.st[0],now,new Map,day(now)).some(x=>x.t===t))
 }
 console.log(r,ts.length,data.entity.filter(x=>x.trip_update.trip.route_id===r).length)
}
for(let id of ['100','1125','800']){
let rows=arrivals(db,idx,id,now,live.map)
console.log(id,rows.length,rows.slice(0,8).map(x=>[x.t.r,x.t.h,x.rt]))}
assert(!service(db,'2026-12-25').has('feriale')&&service(db,'2026-12-25').has('festivo'))
assert.throws(()=>decode(data,idx,now+180001))
