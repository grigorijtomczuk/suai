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
const state = {
  user:null, role:null, node:"office", offers:[], replica:[], branches:{north:[],south:[]},
  requests:[], viewings:[], deals:[], notices:[], accounts:[], audit:[], proposals:[],
  pending:[], receipts:[], selections:[], owners:[], replicaStatus:null, filter:{}, draft:{}
};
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
const money = x => Number(x).toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:2}) + " ₽";
const date = x => x ? x.slice(0,10).split("-").reverse().join(".") + (x.includes("T") ? " " + x.slice(11,16) : "") : "—";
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
  password() {
    return card(`<h2>Смена пароля</h2>`+form("password",
      input("current","Текущий пароль","","password","required autocomplete=current-password")+
      input("password","Новый пароль","","password","required minlength=8 maxlength=128 autocomplete=new-password")+
      input("confirm","Повторите пароль","","password","required minlength=8 maxlength=128 autocomplete=new-password")+
      actions(submit("Сохранить")+action("logout","Выйти"))));
  },
  offers() {
    const filter=state.filter;
    const source=inNode();
    const rows=state.filteredOffers??source;
    const stale=x=>x.status==="available"&&(!x.checked||x.checked<state.freshnessCutoff);
    const stats=`<div class="grid">${[["Объекты",source.length],["Доступны",source.filter(x=>x.status==="available").length],["Локальные правки",state.pending.filter(x=>x.node===state.node).length]].map(([label,n])=>card(`<div class="stat"><strong>${n}</strong><span>${label}</span></div>`)).join("")}</div>`;
    return title("offers","Объекты долгосрочной аренды",writableOffers()?link("offer","＋ Добавить объект",["new"],"button primary"):"")+
      (state.node==="replica"?banner("Реплика чтения. Данные могут отставать от офиса.",true):"")+stats+
      card(form("filter",`<div class="toolbar">${input("q","Адрес",filter.q??"")}${select("district","Район",{"":"Все",...districts},filter.district)}${select("status","Состояние",{"":"Все",available:"Доступно",rented:"Сдано",withdrawn:"Снято"},filter.status)}${select("freshness","Актуальность",{"":"Все",stale:"Требует проверки"},filter.freshness)}${submit("Применить")}</div>`)+
      table(["Объект / адрес","Район","В месяц","Статус","Версия"],rows.map(x=>[
        link("offer",x.id,[x.id],"link")+`<small>${html(x.address)}</small>`,districts[x.district],money(x.rent),badge(x.status)+(stale(x)?"<small>Требует проверки</small>":""),`v${x.revision}`]),"По выбранным условиям объектов нет"));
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
        input("owner","Имя собственника",o.owner,"text",local?"disabled":"maxlength=200"),
        local?"":select("owner_id","Кабинет собственника",{"":"Без привязки",...names(state.owners)},o.owner_id??""),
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
    const x=state.requests.find(r=>r.id===id&&(!tenant||r.tenant_id===state.user.id));
    const enabled=tenant?id==="new":agentOffice()&&x?.status!=="completed";
    if(!x&&(id!=="new"||!enabled))return missing(back);
    const r=x??{district:"N",rooms:1,status:"open",received:new Date().toLocaleString("sv-SE",{timeZone:"Europe/Moscow"}).replace(" ","T").slice(0,16),name:tenant?state.user.name:"",phone:""};
    const direct=x?link("selection","Подобрать жилье",[id],"button primary")+link("viewing","Назначить показ",["new",id])+link("deal","Открыть сделку",[id]):"";
    return title("request",x?`${x.id} · ${statuses[x.status]}`:"Новое обращение",link(back,"← К списку"))+
      card(form("request",`<fieldset ${enabled?"":"disabled"}>${fields(input("name","Наниматель",r.name,"text","required "+(tenant?"readonly":"")),
        input("phone","Телефон",r.phone,"tel","required"),select("district","Район",districts,r.district),
        input("max","Бюджет, ₽/мес.",r.max,"number","required min=1"),input("rooms","Минимум комнат",r.rooms,"number","required min=0"),
        tenant?"":input("received","Время поступления",r.received,"datetime-local","required"),
        tenant||!x?"":select("status","Состояние",{open:"Открыта",closed:"Закрыта",...(r.status==="completed"?{completed:"Завершена"}:{})},r.status),
        area("note","Пожелания",r.note))}<input type="hidden" name="version" value="${r.revision??0}"></fieldset>`+(enabled?actions(submit(tenant?"Отправить заявку":"Сохранить")+link(back,"Отмена")):""),id),"Параметры запроса")+
      (x&&agentOffice()&&x.status==="open"?card(actions(direct),"Действия по заявке"):"")+
      (x&&agentOffice()?card(table(["Сохранена","Выбранные объекты"],state.selections.filter(q=>q.id===id).map(q=>[
        date(q.time),q.offers.map(code=>link("offer",code,[code],"link")).join(", ")||"Вариантов нет"])),"Подборки"):"");
  },
  selection(id) {
    const r=requestBy(id);
    if(!r||!agentOffice()||r.status!=="open")return missing("requests");
    const criteria=state.draft[id]??r;
    const matches=state.searchResults?.[id]??available().filter(o=>o.district===criteria.district&&o.rent<=criteria.max&&o.rooms>=criteria.rooms);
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
        area("note","Примечание, результат или причина отмены",v.note))}<input type="hidden" name="version" value="${v.revision??0}"></fieldset>`+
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
        area("reason","Условия или причина отказа",d.reason))}<input type="hidden" name="version" value="${d.revision??0}"></fieldset>`+actions(
          (r.status==="open"?submit("Сохранить стадию"):"")+(x?link("document","Проект документа",[id]):"")+link("request","К заявке",[id])),id),"Регистрация результата сделки");
  },
  document(id,kind="lease") {
    const r=requestBy(id),d=state.deals.find(x=>x.request===id);
    if(!r||!d||!agentOffice())return missing("requests");
    const offer=offerBy(d.offer);
    const missingFields=kind==="lease"?[
      [offer?.owner,"собственник"],[r.name,"наниматель"],[offer?.address,"адрес объекта"],
      [d.from,"начало аренды"],[d.to,"окончание аренды"],[d.rent>0,"стоимость"],
      [d.from&&d.to&&d.from<d.to,"корректный срок аренды"]
    ].filter(([value])=>!value).map(([,label])=>label):[];
    return title("document","Предпросмотр по данным сделки",link("deal","← К сделке",[id]))+
      card(form("document",`<div class="toolbar">${select("kind","Шаблон",{lease:"Договор найма",memo:"Карточка сделки"},kind)}${submit("Обновить предпросмотр")}</div>`,id))+
      card(summary([["Состояние",badge(d.status)],["Номер",html(d.number||"Заполняется при регистрации")],
        ["Собственник",html(offerBy(d.offer)?.owner)],["Наниматель",html(r.name)],["Объект",html(offerBy(d.offer)?.address)],
        ["Срок",`${date(d.from)} — ${date(d.to)}`],["Стоимость",d.rent?money(d.rent):"—"]])+(missingFields.length?banner("Не заполнены или некорректны поля: "+missingFields.join(", ")+".",true):actions(action("print","Печать / PDF"))),(kind==="memo"?"Карточка сделки":"Проект договора найма"));
  },
  reports() {
    const f=state.report??{from:"2026-12-01",to:"2026-12-31",group:"total"};
    const r=state.reportResult;
    return title("reports","Показатели работы агентства")+
      card(form("report",`<div class="toolbar">${input("from","Период с",f.from,"date","required")}${input("to","По",f.to,"date","required")}
      ${select("group","Детализация",{total:"Агентство",agent:"По агентам"},f.group)}${submit("Сформировать")}</div>`))+
      (!r?banner("Укажите отчетный период и сформируйте отчет."):`<div class="grid">${[
        ["Заявки",r.requests],["Договоры",r.contracts],["Комиссия",money(r.fee)],
        ["До регистрации, мин",r.duration==null?"—":r.duration.toLocaleString("ru-RU",{maximumFractionDigits:1})],
        ["Длительность подбора, мин",r.selectionDuration==null?"Нет сохраненных подборок с временем начала":r.selectionDuration.toLocaleString("ru-RU",{maximumFractionDigits:1})]
      ].map(([label,n])=>card(`<div class="stat"><strong>${n}</strong><span>${label}</span></div>`)).join("")}</div>`)+
      (r&&f.group==="agent"?card(table(["Агент","Заявки","Договоры","Комиссия"],r.byAgent.map(a=>[html(a.name),a.requests,a.contracts,money(a.fee)])),"Детализация по агентам"):"");
  },
  accounts(id) {
    const a=state.accounts.find(x=>x.id===id);
    const imported=state.importResult;
    return title("accounts","Роли и состояние доступа",link("accounts","＋ Добавить",["new"],"button primary"))+
      card(table(["Пользователь","Логин","Роль","Статус"],state.accounts.map(x=>[link("accounts",x.name,[x.id],"link"),html(x.id),roles[x.role],badge(x.status)])))+
      (id?card(form("account",fields(input("name","Имя",a?.name,"text","required"),input("login","Логин",a?.id,"text","required "+(a?"readonly":"")),
        input("password",a?"Новый пароль (необязательно)":"Пароль","","password",a?"minlength=8 maxlength=128 autocomplete=new-password":"required minlength=8 maxlength=128 autocomplete=new-password"),
        select("role","Роль",roles,a?.role),select("status","Состояние",{active:"Действует",blocked:"Заблокирована"},a?.status))+
        actions(submit("Сохранить")+link("accounts","Отмена")),id),a?"Изменение записи":"Новая учетная запись"):"")+
      card(form("import",`<label class="field"><span>Таблица TSV</span><input name="file" type="file" accept=".tsv,text/tab-separated-values" required></label>
        ${actions(submit("Проверить строки"))}`)+
        (imported?banner(`${imported.committed?"Импорт завершен":"Проверка"}: принято ${imported.accepted}, отклонено ${imported.rejected}.`)+
          table(["Строка","Результат"],imported.results.map(r=>[r.line,html(r.ok?"Принята":r.reason)]))+
          (!imported.committed&&imported.accepted?action("commit-import","Импортировать принятые строки"):""):""),"Первичный импорт");
  },
  audit() {
    const f=state.auditFilter??{};
    const results={ok:"Успех",denied:"Отказ",failed:"Ошибка"};
    const types=Object.fromEntries([...new Set(state.audit.map(x=>x.action))].map(x=>[x,x]));
    const rows=state.audit.filter(x=>(!f.from||x.time.slice(0,10)>=f.from)&&(!f.to||x.time.slice(0,10)<=f.to)&&
      (!f.event||x.action===f.event)&&(!f.result||x.result===f.result));
    const backup=state.audit.find(x=>x.action==="Резервное копирование"&&x.result==="ok");
    return title("audit","Регистрация действий сотрудников и операций обмена")+
      banner("Последняя успешная резервная копия: "+(backup?html(backup.time.replace("T"," "))+" МСК":"пока отсутствует"))+
      card(form("audit",`<div class="toolbar">${input("from","Период с",f.from,"date")}${input("to","По",f.to,"date")}
        ${select("event","Тип",{"":"Все",...types},f.event)}${select("result","Результат",{"":"Все",...results},f.result)}
        ${submit("Применить")}</div>`)+table(["Время","Инициатор","Действие","Объект","Результат"],
        rows.map(x=>[html(x.time.replace("T"," ")),html(x.actor),html(x.action),html(x.target),results[x.result]])),"Аудит");
  },
  sync() {
    const canRun=state.role==="admin"||(state.role==="agent"&&state.node!=="replica");
    const branch=state.branches[state.node]?state.node:null;
    const queue=state.pending.filter(x=>!branch||x.node===branch);
    const receipts=state.receipts.filter(x=>!branch||x.node===branch);
    return title("sync","Версии предложений и состояние реплики")+
      `<div class="grid">${card(summary([["Источник",nodes.office],["Реплика",nodes.replica],["Контроль N-101",`v${state.replicaStatus.office} → v${state.replicaStatus.replica}`]])+(canRun&&!branch?actions(action("replica","Обновить снимок реплики")):""),"Реплика чтения")}
      ${card(summary([["Фрагмент",branch?nodes[branch]:"Северный и Южный"],["В очереди",queue.length]])+(canRun?actions(action("sync","Выполнить обмен","","primary")):""),"Слияние предложений")}</div>`+
      card(table(["Филиал","Предложение","Базовая версия","Местная цена","Цена офиса"],queue.map(q=>[nodes[q.node],html(q.id),q.base,q.localRent==null?"—":money(q.localRent),q.officeRent==null?"—":money(q.officeRent)]),"Очередь пуста"),"Ожидают обмена")+
      card(table(["Предложение","Версии: база / офис / итог","Филиал / итог","Решение"],receipts.map(q=>[html(q.id),`${q.base} / ${q.office} / ${q.result}`,`${money(q.proposed)} / ${money(q.accepted)}`,badge(q.decision)]),"Решений пока нет"),"Журнал решений");
  },
  owner(id) {
    const owned=state.offers.filter(x=>x.owner_id===state.user.id);
    const o=owned.find(x=>x.id===id);
    return title("owner","Объявления по вашим объектам")+
      `<div class="grid">${owned.map(x=>card(`<div class="mobile-card"><strong>${html(x.address)}</strong><span>${money(x.rent)} / мес.</span><div>${badge(x.status)}</div>
       ${link("owner","Предложить изменение",[x.id])}${state.proposals.find(q=>q.offer===x.id)?`<small>${{pending:"На проверке у агента",approved:"Изменение принято",rejected:"Изменение отклонено"}[state.proposals.find(q=>q.offer===x.id).status]}</small>`:""}</div>`)).join("")}</div>`+
      (o?card(form("proposal",fields(input("rent","Новая стоимость, ₽",o.rent,"number","required min=1"),area("terms","Условия аренды",o.terms))+
        actions(submit("Отправить агенту")+link("owner","Отмена")),id),"Предложение изменений"):"");
  },
  tenant() {
    const own=state.requests.filter(x=>x.tenant_id===state.user.id);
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
  if(state.passwordChangeRequired||state.role&&name==="password"){app.innerHTML=views.password();return;}
  if(!state.role || name==="login") { app.innerHTML=views.login(); return; }
  const restricted = state.node !== "office";
  const allowed = restricted ? ["offers","offer","sync"] : access[state.role];
  const visible = restricted ? menu[state.role].filter(key=>allowed.includes(key)) : menu[state.role];
  if(!allowed.includes(name)) { go(visible[0]); return; }
  const nodeChoice=state.role==="agent"?nodes:state.role==="manager"?{office:nodes.office,replica:nodes.replica}:{office:nodes.office};
  const nav=visible.map(key=>`<a href="${route(key)}" ${key===name?'aria-current="page"':""}>${screens[key][1]}</a>`).join("");
  app.innerHTML=`<div class="layout"><aside class="sidebar">${brand}<nav aria-label="Разделы">${nav}</nav><div class="footer"><strong>${html(state.user.name)}</strong>${roles[state.role]}</div></aside>
    <div class="workspace"><header class="topbar"><small>Локальная база данных</small><div class="inline">${Object.keys(nodeChoice).length>1?
    `<select id="node" aria-label="Узел данных">${Object.entries(nodeChoice).map(([k,v])=>`<option value="${k}" ${k===state.node?"selected":""}>${v}</option>`).join("")}</select>`:
    `<small>${roles[state.role]}</small>`}${link("password","Сменить пароль")}${action("logout","Выйти")}</div></header><main>${views[name](...args)}</main></div></div>`;
  document.title=`${screens[name][1]} — Квартал`;
  window.scrollTo(0,0);
}


