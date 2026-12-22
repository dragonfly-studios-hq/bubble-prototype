'use strict';
(() => {
  const {me,people,account,menus,verdicts,bubbles,dmThreads,post,plan,frequencies,repeatPlan}=BubbleDemo;
  const {icon,portrait}=BubbleArt;
  const $=s=>document.querySelector(s), panel=$('#panel'), sheet=$('#sheet');
  const esc=v=>String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const start=Date.now();let demoStart=new Date('2026-06-10T18:45:00').getTime();
  const now=()=>new Date(demoStart+Date.now()-start);
  const monthDay=d=>new Date(d+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'});
  const range=(a,b)=>a===b?monthDay(a):`${monthDay(a)} – ${monthDay(b)}`;
  const fullDates=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric'});
  const clock=t=>new Date('2026-06-10T'+t).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
  const when=s=>{const d=new Date(s);return (d.toDateString()===now().toDateString()?'Today':d.toLocaleDateString('en-US',{month:'short',day:'numeric'}))+' · '+d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});};
  const past=p=>new Date((p.slots.length?p.slots.map(s=>s[1]).sort().at(-1):p.ends)+'T23:59:59')<now();
  const sortedPosts=()=>[...bubble.posts].sort((a,b)=>new Date(b.when)-new Date(a.when));
  const recommendations=()=>sortedPosts().filter(p=>p.type&&p.verdict);
  const upcoming=()=>bubble.plans.filter(p=>!past(p)).sort((a,b)=>a.starts.localeCompare(b.starts)||a.time.localeCompare(b.time));
  function nextPlans() {
    const seen=new Set();
    return upcoming().filter(p=>{
      if(!p.series)return true;
      if(seen.has(p.series.id))return false;
      seen.add(p.series.id);return true;
    });
  }
  const seriesLabel=p=>`${frequencies[p.series.frequency]} · ${p.number} of ${p.series.count}`;
  const byPost=id=>bubble.posts.find(p=>p.id===id), byPlan=id=>bubble.plans.find(p=>p.id===id);
  const ava=(who,mini=false)=>`<span aria-hidden="true" class="avatar${mini?' mini':''}">${people[who].photo?`<img alt="" src="${esc(people[who].photo)}">`:portrait(who,people[who].color)}</span>`;
  const tabs={feed:'Feed',plans:'Plans',recommendations:'Recommendations'};
  const bPath=(b,view='feed')=>`#/b/${b.id}${view==='feed'?'':'/'+view}`;
  function btn(act,html,cls='',attrs='') {
    const [verb,arg]=act.split(':');
    const href=verb==='home'?'#/home':verb==='profile'?`#/people/${arg}`:verb==='bubble'?`#/b/${arg}`:
      verb==='inbox'?'#/messages':verb==='dm-new'?'#/messages/new':verb==='dm'?`#/messages/${arg}`:
      verb==='tab'?bPath(bubble,arg):verb==='plan'||verb==='thread'?`${bPath(bubble)}/${verb==='plan'?'plan':'post'}/${arg}`:null;
    return href?`<a href="${esc(href)}" class="${cls}" data-do="${esc(act)}" ${attrs}>${html}</a>`:
      `<button type="button" class="${cls}" data-do="${esc(act)}" ${attrs}>${html}</button>`;
  }
  const profileLink=(who,html,cls='byline')=>btn('profile:'+who,html,cls,`aria-label="Open ${who===me?'my':esc(people[who].name)+'’s'} profile"`);
  const pressed=v=>`aria-pressed="${v}"`;
  const empty=t=>`<p class="empty">${esc(t)}</p>`;
  const stack=names=>`<span aria-hidden="true" class="stack">${names.slice(0,3).map(n=>ava(n,true)).join('')}</span>`;
  const dateTile=d=>`<span class="date-tile"><small>${monthDay(d).split(' ')[0].toUpperCase()}</small><b>${Number(d.slice(-2))}</b></span>`;
  const typeStamp=(t,label)=>`<span class="stamp ${t}">${icon(menus[t].icon,15)} ${esc(label||menus[t].title)}</span>`;
  const verdict=(v,target)=>v?`<span class="verdict v${verdicts.indexOf(v)}">${['✦','≈','−','≈'][verdicts.indexOf(v)]} &nbsp;${esc(v)}${target?' · '+esc(target):''}</span>`:'';
  const neutralUrl=s=>{try {const url=new URL(s);return url.protocol==='https:' ? url.href : null;}catch{return null;}};
  const mapUrl=p=>p.map||`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.place)}`;
  const media=m=>!m?'':m.kind==='video'?`<video class="attachment" controls playsinline preload="none" ${m.poster?`poster="${esc(m.poster)}"`:''} src="${esc(m.src)}" aria-label="${esc(m.name)}"></video>`:`<img class="attachment" src="${esc(m.src)}" alt="${esc(m.name)}">`;
  const postMedia=p=>p.attachments||(p.media?[p.media]:[]);
  const myBubbles=()=>bubbles.filter(b=>b.members.includes(me));
  const canMessage=who=>who!==me&&Object.hasOwn(people,who)&&(dmThreads.has(who)||myBubbles().some(b=>b.members.includes(who)));
  const connections=new Map([['Maria','Friend']]),connectionOptions=['Just met','Acquaintance','Friend','Close friend','Family'];
  let returnFromProfile=null,messageView=null;
  let bubble=myBubbles()[0], page='home', tab='feed', activePost=null, activePlan=null, draft=null, timer;
  let storageAvailable=true;
  const isAdmin=()=>bubble?.admin===me && bubble.members.includes(me);
  const key=()=>`local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,10)}`;
  const basePath=()=>page==='messages'?'#/messages'+(messageView?'/'+messageView:''):page==='bubble'?bPath(bubble,tab):'#/'+page;
  const pageNames={home:'Your people, lately',bubbles:'Your bubbles',profile:'My profile'};
  const pageTitle=()=>(page==='messages'?(messageView==='new'?'New message':messageView?people[messageView].name+' · Messages':'Messages'):pageNames[page]||bubble.name+(tab==='feed'?'':' · '+tabs[tab]))+' · Bubble';
  function setPath(hash,replace=false) {
    if(location.hash!==hash)history[replace?'replaceState':'pushState']({base:basePath()},'',hash);
  }
  function storageWarning(message) {
    const banner=$('#storage-warning');banner.hidden=false;banner.textContent=message;
  }
  async function persist() {
    if(!storageAvailable)return;
    try{await BubbleStore.write({bubbles,profile:people[me],connections:[...connections],dmThreads:[...dmThreads],clock:now().getTime()});}
    catch(e){storageWarning('This browser could not save your latest changes. They may be lost on refresh.');console.warn('Bubble save:',e);}
  }
  function notice(s) {
    clearTimeout(timer);$('#status').textContent=s;timer=setTimeout(()=>$('#status').textContent='',2400);
  }
  function bubbleRow(b,caption,selected=false) {
    return btn(`bubble:${b.id}`,
      `${badge(b)}
      <span><strong>${esc(b.name)}</strong><small>${esc(caption)}</small></span>`,
      `bubble-link ${selected?'selected':''}`,selected?'aria-current="true"':'');
  }
  function bubbleList() {
    const mine=myBubbles();
    return `<nav class="bubble-list" aria-label="Bubble memberships">${mine.length?mine.map(b=>bubbleRow(b,`${b.members.length} members`,b===bubble)).join(''):empty('No bubbles yet.')}</nav>`;
  }
  function selectBubble(next,view='feed') {
    page=next?'bubble':'home';bubble=next;tab=view;draft=null;activePost=activePlan=null;returnFromProfile=null;
    if(panel.open)panel.close();
    sheet.replaceChildren();setPath(basePath());paint();window.scrollTo(0,0);
  }
  function postCard(p,inThread=false) {
    const liked=p.hearts.includes(me);
    return `<article class="post" aria-label="Post by ${esc(p.author)}">
      <div class="post-head">${profileLink(p.author,ava(p.author)+`<span class="meta"><strong>${esc(p.author)}</strong>${esc(when(p.when))}</span>`)}${p.type?typeStamp(p.type,p.activityLabel):''}</div>
      ${p.type?`<h3>${esc(p.title||((p.lead||(p.type==='ate'?'Ate at':menus[p.type].title))+' '+p.subject))}</h3>${p.with?`<div class="with">with ${esc(p.with)}</div>`:''}`:''}
      ${p.item?itemLinks(p.item):''}${p.body?`<p>${esc(p.body)}</p>`:''}${verdict(p.verdict,p.target)}${postMedia(p).map(media).join('')}
      ${(inThread||p.verdict)&&p.type&&p.author===me?btn('edit-verdict:'+p.id,'Edit recommendation','link-btn'):''}
      <div class="post-actions">${btn('heart:'+p.id,icon('heart',16)+` ${p.hearts.length}`,'reaction',pressed(liked)+` aria-label="${liked?'Remove':'Add'} heart on ${esc(p.author)}’s post"`)}
      ${inThread?`<small class="sub">${p.replies.length} ${p.replies.length===1?'reply':'replies'}</small>`:btn('thread:'+p.id,icon('message',16)+' '+(p.replies.length?p.replies.length+' '+(p.replies.length===1?'reply':'replies'):'Reply'),'reaction')}</div>
      ${!inThread&&p.replies.length?btn('thread:'+p.id,`<strong>${esc(p.replies.at(-1).author)}</strong> ${esc(p.replies.at(-1).body)}`,'reply-preview'):''}</article>`;
  }
  function planRow(p) {
    return btn('plan:'+p.id,dateTile(p.starts)+`<span><strong>${esc(p.title)}</strong><small class="meta-line">${esc(range(p.starts,p.ends))} · ${esc(clock(p.time))}${p.series?' · '+seriesLabel(p):p.slots.length?' · Date poll':''}</small></span><span class="end-icon">${icon('chevron',16)}</span>`,'card plan-row');
  }
  function feature(p) {
    return btn('plan:'+p.id, (p.pictures[0]?.kind==='photo'?`<img src="${esc(p.pictures[0].src)}" alt="">`:'')+
      `<div class="feature-body"><p class="eyebrow">${p.series?seriesLabel(p):p.slots.length?'Picking a weekend':'Next gathering'}</p><p class="display">${esc(p.title)}</p>
      <span class="meta-line">${icon('calendar',14)} ${esc(range(p.starts,p.ends))} · ${esc(clock(p.time))}</span>
      <span class="link-btn">Open plan ${icon('arrow',15)}</span></div>`,'card feature-card');
  }
  function feedView() {
    return `<div class="section-top"><h2>Bubble feed</h2><small>${icon('clock',13)} Newest first</small></div>
      <div class="compose-bar">${btn('compose',icon('message',16)+' Create post','primary')}${btn('plan-new',icon('calendar',16)+' Create plan','secondary')}</div>
      ${sortedPosts().map(p=>postCard(p)).join('')||empty('Your bubble is ready. Be the first to share something.')}`;
  }
  const badge=b=>`<span class="bubble-badge ${esc(b.theme)}" aria-hidden="true">${esc(b.name.split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase())}</span>`;
  function directoryView(standalone=false){
    const mine=myBubbles(),heading=standalone?'h1':'h2';
    return `<section class="${standalone?'bubbles-screen':'home-section'}"><div class="section-top"><${heading}>Your bubbles <span class="count">${mine.length}</span></${heading}>${btn('new-bubble',icon('plus',15)+' New bubble','secondary')}</div>
      <div class="directory">${mine.map(b=>`<a class="directory-card" href="${bPath(b)}">${badge(b)}<small>${esc(b.kind)}</small><h3>${esc(b.name)}</h3><p>${esc(b.intro||'A private circle for your people.')}</p><footer>${stack(b.members)} ${b.members.length} members <span>↗</span></footer></a>`).join('')||empty('No bubbles yet. Start one with a friend.')}</div></section>`;
  }
  function homeView() {
    const mine=myBubbles(),recent=mine.flatMap(b=>b.posts.map(p=>({b,p}))).sort((a,b)=>new Date(b.p.when)-new Date(a.p.when)).slice(0,4);
    const calendar=mine.flatMap(b=>{
      const p=b.plans.filter(p=>!past(p)).sort((a,b)=>(a.starts+a.time).localeCompare(b.starts+b.time))[0];return p?[{b,p}]:[];
    }).sort((a,b)=>(a.p.starts+a.p.time).localeCompare(b.p.starts+b.p.time)).slice(0,3);
    const stoop=mine.find(b=>b.id==='landers-st'),kitchen=mine.find(b=>b.id==='cooking-club');
    return `<section class="welcome"><h1>Your people, lately.</h1>
      <p>Hi ${esc(me)}. Catch up with your circles, tell a small story, or make plans to see each other.</p>
      <div class="welcome-links">${stoop?`<a href="${bPath(stoop)}/plan/stoop">Join the Friday stoop ${icon('arrow',15)}</a>`:''}${kitchen?`<a href="${bPath(kitchen)}/post/pancakes">Inside the recipe thread ${icon('arrow',15)}</a>`:''}</div>
      <small>Interactive demo · You’re exploring as ${esc(people[me].name)}. Changes stay in this browser. <a class="account-entry" href="account.html">Sign up or sign in to a real account</a></small></section>
      ${directoryView()}
      <a class="mobile-bubbles-link" href="#/bubbles">${icon('circles',18)} Your bubbles <span>${mine.length}</span>${icon('chevron',15)}</a>
      <div class="home-columns"><section><p class="eyebrow">From the feeds</p><h2>Latest conversations</h2>${recent.map(({b,p})=>`<a class="digest-row" href="${bPath(b)}/post/${p.id}">${ava(p.author)}<span><small>${esc(b.name)} · ${esc(p.author)}</small><strong>${esc(p.subject||p.body)}</strong><small>${p.replies.length} replies</small></span>${icon('chevron',15)}</a>`).join('')||empty('No conversations yet.')}</section>
      <section><p class="eyebrow">Make time</p><h2>Coming up together</h2>${calendar.map(({b,p})=>`<a class="digest-row" href="${bPath(b)}/plan/${p.id}">${dateTile(p.starts)}<span><small>${esc(b.name)}</small><strong>${esc(p.title)}</strong><small>${esc(clock(p.time))} · ${esc(p.place)}</small></span></a>`).join('')||empty('No upcoming plans yet.')}</section></div>
      <footer class="demo-footer">A fictional week. No sign-in, notifications, or shared accounts. ${btn('reset-demo','Reset my demo','link-btn')}</footer>`;
  }
  const recentChats=()=>[...dmThreads].sort((a,b)=>new Date(b[1].at(-1).when)-new Date(a[1].at(-1).when));
  function inboxView() {
    return `<section class="inbox"><p class="eyebrow">One to one</p><div class="section-top"><h1 tabindex="-1">Messages</h1>${btn('dm-new',icon('plus',15)+' New message','primary')}</div>
      <p class="sub">A place to talk outside your bubbles. Demo messages stay in this browser.</p>
      <div class="dm-list">${recentChats().map(([who,log])=>{
        const last=log.at(-1);
        return btn('dm:'+who,ava(who)+`<span><strong>${esc(people[who].name)}</strong><small class="dm-preview">${last.author===me?'You: ':''}${esc(last.body)}</small></span><small>${esc(when(last.when))}</small>`,'digest-row');
      }).join('')||empty('No messages yet. Start a conversation with someone from your bubbles.')}</div></section>`;
  }
  const backToInbox=()=>btn('inbox','← All messages','link-btn');
  function recipientView() {
    const contacts=Object.keys(people).filter(canMessage).sort((a,b)=>people[a].name.localeCompare(people[b].name));
    return `<section class="inbox">${backToInbox()}<h1 tabindex="-1">New message</h1><p class="sub">Choose someone from your bubbles or an existing conversation.</p><div class="dm-list">${contacts.map(who=>
      btn('dm:'+who,ava(who)+`<span><strong>${esc(people[who].name)}</strong><small>@${esc(people[who].handle)}</small></span>`,'digest-row')
    ).join('')||empty('Join a bubble to start messaging its members.')}</div></section>`;
  }
  function conversationView(who) {
    const log=dmThreads.get(who)||[];
    return `<section class="dm-thread"><header>${backToInbox()}<div class="dm-heading">${ava(who)}<div><p class="eyebrow">Direct message</p><h1 tabindex="-1">${esc(people[who].name)}</h1></div></div>
      <p class="sub">Demo messages stay in this browser and never appear in a bubble feed.</p></header>
      <div class="dm-history">
      <ol class="dm-log" aria-label="Message history">${log.map(m=>`<li class="${m.author===me?'outgoing':'incoming'}"><small>${m.author===me?'You':esc(who)} · ${esc(when(m.when))}</small><p>${esc(m.body)}</p></li>`).join('')}</ol>
      ${log.length?'':empty('No messages yet. Say hello to '+who+'.')}</div>
      <form id="dm-form" data-peer="${esc(who)}"><label>Message to ${esc(who)}<textarea required name="body" maxlength="2000" placeholder="Write a message…"></textarea></label><button class="primary">Send message</button></form></section>`;
  }
  function paint() {
    const home=page==='home',inbox=page==='messages';
    $('.shell').classList.toggle('messages-page',inbox);
    $('#crumb').textContent=home?'Overview':inbox?'Messages':pageNames[page]||bubble.name;
    document.title=pageTitle();
    const active=page==='bubble'?'bubbles':page;
    for(const a of $('#mobile-tabs').children){
      if(a.hash==='#/'+active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
    }
    $('#sidebar').innerHTML=`<a href="#/home" aria-label="Bubble home"><img class="wordmark" src="assets/bubble-wordmark.svg" width="126" height="36" alt="Bubble"></a>
      ${btn('home',icon('home',18)+' Home','nav-home '+(home?'selected':''))}
      ${btn('inbox',icon('message',18)+' Messages','nav-home nav-inbox'+(inbox?' selected':''),inbox&&!messageView?'aria-current="page"':'')}
      ${inbox&&messageView&&messageView!=='new'&&dmThreads.size?`<nav class="sidebar-chats" aria-label="Recent chats">${recentChats().map(([who])=>btn('dm:'+who,
        ava(who,true)+esc(people[who].name),'sidebar-chat',who===messageView?'aria-current="page"':'')).join('')}</nav>`:''}
      <div class="navtitle"><span class="eyebrow">Your bubbles</span><span class="count">${myBubbles().length}</span></div>${bubbleList()}
      <div class="sidebar-bottom"><p>Interactive demo · June 2026</p>${profileLink(me,ava(me)+`<span><strong>${esc(people[me].name)}</strong><small>My profile</small></span>`,'profile')}</div>`;
    if(home){$('#workspace').innerHTML=homeView();return;}
    if(page==='bubbles'){$('#workspace').innerHTML=directoryView(true);return;}
    if(page==='profile'){
      $('#workspace').innerHTML=`<section class="profile-screen"><h1>${esc(people[me].name)}</h1>${profileContent(me)}</section>`;return;
    }
    if(inbox){
      $('#workspace').innerHTML=messageView==='new'?recipientView():messageView?conversationView(messageView):inboxView();
      const log=$('.dm-history');if(log)log.scrollTop=log.scrollHeight;
      return;
    }
    const plans=nextPlans(),items=recommendations(),names=bubble.members.filter(n=>n!==me);
    const tabLink=(id,symbol,count)=>btn('tab:'+id,icon(symbol,17)+' '+tabs[id]+(count===undefined?'':` <span class="count">${count}</span>`),
      'tab '+(tab===id?'selected':''),tab===id?'aria-current="page"':'');
    $('#workspace').innerHTML=btn('details:members',`<div class="hero-copy"><span class="eyebrow">${icon('lock',12)} Private bubble &nbsp;·&nbsp; ${esc(bubble.kind)}</span>
      <h1>${esc(bubble.name)}</h1><p class="bubble-intro">${esc(bubble.intro||'A private circle for your people.')}</p><span class="member-line">${stack(names)} ${names.length?esc(names.slice(0,3).join(', '))+(names.length>3?` +${names.length-3}`:'')+' and you':'Just you'}</span></div>
      <span class="details-link"><span>Bubble details</span>${icon('arrow',17)}</span>`,'hero','aria-label="Open bubble details: members, recommendation history and plan history"')+
      `<nav class="tabs" aria-label="Within this bubble">${tabLink('feed','feed')}${tabLink('plans','calendar',plans.length)}${tabLink('recommendations','book',items.length)}</nav>
      <div class="columns"><section>${tab==='feed'?feedView():tab==='recommendations'?`<div class="section-top"><h2>Recommendation history</h2></div>${recommendationList(items)}`:`<div class="section-top"><h2>Bubble plans</h2>${btn('plan-new',icon('plus',15)+' New plan','primary')}</div>
      <div class="plan-list">${plans.length?plans.map(planRow).join(''):empty('No plans yet. Suggest the first one for this bubble.')}</div>`}</section>
      <aside class="side-info"><p class="eyebrow">Between us</p><h2>${tab==='feed'?'On the calendar':'In this bubble'}</h2>
      ${tab==='feed'&&plans.length?feature(plans[0]):`<div class="card feature-body">${stack(bubble.members)}<p class="display">${bubble.members.length} familiar faces</p>${btn('details:members','See members '+icon('arrow',15),'link-btn')}</div>`}
      <div class="side-tip"><p class="eyebrow">${icon('lock',12)} &nbsp; Just this bubble</p><p>Posts, replies, and plans stay with ${esc(bubble.name)}.</p></div></aside></div>`;
  }
  function displaySheet(title,kicker,html,drawer=false,keep=false) {
    const scroll=keep?panel.scrollTop:0;
    const focused=keep&&document.activeElement?.dataset.do;
    panel.classList.toggle('drawer',drawer);
    sheet.innerHTML=`<header class="sheet-head"><div><p class="eyebrow">${esc(kicker)}</p><h2 id="panel-title">${esc(title)}</h2></div>${btn('close',icon('close',18),'close-btn','aria-label="Close panel"')}</header><div class="sheet-body">${html}</div>`;
    if(!panel.open)panel.showModal();
    if(focused)sheet.querySelector(`[data-do="${CSS.escape(focused)}"]`)?.focus({preventScroll:true});
    panel.scrollTop=scroll;
  }
  function activityCount(b) {
    const posts=b.posts.reduce((n,p)=>n+Number(p.author===me)+Number(p.hearts.includes(me))+p.replies.filter(r=>r.author===me).length,0);
    return b.plans.reduce((n,p)=>n+Number(p.host===me&&(!p.series||p.number===1))+
      [p.rsvps,p.picks,p.dates].filter(ballots=>Object.hasOwn(ballots,me)).length,posts);
  }
  function sharedDiagram(who,onlyMe,both,onlyThem) {
    const left=both?121:103,right=both?215:233,r=65;
    return `<svg class="venn" aria-hidden="true" viewBox="0 0 336 150" width="336" height="150">
      <circle cx="${left}" cy="75" r="${r}" fill="#e1d4f1" stroke="#ad95c4"/><circle cx="${right}" cy="75" r="${r}" fill="#c6a9dc" fill-opacity=".72" stroke="#a182b2"/>
      <g text-anchor="middle" fill="#432856" font-family="Georgia, serif" font-size="24">
        <text x="99" y="82">${onlyMe}</text><text x="168" y="82">${both}</text><text x="237" y="82">${onlyThem}</text></g>
      <g text-anchor="middle" fill="#503d5d" font-family="Arial, sans-serif" font-size="11">
        <text x="99" y="103">Only you</text><text x="168" y="103">Shared</text><text x="237" y="103">Only ${esc(who)}</text></g></svg>`;
  }
  function profileContent(who) {
    const person=people[who],mine=myBubbles(),self=who===me;
    const head=`<div class="profile-card">${ava(who)}<div><strong>@${esc(person.handle)}</strong><p>${esc(person.bio)}</p>
      <div class="interest-list">${person.interests.map(i=>`<span>${esc(i)}</span>`).join('')}</div></div></div>`;
    let body;
    if(self){
      const ranked=mine.map(b=>({b,count:activityCount(b)})).sort((a,b)=>b.count-a.count||a.b.name.localeCompare(b.b.name));
      body=`${btn('profile-edit','Edit profile','secondary')}
        <section><h3>My bubbles</h3><p class="sub">Most active first, based on your posts, replies, hearts, plans, RSVPs, and votes.</p>
        <div class="profile-list">${ranked.map(({b,count})=>bubbleRow(b,`${count} ${count===1?'interaction':'interactions'}`)).join('')||empty('No bubbles yet.')}</div></section>
        <section class="panel-card"><p class="eyebrow">${icon('lock',12)} Only you</p><h3>Account information</h3>
        <dl class="account-info"><dt>Email</dt><dd>${esc(account.email)}</dd><dt>Member since</dt><dd>${esc(account.joined)}</dd></dl></section>`;
    }else{
      const theirs=bubbles.filter(b=>b.members.includes(who)),shared=mine.filter(b=>b.members.includes(who));
      const a=mine.length-shared.length,n=shared.length,c=theirs.length-n;
      body=`${canMessage(who)?btn('dm:'+who,icon('message',16)+' Message','secondary',`aria-label="Message ${esc(person.name)}"`):''}<section><h3>Your circles with ${esc(who)}</h3>
        <button type="button" class="venn-button" data-do="shared-bubbles" aria-controls="shared-list" aria-expanded="false" aria-label="Shared bubbles with ${esc(who)}: ${a} only yours, ${n} shared, ${c} only theirs. Show or hide the shared list.">
        ${sharedDiagram(who,a,n,c)}<span class="venn-caption">Show shared bubbles (${n})</span></button>
        <div id="shared-list" hidden>${shared.map(b=>bubbleRow(b,`${b.members.length} members`)).join('')||empty('No shared bubbles right now.')}</div></section>
        <section class="panel-card"><p class="eyebrow">${icon('lock',12)} Only you</p><label class="field-label">Our real-life connection
        <select id="connection" data-person="${esc(who)}"><option value="">Not set</option>${connectionOptions.map(v=>`<option ${connections.get(who)===v?'selected':''}>${esc(v)}</option>`).join('')}</select></label>
        <p class="sub">Your own description, not a score based on shared bubbles.</p></section>`;
    }
    return head+body;
  }
  function showProfile(who) {
    setPath('#/people/'+who);document.title=people[who].name+' · Bubble';
    displaySheet(people[who].name,who===me?'My profile':'Member profile',`${returnFromProfile?btn('profile-back','← '+returnFromProfile.label,'link-btn'):''}${profileContent(who)}`,true);
  }
  function openProfile(who) {
    if(!Object.hasOwn(people,who))return notice('This profile is unavailable.');
    returnFromProfile=null;
    if(panel.open&&$('#reply-form')){
      const id=activePost,reply=$('#reply-form textarea').value;
      returnFromProfile={label:'Conversation',open:()=>{thread(id);$('#reply-form textarea').value=reply;}};
    }else if(panel.open&&sheet.querySelector('.people-list')){
      const edit=!!$('#membership-form')||!!sheet.querySelector('[data-do^="remove-member:"]');
      returnFromProfile={label:'Members',open:()=>edit?editMembers():details('members')};
    }else if(panel.open&&sheet.querySelector('[data-do="link-pictures"]')){
      const id=activePlan;returnFromProfile={label:'Plan',open:()=>planView(id)};
    }
    showProfile(who);
  }
  function editProfile() {
    const p=people[me];
    displaySheet('Edit profile','My profile',`<form id="profile-form"><div class="profile-card">${ava(me)}<strong>${esc(p.name)}</strong></div>
      <label>New profile picture (optional)<input name="photo" type="file" accept="image/png,image/jpeg,image/webp,image/gif"></label>
      <label>Bio<textarea name="bio" maxlength="180">${esc(p.bio)}</textarea></label>
      <label>Interests (comma-separated)<input name="interests" maxlength="120" value="${esc(p.interests.join(', '))}"></label>
      <div class="membership-actions">${btn('profile-cancel','Cancel','secondary')}<button class="primary">Save profile</button></div></form>`,true);
  }
  async function saveProfile(form,data) {
    const p=people[me],file=data.get('photo');let photo;
    if(file?.size){
      if(!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type))return error(form.elements.photo,'Choose a PNG, JPEG, WebP, or GIF image.');
      photo=await readFile(file,form.elements.photo);if(!photo)return;
      const img=new Image();img.src=photo;
      try{await img.decode();}catch(e){if(e.name!=='EncodingError')throw e;return error(form.elements.photo,'That image could not be read. Choose another picture.');}
      if(!panel.open||!form.isConnected)return;
      p.photo=photo;
    }
    p.bio=data.get('bio').trim();p.interests=[...new Set(data.get('interests').split(',').map(s=>s.trim()).filter(Boolean))];
    persist();paint();finishProfileEdit();notice('Profile updated.');
  }
  function finishProfileEdit(){
    if(page==='profile'&&location.hash==='#/profile')dismiss();else showProfile(me);
  }
  function recommendationList(items) {
    return `<p class="history-intro">Activity posts with a verdict, newest first. Select one to open its conversation.</p><div class="history-list">${items.length?items.map(p=>
      btn('thread:'+p.id,icon(menus[p.type].icon)+`<span><strong>${esc(p.target||p.subject)}</strong><small>${esc(p.author)} · ${esc(when(p.when))} · ${esc(p.verdict)}${p.target&&p.target!==p.subject?' · '+esc(p.subject):''}</small></span><span class="end-icon">${icon('chevron',15)}</span>`,'history-row')
    ).join(''):empty('No recommendations in this bubble yet. Add a verdict to an activity post to start the history.')}</div>`;
  }
  function details(section) {
    setPath(`${bPath(bubble)}/about/${section}`);document.title=bubble.name+' · Bubble details';
    const histories=[...bubble.plans.filter(past),...nextPlans()].sort((a,b)=>b.starts.localeCompare(a.starts));
    const content=section==='members'?`${isAdmin()?btn('edit-members',icon('people',15)+' Edit members','secondary'):''}${memberList()}
      <div class="membership-actions">${btn('leave-bubble','Leave bubble','secondary')}${isAdmin()?btn('end-bubble','End bubble for everyone','danger-link'):''}</div>`:
      section==='recommendations'?recommendationList(recommendations()):
      `<div class="history-list">${histories.length?histories.map(p=>btn('plan:'+p.id,dateTile(p.starts)+`<span><strong>${esc(p.title)}</strong><small>${past(p)?'Past plan':'Upcoming'} · ${p.series?seriesLabel(p)+' · ':''}${p.pictures.length} linked ${p.pictures.length===1?'picture':'pictures'}</small></span>`,'history-row')).join(''):empty('This bubble has no plan history yet.')}</div>`;
    displaySheet(bubble.name,'Bubble details',`<div class="segmented">${[['members','Members'],['recommendations','Recommendations'],['history','Plan history']].map(([v,t])=>btn('details:'+v,t,v===section?'active':'',pressed(v===section))).join('')}</div>
      <h3>${section==='members'?`Members · ${bubble.members.length}`:section==='recommendations'?'Recommendation history':'Plan history'}</h3>${content}`,true);
  }
  function memberList(edit=false) {
    return `<div class="people-list">${bubble.members.map(n=>`<div class="person">${profileLink(n,ava(n)+`<strong>${esc(people[n].name)}</strong>`)}
      <small>${n===me?'You · ':''}${n===bubble.admin?'Admin':'Member'}</small>${edit&&n!==me?btn('remove-member:'+n,'Remove','danger-link',`aria-label="Remove ${esc(people[n].name)}"`):''}</div>`).join('')}</div>`;
  }
  const memberOptions=ids=>ids.map(n=>`<option value="${esc(n)}">${esc(people[n].name)}</option>`).join('');
  const membershipForm=kind=>`<form id="membership-form" data-kind="${kind}" data-bubble="${esc(bubble.id)}">`;
  function editMembers(message='') {
    setPath(`${bPath(bubble)}/about/members`);
    const eligible=Object.keys(people).filter(n=>!bubble.members.includes(n));
    displaySheet('Edit members',bubble.name,`${btn('details:members','← Bubble details','link-btn')}
      ${message?`<p class="membership-note" role="status">${esc(message)}</p>`:''}
      <section class="panel-card">${eligible.length?`${membershipForm('add')}<label>Add a registered member<select required name="person"><option value="">Choose someone…</option>${memberOptions(eligible)}</select></label><button class="primary">Add member</button></form>`:empty('Everyone in the demo directory already belongs to this bubble.')}</section>
      <section><h3>Current members · ${bubble.members.length}</h3>${memberList(true)}</section>`,true);
  }
  function confirmMembership(kind,person) {
    const name=esc(bubble.name),others=bubble.members.filter(n=>n!==me);
    let title,copy,fields='',button;
    if(kind==='remove'){
      if(person===me||!bubble.members.includes(person))return notice('Choose another current member.');
      title=`Remove ${people[person].name}?`;button='Remove member';
      copy=`They’ll lose access to ${name}. Their existing posts and replies will stay.`;
      fields=`<input type="hidden" name="person" value="${esc(person)}">`;
    }else if(kind==='leave'){
      title=`Leave ${bubble.name}?`;button='Leave bubble';
      copy=others.length?`You’ll lose access to ${name}. Other members can continue using it, and your posts and replies will stay.`:'You’re the last member. Leaving will also close this bubble.';
      if(isAdmin()&&others.length)fields=`<label>Choose the next admin<select name="successor" required><option value="">Select a member…</option>${memberOptions(others)}</select></label>`;
    }else{
      title=`End ${bubble.name}?`;button='End for everyone';
      copy=`All ${bubble.members.length} ${bubble.members.length===1?'member':'members'} will lose access to this feed, its plans, and its history. This ends the bubble, not just your membership.`;
      fields=`<label>Type <strong>${name}</strong> to confirm<input name="confirmation" required autocomplete="off"></label>`;
    }
    displaySheet(title,'Membership',`<p class="plan-copy">${copy}</p>${membershipForm(kind)}${fields}
      <div class="membership-actions">${btn(kind==='remove'?'edit-members':'details:members','Cancel','secondary')}<button class="primary danger">${button}</button></div></form>`,true);
  }
  function removeMember(who) {
    bubble.members=bubble.members.filter(n=>n!==who);
    for(const p of upcoming()){delete p.rsvps[who];delete p.picks[who];delete p.dates[who];}
  }
  function changeMembership(form,f) {
    const kind=form.dataset.kind,person=f.get('person');
    if(!bubble||form.dataset.bubble!==bubble.id||!bubble.members.includes(me))return notice('This membership is no longer available.');
    if(kind!=='leave'&&!isAdmin())return notice('Only the bubble admin can do that.');
    if(kind==='add'){
      if(!Object.hasOwn(people,person)||bubble.members.includes(person))return error(form.elements.person,'Choose a registered person who is not already in this bubble.');
      bubble.members.push(person);persist();paint();editMembers(`Added ${people[person].name}.`);return;
    }
    if(kind==='remove'){
      if(person===me||!bubble.members.includes(person))return notice('Choose another current member.');
      removeMember(person);persist();paint();editMembers(`Removed ${people[person].name}.`);return;
    }
    const name=bubble.name;
    if(kind==='leave'){
      if(isAdmin()&&bubble.members.length>1){
        const next=f.get('successor');
        if(next===me||!bubble.members.includes(next))return error(form.elements.successor,'Choose a remaining member as admin.');
        bubble.admin=next;
      }
      removeMember(me);
    }else if(kind==='end'){
      if(f.get('confirmation')?.trim()!==name)return error(form.elements.confirmation,'Enter the bubble name exactly as shown.');
    }else throw new Error('Unknown membership change: '+kind);
    if(kind==='end'||!bubble.members.length)bubbles.splice(bubbles.indexOf(bubble),1);
    persist();selectBubble(myBubbles()[0]);
    notice(kind==='end'?`Ended ${name} for everyone.`:`You left ${name}.`);
  }
  function thread(id,keep=false) {
    activePost=id;
    const p=byPost(id);
    setPath(`${bPath(bubble)}/post/${id}`);document.title=`${p.author} in ${bubble.name} · Bubble`;
    displaySheet('Conversation',bubble.name,postCard(p,true)+`<section><h3>Thread · ${p.replies.length}</h3>${p.replies.map(r=>`<div class="reply">${profileLink(r.author,ava(r.author),'face-link')}<div>${profileLink(r.author,`<strong>${esc(r.author)}</strong>`,'name-link')}<small>${esc(when(r.when))}</small><p>${esc(r.body)}</p></div></div>`).join('')||empty('Start the conversation on this post.')}
      <form class="reply-box" id="reply-form"><label>Reply in this thread<textarea name="reply" required maxlength="2000" placeholder="Say something to ${esc(p.author)}…"></textarea></label><button class="primary">Send reply</button></form></section>`,true,keep);
  }
  function composer() {
    draft={item:null,choice:null,attachments:[]};
    displaySheet('Create post',bubble.name,`<form id="post-form">
      <fieldset><legend>Activity (optional)</legend><div class="chip-row activity-options">
      <input type="hidden" name="activity" value="">
      ${Object.entries(menus).map(([v,m])=>btn('activity:'+v,icon(m.icon,15)+' '+esc(m.verb),'chip',pressed(false))).join('')}
      </div></fieldset>
      <div id="title-fields" hidden><label for="activity-input">Post title</label>
      <input id="activity-input" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="activity-matches" aria-describedby="activity-hint" autocomplete="off" required disabled maxlength="160" name="subject">
      <div id="activity-matches" role="listbox" aria-label="Matching items" hidden></div>
      <small id="activity-hint" class="sub">Pick a suggestion or write your own title.</small><div id="selected-item"></div>
      <div id="game-format" hidden><label>Game type<select name="gameFormat"><option value="">All games</option><option>Video game</option><option>Board game</option></select></label></div>
      </div>
      <label>Post body<textarea name="body" maxlength="3000" placeholder="What would you tell your bubble?"></textarea></label>
      <div id="recommendation-fields" hidden><label>Recommendation<select name="verdict"></select></label>
      <label class="recommend-check"><input type="checkbox" name="includeVerdict"> Add recommendation to this post</label></div>
      <div class="post-uploads">${btn('add-media',icon('plus',16)+' Photos or videos','secondary','aria-label="Add photos or videos"')}
      <input hidden type="file" id="post-media" accept="image/*,video/*" multiple><div id="upload-status" role="status"></div><div id="post-attachments"></div></div>
      <button class="primary">Share post ${icon('arrow',15)}</button></form>`);
    closeMatches();
  }
  function itemLinks(item){
    const url=neutralUrl(item.url);
    return `<div class="item-links">${url?`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(item.name)} ↗</a>`:''}
      ${item.source&&byPost(item.source)?btn('thread:'+item.source,'Original post','link-btn'):''}</div>`;
  }
  function verdictOptions(picks,value,target,placeholder){
    if(value&&target&&!picks.some(p=>p.value===value&&p.target===target))picks.push({value,target});
    const opt=(v,t='')=>`<option value="${esc(t?JSON.stringify([v,t]):v)}"${t?` data-target="${esc(t)}" data-verdict="${esc(v)}"`:''} ${v===value&&t===(target||'')?'selected':''}>${esc(v||placeholder)}${t?' · '+esc(t):''}</option>`;
    return opt('')+(picks.length?`<optgroup label="Suggested from your story">${picks.map(p=>opt(p.value,p.target)).join('')}</optgroup>`:'')+verdicts.map(v=>opt(v)).join('');
  }
  function selectedVerdict(select){
    const o=select.selectedOptions[0];return {verdict:o.dataset.verdict||o.value,target:o.dataset.target||''};
  }
  function refreshVerdict(){
    const f=$('#post-form').elements,picks=BubbleSmart.recommendations(f.body.value,f.subject.value.trim());
    const suggested=picks.find(p=>p.value==='Mixed')||picks[0];
    f.verdict.innerHTML=verdictOptions(picks,draft.choice?.verdict??suggested?.value,draft.choice?.target??suggested?.target,'Choose a verdict');
  }
  function switchActivity(button,activity){
    const f=button.form.elements,type=f.activity.value===activity?'':activity;
    f.activity.value=type;
    for(const chip of button.parentElement.querySelectorAll('button'))chip.setAttribute('aria-pressed',String(!!type&&chip===button));
    draft.item=draft.choice=null;f.subject.value='';f.gameFormat.value='';f.includeVerdict.checked=false;
    $('#title-fields').hidden=$('#recommendation-fields').hidden=f.subject.disabled=!type;
    closeMatches();
    if(type){f.subject.placeholder=menus[type].placeholder;refreshActivity(false);}
  }
  let matches=[],highlight=-1;
  function closeMatches(){
    matches=[];highlight=-1;
    const input=$('#activity-input');if(!input)return;
    input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');
    $('#activity-matches').hidden=true;$('#activity-matches').replaceChildren();
  }
  function refreshActivity(search){
    const input=$('#activity-input'),f=input.form.elements;
    closeMatches();
    if(search&&!draft.item){
      matches=BubbleSmart.suggestions(f.activity.value,input.value,sortedPosts(),f.gameFormat.value);
      $('#activity-matches').innerHTML=matches.map((s,i)=>`<button role="option" aria-selected="false" id="match-${i}" tabindex="-1" type="button" data-do="match:${i}"><strong>${esc(s.name)}</strong><small>${esc(s.detail)}</small></button>`).join('');
      $('#activity-matches').hidden=!matches.length;input.setAttribute('aria-expanded',String(!!matches.length));
    }
    $('#game-format').hidden=f.activity.value!=='played'||!!draft.item;
    const related=draft.item?BubbleSmart.related(draft.item):[];
    $('#selected-item').innerHTML=draft.item?`<span>Linked: ${esc(draft.item.name)}</span> ${btn('unlink','Remove link','link-btn')}
      ${related.length?`<label class="field-label">Link a specific ${draft.item.kind==='venue'?'show':'episode'} instead<select name="related"><option value="">Keep ${esc(draft.item.name)}</option>${related.map((s,i)=>`<option value="${i}">${esc(s.name)} · ${esc(s.detail)}</option>`).join('')}</select></label>`:''}`:'';
    refreshVerdict();
  }
  function pickMatch(i){
    const s=matches[i];if(!s)return;
    const input=$('#activity-input');input.value=s.name;draft.item=s;
    refreshActivity(false);input.focus();
  }
  function editVerdict(p){
    if(!p||p.author!==me||!p.type)return notice('Only the author can edit this recommendation.');
    displaySheet('Edit recommendation',bubble.name,`<p>${esc(p.title||p.subject)}</p><form id="verdict-form" data-id="${esc(p.id)}"><label>Recommendation<select name="verdict">${verdictOptions(BubbleSmart.recommendations(p.body,p.subject),p.verdict,p.target,'Just sharing')}</select></label><button class="primary">Save recommendation</button></form>`,true);
  }
  function renderAttachments(){
    $('#post-attachments').innerHTML=draft.attachments.map((m,i)=>`<div>${media(m)}${btn('remove-media:'+i,'Remove '+esc(m.name),'link-btn')}</div>`).join('');
  }
  function votes(p,kind,title,options) {
    if(!options.length)return '';
    const ballots=kind==='date'?p.dates:p.picks;
    return `<section><h3>${title}</h3><div>${options.map((v,i)=>{const count=Object.values(ballots).filter(n=>n===i).length;
      return btn(`vote:${kind}:${i}`,`<span>${ballots[me]===i?'✓ &nbsp;':''}${esc(v)}</span><small>${count} ${count===1?'vote':'votes'}</small>`,'choice',pressed(ballots[me]===i)+(past(p)?' disabled':''));}).join('')}</div></section>`;
  }
  function picture(m,i) {
    if(m.kind==='link')return `<a class="picture-tile" href="${esc(m.src)}" target="_blank" rel="noopener noreferrer"><small>↗ ${esc(m.name)}</small></a>`;
    return btn('picture:'+i,`<img src="${esc(m.src)}" alt=""><small>${esc(m.name)}</small>`,'picture-tile');
  }
  function planView(id,keep=false) {
    activePlan=id;
    const p=byPlan(id), first=p.pictures.find(m=>m.kind==='photo');
    setPath(`${bPath(bubble)}/plan/${id}`);document.title=p.title+' · Bubble';
    displaySheet(p.title,bubble.name+' · Plan',`${first?`<img class="plan-cover" src="${esc(first.src)}" alt="${esc(first.name)}">`:''}
      <section><p class="eyebrow">${p.series?seriesLabel(p):past(p)?'Past gathering':p.slots.length?'Dates being decided':'On the calendar'}</p><p class="meta-line">${icon('calendar',16)} ${esc(range(p.starts,p.ends))} · ${esc(clock(p.time))} Pacific${p.slots.length?' (first option)':''}</p>
      ${p.online?`<span class="meta-line">${icon('game',16)} ${esc(p.place)} · Online</span>`:`<a class="meta-line" href="${esc(mapUrl(p))}" target="_blank" rel="noopener noreferrer">${icon('pin',16)} ${esc(p.place)} ↗</a>`}<p class="plan-copy">${esc(p.note)}</p><small class="sub">Hosted by ${profileLink(p.host,esc(p.host),'name-link')}</small></section>
      ${p.series?`<section class="panel-card"><label class="field-label">Gathering in this series<select id="series-gathering">${bubble.plans.filter(o=>o.series?.id===p.series.id).map(o=>`<option value="${esc(o.id)}" ${p.id===o.id?'selected':''}>${o.number}. ${esc(fullDates.formatRange(new Date(o.starts+'T12:00:00'),new Date(o.ends+'T12:00:00')))} · ${esc(clock(o.time))}</option>`).join('')}</select></label><p class="sub">RSVPs, votes, and pictures apply only to the selected gathering.</p></section>`:''}
      <section><h3>${past(p)?'Attendance':'Are you in?'}</h3><div class="chip-row">${['Yes','No','Maybe'].map(v=>btn('rsvp:'+v,v+' · '+Object.values(p.rsvps).filter(a=>a===v).length,'chip',pressed(p.rsvps[me]===v)+(past(p)?' disabled':''))).join('')}</div></section>
      ${votes(p,'date','Which dates work?',p.slots.map(([a,b])=>range(a,b)))}${votes(p,'option','Vote on an option',p.choices)}
      <section><h3>Plan pictures · ${p.pictures.length}</h3><div class="gallery">${p.pictures.map(picture).join('')}</div>${btn('link-pictures',icon('plus',15)+' Link pictures','secondary')}</section>`,true,keep);
  }
  function pictures() {
    const p=byPlan(activePlan), photos=bubble.posts.flatMap(v=>postMedia(v).flatMap((m,i)=>
      m.kind==='photo'&&!p.pictures.some(a=>a.src===m.src)?[btn(`attach:${v.id}:${i}`,`<img src="${esc(m.src)}" alt=""><small>${esc(v.author)} · ${esc(v.body||m.name)}</small>`,'picture-tile')]:[]));
    displaySheet('Link pictures',p.title,`${btn('plan:'+p.id,'← Back to plan','link-btn')}<section><h3>From this bubble</h3>${photos.length?`<div class="gallery">${photos.join('')}</div>`:empty('No unlinked bubble photos. Choose a picture or add a link below.')}</section>
      <section><label class="field-label">Choose pictures from your device<input id="plan-files" type="file" accept="image/*" multiple></label></section>
      <form id="picture-url"><label>Or paste a picture link<input type="url" name="url" required placeholder="https://…"></label><button class="primary">Link picture</button></form>`,true);
  }
  function dateFields(i) {
    return `<div class="date-fields"><label>${i?'Alternative start':'Start date'}<input name="starts" type="date" max="9999-12-31" required></label><label>End date (optional)<input name="ends" type="date" max="9999-12-31"></label>${i?btn('remove-range','Remove option','link-btn'):''}</div>`;
  }
  function syncScheduleFields() {
    const form=$('#plan-form'),poll=form.querySelectorAll('[name=starts]').length>1,repeat=form.elements.repeat.value!=='once';
    form.elements.repeat.disabled=poll;
    form.querySelector('[data-do="add-range"]').disabled=repeat;
    $('#series-options').hidden=!repeat;form.elements.count.disabled=!repeat;
    $('#repeat-hint').textContent=poll?'Choose a single date to enable repeats.':repeat?'Each gathering starts at the same local time and has its own guest list.':'';
  }
  function newPlan() {
    displaySheet('Create plan',bubble.name,`<form id="plan-form">
      <label>What’s the plan?<input name="title" required maxlength="90" placeholder="Dinner, a weekend away…"></label>
      <fieldset><legend>When?</legend><div id="ranges">${dateFields(0)}</div>${btn('add-range','+ Add another date option','link-btn')}</fieldset>
      <fieldset><legend>Repeat schedule</legend><label>Repeats<select name="repeat"><option value="once">Does not repeat</option>${Object.entries(frequencies).map(([v,t])=>`<option value="${v}">${t}</option>`).join('')}</select></label>
      <div id="series-options" hidden><label>Number of gatherings (including the first)<input type="number" name="count" min="2" max="52" step="1" value="6" required disabled></label></div><p id="repeat-hint" class="sub"></p></fieldset>
      <label>Meet at (Pacific time)<input type="time" required name="time"></label><label>Gathering type<select name="venue"><option value="place">In person</option><option value="online">Online</option></select></label>
      <label><span id="place-label">Meeting place</span><input required name="place" maxlength="160" placeholder="A restaurant, address, or landmark"></label>
      <label id="map-field">Map link (optional)<input type="url" name="map" placeholder="https://…"></label>
      <label>Options to vote on (optional)<textarea name="choices" maxlength="800" placeholder="One option per line, e.g. two restaurants"></textarea></label>
      <label>Details (optional)<textarea name="note" maxlength="2000"></textarea></label><p class="sub">Once you create the plan, members can RSVP, vote, and link pictures.</p><button class="primary">Create plan</button></form>`);
  }
  function error(input,message) {
    if(input.id==='post-media'){if(input.isConnected)$('#upload-status').textContent=message;return;}
    input.setCustomValidity(message);input.reportValidity();
    input.setCustomValidity('');
  }
  function submit(e) {
    const form=e.target,f=new FormData(form),text=k=>String(f.get(k)||'').trim();
    e.preventDefault();
    if(form.id==='dm-form'){
      const who=form.dataset.peer,body=text('body');
      if(!canMessage(who))return notice('This conversation is unavailable.');
      if(!body)return error(form.elements.body,'Write a message first.');
      if(!dmThreads.has(who))dmThreads.set(who,[]);
      dmThreads.get(who).push({author:me,body,when:now().toISOString()});
      persist();paint();$('#dm-form textarea').focus();return;
    }
    if(form.id==='profile-form')return saveProfile(form,f);
    if(form.id==='membership-form'){changeMembership(form,f);return;}
    if(form.id==='new-bubble-form'){
      const name=text('name'),members=f.getAll('member').filter(p=>Object.hasOwn(people,p)&&p!==me);
      if(!name)return error(form.elements.name,'Give your bubble a name.');
      const b={id:key(),name,kind:text('kind'),intro:text('intro'),theme:'lilac',admin:me,members:[me,...members],posts:[],plans:[]};
      bubbles.push(b);persist();selectBubble(b);notice('Created '+name+'.');return;
    }
    if(form.id==='verdict-form'){
      const p=byPost(form.dataset.id);
      if(!p||p.author!==me||!p.type)return notice('Only the author can edit this recommendation.');
      Object.assign(p,selectedVerdict(form.elements.verdict));persist();paint();thread(p.id);notice('Recommendation updated.');return;
    }
    if(form.id==='post-form') {
      if($('#post-media').disabled)return notice('Wait for your attachments to finish loading.');
      const type=text('activity'),title=text('subject'),body=text('body'),{item,attachments}=draft;
      if(type&&!title)return error(form.elements.subject,'Give your activity a title.');
      if(!type&&!body&&!attachments.length)return error(form.elements.body,'Write a post or add a photo or video.');
      const extra=type?{type,title,subject:title,item,attachments}:{attachments};
      if(type&&form.elements.includeVerdict.checked){
        if(!form.elements.verdict.value)return error(form.elements.verdict,'Choose a verdict, or uncheck Add recommendation.');
        Object.assign(extra,selectedVerdict(form.elements.verdict));
      }
      bubble.posts.unshift(post(key(),me,now().toISOString(),body,extra));
      draft=null;tab='feed';persist();panel.close();setPath(basePath());paint();window.scrollTo(0,0);notice('Posted to '+bubble.name+'.');
    } else if(form.id==='reply-form') {
      if(!text('reply'))return error(form.elements.reply,'Write a reply first.');
      byPost(activePost).replies.push({author:me,body:text('reply'),when:now().toISOString()});persist();paint();thread(activePost,true);
      $('#reply-form textarea').focus();
    } else if(form.id==='plan-form') {
      if(!text('title'))return error(form.elements.title,'Give the plan a title.');
      if(!text('place'))return error(form.elements.place,'Add a meeting place.');
      const slots=f.getAll('starts').map((a,i)=>[a,f.getAll('ends')[i]||a]);
      const bad=slots.findIndex(([a,b])=>b<a);
      if(bad>=0)return error(form.querySelectorAll('[name=ends]')[bad],'End date must be on or after the start.');
      if(new Set(slots.map(r=>r.join('/'))).size!==slots.length)return error(form.querySelector('[name=starts]:last-of-type'),'Choose different date options.');
      const choices=[...new Set(text('choices').split('\n').map(s=>s.trim()).filter(Boolean))];
      if(choices.length===1)return error(form.elements.choices,'Include at least two distinct options or leave the poll blank.');
      if(text('map')&&!neutralUrl(text('map')))return error(form.elements.map,'Use an https map link.');
      slots.sort(([a],[b])=>a.localeCompare(b));
      const p=plan(key(),text('title'),slots[0][0],text('time'),text('place'),{ends:slots[0][1],slots:slots.length>1?slots:[],choices,note:text('note'),online:text('venue')==='online',map:neutralUrl(text('map'))});
      let gatherings=[p];
      if(text('repeat')&&text('repeat')!=='once'){
        try{gatherings=repeatPlan(p,text('repeat'),Number(text('count')));}
        catch(err){if(!(err instanceof RangeError))throw err;return error(form.elements.count,err.message);}
      }
      bubble.plans.push(...gatherings);persist();tab='plans';paint();
      planView((gatherings.find(g=>!past(g))||gatherings.at(-1)).id);
    } else if(form.id==='picture-url') {
      const url=neutralUrl(text('url'));
      if(!url)return error(form.elements.url,'Use an https picture link.');
      const p=byPlan(activePlan);
      if(p.pictures.some(m=>m.src===url))return error(form.elements.url,'That picture is already linked.');
      p.pictures.push({kind:'link',src:url,name:'Picture on '+new URL(url).hostname});persist();paint();planView(p.id);
    }
  }
  function use(action,button) {
    const [verb,arg,val]=action.split(':');
    if(['edit-members','remove-member','end-bubble'].includes(verb)&&!isAdmin())return notice('Only the bubble admin can do that.');
    switch(verb) {
      case 'home': selectBubble(null);break;
      case 'inbox': case 'dm': case 'dm-new': setPath(button.hash);route();break;
      case 'new-bubble': displaySheet('Start a bubble','Your circles',`<form id="new-bubble-form"><label>Bubble name<input name="name" maxlength="50" required placeholder="Sunday sketch club"></label>
        <label>What kind of circle?<select name="kind"><option>Friend circle</option><option>Neighborhood</option><option>Interest group</option></select></label>
        <label>What brings you together?<input name="intro" maxlength="120" placeholder="A quick sketch and a long coffee, every Sunday."></label>
        <fieldset><legend>Add people you know</legend><div class="member-checks">${Object.keys(people).filter(p=>p!==me).map(p=>`<label><input type="checkbox" name="member" value="${esc(p)}"> ${esc(people[p].name)}</label>`).join('')}</div></fieldset><button class="primary">Create bubble</button></form>`);break;
      case 'reset-demo': displaySheet('Reset this browser’s demo?','Demo controls',`<p>Remove your local messages, posts, pictures, votes, and profile edits and restore the original six bubbles. Other visitors won’t be affected.</p><div class="membership-actions">${btn('close','Keep exploring','secondary')}${btn('confirm-reset','Reset demo','primary danger')}</div>`);break;
      case 'confirm-reset': resetDemo();break;
      case 'bubble': {const next=myBubbles().find(b=>b.id===arg);if(!next)return notice('You’re not a member of this bubble.');selectBubble(next);break;}
      case 'tab': selectBubble(bubble,arg);break;
      case 'close': dismiss();break;
      case 'details': details(arg);break;
      case 'profile': openProfile(arg);break;
      case 'profile-edit': editProfile();break;
      case 'profile-cancel': finishProfileEdit();break;
      case 'profile-back': returnFromProfile.open();break;
      case 'shared-bubbles': {
        const list=$('#shared-list');list.hidden=!list.hidden;button.setAttribute('aria-expanded',String(!list.hidden));
        const caption=button.querySelector('.venn-caption');caption.textContent=caption.textContent.replace(/^(Show|Hide)/,list.hidden?'Show':'Hide');break;
      }
      case 'edit-members': editMembers();break;
      case 'remove-member': confirmMembership('remove',arg);break;
      case 'leave-bubble': confirmMembership('leave');break;
      case 'end-bubble': confirmMembership('end');break;
      case 'compose': composer();break;
      case 'activity': switchActivity(button,arg);break;
      case 'add-media': $('#post-media').click();break;
      case 'remove-media': draft.attachments.splice(Number(arg),1);renderAttachments();sheet.querySelector('[data-do="add-media"]').focus();break;
      case 'match': pickMatch(Number(arg));break;
      case 'unlink': draft.item=null;refreshActivity(false);$('#activity-input').focus();break;
      case 'edit-verdict': editVerdict(byPost(arg));break;
      case 'heart': {
        const p=byPost(arg);p.hearts=p.hearts.includes(me)?p.hearts.filter(n=>n!==me):[...p.hearts,me];
        persist();paint();if(panel.open){const reply=$('#reply-form textarea')?.value;thread(arg,true);if(reply)$('#reply-form textarea').value=reply;}break;
      }
      case 'thread': thread(arg);break;
      case 'plan': planView(arg);break;
      case 'plan-new': newPlan();break;
      case 'add-range': $('#ranges').insertAdjacentHTML('beforeend',dateFields(1));syncScheduleFields();$('#ranges .date-fields:last-child input').focus();break;
      case 'remove-range': button.closest('.date-fields').remove();syncScheduleFields();$('#plan-form [data-do="add-range"]').focus();break;
      case 'rsvp': byPlan(activePlan).rsvps[me]=arg;persist();planView(activePlan,true);break;
      case 'vote': {const p=byPlan(activePlan);(arg==='date'?p.dates:p.picks)[me]=Number(val);persist();planView(activePlan,true);break;}
      case 'link-pictures': pictures();break;
      case 'attach': byPlan(activePlan).pictures.push(postMedia(byPost(arg))[Number(val)]);persist();paint();planView(activePlan);break;
      case 'picture': {const p=byPlan(activePlan),m=p.pictures[Number(arg)];displaySheet('Plan picture',p.title,btn('plan:'+p.id,'← Back to plan','link-btn')+media(m)+`<p class="sub">${esc(m.name)}</p>`,true);break;}
      default: throw new Error('Unknown action: '+verb);
    }
  }
  function dismiss() {
    panel.close();setPath(basePath(),true);document.title=pageTitle();sheet.replaceChildren();
  }
  function route() {
    if(panel.open)panel.close();
    returnFromProfile=null;draft=null;activePost=activePlan=null;
    const parts=location.hash.slice(2).split('/'),[section,id,view,item]=parts;
    bubble=null;page='home';tab='feed';messageView=null;
    const next=section==='b'&&myBubbles().find(b=>b.id===id);
    const base=history.state?.base?.split('/');
    const baseTab=base?.[1]==='b'&&Object.hasOwn(tabs,base[3])?base[3]:'feed';
    let valid=false;
    if(!location.hash||location.hash==='#/home'){setPath('#/home',true);valid=true;}
    if(parts.length===1&&(section==='bubbles'||section==='profile')){page=section;valid=true;}
    if(section==='messages'){
      page='messages';valid=parts.length===1||(parts.length===2&&(id==='new'||canMessage(id)));
      if(valid)messageView=id||null;
    }
    if(next){
      const tabPage=parts.length===3&&view!=='feed'&&Object.hasOwn(tabs,view);
      bubble=next;page='bubble';tab=tabPage?view:view==='plan'?'plans':item&&base?.[2]===id?baseTab:'feed';
      valid=parts.length===2||tabPage||parts.length===4&&(view==='plan'&&byPlan(item)||view==='post'&&byPost(item)||view==='about'&&['members','recommendations','history'].includes(item));
    }
    const profile=section==='people'&&parts.length===2&&Object.hasOwn(people,id);
    if(profile){
      const context=base?.[1]==='b'&&myBubbles().find(b=>b.id===base[2]);
      if(context){page='bubble';bubble=context;tab=baseTab;}
      else if(base?.[1]==='messages'){
        page='messages';if(base[2]==='new'||canMessage(base[2]))messageView=base[2];
      }
      else if(base?.[1]==='profile'||base?.[1]==='bubbles')page=base[1];
    }
    if(!valid&&!profile){setPath(basePath(),true);notice('That page isn’t available in your demo.');}
    paint();window.scrollTo(0,0);
    if(profile)showProfile(id);
    else if(page==='messages'||page==='profile'||page==='bubbles'){
      const heading=$('#workspace h1');heading.tabIndex=-1;heading.focus({preventScroll:true});
    }
    else if(valid&&view==='post')thread(item);
    else if(valid&&view==='plan')planView(item);
    else if(valid&&view==='about')details(item);
  }
  async function resetDemo() {
    if(storageAvailable){
      try{await BubbleStore.write(null);}catch(e){notice('Could not reset browser storage.');return;}
    }
    history.replaceState(null,'','#/home');location.reload();
  }
  function readFile(file,input) {
    if(file.size>12*1024*1024){error(input,'Choose a file smaller than 12 MB for this demo.');return Promise.resolve(null);}
    return new Promise(resolve=>{
      const reader=new FileReader();reader.onload=()=>resolve(reader.result);
      reader.onerror=()=>{error(input,'Could not read that file. Choose it again.');resolve(null);};reader.readAsDataURL(file);
    });
  }
  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-do]');
    if(b){if(b.tagName==='A'&&(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0))return;e.preventDefault();use(b.dataset.do,b);}
    else if(e.target===panel)dismiss();
  });
  panel.addEventListener('cancel',e=>{e.preventDefault();if(matches.length&&$('#activity-input'))closeMatches();else dismiss();});
  document.addEventListener('submit',submit);
  sheet.addEventListener('input',e=>{
    const input=e.target;if(input.form?.id!=='post-form'||!input.form.elements.activity.value)return;
    if(input.name==='subject'){
      draft.item=null;refreshActivity(true);
    }else if(input.name==='body')refreshVerdict();
  });
  sheet.addEventListener('pointerdown',e=>{if(e.target.closest('#activity-matches [role=option]'))e.preventDefault();});
  sheet.addEventListener('focusout',e=>{if(e.target.id==='activity-input')closeMatches();});
  sheet.addEventListener('keydown',e=>{
    if(e.target.id!=='activity-input'||e.isComposing)return;
    if(e.key==='ArrowDown'&&!matches.length){refreshActivity(true);}
    if(!matches.length)return;
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();highlight=highlight<0?(e.key==='ArrowDown'?0:matches.length-1):(highlight+(e.key==='ArrowDown'?1:-1)+matches.length)%matches.length;
      $('#activity-matches').querySelectorAll('[role=option]').forEach((o,i)=>o.setAttribute('aria-selected',String(i===highlight)));
      e.target.setAttribute('aria-activedescendant','match-'+highlight);$('#match-'+highlight).scrollIntoView({block:'nearest'});
    }else if(e.key==='Enter'&&highlight>=0){e.preventDefault();pickMatch(highlight);}
    else if(e.key==='Escape'){e.preventDefault();closeMatches();}
  });
  sheet.addEventListener('change',async e=>{
    const input=e.target;
    if(input.name==='gameFormat'){$('#activity-input').focus();refreshActivity(true);return;}
    if(input.name==='related'&&input.value!==''){
      const choice=BubbleSmart.related(draft.item)[Number(input.value)];if(!choice)return;
      const title=$('#activity-input');title.value=title.value+' — '+choice.name;
      draft.item=choice;refreshActivity(false);title.focus();return;
    }
    if(input.name==='verdict'&&input.form?.id==='post-form'){draft.choice=input.value?selectedVerdict(input):null;return;}
    if(input.id==='connection'){if(input.value)connections.set(input.dataset.person,input.value);else connections.delete(input.dataset.person);persist();return;}
    if(input.name==='repeat'){syncScheduleFields();return;}
    if(input.name==='venue'){
      const online=input.value==='online',f=input.form.elements;
      $('#place-label').textContent=online?'Where online?':'Meeting place';
      f.place.placeholder=online?'Voice channel, game lobby, or meeting name':'A restaurant, address, or landmark';
      $('#map-field').hidden=online;f.map.disabled=online;return;
    }
    if(input.id==='series-gathering'){planView(input.value,true);$('#series-gathering').focus({preventScroll:true});return;}
    if(input.id!=='post-media'&&input.id!=='plan-files')return;
    const files=[...input.files];if(!files.length)return;
    const isPost=input.id==='post-media';
    if(isPost)input.value='';
    if(files.some(f=>!f.type.startsWith('image/')&&!(isPost&&f.type.startsWith('video/'))))return error(input,'Choose a supported media file.');
    if(isPost){
      input.disabled=input.form.querySelector('.primary').disabled=input.form.querySelector('[data-do="add-media"]').disabled=true;
      $('#upload-status').textContent='Loading attachments…';
    }
    const items=await Promise.all(files.map(async f=>({kind:f.type.startsWith('video/')?'video':'photo',name:f.name,src:await readFile(f,input)})));
    if(!panel.open||!input.isConnected)return;
    if(isPost)input.disabled=input.form.querySelector('.primary').disabled=input.form.querySelector('[data-do="add-media"]').disabled=false;
    if(items.some(m=>!m.src))return;
    if(isPost){draft.attachments.push(...items);renderAttachments();$('#upload-status').textContent='';}
    else {byPlan(activePlan).pictures.push(...items);persist();paint();planView(activePlan);}
  });
  async function boot() {
    $('#mobile-tabs').innerHTML=[['home','Home','home'],['bubbles','Bubbles','circles'],['messages','DMs','message'],['profile','Profile','person']].map(([path,label,symbol])=>
      `<a href="#/${path}">${icon(symbol,23)}<span>${label}</span></a>`).join('');
    try {
      const saved=await BubbleStore.load();
      if(saved){
        bubbles.splice(0,bubbles.length,...saved.bubbles);Object.assign(people[me],saved.profile);
        connections.clear();for(const [id,value] of saved.connections)connections.set(id,value);demoStart=saved.clock;
        if(saved.dmThreads){dmThreads.clear();for(const [who,log] of saved.dmThreads)dmThreads.set(who,log);}
      }
    }catch(e){storageAvailable=false;storageWarning('Browser storage is unavailable. You can explore, but changes will reset on refresh.');console.warn('Bubble storage:',e);}
    window.addEventListener('hashchange',route);route();$('#workspace').setAttribute('aria-busy','false');
  }
  boot();
})();
