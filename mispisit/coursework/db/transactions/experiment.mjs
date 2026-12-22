import assert from "node:assert/strict";
import {freshDatabase,mysql} from "../../tests/fixture.mjs";
import {openRepository} from "../../app/src/repository.mjs";

const fixture=await freshDatabase();
let repository,first,second;
const params=["office","N-101"];
try{
  repository=await openRepository(fixture.config);
  first=await mysql.createConnection(fixture.config);
  second=await mysql.createConnection(fixture.config);
  const [[{version}]]=await first.query("SELECT VERSION() AS version");
  const read=async db=>(await db.execute("SELECT rent FROM property WHERE node=? AND id=?",params))[0][0].rent;
  const write=(db,price)=>db.execute("UPDATE property SET rent=? WHERE node=? AND id=?",[price,...params]);
  const start=async (db,level)=>{
    await db.query("SET TRANSACTION ISOLATION LEVEL "+level);
    await db.beginTransaction();
  };
  const comparisons=[];
  for(const level of ["READ COMMITTED","REPEATABLE READ"]){
    await start(first,level);
    const before=await read(first);
    await write(second,before+1000);
    const after=await read(first);
    assert.equal(after,level==="READ COMMITTED"?before+1000:before);
    await first.commit();
    comparisons.push({level,before,after,afterCommit:await read(first)});
  }
  await first.beginTransaction();
  await write(first,49000);
  await second.query("SET SESSION innodb_lock_wait_timeout=1");
  await assert.rejects(write(second,50000),{code:"ER_LOCK_WAIT_TIMEOUT"});
  await first.rollback();
  assert.equal(await read(second),48000);
  const insert=(db,id,starts)=>db.execute(
    "INSERT INTO viewing(id,request,offer,agent_id,`start`,`end`,place,status) VALUES (?,?,?,?,?,?,?,?)",
    [id,"З-024","N-101","agent",starts,"2026-12-18T17:00","У дома","agreed"]
  );
  await first.beginTransaction();
  await insert(first,"П-T1","2026-12-18T16:00");
  const overlapping=assert.rejects(insert(second,"П-T2","2026-12-18T16:15"),/Overlapping agreed viewing/);
  await first.commit();
  await overlapping;
  console.log(JSON.stringify({version,comparisons,lockWait:"ER_LOCK_WAIT_TIMEOUT",afterRollback:await read(second),overlap:"Отклонен после COMMIT первой транзакции"},null,2));
}finally{
  await first?.end();await second?.end();await repository?.close();await fixture.close();
}
