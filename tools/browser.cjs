// Offline design tooling; the prototype itself needs no server or runtime.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process'),{createServer}=require('node:http');
const root=path.resolve(__dirname,'..');
async function inBrowser(fn,{site=process.env.BUBBLE_SITE_DIR||root,start='#/home',ready='.directory-card'}={}) {
  const mime={html:'text/html',css:'text/css',js:'text/javascript',svg:'image/svg+xml',webm:'video/webm',png:'image/png',webmanifest:'application/manifest+json'};
  const server=createServer((req,res)=>{
    const match=/^\/bubble\/((?:(?:assets|vendor)\/)?[\w-]+\.(html|css|js|svg|webm|png|webmanifest))?$/.exec(req.url.split('?')[0]);
    if(!match){res.writeHead(404).end();return;}
    const file=path.join(site,match[1]||'index.html');
    fs.readFile(file,(err,body)=>{if(err)res.writeHead(404).end();else res.writeHead(200,{'Content-Type':mime[match[2]||'html']}).end(body);});
  });
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  const url=`http://127.0.0.1:${server.address().port}/bubble/`;
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'bubble-design-'));
  const chrome=spawn(process.env.CHROME_BIN||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',[
    '--headless=new','--disable-sync','--disable-background-networking','--disable-gpu','--no-default-browser-check',
    '--no-first-run','--remote-debugging-pipe','--user-data-dir='+profile,'about:blank'
  ],{stdio:['ignore','ignore','ignore','pipe','pipe']});
  const pending=new Map(),errors=[];let serial=0,buf='',session;
  const stopped=new Promise(resolve=>chrome.once('close',resolve));
  function fail(err){for(const {reject} of pending.values())reject(err);pending.clear();}
  chrome.on('error',fail);chrome.on('close',()=>fail(Error('Chrome exited.')));
  chrome.stdio[4].setEncoding('utf8');
  chrome.stdio[4].on('data',d=>{
    buf+=d;let i;
    while((i=buf.indexOf('\0'))>=0){
      const m=JSON.parse(buf.slice(0,i));buf=buf.slice(i+1);
      if(m.method==='Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);
      const callback=pending.get(m.id);if(!callback)continue;
      pending.delete(m.id);m.error?callback.reject(Error(m.error.message)):callback.resolve(m.result);
    }
  });
  const rpc=(method,params={},sessionId=session)=>new Promise((resolve,reject)=>{
    const id=++serial;pending.set(id,{resolve,reject});chrome.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
  });
  const evaluate=async expression=>{
    const r=await rpc('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
    return r.result.value;
  };
  const size=(width,height)=>rpc('Emulation.setDeviceMetricsOverride',{width,height,mobile:false,deviceScaleFactor:1});
  const watchdog=setTimeout(()=>{fail(Error('Browser operation timed out.'));chrome.kill();},60000);
  try{
    const {targetId}=await rpc('Target.createTarget',{url:'about:blank'});
    ({sessionId:session}=await rpc('Target.attachToTarget',{targetId,flatten:true}));
    await rpc('Runtime.enable');await size(1360,960);
    await rpc('Page.navigate',{url:url+start});
    const loaded=`!!document.querySelector(${JSON.stringify(ready)})`;
    for(let i=0;i<100&&!await evaluate(loaded);i++)await new Promise(r=>setTimeout(r,40));
    if(!await evaluate(loaded))throw Error('Page did not render: '+errors.join('; '));
    await fn({rpc,evaluate,size,url});
    if(errors.length)throw Error(errors.join('\n'));
  }finally{
    clearTimeout(watchdog);chrome.kill();await stopped;server.close();
    fs.rmSync(profile,{recursive:true,force:true,maxRetries:8,retryDelay:100});
  }
}
module.exports={inBrowser,root};
