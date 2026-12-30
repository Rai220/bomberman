// Keys correspond to bits 15..4 in the PAL controller word.
const layout = [
  ['KeyJ','KeyU','ShiftRight','Enter','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyK','KeyI','KeyO','KeyL'],
  ['KeyG','KeyT','ShiftLeft','Tab','KeyW','KeyS','KeyA','KeyD','KeyF','KeyR','KeyQ','KeyE']
];
const bindings = new Map([['KeyZ',[0,128]],['KeyX',[0,16384]],['KeyC',[0,32768]],['Space',[0,128]],['NumpadEnter',[0,4096]]]);
layout.forEach((row,n)=>row.forEach((key,i)=>bindings.set(key,[n,32768>>i])));
const standard = [0,2,8,9,12,13,14,15,1,3,4,5];

export function localInput(onGesture) {
  const keys = new Set(), pointers = new Map();
  const pending = [0,0], pads = new Uint16Array(5);
  const slot = document.querySelector('#slot');
  const buttons = Array.from(document.querySelectorAll('[data-bit]'));
  const dpad = document.querySelector('#dpad');
  const touch = document.querySelector('#touch');
  function pulse(bits, player=0) { pending[player] |= bits; }
  function keyboard(event, down) {
    const pair = bindings.get(event.code);
    if (!pair) return false;
    if (down) {
      if (!event.repeat) pulse(pair[1],pair[0]);
      keys.add(event.code);
    } else keys.delete(event.code);
    return true;
  }
  function light() {
    let mask = 0;
    for (const x of pointers.values()) mask |= x.bit;
    for (const b of buttons) b.classList.toggle('pressed', !!(mask & +b.dataset.bit));
  }
  function direction(e) {
    const r = dpad.getBoundingClientRect();
    const x = e.clientX - r.left - r.width/2, y = e.clientY - r.top - r.height/2;
    if (Math.hypot(x,y)<r.width*.08) return 0;
    return Math.abs(x)>Math.abs(y) ? (x>0?256:512) : (y>0?1024:2048);
  }
  touch.addEventListener('pointerdown',e=>{
    const dir = dpad.contains(e.target), target = e.target.closest('button');
    if ((!target && !dir) || e.button!==0) return;
    e.preventDefault();
    if (!onGesture()) return;
    touch.setPointerCapture(e.pointerId);
    const bit = dir ? direction(e) : +target.dataset.bit;
    pointers.set(e.pointerId,{bit,dir});
    pulse(bit); light();
  });
  touch.addEventListener('pointermove',e=>{
    const p = pointers.get(e.pointerId);
    if (p?.dir) { p.bit = direction(e); light(); }
  });
  for (const name of ['pointerup','pointercancel','lostpointercapture']) {
    touch.addEventListener(name,e=>{pointers.delete(e.pointerId); light();});
  }
  touch.addEventListener('contextmenu',e=>e.preventDefault());
  function clear() {
    keys.clear(); pointers.clear(); pending.fill(0); light();
  }
  function read(singleDevice=false) {
    pads.fill(0);
    let connected=3;
    for (const code of keys) {const [n,b]=bindings.get(code); pads[n]|=b;}
    for (const finger of pointers.values()) pads[0]|=finger.bit;
    pads[0]|=pending[0]; pads[1]|=pending[1]; pending.fill(0);
    let n = singleDevice ? 0 : +slot.value;
    for (const pad of navigator.getGamepads?.() ?? []) {
      if (!pad?.connected || n>=5) continue;
      connected |= 1<<n;
      standard.forEach((key,i)=>{if(pad.buttons[key]?.pressed) pads[n]|=32768>>i;});
      const [x,y]=pad.axes;
      if (x<-.4) pads[n]|=512; if(x>.4) pads[n]|=256;
      if (y<-.4) pads[n]|=2048; if(y>.4) pads[n]|=1024;
      n++;
    }
    return {connected,pads};
  }
  return {keyboard,clear,read,pulse};
}
