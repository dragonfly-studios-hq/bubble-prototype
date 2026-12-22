const BubbleArt = (() => {
  const lines = {
    home:'<path d="m3 11 9-8 9 8M5 10v11h14V10M10 21v-7h4v7"/>',
    circles:'<circle cx="9" cy="13" r="6.5"/><path d="M10 5a6.4 6.4 0 1 1 7.5 10.1"/>',
    person:'<circle cx="12" cy="7.6" r="3.8"/><path d="M4.8 20c.6-4.1 3-6.2 7.2-6.2s6.6 2.1 7.2 6.2z"/>',
    game:'<path d="M7 7h10q4 0 5 10 0 4-4 1l-2-2H8l-2 2q-4 3-4-1Q3 7 7 7Z"/><path d="M6 11h5m-2.5-2.5v5m6.5-2.5h.1m3 2h.1"/>',
    music:'<path d="M9 17V6l11-3v11M9 9l11-3"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="17" cy="15" rx="3" ry="2"/>',
    tools:'<path d="m4 20 7-7m0-4 6 6 3-3-7-7-4-1-3 3z"/>',
    eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    flag:'<path d="M5 21V4m1 1q4-3 8 0t6 0v9q-3 3-7 0t-7 0"/>',
    film:'<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 11h18M6 6l3 5m3-5 3 5m2-5 3 5"/>',
    bowl:'<path d="M3 12h18c-1 6-4 8-9 8s-8-2-9-8Zm5 9h8m-3-11 5-7m-2 8 6-6"/>',
    bag:'<path d="M5 8h14l1 13H4zM9 10V7a3 3 0 0 1 6 0v3"/>',
    lock:'<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    feed:'<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18M7 14h7"/>',
    calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v5m10-5v5M3 11h18"/>',
    message:'<path d="M21 11a8 8 0 0 1-8 8H8l-5 3 1-7a8.5 8.5 0 1 1 17-4Z"/>',
    heart:'<path d="M20 5.7c-2-2-5.7-1.6-8 1.6-2.3-3.2-6-3.6-8-1.6-2.5 2.6-1.6 6.1.6 8.5L12 21l7.4-6.8c2.2-2.4 3.1-5.9.6-8.5z"/>',
    arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',chevron:'<path d="m9 6 6 6-6 6"/>',
    media:'<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8" cy="9" r="1.5"/><path d="m4 18 5-5 3 2 4-5 5 6"/>',
    sparkle:'<path d="m12 2 2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6z"/>',
    plus:'<path d="M12 4v16M4 12h16"/>', close:'<path d="m6 6 12 12M18 6 6 18"/>',
    clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
    pin:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
    people:'<circle cx="9" cy="8" r="3.5"/><path d="M2 20v-2a7 7 0 0 1 14 0v2m1-15a4 4 0 0 1 0 7m2 3a5 5 0 0 1 3 5"/>',
    check:'<path d="m4 12 5 5L20 6"/>', book:'<path d="M5 3h13v18l-6.5-4-6.5 4z"/>'
  };
  function icon(key,size=18) {
    return `<svg class="icon" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${lines[key]}</svg>`;
  }
  const portraits={
    John:['#dbac89','#493a35','#596c62','crop',false],
    Maria:['#b97d61','#503530','#8b5562','curl',false],Claire:['#f0c4a4','#965f44','#537370','bob',false],
    Alyssa:['#ba8366','#352e39','#9c744b','bob',true],Ryan:['#91654f','#312c33','#64738c','curl',true],
    Theo:['#b77f63','#554037','#597173','crop',true],Ezra:['#edbda4','#674d43','#885570','curl',false],
    Nina:['#d9a482','#483438','#668060','bob',false]
  };
  function portrait(who,bg) {
    if(who==='Utkarsh')return `<svg aria-hidden="true" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="#604090"/><text x="32" y="41" fill="#fff" text-anchor="middle" font-family="Georgia,serif" font-size="26">UR</text></svg>`;
    const [skin,hair,shirt,cut,glasses]=portraits[who];
    const fringe={bob:'M17 29q-1-18 15-18 16 0 16 19-9-2-12-10-6 7-19 9Z',crop:'M17 27q-3-15 9-16 10-5 17 2 6 2 5 13l-6-5q-9 4-18 0l-7 6Z',curl:'M16 27q-5-7 2-11-1-8 7-7 5-6 11-2 8-3 11 4 8 3 3 11l-4 5-4-7q-6 4-9 0-7 5-12 1Z'}[cut];
    return `<svg aria-hidden="true" viewBox="0 0 64 64" width="64" height="64"><circle cx="32" cy="32" r="32" fill="${bg}"/>
      ${cut==='bob'?`<path fill="${hair}" d="M13 44q4-7 3-17-1-17 16-17 18 0 17 18 0 11 3 16-18 9-39 0Z"/>`:''}
      <path d="M7 52q6-10 20-11h10q15 1 20 11a32 32 0 0 1-50 0Z" fill="${shirt}"/>
      <path d="M27 37h10v7q-5 6-10 0Z" fill="${skin}"/><ellipse cx="32" cy="29" rx="14" ry="15" fill="${skin}"/>
      <path fill="${hair}" d="${fringe}"/><g fill="#402f31"><circle cx="26" cy="29" r="1"/><circle cx="38" cy="29" r="1"/></g>
      ${glasses?'<g fill="none" stroke="#483643" stroke-width="1.6"><circle cx="25.5" cy="29" r="4.3"/><circle cx="38.5" cy="29" r="4.3"/><path d="M30 29q2-2 4 0"/></g>':''}
      <path d="M29 36q3 2 6-1" fill="none" stroke="#764a49" stroke-width="1.4" stroke-linecap="round"/></svg>`;
  }
  return {icon,portrait};
})();
