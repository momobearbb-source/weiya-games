/* First-person coconut scene. The trunk is a continuous perspective mesh. */
window.createCoconutPov = function(art,paint) {
const layer=document.createElement('canvas');
const gl=layer.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:false});
if(!gl) return null;
const mix=(a,b,t)=>a+(b-a)*t;
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const ease=x=>{x=clamp(x,0,1);return x*x*(3-2*x);};
const f=1.60;
const compile=(type,code)=>{const s=gl.createShader(type);gl.shaderSource(s,code);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));return s;};
const pg=gl.createProgram();
gl.attachShader(pg,compile(gl.VERTEX_SHADER,`attribute vec3 pos; attribute vec3 nrm; attribute vec2 uv;
uniform vec3 camera; uniform vec2 tilt; uniform vec2 focal; varying vec2 texCoord; varying vec3 normal;
void main(){vec3 d=pos-camera;float z=d.y*tilt.x-d.z*tilt.y;float y=d.y*tilt.y+d.z*tilt.x;
gl_Position=vec4(d.x*focal.x,y*focal.y,z*1.004-.155,z);texCoord=uv;normal=nrm;}`));
gl.attachShader(pg,compile(gl.FRAGMENT_SHADER,`precision mediump float; varying vec2 texCoord; varying vec3 normal;
uniform sampler2D bark;
void main(){vec3 n=normalize(normal);vec3 base=texture2D(bark,texCoord).rgb;float shade=max(dot(n,normalize(vec3(-.62,.38,.81))),0.0);
float contour=pow(max(0.0,n.z),.45);gl_FragColor=vec4(base*(.55+.52*shade+.15*contour)+vec3(.033,.015,.002)*shade,1.0);}`));
gl.linkProgram(pg); if(!gl.getProgramParameter(pg,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(pg));
gl.useProgram(pg);gl.enable(gl.DEPTH_TEST);
const height=17.6, sides=52, levels=182, points=[], indices=[];
const radius=y=>.44+.42*(1-y/height)**1.42;
const bend=y=>-.17*Math.sin(y/height*Math.PI)+.11*(y/height)**2;
for(let i=0;i<=levels;i++){
 const y=i/levels*height;
 for(let j=0;j<=sides;j++){
  const u=j/sides,a=(u-.5)*Math.PI*2,r=radius(y)*(1+.029*Math.sin(a*5+y*.51)+.022*Math.cos(a*8-y*.86));
  points.push(bend(y)+Math.sin(a)*r,y,Math.cos(a)*r,Math.sin(a),.03,Math.cos(a),u*1.34,1-y/4.05);
  if(i<levels&&j<sides){const k=i*(sides+1)+j;indices.push(k,k+1,k+sides+1,k+1,k+sides+2,k+sides+1);}
 }
}
gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(points),gl.STATIC_DRAW);
for(const [name,size,offset] of [['pos',3,0],['nrm',3,12],['uv',2,24]]) {const at=gl.getAttribLocation(pg,name);gl.enableVertexAttribArray(at);gl.vertexAttribPointer(at,size,gl.FLOAT,false,32,offset);}
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW);
const camLoc=gl.getUniformLocation(pg,'camera'),tiltLoc=gl.getUniformLocation(pg,'tilt'),focLoc=gl.getUniformLocation(pg,'focal');
const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
const fruitNodes=[
 {x:.33,below:.97,z:.76,branch:1,pitch:.06},
 {x:-.27,below:.84,z:.66,branch:-1,pitch:-.13},
 {x:.05,below:1.12,z:.59,branch:1,pitch:.10},
 {x:.26,below:.65,z:.47,branch:1,pitch:.15},
 {x:-.14,below:.62,z:.39,branch:-1,pitch:-.09},
 {x:-.43,below:1.15,z:.40,branch:-1,pitch:-.20},
 {x:.41,below:1.20,z:.36,branch:1,pitch:.16},
 {x:-.15,below:1.34,z:.29,branch:-1,pitch:-.09},
 {x:.06,below:.77,z:.27,branch:1,pitch:.06},
 {x:.51,below:.87,z:.24,branch:1,pitch:.12},
];
const img={bark:art.bark,crown:art.upCrown,grip:art.grip,cup:art.cup,fruit:art.coconut};
function textureCanvas(){
 const size=512, surface=document.createElement('canvas');
 surface.width=surface.height=size;
 const context=surface.getContext('2d',{willReadFrequently:true});
 context.drawImage(img.bark,0,0,size,size);
 const image=context.getImageData(0,0,size,size), pixels=image.data;
 for(const [vertical,limit] of [[true,27],[false,17]]){
  for(let i=0;i<limit;i++){
   const weight=.25*(1+Math.cos(Math.PI*i/limit));
   for(let line=0;line<size;line++){
    const a=(vertical?i*size+line:line*size+i)*4;
    const b=(vertical?(size-i-1)*size+line:line*size+size-i-1)*4;
    for(let k=0;k<3;k++){
     const first=pixels[a+k], second=pixels[b+k];
     pixels[a+k]=Math.round(first+(second-first)*weight);
     pixels[b+k]=Math.round(second+(first-second)*weight);
    }
   }
  }
 }
 context.putImageData(image,0,0);
 return surface;
}
let textureReady=false;
return (ctx,w,h,now,{progress,side,atCrown,fallen,total,tremor,falling})=>{
 if(gl.isContextLost()||Object.values(img).some(image=>!image.naturalWidth)) return null;
 if(!textureReady){
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,textureCanvas());
  gl.generateMipmap(gl.TEXTURE_2D);
  textureReady=true;
 }
 const ratio=Math.min(window.devicePixelRatio||1,1.8);
 const pixelWidth=Math.max(1,Math.round(w*ratio)),pixelHeight=Math.max(1,Math.round(h*ratio));
 if(layer.width!==pixelWidth||layer.height!==pixelHeight){layer.width=pixelWidth;layer.height=pixelHeight;}
 function bitmap(asset,x,y,width,{flip=1,ax=.5,ay=.5,twist=0,arm=false,drift=0}={}){
  paint(ctx,asset,x,y,width,{ax,ay,angle:twist,flip,forearmTo:arm?h+12:undefined,forearmDrift:drift});
 }
 const camY=mix(2.2,15.52,progress),camZ=mix(2.76,2.40,progress);
 const angle=.42+.145*ease((progress-.36)/.42)-.23*ease((progress-.82)/.18);
 const sine=Math.sin(angle),cosine=Math.cos(angle),unit=h*f/2;
 function project(x,y,z){
  const dy=y-camY,dz=z-camZ,d=dy*sine-dz*cosine;
  return {x:w/2+x*unit/d,y:h/2-(dy*cosine+dz*sine)*unit/d,s:unit/d};
 }
 gl.viewport(0,0,layer.width,layer.height);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
 gl.uniform3f(camLoc,0,camY,camZ);gl.uniform2f(tiltLoc,sine,cosine);gl.uniform2f(focLoc,f*h/w,f);
 gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0);
 ctx.drawImage(layer,0,0,w,h);
 const crown=project(bend(height),height,0);
 bitmap(img.crown,crown.x,crown.y,4.54*crown.s,{ay:.62});
 const near=ease((progress-.62)/.38);
 const shaking=atCrown;
 const lastDrop=falling.at(-1);
 const release=lastDrop?now-lastDrop.time:Infinity;
 const reach=shaking?ease((progress-.945)/.055)*ease((release-115)/235):0;
 const nuts=fruitNodes.slice(fallen,total).map(({x,below,z,branch,pitch},offset)=>{
  const i=fallen+offset;
  const branchRoot=project(bend(height)+branch*.12,height-.09,.32);
  const fork=project(bend(height)+branch*.20,height-.19,.49);
  const pivot=project(bend(height)+x*.70,height-below+.33,z-.05);
  const point=project(bend(height)+x,height-below,z);
  const width=point.s*(total>5?.41:.48);
  const swing=tremor*(i===fallen?.19:.037);
  const cos=Math.cos(swing),sin=Math.sin(swing);
  const dx=point.x-pivot.x,dy=point.y-pivot.y;
  const cx=pivot.x+dx*cos-dy*sin,cy=pivot.y+dx*sin+dy*cos,tilt=pitch+swing;
  const stemX=cx+width*(.09*Math.cos(tilt)+.56*Math.sin(tilt));
  const stemY=cy+width*(.09*Math.sin(tilt)-.56*Math.cos(tilt));
  return {index:i,branchRoot,fork,pivot,stemX,stemY,x:cx,y:cy,width,tilt,depth:point.s};
 });
 for(const n of nuts){
  ctx.beginPath();ctx.moveTo(n.branchRoot.x,n.branchRoot.y);
  ctx.quadraticCurveTo(n.fork.x,n.fork.y,n.pivot.x,n.pivot.y);
  ctx.quadraticCurveTo(n.pivot.x,n.pivot.y+4,n.stemX,n.stemY);
  ctx.lineWidth=clamp(n.width*.032,1,4.5);ctx.lineCap='round';ctx.strokeStyle='#62502b';ctx.stroke();
 }
 for(const n of [...nuts].sort((a,b)=>a.depth-b.depth)) bitmap(img.fruit,n.x,n.y,n.width,{twist:n.tilt});
 const selected=nuts[0];
 const released=falling.filter(item=>{
  const t=(now-item.time)/640;
  if(t>=1) return false;
  const {x,y,width,tilt}=item.start?.width ? item.start : {x:crown.x,y:crown.y+h*.11,width:w*.27,tilt:0};
  bitmap(img.fruit,x+(x-w*.5)*t*.21,y+h*1.04*t*t,width,{twist:tilt+t*2.9});
  return true;
 });
 const handWidth=Math.min(w*.27,h*.24);
 function grip(sideSign,targetY){
  let lo=camY-.9,hi=height-1.1,p;
  for(let i=0;i<15;i++){
   const y=(lo+hi)/2, r=radius(y);
   p=project(bend(y)+sideSign*r*.85,y,r*.53);
   if(p.y>h*targetY)lo=y;else hi=y;
  }
  return p;
 }
 const offset=shaking?0:side*.091;
 const left=grip(-1,mix(.79,.68,near)+offset), right=grip(1,mix(.79,.69,near)-offset);
 bitmap(img.grip,left.x,left.y,handWidth,{ax:.78,ay:.21,arm:true,drift:-w*.08,twist:-.09});
 if(shaking&&selected&&reach>.03){
  const x=mix(right.x,selected.x+selected.width*.37,reach);
  const y=mix(right.y,selected.y+selected.width*.075,reach);
  bitmap(img.cup,x,y,handWidth,{ax:.22,ay:.24,arm:true,drift:w*.29,twist:selected.tilt});
 }else bitmap(img.grip,right.x,right.y,handWidth,{ax:.78,ay:.21,flip:-1,arm:true,drift:-w*.08,twist:.095});
 return {released,activeFruit:selected};
};
};
