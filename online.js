// A single relay orders pad words, the same WebAssembly game runs on each device.
// No socket, analytics or polling until a player requests a room.
const $ = id=>document.getElementById(id);
const local=['localhost','127.0.0.1'].includes(location.hostname);
const endpoint=local?'ws://127.0.0.1:8791/ws':'wss://bomberman-rooms.containerapps.ru/ws';
const version='b3-1';
const arenaNames=['Blockbuster','Merry-Go-Round','Splish-Splash','Peekaboo','Slip N’ Slide',
  'Move N’ Groove','Sandman','Spitfire','Seesaw','Swamp Boogie','Секретная 1','Секретная 2'];
const names=['Bomberman','Bomber Kid','Metal Bomber','Pretty Bomber','Bomber Uhoo','Bomber Chun','Bomber Cossack','Mexican Bomber'];
const options={arena:arenaNames,bots:[0,1,2,3],wins:[1,2,3,4,5],minutes:[1,2,3,4,5]};
const fields=['mode',...Object.keys(options)];
const defaults={mode:'battle',arena:0,bots:0,wins:3,minutes:2};
function portrait(index,tag='span'){
  const p=document.createElement(tag);
  p.className='hero';
  p.title=names[index];
  p.setAttribute('aria-label',p.title);
  p.style.backgroundPosition=(index*100/7)+'% center';
  return p;
}

