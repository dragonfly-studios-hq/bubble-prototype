const fs=require('node:fs'),path=require('node:path');
const {inBrowser,root}=require('./browser.cjs');

// Capture the rendered layout as vector layers, not a flattened screenshot.
function artboard(selector,assets) {
  const node=document.querySelector(selector);
  if(selector==='dialog')node.style.maxHeight='none';
  const origin=node.getBoundingClientRect(),width=selector==='dialog'?Math.ceil(origin.width):innerWidth,
    height=selector==='dialog'?Math.ceil(origin.height):innerHeight;
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  const n=v=>Math.round(v*100)/100;
  const ink=c=>c&&c!=='rgba(0, 0, 0, 0)'&&c!=='transparent';
  const rect=(x,y,w,h,r,fill,attr='')=>`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(r)}" fill="${fill}" ${attr}/>`;
  let serial=0,defs='';
  function paintText(node,style) {
    let rows=[];
    for(const word of node.textContent.matchAll(/\S+/gu)) {
      const r=document.createRange();r.setStart(node,word.index);r.setEnd(node,word.index+word[0].length);
      const box=r.getBoundingClientRect();
      if(!box.width||box.bottom<origin.top||box.top>=origin.top+height)continue;
      let value=word[0];if(style.textTransform==='uppercase')value=value.toUpperCase();
      const last=rows.at(-1);
      if(last&&Math.abs(last.top-box.top)<1)last.value+=' '+value;
      else rows.push({left:box.left,top:box.top,height:box.height,value});
    }
    const slant=style.fontStyle==='normal'?'':` font-style="${esc(style.fontStyle)}"`;
    return rows.map(({left,top,height,value})=>`<text x="${n(left-origin.left)}" y="${n(top-origin.top+height*.79)}" font-family="${esc(style.fontFamily)}"${slant} font-size="${parseFloat(style.fontSize)}" font-weight="${style.fontWeight}" letter-spacing="${style.letterSpacing==='normal'?0:parseFloat(style.letterSpacing)}" fill="${style.color}">${esc(value)}</text>`).join('');
  }
  function embed(markup,x,y,w,h,color) {
    const doc=new DOMParser().parseFromString(markup,'image/svg+xml'),svg=doc.documentElement;
    svg.setAttribute('x',n(x));svg.setAttribute('y',n(y));svg.setAttribute('width',n(w));svg.setAttribute('height',n(h));
    const ids=new Map([...svg.querySelectorAll('[id]')].map(e=>[e.id,'art'+(++serial)]));
    for(const el of [svg,...svg.querySelectorAll('*')]){
      for(const a of [...el.attributes]){
        let value=a.value;
        if(a.name==='id')value=ids.get(value)||value;
        else if(a.localName==='href'&&ids.has(value.slice(1)))value='#'+ids.get(value.slice(1));
        else value=value.replace(/url\(#([^)]+)\)/g,(m,id)=>`url(#${ids.get(id)||id})`);
        a.value=value.replace(/currentColor/g,color);
      }
    }
    return new XMLSerializer().serializeToString(svg);
  }
  function walk(el) {
    const c=getComputedStyle(el),b=el.getBoundingClientRect(),x=b.left-origin.left,y=b.top-origin.top,w=b.width,h=b.height;
    if(c.display==='none'||c.visibility==='hidden'||!w||!h||y>=height||y+h<=0||x>=width||x+w<=0)return '';
    if(el.tagName.toLowerCase()==='svg')return embed(new XMLSerializer().serializeToString(el),x,y,w,h,c.color);
    if(el instanceof HTMLImageElement||el instanceof HTMLVideoElement){
      const asset=assets[el.getAttribute('src')]||assets[el.getAttribute('poster')];
      return asset?embed(asset,x,y,w,h,c.color):'';
    }
    const radius=c.borderTopLeftRadius.includes('%')?Math.min(w,h)/2:parseFloat(c.borderTopLeftRadius)||0;
    let fill=c.backgroundColor,body='';
    if(c.backgroundImage.startsWith('linear-gradient')){
      const colors=c.backgroundImage.match(/rgba?\([^)]*\)|#[0-9a-f]{3,8}/gi)||[];
      if(colors.length){const id='wash'+(++serial);defs+=`<linearGradient id="${id}" x2="1" y2=".3">${colors.map((v,i)=>`<stop offset="${n(i/(colors.length-1))}" stop-color="${v}"/>`).join('')}</linearGradient>`;fill=`url(#${id})`;}
    }
    if(ink(fill))body+=rect(x,y,w,h,radius,fill);
    if(parseFloat(c.borderTopWidth)&&c.borderTopWidth===c.borderBottomWidth&&c.borderTopWidth===c.borderLeftWidth){
      body+=rect(x+.5,y+.5,Math.max(0,w-1),Math.max(0,h-1),radius,'none',`stroke="${c.borderTopColor}" stroke-width="${parseFloat(c.borderTopWidth)}"`);
    }else{
      if(parseFloat(c.borderBottomWidth))body+=rect(x,y+h-parseFloat(c.borderBottomWidth),w,parseFloat(c.borderBottomWidth),0,c.borderBottomColor);
      if(parseFloat(c.borderTopWidth))body+=rect(x,y,w,parseFloat(c.borderTopWidth),0,c.borderTopColor);
    }
    if(el.matches('input[type=checkbox]')){
      body+=rect(x,y,w,h,3,el.checked?'#6542ac':'white','stroke="#aa9bb5"');
      if(el.checked)body+=`<text x="${n(x+2)}" y="${n(y+h-2)}" font-size="${n(h)}" fill="white">✓</text>`;
    }else if(el.matches('input,textarea,select')){
      const v=el.tagName==='SELECT'?el.selectedOptions[0]?.textContent:el.type==='file'?'Choose file…':el.value||el.placeholder||(el.type==='date'?'mm/dd/yyyy':el.type==='time'?'--:--':'');
      if(v)body+=`<text x="${n(x+11)}" y="${n(y+Math.min(h/2+5,23))}" font-family="Arial" font-size="13" fill="${c.color}">${esc(v)}</text>`;
    }else for(const child of el.childNodes){
      if(child.nodeType===Node.TEXT_NODE)body+=paintText(child,c);
      else if(child.nodeType===Node.ELEMENT_NODE)body+=walk(child);
    }
    const name=el.getAttribute('aria-label')||el.id||(typeof el.className==='string'&&el.className.split(' ')[0])||el.localName;
    return body?`<g id="${esc(name.replace(/[^\w-]/g,'-'))}-${++serial}">${body}</g>`:'';
  }
  const content=walk(node);if(selector==='dialog')node.style.maxHeight='';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs>${defs}</defs>${rect(0,0,width,height,0,'#f8f6fa')}${content}</svg>\n`;
}

async function run({rpc,evaluate,size}) {
  const assets=Object.fromEntries(['bubble-wordmark','stoop','coast','pancakes','run-loop'].map(k=>[`assets/${k}.svg`,fs.readFileSync(path.join(root,'assets',k+'.svg'),'utf8')]));
  const click=a=>evaluate(`document.querySelector('dialog[open] [data-do="${a}"], [data-do="${a}"]:not(dialog *)').click()`);
  const frame=async(name,selector='dialog')=>{
    await evaluate('document.fonts.ready.then(()=>Promise.all([...document.images].map(i=>i.decode())))');
    const svg=await evaluate(`(${artboard.toString()})(${JSON.stringify(selector)},${JSON.stringify(assets)})`);
    fs.writeFileSync(path.join(root,'frames',name+'.svg'),svg);
  };
  await size(1360,1260);await frame('23-home','.shell');await size(1360,960);
  fs.writeFileSync(path.join(root,'preview.png'),Buffer.from((await rpc('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await click('inbox');await frame('25-messages','.shell');await click('dm:Nina');await frame('26-direct-message','.shell');await click('home');
  await click('bubble:landers-st');await size(1360,1260);await frame('01-bubble-feed','.shell');await size(1360,960);
  await click('profile:Utkarsh');await frame('19-my-profile');await click('profile-edit');await frame('20-edit-profile');await click('close');
  await click('profile:Maria');await frame('21-member-profile');await click('shared-bubbles');await frame('22-shared-bubbles');await click('close');
  await click('compose');
  await click('activity:ate');await evaluate(`(()=>{const f=document.querySelector('#post-form').elements;f.subject.value='Marufuku Ramen';f.body.value='The broth was amazing.';f.body.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await frame('02-activity-post');await click('close');
  await click('thread:ramen');await frame('03-conversation');await click('close');
  await click('details:members');await frame('04-members');
  await click('edit-members');await frame('14-edit-members');await click('remove-member:John');await frame('15-remove-member');await click('edit-members');await click('details:members');
  await click('leave-bubble');await frame('16-leave-bubble');await click('details:members');await click('end-bubble');await frame('17-end-bubble');await click('details:members');
  await click('details:recommendations');await frame('05-recommendation-history');
  await click('details:history');await frame('06-plan-history');await click('close');
  await click('tab:recommendations');await frame('24-bubble-recommendations','.shell');
  await click('tab:plans');await frame('07-bubble-plans','.shell');
  await click('plan-new');
  await evaluate(`(()=>{const f=document.querySelector('#plan-form').elements;f.title.value='The Friday stoop';f.starts.value='2026-06-12';f.time.value='18:00';f.place.value='Landers Street, front steps';f.repeat.value='weekly';f.repeat.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await frame('18-repeat-plan');await click('close');
  await click('plan:stoop');await frame('08-dinner-plan');await click('link-pictures');await frame('09-link-pictures');await click('close');
  await click('plan:coast');await frame('10-trip-dates');await click('close');
  await click('tab:feed');await size(390,844);await frame('11-mobile-feed','.shell');
  await evaluate(`document.querySelector('#mobile-tabs [href="#/bubbles"]').click()`);
  await evaluate(`new Promise(resolve=>{if(document.querySelector('.bubbles-screen'))resolve();else window.addEventListener('hashchange',resolve,{once:true})})`);
  await frame('12-mobile-bubbles','.shell');await click('bubble:landers-st');
  await click('compose');
  const {root:doc}=await rpc('DOM.getDocument'),{nodeId}=await rpc('DOM.querySelector',{nodeId:doc.nodeId,selector:'#post-media'});
  await rpc('DOM.setFileInputFiles',{nodeId,files:[path.join(root,'assets','coast.svg')]});
  await evaluate(`(async()=>{const el=document.querySelector('#post-attachments');if(!el.firstChild)await new Promise(resolve=>{const o=new MutationObserver(()=>{o.disconnect();resolve();});o.observe(el,{childList:true});});document.querySelector('[name=body]').value='A postcard from the coast.';})()`);
  assets[await evaluate(`document.querySelector('#post-attachments img').src`)]=assets['assets/coast.svg'];
  await frame('13-captioned-media');
}
inBrowser(run).catch(err=>{console.error(err);process.exitCode=1;});
