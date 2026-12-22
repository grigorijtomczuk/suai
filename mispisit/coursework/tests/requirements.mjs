import assert from "node:assert/strict";
import {mkdtempSync, rmSync, readdirSync, readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {once} from "node:events";
import {createContext, runInContext} from "node:vm";
import {freshDatabase,mysql} from "./fixture.mjs";
import {createDelivery} from "../app/delivery/server.mjs";
import {createApp} from "../app/src/server.mjs";

const cases = [];
function test(id, name, flow, input, expected, run) {
  cases.push({id, name, flow, input, expected, run});
}
const find = (rows, id) => rows.find(row => row.id === id);
const requestData = {name:"Олег Котов", phone:"+79000001100", district:"N", max:50000, rooms:1, received:"2026-01-01T10:00", note:"Рядом с метро"};
const propertyData = {district:"N", address:"ул. Мира, 10", rent:45000, status:"available", owner_id:"owner", rooms:2, area:45};
const meeting = {request:"З-024", offer:"N-101", start:"2026-12-18T15:30", end:"2026-12-18T16:00", place:"У подъезда", status:"agreed", note:""};
const contract = {version:1,offer:"N-101", status:"signed", number:"Д-801", signed:"2026-12-17", from:"2026-12-20", to:"2027-06-20", rent:46000, fee:23000};
const newAccount = (login, role) => ({login, name:login, role, status:"active", password:"lab08-demo"});
const december = "/api/report?from=2026-12-01&to=2026-12-31";

async function openFixture(config,deliveryUrl) {
  const app = await createApp(config,{deliveryUrl});
  app.listen(0,"127.0.0.1");
  await once(app,"listening");
  const base = `http://127.0.0.1:${app.address().port}`;
  function session() {
    let cookie = "";
    async function http(path, body, sentCookie=cookie) {
      const response = await fetch(base+path,{
        method:body===undefined?"GET":"POST",
        headers:{cookie:sentCookie,...(body===undefined?{}:{"Content-Type":"application/json"})},
        body:body===undefined?undefined:JSON.stringify(body)
      });
      const setCookie = response.headers.get("set-cookie");
      if(setCookie)cookie=setCookie.split(";")[0];
      return {code:response.status, body:await response.json()};
    }
    async function checked(path, status, data) {
      const result = await http(path,data);
      assert.equal(result.code,status,JSON.stringify(result.body));
      return result.body;
    }
    return {
      http,
      cookie:()=>cookie,
      login:(login,password="demo",status=200)=>checked("/api/login",status,{login,password}),
      state:(node="office",status=200)=>checked("/api/state?node="+node,status),
      command:(kind,id="",data={},node="office",status=200)=>checked("/api/commands",status,{kind,id,data,node}),
      report:(path=december,status=200)=>checked(path,status)
    };
  }
  async function render(snapshot, screen, ...args) {
    const source=await (await fetch(base+"/app.js")).text();
    const context=createContext({
      document:{querySelector:()=>({addEventListener(){}})},
      window:{addEventListener(){}},
      fetch:async()=>({ok:false,json:async()=>({error:""})}),
      location:{hash:"#login"},
      snapshot, screen, args
    });
    const definitions=source.slice(0,source.indexOf('app.addEventListener("submit"'));
    return runInContext(definitions+"\napply(snapshot); state.auditFilter=snapshot.auditFilter; views[screen](...args);",context);
  }
  return {session,render,close:async()=>{await new Promise(resolve=>app.close(resolve));await app.closeDatabase();}};
}
async function sql(config,work){
  const db=await mysql.createConnection(config);
  try{return await work(db);}finally{await db.end();}
}

test("TC-01","Вход и завершение сеанса","Основной, затем отказ после выхода",
  "Войти agent/demo. Запросить состояние. Выйти и повторить запрос со старой cookie.",
  "Вход дает роль агента. После выхода прежняя cookie получает HTTP 401.",
  async ({session})=>{
    const a=session();
    assert.equal((await a.login("agent")).user.role,"agent");
    assert.equal((await a.state()).user.id,"agent");
    const old=a.cookie();
    assert.equal((await a.http("/api/logout",{})).code,200);
    assert.equal((await a.http("/api/state",undefined,old)).code,401);
    return "Роль agent, после выхода со старой cookie — HTTP 401.";
  });

test("TC-02","Неверные данные входа","Альтернативный",
  "Ввести agent/ошибка и unknown/ошибка. Сравнить ответы.",
  "Одинаковый HTTP 401 и одинаковое сообщение. Сеанс отсутствует.",
  async ({session})=>{
    const a=session();
    assert.deepEqual(await a.login("agent","ошибка",401),await a.login("unknown","ошибка",401));
    assert.equal(a.cookie(),"");
    await a.state("office",401);
    return "Одинаковые ответы HTTP 401. Сеанс не создан.";
  });

test("TC-03","Создание и изменение объекта","Основной",
  "Создать объект на ул. Мира, 10 за 45 000 руб. Сохранить цену 45 500 руб. с версией 1.",
  "Присвоен код, цена 45 500 руб. и версия 2 доступны при повторном открытии.",
  async ({session})=>{
    const a=session();await a.login("agent");
    const added=(await a.command("offer","new",propertyData)).state.offers.find(x=>x.address===propertyData.address);
    assert.equal(added.revision,1);
    await a.command("offer",added.id,{...propertyData,rent:45500,version:1});
    const row=find((await a.state()).offers,added.id);
    assert.equal(row.rent,45500);assert.equal(row.revision,2);
    return `${row.id}, цена ${row.rent} руб., версия ${row.revision}.`;
  });

test("TC-04","Устаревшая версия","Альтернативный",
  "Два сеанса агента читают N-101 v2. Первый сохраняет 47 000 руб., второй отправляет v2 и 41 000 руб.",
  "Вторая правка получает HTTP 409. В базе 47 000 руб. и версия 3.",
  async ({session})=>{
    const a=session(), b=session();
    const original=find((await a.login("agent")).offers,"N-101");
    assert.equal(find((await b.login("agent")).offers,"N-101").revision,2);
    await a.command("offer",original.id,{...original,version:2,rent:47000});
    await b.command("offer",original.id,{...original,version:2,rent:41000},"office",409);
    const row=find((await b.state()).offers,original.id);
    assert.equal(row.rent,47000);assert.equal(row.revision,3);
    return "HTTP 409, цена 47 000 руб., версия 3.";
  });

test("TC-05","Регистрация заявки агентом","Основной",
  "Под агентом создать заявку Олега Котова, район N, бюджет 50 000 руб., 1 комната.",
  "Новая заявка открыта и привязана к агенту. Контакт и бюджет сохранены.",
  async ({session})=>{
    const a=session();await a.login("agent");
    await a.command("request","new",requestData);
    const row=(await a.state()).requests.find(x=>x.name===requestData.name);
    assert.ok(row);assert.equal(row.status,"open");assert.equal(row.agent_id,"agent");
    assert.equal(row.phone,requestData.phone);assert.equal(row.max,50000);
    return `${row.id}, статус open, агент agent, бюджет 50 000 руб.`;
  });

test("TC-06","Подбор с результатом и без него","Основной и альтернативный",
  "По З-024 сохранить N-101 и N-102 при бюджете 50 000 руб. Повторить с бюджетом 1 руб. и пустым списком.",
  "Сохранены два разных результата подбора. В первом два объекта, во втором ни одного.",
  async ({session})=>{
    const a=session();await a.login("agent");
    await a.command("selection","З-024",{offers:["N-101","N-102","N-101"]});
    await a.command("selection","З-024",{max:1,offers:[]});
    const state=await a.state();
    assert.deepEqual(state.selections.map(x=>x.offers),[["N-101","N-102"],[]]);
    return "Сохранены подборка N-101, N-102 и пустая подборка.";
  });

test("TC-07","Недоступный объект в подборе","Альтернативный",
  "Попытаться сохранить снятый S-202 по З-025 с районом S, бюджетом 49 000 руб. и минимумом 1 комната.",
  "HTTP 409. Подборка не записана.",
  async ({session})=>{
    const a=session();await a.login("agent");
    await a.command("selection","З-025",{rooms:1,offers:["S-202"]},"office",409);
    assert.equal((await a.state()).selections.length,0);
    return "HTTP 409, сохраненных подборок нет.";
  });

test("TC-08","Показ на границе интервала","Основной",
  "П-019 занимает 15:00–15:30. Согласовать следующий показ 15:30–16:00, перенести на 16:00–16:30 и отменить с причиной.",
  "Смежный показ сохранен. Для согласования, переноса и отмены созданы отдельные события.",
  async ({session})=>{
    const a=session();await a.login("agent");
    const row=(await a.command("viewing","new",meeting)).state.viewings.at(-1);
    assert.equal(row.start,meeting.start);assert.equal(row.status,"agreed");
    const moved={...meeting,start:"2026-12-18T16:00",end:"2026-12-18T16:30"};
    await a.command("viewing",row.id,{...moved,version:row.revision});
    const state=(await a.command("viewing",row.id,{...moved,version:row.revision+1,status:"canceled",note:"Наниматель отменил"})).state;
    assert.equal(find(state.viewings,row.id).status,"canceled");
    assert.deepEqual(state.notices.filter(x=>x.viewing===row.id).map(x=>x.kind),["Согласование","Перенос","Отмена"]);
    return `${row.id} сохранен на границе, перенесен и отменен. Созданы три события.`;
  });

test("TC-09","Пересечение показов","Альтернативный",
  "При П-019 с 15:00 до 15:30 запросить показ с 15:29 до 16:00.",
  "HTTP 409. Показ и уведомление не добавлены.",
  async ({session})=>{
    const a=session();const before=await a.login("agent");
    await a.command("viewing","new",{...meeting,start:"2026-12-18T15:29"},"office",409);
    const after=await a.state();assert.deepEqual(after.viewings,before.viewings);assert.deepEqual(after.notices,before.notices);
    return "HTTP 409, записи показов и уведомлений без изменений.";
  });

test("TC-10","Регистрация договора","Основной",
  "Зарегистрировать Д-801 по З-024 и N-101. Срок 20.12.2026–20.06.2027, комиссия 23 000 руб.",
  "Договор сохранен, заявка завершена, жилье исключено из подбора.",
  async ({session,render})=>{
    const a=session();await a.login("agent");
    const state=(await a.command("deal","З-024",contract)).state;
    assert.equal(state.deals[0].number,"Д-801");assert.equal(find(state.requests,"З-024").status,"completed");
    assert.equal(find(state.offers,"N-101").status,"rented");
    assert.doesNotMatch(await render(state,"selection","З-024"),/name="offer"/);
    return "Д-801 сохранен. З-024 — completed, N-101 — rented.";
  });

test("TC-11","Некорректный срок договора","Альтернативный",
  "Для Д-801 задать одинаковые начало и конец срока 20.12.2026.",
  "HTTP 422. Сделка остается на стадии переговоров, заявка открыта, объект доступен.",
  async ({session})=>{
    const a=session();const before=await a.login("agent");
    await a.command("deal","З-024",{...contract,to:contract.from},"office",422);
    const after=await a.state();
    for(const key of ["deals","requests","offers"])assert.deepEqual(after[key],before[key]);
    return "HTTP 422, сделка, заявка и объект без изменений.";
  });

test("TC-12","Сводка и детализация","Основной, пустой период и ошибочный период",
  "Получить отчет за декабрь 2026 до и после Д-801, затем за январь 2025 и с перевернутыми датами.",
  "До договора 0, после 1 и 23 000 руб. Среднее 6 мин., детализация по агенту. В пустом периоде среднее не определено. Ошибочный период дает HTTP 422.",
  async ({session})=>{
    const a=session(),m=session();await a.login("agent");await m.login("manager");
    const before=await m.report();
    assert.equal(before.contracts,0);assert.equal(before.duration,6);
    await a.command("deal","З-024",contract);
    const result=await m.report();
    assert.equal(result.contracts,1);assert.equal(result.fee,23000);
    assert.deepEqual(result.byAgent,[{name:"Алексей Соколов",requests:2,contracts:1,fee:23000}]);
    assert.equal((await m.report("/api/report?from=2025-01-01&to=2025-01-31")).duration,null);
    await m.report("/api/report?from=2026-12-31&to=2026-12-01",422);
    return "2 заявки, 1 договор, 23 000 руб., 6 мин. Пустой период — null, ошибочный — HTTP 422.";
  });

test("TC-13","Управление учетной записью","Основной и альтернативный",
  "Создать owner2. Повторить создание. Войти как owner2 и проверить доступ после блокировки.",
  "Дубль получает HTTP 409. После блокировки действующая сессия получает HTTP 401.",
  async ({session})=>{
    const admin=session(),owner=session();await admin.login("admin");
    const account=newAccount("owner2","owner");
    await admin.command("account","new",account);
    await admin.command("account","new",account,"office",409);
    await owner.login("owner2",account.password);
    await admin.command("account","owner2",{...account,status:"blocked",password:""});
    await owner.state("office",401);
    return "Учетная запись создана, дубль отклонен, действующая сессия заблокирована.";
  });

test("TC-14","Правка собственника и проверка агентом","Основной и альтернативный",
  "Предложить для S-202 цену 39 000 руб. и условия. Попытаться править чужой N-102. Затем утвердить S-202 от агента.",
  "До утверждения цена 37 000 руб. Чужой объект дает HTTP 403. После утверждения цена 39 000 руб.",
  async ({session})=>{
    const o=session(),a=session();await o.login("owner");await a.login("agent");
    await o.command("proposal","S-202",{rent:39000,terms:"Долгосрочно"});
    await o.command("proposal","N-102",{rent:40000},"office",403);
    assert.equal(find((await a.state()).offers,"S-202").rent,37000);
    const after=(await a.command("approve","S-202")).state;
    assert.equal(find(after.offers,"S-202").rent,39000);
    assert.equal(after.proposals[0].status,"approved");
    return "Чужой объект — HTTP 403. Цена S-202 изменилась с 37 000 до 39 000 руб. после утверждения.";
  });

test("TC-15","Заявки и показы двух нанимателей","Основной и альтернативный",
  "Создать tenant2. Подать от его имени заявку с бюджетом 50 000 руб. Открыть кабинеты tenant и tenant2. Попытаться сохранить З-024 от tenant2.",
  "Агент видит обе заявки. Каждый наниматель видит свои записи. Чужое изменение дает HTTP 403.",
  async ({session,render})=>{
    const admin=session(),a=session(),t=session(),t2=session();
    await admin.login("admin");await a.login("agent");await t.login("tenant");
    const account=newAccount("tenant2","tenant");
    await admin.command("account","new",account);await t2.login(account.login,account.password);
    const second=(await t2.command("request","new",requestData)).state;
    const id=second.requests[0].id;
    assert.deepEqual(second.requests.map(x=>x.tenant_id),["tenant2"]);
    assert.equal(second.viewings.length,0);
    assert.deepEqual((await t.state()).requests.map(x=>x.id),["З-024"]);
    assert.equal((await t.state()).viewings[0].id,"П-019");
    assert.ok(find((await a.state()).requests,id));
    assert.match(await render(second,"request","З-024"),/Запись недоступна/);
    await t2.command("request","З-024",requestData,"office",403);
    return `Агент видит ${id}. Кабинеты разделены, чужая карточка недоступна, изменение — HTTP 403.`;
  });

test("TC-16","Предпросмотр документа","Основной, часть сценария",
  "Открыть Э10 по Д-801 после регистрации. Выбрать «Договор найма» и «Карточка сделки».",
  "Оба заголовка шаблонов доступны. В предпросмотр подставлены номер, наниматель и адрес.",
  async ({session,render})=>{
    const a=session();await a.login("agent");
    const {state}=await a.command("deal","З-024",contract);
    const lease=await render(state,"document","З-024","lease");
    const memo=await render(state,"document","З-024","memo");
    for(const html of [lease,memo]){
      assert.match(html,/Д-801/);assert.match(html,/Анна Волкова/);assert.match(html,/ул\. Садовая, 12/);
    }
    assert.match(lease,/Проект договора найма/);assert.match(memo,/<h2>Карточка сделки<\/h2>/);
    return "Предпросмотр обоих шаблонов содержит Д-801, Анну Волкову и ул. Садовую, 12.";
  });

test("TC-17","Хранение после перезапуска","Основной",
  "Сохранить Д-801 и подборку З-024. Закрыть сервер. Снова открыть ту же схему MySQL.",
  "Договор и подборка доступны. Статусы сохраняются. Проверки ссылочной целостности проходят.",
  async ({session,restart,file})=>{
    const a=session();await a.login("agent");
    await a.command("selection","З-024",{offers:["N-101"]});
    await a.command("deal","З-024",contract);
    const b=(await restart()).session();await b.login("agent");
    const state=await b.state();assert.equal(state.deals[0].number,"Д-801");
    assert.equal(find(state.offers,"N-101").status,"rented");
    assert.deepEqual(state.selections[0].offers,["N-101"]);
    await sql(file,async db=>{
      const [[row]]=await db.query("SELECT COUNT(*) AS n FROM selection_item i LEFT JOIN property p ON p.node=i.node AND p.id=i.property_id WHERE p.id IS NULL");
      assert.equal(row.n,0);
      assert.equal((await db.query("CHECK TABLE deal, selection, selection_item"))[0].every(r=>r.Msg_text==="OK"),true);
    });
    return "После перезапуска договор и подборка сохранены. CHECK TABLE — OK. Нарушений ссылок подборки нет.";
  });

test("TC-18","Откат при отказе записи договора","Альтернативный",
  "Подставить по одному временному триггеру MySQL для property, rental_request, deal и audit_event. Повторить регистрацию Д-801.",
  "Каждый отказ дает HTTP 500. После повторного открытия состояние сделки, заявки, объекта и журнала исходное.",
  async ({session,file,restart})=>{
    let a=session();let before=await a.login("agent");
    const readAuditCount=()=>sql(file,async db=>(await db.query("SELECT count(*) AS n FROM audit_event"))[0][0].n);
    for(const [table,event] of [["property","UPDATE"],["rental_request","UPDATE"],["deal","UPDATE"],["audit_event","INSERT"]]){
      const count=await readAuditCount();
      await sql(file,db=>db.query(`CREATE TRIGGER tc_failure BEFORE ${event} ON ${table} FOR EACH ROW
        BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='TC-18 forced write failure'; END`));
      try{await a.command("deal","З-024",contract,"office",500);}
      finally{await sql(file,db=>db.query("DROP TRIGGER tc_failure"));}
      assert.equal(await readAuditCount(),count);
      a=(await restart()).session();const after=await a.login("agent");
      for(const key of ["deals","requests","offers"])assert.deepEqual(after[key],before[key],table);
      before=after;
    }
    return "4 отказа дали HTTP 500. После переоткрытия базы нет частичных изменений.";
  });

test("TC-19","Серверный запрет операции","Альтернативный",
  "Отправить сохранение объекта от руководителя, запрос отчета от агента и изменение объекта на реплике.",
  "Все три запроса получают HTTP 403. Цена и версия N-101 сохраняются.",
  async ({session})=>{
    const a=session(),m=session();await a.login("agent");await m.login("manager");
    const prior=(await a.state()).offers;
    await m.command("offer","N-101",{...propertyData,version:2},"office",403);
    await a.report(december,403);
    await a.command("offer","N-101",{...propertyData,version:1},"replica",403);
    assert.deepEqual((await a.state()).offers,prior);
    return "Три ответа HTTP 403. Реестр офиса без изменений.";
  });

test("TC-20","Уведомление о показе","Основной, интеграция с доставкой",
  "Согласовать показ. Выполнить send и confirm для события. Проверить способ получения статуса доставки.",
  "Событие передано внешнему сервису. Результат доставки получен от сервиса.",
  async ({session,deliveryDir})=>{
    const a=session();await a.login("agent");
    const {state}=await a.command("viewing","new",meeting);
    const n=state.notices.at(-1);assert.equal(n.status,"pending");
    const sent=await a.command("send",n.id);
    assert.equal(find(sent.state.notices,n.id).status,"accepted");
    const ack=await a.command("confirm",n.id);
    assert.equal(find(ack.state.notices,n.id).status,"delivered");
    const names=readdirSync(deliveryDir);
    assert.equal(names.length,1);
    const delivered=JSON.parse(readFileSync(join(deliveryDir,names[0]),"utf8"));
    assert.equal(delivered.start,meeting.start);
    assert.equal(delivered.kind,"Согласование");
    return "Сервис принял событие по HTTP, записал сообщение во входящие и подтвердил доставку по квитанции.";
  });

test("TC-21","Тайм-аут бездействия","Граница",
  "Войти как агент. Перевести часы процесса на 30 мин. и 1 с вперед без действий. Запросить /api/state.",
  "Сеанс прекращен, защищенный запрос получает HTTP 401.",
  async ({session})=>{
    const a=session();await a.login("agent");
    const now=Date.now;
    let code;
    try{Date.now=()=>now()+30*60*1000+1000;code=(await a.http("/api/state")).code;}
    finally{Date.now=now;}
    return {pass:code===401,actual:`После 30 мин. 1 с сервер вернул HTTP ${code}, `};
  });

test("TC-22","Формат суммы","Граница отображения",
  "Построить форму реестра с суммой N-101, равной 46 000 руб.",
  "Сумма отображена с двумя десятичными знаками.",
  async ({session,render})=>{
    const a=session();const state=await a.login("agent");
    const output=await render(state,"offers");
    const amount=output.match(/46[\s\u00a0]000(?:,\d+)? ₽/)?.[0];
    assert.ok(amount);
    return {pass:/,00 ₽/.test(amount),actual:`В форме показано «${amount}».`};
  });

test("TC-23","Журнал успешного и неуспешного входа","Основной и альтернативный",
  "Снять число записей журнала. Войти успешно agent/demo и затем неуспешно agent/ошибка. Снова прочитать журнал.",
  "Появились две записи с различимым результатом. Пароль в журнале отсутствует.",
  async ({session})=>{
    const admin=session(),a=session(),bad=session();const start=await admin.login("admin");
    await a.login("agent");await bad.login("agent","ошибка",401);
    const added=(await admin.state()).audit.slice(0,-start.audit.length);
    assert.ok(added.some(x=>x.actor==="Алексей Соколов"));
    assert.doesNotMatch(JSON.stringify(added),/demo|ошибка/);
    assert.deepEqual(added.map(x=>x.result),["denied","ok"]);
    return "Зафиксированы отказ и успешный вход. Пароли в журнале отсутствуют.";
  });

test("TC-24","Обмен и снимок филиала","Основной и конфликт версий",
  "Сравнить N-101 (офис v2, филиал v1). Выполнить обмен, изменить цену филиала на 47 000 руб. и повторить обмен. Обновить снимок.",
  "Первый конфликт решается в пользу офиса. Свежая правка принята. Снимок меняется отдельно.",
  async ({session})=>{
    const a=session();await a.login("agent");
    const first=(await a.command("sync","",{},"north")).state;
    assert.equal(first.receipts[0].decision,"office_wins");
    assert.equal(find(first.branches.north,"N-101").rent,46000);
    const row=find(first.branches.north,"N-101");
    await a.command("offer","N-101",{...row,version:2,rent:47000},"north");
    const next=(await a.command("sync","",{},"north")).state;
    assert.equal(next.receipts[0].decision,"applied");assert.equal(next.pending.length,0);
    assert.equal(find((await a.state("replica")).replica,"N-101").rent,42000);
    await a.command("replica");
    assert.equal(find((await a.state("replica")).replica,"N-101").rent,47000);
    return "office_wins, затем applied. Снимок: 42 000 руб. до обновления, 47 000 руб. после.";
  });

test("TC-25","Изоляция двух собственников","Основной и альтернативный",
  "Создать owner2 и связать с N-102. Сравнить кабинеты owner и owner2. Запросить чужую карточку от owner2.",
  "Каждый видит только свое жилье. Изменение чужой записи отклонено.",
  async ({session,render})=>{
    const admin=session(),a=session(),o=session(),o2=session();
    await admin.login("admin");await a.login("agent");
    const account=newAccount("owner2","owner");
    await admin.command("account","new",account);
    const row=find((await a.state()).offers,"N-102");
    await a.command("offer","N-102",{...row,version:1,owner_id:"owner2"});
    const first=await o.login("owner"), second=await o2.login("owner2",account.password);
    assert.deepEqual(first.offers.map(x=>x.id),["N-101","S-202"]);
    assert.deepEqual(second.offers.map(x=>x.id),["N-102"]);
    const html=await render(second,"owner","N-101");
    assert.doesNotMatch(html,/Садовая|data-id="N-101"/);
    await o2.command("proposal","N-101",{rent:40000},"office",403);
    return "owner2 видит только N-102. Запрос на изменение N-101 — HTTP 403.";
  });

test("TC-26","Просмотр и фильтрация журнала","Основной и альтернативный",
  "Войти под администратором и агентом. Построить форму Э13 и проверить фильтры периода, типа и результата.",
  "Администратор видит журнал и фильтры. Агент журнал не получает.",
  async ({session,render})=>{
    const admin=session(),a=session();
    const state=await admin.login("admin");
    assert.ok(state.audit.length>0);
    assert.deepEqual((await a.login("agent")).audit,[]);
    const view=await render(state,"audit");
    assert.match(view,/Э13/);
    for(const field of ["from","to","event","result"])assert.match(view,new RegExp('name="'+field+'"'));
    const filtered=await render({...state,auditFilter:{result:"denied",event:"Вход в систему"}},"audit");
    assert.doesNotMatch(filtered,/<td>Успех<\/td>/);
    return "Доступно четыре поля фильтра. Выбор отказов исключает успешные события. Агент журнал не получает.";
  });

test("TC-27","Контроль актуальности реестра","Альтернативный",
  "Открыть реестр с активным N-102, подтвержденным 08.12.2026. На дату испытания 17.12.2026 проверить отметку и фильтр.",
  "N-102 отмечен как требующий проверки, доступность сохраняется. Есть фильтр актуальности.",
  async ({session,render})=>{
    const a=session();const state=await a.login("agent");
    const row=find(state.offers,"N-102");
    assert.equal(row.status,"available");assert.equal(row.checked,"2026-12-08");
    const output=await render(state,"offers");
    assert.match(output,/N-102/);
    assert.match(output,/name="freshness"/);
    assert.match(output,/N-102[^<]*<\/a>[\s\S]*?<small>Требует проверки<\/small>/);
    const filtered=await a.http("/api/offers?freshness=stale");
    assert.equal(filtered.code,200);
    assert.ok(find(filtered.body.offers,"N-102"));
    assert.ok(filtered.body.offers.every(x=>x.status==="available"));
    return "N-102 отмечен как требующий проверки и входит в результат фильтра. Доступность сохранена.";
  });

test("TC-28","Неполные данные для проекта договора","Альтернативный UC-12 A2",
  "Сохранить переговоры по З-024 без дат найма и цены. Открыть Э10 для шаблона «Договор найма».",
  "Форма перечисляет недостающие поля и не предлагает выдачу неполного документа.",
  async ({session,render})=>{
    const a=session();await a.login("agent");
    const {state}=await a.command("deal","З-024",{version:1,offer:"N-101",status:"negotiation",rent:"",fee:""});
    assert.equal(state.deals[0].from,"");assert.equal(state.deals[0].rent,0);
    const page=await render(state,"document","З-024");
    const printable=page.includes('data-action="print"');
    return {pass:!printable&&/отсутству|не заполнен/i.test(page),actual:
      printable?"Поля срока и цены пусты. Кнопка «Печать / PDF» остается доступной.":"Кнопка печати отсутствует."};
  });

test("TC-29","Сброс пароля администратором","Основной и альтернативный",
  "Администратор задает tenant пароль lab08-demo. Попытаться войти со старым и новым паролями.",
  "Старый пароль отклонен. После входа с временным паролем требуется задать новый до доступа к кабинету.",
  async ({session})=>{
    const admin=session(),tenant=session();await admin.login("admin");
    await admin.command("account","tenant",{...newAccount("tenant","tenant"),name:"Анна Волкова"});
    await tenant.login("tenant","demo",401);
    const change=await tenant.http("/api/login",{login:"tenant",password:"lab08-demo"});
    assert.equal(change.code,200);
    const page=await tenant.http("/api/state");
    assert.equal(page.code,403);
    assert.equal(change.body.passwordChangeRequired,true);
    assert.equal((await tenant.http("/api/password",{current:"lab08-demo",password:"tenant-demo-new",confirm:"tenant-demo-new"})).code,200);
    assert.equal((await tenant.state()).user.id,"tenant");
    await tenant.login("tenant","lab08-demo",401);
    await tenant.login("tenant","tenant-demo-new");
    return "Старый пароль отклонен. С временным паролем кабинет закрыт до смены. После смены доступ восстановлен.";
  });

test("TC-30","Длительность подбора в аналитике","Основной, расширенные показатели",
  "Сохранить подборку по З-024, открыть аналитику руководителя за декабрь 2026 и проверить показатель BO-2.",
  "Показана длительность подбора либо статус недоступности и причина, если нет начального времени.",
  async ({session,render})=>{
    const a=session(),m=session();await a.login("agent");
    const {state}=await a.command("selection","З-024",{offers:["N-101"]});
    assert.ok(state.selections[0].time);
    const manager=await m.login("manager");
    const totals=await m.report();
    const page=await render({...manager,reportResult:totals},"reports");
    assert.equal(totals.selectionDuration,null);
    assert.match(page,/Длительность подбора/);
    assert.match(page,/Нет сохраненных подборок с временем начала/);
    assert.equal((await a.http("/api/offers?district=N&selection="+encodeURIComponent("З-024"))).code,200);
    await a.command("selection","З-024",{offers:["N-101"]});
    const day=new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Moscow"});
    const measured=await m.report("/api/report?from="+day+"&to="+day);
    assert.equal(measured.selectionCount,1);
    assert.ok(Number.isFinite(measured.selectionDuration));
    return "Без времени начала указана причина. После начала поиска и сохранения измерение вошло в отчет.";
  });

const results=[];
const requested=new Set(process.argv.slice(2));
for(const {run,...spec} of cases.filter(c=>!requested.size||requested.has(c.id))){
  const dir=mkdtempSync(join(tmpdir(),"kvartal-test-"));
  const deliveryDir=join(dir,"inbox");
  const delivery=createDelivery(deliveryDir);
  let database,fixture;
  try{
    database=await freshDatabase();
    const file=database.config;
    delivery.listen(0,"127.0.0.1");
    await once(delivery,"listening");
    const start=()=>openFixture(file,`http://127.0.0.1:${delivery.address().port}`);
    fixture=await start();
    const result=await run({...fixture,file,deliveryDir,restart:async()=>{
      await fixture.close();fixture=await start();return fixture;
    }});
    results.push({...spec,...(typeof result==="string"?{pass:true,actual:result}:result)});
  }catch(error){
    results.push({...spec,pass:false,error:true,actual:error.message});
  }finally{
    await fixture?.close();
    if(delivery.listening)await new Promise(resolve=>delivery.close(resolve));
    await database?.close();
    rmSync(dir,{recursive:true,force:true});
  }
}
process.stdout.write(JSON.stringify(results,null,2)+"\n");
if(results.some(r=>!r.pass))process.exitCode=1;
