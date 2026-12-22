import {createServer} from "node:http";
import {randomBytes} from "node:crypto";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {deliveryClient} from "./delivery.mjs";
import {openRepository, databaseConfig} from "./repository.mjs";
import {Problem, allowedNode, dateValue, execute, project, signIn, changePassword, freshnessCutoff, timestamp, inspectImport} from "./service.mjs";

const filenames = {"/":["index.html","text/html"],"/index.html":["index.html","text/html"],
  "/style.css":["style.css","text/css"],"/app.js":["app.js","text/javascript"]};
const assets=Object.fromEntries(Object.entries(filenames).map(([url,[file,type]])=>
  [url,{body:readFileSync(new URL("../public/"+file,import.meta.url)),type:type+"; charset=utf-8"}]));
const sessionAge=30*60*1000;
const sessionCookie=token=>token?
  `kvartal_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=1800`:
  "kvartal_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0";
const readToken=req=>req.headers.cookie?.match(/(?:^|; *)kvartal_session=([\da-f]{64})(?:;|$)/)?.[1];
function respond(res,status,value,headers={}){
  res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",...headers});
  res.end(JSON.stringify(value));
}
async function readJson(req){
  if(req.headers["content-type"]?.split(";")[0]!=="application/json")throw new Problem(415,"Ожидался JSON.");
  const parts=[];
  let size=0;
  for await(const part of req){
    size+=part.length;
    if(size>24000)throw new Problem(413,"Данные формы превышают допустимый объем.");
    parts.push(part);
  }
  try{
    const parsed=JSON.parse(Buffer.concat(parts).toString("utf8"));
    if(parsed===null||typeof parsed!=="object"||Array.isArray(parsed))throw new Error();
    return parsed;
  }catch{throw new Problem(400,"Некорректный JSON.");}
}

