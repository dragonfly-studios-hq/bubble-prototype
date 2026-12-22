// Browser contract check: the real bundled SDK talks only to a loopback provider fixture.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createServer}=require('node:http'),{execFileSync}=require('node:child_process');
const {inBrowser,root}=require('./browser.cjs');
const {PGlite}=require('@electric-sql/pglite'),{setupDb}=require('./pglite-db.cjs');

async function run(){
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bubble-account-build-'));
  const email='alice@example.test',neighbor='neighbor@example.test',db=new PGlite();
  const users={[email]:'00000000-0000-4000-8000-000000000001',[neighbor]:'00000000-0000-4000-8000-000000000002'};
  const sessionId=address=>'fixture-'+users[address];
  const calls={get_account:['p_invite_token'],save_profile:['p_name'],create_bubble:['p_name','p_description','p_request'],create_invite:['p_bubble','p_email'],accept_invite:['p_token','p_invitation'],revoke_invite:['p_invitation']};
  let redirect,signup,exchanged=false;
  const server=createServer(async(req,res)=>{
    res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Headers','*');
    res.setHeader('Access-Control-Allow-Methods','POST,OPTIONS');
    if(req.method==='OPTIONS'){res.writeHead(204).end();return;}
    let raw='';for await(const chunk of req)raw+=chunk;
    const data=raw?JSON.parse(raw):{},url=new URL(req.url,'http://localhost');
    let reply=null;
    if(url.pathname==='/auth/v1/otp'){signup=data;redirect=url.searchParams.get('redirect_to');reply={};}
    else if(url.pathname==='/auth/v1/token'&&data.auth_code==='fixture-callback'&&data.code_verifier&&Object.hasOwn(users,signup.email)){
      const address=signup.email;
      await db.query('insert into auth.users values ($1,$2,now()) on conflict do nothing',[users[address],address]);
      exchanged=true;reply={access_token:sessionId(address),refresh_token:'local-fixture-refresh',expires_in:3600,token_type:'bearer',
        user:{id:users[address],aud:'authenticated',email:address}};
    }else{
      const address=Object.keys(users).find(e=>req.headers.authorization==='Bearer '+sessionId(e));
      if(!address){res.writeHead(401).end();return;}
      const name=url.pathname.split('/').at(-1);
      if(Object.hasOwn(calls,name)){
        try{reply=await db.transaction(async tx=>{
          await tx.exec('set local role authenticated');await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[users[address]]);
          const args=calls[name].map(k=>data[k]);
          return (await tx.query(`select public.${name}(${args.map((_,i)=>'$'+(i+1))}) as value`,args)).rows[0].value;
        });}catch(err){res.writeHead(400,{'Content-Type':'application/json'}).end(JSON.stringify({message:err.message}));return;}
      }else if(url.pathname!=='/auth/v1/logout'){
        res.writeHead(404).end();return;
      }
    }
    res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(reply));
  });
  try{
    await setupDb(db);
    await new Promise((ok,no)=>server.once('error',no).listen(0,'127.0.0.1',ok));
    execFileSync('python3',['tools/package-site.py','--output',tmp],{cwd:root,env:{PATH:process.env.PATH,
      BUBBLE_SUPABASE_URL:`http://127.0.0.1:${server.address().port}`,BUBBLE_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_localfixture'}});
    await inBrowser(async({rpc,evaluate,url})=>{
      const wait=async expr=>{
        for(let i=0;i<150;i++){if(await evaluate(expr))return;await new Promise(ok=>setTimeout(ok,30));}
        throw Error('Timed out: '+expr+' / '+await evaluate('document.body.innerText'));
      };
      const submit=(form,field,value)=>evaluate(`(()=>{const f=document.querySelector('[data-form="${form}"]');f.elements.${field}.value=${JSON.stringify(value)};f.requestSubmit()})()`);
      assert.equal(await evaluate('typeof BubbleDemo'),'undefined');
      await submit('login','email',email);await wait(`document.querySelector('#account-status').textContent.includes('Check your email')`);
      assert.equal(signup.email,email);assert.equal(signup.create_user,true);assert.ok(signup.code_challenge);
      const target=new URL(redirect);assert.equal(target.pathname,'/bubble/account.html');target.searchParams.set('code','fixture-callback');
      await rpc('Page.navigate',{url:target.href});await wait(`document.querySelector('[data-form=profile]')`);
      assert.ok(exchanged);assert.equal(await evaluate('location.search'),'');
      await submit('profile','name','Alice');await wait(`document.body.innerText.includes('No bubbles yet')`);
      await submit('create','name','Block picnic');await wait(`document.querySelector('[data-form=invite]')`);
      await submit('invite','email','neighbor@example.test');await wait(`document.querySelector('input[readonly]')`);
      const invite=await evaluate(`document.querySelector('input[readonly]').value`);assert.ok(invite.startsWith(url+'account.html?invite='));
      await evaluate(`document.querySelector('[data-action=sign-out]').click()`);await wait(`document.querySelector('[data-form=login]')`);
      await rpc('Page.navigate',{url:invite});await wait(`document.body.innerText.includes('invitation was sent to')`);
      await submit('login','email',neighbor);await wait(`document.querySelector('#account-status').textContent.includes('Check your email')`);
      const target2=new URL(redirect);target2.searchParams.set('code','fixture-callback');
      await rpc('Page.navigate',{url:target2.href});await wait(`document.querySelector('[data-form=profile]')`);
      await submit('profile','name','Bob');await wait(`document.querySelector('[data-form=accept]')`);
      assert.match(await evaluate('document.body.innerText'),/No bubbles yet/);
      await evaluate(`document.querySelector('[data-form=accept]').requestSubmit()`);await wait(`document.body.innerText.includes('Members: Alice, Bob')`);
      assert.equal(await evaluate(`!!document.querySelector('[data-form=invite]')`),false);
      await rpc('Page.navigate',{url:url+'#/b/landers-st'});await wait(`document.querySelector('.hero h1')?.textContent==='Landers St'`);
      assert.ok(await evaluate(`location.pathname.endsWith('/demo.html')`));
    },{site:path.join(tmp,'site'),start:'',ready:'[data-form=login]'});
    console.log('Packaged account browser contract passed (local provider fixture).');
  }finally{server.close();await db.close();fs.rmSync(tmp,{recursive:true,force:true});}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
