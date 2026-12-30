// A tick consumes five complete controller words. The game core never reads a
// clock, browser events or a canvas. Substitute the source to replay a game.
export async function createGame(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('WASM HTTP ' + response.status);
  const {instance} = await WebAssembly.instantiate(await response.arrayBuffer(), {});
  const wasm = instance.exports;
  const localSeed=()=>crypto.getRandomValues(new Uint32Array(1))[0];
  wasm.reset(localSeed());
  let tick = 0;
  return {
    period: 1000 / wasm.fps(), rate: wasm.sample_rate(),
    get mode() { return wasm.mode(); },
    get menuRow() { return wasm.menu_row(); },
    get mount() { return wasm.mount(); },
    mountFor(player) { return wasm.mount_for(player); },
    get matchOver() { return !!wasm.match_over(); },
    onlineStart({config,players,seed}) {
      const selection=players.reduce((v,p)=>v | (p.character << (3*p.slot)),0);
      wasm.start_online(Number(config.mode==='coop'),players.length,config.bots,
                        config.arena,config.wins,config.minutes,selection,seed);
      tick=0;
    },
    get playPaused() { return !!wasm.play_paused(); },
    get results() { return !!wasm.battle_results(); },
    mainMenu() { wasm.main_menu(); },
    get tick() { return tick; },
    reset() { wasm.reset(localSeed()); tick = 0; },
    advance(input) {
      const {pads, connected} = input(tick);
      wasm.step(pads[0], pads[1], pads[2], pads[3], pads[4], connected);
      tick++;
    },
    // Consume both views before the next step, even on memory growth.
    video() { return new Uint8Array(wasm.memory.buffer, wasm.video_ptr(), 256*224*3); },
    audio() { return new Float32Array(wasm.memory.buffer, wasm.audio_ptr(), wasm.audio_len()); }
  };
}

export function videoOutput(canvas) {
  const ctx = canvas.getContext('2d', {alpha:false});
  const image = ctx.createImageData(256,224);
  const pixels = image.data;
  pixels.fill(255);
  return rgb => {
    for (let src=0, dest=0; src<rgb.length; src+=3,dest+=4) {
      pixels[dest] = rgb[src];
      pixels[dest+1] = rgb[src+1];
      pixels[dest+2] = rgb[src+2];
    }
    ctx.putImageData(image,0,0);
  };
}

// Schedule one immutable stereo buffer per PAL interval. Keep a short
// cushion between the audio clock and requestAnimationFrame.
export class Speakers {
  context = null;
  next = 0;
  sources = new Set();
  enabled = true;
  get live() { return this.enabled && this.context?.state==='running'; }
  unlock() {
    if (!this.enabled || !window.AudioContext) return;
    try {
      if (!this.context) this.context = new AudioContext({latencyHint:'interactive'});
      if (!this.live) this.context.resume().catch(()=>{});
    } catch { this.enabled = false; }
  }
  clear() {
    for (const source of this.sources) source.stop();
    this.sources.clear();
    this.next = 0;
  }
  write(samples, rate) {
    if (!this.live) return;
    const ctx = this.context;
    if (this.next > ctx.currentTime + .14) return;
    const buffer = ctx.createBuffer(2,samples.length/2,rate);
    const left=buffer.getChannelData(0), right=buffer.getChannelData(1);
    for (let i=0; i<left.length; i++) {
      left[i]=samples[i*2]; right[i]=samples[i*2+1];
    }
    const source=ctx.createBufferSource();
    source.buffer=buffer;
    source.connect(ctx.destination);
    source.onended=()=>this.sources.delete(source);
    this.sources.add(source);
    if (this.next < ctx.currentTime + .004) this.next=ctx.currentTime + .046;
    source.start(this.next);
    this.next += buffer.duration;
  }
}
