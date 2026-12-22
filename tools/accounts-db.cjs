const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');

async function setupDb(db){
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
  await db.exec(await fs.readFile(path.join(__dirname,'../supabase/migrations/202612200001_accounts.sql'),'utf8'));
}
async function run(){
  const db=new PGlite();
  const [admin,neighbor,outsider,unverified]=[1,2,3,4].map(n=>`00000000-0000-4000-8000-00000000000${n}`);
  const as=async id=>{await db.exec('set role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);};
  const call=async(name,...args)=>(await db.query(`select public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) as value`,args)).rows[0].value;
  const state=()=>call('bubble_account');
  try{
    await setupDb(db);
    await db.query(`insert into auth.users values ($1,'admin@example.test',now()),($2,'neighbor@example.test',now()),
      ($3,'outsider@example.test',now()),($4,'unverified@example.test',null)`,[admin,neighbor,outsider,unverified]);
    await db.exec('set role anon');await assert.rejects(state,/permission denied/);
    await as(unverified);await assert.rejects(()=>call('bubble_save_name','Nope'),/verified email/);
    await as(admin);assert.deepEqual((await state()).bubbles,[]);await assert.rejects(()=>call('bubble_create','Block'),/display name/);
    await call('bubble_save_name','Alice');const b=await call('bubble_create','Block');
    assert.deepEqual((await state()).bubbles[0].members,['Alice']);
    const invite=()=>call('bubble_invite',b,'  NEIGHBOR@example.test ');
    const first=await invite();await call('bubble_revoke',first);
    const second=await invite(),third=await invite();assert.notEqual(second,third);
    await as(outsider);await call('bubble_save_name','Charlie');assert.deepEqual((await state()).invites,[]);
    await assert.rejects(()=>call('bubble_accept',third),/No active invitation/);
    await assert.rejects(()=>call('bubble_revoke',third),/No invitation available/);
    await assert.rejects(invite,/Only the bubble admin/);
    await assert.rejects(()=>db.query('select * from bubble_private.invites'),/permission denied/);
    await as(neighbor);assert.equal((await state()).invites[0].id,third);assert.deepEqual((await state()).bubbles,[]);
    await assert.rejects(()=>call('bubble_accept',third),/display name/);await call('bubble_save_name','Bob');
    for(const id of [first,second])await assert.rejects(()=>call('bubble_accept',id),/No active invitation/);
    await db.exec('reset role');await db.query("update bubble_private.invites set expires_at=now()-interval '1 second' where id=$1",[third]);
    await as(neighbor);assert.deepEqual((await state()).invites,[]);await assert.rejects(()=>call('bubble_accept',third),/No active invitation/);
    await as(admin);const active=await invite();
    await as(neighbor);await call('bubble_accept',active);await assert.rejects(()=>call('bubble_accept',active),/No active invitation/);
    await as(admin);await call('bubble_invite',b,'someone@example.test');assert.equal((await state()).bubbles[0].sent.length,1);
    assert.deepEqual((await state()).bubbles[0].members,['Alice','Bob']);await assert.rejects(invite,/already a member/);
    await as(neighbor);const mine=(await state()).bubbles[0];assert.equal(mine.isAdmin,false);assert.deepEqual(mine.sent,[]);
    await assert.rejects(()=>call('bubble_invite',b,'another@example.test'),/Only the bubble admin/);
    await as(outsider);assert.deepEqual((await state()).bubbles,[]);
    console.log('Account and invitation database checks passed.');
  }finally{await db.close();}
}
module.exports={setupDb};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
