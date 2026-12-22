import mysql from "mysql2/promise";
import {install,upgrade} from "../../db/schema/install.mjs";
import {initial} from "../../db/seed/demo.mjs";
import {passwordRecord} from "./credentials.mjs";

export const databaseConfig = () => ({
  host:process.env.MYSQL_HOST??"127.0.0.1",
  port:Number(process.env.MYSQL_PORT??3355),
  user:process.env.MYSQL_USER??"kvartal",
  password:process.env.MYSQL_PASSWORD??"kvartal-demo-app",
  database:process.env.MYSQL_DATABASE??"kvartal",
  charset:"utf8mb4_0900_as_cs",
  ssl:{rejectUnauthorized:false},
  decimalNumbers:true,
  connectionLimit:8
});

const specs = {
  offers: ["property","node,id","node id district address rent status revision owner owner_id rooms area checked terms"],
  requests:["rental_request","id","id name phone tenant_id agent_id district max rooms status received registered note revision"],
  viewings:["viewing","id","id request offer agent_id start end place status note revision"],
  deals:["deal","request","request offer agent_id status rent fee number signed from to reason revision"],
  notices:["notification","id","id viewing kind status"],
  accounts:["account","id","id name role status salt hash must_change"],
  proposals:["property_change","offer","offer base rent terms status"],
  pending:["pending_change","node,id","node id base"],
  receipts:["merge_receipt","serial","serial node id base office result proposed accepted decision"],
  audit:["audit_event","serial","serial time actor action target result"]
};
const q = name => '`' + name + '`';
const partition = state => [
  ...state.offers.map(x=>({...x,node:"office"})),
  ...state.replica.map(x=>({...x,node:"replica"})),
  ...Object.entries(state.branches).flatMap(([node,rows])=>rows.map(x=>({...x,node})))
];
function defaults(key,row) {
  if(key==="accounts")return {must_change:0,...row};
  if(key==="audit")return {result:"ok",...row};
  if(["requests","viewings","deals"].includes(key))return {revision:1,...row};
  if(key!=="offers")return row;
  return {owner:"",owner_id:null,rooms:0,area:0,checked:"",terms:"",...row};
}

