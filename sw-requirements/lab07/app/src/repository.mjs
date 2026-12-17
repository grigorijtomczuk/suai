import {DatabaseSync} from "node:sqlite";
import {readFileSync, mkdirSync} from "node:fs";
import {dirname} from "node:path";
import {initial} from "./seed.mjs";
import {passwordRecord} from "./credentials.mjs";

const specs = {
  offers: ["property","node,id","node id district address rent status revision owner owner_id rooms area checked terms"],
  requests:["rental_request","id","id name phone tenant_id agent_id district max rooms status received registered note"],
  viewings:["viewing","id","id request offer agent_id start end place status note"],
  deals:["deal","request","request offer agent_id status rent fee number signed from to reason"],
  notices:["notification","id","id viewing kind status"],
  accounts:["account","id","id name role status salt hash"],
  proposals:["property_change","offer","offer base rent terms status"],
  pending:["pending_change","node,id","node id base"],
  receipts:["merge_receipt","serial","serial node id base office result proposed accepted decision"],
  audit:["audit_event","serial","serial time actor action target"]
};
const q = name => '"' + name + '"';
const partition = state => [
  ...state.offers.map(x=>({...x,node:"office"})),
  ...state.replica.map(x=>({...x,node:"replica"})),
  ...Object.entries(state.branches).flatMap(([node,rows])=>rows.map(x=>({...x,node})))
];
function defaults(key,row) {
  if(key!=="offers")return row;
  return {owner:"",owner_id:null,rooms:0,area:0,checked:"",terms:"",...row};
}

export function openRepository(filename) {
  if(filename!==":memory:")mkdirSync(dirname(filename),{recursive:true});
  const db=new DatabaseSync(filename);
  db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;");
  db.exec(readFileSync(new URL("./schema.sql",import.meta.url),"utf8"));
  const statements=new Map();
  function prepare(sql) {
    if(!statements.has(sql))statements.set(sql,db.prepare(sql));
    return statements.get(sql);
  }
  function transaction(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result=fn();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  function rows(key) {
    const [table,keyField]=specs[key];
    const ordering=keyField==="serial"?" ORDER BY serial DESC":" ORDER BY "+keyField.split(",").map(q).join(",");
    return prepare("SELECT * FROM "+q(table)+ordering).all().map(row=>({...row}));
  }
  function insert(key,data) {
    const [table,,columns]=specs[key];
    const row=defaults(key,data);
    const fields=columns.split(" ").filter(n=>n!=="serial" || row.serial!=null);
    const sql="INSERT INTO "+q(table)+" ("+fields.map(q).join(", ")+") VALUES ("+fields.map(()=>"?").join(", ")+")";
    return prepare(sql).run(...fields.map(f=>row[f]??null));
  }
  function writeDelta(key,before,after) {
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
      if(!old) { insert(key,row); continue; }
      surviving.add(keyOf(row));
      if(fields.every(f=>(row[f]??null)===(old[f]??null)))continue;
      prepare("UPDATE "+q(table)+" SET "+fields.map(f=>q(f)+"=?").join(", ")+" WHERE "+where)
        .run(...fields.map(f=>row[f]??null),...keyFields.map(f=>row[f]));
    }
    for(const [id,row] of oldBy) {
      if(!surviving.has(id))prepare("DELETE FROM "+q(table)+" WHERE "+where).run(...keyFields.map(f=>row[f]));
    }
  }
  function save(before,after) {
    // All newly linked rows are stored before their dependents.
    for(const key of ["accounts","offers","requests","viewings","deals","notices","proposals","pending","receipts","audit"]) {
      writeDelta(key,key==="offers"?partition(before):before[key],key==="offers"?partition(after):after[key]);
    }
    for(const selection of after.selections.filter(x=>x.sid==null)) {
      const {lastInsertRowid}=prepare('INSERT INTO selection (id,criteria,time) VALUES (?,?,?)')
        .run(selection.id,JSON.stringify(selection.criteria),selection.time);
      for(const id of selection.offers) prepare("INSERT INTO selection_item (selection_id,property_id) VALUES (?,?)").run(lastInsertRowid,id);
    }
  }
  function read() {
    const properties=rows("offers");
    const result={
      offers:properties.filter(x=>x.node==="office"),
      replica:properties.filter(x=>x.node==="replica"),
      branches:Object.fromEntries(["north","south"].map(node=>[node,properties.filter(x=>x.node===node)]))
    };
    for(const key of Object.keys(specs).filter(key=>key!=="offers"))result[key]=rows(key);
    const items=new Map();
    for(const row of prepare("SELECT selection_id,property_id FROM selection_item ORDER BY property_id").all()){
      const values=items.get(row.selection_id)??[];
      values.push(row.property_id);
      items.set(row.selection_id,values);
    }
    result.selections=prepare("SELECT * FROM selection ORDER BY sid").all()
      .map(row=>({...row,criteria:JSON.parse(row.criteria),offers:items.get(row.sid)??[]}));
    return result;
  }
  if(!prepare("SELECT value FROM metadata WHERE key='seed'").get())transaction(()=>{
    const seed=structuredClone(initial);
    const empty={offers:[],replica:[],branches:{north:[],south:[]}};
    for(const key of Object.keys(specs))empty[key]=[];
    seed.accounts=seed.accounts.map(x=>({...x,...passwordRecord("demo")}));
    save(empty,seed);
    prepare("INSERT INTO metadata VALUES ('seed','1')").run();
  });
  return {
    read,
    report(from,to) {
      const requests=prepare(`SELECT count(*) AS requests,
        avg((unixepoch(registered)-unixepoch(received))/60.0) AS duration
        FROM rental_request WHERE substr(registered,1,10) BETWEEN ? AND ?`).get(from,to);
      const deals=prepare(`SELECT count(*) AS contracts, coalesce(sum(fee),0) AS fee
        FROM deal WHERE status='signed' AND signed BETWEEN ? AND ?`).get(from,to);
      const byAgent=prepare(`WITH activity AS (
        SELECT agent_id, 1 AS requests, 0 AS contracts, 0 AS fee
          FROM rental_request WHERE substr(registered,1,10) BETWEEN ? AND ?
        UNION ALL
        SELECT agent_id, 0, 1, fee FROM deal WHERE status='signed' AND signed BETWEEN ? AND ?
      )
      SELECT coalesce(account.name,'Без назначения') AS name,
        sum(requests) AS requests,sum(contracts) AS contracts,sum(fee) AS fee
      FROM activity LEFT JOIN account ON activity.agent_id=account.id
      GROUP BY activity.agent_id ORDER BY name`).all(from,to,from,to);
      return {...requests,...deals,byAgent};
    },
    account(id){return prepare("SELECT * FROM account WHERE id=?").get(id);},
    change(action) {
      return transaction(()=>{
        const before=read();
        const draft=structuredClone(before);
        const result=action(draft);
        save(before,draft);
        return result;
      });
    },
    close(){db.close();}
  };
}
