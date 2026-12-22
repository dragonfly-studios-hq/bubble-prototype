'use strict';
(() => {
  const view=document.querySelector('#account-view'),status=document.querySelector('#account-status');
  const callback=new URL('account.html',location.href);
  let inviteToken=new URLSearchParams(location.search).get('invite');
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const action=(id,label)=>`<button type="button" class="secondary" data-action="${id}">${label}</button>`;
  const signOut=()=>action('sign-out','Sign out');
  const inviteUrl=token=>`${callback.href}?invite=${encodeURIComponent(token)}`;
  const expiry=s=>new Date(s).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
  // Invitation tokens are only returned when created, so their links are kept for this page session.
  const links=new Map();
  let client,userId=null,revision=0;
  function report(message,failed=false){
    status.textContent=message;status.classList.toggle('account-error',failed);
  }
  function signIn(){
    view.innerHTML=`<section class="panel-card"><p class="eyebrow">Real accounts · Private circles</p><h1>Welcome to Bubble</h1>
      <p>${inviteToken?'Use the email address your invitation was sent to.':'Create an account or sign in with your email. Your bubbles are separate from the fictional demo.'}</p>
      <form data-form="login"><label>Email address<input name="email" type="email" maxlength="254" autocomplete="email" required></label>
      <button class="primary">Email me a sign-in link</button></form></section>`;
  }
  function sentInvitation(b,i){
    const token=links.get(i.id),url=token&&inviteUrl(token),subject=encodeURIComponent(`Join ${b.name} on Bubble`);
    const body=url&&encodeURIComponent(`I invited you to ${b.name}. Open ${url} and sign in with ${i.email} by ${expiry(i.expiresAt)}.`);
    const share=url?`<label>Invitation link<input readonly value="${esc(url)}"></label>
      <a href="mailto:${esc(encodeURIComponent(i.email))}?subject=${subject}&amp;body=${esc(body)}">Open email draft</a>`
      :'<small>The link was only shown when it was created. Invite this address again for a new link.</small>';
    return `<article class="invite-row"><strong>${esc(i.email)}</strong><small>Expires ${esc(expiry(i.expiresAt))}</small>${share}
      <form data-form="revoke" data-id="${esc(i.id)}"><button class="link-btn">Revoke invitation</button></form></article>`;
  }
  function dashboard(account){
    const {email,displayName,bubbles,invitations}=account;
    if(!displayName){
      view.innerHTML=`<section class="panel-card"><p class="eyebrow">Email verified</p><h1>What should people call you?</h1>
        <p>Signed in as ${esc(email)}.</p><form data-form="profile"><label>Display name<input name="name" autocomplete="nickname" required maxlength="60"></label>
        <button class="primary">Save and continue</button></form>${signOut()}</section>`;return;
    }
    view.innerHTML=`<header class="section-top"><div><p class="eyebrow">${esc(email)}</p><h1>Hello, ${esc(displayName)}</h1></div>${signOut()}</header>
      <p class="sub">Live beta: accounts, memberships, and invitations. Posts and chats are still demo-only.</p>
      <section class="panel-card"><div class="section-top"><h2>Invitations</h2>${action('refresh','Refresh')}</div>
        ${inviteToken&&!invitations.some(i=>i.fromLink)?'<p class="sub">This link is not pending for this account. Check the invited email, or ask the admin for a new invitation.</p>':''}
        ${invitations.map(i=>`<form class="invite-row" data-form="accept" data-id="${esc(i.id)}" data-link="${i.fromLink}"><strong>${esc(i.bubbleName)}</strong><small>${i.invitedBy?`Invited by ${esc(i.invitedBy)} · `:''}Expires ${esc(expiry(i.expiresAt))}</small><button class="primary">Accept invitation</button></form>`).join('')||'<p>No pending invitations.</p>'}</section>
      <section><h2>Your bubbles</h2>${bubbles.map(b=>`<article class="panel-card"><p class="eyebrow">${b.role==='admin'?'Admin':'Member'}</p><h3>${esc(b.name)}</h3>
        ${b.description?`<p>${esc(b.description)}</p>`:''}<p>Members: ${b.members.map(m=>esc(m.displayName)).join(', ')}</p>${b.role==='admin'?`<form data-form="invite" data-id="${esc(b.id)}"><label>Invite by email<input type="email" name="email" required maxlength="254"></label>
        <button class="secondary">Create invitation link</button></form>${b.invitations.map(i=>sentInvitation(b,i)).join('')}`:''}</article>`).join('')||'<p class="empty">No bubbles yet. Create one below or accept an invitation.</p>'}</section>
      <section class="panel-card"><h2>Create a bubble</h2><form data-form="create"><label>Bubble name<input name="name" maxlength="60" required></label>
        <label>Description (optional)<input name="description" maxlength="280"></label>
        <button class="primary">Create private bubble</button></form></section>`;
  }
  async function rpc(name,args={}){
    const {data,error}=await client.rpc(name,args);if(error)throw error;return data;
  }
  async function load(){
    const ticket=++revision;
    try{
      const account=await rpc('get_account',{p_invite_token:inviteToken});
      if(ticket===revision)dashboard(account);
    }catch(err){
      if(ticket!==revision)return;
      view.innerHTML=`<section class="panel-card"><h1>Account unavailable</h1>${action('refresh','Try again')} ${signOut()}</section>`;
      report(err.message,true);
    }
  }
  const tasks={
    profile:f=>['save_profile',{p_name:f.elements.name.value.trim()},'Display name saved.'],
    create:f=>['create_bubble',{p_name:f.elements.name.value.trim(),p_description:f.elements.description.value.trim(),p_request:crypto.randomUUID()},'Bubble created. You are its admin.'],
    invite:f=>['create_invite',{p_bubble:f.dataset.id,p_email:f.elements.email.value.trim()},'Invitation created. Copy its link or open the email draft to send it.'],
    accept:f=>['accept_invite',f.dataset.link==='true'?{p_token:inviteToken}:{p_invitation:f.dataset.id},'Invitation accepted.'],
    revoke:f=>['revoke_invite',{p_invitation:f.dataset.id},'Invitation revoked.']
  };
  view.addEventListener('submit',async e=>{
    e.preventDefault();const form=e.target,button=form.querySelector('button');
    if(button.disabled)return;button.disabled=true;const actor=userId;
    try{
      if(form.dataset.form==='login'){
        const {error}=await client.auth.signInWithOtp({email:form.elements.email.value.trim(),options:{emailRedirectTo:callback.href,shouldCreateUser:true}});
        if(error)throw error;
        report('Check your email. Open the sign-in link in this browser to finish.');return;
      }
      const [name,args,notice]=tasks[form.dataset.form](form);
      const result=await rpc(name,args);
      if(actor===userId){
        if(name==='create_invite')links.set(result.invitationId,result.token);
        if(name==='accept_invite'&&args.p_token){inviteToken=null;history.replaceState(null,'',callback.pathname);}
        report(notice);await load();
      }
    }catch(err){if(actor===userId)report(err.message,true);}
    finally{button.disabled=false;}
  });
  view.addEventListener('click',async e=>{
    const button=e.target.closest('[data-action]');if(!button)return;
    button.disabled=true;
    try{
      if(button.dataset.action==='refresh'){report('');await load();}
      if(button.dataset.action==='sign-out'){
        const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;report('Signed out.');
      }
    }catch(err){report(err.message,true);}
    finally{button.disabled=false;}
  });
  async function boot(){
    if(!location.pathname.endsWith('/account.html')&&location.hash.startsWith('#/')){
      location.replace(new URL('demo.html'+location.hash,location.href));return;
    }
    const config=JSON.parse(document.querySelector('#backend-config').textContent);
    if(!config.url){
      view.innerHTML='<section class="panel-card"><h1>Registration isn’t enabled here yet.</h1><p>This deployment is demo-only. The site owner must connect Supabase to enable real accounts.</p></section>';return;
    }
    client=window.supabase.createClient(config.url,config.key,{auth:{flowType:'pkce',detectSessionInUrl:false}});
    const params=new URLSearchParams(location.search),fragment=new URLSearchParams(location.hash.slice(1));
    const problem=params.get('error_description')||fragment.get('error_description');
    if(problem||params.has('code')||fragment.has('access_token')){
      if(problem)report(problem,true);
      else if(params.has('code')){
        const {error}=await client.auth.exchangeCodeForSession(params.get('code'));
        if(error)report(`Sign-in link could not be verified. Request a fresh link in this browser. ${error.message}`,true);
      }else report('This sign-in link uses an unsupported format. Request a new link.',true);
      history.replaceState(null,'',callback.pathname);
    }
    client.auth.onAuthStateChange((event,session)=>{
      if(event!=='INITIAL_SESSION'&&(session?.user.id??null)===userId)return;
      ++revision;userId=session?.user.id??null;
      if(!userId){signIn();return;}
      view.innerHTML='<p class="empty">Loading your bubbles…</p>';
      // Supabase auth callbacks run under its session lock; fetch after returning.
      const actor=userId;setTimeout(()=>{if(actor===userId)load();},0);
    });
  }
  boot().catch(err=>{view.innerHTML='<h1>Unable to start registration</h1>';report(err.message,true);});
})();
