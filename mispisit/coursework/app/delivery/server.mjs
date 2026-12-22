import {createServer} from "node:http";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";

export function createDelivery(directory){
  return createServer(async (req,res)=>{
    const id=req.url?.match(/^\/messages\/([a-zA-Z0-9_-]{1,200})$/)?.[1];
    let status=404, result={};
    try {
      if(id&&req.method==="POST"){
        const parts=[];
        let size=0;
        for await(const part of req){
          size+=part.length;
          if(size>4000)break;
          parts.push(part);
        }
        if(size>4000){res.writeHead(413).end();return;}
        const message=JSON.parse(Buffer.concat(parts));
        if(!message.phone||!message.kind||!message.start||!message.place){res.writeHead(422).end();return;}
        await mkdir(directory,{recursive:true});
        // This provider delivers to a local inbox, identified by the idempotency key.
        try { await writeFile(resolve(directory,id+".json"),JSON.stringify(message),{flag:"wx",mode:0o600}); }
        catch(error){if(error.code!=="EEXIST")throw error;}
        status=202;result={status:"accepted",receipt:id};
      } else if(id&&req.method==="GET"){
        await readFile(resolve(directory,id+".json"));
        status=200;result={status:"delivered",receipt:id};
      }
    } catch(error) {
      status=error.code==="ENOENT"?404:500;
    }
    res.writeHead(status,{"Content-Type":"application/json"}).end(JSON.stringify(result));
  });
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  createDelivery(process.env.DELIVERY_INBOX??"./inbox").listen(8080,process.env.HOST??"127.0.0.1");
}
