// Transparent event notifications. All measurements use a 320 × 184 design viewport.
const tau=Math.PI*2,{sin,cos}=Math;
const shots=[
 {label:'瞬时事件',tag:'浮光一瞬',sec:2.5,accent:'#a2deff',light:'#ebfaff',glow:'#499ef7'},
 {label:'普通事件',tag:'新事件',sec:3.5,accent:'#c6deff',light:'#fff5de',glow:'#7bafff'},
 {label:'重大事件',tag:'风云将起',sec:5,accent:'#efbe71',light:'#fff0c4',glow:'#fab654'},
 {label:'黄昏剧情',tag:'黄昏剧情',sec:5,accent:'#ffbd7c',light:'#fff0cf',glow:'#ff8242'},
 {label:'危险事件',tag:'',sec:5,accent:'#c17d82',light:'#e8b6a6',glow:'#983449'},
 {label:'黄昏危机',tag:'黄昏剧情',sec:5,accent:'#da8977',light:'#ffedd5',glow:'#aa3941'}
];
const clamp=x=>Math.max(0,Math.min(1,x)),ease=x=>1-(1-clamp(x))**3,smooth=x=>(x=clamp(x),x*x*(3-2*x));
const noise=i=>{const d=sin(i*72.31+6.75)*643.87;return d-Math.floor(d)};

