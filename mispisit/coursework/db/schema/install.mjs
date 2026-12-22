import {readFile} from "node:fs/promises";

export async function install(connection) {
  const tables=await readFile(new URL("./01-tables.sql",import.meta.url),"utf8");
  for(const sql of tables.split(";").map(s=>s.trim()).filter(Boolean)){
    await connection.query(sql);
  }
  const routines=await readFile(new URL("./02-routines.sql",import.meta.url),"utf8");
  for(const sql of routines.replace(/^DELIMITER .*$/gm,"").split("//").map(s=>s.trim()).filter(Boolean)){
    try { await connection.query(sql); }
    catch(error) {
      if(!["ER_SP_ALREADY_EXISTS","ER_TRG_ALREADY_EXISTS"].includes(error.code))throw error;
    }
  }
}

// Add columns when opening an earlier development database. The seed remains intact.
export async function upgrade(connection){
  for(const [table,column,definition] of [
    ["rental_request","revision","INT NOT NULL DEFAULT 1 CHECK (revision>0)"],
    ["viewing","revision","INT NOT NULL DEFAULT 1 CHECK (revision>0)"],
    ["deal","revision","INT NOT NULL DEFAULT 1 CHECK (revision>0)"],
    ["selection","started","VARCHAR(64)"]
  ]){
    const [[row]]=await connection.execute(`SELECT COUNT(*) AS n FROM information_schema.columns
      WHERE table_schema=DATABASE() AND table_name=? AND column_name=?`,[table,column]);
    if(row.n===0)await connection.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
  }
}
