/* Port of the approved offline ASTRA intro. Animation remains independent of navigation. */
// Exported for the loader (CinematicIntro.jsx), which downloads these first and passes back
// object URLs, so the film starts with everything in memory.
export const MEDIA={"photos":["/intro/cinematic-v1/photos-1.webp","/intro/cinematic-v1/photos-2.webp","/intro/cinematic-v1/photos-3.webp","/intro/cinematic-v1/photos-4.webp","/intro/cinematic-v1/photos-5.webp","/intro/cinematic-v1/photos-6.webp","/intro/cinematic-v1/photos-7.webp","/intro/cinematic-v1/photos-8.webp","/intro/cinematic-v1/photos-9.webp","/intro/cinematic-v1/photos-10.webp"],"videos":["/intro/cinematic-v1/videos-1.mp4","/intro/cinematic-v1/videos-2.mp4","/intro/cinematic-v1/videos-3.mp4"]};
export function mountCinematicIntro(root,onDone,assets=MEDIA) {
 const events=new AbortController();
 const {signal}=events;
/* ASTRA: one continuous camera around the same three-dimensional letters. */
let depthRenderer;
function makeDepthRenderer(){
 const surface=document.createElement('canvas');
 const gl=surface.getContext('webgl',{alpha:false,antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'});
 if(!gl)return null;
 surface.className='astra-cinematic-canvas';surface.setAttribute('aria-hidden','true');
 cv.after(surface);
 const vertex=`
 attribute vec3 pos;attribute vec2 uv;attribute vec2 normal;
 uniform vec3 eye,right,up,forward;uniform vec2 projection;
 uniform float mirrorY,kind,wordPart,wordAxis,wordSplit;uniform vec4 lockup,lockupTwo;
 varying vec2 vUV,vN;varying vec3 vP;varying float vZ,vHeight;
 void main(){
  vec3 p=pos;if(kind<1.5){
   float along=mix(p.x,p.z,wordAxis);
   bool two=wordPart>1.5||(wordPart<.5&&along>wordSplit);
   vec4 fit=two?lockupTwo:lockup;p.xz=p.xz*fit.xy+fit.zw;
  }vHeight=p.y;if(mirrorY>0.)p.y=-1.04-p.y;
  vec3 d=p-eye;float z=dot(d,forward);
  gl_Position=vec4(dot(d,right)*projection.x,dot(d,up)*projection.y,z*1.002-.102,z);
  vUV=uv;vN=normal;vP=p;vZ=z;
 }`;
 const fragment=`
 precision highp float;
 uniform sampler2D maskMap,footage;
 uniform float kind,seconds,rim,lightX,settle,mirrorY,portrait,finishCue,finishMix;
 varying vec2 vUV,vN;varying vec3 vP;varying float vZ,vHeight;
 vec3 dark=vec3(.021,.063,.043), emerald=vec3(.09,.88,.42), frost=vec3(.76,1.,.86);
 float beam(float x,float w){return exp(-pow(x/w,2.));}
 void main(){
  if(kind>1.5){
   float origin=length(vP.xz*vec2(.07,.19));
   float spill=beam(vP.z-1.9,2.5)*beam(vP.x-lightX,10.);
   float streak=pow(.5+.5*sin(vP.x*.29+vP.z*.98+sin(vP.z*3.)*.6),18.);
   float marks=streak*spill*.035;
   vec3 c=dark+emerald*(spill*.14+marks)+frost*.065*exp(-origin*origin);
   gl_FragColor=vec4(c,.69+.27*smoothstep(10.,36.,vZ));return;
  }
  vec3 result;
  if(kind<.5){
   float a=texture2D(maskMap,vUV).a;
   if(a<.48)discard;
   float e=texture2D(maskMap,vUV+vec2(.0044,0.)).a;
   float w=texture2D(maskMap,vUV-vec2(.0044,0.)).a;
   float n=texture2D(maskMap,vUV+vec2(0.,.0075)).a;
   float s=texture2D(maskMap,vUV-vec2(0.,.0075)).a;
   float outline=1.-min(min(e,w),min(n,s));
   float edgeLit=clamp(.65+.25*(w-e)+.34*(n-s),0.,1.);
   vec3 film=texture2D(footage,vUV).rgb;
   film=pow(film,vec3(.84))*vec3(.76,1.,.91);
   float sweep=beam(vP.x+vP.z*.43-lightX,.46);
   float softSweep=beam(vP.x-vP.z*.20-lightX,3.1);
   result=mix(dark+film*.94,vec3(.975),settle);
   result=mix(result,frost,outline*edgeLit*rim*(1.-settle*.72));
   result+=emerald*sweep*.27*(1.-settle)+frost*softSweep*.08*(1.-settle);
   if(finishMix>0.){
    // Resolve across the real contours, not via a uniform white fade.
    float travel=vUV.x+(vUV.y-.5)*.21;
    float front=finishCue-travel;
    float matte=smoothstep(-.037,.054,front);
    float shine=beam(front,.030);
    float scatter=beam(front,.092);
    float lower=smoothstep(.52,.83,vUV.y);
    vec3 porcelain=mix(vec3(.982,.987,.979),vec3(.75,.894,.803),lower*.71);
    vec3 vivid=dark+film*vec3(.88,1.04,.94);
    vivid=mix(vivid,frost,outline*edgeLit*.76);
    vec3 finalFace=mix(vivid,porcelain,matte);
    finalFace+=vec3(.48,.95,.68)*shine*.26+emerald*scatter*.115;
    finalFace+=frost*outline*(.10+.06*shine);
    result=mix(result,finalFace,finishMix);
   }
  }else{
   vec2 dir=normalize(vN+vec2(.0001));
   float lambert=clamp(dot(dir,normalize(vec2(-.46,.85)))*.48+.53,0.,1.);
   float across=fract(vUV.x*2.0+vUV.y*.52+seconds*.016);
   float height=clamp((vHeight+.47)/1.24,0.,1.);
   vec3 film=texture2D(footage,vec2(across,.84-.66*height)).rgb;
   float pulse=beam(vP.x+vP.z*.21-lightX,1.25);
   float topEdge=smoothstep(.902,1.,height);
   float lowEdge=1.-smoothstep(0.,.05,height);
   float patches=beam(vP.z-1.2,2.8)*beam(vP.x-lightX,6.);
   float wrap=mix(1.,.21,smoothstep(22.5,26.5,seconds));
   result=dark+film*wrap*(.32+lambert*.37)*vec3(.67,.92,.83)+emerald*(1.-wrap)*(.025+lambert*.032);
   result+=emerald*(topEdge*(.34+lambert*.24)+patches*.11+lowEdge*.09+pulse*.095)*rim;
   result+=frost*pow(topEdge,2.)*.15;
   result*=.60+.40*height;
  }
  float fog=smoothstep(9.,46.,vZ);
  result=mix(result,dark,fog*.84);
  if(mirrorY>0.)result=mix(dark,result,.27*exp(vP.y*.32));
  gl_FragColor=vec4(result,1.);
 }`;
 function shader(type,s){
  const h=gl.createShader(type);gl.shaderSource(h,s);gl.compileShader(h);
  if(!gl.getShaderParameter(h,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(h));
  return h;
 }
 const program=gl.createProgram();
 gl.attachShader(program,shader(gl.VERTEX_SHADER,vertex));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));
 gl.useProgram(program);gl.enable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);
 const att=['pos','uv','normal'].map(k=>gl.getAttribLocation(program,k));
 const names=['eye','right','up','forward','projection','kind','lockup','lockupTwo','wordPart','wordAxis','wordSplit','finishCue','finishMix','seconds','rim','lightX','settle','mirrorY','maskMap','footage'];
 const u=Object.fromEntries(names.map(k=>[k,gl.getUniformLocation(program,k)]));
 function buffer(a){const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(a),gl.STATIC_DRAW);return {b,n:a.length/7};}
 function draw(obj,type,mirrored=false,part=0){
  gl.uniform1f(u.wordPart,part);
  gl.uniform1f(u.kind,type);gl.uniform1f(u.mirrorY,mirrored?1:0);
  gl.bindBuffer(gl.ARRAY_BUFFER,obj.b);
  [3,2,2].forEach((n,k)=>{gl.enableVertexAttribArray(att[k]);gl.vertexAttribPointer(att[k],n,gl.FLOAT,false,28,[0,12,20][k]);});
  gl.drawArrays(gl.TRIANGLES,0,obj.n);
 }
 function upload(index,canvas,tex=null){
  const h=tex||gl.createTexture();gl.activeTexture(gl.TEXTURE0+index);gl.bindTexture(gl.TEXTURE_2D,h);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,canvas);
  return h;
 }
 const mask=document.createElement('canvas'), art=document.createElement('canvas');
 mask.width=1080;mask.height=480;art.width=960;art.height=480;
 const m=mask.getContext('2d',{willReadFrequently:true}),a=art.getContext('2d');
 let top,leftTop,rightTop,walls,floor,maskTex,artTex,mode,lastArt=-10, worldW=18,worldH=8,inkBounds=null,landingCache=null;
 const topY=.76,baseY=-.47;
 function quad(arr,v1,v2,v3,v4){arr.push(...v1,...v2,...v3,...v2,...v4,...v3);}
 function surfaceQuad(ww,hh,y){const q=[];quad(q,[-ww/2,y,-hh/2,0,0,0,0],[ww/2,y,-hh/2,1,0,0,0],[-ww/2,y,hh/2,0,1,0,0],[ww/2,y,hh/2,1,1,0,0]);return buffer(q);}
 floor=surfaceQuad(310,310,-.52);
 function region(x0,y0,x1,y1,y){
  const q=[];
  const vertex=(x,z)=>[(x-.5)*worldW,y,(z-.5)*worldH,x,z,0,0];
  quad(q,vertex(x0,y0),vertex(x1,y0),vertex(x0,y1),vertex(x1,y1));
  return buffer(q);
 }
 let split=.544;
 function bakeMask(portrait){
  mode=portrait;worldW=18;worldH=portrait?14:6.55;
  m.clearRect(0,0,mask.width,mask.height);m.fillStyle='white';m.textBaseline='alphabetic';m.textAlign='center';
  function word(value,x,y,target){
   m.save();m.translate(x,y);m.scale(target/m.measureText(value).width,1);m.fillText(value,0,0);m.restore();
  }
  if(portrait){m.font='800 201px "Big Shoulders"';word('ASTRA',540,201,840);word('2027',540,427,669);}
  else {m.font='800 310px "Big Shoulders"';word('ASTRA',308,350,511);word('2027',810,350,394);}
  maskTex=upload(0,mask,maskTex);
  if(top)gl.deleteBuffer(top.b);
  top=surfaceQuad(worldW,worldH,topY);
  if(leftTop)gl.deleteBuffer(leftTop.b);
  if(rightTop)gl.deleteBuffer(rightTop.b);
  split=portrait?.51:.545;
  leftTop=portrait?region(0,0,1,split,topY):region(0,0,split,1,topY);
  rightTop=portrait?region(0,split,1,1,topY):region(split,0,1,1,topY);
  const w=mask.width,h=mask.height,rgba=m.getImageData(0,0,w,h).data,s=2;
  function alpha(x,y){return x<0||y<0||x>=w||y>=h?0:rgba[(Math.floor(y)*w+Math.floor(x))*4+3];}
  const inside=(x,y)=>alpha(x+s*.5,y+s*.5)>=128;
  const sides=[];
  const bounds=[[w,0,h,0],[w,0,h,0]];
  function wall(x,y,x2,y2,nx,nz){
   const cx=(x+x2)/2,cy=(y+y2)/2;
   const dx=alpha(cx-4,cy)-alpha(cx+4,cy), dy=alpha(cx,cy-4)-alpha(cx,cy+4);
   let len=Math.hypot(dx,dy);
   if(len>80){nx=dx/len;nz=dy/len;}
   const v=(xx,yy,z)=>[(xx/w-.5)*worldW,z,(yy/h-.5)*worldH,xx/w,yy/h,nx,nz];
   quad(sides,v(x,y,baseY),v(x2,y2,baseY),v(x,y,topY),v(x2,y2,topY));
  }
  for(let y=0;y<h;y+=s)for(let x=0;x<w;x+=s){
   if(!inside(x,y))continue;
   const a=bounds[(portrait?y/h:x/w)<split?0:1];
   a[0]=Math.min(a[0],x);a[1]=Math.max(a[1],x+s);a[2]=Math.min(a[2],y);a[3]=Math.max(a[3],y+s);
   if(!inside(x-s,y))wall(x,y,x,y+s,-1,0);
   if(!inside(x+s,y))wall(x+s,y,x+s,y+s,1,0);
   if(!inside(x,y-s))wall(x,y,x+s,y,0,-1);
   if(!inside(x,y+s))wall(x,y+s,x+s,y+s,0,1);
  }
  if(walls)gl.deleteBuffer(walls.b);
  walls=buffer(sides);
  inkBounds=bounds.map(([left,right,topEdge,bottom])=>[(left/w-.5)*worldW,(right/w-.5)*worldW,(topEdge/h-.5)*worldH,(bottom/h-.5)*worldH]);
  landingCache=null;
 }
 const vsub=(a,b)=>a.map((n,i)=>n-b[i]), cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]], unit=a=>{const n=Math.hypot(...a)||1;return a.map(x=>x/n)};
 function bend(frames,t){
  let i=0;while(i+1<frames.length-1&&t>frames[i+1][0])i++;
  const [t0,...A]=frames[Math.max(0,i-1)], [t1,...B]=frames[i], [t2,...C]=frames[i+1], [t3,...D]=frames[Math.min(frames.length-1,i+2)];
  const p=seg(t,t1,t2),p2=p*p,p3=p*p*p;
  return B.map((b,j)=>{
   const tang1=t1===t0?C[j]-b:(C[j]-A[j])*(t2-t1)/(t2-t0);
   const tang2=t2===t3?0:(D[j]-b)*(t2-t1)/(t3-t1);
   return (2*p3-3*p2+1)*b+(p3-2*p2+p)*tang1+(-2*p3+3*p2)*C[j]+(p3-p2)*tang2;
  });
 }
 function fillArt(t){
  if(Math.abs(t-lastArt)<.039&&Math.abs(t-lastArt)>1e-6)return;
  lastArt=t;
  const tiles=[media(0),photo(2),media(1),media(2),photo(7),media(0)];
  for(let i=0;i<tiles.length;i++){
   const band=art.width/tiles.length,x=band*i;
   fill(a,i%2?'#22543a':'#163b31',x,0,band,art.height);
   a.save();a.beginPath();a.rect(x,0,band,art.height);a.clip();
   cover(a,tiles[i],x,0,band,art.height,1.04+(i%2)*.21,.32+(i%3)*.15,.43);
   a.restore();
  }
  artTex=upload(1,art,artTex);
 }
 function landingFit(portrait,fit,dy){
  if(landingCache?.w===W&&landingCache?.h===H)return landingCache.values;
  const cs=getComputedStyle(title),box=title.getBoundingClientRect();
  const line=parseFloat(cs.lineHeight), pixelScale=H/innerHeight;
  const pixelsPerUnit=dy*H/(2*(fit-topY));
  const values=Array.from(title.querySelectorAll('.line'),(el,i)=>{
   const word=el.getBoundingClientRect();
   m.save();m.font=`800 ${cs.fontSize} "Big Shoulders"`;const text=m.measureText(el.textContent);m.restore();
   const fas=text.fontBoundingBoxAscent,fds=text.fontBoundingBoxDescent;
   const baseline=(line-fas-fds)/2+fas+box.top+(portrait?line*i:0);
   const top=baseline-text.actualBoundingBoxAscent,bottom=baseline+text.actualBoundingBoxDescent;
   let width=word.width,center=word.left+width*.5;
   if(portrait){
    width=text.width+(el.textContent.length-1)*parseFloat(cs.letterSpacing);
    center=word.left+word.width*.5;
   }
   const [x0,x1,z0,z1]=inkBounds[i];
   const sx=width*W/innerWidth/(pixelsPerUnit*(x1-x0));
   const sz=(bottom-top)*pixelScale/(pixelsPerUnit*(z1-z0));
   const dx=(center*W/innerWidth-W*.5)/pixelsPerUnit-(x0+x1)*sx*.5;
   const dz=.20+((top+bottom)*.5*pixelScale-H*.5)/pixelsPerUnit-(z0+z1)*sz*.5;
   return [sx,sz,dx,dz].map((n,i)=>Number.isFinite(n)?n:i<2?1:0);
  });
  landingCache={w:W,h:H,values};return values;
 }
 function render(t){
  if(gl.isContextLost())return false;
  const portrait=matchMedia('(orientation: portrait)').matches,ratio=W/H;
  if(surface.width!==W||surface.height!==H){surface.width=W;surface.height=H;}
  if(mode!==portrait)bakeMask(portrait);
  fillArt(t);
  const fov=.61,dy=1/Math.tan(fov/2),dx=dy/ratio;
  const fit=worldW*(portrait?.778:.84)*dx/(2*(portrait?.81:.72))+.76;
  const offset=portrait?1.88:0;
  const curve=[
   [16.0,-10.0,.03,2.65+offset,-3.9,.22,-.24+offset],
   [17.6,-8.4,.02,2.55+offset,-1.0,.20,.26+offset],
   [20.2,-4.1,.12,2.47+offset,3.1,.35,.28+offset],
   [22.0,-.52,.48,2.97+offset,4.25,.52,.13+offset],
   [23.6,3.2,2.62,4.44+offset,2.4,.67,-.36],
   [25.45,3.03,Math.max(4.6,fit*.30),5.8+offset,1.1,.62,-.12],
   [27.15,1.37,fit*.68,3.85+offset*.6,.43,.67,.22],
   [29.5,0,fit,.20,0,.76,.20],
  ];
  const pose=bend(curve,t), eye=pose.slice(0,3);
  const forward=unit(vsub(pose.slice(3),eye)), p=ramp(t,22.1,29.1);
  const bias=unit([-.16*(1-p),1-p,-p]);
  const right=unit(cross(forward,bias)),up=unit(cross(right,forward));
  gl.viewport(0,0,W,H);gl.clearColor(.020,.055,.038,1);
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.uniform3fv(u.eye,eye);gl.uniform3fv(u.right,right);gl.uniform3fv(u.up,up);gl.uniform3fv(u.forward,forward);gl.uniform2f(u.projection,dx,dy);
  gl.uniform1i(u.maskMap,0);gl.uniform1i(u.footage,1);
  gl.uniform1f(u.seconds,t);
  const lock=ramp(t,28.42,29.50);
  const layouts=lock>0?landingFit(portrait,fit,dy):[[1,1,0,0],[1,1,0,0]];
  gl.uniform4fv(u.lockup,layouts[0].map((n,i)=>mix(i<2?1:0,n,lock)));
  gl.uniform4fv(u.lockupTwo,layouts[1].map((n,i)=>mix(i<2?1:0,n,lock)));
  gl.uniform1f(u.wordAxis,portrait?1:0);
  gl.uniform1f(u.wordSplit,(split-.5)*(portrait?worldH:worldW));
  gl.uniform1f(u.finishMix,ramp(t,27.59,27.98));
  gl.uniform1f(u.finishCue,mix(-.21,1.23,ramp(t,27.72,29.48)));
  gl.uniform1f(u.rim,mix(.84,1,ramp(t,22,25.8)));
  gl.uniform1f(u.lightX,mix(-10,10,ramp(t,24.4,29.1)));
  gl.uniform1f(u.settle,ramp(t,27.3,29.48));
  const reflection=t<26.8;
  if(reflection){draw(top,0,true);draw(walls,1,true);}
  gl.clear(gl.DEPTH_BUFFER_BIT);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  draw(floor,2);gl.disable(gl.BLEND);
  if(t<29.50){
   draw(walls,1);
   if(lock>0){draw(leftTop,0,false,1);draw(rightTop,0,false,2);}else draw(top,0);
  }
  surface.style.opacity=ramp(t,16.55,17.18)*(1-ramp(t,29.50,29.92));
  return true;
 }
 return {render,surface,dispose(){
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  surface.remove();
 }};
}
function depthScene(t){
 if(depthRenderer===false)return false;
 try{
  if(!depthRenderer)depthRenderer=makeDepthRenderer()||false;
  return depthRenderer?depthRenderer.render(t):false;
 }catch(e){console.warn('ASTRA 3D renderer unavailable; using compatibility rendering.',e);depthRenderer=false;return false;}
}

