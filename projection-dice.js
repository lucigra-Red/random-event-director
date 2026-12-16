// Project the actual draw. A visual roll never consumes another random number.
const tau = Math.PI * 2, { sin, cos } = Math;
function shape(n){
 const v=[],faces=[],ring=(m,i,y,s=1,offset=0)=>{let a=tau*i/m+offset;v.push([sin(a)*s,y,cos(a)*s])};
 if(n<=2){for(let j=0;j<n;j++){for(let i=0;i<36;i++)v.push([.93*cos(tau*i/36),.93*sin(tau*i/36),n===1?0:(j-.5)*.16]);faces.push(Array.from({length:36},(_,i)=>i+36*j))}}
 else if(n===4){v.push([0,-1.15,0]);for(let i=0;i<3;i++)ring(3,i,.62,1.14,.16);faces.push([1,2,3],[0,1,2],[0,2,3],[0,3,1])}
 else if(n===3||n===5||n===6||n%2===1){
 let m=Math.max(3,n-2);for(let j of [-1,1])for(let i=0;i<m;i++)ring(m,i,.71*j,1,Math.PI/m+.25);
 for(let i=0;i<m;i++){let a=(i+1)%m;faces.push([i,a,a+m,i+m])}if(n!==3)for(let j of [0,m])faces.push(Array.from({length:m},(_,i)=>j+i));
 }else if(n===8||n===20){
 let m=n===8?4:5;v.push([0,-1.14,0],[0,1.14,0]);for(let i=0;i<m;i++)ring(m,i,n===8?0:-.49,1,.24);
 if(n===20)for(let i=0;i<m;i++)ring(m,i,.49,1,.24+Math.PI/m);
 for(let i=0;i<m;i++){let j=2+i,k=2+(i+1)%m,h=n===8?0:m;faces.push([0,j,k],[1,j+h,k+h]);if(h)faces.push([j,k,j+h],[k,j+h,k+h])}
 }else if(n===12){
 for(let j of [-1,1])for(let i=0;i<5;i++)ring(5,i,.91*j,.655,j>0?Math.PI/5:0);
 for(let j of [-1,1])for(let i=0;i<5;i++)ring(5,i,.215*j,1.083,j>0?Math.PI/5:0);
 faces.push([0,1,2,3,4],[5,6,7,8,9]);for(let i=0;i<5;i++){let k=(i+1)%5;faces.push([i,k,10+k,15+i,10+i],[5+i,5+k,15+k,10+k,15+i])}
 }else{
 const h=1.16*(1-cos(Math.PI/(n/2)))/(1+cos(Math.PI/(n/2)));
 v.push([0,-1.16,0],[0,1.16,0]);for(let i=0;i<n;i++)ring(n,i,i%2?-h:h,1,.505);for(let i=0;i<n;i++)faces.push([i%2,2+(i+n-1)%n,2+i,2+(i+1)%n])
 }return {v,faces}
}
function rounded(c,points,k){
 const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];let last=points.at(-1);
 c.beginPath();c.moveTo(...mix(last,points[0],.5));points.forEach((p,i)=>{let q=points[(i+1)%points.length];c.lineTo(...mix(p,last,k));c.quadraticCurveTo(p[0],p[1],...mix(p,q,k));last=p});c.closePath()
}
// Each throw starts from the last pose and turns about a different screen-space axis.
const poses=[
 {axis:[.62,-.78,.22],rest:[.02,-.01,-.21]},
 {axis:[-.88,.46,.28],rest:[.46,.36,.39]},
 {axis:[.32,.91,-.31],rest:[-.74,-.34,-.45]},
 {axis:[.78,.31,.58],rest:[.32,-.51,.24]},
 {axis:[-.42,-.83,-.39],rest:[-.56,.29,-.31]}
];
function project(v,progress,n,from,to){
 const a=poses[from].rest,b=poses[to].rest;
 const t=1-(1-progress)**2.7*(1+1.55*progress);
 const spin=tau*t,cs=cos(spin),sn=sin(spin);
 const lean=t*t*(3-2*t);
 let [pitch,yaw,bank]=a.map((x,i)=>x+(b[i]-x)*lean);
 pitch+=n===4?-.18:n%2||n===6?.34:.295;
 if(n===5){yaw+=.85;bank+=.39;pitch+=.17}if(n<3){pitch=.28+bank*.35;yaw=.1}
 const axis=poses[to].axis,[u,w,h]=axis.map(x=>x/Math.hypot(...axis));
 const size=n===4?54:62;
 const pts=v.map(([x,y,z])=>{
   const a=x*cos(yaw)+z*sin(yaw),b=z*cos(yaw)-x*sin(yaw);
   const d=y*cos(pitch)-b*sin(pitch),Z=b*cos(pitch)+y*sin(pitch);
   const X=a*cos(bank)-d*sin(bank),Y=a*sin(bank)+d*cos(bank);
   const k=(u*X+w*Y+h*Z)*(1-cs);
   return [size*(X*cs+(w*Z-h*Y)*sn+u*k),size*(Y*cs+(h*X-u*Z)*sn+w*k),Z*cs+(u*Y-w*X)*sn+h*k]
 });
 return {pts,spin}
}
function outline(pts,n){
 // Use a constant screen-space fillet so the silhouette stays soft when a facet rotates out of sight.
 return Array.from({length:80},(_,i)=>{
   const dx=cos(tau*i/80),dy=sin(tau*i/80),scores=pts.map(([x,y])=>x*dx+y*dy);
   const max=Math.max(...scores),k=n<3?.96:.82;
   let x=0,y=0,total=0;
   scores.forEach((s,j)=>{let a=Math.exp((s-max)/1.65);total+=a;x+=pts[j][0]*a;y+=pts[j][1]*a});
   return [k*x/total+dx*58*(1-k),k*y/total+dy*58*(1-k)]
 })
}
function render(n,from,to,progress,number,mini,die,warm){
 const {faces,v}=shape(n),{pts,spin}=project(v,progress,n,from,to);
 const shell=outline(pts,n),moving=progress>0&&progress<1;
 for(let tiny of [false,true]){
 const el=tiny?mini:die,c=el.getContext('2d');
 if(!c || c.isContextLost?.()) continue;
 c.resetTransform();c.clearRect(0,0,el.width,el.height);c.translate(el.width/2,el.height*(tiny?.5:.445));let scale=tiny?.95:2;c.scale(scale,scale);c.lineCap='round';c.lineJoin='round';
 function halo(y,r,color){let g=c.createRadialGradient(0,y,0,0,y,r);g.addColorStop(0,color);g.addColorStop(1,(warm?'#ff862c00':'#428aff00'));c.fillStyle=g;c.fillRect(-r,y-r,2*r,2*r)}
 halo(0,114,(warm?'#ff8e2670':'#49bfff70'));
 if(!tiny){
 c.save();c.translate(0,98);c.scale(1,.17);halo(0,70,(warm?'#ffc669b0':'#6deaffb0'));c.restore();
 for(let i=0;i<3;i++){c.beginPath();c.ellipse(0,98,33+i*11,5+i*2,0,0,tau);c.strokeStyle=[(warm?'#ffe4a1bc':'#b1faffbc'),(warm?'#ffd99085':'#9cdeff85'),(warm?'#ffa75f5d':'#84e7ff4d')][i];c.lineWidth=i===0?1.3:.85;c.setLineDash(i===1?[23,7,5,7]:[]);c.lineDashOffset=spin*84/tau;c.stroke()}c.setLineDash([]);
 let g=c.createLinearGradient(0,46,0,101);g.addColorStop(0,(warm?'#ffb92e00':'#4099ff00'));g.addColorStop(1,(warm?'#ffa44465':'#86faff58'));c.fillStyle=g;c.beginPath();c.moveTo(-52,43);c.lineTo(52,43);c.lineTo(18,98);c.lineTo(-18,98);c.fill();
 for(let i=0;i<16;i++){let x=sin(i*42)*43,y=92-(i*27+spin*48/tau)%48;c.fillStyle=(warm?'#fff7bbad':'#c4ffff91');c.fillRect(x,y,1,i%3===1?3:1.4)}
 }
 rounded(c,shell,n<=2?.15:.29);c.shadowBlur=tiny?7:28;c.shadowColor=(warm?'#ffa234':'#49bfff');c.fillStyle=(warm?'#9b4819c9':'#104a90bb');c.fill();c.shadowBlur=0;
 c.save();c.clip();let g=c.createLinearGradient(-26,-66,15,75);g.addColorStop(0,(warm?'#ffffbcbd':'#a1edffba'));g.addColorStop(.32,(warm?'#f895288e':'#409fe98f'));g.addColorStop(.64,(warm?'#b94b1996':'#10458e96'));g.addColorStop(1,(warm?'#ffb940cc':'#71edffcc'));c.fillStyle=g;c.fillRect(-90,-90,180,180);
 const polys=faces.map(f=>f.map(i=>pts[i])).map((p,index)=>({p,index,z:p.reduce((z,a)=>z+a[2],0)/p.length})).sort((a,b)=>a.z-b.z);
 for(let {p,z,index} of polys){
   const f=Math.max(0,Math.min(1,.5+z*2.7));
   c.globalAlpha=(tiny?0:.17)+(tiny?1:.83)*f;
   rounded(c,p,.19);c.fillStyle=[(warm?'#fff2a548':'#aefaff45'),(warm?'#ffbb6049':'#5ce5ff3a'),(warm?'#58194955':'#0729633b'),(warm?'#d3582332':'#1964c332')][index%4];c.fill();
   c.strokeStyle=(warm?'#fff4c3dc':'#c4f9ffbd');c.lineWidth=tiny?2.6:1.23;c.stroke()
 }
 c.globalAlpha=1;
 if(!tiny){c.fillStyle=(warm?'#fff5bc2e':'#b9f0ff25');for(let y=-80;y<80;y+=3)c.fillRect(-80,y,160,.77)}
 let fog=c.createRadialGradient(0,0,4,0,0,tiny?55:48);fog.addColorStop(0,(warm?'#63251b':'#10396c'));fog.addColorStop(.33,(warm?'#913c1ce2':'#104283db'));fog.addColorStop(1,(warm?'#b7481200':'#1b539500'));c.fillStyle=fog;c.fillRect(-80,-80,160,160);c.restore();
 rounded(c,shell,.29);c.strokeStyle=(warm?'#ffe8a4':'#acf2ff');c.lineWidth=tiny?3.3:1.85;c.shadowColor=(warm?'#ffad36':'#66eaff');c.shadowBlur=tiny?3:9;c.stroke();c.shadowBlur=0;
  if(moving)c.globalAlpha=Math.max(0,1-progress*8,Math.min(1,(progress-.58)*3.85));
 c.fillStyle=(warm?'#fffce7':'#f1fdff');c.textAlign='center';c.textBaseline='middle';c.font='500 '+(tiny?(number>=10?48:63):(number>=10?40:48))+'px Georgia';c.shadowColor=(warm?'#ffb836':'#3bcaff');c.shadowBlur=9;c.fillText(number,0,-1);c.shadowBlur=0;c.globalAlpha=1
 }}


