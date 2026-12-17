import {createServer} from "node:http";
import {randomBytes} from "node:crypto";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {openRepository} from "./repository.mjs";
import {Problem, allowedNode, dateValue, execute, project, signIn} from "./service.mjs";

const filenames = {"/":["index.html","text/html"],"/index.html":["index.html","text/html"],
  "/style.css":["style.css","text/css"],"/app.js":["app.js","text/javascript"]};
const assets=Object.fromEntries(Object.entries(filenames).map(([url,[file,type]])=>
  [url,{body:readFileSync(new URL("../public/"+file,import.meta.url)),type:type+"; charset=utf-8"}]));
const sessionAge=8*60*60*1000;
const sessionCookie=token=>token?
  `kvartal_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800`:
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

export function createApp(filename){
  const repository=openRepository(filename);
  const sessions=new Map();
  function userFor(req){
    const token=readToken(req);
    const session=sessions.get(token);
    if(!session||session.expires<Date.now()){
      if(token)sessions.delete(token);
      throw new Problem(401,"Войдите в систему.");
    }
    const a=repository.account(session.id);
    if(a?.status!=="active" || a.hash!==session.hash){
      sessions.delete(token);
      throw new Problem(401,"Доступ изменен. Войдите заново.");
    }
    return {id:a.id,name:a.name,role:a.role};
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
        const user=signIn(repository,body.login,body.password);
        const previous=readToken(req);
        if(previous)sessions.delete(previous);
        for(const [key,value] of sessions)if(value.expires<Date.now())sessions.delete(key);
        const token=randomBytes(32).toString("hex");
        sessions.set(token,{id:user.id,hash:repository.account(user.id).hash,expires:Date.now()+sessionAge});
        respond(res,200,project(repository.read(),user,"office"),{"Set-Cookie":sessionCookie(token)});return;
      }
      if(req.method==="POST"&&pathname==="/api/logout"){
        sessions.delete(readToken(req));
        respond(res,200,{ok:true},{"Set-Cookie":sessionCookie()});return;
      }
      if(req.method==="GET"&&pathname==="/api/state"){
        const user=userFor(req);
        const node=url.searchParams.get("node")??"office";
        if(!allowedNode(user,node))throw new Problem(403,"Узел недоступен.");
        respond(res,200,project(repository.read(),user,node));return;
      }
      if(req.method==="POST"&&pathname==="/api/commands"){
        const body=await readJson(req);
        const user=userFor(req);
        const message=execute(repository,user,body.node??"office",body.kind,body.id,body.data??{});
        const current=repository.account(user.id);
        const nextUser={id:current.id,name:current.name,role:current.role};
        respond(res,200,{message,state:project(repository.read(),nextUser,body.node??"office")});return;
      }
      if(req.method==="GET"&&pathname==="/api/report"){
        const user=userFor(req);
        if(user.role!=="manager")throw new Problem(403,"Отчеты доступны руководителю.");
        const from=dateValue(url.searchParams.get("from"),"Период с");
        const to=dateValue(url.searchParams.get("to"),"По");
        if(from>to)throw new Problem(422,"Конец периода должен быть не раньше начала.");
        respond(res,200,repository.report(from,to));return;
      }
      throw new Problem(404,"Страница или команда не найдена.");
    }catch(error){
      if(!res.writableEnded){
        if(error instanceof Problem)respond(res,error.status,{error:error.message});
        else {
          console.error(error);
          respond(res,500,{error:"Ошибка сохранения или чтения. Повторите операцию."});
        }
      }
    }
  });
  server.once("close",()=>repository.close());
  return server;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const dbPath=process.env.KVARTAL_DB??fileURLToPath(new URL("../data/kvartal.sqlite",import.meta.url));
  const port=Number(process.env.PORT??8077);
  const server=createApp(dbPath);
  server.listen(port,"127.0.0.1",()=>console.log(`Квартал доступен по адресу http://127.0.0.1:${server.address().port}`));
}