'use strict';
const cv=root.querySelector('[data-cinematic-canvas]'), ctx=cv.getContext('2d',{alpha:false});
const layer=document.createElement('canvas'), l=layer.getContext('2d');
const texture=document.createElement('canvas'), q=texture.getContext('2d');
texture.width=1080; texture.height=480;
const edgeTexture=document.createElement('canvas'), ectx=edgeTexture.getContext('2d');
edgeTexture.width=texture.width;edgeTexture.height=texture.height;
const hero=root, title=root.querySelector('[data-cinematic-title]');
const skip=root.querySelector('[data-cinematic-skip]');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const duration=37.98, ink='#06100B', white='#FAFAFA';
const shots=assets.photos.map(src=>Object.assign(new Image(),{src}));
const films=assets.videos.map(src=>{
 const v=document.createElement('video');
 v.muted=true;v.defaultMuted=true;v.playsInline=true;v.loop=true;v.preload='auto';v.src=src;return v;
});
let W,H,active=true,stopped=false,started=0,held=0,raf=0,lastSeek=-10;
/* The ASTRA 2027 title card: Skip (or an early scroll) lands here; a scroll from here leaves the intro.
   titleAt: the 3D letters are already aligned on the title, so the jump lands on a still frame.
   litAt: the flat wordmark takes over (settleWordmark). quietUntil swallows the rest of the gesture
   that caused a jump (wheel / trackpad momentum), so one flick never skips the title card too. */