export function createDice(mini, die, reducedMotion) {
    const win = mini.ownerDocument.defaultView;
    let previous, pose = 0, frame = null;
    function cancel() {
        if (frame !== null) win.cancelAnimationFrame(frame);
        frame = null;
    }
    function redraw() {
        // An active roll will paint the next frame itself. Never roll again on resume.
        if (!previous || frame !== null) return;
        render(previous.faces, pose, pose, 1, previous.number, mini, die, previous.warm);
    }
    for (const canvas of [mini, die]) canvas.addEventListener('contextrestored', redraw);
    function update(owner, warm, count, event) {
        const faces = event?.rollFaces || count || 10;
        const number = event?.rollNumber || '–';
        const id = event?.id;
        if (previous && previous.owner === owner && previous.warm === warm &&
            previous.faces === faces && previous.number === number && previous.id === id) return;
        cancel();
        const animate = id && previous?.owner === owner && previous.id !== id && !reducedMotion.matches;
        previous = { owner, warm, faces, number, id };
        const from = pose;
        if (animate) pose = (pose + 1) % poses.length;
        const start = win.performance.now();
        function tick(now) {
            const t = animate ? Math.min(1, Math.max(0, (now - start) / 1220)) : 1;
            render(faces, from, pose, t, number, mini, die, warm);
            frame = t < 1 ? win.requestAnimationFrame(tick) : null;
        }
        tick(start);
    }
    return { update, redraw, dispose() {
        cancel();
        for (const canvas of [mini, die]) canvas.removeEventListener('contextrestored', redraw);
    } };
}