function draw(el,k,time,title,still){
 const c=el.getContext('2d'),s=shots[k],{accent,light,glow,sec}=s;
 c.resetTransform();c.clearRect(0,0,el.width,el.height);
 const out=[.41,.52,.62,.62,.65,.68][k],remain=sec-time,end=still?0:smooth(1-remain/out),t=still?(k===5?2.65:1.5):time;
 const open=ease(t/(k<2?.62:.89)),intro=smooth((t-.02)/(k===0?.24:.4)),a=intro*(1-end);
 const textIn=still?1:smooth((t-[.12,.165,.36,.28,.16,.2][k])/[.28,.39,.39,.45,.39,.39][k]);
 const u=clamp(1-time/sec),major=k===2,dusk=k===3,danger=k===4,eclipse=k===5;
 const cy=[71,65,56,48,58,47][k];
 c.scale(el.width/320,el.height/184);c.translate(160,0);c.lineCap='round';c.lineJoin='round';
 function alpha(v){c.globalAlpha=clamp(a*v)}
 function aura(x,y,w,h,color,amount){
  c.save();c.translate(x,y);c.scale(w,h);const g=c.createRadialGradient(0,0,0,0,0,1);
  g.addColorStop(0,color);g.addColorStop(.53,color+'80');g.addColorStop(1,color+'00');
  c.fillStyle=g;alpha(amount);c.fillRect(-1,-1,2,2);c.restore()
 }
 function line(x,y,X,Y,col,w=1,amount=1){
  alpha(amount);c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.lineWidth=w;c.strokeStyle=col;c.stroke()
 }
 function arc(x,y,r,start,stop,col,width,amount=1,fill=false){
  alpha(amount);c.beginPath();c.arc(x,y,r,start,stop);c.lineWidth=width;
  if(fill){c.fillStyle=col;c.fill()}else{c.strokeStyle=col;c.stroke()}
 }
 function beam(x,y,len,col,amount=1,w=1){
  if(len<=0)return;
  let g=c.createLinearGradient(x-len,0,x+len,0);g.addColorStop(0,col+'00');g.addColorStop(.5,col);g.addColorStop(1,col+'00');
  line(x-len,y,x+len,y,g,w,amount)
 }
 function star(x,y,r,col,amount=1){
  alpha(amount);c.beginPath();c.moveTo(x,y-r*1.35);
  c.quadraticCurveTo(x+.09*r,y-.08*r,x+r,y);c.quadraticCurveTo(x+.09*r,y+.08*r,x,y+r*1.35);
  c.quadraticCurveTo(x-.09*r,y+.08*r,x-r,y);c.quadraticCurveTo(x-.09*r,y-.08*r,x,y-r*1.35);c.fillStyle=col;c.fill()
 }
 function lettering(str,y,size,tracking,col,amount){
  const letters=Array.from(str);
  const width=letters.length*(size+tracking)-tracking;
  const ratio=Math.min(1,268/width);
  c.save();c.translate(0,y);c.scale(ratio,ratio);c.font=(size>20?'550 ':'500 ')+size+'px "Noto Serif SC", "Songti SC", STSong, SimSun, serif';
  c.textBaseline='middle';c.textAlign='center';c.shadowBlur=9;c.shadowColor='#040815';c.fillStyle=col;alpha(amount);
  letters.forEach((ch,i)=>c.fillText(ch,(i-(letters.length-1)/2)*(size+tracking),0));c.restore()
 }
 const tx=[101,104,113,119,110,118][k],ty=86,bar=tx+[24,26,29,29,28,29][k],span=[73,94,107,103,92,105][k];
 // Feathered ink wash keeps the margin unobtrusive over dense prose.
 
 el.parentElement.style.setProperty('--opacity',a.toFixed(3));
 el.parentElement.style.setProperty('--inset',k===0?'18%':'0%');
 const bg=eclipse?'#311323':danger?'#270919':dusk?'#341626':major?'#111626':'#081930';
 c.save();c.translate(0,k===0?88:96);c.scale((k===0?139:159)*(.83+.17*open),k===0?53:79);
 const ink=c.createRadialGradient(0,0,0,0,0,1);ink.addColorStop(0,bg+'fa');ink.addColorStop(.52,bg+'b9');ink.addColorStop(.8,bg+'50');ink.addColorStop(1,bg+'00');
 c.fillStyle=ink;alpha(danger?.53:.9);c.fillRect(-1,-1,2,2);c.restore();
 if(eclipse){
  const dark=smooth((t-.55)/1.85),shadow=smooth((t-.48)/1.98),pulse=still?0:Math.pow(.5+.5*cos((t-2.48)*tau/1.7),1.75);
  const blend=(a,b)=>'rgb('+a.map((v,i)=>Math.round(v+(b[i]-v)*dark)).join(',')+')';
  const disk=blend([255,224,160],[199,51,53]), edge=blend([255,211,145],[226,101,85]);
  const water=cy+11,center=water-6,rad=20;
  aura(0,water,139,65,'#fc9941',.37*(1-dark));
  aura(0,center,124,62,'#9d1b31',dark*(.39+.17*pulse));
  aura(0,water,63,34,'#ffbc57',.42*(1-dark));
  aura(0,center,62,44,'#d53437',dark*(.22+.21*pulse));
  for(let i=0;i<21;i++){
    const angle=Math.PI+i*Math.PI/20,L=i%5?29:34;
    line(25*cos(angle),center+25*sin(angle),L*cos(angle),center+L*sin(angle),edge,.8,(1-dark*.84)*open*(i%5?.61:.93))
  }
  c.save();
  c.beginPath();c.rect(-140,0,280,water);c.clip();
  arc(0,center,24,Math.PI*.94,Math.PI*2.06,edge,1,.74-.22*dark);
  const sun=c.createLinearGradient(0,center-rad,0,water);
  sun.addColorStop(0,blend([255,241,201],[132,24,44]));
  sun.addColorStop(1,disk);
  arc(0,center,rad,0,tau,sun,1,1,true);
  c.save();c.beginPath();c.arc(0,center,rad,0,tau);c.clip();
  const dx=-42*(1-shadow)+1.8*shadow,dy=center-3.2*shadow;
  const veil=c.createRadialGradient(dx,dy,10,dx,dy,20);
  veil.addColorStop(0,'#1b1022');veil.addColorStop(.86,'#310f20');veil.addColorStop(1,'#501323');
  arc(dx,dy,19.7,0,tau,veil,1,1,true);
  arc(dx,dy,19.7,0,tau,'#ed8661',.85,.62*shadow);
  c.restore();
  c.shadowColor='#db3d32';c.shadowBlur=12*dark;
  arc(0,center,rad,0,tau,edge,1.3,.58+.39*pulse);
  c.restore();
  for(let j=0;j<2;j++){
   const color=j?'#ea6754':'#ffd198', strength=j?dark:1-dark;
   beam(0,water,136*open,color,strength*.94,1.25);
   for(let i=0;i<6;i++)beam(sin(i*2+t*2)*3,water+3.1+i*2.22,(44-6*i+3*sin(i*7+t*3))*open,color,strength*(.95-.103*i),1.05)
  }
  for(let i=0;i<4;i++){
   const x=37+i*11+shadow*(29+4*i),y=center-13+5*sin(i*2)-shadow*(16+i*4);
   c.strokeStyle='#ffddaa';c.lineWidth=.9;alpha(.9*open*(1-shadow));c.beginPath();c.moveTo(x-4,y-1);c.quadraticCurveTo(x-2,y-1.8,x,y+1);c.quadraticCurveTo(x+2,y-1,x+4,y-2);c.stroke()
  }
  for(let i=0;i<18;i++){
   const f=(noise(190+i)+t*.25)%1,x=(i%2?1:-1)*(26+noise(11+i)*76+8*f),y=water+13-53*f;
   arc(x,y,.52+noise(i+7)*.64,0,tau,edge,1,sin(f*Math.PI)*dark*(.32+.33*pulse),true)
  }
  // Two soft, separate passes. Keep the centre behind the title almost clear.
  const pass=(start,len)=>{const f=clamp((t-start)/len);return f===0||f===1?0:sin(f*Math.PI)**2};
  const show=still?0:pass(1.04,1.56)+pass(2.86,1.65);
  if(show>0){
   c.save();c.translate(0,tx);c.textBaseline='middle';c.textAlign='center';
   const g=c.createLinearGradient(-155,0,155,0);
   for(const [x,k] of [[0,0],[.12,.24],[.23,.18],[.35,.035],[.65,.035],[.77,.18],[.88,.24],[1,0]])g.addColorStop(x,'rgba(255,160,136,'+k+')');
   c.fillStyle=g;c.font='500 19px Georgia,serif';alpha(show);
   for(let i=-1;i<=2;i++)[...'WARNING'].forEach((ch,j)=>c.fillText(ch,i*128+(j-3)*15.5-(t*26)%128,0));
   c.restore()
  }
  lettering('黄昏剧情',ty,12.5,3.4,blend([255,213,149],[231,153,130]),open*.96);
  lettering(title,tx,26,3.3,'#fff0d9',textIn);
  const tip=span*open*(2*u-1);
  line(-span*open,bar,span*open,bar,edge,.87,.24);
  line(-span*open,bar,tip,bar,edge,1,.84);
  star(tip,bar,2.2,'#ffd2ae',.92);
  return
 }
 if(!danger){aura(0,cy,118,49,glow,.16);aura(0,cy,55,35,glow,.22+.12*(1-open))}
 const burst=1-smooth((t-.32)/.9);
 if(danger){
  // Only the moon and its reflection pulse. The name has its own steady layer.
  const phase=still?.68:Math.pow(.5+.5*cos(tau*(t-.5)/1.38),1.75);
  const inkRed='#8c283d',rim='#e7a59a',wine='#c45262';
  const radius=16.5+open*2,breath=.27+.73*phase;
  aura(0,cy,114,36,inkRed,.14+.22*phase);
  aura(0,cy,46+13*phase,36+7*phase,wine,.09+.23*phase);
  for(let side of [-1,1]){
   c.save();c.scale(side,1);
   const edge=32+open*84,trace=c.createLinearGradient(25,cy,edge,cy);
   trace.addColorStop(0,'#f0b09dba');trace.addColorStop(.5,'#cb737d72');trace.addColorStop(1,'#b8697700');
   line(25,cy,edge,cy,trace,.86,.38+.62*phase);
   star(38,cy,1.4+phase*1.45,rim,breath*.82);
   c.restore()
  }
  c.save();c.translate(0,cy);c.rotate(-.48);
  const outer=radius+5+2*phase;
  for(let side of [0,Math.PI]){
   const off=side+.15+(1-open)*1.1;
   arc(0,0,outer,off,off+2.83*open,rim,.65,.16+.48*phase);
  }
  const lens=c.createLinearGradient(0,-radius,0,radius);
  lens.addColorStop(0,'#341a2c6b');lens.addColorStop(.64,'#74203852');lens.addColorStop(1,'#c95362b0');
  arc(0,0,radius,0,tau,lens,1,.95,true);
  arc(0,0,radius,0,tau,wine,.8,.44+.46*phase);
  c.save();c.beginPath();c.arc(0,0,radius,0,tau);c.clip();
  const mask=c.createLinearGradient(0,-radius,0,radius);
  mask.addColorStop(0,'#25182a91');mask.addColorStop(.7,'#200e2088');mask.addColorStop(1,'#5b23375c');
  arc(4,-5,radius-.35,0,tau,mask,1,.84,true);
  c.shadowBlur=10+8*phase;c.shadowColor=wine;
  arc(4,-5,radius-.35,.68,2.92,rim,.89,.2+.51*phase);
  c.restore();
  c.shadowColor='#da4b5b';c.shadowBlur=6+14*phase;
  arc(0,0,radius,.05,2.72,rim,1.1,.35+.58*phase);
  star(0,radius,2.3+2*phase,'#ffe0c2',.4+.56*phase);
  c.restore();
  if(!still){
   const f=((t+.24)%1.38)/1.38;
   arc(0,cy,radius+3+16*f,0,tau,wine,.74,Math.pow(sin(f*Math.PI),2)*.27);
  }
  for(let i=0;i<15;i++){
   const life=(t*.19+noise(i+144))%1,x=(i%2?1:-1)*(27+noise(57+i)*78+4*life),y=cy+34-59*life;
   arc(x,y,.48+.58*noise(i+1),0,tau,rim,1,sin(life*Math.PI)*(.16+.45*phase),true)
  }
  // A single continuous track. Its centre stays dim even at peak luminance.
  c.save();c.translate(0,tx);c.textBaseline='middle';c.textAlign='center';
  const watermark=c.createLinearGradient(-152,0,152,0);
  for(let [x,opacity] of [[0,0],[.08,.15],[.2,.2],[.31,.075],[.41,.04],[.59,.04],[.69,.075],[.8,.2],[.92,.15],[1,0]]){
   watermark.addColorStop(x,'rgba(245,158,155,'+opacity+')')
  }
  c.fillStyle=watermark;c.font='500 22px Georgia,serif';alpha(.83+.17*phase);
  c.beginPath();c.rect(-152,-18,304,36);c.clip();
  const step=142,shift=still?0:(t*32)%step;
  for(let i=-1;i<=2;i++){
   const x=i*step-shift;
   [...'WARNING'].forEach((ch,j)=>c.fillText(ch,x+(j-3)*17.7,0));
   c.fillRect(x+step/2-1,-1,2,2)
  }
  c.restore();
  lettering(title,tx,26,4,'#f5e3d9',textIn);
 }else if(k===0){
  const x=0,y=cy;
  aura(x,y,29,24,glow,.48);c.save();c.translate(x,y);c.rotate(-.48-(1-open)*.38);
  c.fillStyle=light;alpha(1);c.beginPath();c.arc(0,0,9,Math.PI*.33,Math.PI*1.67);c.bezierCurveTo(-6,-6,-6,6,4.58,7.74);c.fill();c.restore();
  star(x+5,y-4,2.8,light,.9);
  for(let sign of [-1,1])beam(sign*39,y,25*open,accent,.55,.9);
  const trail=-68+136*smooth(t/.74);
  if(t<.74&&!still){aura(trail,y,19,6,glow,.65);star(trail,y,2.6,light,burst)}
 }else if(k===1){
  const x=42*open;
  for(let sign of [-1,1]){
   c.save();c.scale(sign,1);beam(75*open,cy,34*open,accent,.72,.85);
   alpha(open);c.fillStyle=light;c.beginPath();c.arc(x,cy,6,-Math.PI*.5,Math.PI*.5);c.bezierCurveTo(x+4,cy+4,x+4,cy-4,x,cy-6);c.fill();
   arc(x*.54,cy,6.5,-Math.PI*.5,Math.PI*.5,light,1,.93*open,true);star(62*open,cy,2.4,light,.7);c.restore()
  }
  aura(0,cy,25,24,accent,.52);arc(0,cy,Math.max(.1,8.8*open),0,tau,light,1,1,true);arc(0,cy,13,-Math.PI/2,-Math.PI/2+tau*open,accent,.65,.55);
 }else if(major){
  // A pair of flares travel inward. At contact a thin gold wave opens up.
  const gather=smooth((t-.03)/.37),wave=ease((t-.36)/.88),hit=still?0:Math.exp(-(((t-.435)/.137)**2)),echo=still?0:Math.exp(-(((t-1.03)/.19)**2));
  const pulse=hit+.42*echo;
  aura(0,cy,98,54,glow,.21+.27*pulse);
  aura(0,cy,38,38,glow,.42+.5*pulse);
  if(t<1.29&&!still){
   arc(0,cy,16+wave*49,0,tau,light,1.7-wave,1.1*smooth((t-.36)/.08)*(1-wave));
   beam(0,cy,150,pulse>0.38?light:accent,.77*pulse,1.5);
  }
  for(let sign of [-1,1]){
   c.save();c.scale(sign,1);
   if(!still&&t<.49){
    const head=18+115*(1-gather);
    aura(head,cy,27,9,glow,.88);star(head,cy,4,light,1);beam(head+11,cy,29,accent,.81,1.7)
   }
   const wing=20+106*wave;
   line(20,cy,wing,cy,accent,.85,.84);line(27,cy+4,28+50*wave,cy+4,accent,.74,.6);
   star(44*wave,cy,3.5,light,wave);star(wing,cy,3+3*pulse,light,wave);
   c.save();c.translate(0,cy);c.rotate((1-gather)*1.44+.10*sin(1.6*t));arc(0,0,23,-1.48,-1.48+2.96*open,accent,1,.9);
   arc(0,0,28,.14,.14+1.12*open,accent,.7,.55);arc(0,0,28,-1.26,-1.26+1.12*open,accent,.7,.55);
   c.restore();
   for(let i=0;i<3;i++){
    const j=2-i,x=83+10*j+(1-wave)*38;
    const flash=still?0:Math.exp(-(((t-.56-i*.095)/.095)**2))+.58*Math.exp(-(((t-1.13-i*.095)/.12)**2));
    const power=wave*(.77-.24*j)+flash;
    line(x+4,cy-4.2,x,cy,light,1.2+flash,power);line(x,cy,x+4,cy+4.2,light,1.2+flash,power);
    aura(x,cy,11,8,glow,flash*.58)
   }
   c.restore()
  }
  for(let i=0;i<32;i++){const q=tau*i/32+(1-open)*1.8+.065*t,r=(i%4===0?34:i%2?26:29)+pulse*4;
   line(24*cos(q),cy+24*sin(q),r*cos(q),cy+r*sin(q),accent,.9,i%2?.35:.75)}
  arc(0,cy,16,0,tau,'#1c2030',1,.95,true);
  arc(0,cy,16,-1.57,-1.57+tau*open,light,1.55);
  arc(-3,cy-3,13.7,0,tau,'#bd8649',.58,.85);
  star(0,cy,7+7*pulse,light,.95);const theta=-Math.PI*.5+tau*open;
  star(16*cos(theta),cy+16*sin(theta),4+3*burst,light);star(0,cy-32,3.6,light,open);
  if(!still&&t>.36&&t<1.5)for(let i=0;i<40;i++){
   const q=noise(i+19)*tau,r=20+wave*(22+noise(i+39)*77);
   line(r*cos(q),cy+r*sin(q)*.65,(r+9*(1-wave))*cos(q),cy+(r+9*(1-wave))*sin(q)*.65,light,.92,(1-wave)*.94)
  }
 }else{
  const y=cy+10;
  aura(0,y-3,112,44,'#ff732b',.39);aura(0,y-6,45,28,'#ffae45',.62);
  for(let i=0;i<19;i++){let q=Math.PI+i*Math.PI/18,l=i%3?26:33;
   line(21*cos(q),y+21*sin(q),l*cos(q),y+l*sin(q),accent,1,open*(i%3?.57:.93))}
  arc(0,y,19,Math.PI,Math.PI*(1+open),light,1.1,.84);
  c.save();c.beginPath();c.rect(-20,0,40,y);c.clip();
  arc(0,y+16*(1-open),15.7,0,tau,light,1,1,true);c.restore();
  beam(0,y,124*open,light,1,1.5);
  for(let i=0;i<5;i++)beam(1.6*sin(3*i+t),y+3.3+i*2.6,(42-7*i+2*sin(i*5+t*2))*open,accent,.92-.1*i,1.15);
  for(let j=0;j<2;j++){
   const f=(t*.32+j*.5)%1;beam(0,y,22+94*f,light,(1-f)*.7,1.8);
   aura(0,y,32+82*f,12+23*f,glow,(1-f)*.32)
  }
  for(let i=0;i<4;i++){let x=42+i*11+t*2.3,Y=y-18+5*sin(i*2)-t*.7;
   c.strokeStyle=light;c.lineWidth=.85;alpha(.87*open);c.beginPath();c.moveTo(x-4,Y-1.2);c.quadraticCurveTo(x-2,Y-1.6,x,Y+1);c.quadraticCurveTo(x+1,Y-1.5,x+4,Y-2);c.stroke()}
 }
 const count=danger?0:major?40:dusk?18:k===1?13:6;
 for(let i=0;i<count;i++){
  const life=(t*(major?.22:.16)+noise(i+44))%1,x=(noise(i+3)>.5?1:-1)*(33+noise(i+27)*92)*(.5+open*.5)+6*sin(i+t),y=cy+31-68*life+noise(i+8)*24;
  const power=sin(life*Math.PI)*(.35+.65*noise(i+15));
  if(i%6===0)star(x,y,1.2+noise(i)*2.2,light,power);else arc(x,y,.5+noise(i+11)*.68,0,tau,accent,1,power,true)
 }
 if(dusk){
   const sx=s.tag.length===3?37:46,ext=37*open;
   for(let d of [1,-1]){
    c.save();c.scale(d,1);beam(sx+ext*.47,ty,ext*.52,accent,.8,.8);star(sx+2,ty,1.9,accent,.9);c.restore()
   }
   lettering(s.tag,ty,13,3.4,accent,open)
 }
 if(!danger)lettering(title,tx,[20,24,27,25][k],2.6+(1-textIn)*(major?6:2),light,textIn);
 // Hairline countdown under the title, from right to left.
 const h=span*open,tip=h*(2*u-1);
 line(-h,bar,h,bar,accent,.88,.22);line(-h,bar,tip,bar,accent,1,.86);
 aura(tip,bar,13,5,glow,danger?.34:.73);star(tip,bar,danger?1.65:2.34,light);
}

export function arrivalKind(event, story) {
    if (story) return event.danger ? 5 : 3;
    if (event.danger) return 4;
    return event.severity === 'major' ? 2 : event.severity === 'flash' || event.instant ? 0 : 1;
}

export function playArrival(host, event, story, reduced, finish) {
    const win = host.ownerDocument.defaultView;
    const k = arrivalKind(event, story);
    const shot = shots[k];
    const canvas = host.querySelector('canvas');
    const title = Array.from(event.title.trim());
    const text = title.length > 14 ? title.slice(0, 13).join('') + '…' : event.title.trim();
    const start = win.performance.now();
    let frame;
    host.dataset.arrival = String(k);
    host.setAttribute('aria-label', shot.label + ' · ' + event.title + '，查看详情');
    host.hidden = false;
    function tick(now) {
        const t = Math.max(0, (now - start) / 1000);
        if (t >= shot.sec) return finish();
        draw(canvas, k, t, text, reduced);
        if (!reduced) frame = win.requestAnimationFrame(tick);
    }
    const timer = win.setTimeout(finish, shot.sec * 1000);
    tick(start);
    return () => { win.cancelAnimationFrame(frame); win.clearTimeout(timer); host.hidden = true; };
}

