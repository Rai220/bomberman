// The cabinet's star field is a single low-resolution drawing. It costs
// nothing per game tick and never touches the game's own framebuffer.
const sky = document.querySelector('#space');
const pen = sky.getContext('2d');
function paintSky() {
  const scale = innerWidth>780?3:2;
  const w = sky.width = Math.ceil(innerWidth/scale);
  const h = sky.height = Math.ceil(innerHeight/scale);
  let seed = 30203;
  const rnd = ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function dot(x,y,c,l=1,d=1) {
    pen.fillStyle=c;pen.fillRect(Math.round(x),Math.round(y),l,d);
  }
  for(let n=0;n<w*h/315;n++) {
    const x=rnd()*w,y=rnd()*h;
    const color=['#3e5685','#485e95','#647aad','#687bb0','#9eaede'][n%5];
    if(rnd()>.945) {
      dot(x-1,y,color,3,1);dot(x,y-1,color,1,3);dot(x,y,'#e3f4ff');
    } else dot(x,y,color);
  }
  function planet(cx,cy,r,colors,ring=false) {
    for(let y=-r-2;y<=r+2;y++) for(let x=-2*r;x<=2*r;x++) {
      const a=x/r,b=y/r,q=a*a+b*b;
      const rx=.945*a-.326*b,ry=.326*a+.945*b;
      const ringRadius=rx*rx+ry*ry*32;
      if(q<=1) {
        const z=Math.sqrt(1-q);
        const brightness=.59*z-.51*a-.65*b;
        const bands=Math.sin(22*ry+2*z)+.55*Math.sin(54*ry+4*z);
        const i=Math.max(0,Math.min(5,Math.floor(2.2+2.55*brightness+(.43*bands)+.12*((x+y)&1))));
        dot(cx+x,cy+y,colors[q>.90 && brightness>.04 ? 5:i]);
      }
      if(ring && (ry>0 || q>1) && ringRadius>1.8 && ringRadius<3.7) {
        dot(cx+x,cy+y,colors[ringRadius>3.15?3:ringRadius>2.85?1:5]);
      }
    }
  }
  const gap=(innerWidth-document.querySelector('#console').offsetWidth)/scale/2;
  if(gap>36 && !matchMedia('(pointer:coarse) and (orientation:landscape)').matches) {
    const r=Math.floor(Math.min(23,gap*.22));
    planet(gap*.50,h*.265,r,['#1f2c5f','#293c7b','#364f95','#4368ac','#5484c6','#77afd9'],true);
    planet(w-gap*.46,h*.62,Math.floor(r*.75),['#2c2958','#3f356e','#594487','#70579e','#906bb6','#bd8bcc']);
    planet(w-gap*.65,h*.48,4,['#41436b','#565987','#676a99','#848dc1','#a5b4e2','#929bce']);
  }
  for (const [x,y] of [[.04,.67],[.88,.21],[.70,.84]]) {
    for(let i=0;i<14;i++) dot(x*w+i,y*h-i*.52,['#8ba7e4','#637fc2','#445d9c','#384d86','#2d427b','#243969','#23325c'][i>>1]);
  }
  for(let i=0;i<3;i++) {
    const color=['#223566','#182958','#0d1a3b'][i];
    for(let x=0;x<w;x++) {
      const y=h*.89 + i*.041*h + 4*Math.sin(x*.21+i) + 10*Math.sin(x*.048+i*7)+3*rnd();
      dot(x,y,color,1,h);
    }
  }
}
paintSky();
window.addEventListener('resize', paintSky);
