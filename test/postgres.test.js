import test from 'node:test';
import assert from 'node:assert/strict';
import { boot } from './client.js';
import { Match } from '../server/match.js';
import { getTrack } from '../shared/maps/index.js';
import { migrate } from '../scripts/migrate-sqlite.mjs';
import { openDb } from '../server/sqlite.js';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { openPostgres } from '../server/postgres.js';
import { mkdir } from 'node:fs/promises';

test('PostgreSQL: concurrent results, retry idempotency, rollback, parameter binding', {skip:!process.env.TEST_DATABASE_URL}, async t=>{
  const app=await boot(); t.after(()=>app.close()); const db=app.db;
  const schema=(await db.raw.query('SELECT current_schema() AS schema')).rows[0].schema;
  await assert.rejects(openPostgres(process.env.TEST_DATABASE_URL,{schema}),/Another game server/);
  const users=await Promise.all(Array.from({length:6},(_,i)=>db.createGuest(`driver${i}`,i)));
  const roomId=await db.saveRoom({code:'TEST',mode:'versus',origin:'ranked',visibility:'private',mapId:'kaist',timeLimit:300,hostId:users[0].id,state:'PLAYING'});
  const payload=async()=>{
    const id=await db.startMatch({roomId,mode:'versus',origin:'ranked',mapId:'kaist',mapVersion:'1',timeLimit:300});
    const match=new Match({id,mode:'versus',track:getTrack('kaist'),timeLimit:300,teams:[users.slice(0,3),users.slice(3)].map(team=>team.map((u,i)=>({userId:u.id,roles:[['nav','steer','pedal'][i]]})))});
    for(const [i,team] of match.teams.entries()) Object.assign(team.game,{phase:'finished',time:120+i*3,cp:6,prog:match.track.finish,trace:[[1,2,3,4]]});
    return {id,official:true,ranked:true,mapId:'kaist',mapRev:1,teams:match.result().teams};
  };
  const first=await payload(), second=await payload();
  const results=await Promise.all([db.finishMatch(first),db.finishMatch(first),db.finishMatch(second)]);
  assert.deepEqual([...results[0]],[...results[1]]);
  assert.equal((await db.stats(users[0].id)).total.matches,2);
  assert.equal((await db.history(users[0].id)).length,2);
  const bad=await payload(); bad.teams[1].players[0].userId=999999;
  await assert.rejects(db.finishMatch(bad));
  assert.equal((await db.raw.query('SELECT count(*) AS n FROM match_teams WHERE match_id=$1',[bad.id])).rows[0].n,0);
  assert.equal((await db.stats(users[0].id)).total.matches,2);
  await db.setProfile(users[0].id,"x'; DROP TABLE users;--",0);
  assert.equal((await db.user(users[0].id)).nickname,"x'; DROP TABLE users;--");
});

test('PostgreSQL migration: all tables, binary blobs, sequences, populated-target rejection', {skip:!process.env.TEST_DATABASE_URL},async t=>{
  const url=process.env.TEST_DATABASE_URL, pool=new Pool({connectionString:url}), schema=`migrate_${randomUUID().replaceAll('-','')}`;
  await pool.query(`CREATE SCHEMA ${schema}`); t.after(async()=>{await pool.query(`DROP SCHEMA ${schema} CASCADE`);await pool.end();});
  await mkdir('data/migration-tests',{recursive:true});
  const source=`data/migration-tests/${schema}.db`, sqlite=openDb(source), user=sqlite.createGuest('preserved',2);
  sqlite.upgrade(user.id,'Existing','salt:hash','nickname'); sqlite.addSession('retained-token',user.id,Date.now()+100000);
  const room=sqlite.saveRoom({code:'AAAA',mode:'coop',origin:'custom',visibility:'private',mapId:'kaist',timeLimit:300,hostId:user.id,state:'ROOM_LOBBY'});
  sqlite.saveMember(room,user.id,0,'nav');
  const matchId=sqlite.startMatch({roomId:room,mode:'practice',origin:'custom',mapId:'kaist',mapVersion:'1',timeLimit:300});
  sqlite.raw.prepare('INSERT INTO match_teams VALUES (?,?,?,?,?,?,?,?,?)').run(matchId,0,1,123.456,6,1,1,'finish',Buffer.from([0,1,255]));
  // 드리프트·부스터 열이 생기기 전의 DB를 흉내 낸다
  for(const c of ['drifts','boosts']) sqlite.raw.exec(`ALTER TABLE match_results DROP COLUMN ${c}`);
  sqlite.raw.prepare('INSERT INTO match_results VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(matchId,0,20,10,1,0,0,0,0,3,0,'[]'); sqlite.close();
  const report=await migrate({source,databaseUrl:url,schema});
  assert.equal(report.tables.users.source,1);assert.equal(report.tables.match_teams.target,1);assert.equal(report.tables.match_results.target,1);
  await assert.rejects(migrate({source,databaseUrl:url,schema}),/Target must be empty/);
  const count=await pool.query(`SELECT count(*) AS n FROM ${schema}.users`); assert.equal(Number(count.rows[0].n),1);
});