async function api(url,body) {
  const response=await fetch(url,body===undefined?{}:{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)
  });
  const result=await response.json();
  if(!response.ok){
    if(response.status===401&&(state.user||state.passwordChangeRequired)){clearSession();go("login");}
    throw new Error(result.error??"Не удалось выполнить запрос.");
  }
  if(url.startsWith("/api/")&&!["/api/logout","/api/health"].includes(url))scheduleSession();
  return result;
}
let sessionWarning, sessionEnd;
function scheduleSession(){
  if(typeof setTimeout==="undefined")return;
  clearTimeout(sessionWarning);
  clearTimeout(sessionEnd);
  sessionWarning=setTimeout(async ()=>{
    if(window.confirm("До окончания сеанса две минуты. Продолжить работу?")){
      try { await api("/api/session",{}); } catch(error) { notify(error.message); }
    }
  },28*60000);
  sessionEnd=setTimeout(()=>{clearSession();go("login");},30*60000);
}
function clearSession(){
  clearTimeout(sessionWarning);
  clearTimeout(sessionEnd);
  state.user=null;state.role=null;state.passwordChangeRequired=false;state.importResult=null;
}
function apply(next) {
  Object.assign(state,next,{passwordChangeRequired:false,role:next.user.role,filter:{},filteredOffers:null,searchResults:{},draft:{}});
}
async function load(node=state.node) {
  apply(await api("/api/state?node="+encodeURIComponent(node)));
}
async function command(kind,id="",data={}) {
  const result=await api("/api/commands",{kind,id,node:state.node,data});
  apply(result.state);
  notify(result.message);
}
const destinations={offer:"offers",request:"requests",viewing:"viewings",account:"accounts",proposal:"owner"};
const localForms={
  async login(data) {
    const next=await api("/api/login",{login:data.login,password:data.password});
    if(next.passwordChangeRequired){state.passwordChangeRequired=true;go("password");return;}
    apply(next);
    Object.assign(state,{filter:{},draft:{},report:null,reportResult:null});
    go(menu[state.role][0]);
  },
  async import(data){
    if(!(data.file instanceof File)||data.file.size>18000)throw new Error("Выберите TSV до 18 КБ.");
    const file=await data.file.text();
    state.importResult={...await api("/api/import",{file}),file};
    render();
  },
  async password(data){
    apply(await api("/api/password",data));
    go(menu[state.role][0]);
  },
  audit(data){
    if(data.from&&data.to&&data.from>data.to)throw new Error("Конец периода раньше начала.");
    state.auditFilter=data;render();
  },
  async filter(data){
    const params=new URLSearchParams({...data,node:state.node});
    const result=await api("/api/offers?"+params);
    state.filter=data;
    state.filteredOffers=result.offers;
    render();
  },
  async criteria(data,id){
    const params=new URLSearchParams({...data,node:"office",status:"available",selection:id});
    const result=await api("/api/offers?"+params);
    state.draft[id]={...data,max:Number(data.max),rooms:Number(data.rooms)};
    state.searchResults[id]=result.offers;
    render();
  },
  document(data,id){go("document",id,data.kind);},
  async report(data) {
    const params=new URLSearchParams({from:data.from,to:data.to});
    const result=await api("/api/report?"+params);
    state.report=data;state.reportResult=result;render();
  }
};
let busy=false;
async function handle(work,onError) {
  if(busy)return;
  busy=true;
  try { await work(); }
  catch(error) {
    const message=error instanceof TypeError?"Сервер недоступен. Проверьте запуск приложения.":error.message;
    onError(message);
  }
  finally { busy=false; }
}
app.addEventListener("submit",event=>{
  const target=event.target.closest("[data-form]");
  if(!target)return;
  event.preventDefault();
  const data=new FormData(target), fields=Object.fromEntries(data);
  const {form:kind,id}=target.dataset;
  const error=target.querySelector(".error");
  error.textContent="";
  handle(async()=>{
    if(Object.hasOwn(localForms,kind)){await localForms[kind](fields,id);return;}
    if(kind==="selection"){
      await command(kind,id,{...(state.draft[id]??{}),offers:data.getAll("offer")});
      go("request",id);
      return;
    }
    await command(kind,id,fields);
    if(kind==="request"&&state.role==="tenant")go("tenant");
    else if(destinations[kind])go(destinations[kind]);else render();
  },message=>{if(error.isConnected)error.textContent=message;else notify(message);});
});
app.addEventListener("click",event=>{
  const button=event.target.closest("[data-action]");
  if(!button)return;
  const {action:kind,id}=button.dataset;
  if(kind==="print"){window.print();return;}
  handle(async()=>{
    if(kind==="commit-import"&&state.importResult?.file){
      const imported=await api("/api/import",{file:state.importResult.file,commit:true});
      await load();
      state.importResult={...imported,committed:true};
      render();
    }else if(kind==="logout"){
      await api("/api/logout",{});
      clearSession();go("login");
    }else{
      await command(kind,id);
      render();
    }
  },notify);
});
app.addEventListener("change",event=>{
  if(event.target.id==="node"){
    const node=event.target.value;
    handle(async()=>{
      await load(node);
      state.filter={};
      if(current[0]==="offer")go("offers");else render();
    },message=>{event.target.value=state.node;notify(message);});
  }
  if(event.target.name==="role"&&event.target.form?.dataset.form==="login"){
    event.target.form.elements.login.value=event.target.value;
  }
});
window.addEventListener("hashchange",render);
(async()=>{
  try{
    await load("office");
    if(!location.hash||location.hash==="#login")go(menu[state.role][0]);else render();
  } catch {
    render();
  }
})();
