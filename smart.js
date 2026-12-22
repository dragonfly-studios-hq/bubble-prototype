// Offline suggestions for the fictional SF demo. No keystrokes or location leave the browser.
const BubbleSmart=(()=>{
  const catalog={
    book:[['The Kite Runner','Khaled Hosseini'],['King Lear','William Shakespeare'],['Kindred','Octavia E. Butler']],
    place:[['Marufuku Ramen','Japantown, San Francisco'],['Mandalay','Richmond District, San Francisco'],['Marlowe','SoMa, San Francisco']],
    destination:[['Sausalito','Marin County · Waterfront'],['Mission Dolores Park','San Francisco · Park'],['Ferry Building','San Francisco · Marketplace']],
    screen:[['Severance','TV series · 2022'],['Se7en','Film · 1995'],['Dune','Film · 2021']],
    game:[['Stardew Valley','Video game · Farming co-op'],['Star Realms','Board game · Deck building'],['Codenames','Board game · Word clues']],
    podcast:[['Hidden Brain','Podcast'],['Hidden Brain: You 2.0','Podcast series'],['Song Exploder','Podcast']],
    recipe:[['Miso butter noodles','Recipe · Weeknight dinner'],['Miso soup','Recipe · Soup'],['Scallion pancakes','Recipe · Pan-fried']],
    trail:[['Lands End Trail','San Francisco · Coastal trail'],['Land of Medicine Buddha','Soquel · Forest trail']],
    venue:[['The Fillmore','San Francisco · Concert venue'],['The Independent','San Francisco · Concert venue']],
    race:[['Bay to Breakers','San Francisco · May 2026 · 12K'],['Sunset Spring 4K','Demo race · May 2026 · 4K'],['Golden Gate Park 5K','Demo race · June 2026 · 5K']],
    product:[['Pasta roller','Kitchen gear'],['Trail shoes','Running gear']],
    experience:[['Wheel-throwing class','Pottery'],['Pasta workshop','Cooking class']],
    project:[['A two-person bench','Woodworking'],['A road-trip playlist','Music']],
    sighting:[['Little free library','Around town'],['Hummingbird','Wildlife']],
    milestone:[['First 5K','Running milestone'],['Graduation','Life milestone']]
  };
  const kinds={ate:'place',read:'book',watched:'screen',played:'game',listened:'podcast',made:'recipe',went:'destination',ran:'race',
    hiked:'trail',concert:'venue',bought:'product',tried:'experience',working:'project',spotted:'sighting',celebrated:'milestone'};
  const followups={
    'Hidden Brain':[['You 2.0: The Gift of Other People','Episode'],['You 2.0: How to Build a Better Job','Episode']],
    'The Fillmore':[['Fog City Sessions','Demo show · June 6'],['Juniper Arcade','Demo show · June 4']]
  };
  const norm=s=>s.toLowerCase().trim().replace(/^the\s+/,'');
  const isPlace=k=>['place','destination','trail','venue'].includes(k);
  function link(kind,name,detail=''){
    const q=encodeURIComponent(name+' '+detail);
    if(isPlace(kind))return 'https://www.google.com/maps/search/?api=1&query='+q;
    return kind==='book'?'https://books.google.com/books?q='+q:'https://www.google.com/search?q='+q;
  }
  function suggestions(type,query,posts,format=''){
    const category=kinds[type];
    if(!category||!query.trim())return [];
    const matches=s=>norm(s).startsWith(norm(query));
    const rows=[];
    for(const p of posts){
      const name=p.item?.name||p.subject,kind=p.item?.kind||kinds[p.type];
      if((!p.verdict&&category!=='recipe')||!name||!matches(name)||kind!==category)continue;
      const local=catalog[kind]?.find(([title])=>title===name);
      rows.push({name,kind,url:p.item?.url||link(kind,name,local?.[1]),format:p.item?.format||local?.[1].split(' · ')[0],source:p.id,
        detail:`${p.author} in this bubble · ${p.verdict||'Shared recipe'}${p.target?' · '+p.target:''}`});
    }
    for(const [name,detail] of catalog[category]){
      if(matches(name))rows.push({name,detail,kind:category,format:detail.split(' · ')[0],url:link(category,name,detail)});
    }
    return rows.filter((s,i)=>rows.findIndex(o=>o.name===s.name&&o.kind===s.kind)===i&&(category!=='game'||!format||s.format===format)).slice(0,5);
  }
  function related(item){
    return (Object.hasOwn(followups,item.name)?followups[item.name]:[]).map(([name,detail])=>({
      name,detail,kind:item.kind==='venue'?'show':'episode',url:link('search',name,item.name)
    }));
  }
  function recommendations(body,subject){
    const picks=[];
    for(const clause of body.split(/[.!?;,]|\b(?:but|although|however)\b/i)){
      const negative=/\b(?:a miss|disappointing|bland|awful|bad|terrible|skip|disliked|(?:not|wasn['’]t) (?:good|great|amazing)|(?:don['’]t|wouldn['’]t|cannot) recommend|didn['’]t (?:like|love|enjoy))\b/i.test(clause);
      const positive=/\b(?:amazing|excellent|fantastic|delicious|loved|perfect|great|really good|highly recommend)\b/i.test(clause);
      const neutral=/\b(?:okay|average|fine|so-so)\b/i.test(clause);
      if(!negative&&!positive&&!neutral)continue;
      const match=clause.trim().match(/^(?:(?:i|we)\s+(?:ordered|had|tried|loved|disliked)\s+)?(?:the\s+)?(.+?)(?:\s+(?:and (?:it|they) |(?:was|were|is|are)\b)|$)/i);
      let target=match?.[1]?.trim()||'';
      if(!target||target.length>60||/^(?:it|they|this|that|i|we|amazing|great|delicious|excellent|perfect|awful|bland|okay|fine|average|not|highly recommend)\b/i.test(target))target=subject;
      if(target)picks.push({value:negative?'Don’t recommend':positive?'Highly recommend':'It was okay',target});
    }
    if(subject&&new Set(picks.map(r=>r.value)).size>1)picks.push({value:'Mixed',target:subject});
    return picks.filter((r,i)=>picks.findIndex(o=>o.value===r.value&&o.target===r.target)===i).slice(0,6);
  }
  return {suggestions,related,recommendations};
})();