export async function openRepository(config=databaseConfig(), replicaConfig) {
  const pool=mysql.createPool(config);
  const remote=replicaConfig?mysql.createPool(replicaConfig):null;
  async function transaction(fn, write=false) {
    const db=await pool.getConnection();
    try {
      await db.query("SET TRANSACTION ISOLATION LEVEL "+(write?"READ COMMITTED":"REPEATABLE READ"));
      await db.beginTransaction();
      if(write)await db.query("SELECT id FROM mutation_guard WHERE id=1 FOR UPDATE");
      const result=await fn(db);
      await db.commit();
      return result;
    } catch (error) {
      await db.rollback();
      throw error;
    } finally {
      db.release();
    }
  }
  async function rows(db,key) {
    const [table,keyField]=specs[key];
    const ordering=keyField==="serial"?" ORDER BY serial DESC":" ORDER BY "+keyField.split(",").map(q).join(",");
    return (await db.query("SELECT * FROM "+q(table)+ordering))[0];
  }
  async function insert(db,key,data) {
    const [table,,columns]=specs[key];
    const row=defaults(key,data);
    const fields=columns.split(" ").filter(n=>n!=="serial" || row.serial!=null);
    const sql="INSERT INTO "+q(table)+" ("+fields.map(q).join(", ")+") VALUES ("+fields.map(()=>"?").join(", ")+")";
    return db.execute(sql,fields.map(f=>row[f]??null));
  }
  async function writeDelta(db,key,before,after) {
    const [table,ids,columns]=specs[key];
    const keyFields=ids.split(",");
    const fields=columns.split(" ").filter(n=>!keyFields.includes(n));
    const keyOf=row=>JSON.stringify(keyFields.map(f=>row[f]??null));
    const oldBy=new Map(before.map(row=>[keyOf(row),row]));
    const surviving=new Set();
    const where=keyFields.map(f=>q(f)+"=?").join(" AND ");
    // Log entries are collected newest first. Insert new rows in chronological order.
    const ordered=keyFields[0]==="serial"?[...after].reverse():after;
    for(const entry of ordered) {
      const row=defaults(key,entry);
      const old=oldBy.get(keyOf(row));
      if(!old) { await insert(db,key,row); continue; }
      surviving.add(keyOf(row));
      if(fields.every(f=>(row[f]??null)===(old[f]??null)))continue;
      await db.execute("UPDATE "+q(table)+" SET "+fields.map(f=>q(f)+"=?").join(", ")+" WHERE "+where,
        [...fields.map(f=>row[f]??null),...keyFields.map(f=>row[f])]);
    }
    for(const [id,row] of oldBy) {
      if(!surviving.has(id))await db.execute("DELETE FROM "+q(table)+" WHERE "+where,keyFields.map(f=>row[f]));
    }
  }
  async function save(db,before,after,publish=false) {
    // All newly linked rows are stored before their dependents.
    for(const key of ["accounts","offers","requests","viewings","deals","notices","proposals","pending","receipts","audit"]) {
      const properties=state=>partition(state).filter(row=>!publish||row.node!=="replica");
      await writeDelta(db,key,key==="offers"?properties(before):before[key],key==="offers"?properties(after):after[key]);
    }
    if(publish)await db.query("CALL publish_catalog()");
    for(const selection of after.selections.filter(x=>x.sid==null)) {
      const [{insertId}]=await db.execute('INSERT INTO selection (id,criteria,time,started) VALUES (?,?,?,?)',
        [selection.id,JSON.stringify(selection.criteria),selection.time,selection.started??null]);
      for(const id of selection.offers)await db.execute("INSERT INTO selection_item (selection_id,property_id) VALUES (?,?)",[insertId,id]);
    }
  }
  async function read(db) {
    const properties=await rows(db,"offers");
    const result={
      offers:properties.filter(x=>x.node==="office"),
      replica:properties.filter(x=>x.node==="replica"),
      branches:Object.fromEntries(["north","south"].map(node=>[node,properties.filter(x=>x.node===node)]))
    };
    for(const key of Object.keys(specs).filter(key=>key!=="offers"))result[key]=await rows(db,key);
    const items=new Map();
    for(const row of (await db.query("SELECT selection_id,property_id FROM selection_item ORDER BY property_id"))[0]){
      const values=items.get(row.selection_id)??[];
      values.push(row.property_id);
      items.set(row.selection_id,values);
    }
    result.selections=(await db.query("SELECT * FROM selection ORDER BY sid"))[0]
      .map(row=>({...row,criteria:row.criteria,offers:items.get(row.sid)??[]}));
    return result;
  }
  try {
    const db=await pool.getConnection();
    try {
      await db.query("SELECT GET_LOCK(CONCAT(DATABASE(), ':initialize'), 30) AS acquired")
        .then(([[r]])=>{if(r.acquired!==1)throw new Error("Database initialization lock unavailable");});
      await install(db);
      await upgrade(db);
    } finally {
      await db.query("SELECT RELEASE_LOCK(CONCAT(DATABASE(), ':initialize'))");
      db.release();
    }
    await transaction(async db=>{
      const [seeded]=await db.query("SELECT value FROM metadata WHERE \`key\`='seed'");
      if(seeded.length)return;
      const seed=structuredClone(initial);
      const empty={offers:[],replica:[],branches:{north:[],south:[]}};
      for(const key of Object.keys(specs))empty[key]=[];
      seed.accounts=seed.accounts.map(x=>({...x,...passwordRecord("demo")}));
      await save(db,empty,seed);
      await db.query("INSERT INTO metadata VALUES ('seed','1')");
    },true);
  } catch(error) {
    await pool.end();
    await remote?.end();
    throw error;
  }

  return {
    async read(node) {
      const state=await transaction(read);
      if(node==="replica"&&remote){
        [state.replica]=await remote.execute("SELECT * FROM property WHERE node=? ORDER BY id",["replica"]);
      }
      return state;
    },
    async searchOffers(node, filters) {
      const conditions=["node=?"];
      const values=[node];
      for(const [field,operator,value] of [
        ["district","=",filters.district],
        ["status","=",filters.status],
        ["rent","<=",filters.max],
        ["rooms",">=",filters.rooms]
      ]){
        if(value!==undefined){
          conditions.push(field+operator+"?");
          values.push(value);
        }
      }
      if(filters.q){
        conditions.push("LOCATE(LOWER(?),LOWER(address))>0");
        values.push(filters.q);
      }
      if(filters.stale){
        conditions.push("status='available' AND (checked='' OR checked<?)");
        values.push(filters.stale);
      }
      const db=node==="replica"&&remote?remote:pool;
      return (await db.execute("SELECT * FROM property WHERE "+conditions.join(" AND ")+" ORDER BY id",values))[0];
    },
    report(from,to) {
      return transaction(async db=>{
        const start=from+"T00:00",end=to+"T23:59";
        const [[requests]]=await db.execute(`SELECT count(*) AS requests,
          AVG(TIMESTAMPDIFF(MINUTE,received,registered)) AS duration
          FROM rental_request WHERE registered BETWEEN ? AND ?`,[start,end]);
        const [[selection]]=await db.execute(`SELECT AVG(TIMESTAMPDIFF(MINUTE,started,time)) AS selectionDuration,
          COUNT(*) AS selectionCount FROM selection
          WHERE time BETWEEN ? AND ? AND started IS NOT NULL AND time>=started`,[start,end]);
        const [[deals]]=await db.execute(`SELECT count(*) AS contracts, coalesce(sum(fee),0) AS fee
          FROM deal WHERE status='signed' AND signed BETWEEN ? AND ?`,[from,to]);
        const [byAgent]=await db.execute(`WITH activity AS (
          SELECT agent_id, 1 AS requests, 0 AS contracts, 0 AS fee
            FROM rental_request WHERE registered BETWEEN ? AND ?
          UNION ALL
          SELECT agent_id, 0, 1, fee FROM deal WHERE status='signed' AND signed BETWEEN ? AND ?
        )
        SELECT coalesce(account.name,'Без назначения') AS name,
          sum(requests) AS requests,sum(contracts) AS contracts,sum(fee) AS fee
        FROM activity LEFT JOIN account ON activity.agent_id=account.id
        GROUP BY activity.agent_id,account.name ORDER BY name`,[start,end,from,to]);
        return {...requests,...deals,...selection,byAgent};
      });
    },
    async account(id){
      const [[row]]=await pool.execute("SELECT * FROM account WHERE id=?",[id]);
      return row;
    },
    change(action,{publish=false}={}) {
      return transaction(async db=>{
        const before=await read(db);
        const draft=structuredClone(before);
        const result=await action(draft);
        await save(db,before,draft,publish);
        return result;
      },true);
    },
    async close(){await Promise.all([pool.end(),remote?.end()]);}
  };
}
