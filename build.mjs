import {parse} from './dist/gtfs.js'
import fs from 'node:fs'
import {gzipSync} from 'node:zlib'
const db=await parse(new Uint8Array(fs.readFileSync(process.argv[2])).buffer)
console.log(db.until,db.trips.length,db.stops[100],Object.keys(db.stops).length)
fs.writeFileSync('dist/atm.bin',gzipSync(JSON.stringify(db),{level:9}))
