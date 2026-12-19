// The preview and the editable SVG exports use the same artboards.
const BubbleFrames = (() => {
  const W = 390, H = 808;
  const ink = '#30243f', muted = '#70667d', plum = '#6744bf', line = '#e7e1ef';
  const tint = '#f1ebfb', white = '#ffffff', paper = '#fcfafc';
  const frames = [
    ['room', 'Room home', 'A little life between meetups. A prompt makes posting easy, while the latest note and next gathering stay in sight.', 'Answer the prompt, react to a neighbor, or open the room switcher.'],
    ['compose', 'Share a little', 'One composer for a small update or a recommendation. The destination is explicit before anything is shared.', 'Write a note and share it. A recommendation lands in Recs instead.'],
    ['recs', 'Neighborhood recs', 'Recommendations have a place of their own. Keep the name, the reason to go, and the person who suggested it together.', 'Save a place, then switch to Saved to find it again.'],
    ['plans', 'Room plans', 'A small agenda keeps regular gatherings and club nights out of the chat backlog.', 'Open the weekly gathering or jump into the next club pick.'],
    ['event', 'Weekly gathering', 'A recurring meetup with a familiar host, a clear meeting spot, and a headcount that is easy to update.', 'Choose “Count me in,” then change your answer to see the headcount adjust.'],
    ['club', 'Club corner', 'A topic room has its own ritual: a current pick and a vote on what the group should try next.', 'Vote on the next pick. You can change your mind.'],
    ['switcher', 'My bubbles', 'One member can belong to a neighborhood and a small friend circle without mixing their audiences.', 'Visit Sunday Table. Its people, prompts, recommendations, and plans are separate.'],
    ['thread', 'Around a post', 'The conversation stays with the update, not in a separate chat.', 'Leave a reply as Maya. The reply count also changes on the room home.']
  ].map(([id, title, note, hint], i) => ({ id, title, note, hint, number: String(i + 1).padStart(2, '0') }));

  const rooms = [
    { name: 'Juniper Row', kind: 'Neighborhood', members: 24, who: 'neighbors', host: 'Nina', other: 'Theo',
      prompts: [['Which local spot', 'made your week?'], ['What made you smile', 'on the block?']],
      update: ['The jasmine on our corner is blooming.', 'Worth the longer walk home.'],
      event: 'The weekly stoop', when: 'Friday, June 12', shortDay: 'FRI', date: '12', time: '6:00 PM', frequency: 'Every Friday',
      where: 'Juniper Row · Front steps', attending: 8, description: ['Bring a chair and something to sip.', 'New faces are always welcome.'],
      club: 'Book club', clubCount: 9, current: 'The Garden Letter', currentNote: 'Our June read', picks: ['Night Orchard', 'A Map of Small Things'],
      recs: [['Sunday Window', 'Try the cardamom bun while it’s warm.', 'Nina', 'Coffee & bites', 'cup'], ['Juniper Books', 'A tiny shop with a great staff shelf.', 'Theo', 'Around the block', 'book']] },
    { name: 'Sunday Table', kind: 'Friend circle', members: 6, who: 'friends', host: 'Ezra', other: 'Iris',
      prompts: [['What should we cook', 'together next?'], ['Which film deserves', 'a rewatch?']],
      update: ['Found our old pasta recipe card.', 'I’m bringing it to dinner on Sunday.'],
      event: 'Sunday supper', when: 'Sunday, June 14', shortDay: 'SUN', date: '14', time: '7:00 PM', frequency: 'Every Sunday',
      where: 'Ezra’s place · Kitchen table', attending: 3, description: ['A pot of pasta and a table for six.', 'Bring your appetite and a story.'],
      club: 'Film club', clubCount: 5, current: 'After the Rain', currentNote: 'Our June watch', picks: ['Midnight Ferry', 'Meet Me in April'],
      recs: [['Pasta Corner', 'The lemon ravioli is worth a detour.', 'Ezra', 'At the table', 'cup'], ['Elm Cinema', 'Go on Tuesdays for the late show.', 'Iris', 'Movie night', 'film']] }
  ];

  function initialState() {
    return { room: 0, mode: 'update', promptReply: false, draft: '', recName: '', savedOnly: false, shelfPage: 0, replyDraft: '',
      feeds: rooms.map((r,i) => ({ prompt: 0, posts: [], recs: [], liked: false, saved: [], rsvp: '', vote: -1,
        replies: [{who:r.other,text:i?'I’ll bring the parmesan!':'I noticed it on my walk, too!'}] })) };
  }
  const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  const rect = (x, y, w, h, radius, fill, stroke = 'none') =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}" fill="${fill}" stroke="${stroke}"/>`;
  const txt = (x, y, s, size = 14, color = ink, weight = 400, opts = '') =>
    `<text x="${x}" y="${y}" font-family="Arial, sans-serif" font-size="${size}" font-weight="${weight}" fill="${color}" ${opts}>${esc(s)}</text>`;
  const title = (x, y, s, size = 33, color = ink) =>
    `<text x="${x}" y="${y}" font-family="Georgia, serif" font-size="${size}" letter-spacing="-0.8" fill="${color}">${esc(s)}</text>`;
  const over = (x, y, s, color = muted) => txt(x, y, s, 9.5, color, 700, 'letter-spacing="1.25"');
  const layer = (name, body) => `<g id="${name}">${body}</g>`;
  const circle = (x, y, r, fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
  const label = (x, y, w, h, s, primary = false) => rect(x,y,w,h,h/2,primary ? plum : tint) +
    txt(x+w/2,y+h/2+4.5,s,13,primary ? white : plum,700,'text-anchor="middle"');
  const symbols = {
    lock: '<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    down: '<path d="m6 9 6 6 6-6"/>', next: '<path d="m9 6 6 6-6 6"/>',
    back: '<path d="m14 5-7 7 7 7M7 12h13"/>', plus: '<path d="M12 5v14M5 12h14"/>',
    updates: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18M7 14h7"/>',
    recs: '<path d="M6 4h12v17l-6-4-6 4z"/>',
    plans: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v5m10-5v5M3 11h18"/>',
    sparkle: '<path d="m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4z"/>',
    heart: '<path d="M20 5.7c-2-2-5.7-1.6-8 1.6-2.3-3.2-6-3.6-8-1.6-2.5 2.6-1.6 6.1.6 8.5L12 21l7.4-6.8c2.2-2.4 3.1-5.9.6-8.5z"/>',
    refresh: '<path d="M20 9a8 8 0 0 0-14-3L3 9m0-5v5h5m-4 6a8 8 0 0 0 14 3l3-3m0 5v-5h-5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0z"/><circle cx="12" cy="10" r="2"/>',
    check: '<path d="m4 12 5 5L20 6"/>', people: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20v-2a7 7 0 0 1 14 0v2m1-15a4 4 0 0 1 0 7m2 3a5 5 0 0 1 3 5"/>'
  };
  const icon = (name,x,y,size=18,color=plum,filled=false) =>
    `<g transform="translate(${x} ${y}) scale(${size/24})" fill="${filled ? color : 'none'}" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${symbols[name]}</g>`;
  const avatar = (x,y,who,fill='#ebd9ce',r=16) => circle(x,y,r,fill) +
    txt(x,y+4,who[0],r*.85,ink,700,'text-anchor="middle"');
  const artPaths = {
    house: '<path fill="#d2bff3" d="M8 48V29l20-15 20 15v20z"/><path fill="#9273c9" d="m4 30 24-19 24 19-4 5-20-15-20 15z"/><path fill="#ffe1bd" d="M23 49V36a5 5 0 0 1 10 0v13"/><path d="M14 37h3m22 0h3m-11 5h.2M6 50h45"/><path stroke="#d89553" d="m42 11 3-5m3 10 6-2"/>',
    cup: '<path fill="#fff5df" d="M8 26h31v12q-1 14-15 14T8 38z"/><path fill="none" d="M39 29h3q12 0 8 10-2 5-12 5M8 53h38"/><path fill="none" stroke="#a67866" d="M19 21q-5-4 0-9m8 8q6-5 0-11"/><path fill="#c59cce" d="M19 32q3-3 6 1 3-4 6-1 3 4-6 10-9-6-6-10z"/>',
    book: '<path fill="#f3d9b6" d="m8 21 16-5 9 4 15-2v28l-16 3-9-3-15 4z"/><path fill="#fff4dd" d="m9 17 15-3 8 4 16-3v26l-16 4-8-4-15 4z"/><path d="M32 18v27m-20-20 9-2m-9 7 9-2m15-3 8-2"/><path fill="#bc91c6" d="m38 17 5-1v12l-3-2-2 2z"/>',
    film: '<rect x="7" y="22" width="42" height="27" rx="4" fill="#cbb7ed"/><path fill="#f9f1fb" d="m6 17 40-9 2 10-40 9z"/><path d="m15 15 6 8m5-11 6 8m4-11 6 8"/><path fill="#fff3cd" d="m24 30 9 5-9 5z"/>',
    supper: '<path fill="#f6d6ba" d="M6 32h45q-4 17-22 17T6 32z"/><path fill="#fff3d8" d="M10 31q9-14 19-5 11-7 19 5z"/><path d="m34 25 8-17m-3 19 9-16M23 50h13"/><path fill="none" stroke="#b696c2" d="M17 22q-5-4 0-10m8 7q4-5 0-11"/>'
  };
  const art = (which,x,y,size) => `<g transform="translate(${x} ${y}) scale(${size/58})" fill="none" stroke="#59416f" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round">${artPaths[which]}</g>`;
  const shorten = (s,max) => Array.from(s).length > max ? Array.from(s).slice(0,max-1).join('')+'…' : s;
  function wrap(s, width = 39) {
    const words = s.trim().split(/\s+/), rows = [];
    for (const word of words) {
      if (rows.length && (rows[rows.length-1]+' '+word).length <= width) rows[rows.length-1] += ' '+word;
      else rows.push(word);
    }
    return rows.slice(0,2).map((v,i) => shorten(v + (i===1 && rows.length>2 ? '…' : ''),width));
  }

  function render(id, s = initialState()) {
    const meta = frames.find(f => f.id === id);
    if (!meta) throw new Error(`Unknown frame: ${id}`);
    const room = rooms[s.room], feed = s.feeds[s.room], local = s.room === 0;
    const actions = [], fields = [], pieces = [];
    const put = (name, body) => pieces.push(layer(name,body));
    const act = (x,y,w,h,label,action) => actions.push({x,y,w,h,label,action});
    const outline = (x,y,w,h,fill=white) => rect(x,y,w,h,18,fill,line);
    const rule = (x,y,w) => rect(x,y,w,1,0,line);
    const smallLink = (x,y,text) => txt(x,y,text,13,plum,700);
    const member = (x,y) => avatar(x,y,'M','#e8dafa');
    const roomIcon = local ? 'house' : 'supper';
    const clubIcon = local ? 'book' : 'film';
    const tabIds = ['room','recs','plans'];
    function header() {
      put('Room-heading', rect(20,25,48,48,16,tint) + art(roomIcon,23,26,43) +
        title(79,48,room.name,26) + icon('down',235,33,16,muted) + icon('lock',80,58,12,muted) +
        txt(97,68,`Private room · ${room.members} members`,12,muted) +
        circle(345,49,20,tint) + icon('plus',335,39,20));
      act(17,17,245,65,'Switch bubbles','switcher');
      act(321,25,48,48,'Create a post','new-update');
      let nav = '';
      ['Updates','Recs','Plans'].forEach((name,i) => {
        const x=22+116*i, selected=id===tabIds[i];
        nav += icon(['updates','recs','plans'][i],x+18,100,17,selected?plum:muted) +
          txt(x+42,114,name,14,selected?plum:muted,selected?700:500);
        if(selected) nav += rect(x+10,131,96,3,1.5,plum);
        act(x,86,115,48,name,tabIds[i]);
      });
      put('Room-navigation',rule(20,133,350)+nav);
    }
    function back(to, text) {
      put('Back-navigation',circle(40,44,19,tint)+icon('back',31,35,18)+smallLink(70,49,text)+member(347,44));
      act(19,19,250,51,`Back to ${text}`,to);
    }
    function privacy(y, text = `Only visible to ${room.name}`) {
      put('Privacy-note',icon('lock',24,y-10,13,muted)+txt(45,y,text,12,muted));
    }
    function planRow(y) {
      return outline(22,y,346,75) + rect(34,y+10,51,55,12,'#f1e8fb') +
        txt(59.5,y+29,room.shortDay,9,plum,700,'text-anchor="middle" letter-spacing="1"') +
        txt(59.5,y+50,room.date,20,plum,700,'text-anchor="middle"') +
        title(98,y+32,room.event,21)+txt(99,y+54,`${room.frequency} · ${room.time}`,12,muted)+icon('next',338,y+29,15);
    }
    function clubRow(y) {
      return outline(22,y,346,74) + rect(34,y+11,50,50,13,'#fff0e2') + art(clubIcon,39,y+15,41) +
        title(98,y+33,room.club,21) + txt(99,y+54,`${room.clubCount} members · Vote on our next pick`,12,muted) +
        icon('next',338,y+29,15);
    }
    function gatheringArt() {
      let scene = rect(22,96,346,171,23,'url(#warm-wash)');
      scene += circle(296,140,23,'#f6d59f') + '<path d="M28 247q72-32 160-9t172-2" fill="none" stroke="#cbb7de" stroke-width="2"/>';
      if (local) {
        for(const [x,y,w,h,c] of [[68,133,60,101,'#e6c6d3'],[130,115,73,118,'#bfabe1'],[206,141,56,94,'#efd2bc']]) {
          scene += rect(x,y,w,h,2,c,'#735d82')+rect(x-3,y-3,w+6,5,1,'#85689c');
          for(let row=0; row<2; row++) for(let col=0; col<2; col++)
            scene += rect(x+9+col*(w-31),y+11+row*24,13,16,2,'#fff1d8','#917c95')+rect(x+15+col*(w-31),y+11+row*24,1,16,0,'#917c95');
          scene += rect(x+w/2-9,y+h-34,18,34,7,'#735787')+rect(x+w/2-14,y+h-2,28,4,0,'#ba9dac')+rect(x+w/2-18,y+h+2,36,4,0,'#c7afbf');
        }
        scene += '<path d="M299 233v-38m0 17-10-10m10 3 7-10" fill="none" stroke="#776985" stroke-width="3"/>'+circle(298,185,18,'#abb8a6')+circle(310,193,12,'#bac5b0')+circle(287,193,12,'#a4b29f');
      } else scene += art('supper',117,116,143);
      return scene;
    }

    if (tabIds.includes(id)) header();
    switch(id) {
      case 'room': {
        const prompt=room.prompts[feed.prompt], mine=feed.posts.length>0;
        put('Welcome',over(23,165,'THE COMMON ROOM')+title(22,204,'Good to see you, Maya.',32)+txt(23,229,`A little news from your ${room.who}.`,15,muted));
        put('Icebreaker',rect(22,250,346,171,22,'url(#warm-wash)')+over(41,278,'THE ROOM PROMPT',plum)+
          icon('sparkle',318,265,24,'#ae88ca')+title(40,317,prompt[0],29)+title(40,349,prompt[1],29)+
          label(40,365,102,39,'I’ll go first',true)+icon('refresh',160,377,15,muted)+txt(181,389,'New prompt',13,muted,700));
        act(38,360,107,48,'Answer the room prompt','reply'); act(152,360,123,48,'Show another prompt','prompt');
        put('Quick-composer',outline(22,434,346,51)+member(49,460)+txt(77,465,'Share something else…',15,muted,600)+icon('plus',333,449,20));
        act(22,434,346,51,'Share an update','new-update');
        const lines=mine?wrap(feed.posts[0].text):room.update;
        put('Latest-update',over(23,518,'LATEST IN YOUR ROOM')+outline(22,531,346,128,paper)+
          avatar(49,558,mine?'M':room.host,mine?'#e8dafa':'#f1d8c6')+txt(76,556,mine?'Maya (you)':room.host,14,ink,700)+
          txt(76,572,mine?'Just now':'Today · Little update',11,muted)+
          lines.map((v,i)=>txt(39,596+i*18,v,14)).join('')+
          icon('heart',39,631,15,plum,feed.liked)+txt(61,643,String((mine?0:4)+Number(feed.liked)),12,plum,700)+
          smallLink(238,643,`Replies (${feed.replies.length})  ›`));
        act(30,617,65,41,feed.liked?'Remove heart':'Send a heart','like');
        act(226,616,126,42,'Open replies','thread');
        put('Next-gathering',over(23,692,'COMING UP')+smallLink(307,692,'All plans')+planRow(706));
        act(296,665,73,39,'See all plans','plans'); act(22,706,346,75,room.event,'event');
        break;
      }
      case 'compose': {
        back(s.mode==='rec'?'recs':'room',room.name);
        const rec=s.mode==='rec', prompt=s.promptReply ? room.prompts[feed.prompt].join(' ') : '';
        put('Composer-title', over(23,107,'FROM MAYA · TO '+room.name.toUpperCase())+title(22,149,'Share a little.',37)+
          txt(23,176,'For the people in this room, not the whole world.',14,muted));
        put('Post-type',label(22,207,96,41,'Update',!rec)+label(126,207,170,41,'Recommendation',rec));
        act(22,205,96,45,'Write an update','type-update'); act(126,205,170,45,'Write a recommendation','type-rec');
        const placeholder=rec?'What makes it worth trying?':'Tell the room something small…';
        put('Writing-area',outline(22,274,346,232)+over(39,303,rec?'YOUR RECOMMENDATION':'YOUR UPDATE')+
          (rec?txt(39,331,'Name of your find',15,ink,700)+rule(39,345,312):'')+
          txt(39,rec?371:333,placeholder,14,muted)+member(52,478)+txt(78,483,'Maya · posting as yourself',12,muted));
        if(rec) fields.push({x:34,y:310,w:320,h:34,key:'recName',label:'Name of your find',placeholder:'Name of your find',limit:45,single:true});
        fields.push({x:34,y:rec?352:315,w:320,h:rec?91:128,key:'draft',label:rec?'Why you recommend it':'Your update',placeholder,limit:180});
        put('Writing-cue',rect(22,530,346,100,16,'url(#warm-wash)')+over(39,557,prompt?'THE ROOM ASKED':'A LITTLE NUDGE',plum)+
          wrap(prompt || (rec?'A useful rec has a name and a reason to go.':'The tiny things count. What would you tell a friend over coffee?'),41).map((v,i)=>txt(39,584+i*19,v,14)).join(''));
        put('Share-button',label(22,669,346,49,rec?'Share recommendation':'Share with my bubble',true));
        act(22,669,346,49,'Publish to '+room.name,'publish'); privacy(747);
        break;
      }
      case 'recs': {
        put('Recommendations-title',over(23,166,'PASSED FROM PERSON TO PERSON')+title(22,207,'The rec shelf.',37)+txt(23,233,'Good finds, with a familiar name behind them.',14,muted));
        put('Recommendation-filters',label(22,255,90,36,'All recs',!s.savedOnly)+label(121,255,88,36,'Saved',s.savedOnly));
        act(22,252,90,43,'Show all recommendations','all'); act(121,252,88,43,'Show saved recommendations','saved');
        const matches=[...feed.recs,...room.recs].map((r,i)=>({r,key:i-feed.recs.length})).filter(({key})=>!s.savedOnly||feed.saved.includes(key));
        const page=Math.min(s.shelfPage,Math.max(0,Math.ceil(matches.length/3)-1));
        const items=matches.slice(page*3,page*3+3);
        items.forEach(({r,key},i)=>{
          const y=315+i*125, saved=feed.saved.includes(key);
          put('Recommendation-'+i,outline(22,y,346,112)+rect(34,y+14,59,64,15,i%2?tint:'#fcf0e2')+
            art(r[4],39,y+21,49)+over(105,y+26,r[3].toUpperCase())+
            title(104,y+52,shorten(r[0],19),22)+txt(105,y+73,`From ${r[2]}`,12,muted)+
            txt(37,y+96,shorten(r[1],44),13)+circle(343,y+26,15,saved?tint:paper)+icon('recs',335,y+18,16,plum,saved));
          act(321,y+4,44,44,`${saved?'Unsave':'Save'} ${r[0]}`,`save:${key}`);
        });
        if(!items.length) put('Empty-shelf',outline(22,315,346,120,paper)+title(39,359,'A shelf of your own.',23)+txt(39,390,'Tap a bookmark on All recs to keep it here.',14,muted));
        if(matches.length>3) {
          put('Shelf-pages',smallLink(170,696,`Page ${page+1} of ${Math.ceil(matches.length/3)}   ›`));
          act(143,672,135,34,'Next shelf page',`shelf:${(page+1)%Math.ceil(matches.length/3)}`);
        }
        put('Add-recommendation',label(22,710,346,48,'+   Add a recommendation',true));
        act(22,710,346,48,'Add a recommendation','new-rec'); privacy(785);
        break;
      }
      case 'plans': {
        put('Agenda-title',over(23,166,'THE ROOM CALENDAR')+title(22,207,'Plans together.',37)+txt(23,234,'Familiar faces. A time and a place.',15,muted));
        put('Featured-plan',rect(22,262,346,174,22,'url(#warm-wash)')+over(40,291,'ON REPEAT',plum)+
          title(39,333,room.event,31)+txt(40,359,`${room.when} · ${room.time}`,14)+label(40,378,108,39,'View plan',true)+art(roomIcon,272,312,77));
        act(22,262,346,174,'View '+room.event,'event');
        put('Club-events',over(23,478,'FROM YOUR CLUBS')+clubRow(495));
        act(22,495,346,74,`Open ${room.club}`,'club');
        put('Planning-note',rule(22,609,346)+icon('people',24,633,18,muted)+txt(54,646,'One calendar for your room and its clubs.',14,muted));
        break;
      }
      case 'event': {
        back('plans','Room plans'); put('Gathering-illustration',gatheringArt());
        put('Gathering-title',over(23,301,'A ROOM RITUAL',plum)+title(22,343,room.event,36)+
          room.description.map((v,i)=>txt(23,375+i*21,v,15,muted)).join(''));
        put('Meeting-details',outline(22,421,346,130,paper)+icon('plans',39,443,19)+txt(69,457,`${room.when} · ${room.time}`,15,ink,700)+
          txt(69,478,room.frequency,13,muted)+rule(39,490,310)+icon('pin',39,507,19)+txt(69,522,room.where,14));
        const head=room.attending+Number(feed.rsvp==='in');
        put('Attendance',avatar(40,588,room.host)+avatar(65,588,room.other,'#d7e4dc')+avatar(90,588,'J','#dacff0')+
          txt(115,586,`${head} ${room.who} in`,15,ink,700)+txt(115,604,`Hosted by ${room.host}`,12,muted));
        put('RSVP',over(23,652,'WILL WE SEE YOU?')+
          [['in','Count me in',126],['maybe','Maybe',88],['out','Not this time',116]].map(([key,v,w],i)=>{
            const x=[22,156,252][i]; act(x,671,w,46,v,`rsvp:${key}`);
            return label(x,671,w,46,(feed.rsvp===key?'✓ ':'')+v,feed.rsvp===key);
          }).join('')+txt(23,747,feed.rsvp?'Your response is shared with the room.':'Pick a response. You can change it later.',13,muted));
        break;
      }
      case 'club': {
        back('plans','Room plans');
        put('Club-heading',over(23,108,'A CLUB INSIDE '+room.name.toUpperCase())+title(22,151,room.club,38)+
          icon('people',23,170,16,muted)+txt(48,183,`${room.clubCount} members · Private club`,14,muted));
        put('Current-pick',rect(22,216,346,165,22,'url(#warm-wash)')+over(40,246,'ON OUR SHELF',plum)+
          art(clubIcon,38,265,83)+txt(140,292,room.currentNote,13,muted)+title(139,322,room.current,22)+txt(140,348,`Picked by ${room.other}`,13,muted));
        put('Club-poll',over(23,428,'PICK THE NEXT ONE')+title(22,467,'What’s next?',30)+txt(23,493,'One vote per member. Choose your favorite.',14,muted));
        room.picks.forEach((v,i)=>{
          const y=518+i*74, selected=feed.vote===i;
          put('Choice-'+i,outline(22,y,346,61,selected?tint:white)+circle(51,y+31,11,selected?plum:'#eae4ef')+
            (selected?icon('check',44,y+24,14,white):'')+txt(74,y+36,v,15,ink,selected?700:400)+
            txt(348,y+36,`${[2,1][i]+Number(selected)} votes`,12,muted,400,'text-anchor="end"'));
          act(22,y,346,61,'Vote for '+v,`vote:${i}`);
        });
        privacy(717,`Only ${room.club.toLowerCase()} members can vote`);
        break;
      }
      case 'switcher': {
        back('room','My room');
        put('Switcher-heading',over(23,111,'SIGNED IN AS MAYA')+title(22,155,'My bubbles.',39)+txt(23,185,'Different circles. Still your people.',15,muted));
        rooms.forEach((r,i)=>{
          const y=228+i*134, selected=i===s.room;
          put('Room-'+i,outline(22,y,346,116,selected?'#f5f0fc':white)+
            rect(38,y+24,60,62,18,i?'#fff0de':'#e8dbf8')+art(i?'supper':'house',43,y+30,50)+
            over(112,y+28,r.kind.toUpperCase())+title(111,y+58,r.name,25)+txt(112,y+81,`${r.members} members · Private`,13,muted)+
            (selected?icon('check',333,y+51,17):icon('next',333,y+51,17)));
          act(22,y,346,116,'Enter '+r.name,`enter:${i}`);
        });
        put('Audience-reminder',rect(22,538,346,123,18,'url(#warm-wash)')+icon('lock',40,559,18)+
          title(40,606,'A room of their own.',23)+txt(41,635,'Posts stay in the bubble you share them with.',13,muted));
        break;
      }
      case 'thread': {
        back('room',room.name);
        const mine=feed.posts.length>0, note=mine?feed.posts[0].text:room.update.join(' ');
        put('Thread-heading',over(23,104,'LITTLE UPDATE')+title(22,147,'Around a post.',36));
        const postLines=note.match(/.{1,40}(?:\s|$)|.{1,40}/gu)||[];
        put('Original-update',outline(22,174,346,178,'#f8f4fc')+avatar(49,203,mine?'Maya':room.host)+
          txt(77,208,mine?'Maya (you)':room.host,15,ink,700)+
          postLines.slice(0,6).map((v,i)=>txt(39,238+19*i,v.trim(),14)).join(''));
        put('Recent-replies',over(23,394,`LATEST REPLIES · ${feed.replies.length} TOTAL`)+
          feed.replies.slice(-3).map((r,i)=>{const y=414+71*i;return avatar(41,y+14,r.who,r.who==='Maya'?tint:'#d7e4dc')+
            txt(68,y+10,r.who,13,ink,700)+wrap(r.text,40).map((v,j)=>txt(68,y+31+j*17,v,13)).join('');}).join('')+
          (!feed.replies.length?txt(23,438,'Be the first to reply.',14,muted):''));
        put('Reply-box',outline(22,641,346,69)+txt(39,674,'Add a reply…',14,muted)+label(22,724,346,46,'Reply as Maya',true));
        fields.push({x:33,y:650,w:323,h:50,key:'replyDraft',label:'Your reply',placeholder:'Add a reply…',limit:80});
        act(22,724,346,46,'Send reply','send-reply');
        break;
      }
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="frame-description"><title id="frame-description">${esc(meta.title+' — '+room.name)}</title><defs><linearGradient id="warm-wash" x1="0%" y1="0%" x2="100%" y2="80%"><stop stop-color="#eee7fc"/><stop offset="1" stop-color="#fff0e3"/></linearGradient></defs>${rect(.75,.75,W-1.5,H-1.5,35,white,'#dcd5e4')}${pieces.join('\n')}</svg>`;
    return { svg,actions,fields };
  }
  const file = f => `frames/${f.number}-${f.id}.svg`;
  return {frames, rooms, initialState, render, file, W, H};
})();

if (typeof module !== 'undefined') {
  module.exports = BubbleFrames;
  if (require.main === module) {
    const fs = require('node:fs'), path = require('node:path');
    fs.mkdirSync(path.join(__dirname,'frames'),{recursive:true});
    for (const f of BubbleFrames.frames) fs.writeFileSync(path.join(__dirname,BubbleFrames.file(f)),BubbleFrames.render(f.id).svg+'\n');
  }
}
