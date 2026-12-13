import { loadOrCreateTestAuth } from "./convex-test-auth";
import { convexHttpTransport } from "../packages/core/src/repo/convex-http";
const auth = await loadOrCreateTestAuth(process.env.FROG_TEST_KEY!);
const URL = process.env.CONVEX_URL!;
const mk = (sub: string, tok?: () => Promise<string|null>) => convexHttpTransport({ url: URL, getToken: tok ?? (() => auth.mint(sub)) });
const SA="e2e-sync-a"+Date.now(), SC="e2e-sync-c"+Date.now();
const A = mk(SA), B = mk(SA), C = mk(SC);
const q=(t:any,f:string,a:any={})=>t.query(f,a), m=(t:any,f:string,a:any={})=>t.mutation(f,a);
let fails=0;const ok=(n:string,c:boolean,x?:any)=>{if(!c)fails++;console.log(c?"PASS":"FAIL",n,x===undefined?"":JSON.stringify(x).slice(0,100));};
const id=()=>crypto.randomUUID();
async function pull(t:any,since:number,global=false){const all:any[]=[];let cursor:any=null;for(;;){const r:any=await q(t,"sync:pull",{since,global,paginationOpts:{numItems:300,cursor}});all.push(...r.changes);cursor=r.continueCursor;if(r.isDone)break;}return all;}
const h0:any=await q(A,"sync:head");
const g=await pull(A,0,true); ok("global pull (all seed) ",g.length>=889+7+867,g.length);
const s=id(), b=id(), ex:any=g.find((c:any)=>c.table==="exercises").id; const now=Date.now(); const sets=[id(),id(),id()];
const ops=[
 {opId:id(),kind:"put",table:"sessions",id:s,row:{id:s,title:"t",startedAt:now,createdAt:now,updatedAt:now},ts:now},
 {opId:id(),kind:"put",table:"session_exercises",id:b,row:{id:b,sessionId:s,exerciseId:ex,orderIndex:0,updatedAt:now},ts:now},
 ...sets.map((x,i)=>({opId:id(),kind:"put",table:"set_logs",id:x,row:{id:x,sessionExerciseId:b,setNo:i+1,weightKg:100,reps:5,completed:true,updatedAt:now+i},ts:now+i})),
];
let r:any = await m(A,"sync:push",{ops}); ok("push all ok", r.every((x:any)=>x.status==="ok"));
r = await m(A,"sync:push",{ops}); ok("replay idempotent", r.every((x:any)=>x.status==="ok"));
let p=await pull(B,0); ok("device B sees exactly 5 rows (no dupes)", p.length===5, p.length);
const cur=Math.max(...p.map((c:any)=>c.ts));
await m(A,"sync:push",{ops:[{opId:id(),kind:"patch",table:"set_logs",id:sets[0],patch:{weightKg:105},ts:Date.now()}]});
r = await m(B,"sync:push",{ops:[{opId:id(),kind:"delete",table:"set_logs",id:sets[1],ts:Date.now()}]}); ok("delete ok",r[0].status==="ok");
p = (await pull(A,cur)).filter((c:any)=>c.ts>cur); ok("incremental: patch + tombstone only", p.length===2 && p.some((c:any)=>c.row.deletedAt!=null && c.id===sets[1]) && p.some((c:any)=>c.row.weightKg===105), p.map((c:any)=>c.id.slice(0,4)));
r = await m(A,"sync:push",{ops:[{opId:id(),kind:"put",table:"set_logs",id:sets[1],row:{id:sets[1],sessionExerciseId:b,setNo:2,weightKg:1,updatedAt:now+1,deletedAt:null},ts:now+1}]}); ok("stale put loses to newer tombstone", r[0].status==="stale");
r = await m(C,"sync:push",{ops:[{opId:id(),kind:"patch",table:"set_logs",id:sets[0],patch:{weightKg:1},ts:Date.now()},{opId:id(),kind:"delete",table:"sessions",id:s,ts:Date.now()},{opId:id(),kind:"put",table:"set_logs",id:sets[0],row:{sessionExerciseId:b,setNo:1},ts:now}]}); ok("other user: all noop", r.every((x:any)=>x.status==="noop"), r.map((x:any)=>x.code));
ok("other user pulls nothing", (await pull(C,0)).length===0);
r = await m(A,"sync:push",{ops:[{opId:id(),kind:"put",table:"set_logs",id:id(),row:{sessionExerciseId:"nope",setNo:1},ts:now},{opId:id(),kind:"put",table:"measurements",id:id(),row:{measuredOn:"2026-12-12",bodyweightKg:80},ts:now}]});
ok("bad FK rejected, next op still ok", r[0].status==="rejected"&&r[1].status==="ok", r.map((x:any)=>x.status));
r = await m(A,"sync:push",{ops:[{opId:id(),kind:"put",table:"api_tokens",id:id(),row:{},ts:now}]}); ok("api_tokens not syncable", r[0].code==="TABLE_NOT_SYNCED");
const t=Date.now()-1; await m(A,"sessions:logSet",{row:{id:id(),sessionExerciseId:b,setNo:9,weightKg:50,reps:5}});
p=await pull(A,t); ok("web mutation (sessions:logSet) appears in pull", p.some((c:any)=>c.row?.setNo===9));
const t2=Date.now()-1; await m(A,"sessions:remove",{id:s}); p=(await pull(A,t2)).filter((c:any)=>c.ts>=t2); ok("web sessions:remove tombstones session+block+sets", p.length>=3 && p.every((c:any)=>c.row.deletedAt!=null), p.length);
const exp = mk(SA,()=>auth.mint(SA,{exp:Math.floor(Date.now()/1000)-100}));
try{ await q(exp,"sync:head"); ok("expired token rejected",false);}catch(e:any){ok("expired token -> 401 InvalidAuthHeader",/401/.test(e.message)&&/InvalidAuthHeader/.test(e.message));}
const anon=convexHttpTransport({url:URL,getToken:async()=>null}); try{await q(anon,"sync:head");ok("anon rejected",false)}catch(e:any){ok("anon rejected (ConvexError Not signed in)",/Not signed in/.test(e.message),e.message)}