export function createOnline({game,input,speakers,paint,begin,end}){
  const panel=$('net'), online=$('online'), tip=$('net-tip');
  let socket=null, room=null, ticket=null, next=0, started=false, ports=0;
  let retry,deadline,timeout,recovers=false,returning=false,tipUntil=0;
  let lastPad=0,lastSent=0,startHeld=false;
  const playing=()=>room?.phase==='play';
  const host=()=>ticket?.slot===0;
  function note(s=''){
    $('net-alert').textContent=s;
    $('net-alert').hidden=!s;
  }
  function open(){
    input.clear(); speakers.clear();
    if(!panel.open)panel.showModal();
  }
  function hide(){
    input.clear();
    if(panel.open)panel.close();
    $('game').focus({preventScroll:true});
  }
  function send(m){
    if(socket?.readyState===WebSocket.OPEN)socket.send(JSON.stringify(m));
  }
  function busy(b){
    $('net-create').disabled=$('net-join').disabled=b;
  }
  function dispose(reason=''){
    clearTimeout(timeout);clearTimeout(retry);
    const old=socket;
    socket=null; old?.close();
    room=ticket=null; recovers=false;
    $('room-players').replaceChildren();
    $('room-code').textContent='';
    $('net-code').value='';
    $('net-close').hidden=$('net-entry').hidden=false;
    $('net-room').hidden=tip.hidden=true;
    $('net-title').textContent='Игра по сети';
    online.classList.remove('live');
    online.querySelector('span').textContent='По сети';
    busy(false);note(reason);
    if(started){started=false;end();}
    if(reason)open();else hide();
  }
  function render(){
    const {players,config,paused}=room;
    const self=players.find(p=>p.slot===ticket.slot);
    if(!self)return;
    const active=playing(), coop=config.mode==='coop';
    const waiting=players.find(p=>!p.online);
    const canStart=players.length>=2 && players.every(p=>p.ready&&p.online);
    online.classList.toggle('live',active);
    online.querySelector('span').textContent=active?'Игрок '+(ticket.slot+1):'По сети';
    $('net-entry').hidden=$('net-close').hidden=true;
    $('net-room').hidden=false;
    $('net-title').textContent=active?(recovers?'Восстанавливаем связь':waiting?'Ждём игрока':'Пауза'):'Комната';
    $('room-code').textContent=room.code;
    $('invite').hidden=active;
    $('net-settings').hidden=active||!host();
    $('battle-settings').hidden=coop;
    $('net-summary').hidden=!active&&host();
    $('net-summary').textContent=coop?'Кампания вдвоём':
      'Битва · '+arenaNames[config.arena]+' · '+config.minutes+' мин · до '+config.wins+' побед · ботов '+Math.min(config.bots,5-players.length);
    for(const field of fields)$('net-'+field).value=config[field];
    $('net-mode').options[1].disabled=players.length>2;
    for(const option of $('net-bots').options)option.disabled=+option.value>5-players.length;
    $('net-bots').value=Math.min(config.bots,5-players.length);
    $('room-players').replaceChildren(...players.map(p=>{
      const li=document.createElement('li');
      const who=document.createElement('span'), status=document.createElement('small');
      who.className='who'; who.textContent=(p.slot+1)+'. '+p.name+(self.slot===p.slot?' (вы)':'');
      status.textContent=!p.online?'Нет связи':p.slot===0?'Ведущий':active?'В игре':p.ready?'Готов':'Выбирает';
      if(p.online&&(active||p.ready))status.className='ready';
      li.append(portrait(coop?0:p.character),who,status);
      return li;
    }));
    $('pick').hidden=active||coop;
    $('hero-name').textContent=names[self.character];
    Array.from($('heroes').children).forEach((el,i)=>{
      el.disabled=players.some(p=>p.slot!==self.slot&&p.character===i);
      el.setAttribute('aria-pressed',String(self.character===i));
    });
    $('net-info').textContent=active?
      (recovers?'Вернёмся в этот же раунд.':waiting?waiting.name+' может вернуться в течение 20 секунд.':'Пауза действует для всех игроков.'):
      (players.length<2?'Отправьте другу ссылку или код.':host()?(canStart?'Все готовы.':'Дождитесь готовности остальных игроков.'):
        self.ready?'Ведущий запустит игру.':'Подтвердите готовность, чтобы начать.');
    $('net-start').hidden=active||!host();$('net-start').disabled=!canStart;
    $('net-ready').hidden=active||host();
    $('net-ready').textContent=self.ready?'Отменить готовность':'Готов';
    $('net-resume').hidden=!active;
    $('net-resume').disabled=!!waiting||recovers;
    $('net-lobby').hidden=!active||!host();
    $('net-lobby').disabled=recovers;
    $('net-leave').textContent=host()?'Закрыть комнату':'Выйти из комнаты';
    if(!active||paused||recovers)open();
    else if(panel.open)hide();
  }
  // A server tick, not a browser refresh, advances every copy of the game.
  function frame(m){
    if(!started || m.n<next)return;
    if(m.n!==next){socket.close();return;}
    const pads=m.p;
    if(game.mode===8)pads[0]&=~4096; // Only allow the shared pause.
    else pads.fill(0,1); // Host advances campaign menus and round results.
    game.advance(()=>({pads,connected:ports}));
    next++;
    if(!recovers&&!document.hidden){
      paint();
      speakers.write(game.audio(),game.rate);
    }
    const message=game.results?(host()?(game.matchOver?'Enter · В комнату':'Enter · Дальше'):'Ждём ведущего'):
      game.mode!==8?(host()?'Выбор ведущего':'Ждём ведущего'):'';
    if(message||performance.now()>tipUntil){
      tip.hidden=!message;
      if(tip.textContent!==message)tip.textContent=message;
    }
    if((game.mode===1||(game.mode===9&&!game.results))&&host()&&!returning){
      returning=true;
      send({t:'lobby'});
    }
  }
  function receive(m){
    if(m.t==='f'){frame(m);return;}
    if(m.t==='error'){
      if(!ticket||recovers)dispose(m.message);
      else {render();note(m.message);}
    } else if(m.t==='closed')dispose(m.message);
    else if(m.t==='welcome'){
      ticket={code:m.code,slot:m.slot,token:m.token};
    } else if(m.t==='room'){
      clearTimeout(timeout);
      busy(false);note();
      room=m;
      if(room.phase==='lobby'){tip.hidden=true;returning=false;}
      if(recovers&&started)paint();
      recovers=false;
      lastPad=lastSent=0;
      render();
    } else if(m.t==='start'){
      input.clear(); speakers.clear();
      started=true;next=0;returning=false;startHeld=false;
      ports=(1<<m.players.length)-1;
      game.onlineStart(m);
      begin();
      tipUntil=performance.now()+2550;
      tip.textContent='Вы — игрок '+(ticket.slot+1)+' · '+
        (m.config.mode==='coop'?(ticket.slot?'Чёрный':'Белый'):names[m.players[ticket.slot].character]);
      tip.hidden=false;
      paint();
    }
  }
  function connect(action){
    clearTimeout(timeout);
    if(action.t!=='resume'){
      busy(true);
      note('Подключаемся к серверу…');
    }
    let ws;
    try{ws=new WebSocket(endpoint);}catch{return dispose('Браузер не разрешил подключение.');}
    socket=ws;
    timeout=setTimeout(()=>{if(socket===ws)ws.close();},action.t==='resume'?4500:35000);
    ws.onopen=()=>{if(ws===socket)send({...action,v:version});};
    ws.onmessage=e=>{
      if(ws!==socket)return;
      try {receive(JSON.parse(e.data));}
      catch(error){console.error(error);dispose('Ошибка синхронизации. Создайте новую комнату.');}
    };
    ws.onclose=()=>{
      if(socket!==ws)return;
      clearTimeout(timeout);
      socket=null;
      if(!ticket||!playing())return dispose('Не удалось подключиться к комнате. Проверьте соединение и попробуйте ещё раз.');
      if(!recovers)deadline=performance.now()+19500;
      if(performance.now()>=deadline)return dispose('Связь потеряна. Войдите в комнату ещё раз.');
      recovers=true; render();
      retry=setTimeout(()=>connect({t:'resume',code:ticket.code,token:ticket.token,from:next}),650);
    };
  }
  function enter(t){
    const name=$('net-name').value.trim(),code=$('net-code').value;
    if(t==='join'&&!/^[0-9]{6}$/.test(code)){
      note('Введите шесть цифр кода комнаты.');$('net-code').focus();return;
    }
    speakers.unlock();
    connect({t,name,code,character:0,config:defaults});
  }
  function toggle(){
    if(playing() && !recovers && room.players.every(p=>p.online))
      send({t:'pause',paused:!room.paused});
  }
  function poll(now){
    if(!playing()||recovers||room.paused||returning||document.hidden)return;
    const state=input.read(true);
    let pad=state.pads[0];
    const start=!!(pad&4096);
    if(game.mode===8 && start && !startHeld)toggle();
    startHeld=start;
    if(game.mode===8)pad&=~4096;
    if(pad!==lastPad||now-lastSent>=250){
      send({t:'pad',pad});lastPad=pad;lastSent=now;
    }
  }
  for(const [id,values] of Object.entries(options))
    values.forEach((v,i)=>$('net-'+id).add(new Option(v,id==='arena'?i:v)));
  for(const id of fields)$('net-'+id).onchange=()=>{
    const config=Object.fromEntries(fields.map(k=>[k,k==='mode'?$('net-mode').value:+$('net-'+k).value]));
    send({t:'config',config});
  };
  names.forEach((name,character)=>{
    const el=portrait(character,'button');
    el.onclick=()=>send({t:'character',character});
    $('heroes').append(el);
  });
  $('net-code').oninput=()=>{$('net-code').value=$('net-code').value.replace(/[^0-9]/g,'');};
  $('net-create').onclick=()=>enter('create');
  $('net-join').onclick=()=>enter('join');
  $('net-close').onclick=()=>dispose();
  $('net-ready').onclick=()=>send({t:'ready',ready:!room.players[ticket.slot].ready});
  $('net-start').onclick=()=>send({t:'start'});
  $('net-resume').onclick=toggle;
  $('net-lobby').onclick=()=>send({t:'lobby'});
  $('net-leave').onclick=()=>{send({t:'leave'});dispose();};
  $('net-copy').onclick=async()=>{
    const url=location.origin+location.pathname+'#room='+room.code;
    try {
      await navigator.clipboard.writeText(url);
      $('net-copy').textContent='Ссылка скопирована';
      setTimeout(()=>{$('net-copy').textContent='Скопировать ссылку';},2200);
    }catch{
      const link=document.createElement('input');
      link.value=url;link.readOnly=true;
      note('Скопируйте ссылку');$('net-alert').append(link);link.select();
    }
  };
  panel.addEventListener('cancel',e=>{
    e.preventDefault();
    if(!ticket)dispose();else if(playing())toggle();
  });
  panel.addEventListener('keydown',e=>{
    if(e.key==='Enter'&&!ticket&&!e.repeat&&e.target.tagName==='INPUT'){
      e.preventDefault();
      if($('net-code').value||e.target.id==='net-code')$('net-join').click();
      else $('net-create').click();
    }
  });
  online.disabled=false;
  online.onclick=()=>playing()?toggle():open();
  function invite(){
    const code=location.hash.match(/^#room=([0-9]{6})$/)?.[1];
    if(!code||ticket)return;
    $('net-code').value=code;
    open();
    note('Код комнаты уже введён. Нажмите «Войти».');
    history.replaceState(null,'',location.pathname+location.search);
  }
  window.addEventListener('hashchange',invite);
  window.addEventListener('pagehide',()=>{if(ticket){send({t:'leave'});dispose();}});
  invite();
  return {
    get opened(){return panel.open;},
    get slot(){return ticket?.slot??0;},
    get active(){return playing();},
    toggle,poll,
    release(){if(playing())send({t:'pad',pad:0});}
  };
}