export async function createApp(config=databaseConfig(),{replica,deliveryUrl=process.env.DELIVERY_URL??"http://127.0.0.1:8080"}={}){
  const repository=await openRepository(config,replica);
  const provider=deliveryClient(deliveryUrl,config.database);
  const loginAttempts=new Map();
  const sessions=new Map();
  async function userFor(req,allowReset=false){
    const token=readToken(req);
    const session=sessions.get(token);
    if(!session||session.expires<=Date.now()){
      if(token)sessions.delete(token);
      throw new Problem(401,"Войдите в систему.");
    }
    const a=await repository.account(session.id);
    if(a?.status!=="active" || a.hash!==session.hash){
      sessions.delete(token);
      throw new Problem(401,"Доступ изменен. Войдите заново.");
    }
    if(a.must_change&&!allowReset)throw new Problem(403,"Установите новый пароль.");
    session.expires=Date.now()+sessionAge;
    return a;
  }
  const userView=a=>({id:a.id,name:a.name,role:a.role});
  function refresh(req,res){
    const token=readToken(req);
    if(token&&sessions.has(token))res.setHeader("Set-Cookie",sessionCookie(token));
  }
  function loginKey(body){
    return typeof body.login==="string"?body.login.trim().toLowerCase().slice(0,64):"";

  }
  const server=createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,"http://127.0.0.1");
      const {pathname}=url;
      if(req.method==="GET"&&Object.hasOwn(assets,pathname)){
        const asset=assets[pathname];
        res.writeHead(200,{"Content-Type":asset.type,"Cache-Control":"no-cache","X-Content-Type-Options":"nosniff",
          "Content-Security-Policy":"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"});
        res.end(asset.body);
        return;
      }
      if(req.method==="GET"&&pathname==="/api/health"){
        respond(res,200,{status:"ok"});return;
      }
      if(req.method==="POST"&&req.headers.origin&&req.headers.origin!==`http://${req.headers.host}`){
        throw new Problem(403,"Запрос поступил с другого источника.");
      }
      if(req.method==="POST"&&pathname==="/api/login"){
        const body=await readJson(req);
        const key=loginKey(body),now=Date.now();
        for(const [id,value] of loginAttempts){
          if(value.blocked<=now&&value.times.every(time=>time<=now-600000))loginAttempts.delete(id);
        }
        const attempt=loginAttempts.get(key)??{times:[],blocked:0};
        if(attempt.blocked>now)throw new Problem(429,"Повторите вход позже.");
        let user;
        try {
          user=await signIn(repository,body.login,body.password);
          loginAttempts.delete(key);
        } catch(error) {
          if(error.status===401){
            attempt.times=attempt.times.filter(time=>time>now-600000);
            attempt.times.push(now);
            if(attempt.times.length>=5)attempt.blocked=now+900000;
            loginAttempts.set(key,attempt);
          }
          throw error;
        }
        const previous=readToken(req);
        if(previous)sessions.delete(previous);
        for(const [key,value] of sessions)if(value.expires<Date.now())sessions.delete(key);
        const token=randomBytes(32).toString("hex");
        sessions.set(token,{id:user.id,hash:user.hash, selections:new Map(),expires:Date.now()+sessionAge});
        const payload=user.must_change?{passwordChangeRequired:true}:project(await repository.read(),userView(user),"office");
        respond(res,200,payload,{"Set-Cookie":sessionCookie(token)});return;
      }
      if(req.method==="POST"&&pathname==="/api/logout"){
        sessions.delete(readToken(req));
        respond(res,200,{ok:true},{"Set-Cookie":sessionCookie()});return;
      }
      if(req.method==="POST"&&pathname==="/api/password"){
        const body=await readJson(req);
        const account=await changePassword(repository,await userFor(req,true),body);
        const token=readToken(req);
        sessions.get(token).hash=account.hash;
        refresh(req,res);
        respond(res,200,project(await repository.read(),userView(account),"office"));return;
      }
      if(req.method==="POST"&&pathname==="/api/session"){
        await userFor(req,true);
        refresh(req,res);
        respond(res,200,{ok:true});return;
      }
      if(req.method==="GET"&&pathname==="/api/state"){
        const user=await userFor(req);
        refresh(req,res);
        const node=url.searchParams.get("node")??"office";
        if(!allowedNode(user,node))throw new Problem(403,"Узел недоступен.");
        respond(res,200,project(await repository.read(node),userView(user),node));return;
      }
      if(req.method==="GET"&&pathname==="/api/offers"){
        const user=await userFor(req);
        refresh(req,res);
        const node=url.searchParams.get("node")??"office";
        if(!["agent","manager"].includes(user.role)||!allowedNode(user,node)){
          throw new Problem(403,"Поиск на этом узле недоступен.");
        }
        const filters={};
        for(const [key,allowed] of [["district",["N","S"]],["status",["available","rented","withdrawn"]]]){
          const value=url.searchParams.get(key);
          if(value){
            if(!allowed.includes(value))throw new Problem(422,"Недопустимый фильтр.");
            filters[key]=value;
          }
        }
        for(const [key,min] of [["max",1],["rooms",0]]){
          const raw=url.searchParams.get(key);
          if(raw!==null&&raw!==""){
            const value=Number(raw);
            if(!Number.isSafeInteger(value)||value<min)throw new Problem(422,"Недопустимый числовой фильтр.");
            filters[key]=value;
          }
        }
        filters.q=url.searchParams.get("q")??"";
        if(filters.q.length>120)throw new Problem(422,"Слишком длинная строка поиска.");
        const freshness=url.searchParams.get("freshness");
        if(freshness==="stale")filters.stale=freshnessCutoff();
        const selection=url.searchParams.get("selection");
        if(selection&&user.role==="agent"&&node==="office"&&selection.length<=64){
          const starts=sessions.get(readToken(req)).selections;
          if(!starts.has(selection))starts.set(selection,timestamp());
        }
        respond(res,200,{offers:await repository.searchOffers(node,filters)});return;
      }
      if(req.method==="POST"&&pathname==="/api/import"){
        const body=await readJson(req);
        const account=await userFor(req);
        if(account.role!=="admin")throw new Problem(403,"Импорт доступен администратору.");
        const run=state=>{
          const current=state.accounts.find(a=>a.id===account.id);
          if(current?.status!=="active"||current.role!=="admin"||current.hash!==account.hash||current.must_change){
            throw new Problem(401,"Доступ изменен. Войдите заново.");
          }
          return inspectImport(state,userView(account),body.file,body.commit===true);
        };
        const result=body.commit===true?await repository.change(run):run(await repository.read());
        refresh(req,res);
        respond(res,200,result);return;
      }
      if(req.method==="POST"&&pathname==="/api/commands"){
        const body=await readJson(req);
        const user=await userFor(req);
        refresh(req,res);
        const node=body.node??"office";
        const data=body.data??{};
        const starts=sessions.get(readToken(req)).selections;
        if(body.kind==="selection"&&typeof data==="object"&&!Array.isArray(data))data.started=starts.get(body.id);
        if(["send","confirm"].includes(body.kind)&&typeof data==="object"&&!Array.isArray(data))data.provider=provider;
        const message=await execute(repository,user,node,body.kind,body.id,data);
        if(body.kind==="selection")starts.delete(body.id);
        const current=await repository.account(user.id);
        const nextUser={id:current.id,name:current.name,role:current.role};
        respond(res,200,{message,state:project(await repository.read(node),nextUser,node)});return;
      }
      if(req.method==="GET"&&pathname==="/api/report"){
        const user=await userFor(req);
        refresh(req,res);
        if(user.role!=="manager")throw new Problem(403,"Отчеты доступны руководителю.");
        const from=dateValue(url.searchParams.get("from"),"Период с");
        const to=dateValue(url.searchParams.get("to"),"По");
        if(from>to)throw new Problem(422,"Конец периода должен быть не раньше начала.");
        respond(res,200,await repository.report(from,to));return;
      }
      throw new Problem(404,"Страница или команда не найдена.");
    }catch(error){
      if(!res.writableEnded){
        if(error instanceof Problem)respond(res,error.status,{error:error.message});
        else {
          console.error(JSON.stringify({time:new Date().toISOString(),method:req.method,
            endpoint:req.url?.split("?")[0],code:error.code??error.name}));
          respond(res,500,{error:"Ошибка сохранения или чтения. Повторите операцию."});
        }
      }
    }
  });
  server.closeDatabase=()=>repository.close();
  return server;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const config=databaseConfig();
  const replica=process.env.REPLICA_HOST?{...config,host:process.env.REPLICA_HOST,
    port:Number(process.env.REPLICA_PORT??3306),user:"catalog_reader",password:"kvartal-demo-reader"}:undefined;
  const port=Number(process.env.PORT??8077);
  const server=await createApp(config,{replica});
  server.listen(port,process.env.HOST??"127.0.0.1",()=>console.log(`Квартал доступен на порту ${server.address().port}`));
  for(const signal of ["SIGINT","SIGTERM"])process.once(signal,()=>server.close(()=>server.closeDatabase()));
}
