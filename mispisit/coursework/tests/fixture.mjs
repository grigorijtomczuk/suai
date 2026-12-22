import {randomBytes} from "node:crypto";
import {createRequire} from "node:module";
import {databaseConfig} from "../app/src/repository.mjs";

const require=createRequire(new URL("../app/package.json",import.meta.url));
export const mysql=require("mysql2/promise");
const config={...databaseConfig(),database:undefined,user:"kvartal_tests",password:"kvartal-demo-tests"};

export async function freshDatabase(){
  const connection=await mysql.createConnection(config);
  const database="kvtest_"+randomBytes(8).toString("hex");
  try { await connection.query("CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_cs",[database]); }
  catch(error){await connection.end();throw error;}
  return {
    config:{...config,database},
    async close(){
      try { await connection.query("DROP DATABASE ??",[database]); }
      finally { await connection.end(); }
    }
  };
}
