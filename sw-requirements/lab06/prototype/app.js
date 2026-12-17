"use strict";

const screens = {
  login: ["Э01", "Вход в систему"],
  offers: ["Э02", "Реестр жилья"],
  offer: ["Э03", "Карточка жилья"],
  requests: ["Э04", "Заявки"],
  request: ["Э05", "Карточка заявки"],
  selection: ["Э06", "Подбор жилья"],
  viewings: ["Э07", "Показы"],
  viewing: ["Э08", "Карточка показа"],
  deal: ["Э09", "Сделка и договор"],
  document: ["Э10", "Проект документа"],
  reports: ["Э11", "Отчеты"],
  accounts: ["Э12", "Учетные записи"],
  audit: ["Э13", "Журнал операций"],
  sync: ["Э14", "Обмен с филиалами"],
  owner: ["Э15", "Мои объекты"],
  tenant: ["Э16", "Мои заявки"],
  notifications: ["Э17", "Уведомления о показах"]
};
const roles = {agent:"Агент", manager:"Руководитель", admin:"Администратор", owner:"Собственник", tenant:"Наниматель"};
const nodes = {office:"Офис", north:"Северный филиал", south:"Южный филиал", replica:"Реплика чтения"};
const districts = {N:"Северный", S:"Южный"};
const statuses = {available:"Доступно", rented:"Сдано", withdrawn:"Снято", open:"Открыта",
  completed:"Завершена", closed:"Закрыта", agreed:"Согласован", done:"Состоялся", canceled:"Отменен",
  negotiation:"Переговоры", refused:"Отказ", signed:"Договор зарегистрирован", active:"Действует",
  blocked:"Заблокирована", pending:"Ожидает отправки", accepted:"Принято сервисом",
  delivered:"Доставлено", failed:"Ошибка отправки", unknown:"Статус не подтвержден",
  inserted:"Добавлено", applied:"Принято", office_wins:"Принята версия офиса"};
const demoPeople = {agent:"Алексей Соколов",manager:"Ольга Белова",admin:"Денис Климов",
  owner:"Мария Орлова",tenant:"Анна Волкова"};