// ── WP0c additions (plan-review B1, M1, M2, M3, M5, m1, clock clamp) ──
const S2="e2e-sync-d"+Date.now(); const D=mk(S2);
import { adminClient } from "./convex/admin-client";
// clock clamp: updatedAt far in the future is clamped to <= now+60s
{const sid=id(); const far=Date.now()+86_400_000*30;
 r=await m(D,"sync:push",{ops:[{opId:id(),kind:"put",table:"sessions",id:sid,row:{id:sid,title:"future",startedAt:now,createdAt:far,updatedAt:far},ts:far}]});
 const row:any=(await pull(D,0)).find((c:any)=>c.id===sid)?.row;
 ok("clock clamp: updatedAt/createdAt <= now+60s", r[0].status==="ok" && row.updatedAt<=Date.now()+60_000 && row.createdAt<=Date.now()+60_000, [row.updatedAt-Date.now()]);
 const sid0=sid; void sid0;
}
{const sid=id(); const t0=Date.now(); await m(D,"sync:push",{ops:[{opId:id(),kind:"put",table:"sessions",id:sid,row:{id:sid,title:"orig",startedAt:now,updatedAt:t0},ts:t0}]});
 // M1: put on existing row must not null fields it does not send
 await m(D,"sync:push",{ops:[{opId:id(),kind:"patch",table:"sessions",id:sid,patch:{notes:"keep me",pausedMs:777},ts:Date.now()}]});
 r=await m(D,"sync:push",{ops:[{opId:id(),kind:"put",table:"sessions",id:sid,row:{id:sid,title:"renamed",startedAt:now,updatedAt:Date.now()+1000},ts:Date.now()+1000}]});
 const row2:any=(await pull(D,0)).find((c:any)=>c.id===sid)?.row;
 ok("M1 put on existing row keeps unsent fields", r[0].status==="ok" && row2.title==="renamed" && row2.notes==="keep me" && row2.pausedMs===777, [row2.title,row2.notes,row2.pausedMs]);
 // M2: older patch loses to newer server edit
 const newer=Date.now()+5000;
 await m(D,"sync:push",{ops:[{opId:id(),kind:"patch",table:"sessions",id:sid,patch:{title:"web edit"},ts:newer}]});
 r=await m(D,"sync:push",{ops:[{opId:id(),kind:"patch",table:"sessions",id:sid,patch:{title:"old offline edit"},ts:newer-3000}]});
 const row3:any=(await pull(D,0)).find((c:any)=>c.id===sid)?.row;
 ok("M2 older patch is stale, newer edit kept", r[0].status==="stale" && row3.title==="web edit", [r[0].status,row3.title]);
 // B1: declared userId != token subject
 const bid=id();
 r=await m(D,"sync:push",{userId:"someone-else",ops:[{opId:id(),kind:"put",table:"sessions",id:bid,row:{id:bid,startedAt:now},ts:now}]});
 ok("B1 batch userId mismatch rejected, nothing written", r[0].code==="USER_MISMATCH" && !(await pull(D,0)).some((c:any)=>c.id===bid), r[0].code);
 r=await m(D,"sync:push",{ops:[{opId:id(),kind:"put",table:"sessions",id:bid,row:{id:bid,startedAt:now},ts:now,userId:"someone-else"},{opId:id(),kind:"put",table:"sessions",id:bid,row:{id:bid,startedAt:now},ts:now,userId:S2}]});
 ok("B1 per-op userId: mismatch rejected, match ok", r[0].code==="USER_MISMATCH" && r[1].status==="ok", r.map((x:any)=>x.code??x.status));
}
// M3: delete session via sync cascades to children the phone never pulled
{const ses=id(),blk=id(),st=id(),now2=Date.now();
 await m(D,"sync:push",{ops:[{opId:id(),kind:"put",table:"sessions",id:ses,row:{id:ses,startedAt:now2,updatedAt:now2},ts:now2},{opId:id(),kind:"put",table:"session_exercises",id:blk,row:{id:blk,sessionId:ses,exerciseId:ex,orderIndex:0,updatedAt:now2},ts:now2}]});
 await m(D,"sessions:logSet",{row:{id:st,sessionExerciseId:blk,setNo:1,weightKg:60,reps:5}}); // "web" child unknown to phone
 const t3=Date.now()-1;
 r=await m(D,"sync:push",{ops:[{opId:id(),kind:"delete",table:"sessions",id:ses,ts:Date.now()}]});
 const ch=(await pull(D,t3)).filter((c:any)=>[ses,blk,st].includes(c.id));
 ok("M3 delete session cascades blocks+unseen set", r[0].status==="ok" && ch.length===3 && ch.every((c:any)=>c.row.deletedAt!=null), ch.map((c:any)=>c.table));
 // delete block alone cascades its sets
 const ses2=id(),blk2=id(),st2=id();
 await m(D,"sync:push",{ops:[{opId:id(),kind:"put",table:"sessions",id:ses2,row:{id:ses2,startedAt:now2},ts:now2},{opId:id(),kind:"put",table:"session_exercises",id:blk2,row:{id:blk2,sessionId:ses2,exerciseId:ex,orderIndex:0},ts:now2}]});
 await m(D,"sessions:logSet",{row:{id:st2,sessionExerciseId:blk2,setNo:1,weightKg:60,reps:5}});
 await m(D,"sync:push",{ops:[{opId:id(),kind:"delete",table:"session_exercises",id:blk2,ts:Date.now()}]});
 const s2:any=(await pull(D,0)).find((c:any)=>c.id===st2)?.row; ok("M3 delete block cascades unseen set", s2?.deletedAt!=null);
 // routine cascade
 const ro=id(),re=id(),rs=id();
 await m(D,"sync:push",{ops:[{opId:id(),kind:"put",table:"routines",id:ro,row:{id:ro,name:"R"},ts:now2},{opId:id(),kind:"put",table:"routine_exercises",id:re,row:{id:re,routineId:ro,exerciseId:ex,orderIndex:0},ts:now2},{opId:id(),kind:"put",table:"routine_sets",id:rs,row:{id:rs,routineExerciseId:re,setNo:1},ts:now2}]});
 await m(D,"sync:push",{ops:[{opId:id(),kind:"delete",table:"routines",id:ro,ts:Date.now()}]});
 const rc=(await pull(D,0)).filter((c:any)=>[ro,re,rs].includes(c.id)); ok("M3 delete routine cascades exercises+sets", rc.length===3&&rc.every((c:any)=>c.row.deletedAt!=null), rc.length);
}
// M5: own published exercise appears via by_created_by snapshot
{const nm="wp0c published "+Date.now();
 const pubId:any=await m(D,"exercises:publish",{id:id(),name:nm}).catch((e:any)=>e.message);
 const pg:any=await q(D,"sync:snapshotPage",{table:"exercises",published:true,paginationOpts:{numItems:300,cursor:null}});
 const own:any=await q(D,"sync:snapshotPage",{table:"exercises",paginationOpts:{numItems:300,cursor:null}});
 ok("M5 snapshot includes own published exercise (ownerId null, createdBy me)", pg.page.some((e:any)=>e.name===nm&&e.ownerId===null) && !own.page.some((e:any)=>e.name===nm), typeof pubId==="string"?pg.page.length:pubId);
 const other:any=await q(C,"sync:snapshotPage",{table:"exercises",published:true,paginationOpts:{numItems:300,cursor:null}});
 ok("M5 other user does not see it", other.page.length===0);
}
// m1 error codes
{const rr:any=await m(D,"sync:push",{ops:[{opId:id(),kind:"put",table:"set_logs",id:id(),row:{sessionExerciseId:"nope",setNo:1},ts:now},{opId:id(),kind:"put",table:"machines",id:id(),row:{name:"m",photoPath:"nofile"},ts:now}]});
 ok("m1 codes: PARENT_MISSING vs FILE_NOT_FOUND", rr[0].code==="PARENT_MISSING"&&rr[1].code==="FILE_NOT_FOUND", rr.map((x:any)=>x.code+":"+(x.message??"").slice(0,50)));
}
// sync_log cleanup in purgeTestUser
{const ac=adminClient(); const before:any=await (ac as any).mutation("admin:purgeTestUser",{sub:SA,budget:5000}); let tot=before; while(tot>0){tot=await (ac as any).mutation("admin:purgeTestUser",{sub:SA,budget:5000}); if(tot===0)break;}
 console.log("purged test user", SA); }
console.log(fails?"FAILS "+fails:"ALL PASS");
