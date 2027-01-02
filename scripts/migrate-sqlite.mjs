import { DatabaseSync, backup } from 'node:sqlite';
import { Pool } from 'pg';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { MIGRATIONS } from '../server/postgres.js';

export const tables = ['users','sessions','friends','rooms','room_members','matches','match_teams','match_players','match_results','match_events','map_records','user_statistics'];
const canonical = row => JSON.stringify(Object.fromEntries(Object.keys(row).sort().map(k=>[k, row[k] instanceof Uint8Array ? Buffer.from(row[k]).toString('hex') : typeof row[k]==='bigint' ? Number(row[k]) : row[k]])));
const fingerprint = rows => createHash('sha256').update(rows.map(canonical).sort().join('\n')).digest('hex');
export async function migrate({ source, databaseUrl, backupDir = resolve(dirname(source),'backups'), schema = 'public' }) {
  if (!databaseUrl) throw new Error('DATABASE_URL required');
  await mkdir(backupDir,{recursive:true});
  const target=resolve(backupDir,`sqlite-${Date.now()}.db`);
  const live=new DatabaseSync(resolve(source),{readOnly:true});
  try { await backup(live,target); } finally { live.close(); }
  if(!/^[a-z_][a-z0-9_]*$/.test(schema)) throw new Error('Invalid schema');
  const sqlite=new DatabaseSync(target,{readOnly:true}), pool=new Pool({connectionString:databaseUrl,options:`-c timezone=UTC -c search_path=${schema},public`});
  let client;
  try {
    if(sqlite.prepare('PRAGMA integrity_check').get().integrity_check!=='ok' || sqlite.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Source integrity check failed');
    client=await pool.connect(); await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(72134901)");
    for(const f of MIGRATIONS) await client.query(await readFile(new URL(`../migrations/${f}`,import.meta.url),'utf8'));
    for(const table of [...tables,'result_receipts']) if(Number((await client.query(`SELECT count(*) AS n FROM ${table}`)).rows[0].n)) throw new Error(`Target must be empty: ${table}`);
    const report={backup:target,source:resolve(source),timezone:'UTC epoch milliseconds',tables:{}};
    for(const table of tables) {
      const rows=sqlite.prepare(`SELECT * FROM ${table}`).all();
      // 드리프트·부스터 열이 없던 시절의 SQLite도 옮길 수 있게 기본값을 채운다
      if(table==='match_results') for(const row of rows) { row.drifts??=0; row.boosts??=0; }
      // 2인 모드가 생기기 전의 기록은 모두 TRIO다
      if(['rooms','matches','map_records','user_statistics'].includes(table)) for(const row of rows) row.game_mode??='TRIO';
      if(table==='user_statistics') for(const row of rows) row.drive??=0;
      for(const row of rows) {
        const columns=Object.keys(row),values=columns.map(k=>row[k] instanceof Uint8Array?Buffer.from(row[k]):row[k]);
        await client.query(`INSERT INTO ${table} (${columns.map(c=>`"${c}"`).join(',')}) VALUES (${values.map((_,i)=>`$${i+1}`).join(',')})`,values);
      }
      const result=await client.query(`SELECT * FROM ${table}`), copied=result.rows;
      for(const field of result.fields) if(field.dataTypeID===20) for(const row of copied) if(row[field.name]!==null) {
        const number=Number(row[field.name]);
        if(!Number.isSafeInteger(number)) throw new Error(`Unsafe integer: ${table}.${field.name}`);
        row[field.name]=number;
      }
      const expected=fingerprint(rows),actual=fingerprint(copied);
      if(rows.length!==copied.length || expected!==actual) throw new Error(`Data mismatch: ${table}`);
      report.tables[table]={source:rows.length,target:copied.length,sha256:actual};
    }
    for(const table of ['users','rooms','matches']) await client.query(`SELECT setval(pg_get_serial_sequence('${table}','id'),COALESCE((SELECT max(id) FROM ${table}),1),(SELECT count(*)>0 FROM ${table}))`);
    await client.query('SET CONSTRAINTS ALL IMMEDIATE');
    await client.query('COMMIT');
    await writeFile(`${target}.report.json`,JSON.stringify(report,null,2));
    return report;
  } catch(error) { if(client) await client.query('ROLLBACK'); throw error; }
  finally { client?.release(); await pool.end(); sqlite.close(); }
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const report=await migrate({source:process.argv[2]||process.env.DB_FILE||'data/game.db',databaseUrl:process.env.DATABASE_URL});
  console.log(JSON.stringify(report,null,2));
}