const titleAt=29.2, litAt=29.5;
let quietUntil=0;
let inputY=null;
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const mix=(a,b,t)=>a+(b-a)*t;
const seg=(t,a,b)=>clamp((t-a)/(b-a));
const ease=t=>t*t*(3-2*t);
const ramp=(t,a,b)=>ease(seg(t,a,b));
function resize(){
 const d=Math.min(devicePixelRatio,1.5), scale=Math.min(d,1600/Math.max(1,root.clientWidth),1100/Math.max(1,root.clientHeight));
 W=cv.width=Math.max(1,Math.round(root.clientWidth*scale));
 H=cv.height=Math.max(1,Math.round(root.clientHeight*scale)); layer.width=W;layer.height=H;
}

function size(el){return [el.videoWidth||el.naturalWidth||el.width,el.videoHeight||el.naturalHeight||el.height];}
function ready(el){return el instanceof HTMLVideoElement?el.readyState>=2:(el.complete===undefined||el.complete&&el.naturalWidth>0);}
function photo(i){return shots[((i%shots.length)+shots.length)%shots.length];}
function media(i){
 const v=films[i%films.length];return ready(v)?v:photo(i+3);
}
function cover(g,im,x,y,w,h,zoom=1,px=.5,py=.5){
 if(!ready(im)||w<=0||h<=0)return;
 const [a,b]=size(im), r=Math.max(w/a,h/b)*zoom;
 g.drawImage(im,(a-w/r)*px,(b-h/r)*py,w/r,h/r,x,y,w,h);
}
function fill(g,color,x=0,y=0,w=W,h=H){g.fillStyle=color;g.fillRect(x,y,w,h);}
function glow(g,x,y,r,color){const grad=g.createRadialGradient(x,y,0,x,y,r);grad.addColorStop(0,color);grad.addColorStop(1,'transparent');fill(g,grad)}
function poly(g,p){g.beginPath();p.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();}
function backdrop(g,t){fill(g,ink);glow(g,W*.52,H*.49,Math.max(W,H)*.72,'#143325');}
function vignette(g, intensity=.68){let d=Math.hypot(W,H)/2;
 const gr=g.createRadialGradient(W*.49,H*.48,d*.21,W*.5,H*.5,d);
 gr.addColorStop(0,'transparent');gr.addColorStop(1,`rgba(0,9,5,${intensity})`);fill(g,gr);
}
const pageTimes=[2.78,3.48,3.91,4.18,4.42,4.546,4.713,4.796,4.922,5.046,5.214,5.297,5.547,5.672,5.756,5.923,6.048,6.131,6.423,6.507,6.70,7.007,7.216,7.340,7.466,7.633,7.757,7.883,8.05];
function printed(g,index,x,y,rot,zoom,opacity){
 g.save();g.globalAlpha=opacity;g.translate(x,y);g.rotate(rot);
 g.filter='grayscale(.78) contrast(1.38) brightness(1.14)';
 cover(g,photo(index),-W*.73,-H*.82,W*1.46,H*1.64,zoom,.44+(index%3)*.04,.38);
 g.filter='none';g.globalCompositeOperation='multiply';
 fill(g,index%3===0?'#8acfab':index%3===1?'#a5d7b7':'#bbcbbb',-W,-H,W*2,H*2);
 g.globalCompositeOperation='source-over';
 g.lineWidth=Math.max(3,H*.006);g.strokeStyle='#05120e';
 g.strokeRect(-W*.725,-H*.815,W*1.45,H*1.63);
 g.globalAlpha*=.095;
 for(let y=-H;y<H;y+=4)fill(g,'#00160a',-W,y,W*2,1);
 g.restore();
}
function pages(t){
 fill(ctx,ink);
 let i=0;while(i+1<pageTimes.length&&pageTimes[i+1]<=t)i++;
 const p=seg(t,pageTimes[i],pageTimes[i+1]||8.36);
 const core=ramp(t,2.72,4.38), sign=i%2?1:-1;
 printed(ctx,i,W*.5+sign*W*.1*p,H*.51,p*sign*.1-.14,1.06+.2*(1-core),core);
 const turn=ramp(p,.57,1), edge=mix(W*1.35,-W*.4,turn);
 if(turn>0){
 ctx.save();poly(ctx,[[edge-H*.35,0],[W,0],[W,H],[edge+H*.4,H]]);ctx.clip();
 printed(ctx,i+1,W*.5+W*.12*(1-turn),H*.46,-.21+.22*turn,1.13,core);
 ctx.restore();
 const b=ctx.createLinearGradient(edge-65,0,edge+50,0);
 b.addColorStop(0,'transparent');b.addColorStop(.56,'#03120de0');b.addColorStop(.7,'#b1d2b7b3');b.addColorStop(1,'transparent');
 poly(ctx,[[edge-H*.35-34,0],[edge-H*.35+24,0],[edge+H*.4+24,H],[edge+H*.4-34,H]]);
 ctx.fillStyle=b;ctx.fill();
 }
 vignette(ctx,.85);fill(ctx,`rgba(0,4,1,${1-core})`);
}
function lettering(g,t,alpha){
 g.save();g.globalAlpha=alpha;g.fillStyle='#d6e9dd';
 g.font=`500 ${Math.max(12,H*.035)}px "Instrument Sans"`;
 g.translate(W*.17,H*.26);g.rotate(-.17);
 ['DON BOSCO COLLEGE   /   MAMPETTA','THE FESTIVAL OF ARTS AND TECHNOLOGY','ON STAGE   /   ON SCREEN','ASTRA   /   FEBRUARY 05   /   2027'].forEach((s,i)=>g.fillText(s, W*.025*(i%2)+W*.05*Math.sin(t*.72+i),i*H*.13));
 g.restore();
}
function feather(im,x,y,w,h,a,z){
 if(a<.005||!ready(im))return;
 l.clearRect(0,0,W,H);l.save();
 cover(l,im,x,y,w,h,z,.48,.39);
 l.globalCompositeOperation='destination-in';
 const mask=l.createRadialGradient(x+w*.5,y+h*.48,Math.min(w,h)*.12,x+w*.5,y+h*.48,Math.max(w,h)*.51);
 mask.addColorStop(0,'white');mask.addColorStop(.53,'#fffc');mask.addColorStop(1,'#fff0');
 fill(l,mask);l.restore();
 ctx.save();ctx.globalAlpha=a;ctx.drawImage(layer,0,0);ctx.restore();
}
function layers(t){
 backdrop(ctx,t);const p=seg(t,8,16);
 ctx.save();ctx.globalAlpha=.42;cover(ctx,photo(8),-W*.08-p*W*.12,-H*.1,W*1.23,H*1.2,1.1);ctx.restore();
 fill(ctx,'#04201964');
 lettering(ctx,t,.5*(1-ramp(t,9.5,13))+.1);
 feather(media(0),W*(.05-p*.6),-H*.07,W*.94,H*1.12,ramp(t,8.25,9)*(1-ramp(t,10.6,12.15)),1.08);
 feather(photo(4),W*(.64-p*.72),-H*.22,W*.97,H*1.5,ramp(t,8.55,10.15)*(1-ramp(t,12.4,13.15)),1.0);
 feather(media(1),W*(.7-p*.9),-H*.15,W*.89,H*1.3,ramp(t,10.3,11.45)*(1-ramp(t,13.05,14)),1.07);
 feather(photo(1),W*(.75-p*.6),-H*.13,W*.78,H*1.22,ramp(t,11.6,12.7)*(1-ramp(t,13.7,14.6)),1.03);
 feather(photo(6),W*(.78-p*.99),-H*.17,W*.93,H*1.4,.89*ramp(t,12.6,13.4)*(1-ramp(t,13.9,14.6)),1.0);
 feather(media(2),W*(.74-p*.97),-H*.24,W*1.34,H*1.65,ramp(t,13.25,14.63),1+.16*ramp(t,14,15.5));
 vignette(ctx,.59);glow(ctx,W*(.94-.46*p),H*.49,Math.max(H,W)*.7,`rgba(162,243,204,${.07+p*.09})`);
 const bloom=ramp(t,15.15,15.83)*(1-ramp(t,15.88,16.65));
 glow(ctx,W*.56,H*.56,Math.max(W,H)*.9,`rgba(207,255,226,${bloom})`);
}
function tri(g,img,s,d){
 const [[u,v],[u1,v1],[u2,v2]]=s, [[x,y],[x1,y1],[x2,y2]]=d;
 if(d.some(p=>!Number.isFinite(p[0])||!Number.isFinite(p[1])))return;
 const det=(u1-u)*(v2-v)-(u2-u)*(v1-v);if(!det)return;
 const a=((x1-x)*(v2-v)-(x2-x)*(v1-v))/det,b=((y1-y)*(v2-v)-(y2-y)*(v1-v))/det;
 const c=((u1-u)*(x2-x)-(u2-u)*(x1-x))/det,e=((u1-u)*(y2-y)-(u2-u)*(y1-y))/det;
 g.save();poly(g,d);g.clip();g.setTransform(a,b,c,e,x-a*u-c*v,y-b*u-e*v);g.drawImage(img,0,0);g.restore();
}
function plane(g,img,coords,sub=4,full=false){
 if(!ready(img))return;
 const [sw,sh]=size(img);
 const [tl,tr,bl,br]=coords;
 const interp=(u,v)=>[0,1].map(k=>mix(mix(tl[k],tr[k],u),mix(bl[k],br[k],u),v));
 const aspect=(Math.hypot(tr[0]-tl[0],tr[1]-tl[1])+Math.hypot(br[0]-bl[0],br[1]-bl[1]))/(Math.hypot(tl[0]-bl[0],tl[1]-bl[1])+Math.hypot(tr[0]-br[0],tr[1]-br[1])||1);
 const cw=full?sw:Math.min(sw,sh*clamp(aspect,.55,1.6)), ch=full?sh:Math.min(sh,sw/Math.max(aspect,.55)), ox=(sw-cw)/2,oy=(sh-ch)*.43;
 const uv=(u,v)=>[ox+cw*u,oy+ch*v];
 for(let i=0;i<sub;i++){
  const a=i/sub,b=(i+1)/sub;
  tri(g,img,[uv(a,0),uv(b,0),uv(a,1)],[interp(a,0),interp(b,0),interp(a,1)]);
  tri(g,img,[uv(b,0),uv(b,1),uv(a,1)],[interp(b,0),interp(b,1),interp(a,1)]);
 }
}
function corridor(t){
 backdrop(ctx,t);const f=seg(t,16.5,24.7),lift=ramp(t,21.20,24.10), early=ramp(t,16.4,18.3);
 const zcam=mix(0,24,f), camX=mix(.12,-.16,f)+Math.sin(f*4)*.44;
 const camY=mix(.52,5.5,lift), tilt=lift*.41, yaw=mix(0,-.29,lift)+Math.sin(f*3)*.09;
 const focal=Math.min(W*.83,H*.91);
 let center=[W*.5,H*(.5-lift*.09)];
 function project(v){
  let x=v[0]-camX,y=v[1]-camY,z=v[2]-zcam;
  const a=Math.cos(yaw),b=Math.sin(yaw),x0=x*a-z*b,z0=x*b+z*a;
  const y1=y*Math.cos(tilt)+z0*Math.sin(tilt), z1=Math.max(.27,z0*Math.cos(tilt)-y*Math.sin(tilt));
  const rot=lift*.13, u=x0*focal/z1, h=-y1*focal/z1;
  return [center[0]+u*Math.cos(rot)-h*Math.sin(rot),center[1]+u*Math.sin(rot)+h*Math.cos(rot)];
 }
 let floor=ctx.createLinearGradient(0,H*.48,0,H);
 floor.addColorStop(0,'#0e3a2700');floor.addColorStop(.42,'#174332a6');floor.addColorStop(1,ink);fill(ctx,floor,0,H*.48,W,H*.52);
 for(let i=-14;i<=14;i++){
 let a=project([i*.38,0,zcam+.28]), b=project([i*.38,0,zcam+58]);
 ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.strokeStyle=i%3===0?'#68d69a36':'#22553a40';ctx.lineWidth=Math.max(1,H*.0016);ctx.stroke();
 }
 for(let i=24;i>=1;i--){
  let z=i*1.75, depth=z-zcam;if(depth<.38||depth>32)continue;
  const j=(i%2?1:-1);
  const near=z, far=z+1.56+((i%3)/4), facing=(i%3===0), ht=2.5+(i%3)*.3;
  const x=j*(1.62+(i%3)*.38);
  const XA=facing?x*.85:x,XB=facing?x*2.1:x;
  const A=[XA,ht,near],B=[XB,ht,far],C=[XA,0,near],D=[XB,0,far];
  let coords=[A,B,C,D].map(project);
  let m=i%3===0?photo(i):media(i);
  ctx.save();ctx.globalAlpha=.4+.6*early;
  if (lift<.75) {
   ctx.save();ctx.globalAlpha*=.22*(1-lift);plane(ctx,m,[C,D,[XA,-ht*.91,near],[XB,-ht*.91,far]].map(project),4);ctx.restore();
  }
  plane(ctx,m,coords,6);
  poly(ctx,[coords[0],coords[1],coords[3],coords[2]]);ctx.fillStyle=i%2?'#023b2233':'#0632212e';ctx.fill();
  ctx.strokeStyle='#c8ffdd5e';ctx.lineWidth=1;ctx.stroke();
  const cap=[A,B,[B[0]+j*.15,B[1],B[2]],[A[0]+j*.15,A[1],A[2]]].map(project);
  poly(ctx,cap);ctx.fillStyle='#173b2a';ctx.fill();
  ctx.restore();
 }
 glow(ctx,center[0],H*.62,H*.49,`rgba(136,249,173,${.41*(1-early)+.16})`);
 vignette(ctx,.83);
}
function glyphTexture(t){
 const w=texture.width,h=texture.height;
 q.clearRect(0,0,w,h);q.save();
 const labels=['ASTRA','2027'], portrait=W/H<.84;
 const font=portrait?292:310;
 q.font=`800 ${font}px "Big Shoulders"`;q.textAlign='center';q.textBaseline='alphabetic';
 q.fillStyle=white;
 function word(value,x,y,target){
   q.save();q.translate(x,y);q.scale(target/q.measureText(value).width,1);q.fillText(value,0,0);q.restore();
 }
 if(portrait){q.font='800 201px "Big Shoulders"';word(labels[0],540,214,662);word(labels[1],540,424,512);}
 else{word(labels[0],311,351,500);word(labels[1],810,351,381);}
 q.globalCompositeOperation='source-atop';
 const div=w/6;
 for(let i=0;i<6;i++){
  fill(q,'#195443',i*div,0,div+.5,h);
  cover(q,media((i+(i>=3?1:0))%3),i*div-((i===0)?0:1),0,div+1,h,1.02,.24+(i%3)*.22,.44);
 }
 q.globalCompositeOperation='source-atop';
 fill(q,'#093b2580',0,0,w,h);
 fill(q,`rgba(250,250,250,${ramp(t,26.75,29.4)})`,0,0,w,h);
 q.restore();
}
function typography(t){
 glyphTexture(t);
 const p=ramp(t,23.0,29.45), d=ramp(t,24.1,28.55);
 const align=ramp(t,26.5,29.5), rr=title.getBoundingClientRect();
 const fs=parseFloat(getComputedStyle(title).fontSize)*(W/innerWidth);
 const ty=rr.top*H/innerHeight+rr.height*H/innerHeight*.54;
 const w=mix(W*2.15,rr.width*W/innerWidth/(W/H<.84?.613:.817),p);
 const h=mix(H*1.22,fs*(W/H<.84?2.46:1.53),p);
 const cx=mix(W*.88,W*.5,p),cy=mix(H*.65,ty,p);
 const roll=mix(-.33,0,align),persp=(1-d)*.52;
 const tilt=(1-d)*.43;
 function project(x,y,depth){
  const z=1+x*persp;
  const u=(x*w+depth*w*.16)/z, v=(y*h*(1-tilt)+depth*h*.37)/z;
  return [cx+u*Math.cos(roll)-v*Math.sin(roll),cy+u*Math.sin(roll)+v*Math.cos(roll)];
 }
 const quad=z=>[project(-.5,-.5,z),project(.5,-.5,z),project(-.5,.5,z),project(.5,.5,z)];
 ctx.save();ctx.globalAlpha=ramp(t,23.38,24.75);
 const exit=ramp(t,24.7,26.35);
 fill(ctx,`rgba(6,16,11,${exit})`);
 if(d<.995){
  ectx.clearRect(0,0,edgeTexture.width,edgeTexture.height);
  ectx.drawImage(texture,0,0);
  ectx.globalCompositeOperation='source-in';fill(ectx,'#163b28',0,0,edgeTexture.width,edgeTexture.height);
  ectx.globalCompositeOperation='source-over';
  ctx.save();ctx.globalAlpha*=(1-d)*.65;
  for(let i=5;i>=1;i--)plane(ctx,edgeTexture,quad(i/42),5,true);
  ctx.restore();
 }
 plane(ctx,texture,quad(0),8,true);
 ctx.restore();
}
function settleWordmark(t){
 const show=t>=29.50;
 if(hero.classList.contains('finish-lit')!==show)hero.classList.toggle('finish-lit',show);
 if(show){
  hero.style.setProperty('--wordmark-sweep',`${mix(-26,137,ramp(t,29.29,31.12)).toFixed(1)}%`);
  hero.style.setProperty('--wordmark-shine',(ramp(t,29.29,29.64)*(1-ramp(t,30.73,31.15))).toFixed(3));
 }
}
function paint(t){
 if(ctx===null)return;
 settleWordmark(t);
 if(depthRenderer&& (t<16.55||t>=29.92))depthRenderer.surface.style.opacity=0;
 if(t<2.72)fill(ctx,'#020805');
 else if(t<7.9)pages(t);
 else if(t<16.55){
  if(t<8.24){pages(t);ctx.save();ctx.globalAlpha=ramp(t,7.9,8.24);layers(t);ctx.restore();}
  else layers(t);
 }else if(t<29.92){
  if(t<17.18)layers(t);else fill(ctx,ink);
  ctx.save();ctx.globalAlpha=ramp(t,16.55,17.18);
  const rendered=depthScene(t);
  if(!rendered){
   if(t<26.35)corridor(t);else fill(ctx,ink);
   if(t>=23.38&&t<29.50)typography(t);
  }
  ctx.restore();
  if(rendered&&t<18.5){
   glow(ctx,W*.50,H*.50,Math.max(W,H)*.72,`rgba(115,253,182,${.28*ramp(t,16.55,17.02)*(1-ramp(t,17.3,18.5))})`);
  }
 }else fill(ctx,ink);
 if(t>15.65&&t<16.67)fill(ctx,`rgba(206,255,225,${.71*ramp(t,15.65,15.91)*(1-ramp(t,16.06,16.67))})`);
 cv.style.opacity=1-ramp(t,29.50,29.92);
}
function syncMedia(t,force=false){
 if(!force&&Math.abs(t-lastSeek)<2.5)return;
 if(t<7.9)return;
 for(const [i,v] of films.entries()){
  if(v.readyState<1||!Number.isFinite(v.duration))continue;
  const want=Math.max(0,(t-8+i*1.3)%v.duration);
  const delta=Math.abs(v.currentTime-want);
  if(force||delta>.6)v.currentTime=want;
 }
 lastSeek=t;
}
function draw(now){
 if(!active||stopped)return;
 const t=Math.min(Math.max(0,(now-started)/1000),duration);
 try{syncMedia(t);paint(t);}catch(e){console.warn('Intro skipped because rendering failed.',e);finish(false);return;}
 if(t>=duration)finish(false,true);else raf=requestAnimationFrame(draw);
}
function beginFilms(){films.forEach(v=>v.play().catch(()=>{}));}

 function draw(now){
  if(!active||stopped)return;
  const t=Math.min(Math.max(0,(now-started)/1000),duration);
  try{syncMedia(t);paint(t);}catch{finish({});return;}
  if(t>=duration)finish({completed:true,leave:true});else raf=requestAnimationFrame(draw);
 }
 const clock=()=>stopped?held:Math.min(Math.max(0,(performance.now()-started)/1000),duration);
 function jumpToTitle(){
  if(!active||clock()>=titleAt)return false;
  if(stopped){held=titleAt;paint(titleAt);}else started=performance.now()-titleAt*1000;
  lastSeek=-10;
  // A short dark veil hides the cut from wherever the film was (CinematicIntro.css .is-jumping).
  hero.classList.remove('is-jumping');void hero.offsetWidth;hero.classList.add('is-jumping');
  quietUntil=performance.now()+900;
  return true;
 }
 function beginFilms(){films.forEach(v=>v.play().catch(()=>{}));}
 function dispose(){
  if(!active)return;
  active=false;cancelAnimationFrame(raf);events.abort();
  films.forEach(v=>{v.pause();v.removeAttribute('src');v.load();});
  depthRenderer?.dispose?.();
 }
 function finish(result){
  if(!active)return;
  dispose();onDone(result);
 }
 function scrollPast(distance){
  if(!active||distance<=0)return;
  const n=performance.now();
  if(n<quietUntil){quietUntil=Math.max(quietUntil,n+220);return;}
  if(jumpToTitle())return;
  if(clock()<litAt){quietUntil=n+200;return;}
  finish({leave:true});
 }
 if(reduced.matches||!ctx){finish({});return dispose;}
 resize();
 addEventListener('resize',()=>{resize();if(active&&stopped)paint(held);},{signal});
 skip.addEventListener('click',()=>{
  if(!jumpToTitle()){finish({focus:true,leave:true});return;}
  // The button fades out on the title card: keep keyboard focus inside the intro.
  hero.tabIndex=-1;hero.focus({preventScroll:true});
 },{signal});
 addEventListener('keydown',e=>{
  if(!active)return;
  if(e.key==='Escape'){e.preventDefault();finish({focus:true,leave:true});return;}
  if(e.target?.closest?.('a,button,input,select,textarea'))return;
  if(['ArrowDown','PageDown','End',' '].includes(e.key)){
   e.preventDefault();scrollPast(e.key==='ArrowDown'?72:innerHeight);
  }
 },{signal});
 addEventListener('wheel',e=>{
  if(active&&!e.ctrlKey&&e.deltaY>0)scrollPast(e.deltaY*(e.deltaMode===1?18:e.deltaMode===2?innerHeight:1));
 },{passive:true,signal});
 addEventListener('touchstart',e=>{inputY=active&&e.touches.length===1?e.touches[0].clientY:null;},{passive:true,signal});
 addEventListener('touchend',e=>{
  if(active&&inputY!==null&&e.changedTouches.length&&inputY-e.changedTouches[0].clientY>45)scrollPast(inputY-e.changedTouches[0].clientY);
  inputY=null;
 },{passive:true,signal});
 reduced.addEventListener('change',e=>{if(e.matches)finish({});},{signal});
 document.addEventListener('visibilitychange',()=>{
  if(!active)return;
  if(document.hidden&&!stopped){stopped=true;held=Math.max(0,(performance.now()-started)/1000);cancelAnimationFrame(raf);films.forEach(v=>v.pause());}
  else if(!document.hidden&&stopped){stopped=false;started=performance.now()-held*1000;beginFilms();raf=requestAnimationFrame(draw);}
 },{signal});
 addEventListener('pagehide',()=>finish({}),{signal});
 try{
  paint(0);document.fonts.load('800 128px "Big Shoulders"').catch(()=>{});
  started=performance.now();
  if(document.hidden)stopped=true;
  else {beginFilms();raf=requestAnimationFrame(draw);}
 }catch{finish({});}
 return dispose;
}
