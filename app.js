import {createGame,videoOutput,Speakers} from './engine.js';
import {localInput} from './input.js';
import './space.js';

const $ = selector=>document.querySelector(selector);
const canvas = $('#game'), dialog = $('dialog'), sound = $('#sound');
const draw = videoOutput(canvas), speakers = new Speakers();
const input = localInput(gesture);
let game, last=0, elapsed=0, paused=false, wakeTimer;
const fullscreen = ()=>document.body.classList.contains('max');
const blocked = ()=>paused || dialog.open || document.hidden;

function pause(state) {
  if (!game) return;
  paused=state;
  $('#resume').hidden = !state;
  $('#pause').classList.toggle('active',state);
  $('#pause').title=state?'Продолжить (P)':'Пауза (P)';
  $('#pause').setAttribute('aria-label',$('#pause').title);
  $('#pause path').setAttribute('d',state?'M7 5v14l11-7Z':'M8 5v14M16 5v14');
  input.clear(); speakers.clear(); last=elapsed=0;
  if (!state) { speakers.unlock(); canvas.focus({preventScroll:true}); }
}
function gesture(){
  if (!game || dialog.open) return false;
  if (paused) { pause(false); return false; }
  speakers.unlock(); return true;
}
function start() { if (gesture()) input.pulse(4096); }
function audioIndicator(){
  sound.classList.toggle('audible',speakers.live);
  const label = speakers.live?'Выключить звук':'Включить звук';
  sound.title=label+' (M)';sound.setAttribute('aria-label', label);
}
function toggleSound() {
  if (speakers.live) { speakers.enabled=false; speakers.clear(); }
  else { speakers.enabled=true; speakers.unlock(); }
  audioIndicator();
}
function controls() {
  if (dialog.open) return dialog.close();
  input.clear();speakers.clear();last=elapsed=0;
  dialog.showModal();
}
function zoomState(on) {
  document.body.classList.toggle('max',on);
  $('#zoom').title=on?'Выйти из полного экрана':'На весь экран';
  $('#zoom').setAttribute('aria-label',$('#zoom').title);
  showBar();
}
function showBar(){
  document.body.classList.remove('quiet');
  clearTimeout(wakeTimer);
  if (fullscreen() && !matchMedia('(pointer: coarse)').matches)
    wakeTimer=setTimeout(()=>document.body.classList.add('quiet'),2000);
}
async function zoom(){
  $('#zoom').blur();
  if (document.fullscreenElement) return document.exitFullscreen();
  if (fullscreen()) return zoomState(false);
  if (document.fullscreenEnabled) {
    try {await document.documentElement.requestFullscreen();return;} catch {}
  }
  zoomState(true);
}
document.addEventListener('fullscreenchange',()=>zoomState(!!document.fullscreenElement));
document.addEventListener('pointermove',showBar);
$('#zoom').onclick=zoom;
$('#help').onclick=controls;
$('#sound').onclick=toggleSound;
$('#pause').onclick=()=>pause(!paused);
$('#resume').onclick=()=>pause(false);
$('#start').onclick=start;
$('#reset').onclick=()=>{
  if (!game) return;
  game.reset(); dialog.close(); pause(false);
};
dialog.addEventListener('close',()=>{
  last=elapsed=0;input.clear();
  if (!paused) canvas.focus({preventScroll:true});
});
dialog.addEventListener('click',e=>{
  if(e.target!==dialog) return;
  const r=dialog.getBoundingClientRect();
  if(e.clientX<r.left||e.clientY<r.top||e.clientX>r.right||e.clientY>r.bottom)dialog.close();
});
canvas.addEventListener('pointerdown',e=>{
  if (e.button!==0) return;
  canvas.focus({preventScroll:true});showBar();
  if (!gesture()) return;
  if ([0,6,10,11].includes(game.mode)) { input.pulse(4096); return; }
  if (game.mode<1 || game.mode>4) return;
  // Translate a tap to the same pad word as selecting a row with the keys.
  // All four menus accept direction and confirmation in a single game tick.
  const box=canvas.getBoundingClientRect();
  const y=(e.clientY-box.top)*224/box.height;
  const rows=game.mode===1?3:2;
  const row=Math.floor((y-145)/16);
  const delta=row<0||row>=rows?0:(row-game.menuRow+rows)%rows;
  input.pulse(4096 | (delta===0 ? 0 : delta===1 ? 1024 : 2048));
});
for(const button of document.querySelectorAll('header button,footer button')) {
  button.addEventListener('pointerdown',e=>e.preventDefault());
}
window.addEventListener('keydown',e=>{
  if (dialog.open || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code==='Escape' && fullscreen()) { if(!document.fullscreenElement) zoomState(false);return; }
  const fn = {KeyP:()=>pause(!paused),KeyM:toggleSound,Slash:controls,F11:zoom}[e.code];
  if(fn){e.preventDefault();if(!e.repeat)fn();return;}
  if (!game) return;
  if(paused) {
    if(['Space','Enter','NumpadEnter'].includes(e.code)) {
      e.preventDefault(); if (!e.repeat) pause(false);
    }
    return;
  }
  if(input.keyboard(e,true)) {
    e.preventDefault();
    if(!e.repeat) speakers.unlock();
  }
});
window.addEventListener('keyup',e=>input.keyboard(e,false));
function loseFocus(){
  input.clear();speakers.clear();last=elapsed=0;
  if(game && game.mode>1 && !dialog.open) pause(true);
}
window.addEventListener('blur',loseFocus);
document.addEventListener('visibilitychange',()=>{if(document.hidden)loseFocus();});
function frame(now) {
  if (!blocked()) {
    elapsed += last?Math.min(100,now-last):game.period;
    last=now;
    let changed=false;
    while(elapsed>=game.period) {
      game.advance(input.read);
      speakers.write(game.audio(),game.rate);
      elapsed-=game.period;
      changed=true;
    }
    if(changed) {
      draw(game.video());
      canvas.classList.toggle('menu',game.mode<=4 || [6,10,11].includes(game.mode));
      if(sound.classList.contains('audible') !== speakers.live) audioIndicator();
    }
  } else last=0;
  requestAnimationFrame(frame);
}
function fail(error) {
  console.error(error);
  speakers.clear();
  $('#message').hidden=false;
  $('#message').innerHTML='Игра не загрузилась. <a href="./">Повторить</a>';
}
async function boot(){
  game = await createGame('./bomberman.wasm');
  // Open the live title menu. The original intro remains available on reset.
  game.advance(()=>({pads:[4096,0,0,0,0],connected:3}));
  game.advance(()=>({pads:[0,0,0,0,0],connected:3}));
  draw(game.video());
  $('#pause').disabled=false;
  $('#message').hidden=true;
  requestAnimationFrame(frame);
}
boot().catch(fail);