const seed = [
  {id:"N-101", district:"N",address:"ул. Садовая, 12",rent:46000,status:"available",revision:2,owner:"Мария Орлова",rooms:2,area:49,checked:"2026-12-16",terms:"Без животных"},
  {id:"N-102", district:"N",address:"ул. Лесная, 8",rent:38000,status:"available",revision:1,owner:"Павел Фролов",rooms:1,area:34,checked:"2026-12-08",terms:"Долгосрочно"},
  {id:"S-201", district:"S",address:"ул. Полевая, 5",rent:45000,status:"available",revision:1,owner:"Павел Фролов",rooms:2,area:52,checked:"2026-12-15",terms:"Можно с детьми"},
  {id:"S-202", district:"S",address:"ул. Речная, 7",rent:37000,status:"withdrawn",revision:1,owner:"Мария Орлова",rooms:1,area:31,checked:"2026-12-10",terms:""}
];
const branchSeed = node => seed.filter(x=>x.district === (node==="north"?"N":"S")).map(x=>({...x}));
const state = {
  role:null, node:"office", offers:structuredClone(seed),
  replica:seed.map(x=>x.id==="N-101"?{...x,rent:42000,revision:1}:{...x}),
  branches:{north:branchSeed("north"),south:branchSeed("south")},
  pending:[{node:"north",id:"N-101",base:1}], receipts:[],
  requests:[
    {id:"З-024",name:"Анна Волкова",phone:"+7 900 000-10-24",district:"N",max:50000,rooms:1,status:"open",received:"2026-12-16T10:15",registered:"2026-12-16T10:20",note:"Рядом с транспортом"},
    {id:"З-025",name:"Илья Смирнов",phone:"+7 900 000-10-25",district:"S",max:49000,rooms:2,status:"open",received:"2026-12-16T11:00",registered:"2026-12-16T11:07",note:"Можно с детьми"}
  ],
  selections:[],
  viewings:[{id:"П-019",request:"З-024",offer:"N-101",start:"2026-12-18T15:00",end:"2026-12-18T15:30",place:"У подъезда",status:"agreed",note:""}],
  deals:[{request:"З-024",offer:"N-101",status:"negotiation",rent:46000,fee:23000,number:"",signed:"2026-12-17",from:"2026-12-20",to:"2027-06-20",reason:""}],
  notices:[{id:"С-019",viewing:"П-019",kind:"Согласование",status:"accepted"}],
  accounts:Object.entries(roles).map(([id,role])=>({id, name:demoPeople[id],role:id,status:"active"})),
  audit:[{time:"17.12.2026 10:30",actor:"Ольга Белова",action:"Изменена стоимость",target:"N-101"}],
  proposals:[], filter:{}, draft:{}
};
Object.assign(state.branches.north[0],{rent:43500,revision:1});
const menu = {
  agent:["offers","requests","viewings","notifications","sync"],
  manager:["reports","offers","sync"],
  admin:["accounts","audit","sync"],
  owner:["owner"],
  tenant:["tenant"]
};
const access = {
  agent:[...menu.agent,"offer","request","selection","viewing","deal","document"],
  manager:[...menu.manager,"offer"],
  admin:menu.admin, owner:menu.owner, tenant:[...menu.tenant,"request"]
};
const app = document.querySelector("#app");
const html = value => String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money = x => Number(x).toLocaleString("ru-RU") + " ₽";
const date = x => x ? x.slice(0,10).split("-").reverse().join(".") + (x.includes("T") ? " " + x.slice(11,16) : "") : "—";
const now = () => new Date().toLocaleString("ru-RU",{timeZone:"Europe/Moscow"});
const route = (screen,...parts) => "#"+[screen,...parts].map(encodeURIComponent).join("/");
const link = (screen,label,parts=[],type="button") => `<a class="${type}" href="${route(screen,...parts)}">${html(label)}</a>`;
const action = (name,label,id="",type="") => `<button type="button" class="${type}" data-action="${name}" data-id="${html(id)}">${html(label)}</button>`;
const submit = label => `<button class="primary" type="submit">${label}</button>`;
const badge = key => `<span class="badge ${["failed","unknown","office_wins","pending"].includes(key)?"amber":""}">${html(statuses[key]??key)}</span>`;
const input = (name,label,value="",type="text",attributes="") => `<label>${label}<input name="${name}" type="${type}" value="${html(value)}" ${attributes}></label>`;
const select = (name,label,opts,value="",attributes="") => `<label>${label}<select name="${name}" ${attributes}>${Object.entries(opts).map(([k,v])=>`<option value="${html(k)}" ${String(k)===String(value)?"selected":""}>${html(v)}</option>`).join("")}</select></label>`;
const area = (name,label,value="") => `<label class="wide">${label}<textarea name="${name}">${html(value)}</textarea></label>`;
const table = (heads,rows,empty="Записей нет") => rows.length ? `<div class="table-wrap"><table><thead><tr>${heads.map(x=>`<th scope="col">${x}</th>`).join("")}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(x=>`<td>${x}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : `<p class="hint">${empty}</p>`;
const card = (body,title="") => `<section class="card">${title?`<h2>${title}</h2>`:""}${body}</section>`;
const banner = (message,warn=false) => `<div class="banner ${warn?"warn":""}">${message}</div>`;
const actions = content => `<div class="actions">${content}</div>`;
const fields = (...items) => `<div class="fields">${items.join("")}</div>`;
const summary = rows => `<dl class="summary">${rows.map(([key,value])=>`<div><dt>${key}</dt><dd>${value}</dd></div>`).join("")}</dl>`;
const form = (kind,body,id="") => `<form data-form="${kind}" data-id="${html(id)}">${body}<p class="error" role="alert"></p></form>`;
const available = () => state.offers.filter(o=>o.status==="available");
const inNode = () => state.branches[state.node] ?? (state.node==="replica" ? state.replica : state.offers);
const offerBy = id => state.offers.find(x=>x.id===id);
const requestBy = id => state.requests.find(x=>x.id===id);
const viewingBy = id => state.viewings.find(x=>x.id===id);
const agentOffice = () => state.role==="agent" && state.node==="office";
const writableOffers = () => state.role==="agent" && state.node!=="replica";
const names = rows => Object.fromEntries(rows.map(x=>[x.id, x.name??x.address]));
let current = ["login"];
let noticeTimer;
function notify(message) {
  const box=document.querySelector("#notice");
  box.textContent=message;
  clearTimeout(noticeTimer);
  noticeTimer=setTimeout(()=>{box.textContent="";},3800);
}
function log(actionName,target) { state.audit.unshift({time:now(),actor:demoPeople[state.role],action:actionName,target}); }
function go(screen,...parts) {
  const target=route(screen,...parts);
  if(location.hash===target) render();
  else location.hash=target;
}
function title(screen,sub="",extra="",heading=screens[screen][1]) {
  return `<div class="head"><div><div class="eyebrow">${screens[screen][0]}</div><h1>${heading}</h1>${sub?`<p>${sub}</p>`:""}</div><div class="toolbar">${extra}</div></div>`;
}
const brand = `<div class="brand"><div class="brand-mark">К</div><div><strong>Квартал</strong><small>Агентство аренды</small></div></div>`;
const views = {
  login() {
    return `<div class="sign-in"><section class="cover"><div class="brand-mark">К</div><h1>Квартал</h1><p>Рабочее пространство агентства аренды</p></section><section class="login-panel">${card(
      `<div class="eyebrow">Э01</div><h2>Вход в систему</h2><p class="hint">Демонстрационный пароль <strong>demo</strong></p>`+
      form("login",input("login","Логин","agent","text","required autocomplete=username")+input("password","Пароль","","password","required autocomplete=current-password")+
      select("role","Демонстрационная роль",roles,"agent")+actions(submit("Войти"))))}</section></div>`;
  },
  offers() {
    const filter=state.filter;
    const source=inNode();
    const rows=source.filter(x=>(!filter.q||x.address.toLowerCase().includes(filter.q.toLowerCase()))&&(!filter.district||x.district===filter.district)&&(!filter.status||x.status===filter.status));
    const stats=`<div class="grid">${[["Объекты",source.length],["Доступны",source.filter(x=>x.status==="available").length],["Локальные правки",state.pending.filter(x=>x.node===state.node).length]].map(([label,n])=>card(`<div class="stat"><strong>${n}</strong><span>${label}</span></div>`)).join("")}</div>`;
    return title("offers","Объекты долгосрочной аренды",writableOffers()?link("offer","＋ Добавить объект",["new"],"button primary"):"")+
      (state.node==="replica"?banner("Реплика чтения. Данные могут отставать от офиса.",true):"")+stats+
      card(form("filter",`<div class="toolbar">${input("q","Адрес",filter.q??"")}${select("district","Район",{"":"Все",...districts},filter.district)}${select("status","Состояние",{"":"Все",available:"Доступно",rented:"Сдано",withdrawn:"Снято"},filter.status)}${submit("Применить")}</div>`)+
      table(["Объект / адрес","Район","В месяц","Статус","Версия"],rows.map(x=>[
        link("offer",x.id,[x.id],"link")+`<small>${html(x.address)}</small>`,districts[x.district],money(x.rent),badge(x.status),`v${x.revision}`]),"По выбранным условиям объектов нет"));
  },
  offer(id) {
    const x=inNode().find(o=>o.id===id);
    const enabled=writableOffers();
    if(!x&&(id!=="new"||!enabled))return missing("offers");
    const local=state.node==="north"||state.node==="south";
    const pending=state.pending.find(q=>q.node===state.node&&q.id===id);
    const proposal=state.node==="office"&&enabled?state.proposals.find(q=>q.offer===id&&q.status==="pending"):null;
    const o=x??{district:state.node==="south"?"S":"N",status:"available",revision:0,rooms:1,area:30};
    return title("offer",x?`${x.id} · Версия ${x.revision}`:"Новое предложение",link("offers","← Реестр"))+
      (pending?banner("Есть локальная правка. Она попадет в офис при обмене.",true):"")+
      (!enabled?banner("Карточка доступна для просмотра. Для редактирования нужен агент на пишущем узле."):"")+
      card(form("offer",`<fieldset ${enabled?"":"disabled"}>${fields(
        input("address","Адрес",o.address,"text","required maxlength=120"),
        select("district","Район",districts,o.district,x||local?"disabled":""),
        input("rent","Аренда, ₽/мес.",o.rent,"number","required min=1 max=10000000"),
        select("status","Доступность",{available:"Доступно",rented:"Сдано",withdrawn:"Снято"},o.status),
        input("owner","Собственник",o.owner,"text",local?"disabled":"required maxlength=200"),
        input("rooms","Комнат",o.rooms,"number",local?"disabled":"required min=0 max=30"),
        input("area","Площадь, м²",o.area,"number",local?"disabled":"required min=1 step=0.1"),
        input("checked","Проверено",o.checked,"date",local?"disabled":""),
        (local?"":area("terms","Условия аренды",o.terms))
      )}<input type="hidden" name="version" value="${o.revision}"></fieldset>`+(enabled?actions(submit(local?"Сохранить локально":"Сохранить")+link("offers","Отмена")):""),id),"Данные объекта")+
      (proposal?card(summary([["Предложение собственника",money(proposal.rent)],["Условия",html(proposal.terms)]])+actions(action("approve","Принять",id,"primary")+action("reject","Отклонить",id)),"Изменения на проверке"):"");
  },
  requests() {
    return title("requests","Обращения нанимателей",agentOffice()?link("request","＋ Новая заявка",["new"],"button primary"):"")+
      (!agentOffice()?banner("Журнал заявок доступен для оформления в офисе."):"")+
      card(table(["Заявка / наниматель","Район","Бюджет","Состояние","Поступила"],state.requests.map(x=>[
        link("request",x.id,[x.id],"link")+`<small>${html(x.name)}</small>`,districts[x.district],money(x.max),badge(x.status),date(x.received)])));
  },
  request(id) {
    const tenant=state.role==="tenant"; const back=tenant?"tenant":"requests";
    const x=state.requests.find(r=>r.id===id&&(!tenant||r.name===demoPeople.tenant));
    const enabled=tenant?id==="new":agentOffice();
    if(!x&&(id!=="new"||!enabled))return missing(back);
    const r=x??{district:"N",rooms:1,status:"open",received:"2026-12-17T10:45",name:tenant?demoPeople.tenant:"",phone:tenant?"+7 900 000-10-24":""};
    const direct=x?link("selection","Подобрать жилье",[id],"button primary")+link("viewing","Назначить показ",["new",id])+link("deal","Открыть сделку",[id]):"";
    return title("request",x?`${x.id} · ${statuses[x.status]}`:"Новое обращение",link(back,"← К списку"))+
      card(form("request",`<fieldset ${enabled?"":"disabled"}>${fields(input("name","Наниматель",r.name,"text","required "+(tenant?"readonly":"")),
        input("phone","Телефон",r.phone,"tel","required"),select("district","Район",districts,r.district),
        input("max","Бюджет, ₽/мес.",r.max,"number","required min=1"),input("rooms","Минимум комнат",r.rooms,"number","required min=0"),
        tenant?"":input("received","Время поступления",r.received,"datetime-local","required"),
        tenant||!x?"":select("status","Состояние",{open:"Открыта",closed:"Закрыта",...(r.status==="completed"?{completed:"Завершена"}:{})},r.status),
        area("note","Пожелания",r.note))}</fieldset>`+(enabled?actions(submit(tenant?"Отправить заявку":"Сохранить")+link(back,"Отмена")):""),id),"Параметры запроса")+
      (x&&agentOffice()&&x.status==="open"?card(actions(direct),"Действия по заявке"):"");
  },
  selection(id) {
    const r=requestBy(id);
    if(!r||!agentOffice()||r.status!=="open")return missing("requests");
    const criteria=state.draft[id]??r;
    const matches=available().filter(o=>o.district===criteria.district&&o.rent<=criteria.max&&o.rooms>=criteria.rooms);
    return title("selection",`${id} · ${html(r.name)}`,link("request","← К заявке",[id]))+
      card(form("criteria",`<div class="toolbar">${select("district","Район",districts,criteria.district)}${input("max","Бюджет до, ₽",criteria.max,"number","required min=1")}${input("rooms","Комнат от",criteria.rooms,"number","required min=0")}${submit("Найти")}</div>`,id),"Критерии подбора")+
      card(form("selection",table(["Выбрать","Объект","Аренда","Проверено"],matches.map(o=>[
        `<label class="check"><input aria-label="Выбрать ${o.id}" name="offer" type="checkbox" value="${o.id}" checked></label>`,
        `<strong>${html(o.address)}</strong><small>${o.rooms} комн. · ${o.area} м²</small>`,money(o.rent),date(o.checked)]),"Подходящих объектов нет. Можно сохранить пустую подборку.")+
        actions(submit("Сохранить подборку")+link("request","К заявке",[id])),id),"Подходящие объекты");
  },
  viewings() {
    return title("viewings","Запланированные и завершенные осмотры",agentOffice()?link("viewing","＋ Назначить показ",["new"],"button primary"):"")+
      card(table(["Показ / объект","Время","Наниматель","Состояние"],state.viewings.map(v=>[link("viewing",v.id,[v.id],"link")+`<small>${html(offerBy(v.offer)?.address)}</small>`,date(v.start),html(requestBy(v.request)?.name),badge(v.status)])));
  },
  viewing(id,requestId,offerId) {
    const x=viewingBy(id);
    if(!x&&id!=="new")return missing("viewings");
    const v=x??{request:requestId??state.requests.find(x=>x.status==="open")?.id,offer:offerId??available()[0]?.id,start:"2026-12-18T16:00",end:"2026-12-18T16:30",status:"agreed"};
    return title("viewing",x?v.id:"Согласование встречи",link("viewings","← Расписание"))+
      card(form("viewing",`<fieldset ${agentOffice()?"":"disabled"}>${fields(
        select("request","Заявка",names(state.requests.filter(r=>r.status==="open"||r.id===v.request)),v.request,"required"),
        select("offer","Жилье",names(state.offers.filter(o=>o.status==="available"||o.id===v.offer)),v.offer,"required"),
        input("start","Начало (МСК)",v.start,"datetime-local","required"),input("end","Окончание (МСК)",v.end,"datetime-local","required"),
        input("place","Место встречи",v.place,"text","required"),select("status","Состояние",{agreed:"Согласован",done:"Состоялся",canceled:"Отменен"},v.status),
        area("note","Примечание, результат или причина отмены",v.note))}</fieldset>`+
        (agentOffice()?actions(submit("Сохранить")+(x?link("notifications","Уведомления",[id]):"")+link("viewings","Отмена")):""),id),"Данные о встрече");
  },
  deal(id) {
    const r=requestBy(id);
    if(!r||!agentOffice())return missing("requests");
    const x=state.deals.find(q=>q.request===id);
    if(!x&&r.status!=="open")return missing("requests");
    const d=x??{status:"negotiation",signed:"2026-12-17",from:"2026-12-20",to:"2027-06-20"};
    return title("deal",`${id} · ${html(r.name)}`,link("request","← К заявке",[id]))+
      card(form("deal",`<fieldset ${r.status!=="open"?"disabled":""}>${fields(
        select("offer","Объект",names(state.offers.filter(o=>o.status==="available"||o.id===d.offer)),d.offer,"required"),
        select("status","Стадия",{negotiation:"Переговоры",refused:"Отказ",signed:"Зарегистрировать договор"},d.status),
        input("number","Номер подписанного договора",d.number),input("signed","Дата заключения",d.signed,"date"),
        input("from","Начало аренды",d.from,"date"),input("to","Окончание аренды",d.to,"date"),
        input("rent","Аренда, ₽/мес.",d.rent,"number","min=1"),input("fee","Комиссия, ₽",d.fee,"number","min=0"),
        area("reason","Условия или причина отказа",d.reason))}</fieldset>`+actions(
          (r.status==="open"?submit("Сохранить стадию"):"")+(x?link("document","Проект документа",[id]):"")+link("request","К заявке",[id])),id),"Регистрация результата сделки");
  },
  document(id,kind="lease") {
    const r=requestBy(id),d=state.deals.find(x=>x.request===id);
    if(!r||!d||!agentOffice())return missing("requests");
    return title("document","Предпросмотр по данным сделки",link("deal","← К сделке",[id]))+
      card(form("document",`<div class="toolbar">${select("kind","Шаблон",{lease:"Договор найма",memo:"Карточка сделки"},kind)}${submit("Обновить предпросмотр")}</div>`,id))+
      card(summary([["Состояние",badge(d.status)],["Номер",html(d.number||"Заполняется при регистрации")],
        ["Собственник",html(offerBy(d.offer)?.owner)],["Наниматель",html(r.name)],["Объект",html(offerBy(d.offer)?.address)],
        ["Срок",`${date(d.from)} — ${date(d.to)}`],["Стоимость",d.rent?money(d.rent):"—"]])+actions(action("print","Печать / PDF")),(kind==="memo"?"Карточка сделки":"Проект договора найма"));
  },
  reports() {
    const f=state.report??{from:"2026-12-01",to:"2026-12-31",group:"total"};
    const reqs=state.requests.filter(x=>x.registered.slice(0,10)>=f.from&&x.registered.slice(0,10)<=f.to);
    const deals=state.deals.filter(x=>x.status==="signed"&&x.signed>=f.from&&x.signed<=f.to);
    const duration=reqs.map(x=>(new Date(x.registered)-new Date(x.received))/60000).filter(x=>Number.isFinite(x)&&x>=0);
    return title("reports","Показатели работы агентства")+
      card(form("report",`<div class="toolbar">${input("from","Период с",f.from,"date","required")}${input("to","По",f.to,"date","required")}
      ${select("group","Детализация",{total:"Агентство",agent:"По агентам"},f.group)}${submit("Сформировать")}</div>`))+
      `<div class="grid">${[["Заявки",reqs.length],["Договоры",deals.length],["Комиссия",money(deals.reduce((s,x)=>s+x.fee,0))],["Обработка, мин",duration.length?(duration.reduce((s,x)=>s+x,0)/duration.length).toLocaleString("ru-RU",{maximumFractionDigits:1}):"—"]].map(([label,n])=>card(`<div class="stat"><strong>${n}</strong><span>${label}</span></div>`)).join("")}</div>`+
      (f.group==="agent"?card(table(["Агент","Заявки","Договоры"],[[demoPeople.agent,reqs.length,deals.length]]),"Детализация по агентам"):"");
  },
  accounts(id) {
    const a=state.accounts.find(x=>x.id===id);
    return title("accounts","Роли и состояние доступа",link("accounts","＋ Добавить",["new"],"button primary"))+
      card(table(["Пользователь","Логин","Роль","Статус"],state.accounts.map(x=>[link("accounts",x.name,[x.id],"link"),html(x.id),roles[x.role],badge(x.status)])))+
      (id?card(form("account",fields(input("name","Имя",a?.name,"text","required"),input("login","Логин",a?.id,"text","required "+(a?"readonly":"")),
        select("role","Роль",roles,a?.role),select("status","Состояние",{active:"Действует",blocked:"Заблокирована"},a?.status))+
        actions(submit("Сохранить")+link("accounts","Отмена")),id),a?"Изменение записи":"Новая учетная запись"):"");
  },
  audit() {
    return title("audit","Регистрация действий сотрудников и операций обмена")+
      card(table(["Время","Инициатор","Действие","Объект"],state.audit.map(x=>[html(x.time),html(x.actor),html(x.action),html(x.target)])),"Аудит");
  },
  sync() {
    const canRun=state.role==="admin"||(state.role==="agent"&&state.node!=="replica");
    const branch=state.branches[state.node]?state.node:null;
    const queue=state.pending.filter(x=>!branch||x.node===branch);
    const receipts=state.receipts.filter(x=>!branch||x.node===branch);
    return title("sync","Версии предложений и состояние реплики")+
      `<div class="grid">${card(summary([["Источник",nodes.office],["Реплика",nodes.replica],["Контроль N-101",`v${offerBy("N-101").revision} → v${state.replica.find(x=>x.id==="N-101").revision}`]])+(canRun&&!branch?actions(action("replica","Обновить снимок реплики")):""),"Реплика чтения")}
      ${card(summary([["Фрагмент",branch?nodes[branch]:"Северный и Южный"],["В очереди",queue.length]])+(canRun?actions(action("sync","Выполнить обмен","","primary")):""),"Слияние предложений")}</div>`+
      card(table(["Филиал","Предложение","Базовая версия","Местная цена","Цена офиса"],queue.map(q=>[nodes[q.node],html(q.id),q.base,money(state.branches[q.node].find(x=>x.id===q.id).rent),offerBy(q.id)?money(offerBy(q.id).rent):"—"]),"Очередь пуста"),"Ожидают обмена")+
      card(table(["Предложение","Версии: база / офис / итог","Филиал / итог","Решение"],receipts.map(q=>[html(q.id),`${q.base} / ${q.office} / ${q.result}`,`${money(q.proposed)} / ${money(q.accepted)}`,badge(q.decision)]),"Решений пока нет"),"Журнал решений");
  },
  owner(id) {
    const owned=state.offers.filter(x=>x.owner===demoPeople.owner);
    const o=owned.find(x=>x.id===id);
    return title("owner","Объявления по вашим объектам")+
      `<div class="grid">${owned.map(x=>card(`<div class="mobile-card"><strong>${html(x.address)}</strong><span>${money(x.rent)} / мес.</span><div>${badge(x.status)}</div>
       ${link("owner","Предложить изменение",[x.id])}${state.proposals.find(q=>q.offer===x.id)?`<small>${{pending:"На проверке у агента",approved:"Изменение принято",rejected:"Изменение отклонено"}[state.proposals.find(q=>q.offer===x.id).status]}</small>`:""}</div>`)).join("")}</div>`+
      (o?card(form("proposal",fields(input("rent","Новая стоимость, ₽",o.rent,"number","required min=1"),area("terms","Условия аренды",o.terms))+
        actions(submit("Отправить агенту")+link("owner","Отмена")),id),"Предложение изменений"):"");
  },
  tenant() {
    const own=state.requests.filter(x=>x.name===demoPeople.tenant);
    return title("tenant","Статусы обращений и согласованные показы",link("request","＋ Подать заявку",["new"],"button primary"))+
      `<div class="grid">${own.map(r=>card(`<div class="mobile-card"><strong>${r.id} · ${districts[r.district]} район</strong>
        <span>Бюджет до ${money(r.max)}</span><div>${badge(r.status)}</div>${link("request","Детали заявки",[r.id],"link")}
        ${state.viewings.filter(v=>v.request===r.id).map(v=>`<small>${date(v.start)} · ${html(v.place)} · ${statuses[v.status]}</small>`).join("")}</div>`)).join("")}</div>`;
  },
  notifications(id) {
    const list=state.notices.filter(x=>!id||x.viewing===id);
    return title("notifications","Результаты передачи сообщений сервису связи",id?link("viewing","← К показу",[id]):"")+
      card(table(["Событие","Показ","Статус","Действие"],list.map(x=>[html(x.kind),link("viewing",x.viewing,[x.viewing],"link"),badge(x.status),
        agentOffice()&&["pending","failed"].includes(x.status)?action("send","Отправить",x.id):agentOffice()&&["accepted","unknown"].includes(x.status)?action("confirm","Уточнить статус",x.id):"—"]),"Для показа нет событий"));
  }
};
function missing(back) { return banner("Запись недоступна на текущем узле или для текущей роли.",true)+link(back,"Вернуться к списку"); }
function render() {
  const raw=location.hash.slice(1).split("/");
  try { current=raw.map(decodeURIComponent); } catch { current=["login"]; }
  let [name,...args]=current;
  if(!state.role || name==="login") { app.innerHTML=views.login(); return; }
  const restricted = state.node !== "office";
  const allowed = restricted ? ["offers","offer","sync"] : access[state.role];
  const visible = restricted ? menu[state.role].filter(key=>allowed.includes(key)) : menu[state.role];
  if(!allowed.includes(name)) { go(visible[0]); return; }
  const nodeChoice=state.role==="agent"?nodes:state.role==="manager"?{office:nodes.office,replica:nodes.replica}:{office:nodes.office};
  const nav=visible.map(key=>`<a href="${route(key)}" ${key===name?'aria-current="page"':""}>${screens[key][1]}</a>`).join("");
  app.innerHTML=`<div class="layout"><aside class="sidebar">${brand}<nav aria-label="Разделы">${nav}</nav><div class="footer"><strong>${demoPeople[state.role]}</strong>${roles[state.role]}</div></aside>
    <div class="workspace"><header class="topbar"><small>Демонстрационные данные</small><div class="inline">${Object.keys(nodeChoice).length>1?
    `<select id="node" aria-label="Узел данных">${Object.entries(nodeChoice).map(([k,v])=>`<option value="${k}" ${k===state.node?"selected":""}>${v}</option>`).join("")}</select>`:
    `<small>${roles[state.role]}</small>`}${action("logout","Выйти")}</div></header><main>${views[name](...args)}</main></div></div>`;
  document.title=`${screens[name][1]} — Квартал`;
  window.scrollTo(0,0);
}

