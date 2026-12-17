import {passwordRecord, acceptsPassword} from "./credentials.mjs";

export const roles=["agent","manager","admin","owner","tenant"];
export const nodeNames={office:"Офис", north:"Северный филиал", south:"Южный филиал", replica:"Реплика чтения"};
const districts=["N","S"];
const offerStates=["available","rented","withdrawn"];
const timestamp=()=>new Date().toLocaleString("sv-SE",{timeZone:"Europe/Moscow"}).replace(" ","T").slice(0,16);
export class Problem extends Error {
  constructor(status,message){super(message);this.status=status;}
}
function requireValue(condition,message,status=422){
  if(!condition)throw new Problem(status,message);
}
function text(value,label,max=255,required=false){
  const result=typeof value==="string"?value.trim():"";
  requireValue((!required||result.length>0)&&result.length<=max,`Проверьте поле «${label}».`);
  return result;
}
function number(value,label,min=0,max=100000000,integer=true){
  const result=Number(value);
  requireValue((typeof value==="number"||typeof value==="string"&&value.trim()!=="")&&Number.isFinite(result)&&result>=min&&result<=max&&(!integer||Number.isInteger(result)),`Проверьте поле «${label}».`);
  return result;
}
function choice(value,list,label){
  requireValue(list.includes(value),`Выберите допустимое значение поля «${label}».`);
  return value;
}
export function dateValue(value,label,includeTime=false){
  const date=text(value,label,16,true);
  const pattern=includeTime?/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/:/^\d{4}-\d{2}-\d{2}$/;
  const parsed=new Date(date+(includeTime?":00Z":"T00:00:00Z"));
  requireValue(pattern.test(date)&&!Number.isNaN(parsed.getTime())&&parsed.toISOString().slice(0,date.length)===date,`Проверьте поле «${label}».`);
  return date;
}
function lookup(rows,id){return rows.find(x=>x.id===id);}
function existing(rows,id,label){
  const row=lookup(rows,id);
  requireValue(row,`${label} не найден.`,404);
  return row;
}
function nextId(rows,prefix,start){
  return prefix+String(Math.max(start-1,...rows.map(x=>Number(x.id.slice(prefix.length))))+1).padStart(3,"0");
}
function audit(state,actor,action,target){
  state.audit.unshift({time:new Date().toLocaleString("ru-RU",{timeZone:"Europe/Moscow"}),actor:actor.name,action,target});
}
export function allowedNode(user,node){
  return node==="office"||(user.role==="agent"&&Object.hasOwn(nodeNames,node))||(user.role==="manager"&&node==="replica");
}
export function signIn(repository,login,password){
  const id=text(login,"Логин",64,true);
  const account=repository.account(id);
  if(!acceptsPassword(account,password)||account.status!=="active")throw new Problem(401,"Неверный логин или пароль.");
  const user={id:account.id,name:account.name,role:account.role};
  repository.change(state=>audit(state,user,"Вход в систему",user.id));
  return user;
}
const officeAgent=(user,node)=>user.role==="agent"&&node==="office";
const canSync=(user,node)=>user.role==="admin"&&node==="office"||user.role==="agent"&&node!=="replica";
const publicAccount=({id,name,role,status})=>({id,name,role,status});
export function project(state,user,node){
  const out={user,node,offers:[],replica:[],branches:{north:[],south:[]},requests:[],viewings:[],deals:[],
    notices:[],accounts:[],audit:[],proposals:[],pending:[],receipts:[],selections:[],owners:[],replicaStatus:null};
  const branch=state.branches[node];
  if(user.role==="owner"){
    out.offers=state.offers.filter(x=>x.owner_id===user.id);
    out.proposals=state.proposals.filter(x=>out.offers.some(o=>o.id===x.offer));
  } else if(user.role==="tenant"){
    out.requests=state.requests.filter(x=>x.tenant_id===user.id);
    out.viewings=state.viewings.filter(x=>out.requests.some(r=>r.id===x.request));
  } else {
    if(user.role!=="admin"){
      if(branch)out.branches[node]=branch;
      else if(node==="replica")out.replica=state.replica;
      else out.offers=state.offers;
    }
    out.replicaStatus={
      office:lookup(state.offers,"N-101")?.revision??0,
      replica:lookup(state.replica,"N-101")?.revision??0
    };
    out.pending=state.pending.filter(x=>!branch||x.node===node).map(x=>({...x,
      localRent:lookup(state.branches[x.node],x.id)?.rent??null,officeRent:lookup(state.offers,x.id)?.rent??null}));
    out.receipts=state.receipts.filter(x=>!branch||x.node===node);
    if(officeAgent(user,node)){
      out.requests=state.requests;out.viewings=state.viewings;out.deals=state.deals;
      out.selections=state.selections;out.proposals=state.proposals;out.notices=state.notices;
      out.owners=state.accounts.filter(x=>x.role==="owner").map(publicAccount);
    }
    if(user.role==="admin"){
      out.accounts=state.accounts.map(publicAccount);
      out.audit=state.audit;
    }
  }
  return out;
}
const commands = {
  offer(state,user,node,id,data) {
    requireValue(user.role==="agent"&&node!=="replica","На этом узле доступно только чтение.",403);
    const branch=state.branches[node], source=branch??state.offers;
    const current=id==="new"?null:existing(source,id,"Объект");
    if(current)requireValue(current.revision===number(data.version,"Версия",0),"Версия изменилась. Обновите карточку.",409);
    const district=current?.district??(branch?(node==="north"?"N":"S"):choice(data.district,districts,"Район"));
    // An unsynchronized proposal remains within its fragment and retains its base revision.
    const all=[...state.offers,...state.branches.north,...state.branches.south].filter(o=>o.district===district);
    const row={...current,id:current?.id??nextId(all,district+"-",district==="N"?101:201),district,
      address:text(data.address,"Адрес",120,true),rent:number(data.rent,"Аренда",1),
      status:choice(data.status,offerStates,"Доступность"),
      revision:branch?current?.revision??0:(current?.revision??0)+1};
    if(!branch){
      const ownerId=text(data.owner_id,"Кабинет собственника",64);
      const owner=ownerId?existing(state.accounts,ownerId,"Собственник"):null;
      requireValue(!owner||owner.role==="owner","Выберите учетную запись собственника.");
      Object.assign(row,{owner:owner?.name??text(data.owner,"Собственник",200,true),owner_id:owner?.id??null,
        rooms:number(data.rooms,"Комнат",0,30),area:number(data.area,"Площадь",1,10000,false),
        checked:data.checked?dateValue(data.checked,"Проверено"):"",terms:text(data.terms,"Условия",1500)});
    }
    if(current)Object.assign(current,row);else source.push(row);
    if(branch&&!state.pending.some(q=>q.node===node&&q.id===row.id))state.pending.push({node,id:row.id,base:row.revision});
    audit(state,user,branch?"Локальная правка":"Сохранен объект",row.id);
    return branch?"Правка поставлена в очередь обмена.":"Карточка сохранена.";
  },
  request(state,user,node,id,data) {
    const tenant=user.role==="tenant";
    requireValue(officeAgent(user,node)||tenant&&id==="new","Изменение заявки недоступно.",403);
    const current=id==="new"?null:existing(state.requests,id,"Запрос");
    const time=timestamp();
    const status=current?.status==="completed"?"completed":tenant||!data.status?"open":choice(data.status,["open","closed"],"Состояние");
    const row={...current,id:current?.id??nextId(state.requests,"З-",24),
      name:tenant?user.name:text(data.name,"Наниматель",200,true),phone:text(data.phone,"Телефон",32,true),
      tenant_id:tenant?user.id:current?.tenant_id??null,agent_id:tenant?null:user.id,district:choice(data.district,districts,"Район"),
      max:number(data.max,"Бюджет",1),rooms:number(data.rooms,"Минимум комнат",0,30),
      status,received:tenant?time:dateValue(data.received,"Время поступления",true),
      registered:current?.registered??time,note:text(data.note,"Пожелания",1500)};
    requireValue(row.received<=row.registered,"Время поступления должно быть не позднее регистрации.");
    if(current)Object.assign(current,row);else state.requests.push(row);
    audit(state,user,"Сохранена заявка",row.id);
    return tenant?"Заявка отправлена агенту.":"Заявка сохранена.";
  },
  selection(state,user,node,id,data) {
    requireValue(officeAgent(user,node),"Подбор доступен агенту в офисе.",403);
    const request=existing(state.requests,id,"Запрос");
    requireValue(request.status==="open","Для подбора требуется открытая заявка.");
    const criteria={district:choice(data.district??request.district,districts,"Район"),
      max:number(data.max??request.max,"Бюджет",1),rooms:number(data.rooms??request.rooms,"Комнат",0,30)};
    requireValue(Array.isArray(data.offers)&&data.offers.length<=100,"Выберите до 100 объектов.");
    const picked=[...new Set(data.offers)];
    for(const id of picked){
      const o=lookup(state.offers,id);
      requireValue(o?.status==="available"&&o.district===criteria.district&&o.rent<=criteria.max&&o.rooms>=criteria.rooms,"Подбор изменился. Обновите список.",409);
    }
    state.selections.push({id,offers:picked,criteria,time:timestamp()});
    audit(state,user,"Сохранена подборка",id);
    return picked.length?`В подборке объектов: ${picked.length}.`:"Сохранен результат без подходящих вариантов.";
  },
  viewing(state,user,node,id,data) {
    requireValue(officeAgent(user,node),"Оформление показа доступно в офисе.",403);
    const old=id==="new"?null:existing(state.viewings,id,"Показ");
    requireValue(!old||old.agent_id===user.id,"Изменять показ может ответственный агент.",403);
    const request=existing(state.requests,data.request,"Запрос");
    const offer=existing(state.offers,data.offer,"Объект");
    const start=dateValue(data.start,"Начало",true),end=dateValue(data.end,"Окончание",true);
    requireValue(start<end,"Окончание должно быть позже начала.");
    const status=choice(data.status,["agreed","done","canceled"],"Состояние");
    const note=text(data.note,"Примечание",1500);
    if(status==="agreed"){
      requireValue(request.status==="open"&&offer.status==="available","Для согласования нужны открытая заявка и доступный объект.",409);
      requireValue(!state.viewings.some(x=>x.id!==id&&x.agent_id===user.id&&x.status==="agreed"&&x.start<end&&x.end>start),
        "В это время у агента уже есть согласованный показ.",409);
    } else requireValue(old&&note,"Укажите результат или причину отмены для существующего показа.");
    const row={id:old?.id??nextId(state.viewings,"П-",19),request:request.id,offer:offer.id,
      agent_id:user.id,start,end,place:text(data.place,"Место встречи",200,true),status,note};
    const kind=!old?"Согласование":status==="canceled"&&old.status!=="canceled"?"Отмена":
      status==="agreed"&&(old.status!=="agreed"||old.start!==start||old.end!==end||old.place!==row.place||old.offer!==row.offer||old.request!==row.request)?"Перенос":null;
    if(old)Object.assign(old,row);else state.viewings.push(row);
    if(kind)state.notices.push({id:nextId(state.notices,"С-",19),viewing:row.id,kind,status:"pending"});
    audit(state,user,"Сохранен показ",row.id);
    return "Показ сохранен.";
  },
  deal(state,user,node,id,data) {
    requireValue(officeAgent(user,node),"Регистрация сделки доступна в офисе.",403);
    const request=existing(state.requests,id,"Запрос");
    requireValue(request.status==="open","Выберите открытую заявку.",409);
    const offer=existing(state.offers,data.offer,"Объект");
    const status=choice(data.status,["negotiation","refused","signed"],"Стадия");
    const signed=status==="signed";
    const value={request:id,offer:offer.id,agent_id:user.id,status,rent:data.rent===""&&!signed?0:number(data.rent,"Аренда",signed?1:0),
      fee:data.fee===""&&!signed?0:number(data.fee,"Комиссия"),
      number:text(data.number,"Номер договора",64,signed),reason:text(data.reason,"Условия или причина",1500,status==="refused")};
    for(const [key,label] of [["signed","Дата заключения"],["from","Начало аренды"],["to","Окончание аренды"]]){
      value[key]=signed||data[key]?dateValue(data[key],label):"";
    }
    if(signed){
      requireValue(value.from<value.to,"Проверьте срок аренды.");
      requireValue(!state.deals.some(x=>x.request!==id&&x.status==="signed"&&x.number===value.number),"Номер договора уже зарегистрирован.",409);
      requireValue(offer.status==="available","Объект больше не доступен для аренды.",409);
      requireValue(!state.deals.some(x=>x.offer===offer.id&&x.status==="signed"&&x.from<value.to&&x.to>value.from),"Срок пересекается с действующим договором.",409);
      request.status="completed";offer.status="rented";offer.revision++;
    }
    const old=state.deals.find(q=>q.request===id);
    if(old)Object.assign(old,value);else state.deals.push(value);
    audit(state,user,"Сохранена сделка",id);
    return signed?"Договор зарегистрирован, заявка завершена, объект сдан.":"Стадия сохранена.";
  },
  account(state,user,_node,id,data) {
    requireValue(user.role==="admin","Управление учетными записями доступно администратору.",403);
    const old=id==="new"?null:existing(state.accounts,id,"Пользователь");
    const login=text(data.login,"Логин",64,true).toLowerCase();
    requireValue(/^[a-z0-9._-]+$/.test(login),"Укажите логин латиницей без пробелов.");
    requireValue(!old||login===old.id,"Логин существующей записи изменить нельзя.");
    requireValue(old||!lookup(state.accounts,login),"Логин уже занят.",409);
    const value={id:login,name:text(data.name,"Имя",200,true),role:choice(data.role,roles,"Роль"),
      status:choice(data.status,["active","blocked"],"Состояние")};
    requireValue(login!==user.id||value.role==="admin"&&value.status==="active","Текущий администратор должен сохранить доступ.");
    const password=typeof data.password==="string"?data.password:"";
    if(password||!old){
      requireValue(password.length>=8&&password.length<=128,"Для новой записи или смены пароля требуется от 8 до 128 символов.");
      Object.assign(value,passwordRecord(password));
    }
    if(old)Object.assign(old,value);else state.accounts.push(value);
    audit(state,user,"Изменена учетная запись",login);
    return "Учетная запись сохранена.";
  },
  proposal(state,user,_node,id,data) {
    const x=lookup(state.offers,id);
    requireValue(user.role==="owner"&&x?.owner_id===user.id,"Доступны только свои объекты.",403);
    const value={offer:id,base:x.revision,rent:number(data.rent,"Стоимость",1),terms:text(data.terms,"Условия",1500),status:"pending"};
    const old=state.proposals.find(q=>q.offer===id);
    if(old)Object.assign(old,value);else state.proposals.push(value);
    audit(state,user,"Передано предложение собственника",id);
    return "Предложение передано агенту.";
  },
  approve(state,user,node,id){return review(state,user,node,id,true);},
  reject(state,user,node,id){return review(state,user,node,id,false);},
  send(state,user,node,id){return noticeTransition(state,user,node,id,["pending","failed"],"accepted");},
  confirm(state,user,node,id){return noticeTransition(state,user,node,id,["accepted","unknown"],"delivered");},
  sync(state,user,node) {
    requireValue(canSync(user,node),"Обмен недоступен на текущем узле.",403);
    const branch=state.branches[node]?node:null;
    const chosen=state.pending.filter(q=>!branch||q.node===branch);
    for(const q of chosen){
      const local=existing(state.branches[q.node],q.id,"Предложение филиала");
      const office=lookup(state.offers,q.id);
      const version=office?.revision??0;
      let decision="office_wins";
      if(!office&&q.base===0){
        state.offers.push({...local,revision:1});
        decision="inserted";
      } else if(office&&version===q.base){
        Object.assign(office,{address:local.address,rent:local.rent,status:local.status,revision:version+1});
        decision="applied";
      }
      const result=existing(state.offers,q.id,"Предложение офиса");
      state.receipts.unshift({...q,office:version,result:result.revision,proposed:local.rent,accepted:result.rent,decision});
    }
    state.pending=state.pending.filter(q=>!chosen.includes(q));
    for(const n of branch?[branch]:["north","south"]){
      state.branches[n]=state.offers.filter(o=>o.district===(n==="north"?"N":"S")).map(o=>({...o}));
    }
    audit(state,user,"Обмен с филиалами",branch?nodeNames[branch]:"Все филиалы");
    return `Обмен завершен. Обработано правок: ${chosen.length}.`;
  },
  replica(state,user,node) {
    requireValue(node==="office"&&["agent","admin"].includes(user.role),"Обновление снимка доступно в офисе.",403);
    state.replica=structuredClone(state.offers);
    audit(state,user,"Обновлен снимок","Реплика");
    return "Снимок реплики обновлен.";
  }
};
function review(state,user,node,id,approve){
  requireValue(officeAgent(user,node),"Проверка доступна агенту в офисе.",403);
  const p=state.proposals.find(x=>x.offer===id&&x.status==="pending");
  requireValue(p,"Запрос уже рассмотрен или отсутствует.",409);
  const row=existing(state.offers,id,"Объект");
  if(approve){
    requireValue(p.base===row.revision,"Версия объекта изменилась. Запросите актуальное предложение.",409);
    Object.assign(row,{rent:p.rent,terms:p.terms,revision:row.revision+1});
  }
  p.status=approve?"approved":"rejected";
  audit(state,user,approve?"Принято предложение":"Отклонено предложение",id);
  return approve?"Изменение принято.":"Изменение отклонено.";
}
function noticeTransition(state,user,node,id,from,to){
  requireValue(officeAgent(user,node),"Уведомления доступны агенту в офисе.",403);
  const n=existing(state.notices,id,"Уведомление");
  requireValue(from.includes(n.status),"Этот переход состояния недоступен.",409);
  n.status=to;
  audit(state,user,to==="accepted"?"Принято сервисом (учебный режим)":"Доставка подтверждена (учебный режим)",id);
  return to==="accepted"?"Учебный сервис принял сообщение.":"Отмечена учебная доставка.";
}
export function execute(repository,user,node,kind,id,data){
  requireValue(allowedNode(user,node),"Узел недоступен.",403);
  requireValue(Object.hasOwn(commands,kind),"Действие не найдено.",404);
  requireValue(data&&typeof data==="object"&&!Array.isArray(data),"Некорректные данные формы.");
  return repository.change(state=>commands[kind](state,user,node,text(id,"Идентификатор",64),data));
}
