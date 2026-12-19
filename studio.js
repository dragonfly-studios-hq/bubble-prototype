'use strict';
(() => {
  const {frames, rooms, initialState, render, file, W, H} = BubbleFrames;
  const state = initialState();
  const byId = id => document.getElementById(id);
  const picker = byId('frame-picker'), nav = byId('screen-list'), controls = byId('controls');
  const valid = id => frames.some(f => f.id === id);
  const route = () => valid(location.hash.slice(1)) ? location.hash.slice(1) : 'room';
  let current = route(), messageTimeout;

  function navigate(id) {
    if (!valid(id)) throw new Error(`Unknown screen: ${id}`);
    if (location.hash !== '#'+id) location.hash = id;
    else show();
  }
  function announce(text) {
    clearTimeout(messageTimeout);
    byId('message').textContent = text;
    messageTimeout = setTimeout(() => { byId('message').textContent = ''; }, 3200);
  }
  function need(key,text) {
    announce(text);
    controls.querySelector(`[name="${key}"]`).focus();
  }
  function compose(mode, promptReply) {
    state.mode=mode; state.promptReply=promptReply; state.draft=''; state.recName='';
    navigate('compose');
  }
  function use(action) {
    const feed=state.feeds[state.room], room=rooms[state.room];
    if(valid(action)) { navigate(action); return; }
    const [verb,arg]=action.split(':');
    switch(verb) {
      case 'enter':
        state.room=Number(arg); state.savedOnly=false; state.shelfPage=0; state.replyDraft='';
        state.draft=''; state.recName=''; state.promptReply=false; state.mode='update';
        navigate('room'); return;
      case 'prompt': feed.prompt=(feed.prompt+1)%room.prompts.length; break;
      case 'reply': compose('update',true); return;
      case 'new-update': compose('update',false); return;
      case 'new-rec': compose('rec',false); return;
      case 'type-update': state.mode='update'; break;
      case 'type-rec': state.mode='rec'; state.promptReply=false; break;
      case 'publish': {
        const rec=state.mode==='rec';
        if(rec && !state.recName.trim()) { need('recName','Give your recommendation a name first.'); return; }
        if(!state.draft.trim()) { need('draft',rec?'Tell the room why you recommend it.':'Write a little update first.'); return; }
        if(rec) {
          feed.recs.unshift([state.recName.trim(),state.draft.trim(),'Maya','Member find','cup']);
          state.savedOnly=false; state.shelfPage=0;
        } else {
          feed.posts.unshift({text:state.draft.trim()});
          feed.liked=false; feed.replies=[]; state.replyDraft='';
        }
        state.draft=''; state.recName=''; state.promptReply=false;
        navigate(rec?'recs':'room'); announce(`Shared with ${room.name}.`); return;
      }
      case 'like': feed.liked=!feed.liked; break;
      case 'send-reply':
        if(!state.replyDraft.trim()) { need('replyDraft','Write a reply first.'); return; }
        feed.replies.push({who:'Maya',text:state.replyDraft.trim()}); state.replyDraft='';
        announce('Reply added to this post.'); break;
      case 'save': {
        const key=Number(arg), saved=feed.saved.includes(key);
        feed.saved=saved?feed.saved.filter(v=>v!==key):[...feed.saved,key];
        announce(saved?'Removed from your shelf.':'Kept on your saved shelf.'); break;
      }
      case 'all': case 'saved': state.savedOnly=verb==='saved'; state.shelfPage=0; break;
      case 'shelf': state.shelfPage=Number(arg); break;
      case 'rsvp': feed.rsvp=arg; announce('Attendance updated.'); break;
      case 'vote': feed.vote=Number(arg); announce('Your vote is in.'); break;
      default: throw new Error(`Unknown interaction: ${action}`);
    }
    show(action);
  }
  function position(el, item) {
    Object.assign(el.style,{left:`${item.x/W*100}%`,top:`${item.y/H*100}%`,
      width:`${item.w/W*100}%`,height:`${item.h/H*100}%`});
  }
  function show(restore) {
    current=route();
    const meta=frames.find(f=>f.id===current), frame=render(current,state);
    byId('drawing').innerHTML=frame.svg;
    controls.replaceChildren();
    const nodes=[];
    for (const f of frame.fields) {
      const el=document.createElement(f.single?'input':'textarea');
      el.name=f.key; el.value=state[f.key]; el.className='entry'; el.placeholder=f.placeholder;
      el.setAttribute('aria-label',f.label); el.maxLength=f.limit;
      el.addEventListener('input',()=>{ state[f.key]=el.value; });
      nodes.push([f,el]);
    }
    for (const a of frame.actions) {
      const el=document.createElement('button');
      el.type='button'; el.className='target'; el.title=a.label;
      el.setAttribute('aria-label',a.label); el.dataset.action=a.action;
      el.addEventListener('click',()=>use(a.action));
      nodes.push([a,el]);
    }
    for(const [item,el] of nodes.sort(([a],[b])=>a.y-b.y || a.x-b.x)) {
      position(el,item); controls.appendChild(el);
    }
    picker.value=current;
    for(const btn of nav.children) {
      if(btn.dataset.id===current) btn.setAttribute('aria-current','page');
      else btn.removeAttribute('aria-current');
    }
    byId('frame-number').textContent=`Frame ${meta.number} / ${String(frames.length).padStart(2,'0')}`;
    byId('frame-title').textContent=meta.title; byId('frame-note').textContent=meta.note; byId('frame-hint').textContent=meta.hint;
    byId('svg-link').href=file(meta);
    if(restore) controls.querySelector(`[data-action="${restore}"]`)?.focus({preventScroll:true});
  }
  for(const f of frames) {
    const option=document.createElement('option');
    option.value=f.id; option.textContent=`${f.number} · ${f.title}`; picker.appendChild(option);
    const btn=document.createElement('button'), number=document.createElement('span');
    number.textContent=f.number; btn.append(number,f.title); btn.dataset.id=f.id;
    btn.addEventListener('click',()=>navigate(f.id)); nav.appendChild(btn);
  }
  picker.addEventListener('change',()=>navigate(picker.value));
  window.addEventListener('hashchange',()=>show());
  show();
})();
