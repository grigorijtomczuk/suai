import assert from "node:assert/strict";
import {once} from "node:events";
import {readFile} from "node:fs/promises";
import {createApp} from "../app/src/server.mjs";
import {freshDatabase} from "./fixture.mjs";

const fixture=await freshDatabase();
let app;
try {
  app=await createApp(fixture.config,{deliveryUrl:"http://127.0.0.1:1"});
  app.listen(0,"127.0.0.1");
  await once(app,"listening");
  const base="http://127.0.0.1:"+app.address().port;
  const session=()=>{
    let cookie="";
    return async (path,body,status=200)=>{
      const response=await fetch(base+path,{
        method:body===undefined?"GET":"POST",
        headers:{cookie,...(body===undefined?{}:{"Content-Type":"application/json"})},
        body:body===undefined?undefined:JSON.stringify(body)
      });
      const value=await response.json();
      assert.equal(response.status,status,JSON.stringify(value));
      const next=response.headers.get("set-cookie");
      if(next)cookie=next.split(";")[0];
      return value;
    };
  };
  const admin=session(),agent=session(),manager=session(),blocked=session();
  await admin("/api/login",{login:"admin",password:"demo"});
  await agent("/api/login",{login:"agent",password:"demo"});
  await manager("/api/login",{login:"manager",password:"demo"});
  const file=await readFile(new URL("../db/seed/import-example.tsv",import.meta.url),"utf8");
  await agent("/api/import",{file},403);
  const check=await admin("/api/import",{file});
  assert.equal(check.accepted,4);
  assert.equal(check.rejected,1);
  assert.equal((await admin("/api/state")).accounts.length,5);
  assert.deepEqual(await admin("/api/import",{file,commit:true}),check);
  const imported=await agent("/api/state");
  assert.ok(imported.offers.some(x=>x.owner_id==="new-owner"));
  assert.ok(imported.requests.some(x=>x.tenant_id==="new-tenant"));
  assert.equal((await admin("/api/import",{file})).accepted,0);
  console.log("TSV: предварительная проверка без записи, затем 4 принятые и 1 отклоненная строки; повторный импорт выявил дубли. Агент получает 403.");

  const [request]=imported.requests;
  const command=(kind,id,data,status=200)=>agent("/api/commands",{kind,id,data,node:"office"},status);
  const saved=await command("request",request.id,{...request,version:request.revision,note:"Обновлено"});
  assert.equal(saved.state.requests.find(x=>x.id===request.id).revision,request.revision+1);
  await command("request",request.id,{...request,version:request.revision,note:"Старая правка"},409);
  assert.equal((await agent("/api/state")).requests.find(x=>x.id===request.id).note,"Обновлено");
  console.log("Заявка: версия увеличена, устаревшая запись отклонена с HTTP 409.");

  const meeting={request:"З-024",offer:"N-101",start:"2026-12-18T15:30",end:"2026-12-18T16:00",place:"У подъезда",status:"agreed"};
  const {state}=await command("viewing","new",meeting);
  const notice=state.notices.at(-1),viewing=state.viewings.at(-1);
  const delivery=await command("send",notice.id,{});
  assert.equal(delivery.state.notices.at(-1).status,"failed");
  assert.equal(delivery.state.viewings.find(x=>x.id===viewing.id).status,"agreed");
  console.log("Недоступная доставка: показ сохранен, событие получило failed, сервер продолжает обслуживать отчеты.");
  await manager("/api/report?from=2026-12-01&to=2026-12-31");

  for(let i=0;i<5;i++)await blocked("/api/login",{login:"owner",password:"incorrect"},401);
  await blocked("/api/login",{login:"owner",password:"demo"},429);
  const now=Date.now;
  try {
    Date.now=()=>now()+15*60*1000+1000;
    await blocked("/api/login",{login:"owner",password:"demo"});
  } finally { Date.now=now; }
  console.log("Вход: пять отказов, HTTP 429 с верным паролем, успешный вход после истечения 15 минут.");
} finally {
  if(app){
    await new Promise(resolve=>app.close(resolve));
    await app.closeDatabase();
  }
  await fixture.close();
}