const formHandlers = {
  login(data) {
    const account=state.accounts.find(x=>x.id===data.login&&x.role===data.role&&x.status==="active");
    if(!account||data.password!=="demo")throw new Error("Проверьте логин, роль и пароль.");
    state.role=account.role;
    state.node="office";
    log("Вход в систему",account.id);
    go(menu[state.role][0]);
  },
  filter(data) { state.filter=data; render(); },
  offer(data,id) {
    if(!writableOffers())throw new Error("На текущем узле доступно только чтение.");
    const source=inNode(), x=source.find(o=>o.id===id);
    const local=Boolean(state.branches[state.node]);
    if(x&&x.revision!==Number(data.version))throw new Error("Версия изменилась. Откройте карточку заново.");
    const district=x?.district??(local?(state.node==="north"?"N":"S"):data.district);
    if(!districts[district]||!data.address.trim())throw new Error("Укажите район и адрес.");
    const all=[...state.offers,...state.branches.north,...state.branches.south];
    const next=Math.max(district==="N"?100:200,...all.filter(o=>o.district===district).map(o=>Number(o.id.split("-")[1])))+1;
    const updated={...x,id:x?.id??district+"-"+next,district,address:data.address.trim(),rent:Number(data.rent),
      status:data.status,revision:local?(x?.revision??0):(x?.revision??0)+1};
    if(!local)Object.assign(updated,{owner:data.owner,rooms:Number(data.rooms),area:Number(data.area),checked:data.checked,terms:data.terms});
    if(x)Object.assign(x,updated); else source.push(updated);
    if(local&&!state.pending.some(q=>q.node===state.node&&q.id===updated.id)){
      state.pending.push({node:state.node,id:updated.id,base:updated.revision});
    }
    log(local?"Локальная правка":"Сохранен объект",updated.id);
    notify(local?"Правка поставлена в очередь обмена.":"Карточка сохранена.");
    go("offers");
  },
  request(data,id) {
    const tenant=state.role==="tenant";
    if(!(agentOffice()||(tenant&&id==="new")))throw new Error("Изменение заявки недоступно.");
    const r=requestBy(id);
    const timestamp=new Date().toLocaleString("sv-SE",{timeZone:"Europe/Moscow"}).replace(" ","T").slice(0,16);
    const next={...r,...data,id:r?.id??"З-"+String(24+state.requests.length).padStart(3,"0"),
      name:tenant?demoPeople.tenant:data.name.trim(),received:tenant?timestamp:data.received,
      registered:r?.registered??timestamp,max:Number(data.max),rooms:Number(data.rooms),status:data.status??r?.status??"open"};
    if(!next.name||!data.phone.trim())throw new Error("Укажите имя и телефон нанимателя.");
    if(next.received>next.registered)throw new Error("Время поступления должно быть не позднее регистрации.");
    if(r)Object.assign(r,next);else state.requests.push(next);
    log("Сохранена заявка",next.id);
    notify(tenant?"Заявка отправлена агенту.":"Заявка сохранена.");
    go(tenant?"tenant":"requests");
  },
  criteria(data,id) { state.draft[id]={...data,max:Number(data.max),rooms:Number(data.rooms)}; render(); },
  selection(_data,id,full) {
    if(!agentOffice()||requestBy(id)?.status!=="open")throw new Error("Для подбора требуется открытая заявка.");
    const picked=full.getAll("offer");
    if(picked.some(o=>offerBy(o)?.status!=="available"))throw new Error("Доступность изменилась. Повторите подбор.");
    state.selections.push({id,offers:picked,criteria:state.draft[id]??requestBy(id),time:now()});
    log("Сохранена подборка",id);
    notify(picked.length?`В подборке объектов: ${picked.length}.`:"Сохранен результат без подходящих вариантов.");
    go("request",id);
  },
  viewing(data,id) {
    if(!agentOffice())throw new Error("Для оформления показа выберите офис.");
    const old=viewingBy(id);
    if(data.start>=data.end)throw new Error("Окончание должно быть позже начала.");
    if(data.status==="agreed"&&(requestBy(data.request)?.status!=="open"||offerBy(data.offer)?.status!=="available")){
      throw new Error("Для согласования нужны открытая заявка и доступный объект.");
    }
    if(data.status==="agreed"&&state.viewings.some(x=>x.id!==id&&x.status==="agreed"&&x.start<data.end&&x.end>data.start)){
      throw new Error("В это время у агента уже есть согласованный показ.");
    }
    if(data.status!=="agreed"&&(!old||!data.note.trim()))throw new Error("Укажите результат показа или причину отмены для существующей записи.");
    const x={...data,id:old?.id??"П-"+String(19+state.viewings.length).padStart(3,"0")};
    const kind=!old?"Согласование":data.status==="canceled"&&old.status!=="canceled"?"Отмена":
      data.status==="agreed"&&(old.start!==data.start||old.end!==data.end)?"Перенос":null;
    if(old)Object.assign(old,x);else state.viewings.push(x);
    if(kind)state.notices.push({id:"С-"+String(19+state.notices.length).padStart(3,"0"),viewing:x.id,kind,status:"pending"});
    log("Сохранен показ",x.id);
    notify("Показ сохранен.");
    go("viewings");
  },
  deal(data,id) {
    const r=requestBy(id), offer=offerBy(data.offer);
    if(!agentOffice()||r?.status!=="open"||!offer)throw new Error("Выберите открытую заявку и объект в офисе.");
    if(data.status==="refused"&&!data.reason.trim())throw new Error("Укажите причину отказа.");
    if(data.status==="signed"){
      if(!data.number.trim()||!data.signed||!data.from||!data.to||data.from>=data.to||Number(data.rent)<=0||data.fee===""){
        throw new Error("Укажите номер, даты, стоимость и комиссию. Проверьте срок аренды.");
      }
      if(state.deals.some(x=>x.request!==id&&x.number===data.number.trim()))throw new Error("Такой номер договора уже зарегистрирован.");
      if(offer.status!=="available")throw new Error("Объект больше не доступен для аренды.");
      r.status="completed";
      offer.status="rented";
      offer.revision++;
    }
    const next={...data,number:data.number.trim(),request:id,rent:Number(data.rent),fee:Number(data.fee)};
    const old=state.deals.find(q=>q.request===id);
    if(old)Object.assign(old,next);else state.deals.push(next);
    log("Сохранена сделка",id);
    notify(data.status==="signed"?"Договор зарегистрирован, заявка завершена, объект сдан.":"Стадия сохранена.");
    render();
  },
  document(data,id) { go("document",id,data.kind); },
  report(data) {
    if(data.from>data.to)throw new Error("Конец периода должен быть не раньше начала.");
    state.report=data; render();
  },
  account(data,id) {
    const old=state.accounts.find(x=>x.id===id);
    if(!data.name.trim()||!/^[\w.-]+$/.test(data.login))throw new Error("Укажите имя и логин без пробелов.");
    if(state.accounts.some(x=>x.id===data.login&&x!==old))throw new Error("Логин уже занят.");
    const value={id:data.login,name:data.name.trim(),role:data.role,status:data.status};
    if(old)Object.assign(old,value);else state.accounts.push(value);
    log("Изменена учетная запись",data.login);
    go("accounts");
  },
  proposal(data,id) {
    const x=offerBy(id);
    if(state.role!=="owner"||x?.owner!==demoPeople.owner)throw new Error("Доступны только свои объекты.");
    const old=state.proposals.find(q=>q.offer===id);
    const next={offer:id,base:x.revision,rent:Number(data.rent),terms:data.terms,status:"pending"};
    if(old)Object.assign(old,next);else state.proposals.push(next);
    notify("Предложение передано агенту.");
    go("owner");
  }
};
function syncOffers() {
  if(state.role!=="admin"&&(state.role!=="agent"||state.node==="replica"))return;
  const branch=state.branches[state.node]?state.node:null;
  const chosen=state.pending.filter(q=>!branch||q.node===branch);
  const syncedNodes=branch?[branch]:["north","south"];
  for(const q of chosen){
    const local=state.branches[q.node].find(o=>o.id===q.id);
    const office=offerBy(q.id);
    const version=office?.revision??0;
    let decision="office_wins";
    if(!office&&q.base===0){
      state.offers.push({...local,revision:1});
      decision="inserted";
    } else if(office&&version===q.base){
      Object.assign(office,{address:local.address,rent:local.rent,status:local.status,revision:version+1});
      decision="applied";
    }
    const result=offerBy(q.id);
    state.receipts.unshift({...q,office:version,result:result.revision,proposed:local.rent,accepted:result.rent,decision});
  }
  state.pending=state.pending.filter(q=>!chosen.includes(q));
  for(const node of syncedNodes){
    state.branches[node]=state.offers.filter(o=>o.district===(node==="north"?"N":"S")).map(o=>({...o}));
  }
  log("Обмен с филиалами",branch?nodes[branch]:"Все филиалы");
  render();
  notify(`Обмен завершен. Обработано правок: ${chosen.length}.`);
}
const actionHandlers = {
  logout() { state.role=null; go("login"); },
  print() { window.print(); },
  sync() { syncOffers(); },
  replica() {
    if(state.role!=="admin"&&!agentOffice())return;
    state.replica=structuredClone(state.offers);
    log("Обновлен снимок","Реплика");
    render(); notify("Демонстрационная реплика догнала источник.");
  },
  approve(id) {
    const x=offerBy(id);const p=state.proposals.find(q=>q.offer===id&&q.status==="pending");
    if(!p||!agentOffice())return;
    if(p.base!==x.revision){notify("Версия объекта изменилась. Запросите актуальное предложение.");return;}
    Object.assign(x,{rent:p.rent,terms:p.terms,revision:x.revision+1});
    p.status="approved";log("Принято предложение",id);render();
  },
  reject(id) {
    const p=state.proposals.find(q=>q.offer===id&&q.status==="pending");
    if(p&&agentOffice()){p.status="rejected";log("Отклонено предложение",id);render();}
  },
  send(id) {
    const x=state.notices.find(q=>q.id===id);
    if(agentOffice()&&x&&["pending","failed"].includes(x.status)){
      x.status="accepted";log("Передано уведомление",id);render();
    }
  },
  confirm(id) {
    const x=state.notices.find(q=>q.id===id);
    if(agentOffice()&&x&&["accepted","unknown"].includes(x.status)){
      x.status="delivered";log("Подтверждена доставка",id);render();
    }
  }
};
app.addEventListener("submit",event=>{
  const target=event.target.closest("[data-form]");
  if(!target)return;
  event.preventDefault();
  const data=new FormData(target);
  const handler=formHandlers[target.dataset.form];
  try { handler(Object.fromEntries(data),target.dataset.id,data); }
  catch(error) { target.querySelector(".error").textContent=error.message; }
});
app.addEventListener("click",event=>{
  const button=event.target.closest("[data-action]");
  if(button)actionHandlers[button.dataset.action]?.(button.dataset.id);
});
app.addEventListener("change",event=>{
  if(event.target.id==="node") {
    state.node=event.target.value;
    if(current[0]==="offer")go("offers");else render();
  }
  if(event.target.name==="role"&&event.target.form?.dataset.form==="login"){
    event.target.form.elements.login.value=event.target.value;
  }
});
window.addEventListener("hashchange",render);
render();
