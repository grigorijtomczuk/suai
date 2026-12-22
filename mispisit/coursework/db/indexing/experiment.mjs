import assert from "node:assert/strict";
import {performance} from "node:perf_hooks";
import {freshDatabase,mysql} from "../../tests/fixture.mjs";
import {openRepository} from "../../app/src/repository.mjs";

const fixture=await freshDatabase();
let repository,db;
try{
  repository=await openRepository(fixture.config);
  db=await mysql.createConnection(fixture.config);
  const [[server]]=await db.query("SELECT VERSION() AS version");
  await db.query(`INSERT INTO property (node,id,district,address,rent,status,revision,rooms,area)
    SELECT 'office', CONCAT('BENCH-', n),
      IF(MOD(n,5)=0,'N','S'), CONCAT('ул. Испытательная, ',n),
      20000+MOD(n*137,90001), IF(MOD(n,7)=0,'available','withdrawn'), 1, 1+MOD(n,4), 35
    FROM (
      SELECT a.d+10*b.d+100*c.d+1000*e.d+1 n
      FROM JSON_TABLE('[0,1,2,3,4,5,6,7,8,9]','$[*]' COLUMNS(d INT PATH '$')) a
      CROSS JOIN JSON_TABLE('[0,1,2,3,4,5,6,7,8,9]','$[*]' COLUMNS(d INT PATH '$')) b
      CROSS JOIN JSON_TABLE('[0,1,2,3,4,5,6,7,8,9]','$[*]' COLUMNS(d INT PATH '$')) c
      CROSS JOIN JSON_TABLE('[0,1,2,3,4,5,6,7,8,9]','$[*]' COLUMNS(d INT PATH '$')) e
    ) AS numbers`);
  await db.query("ANALYZE TABLE property");
  const values=["office","N","available",40000,1];
  const query=hint=>`SELECT * FROM property ${hint} WHERE node=? AND district=? AND status=? AND rent<=? AND rooms>=? ORDER BY id`;
  const describe=async hint=>(await db.execute("EXPLAIN "+query(hint),values))[0][0];
  const regular=await describe("");
  const excluded=await describe("IGNORE INDEX (ix_property_filter)");
  const [a]=await db.execute(query(""),values);
  const [b]=await db.execute(query("IGNORE INDEX (ix_property_filter)"),values);
  assert.deepEqual(a,b);
  assert.equal(regular.key,"ix_property_filter");
  const iterations=100,ms={index:[],excluded:[]};
  const variants={index:"",excluded:"IGNORE INDEX (ix_property_filter)"};
  for(let i=0;i<iterations;i++){
    for(const mode of (i%2?["excluded","index"]:["index","excluded"])){
      const start=performance.now();
      await db.execute(query(variants[mode]),values);
      ms[mode].push(performance.now()-start);
    }
  }
  const metrics=samples=>{
    samples.sort((a,b)=>a-b);
    return {medianMs:+samples[49].toFixed(3),p95Ms:+samples[94].toFixed(3)};
  };
  const actual={};
  for(const [key,hint] of Object.entries(variants)){
    const [rows]=await db.execute("EXPLAIN ANALYZE "+query(hint),values);
    actual[key]=rows.map(r=>Object.values(r)[0]).join("\n");
  }
  console.log(JSON.stringify({version:server.version,generated:10000,iterations,matched:a.length,
    index:{type:regular.type,key:regular.key,rows:regular.rows,...metrics(ms.index),plan:actual.index},
    excluded:{type:excluded.type,key:excluded.key,rows:excluded.rows,...metrics(ms.excluded),plan:actual.excluded}},null,2));
}finally{
  await db?.end();
  await repository?.close();
  await fixture.close();
}
