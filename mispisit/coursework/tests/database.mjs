import assert from "node:assert/strict";
import {freshDatabase,mysql} from "./fixture.mjs";
import {openRepository} from "../app/src/repository.mjs";

const fixture=await freshDatabase();
let repository,db;
try{
  repository=await openRepository(fixture.config);
  db=await mysql.createConnection(fixture.config);
  const [[server]]=await db.query("SELECT VERSION() AS version");
  console.log("MySQL "+server.version);
  const found=await repository.searchOffers("office",{district:"N",status:"available",max:40000,rooms:1});
  assert.deepEqual(found.map(row=>row.id),["N-102"]);
  const address=await repository.searchOffers("office",{q:"САДОВАЯ"});
  assert.deepEqual(address.map(row=>row.id),["N-101"]);
  assert.deepEqual(await repository.searchOffers("north",{district:"S"}),[]);
  console.log("Поиск: бюджет → N-102, САДОВАЯ → N-101, чужой район филиала → 0 строк.");
  const write=(id,start)=>db.execute(
    "INSERT INTO viewing (id,request,offer,agent_id,`start`,`end`,place,status) VALUES (?,?,?,?,?,?,?,?)",
    [id,"З-024","N-101","agent",start,"2026-12-18T16:00","У дома","agreed"]
  );
  await assert.rejects(write("TEST","2026-12-18T15:29"),/Overlapping agreed viewing/);
  await write("TEST","2026-12-18T15:30");
  await assert.rejects(db.execute("UPDATE viewing SET `start`=? WHERE id=?",["2026-12-18T15:29","TEST"]),/Overlapping agreed viewing/);
  await assert.rejects(db.execute("UPDATE property SET rent=? WHERE node=? AND id=?",[-1,"office","N-101"]),{code:"ER_CHECK_CONSTRAINT_VIOLATED"});
  await assert.rejects(db.execute("UPDATE viewing SET offer=? WHERE id=?",["NONEXISTENT","TEST"]),{code:"ER_NO_REFERENCED_ROW_2"});
  await assert.rejects(db.execute("INSERT INTO property SELECT * FROM property WHERE node=? AND id=?",["office","N-101"]),{code:"ER_DUP_ENTRY"});
  console.log("Интервалы: пересечение на 15:29 отклонено при INSERT и UPDATE, стык в 15:30 принят.");
  console.log("CHECK отклонил отрицательную цену, FK отклонил неизвестный объект, PK отклонил повторный ключ.");

  const [results]=await db.query("CHECK TABLE property, viewing, viewing_slot, selection, deal");
  assert.ok(results.every(row=>row.Msg_text==="OK"));
  console.log(results.map(row=>row.Table.split(".").at(-1)+": "+row.Msg_text).join("\n"));
}finally{
  await db?.end();
  await repository?.close();
  await fixture.close();
}
