// The demo opens on a fixed Wednesday so the weekly plans are always walkable.
const BubbleDemo = (() => {
  const me = 'Utkarsh';
  const people = {
    Utkarsh:{name:'Utkarsh Roy',color:'#ddcdf6',handle:'utkarsh.roy',bio:'In SF. Usually the one asking “same time next week?” Bringing an extra chair to the stoop.',interests:['Neighborhood walks','Co-op games','Trying new recipes']},
    John:{name:'John Park',color:'#f4dac1',handle:'johnpark',bio:'Stoop regular. Always has a ramen place in mind.',interests:['Cooking','Record shops']},
    Maria:{name:'Maria Cruz',color:'#f2d5de',handle:'mariac',bio:'Will stay for the credits and talk about the soundtrack on the walk home.',interests:['Cinema','Film scores','Long walks']},
    Claire:{name:'Claire Nolan',color:'#d2e6df',handle:'claire.n',bio:'Happiest when the trail ends somewhere near the water.',interests:['Trail running','Tide pools']},
    Alyssa:{name:'Alyssa Shah',color:'#ead9ba',handle:'alyssas',bio:'Sketching the block, one front step at a time.',interests:['Drawing','Gardening']},
    Ryan:{name:'Ryan Wells',color:'#cdddf3',handle:'ryanw',bio:'Here for a double feature and a late-night snack.',interests:['Movies','Soundtracks']},
    Theo:{name:'Theo James',color:'#d3e6ee',handle:'theoj',bio:'Book in my bag, bread in the oven.',interests:['Baking','Paperbacks']},
    Ezra:{name:'Ezra Lang',color:'#eddbec',handle:'ezral',bio:'Setting another place at the table.',interests:['Pasta','Pottery']},
    Nina:{name:'Nina Bell',color:'#dce5bc',handle:'ninab',bio:'Collecting recipes on little slips of paper.',interests:['Food markets','Travel']}
  };
  const account={email:'utkarsh.roy@example.test',joined:'March 2026'};
  const dmThreads=new Map([
    ['John',[
      {author:'John',when:'2026-06-10T17:12:00',body:'Found the plum paint for your bench. Want me to bring a brush on Friday?'},
      {author:me,when:'2026-06-10T17:19:00',body:'Yes please! I’ll bring the drop cloth so the steps don’t match the bench.'}
    ]],
    ['Nina',[
      {author:me,when:'2026-06-10T18:33:00',body:'One last pancake question: can I freeze a couple before frying?'},
      {author:'Nina',when:'2026-06-10T18:38:00',body:'Yep! Put parchment between them. Straight from freezer to pan works for me.'}
    ]]
  ]);
  const menus = {
    ate:{title:'Ate',verb:'I ate',prompt:'Where did you eat?',placeholder:'Marufuku Ramen',icon:'bowl'},
    watched:{title:'Watched',verb:'I watched',prompt:'What did you watch?',placeholder:'Dune 3',icon:'film'},
    bought:{title:'Bought',verb:'I bought',prompt:'What did you buy?',placeholder:'A secondhand pasta roller',icon:'bag'},
    went:{title:'Went to',verb:'I went',prompt:'Where did you go?',placeholder:'Sausalito by ferry',icon:'pin'},
    ran:{title:'Ran',verb:'I ran',placeholder:'Sunset Spring 4K',icon:'flag'},
    hiked:{title:'Hiked',verb:'I hiked',placeholder:'Lands End Trail',icon:'pin'},
    concert:{title:'Live music',verb:'I saw a show',placeholder:'The Fillmore',icon:'music'},
    made:{title:'Made',verb:'I made',prompt:'What did you make?',placeholder:'Scallion pancakes',icon:'bowl'},
    read:{title:'Read',verb:'I read',prompt:'What did you read?',placeholder:'Project Hail Mary',icon:'book'},
    played:{title:'Played',verb:'I played',prompt:'What did you play?',placeholder:'A very competitive round of Codenames',icon:'game'},
    listened:{title:'Listened to',verb:'I listened',prompt:'What was on repeat?',placeholder:'Our fog-run playlist',icon:'music'},
    tried:{title:'Tried',verb:'I tried',prompt:'What did you try?',placeholder:'A beginner pottery class',icon:'sparkle'},
    working:{title:'Working on',verb:'I’m working on',prompt:'What are you working on?',placeholder:'A bench for the stoop',icon:'tools'},
    spotted:{title:'Spotted',verb:'I spotted',prompt:'What caught your eye?',placeholder:'A tiny free library',icon:'eye'},
    celebrated:{title:'Celebrated',verb:'I celebrated',prompt:'What are you celebrating?',placeholder:'Our first finish line together',icon:'flag'}
  };
  const verdicts = ['Highly recommend','It was okay','Don’t recommend','Mixed'];
  const photo = {kind:'photo',src:'assets/stoop.svg',name:'A sketch of the stoop at sunset'};
  const coast = {kind:'photo',src:'assets/coast.svg',name:'The coast path above the bay'};
  function post(id,author,when,body,extra={}) {
    return {id,author,when,body,replies:[],hearts:[],...extra};
  }
  function plan(id,title,starts,time,place,extra={}) {
    return {id,title,starts,ends:starts,time,place,host:me,note:'',rsvps:{},pictures:[],choices:[],slots:[],picks:{},dates:{},...extra};
  }
  const frequencies={daily:'Daily',weekly:'Weekly',fortnightly:'Every two weeks',monthly:'Monthly'};
  function repeatPlan(first,frequency,count) {
    if(!Object.hasOwn(frequencies,frequency)||!Number.isInteger(count)||count<2||count>52||first.slots.length)
      throw new RangeError('Choose a repeat schedule with one confirmed date and 2–52 gatherings.');
    const anchor=new Date(first.starts+'T00:00:00Z'), duration=new Date(first.ends+'T00:00:00Z')-anchor;
    const series={id:first.id,frequency,count};
    return Array.from({length:count},(_,i)=>{
      const start=new Date(anchor);
      if(frequency==='monthly'){
        // Anchor to the original day, even after a shorter month (Jan 31 → Feb 28 → Mar 31).
        start.setUTCMonth(anchor.getUTCMonth()+i+1,0);
        start.setUTCDate(Math.min(anchor.getUTCDate(),start.getUTCDate()));
      }else start.setUTCDate(anchor.getUTCDate()+i*{daily:1,weekly:7,fortnightly:14}[frequency]);
      const end=new Date(start.getTime()+duration);
      if(!Number.isFinite(end.getTime())||end<start||end.getUTCFullYear()>9999)
        throw new RangeError('The series extends beyond the supported calendar. Choose an earlier date or fewer gatherings.');
      const occurrence=i===0?first:plan(`${first.id}-${i+1}`,first.title,start.toISOString().slice(0,10),first.time,first.place,{
        ends:end.toISOString().slice(0,10),host:first.host,note:first.note,map:first.map,online:first.online,choices:[...first.choices]
      });
      return {...occurrence,series,number:i+1};
    });
  }
  const stoop = plan('stoop','The Friday stoop','2026-06-12','18:00','Landers Street, San Francisco',{
    host:'John',note:'Bring a chair and something to sip. We’ll order dinner together before the sun goes down.',
    choices:['Marufuku Ramen','Picnic on the steps'],picks:{John:0,Maria:0,Claire:1},rsvps:{John:'Yes',Claire:'Yes',Maria:'Maybe'},pictures:[photo]
  });
  const trip = plan('coast','A weekend by the coast','2026-06-19','10:00','Point Reyes Station, CA',{
    ends:'2026-06-21',host:'Claire',note:'Two nights by the water. Which weekend works for you?',
    slots:[['2026-06-19','2026-06-21'],['2026-06-26','2026-06-28']],dates:{John:0,Claire:1},pictures:[coast]
  });
  function story(id,author,when,body,extra,comments) {
    const time='2026-06-'+when+':00';
    const replies=comments.map(([author,body],i)=>({author,body,when:new Date(new Date(time).getTime()+(i+1)*180000).toISOString()}));
    return post(id,author,time,body,{...extra,replies});
  }
  const pancakes={kind:'photo',src:'assets/pancakes.svg',name:'Recipe card: scallion pancakes, folded in spirals'};
  const route={kind:'photo',src:'assets/run-loop.svg',name:'Hand-drawn Crissy Field out-and-back route'};
  const bubbles = [
    {id:'landers-st',name:'Landers St',theme:'lilac',kind:'Neighborhood',intro:'Front steps, borrowed tools, and the people on your block.',admin:me,members:[me,'John','Maria','Claire','Alyssa','Ryan'],
      posts:[
        post('ramen','John','2026-06-10T18:12:00','I had the tonkotsu ramen. The broth alone was worth the walk.',{
          type:'ate',lead:'Dinner at',subject:'Marufuku Ramen',verdict:verdicts[0],hearts:['Maria','Claire','Alyssa',me],
          replies:[{author:'Maria',body:'Adding this to our Friday dinner poll.',when:'2026-06-10T18:20:00'},{author:'John',body:'Good call. Let’s get a table near the window.',when:'2026-06-10T18:24:00'}]}),
        story('library','Maria','10T16:30','There’s a shelf at kid height and a sign that says “dinosaurs welcome.” Anyone have picture books to spare?',{type:'spotted',subject:'A little free library on Landers',hearts:['Ryan','Alyssa']},[['Alyssa','I have two! I’ll bring them to the stoop.'],['Maria','Perfect. I’ll take the walk with you after dinner.']]),
        story('bench',me,'10T13:05','The offcuts are finally a bench. Sage green or plum against the brick?',{type:'working',subject:'A two-person stoop bench',hearts:['Claire']},[['Claire','Plum. It’ll match the big planter!'],['John','I have half a tin of exterior plum. Yours if you want it.']]),
        story('porch','Alyssa','09T19:00','Drew this while everyone was arguing about dinner. Yes, that tiny blob on the stairs is the neighbor’s dog.',{media:photo,hearts:['Maria','Ryan']},[['John','The dog attended for the full two hours. She belongs in the picture.']]),
        story('walk','Ryan','09T12:20','A tiny moving postcard for anyone who missed sunset.',{media:{kind:'video',src:'assets/stoop.webm',poster:photo.src,name:'Moving stoop postcard'}},[['Alyssa','That pink sky! Linking this week’s pictures to the stoop plan.']]),
        story('chairs','John','08T10:00','I’ve got two folding chairs to spare for Friday. Anyone need one?',{},[['Claire','One for me, please. I’ll bring the pitcher.'],['John','Done. Yellow chair has your name on it.']]),
        post('scout','Claire','2026-06-07T17:10:00','Scouting a trail for our weekend by the coast.',{media:coast})
      ],plans:[...repeatPlan(stoop,'weekly',6),trip,plan('picnic','Picnic on the steps','2026-06-05','17:30','Landers Street, San Francisco',{pictures:[photo],host:'Alyssa'})]},
    {id:'sf-fam',name:'SF Fam',theme:'apricot',kind:'SF friends',intro:'The group that says yes to one more ferry ride.',admin:'Maria',members:[me,'Maria','Ryan','Alyssa','Nina'],
      posts:[
        story('ferry','Nina','10T17:10','We missed the early boat and accidentally got the best light of the day. Where should we stop for lunch next time?',{type:'went',subject:'Sausalito by ferry',with:'Ryan',hearts:[me,'Maria']},[['Ryan','Counterpoint: missing it was excellent planning.'],[me,'Sandwiches on the dock before the ride home?']]),
        story('dune','Maria','10T12:30','The desert scenes were gorgeous. The story didn’t quite land for me. Spoilers in here, not in the group chat!',{type:'watched',subject:'Dune 3',with:'Alyssa and Ryan',verdict:verdicts[1],hearts:['Ryan']},[['Ryan','I’m still thinking about the soundtrack.'],['Alyssa','I counted at least three shots I want to paint.']]),
        story('pottery','Alyssa','09T16:15','Went in to make a mug. Came home with an excellent olive bowl.',{type:'tried',subject:'A wheel-throwing class in the Mission',hearts:['Nina',me]},[['Nina','Does the olive bowl accept pistachios? Asking for picnic purposes.']]),
        story('blanket',me,'08T11:40','Picnic inventory: one blanket, one deck of cards, zero working corkscrews. Can someone solve number three?',{},[['Maria','Packed. And I found the missing queen of hearts.']])
      ],plans:[plan('picnic-sf','Dolores Park blanket lunch','2026-06-13','12:30','Dolores Park, San Francisco',{host:'Maria',note:'Find us by the palms on the flat side. Vote on the lunch run; we’ll bring cards.',choices:['Mission burritos','Sandwiches and cherries'],picks:{Nina:0,Ryan:1},rsvps:{Maria:'Yes',Utkarsh:'Yes',Alyssa:'Maybe'}})]},
    {id:'undergrad-bubs',name:'Undergrad bubs',theme:'rose',kind:'Undergrad friend circle',intro:'Old roommates, new time zones, same inside jokes.',admin:'Theo',members:[me,'Theo','Ryan','Ezra','Nina'],
      posts:[
        story('codenames','Theo','10T15:32','Dad gave “campus, four” and then pointed at the board with his entire face. Still counting that as a win.',{type:'played',subject:'Codenames with the family',hearts:['Ezra',me]},[['Ezra','The eyebrow rule from dorm game night still applies.'],[me,'I’m putting “no expressive eyebrows” on the reunion invite.']]),
        story('paperback','Nina','09T20:12','Finished it on the train and missed my stop. Who’s done? I want to talk about the ending.',{type:'read',subject:'Project Hail Mary',verdict:verdicts[0]},[['Ryan','Thirty pages left. Give me until Thursday!']]),
        story('drive','Ryan','08T18:20','Found the playlist from our last campus drive. Track 7 still has that ridiculous key change.',{type:'listened',subject:'The 2016 road-trip playlist',hearts:['Theo']},[['Nina','We used to take the long exit just to finish that song.']]),
        story('reunion',me,'07T10:00','Can we pick a reunion weekend before we accidentally plan another reunion planning call?',{},[['Theo','Two weekends in the plan now. Vote before Friday?']])
      ],plans:[plan('reunion-weekend','Roommates, reunited','2026-07-17','16:00','Santa Cruz, CA',{ends:'2026-07-19',host:'Theo',slots:[['2026-07-17','2026-07-19'],['2026-07-24','2026-07-26']],dates:{Theo:0,Nina:1,Ryan:1},rsvps:{Theo:'Yes',Ezra:'Maybe'},note:'Two nights, one big breakfast, absolutely no air mattresses. Pick the weekend you can do.'})]},
    {id:'run-club',name:'Run club',theme:'mint',kind:'Running buddies',intro:'Conversational pace. Mandatory pastry discussion.',admin:'Claire',members:[me,'Claire','Alyssa','John'],
      posts:[
        story('first-5k','Claire','10T08:12','Alyssa just ran the whole loop without a walking break. We tried to make a finish line out of two jackets.',{type:'celebrated',subject:'Alyssa’s first nonstop 5K',hearts:[me,'John']},[['Alyssa','The jackets were extremely official. Thank you for the last hill.'],[me,'Still accepting medal designs made of croissants.']]),
        story('fog-loop','John','09T07:40','Drew the out-and-back for anyone joining late. Turn around at the warming hut, not the first coffee cart.',{media:route,hearts:['Claire']},[['Claire','Regroup at the benches. Nobody gets left behind.']]),
        story('shoes','Alyssa','08T18:15','Fine on the flat, too narrow at the toes on the downhill. Anyone else between sizes?',{type:'bought',subject:'A pair of trail shoes',verdict:verdicts[2]},[['John','Same here. I’ll bring my spare pair on Saturday for a fit check.']]),
        story('playlist',me,'07T09:10','One song each for the last kilometer. Mine has a very optimistic tempo.',{type:'working',subject:'Saturday’s finish-line playlist'},[['Claire','Can the last song be four minutes of applause?']])
      ],plans:[...repeatPlan(plan('fog-run','The fog loop + coffee','2026-06-13','08:00','Crissy Field East Beach, San Francisco',{host:'Claire',note:'Easy 5K, with a shorter turnaround if you want one. Bagels after.',pictures:[route],rsvps:{Claire:'Yes',Utkarsh:'Yes'},choices:['Waterfront out-and-back','Sheltered park loop'],picks:{Claire:0,John:0}}),'weekly',5)]},
    {id:'gta-online',name:'GTA online',theme:'sky',kind:'GTA Online crew',intro:'A standing lobby for very unserious race nights.',admin:'Ryan',members:[me,'Ryan','Ezra','Theo'],
      posts:[
        story('kart','Ryan','10T17:45','Four laps, identical karts, and somehow Ezra parked on the podium before the race ended.',{type:'played',subject:'The airport kart circuit',with:'Ezra and Theo',hearts:[me,'Theo']},[['Ezra','Style points are real points.'],['Theo','Same lobby Friday? I want a rematch without the banana-yellow kart.']]),
        story('checkpoint','Ezra','09T19:10','Moved checkpoint six. The rooftop jump is optional now, mostly because I have never landed it.',{type:'working',subject:'A custom stunt race',hearts:['Ryan']},[[me,'I volunteer as the person who tests the ground-level route.']]),
        story('paint',me,'08T20:00','Theme for the next car meet: your first car, but in the worst color you can find.',{},[['Ryan','Beige. Not even a fun beige.'],['Theo','I have been preparing for this my entire online career.']]),
        story('photo-finish','Theo','07T21:15','Won by 0.02 seconds and then drove directly into a hedge during the victory lap.',{type:'celebrated',subject:'A personal best on the pier circuit'},[['Ezra','Petition to make the hedge part of the track.']])
      ],plans:[plan('crew-night','Friday in the lobby','2026-06-12','20:30','Invite-only GTA Online lobby',{online:true,host:'Ryan',note:'8:30 pm Pacific. Ryan sends invites. First race starts ten minutes later so everyone can pick a color.',choices:['Airport karts','Custom stunt race','Pier time trial'],picks:{Ryan:1,Theo:0},rsvps:{Ryan:'Yes',Theo:'Yes',Ezra:'Maybe'}})]},
    {id:'cooking-club',name:'Cooking club',theme:'butter',kind:'Recipe exchange',intro:'Tried recipes, scribbled substitutions, and seconds.',admin:'Ezra',members:[me,'Ezra','Nina','Theo','John'],
      posts:[
        story('pancakes','Nina','10T18:28','Two cups flour, about ¾ cup hot water, pinch of salt. Rest 30 min. Roll thin, brush with oil, scatter scallions, coil and roll again. Pan-fry both sides. My fourth pancake looked like California.',{type:'made',subject:'Scallion pancakes',media:pancakes,hearts:[me,'Theo','John']},[['Theo','Mine spring back when I roll the coils. More water?'],['Nina','Cover them and give them another ten minutes first. Helped my second batch.'],[me,'Reporting back: the extra rest worked. No more accidental thick crust.']]),
        story('supper-test','Ezra','09T19:30','Swapped half the basil for carrot tops. The sauce was bright but a little bitter. Ideas?',{type:'tried',subject:'Carrot-top pesto'},[['John','A toasted walnut and a squeeze of lemon did it for me.'],['Ezra','Tried the lemon on the leftovers. Keeping it.']]),
        story('roller','Theo','08T14:05','Finally found one with the table clamp still in the box. Who wants to give it a spin on Sunday?',{type:'bought',subject:'A secondhand pasta roller',verdict:verdicts[0],hearts:['Nina']},[[me,'I’ll bring semolina. Calling dibs on the crank.']]),
        story('market','John','07T12:10','Market puzzle: twelve lemons for the price of four. I live alone. What freezes well?',{},[['Nina','Freeze the zest first, then juice in an ice tray. Future risotto will thank you.']])
      ],plans:[plan('supper','Sunday pasta swap','2026-06-14','17:30','Ferry Building, San Francisco',{host:'Ezra',note:'Meet at the market entrance, shop together, then head back to roll pasta. Vote for a filling.',choices:['Lemon ricotta','Roasted mushroom'],picks:{Nina:0,Utkarsh:1},rsvps:{Ezra:'Yes',Utkarsh:'Yes',Theo:'Maybe'}})]},
    {id:'choir',name:'Tuesday Choir',theme:'mint',kind:'Music friends',admin:'Maria',members:['Maria','John','Nina'],posts:[],plans:[]}
  ];
  return {me,people,account,menus,verdicts,bubbles,dmThreads,post,plan,frequencies,repeatPlan};
})();
