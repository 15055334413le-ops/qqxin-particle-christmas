import * as T from 'three';
import { particleVertex } from './particle-motion.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const stage = document.querySelector('#stage');
const title = document.querySelector('.title');
const sky = document.querySelector('.sky');
const play = document.querySelector('#play');
const lights=document.querySelector('#lights');
const timeline=document.querySelector('#timeline');
const aurora=document.querySelector('.aurora');
const atmosphere=document.querySelector('.atmosphere');
const blessingLines=[...document.querySelectorAll('.blessing span')];
const music=document.querySelector('#music');
const audio=new Audio('./winter-score.mp3');
audio.preload='metadata';
const ambient=new Audio('./winter-ambient.ogg');
ambient.preload='metadata';
ambient.loop=true;
ambient.volume=.84;

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const duration = 31;
const V = (x,y,z) => new T.Vector3(x,y,z);
const clamp = (x) => Math.max(0,Math.min(1,x));
const smooth = (a,b,x) => {const u=clamp((x-a)/(b-a));return u*u*(3-2*u);};
const lerp = T.MathUtils.lerp;
const tau = Math.PI*2;
let seed=1210;
const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
let renderer;
try {
  renderer = new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
} catch(error) {
  document.querySelector('.error').hidden=false;
  document.querySelector('.dock').hidden=true;
  throw error;
}
renderer.setClearColor(0x000000,0);
renderer.toneMapping=T.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.15;
renderer.domElement.setAttribute('aria-hidden','true');
stage.insertBefore(renderer.domElement,document.querySelector('.shade'));

const scene=new T.Scene();
const pmrem=new T.PMREMGenerator(renderer);
const room=new RoomEnvironment();
const environment=pmrem.fromScene(room,.035,.1,100,{size:128});
scene.environment=environment.texture;
scene.environmentIntensity=.43;
room.dispose();
pmrem.dispose();
scene.fog=new T.FogExp2('#323c66',.017);
const camera=new T.PerspectiveCamera(40,1,.1,180);
scene.add(new T.HemisphereLight('#b6c8f9','#41304e',1.32));
const moon=new T.DirectionalLight('#d5e6ff',3.5);
moon.position.set(-6,11,8);
scene.add(moon);
const rim=new T.DirectionalLight('#b19bff',2.85);
rim.position.set(7,7,-9);
scene.add(rim);

function material(color,metalness=.05,roughness=.43){
  return new T.MeshStandardMaterial({color,metalness,roughness});
}
const gold=material('#efba73',.72,.27);
const plum=material('#70213c',.22,.29);
const purple=material('#8052b5',.19,.33);
const lilac=material('#bda4e7',.38);
const blue=material('#85a9e8',.37);
const satin=material('#ddc7ff',.57,.31);
const interior=material('#352052');
const trim=material('#d49e81',.64,.33);
const ivory=material('#f2e5eb',.03,.78);
const red=material('#97214c',.1,.59);
const leather=material('#472735',.08,.57);
const skin=material('#e1a291',0,.68);
const fur=material('#8c625b',.06,.71);
const dark=material('#2f253c');
const orb=new T.SphereGeometry(1,16,12);
const cube=new RoundedBoxGeometry(1,1,1,3,.05);
function mesh(parent,geo,mat,x,y,z,sx=1,sy=1,sz=1){
  const item=new T.Mesh(geo,mat);
  item.position.set(x,y,z);
  item.scale.set(sx,sy,sz);
  parent.add(item);
  return item;
}
const sphere=(p,m,x,y,z,sx,sy,sz)=>mesh(p,orb,m,x,y,z,sx,sy,sz);
const box=(p,m,x,y,z,sx,sy,sz)=>mesh(p,cube,m,x,y,z,sx,sy,sz);
function tube(p,mat,coords,r,segments=24){
  return mesh(p,new T.TubeGeometry(new T.CatmullRomCurve3(coords.map(q=>V(...q))),segments,r,8,false),mat,0,0,0);
}
function link(p,mat,a,b,width){
  const mid=a.clone().lerp(b,.5);
  const item=mesh(p,new T.CylinderGeometry(width*.72,width, a.distanceTo(b),9),mat,mid.x,mid.y,mid.z);
  item.quaternion.setFromUnitVectors(V(0,1,0),b.clone().sub(a).normalize());
  return item;
}
function group(p,x=0,y=0,z=0){
  const g=new T.Group();
  g.position.set(x,y,z);
  p.add(g);
  return g;
}

function parcel(p,size,mat,ribbon){
  const g=group(p);
  const panel=.075*size;
  box(g,interior,0,panel*.6,0,size*.94,panel,size*.94);
  for(const side of [-1,1]){
    box(g,mat,side*size*.465,size*.44,0,panel,size*.88,size);
    box(g,mat,0,size*.44,side*size*.465,size,panel*11.74,panel);
    box(g,ribbon,side*size*.505,size*.44,0,.011,size*.879,size*.182);
    box(g,ribbon,0,size*.44,side*size*.505,size*.183,size*.879,.011);
    tube(g,ribbon,[[-size*.48,panel,side*size*.496],[0,panel,side*size*.501],[size*.48,panel,side*size*.496]],size*.011,10);
  }
  const lid=group(g,0,size*.88,0);
  box(lid,mat,0,.026,0,size*1.085,size*.16,size*1.085);
  box(lid,interior,0,-size*.051,0,size*.9,size*.045,size*.9);
  for(const side of [-1,1]){
    box(lid,ribbon,0,.027,side*size*.543,size*1.04,size*.019,size*.012);
    box(lid,ribbon,side*size*.543,.027,0,size*.012,size*.019,size*1.04);
  }
  box(lid,ribbon,0,size*.008,0,size*.2,size*.16,size*1.09);
  box(lid,ribbon,0,size*.009,0,size*1.09,size*.16,size*.2);
  for(const side of [-1,1]){
    tube(lid,ribbon,[[0,size*.08,0],[side*size*.26,size*.28,0],[side*size*.35,size*.16,size*.06],[0,size*.095,0]],size*.032);
  }
  return {g,lid};
}

const team=group(scene);
const sleigh=group(team);
const body=new T.Shape();
body.moveTo(-1.27,.34);body.lineTo(.88,.34);
body.bezierCurveTo(1.29,.39,1.52,.7,1.56,1);
body.bezierCurveTo(1.27,.86,1.1,.72,.76,.72);
body.lineTo(-.42,.72);body.bezierCurveTo(-.78,.72,-1,1.18,-1.12,1.34);
body.bezierCurveTo(-1.35,1.39,-1.48,1.12,-1.43,.77);
body.quadraticCurveTo(-1.43,.48,-1.27,.34);
const shell=new T.ExtrudeGeometry(body,{depth:.1,bevelThickness:.045,bevelSize:.052,bevelSegments:3});
shell.rotateY(-Math.PI/2);
for(const side of [-1,1]){
  const x=side*.73;
  mesh(sleigh,shell,plum,x,0,0);
  tube(sleigh,gold,[[x,.17,-1.49],[x,.1,-.94],[x,.1,.7],[x,.18,1.33],[x,.44,1.64],[x,.52,1.54]],.045);
  tube(sleigh,gold,[[x,.46,-1.21],[x,.43,-.84],[x,.43,.74],[x,.55,1.15],[x,.76,1.42]],.027);
  tube(sleigh,gold,[[x,.76,-1.4],[x,1.31,-1.16],[x,.86,-.77],[x,.72,-.42],[x,.72,.66],[x,.84,1.17]],.026);
  for(const z of [-.95,.52])link(sleigh,gold,V(x,.12,z),V(x,.44,z+.09),.042);
  const lineX=x+(side<0?-.147:.051);
  tube(sleigh,trim,[[lineX,.58,-1.28],[lineX,.5,-1.12],[lineX,.5,.68],[lineX,.6,1.15],[lineX,.78,1.36]],.022);
  for(const zCenter of [-.81,-.22,.39]){
    const curls=Array.from({length:26},(_,i)=>{
      const u=i/25,a=u*4.7*Math.PI,r=.15*(1-u);
      return [lineX+side*.011,.59+Math.sin(a)*r*.58,zCenter+Math.cos(a)*r];
    });
    tube(sleigh,gold,curls,.011,32);
  }
  for(let k=0;k<6;k++){
    const z=-.96+k*.34;
    const gem=sphere(sleigh,k%2?purple:gold,x+side*.04,.54,z,.085,.055,.085);
    gem.rotation.x=Math.PI*.25;
  }
}
box(sleigh,plum,0,.45,0,1.45,.22,2.53);
box(sleigh,leather,0,.66,-.11,1.26,.23,.82);
const back=box(sleigh,leather,0,.93,-.5,1.22,.52,.19);
back.rotation.x=-.16;
for(const sign of [-1,1]){
  tube(sleigh,trim,[[sign*.59,.71,-.48],[sign*.59,1.14,-.53],[sign*.48,1.18,-.56]],.028);
  tube(sleigh,gold,[[sign*.62,.87,.36],[sign*.62,1.02,.48],[sign*.61,1.06,.58]],.031);
  const lamp=group(sleigh,sign*.63,.81,.62);
  const glass=new T.MeshStandardMaterial({color:'#ffd6aa',emissive:'#fd8c52',emissiveIntensity:1.15,roughness:.27});
  mesh(lamp,new T.CylinderGeometry(.073,.063,.138,8),glass,0,0,0);
  mesh(lamp,new T.ConeGeometry(.095,.065,8),gold,0,.093,0);
  mesh(lamp,new T.CylinderGeometry(.08,.08,.026,8),gold,0,-.077,0);
}
const fabric=material('#543263',.03,.82);
const fabricSeam=material('#a26d99',.1,.71);
const sack=sphere(sleigh,fabric,.14,.95,-.88,.52,.57,.39);
sack.rotation.x=-.17;
sphere(sleigh,fabric,.14,1.46,-.88,.19,.14,.19);
for(let j=0;j<8;j++){
  const angle=j*tau/8;
  tube(sleigh,fabricSeam,[
    [.14+Math.cos(angle)*.16,1.41,-.88+Math.sin(angle)*.14],
    [.14+Math.cos(angle)*.36,1.25,-.88+Math.sin(angle)*.25],
    [.14+Math.cos(angle)*.48,1.04,-.88+Math.sin(angle)*.35],
    [.14+Math.cos(angle)*.40,.79,-.88+Math.sin(angle)*.29]
  ],.012,16);
}
const cord=mesh(sleigh,new T.TorusGeometry(.165,.02,8,32),gold,.14,1.451,-.88);
cord.rotation.x=Math.PI*.5;
tube(sleigh,gold,[[.28,1.44,-.85],[.38,1.36,-.81],[.34,1.24,-.77]],.018);
for(const side of [-1,1]){
  const x=side*.77;
  tube(sleigh,gold,[[x,.23,-1.44],[x,.13,-1.12],[x,.13,.77],[x,.21,1.38],[x,.43,1.58],[x,.51,1.60]],.015);
  for(let i=0;i<10;i++)sphere(sleigh,trim,x,.675,-1.03+i*.24,.019,.023,.022);
  for(let i=0;i<6;i++){
    const y=.76+i*.057;
    tube(sleigh,fabricSeam,[[side*.49,y,-.393],[side*.25,y+.024,-.392],[0,y,-.386]],.008,12);
  }
  const glow=new T.PointLight('#ffb17a',2.3,2.4,2);
  glow.position.set(side*.67,.85,.66);
  sleigh.add(glow);
}
const escortLight=new T.PointLight('#bbc9ff',3,6,1.8);
escortLight.position.set(1.8,2.8,2.4);
team.add(escortLight);
for(const [x,y,z,size,m] of [[-.37,1.08,-.92,.4,blue],[.27,1.21,-.98,.36,purple],[.03,1.39,-1.03,.28,red]]){
  const pack=parcel(sleigh,size,m,gold).g;pack.position.set(x,y,z);pack.rotation.y=x*2;
}

const riders=[];
const modelLoader=new GLTFLoader();
const driver=group(sleigh,0,1.11,-.22);
function fitModel(model,height){
  const bounds=new T.Box3().setFromObject(model);
  const center=bounds.getCenter(V(0,0,0));
  const scale=height/(bounds.max.y-bounds.min.y);
  model.scale.setScalar(scale);
  model.position.set(-center.x*scale,-center.y*scale,-center.z*scale);
}
function prepareDriver(model){
  fitModel(model,1.76);
  model.traverse(node=>{
    if(!node.isMesh)return;
    const geometry=node.geometry;
    const points=geometry.attributes.position;
    const bounds=geometry.boundingBox??(geometry.computeBoundingBox(),geometry.boundingBox);
    const height=bounds.max.y-bounds.min.y;
    for(let i=0;i<points.count;i++){
      const y=points.getY(i);
      const leg=clamp((bounds.min.y+.47*height-y)/(.47*height));
      points.setY(i,y+leg*height*.28);
      points.setZ(i,points.getZ(i)+leg**.72*height*.24);
    }
    points.needsUpdate=true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  });
  driver.add(model);
}
function prepareReindeer(model){
  fitModel(model,1.79);
  for(const [x,z,phase] of [[.46,2.45,0],[-.45,3.66,1.8]]){
    const mount=group(team,x,.42,z);
    const animal=model.clone(true);
    mount.add(animal);
    const legs=[];
    animal.traverse(node=>{
      if(!node.isMesh)return;
      node.geometry=node.geometry.clone();
      const points=node.geometry.attributes.position;
      const rest=points.array.slice();
      const indices=[];
      for(let i=0;i<points.count;i++){
        const y=rest[i*3+1], z=rest[i*3+2];
        if(y<-.33)indices.push({i,weight:smooth(-.33,-.93,y),front:z>-.12,side:rest[i*3]>0});
      }
      legs.push({points,rest,indices});
    });
    riders.push({mount,legs,phase});
    tube(team,leather,[[Math.sign(x)*.3,1.37,.28],[x*.74,.71,1.5],[x,.57,z+.36]],.014,20);
  }
}
function animateRiders(t){
  driver.rotation.x=.036*Math.sin(t*5);
  for(const {mount,legs,phase} of riders){
    const stride=t*8.7+phase;
    mount.position.y=.43+.095*Math.sin(stride);
    mount.rotation.x=.087*Math.sin(stride-.5);
    for(const {points,rest,indices} of legs){
      for(const {i,weight,front,side} of indices){
        const swing=stride+(front?0:1.9)+(side?.88:0);
        points.setY(i,rest[i*3+1]+weight*(.035+.165*Math.max(0,Math.sin(swing))));
        points.setZ(i,rest[i*3+2]+weight*.23*Math.cos(swing));
      }
      points.needsUpdate=true;
    }
  }
}
function readModel(name){
  const data=window.christmasModels?.[name];
  if(!data)throw new Error('Missing model '+name);
  const bytes=Uint8Array.from(atob(data),char=>char.charCodeAt(0));
  return modelLoader.parseAsync(bytes.buffer,'').then(gltf=>gltf.scene);
}

const dropped=parcel(scene,1.02,purple,satin);
for(const side of [-1,1]){
  for(const x of [-.29,.30]){
    for(const [y,scale] of [[.22,.065],[.44,.096],[.65,.049]]){
      const coords=Array.from({length:17},(_,i)=>{
        const a=i*tau/16,r=i%2?.29:1;
        return [x+Math.cos(a)*scale*r,y+Math.sin(a)*scale*r,side*.519];
      });
      tube(dropped.g,satin,coords,.006,20);
      tube(dropped.g,satin,coords.map(([x,y,z])=>[z,y,x]),.006,20);
    }
  }
}
const giftLight=new T.PointLight('#d5b4ff',0,12,1.65);
scene.add(giftLight);
const center=V(.15,0,.2);

const floorGeo=new T.PlaneGeometry(115,115);
const floorMat=new T.ShaderMaterial({
  transparent:true,depthWrite:false,
  uniforms:{time:{value:0},glow:{value:0},treeGlow:{value:0},lampGlow:{value:0},shipGlow:{value:0},boxShadow:{value:0},boxHalo:{value:0},box:{value:V(0,0,0)},ship:{value:V(0,0,0)}},
  vertexShader:'varying vec3 p; void main(){p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}',
  fragmentShader:`varying vec3 p;uniform vec3 ship,box;uniform float time,glow,treeGlow,lampGlow,shipGlow,boxShadow,boxHalo;
  float hash(vec2 n){return fract(sin(dot(n,vec2(37.12,67.76)))*43758.54);}
  void main(){float r=length(p.xz);float streak=pow(.5+.5*sin(p.z*12.+sin(p.x*2.)*2.),14.);
  float cold=hash(floor(p.xz*12.));float reflected=exp(-length(p.xz*vec2(.38,.22)))*glow;
  vec3 viewDir=normalize(cameraPosition-p);
  float fresnel=pow(1.-abs(viewDir.y),3.1);
  vec2 mirrorAt=p.xz+viewDir.xz*clamp(.7+.62*p.z,0.,6.);
  vec2 treeAt=vec2((mirrorAt.x-.18)*.66,(p.z-1.55)*.24);
  float reflection=exp(-dot(treeAt,treeAt))*treeGlow*(.24+streak*.68);
  vec2 shipAt=(p.xz-ship.xz)*vec2(.51,.27);
  float shipLight=exp(-dot(shipAt,shipAt))*shipGlow;
  float ice=pow(.5+.5*sin(p.z*2.14+p.x*.37+sin(p.x*3.4+time*.5)*.22),3.)*exp(-r*.14);
  float pulse=exp(-length((p.xz-vec2(.15,.2))*vec2(.57,.24)))*lampGlow;
  vec2 boxAt=p.xz-box.xz;
  float contact=exp(-dot(boxAt*vec2(2.31,2.6),boxAt*vec2(2.31,2.6)))*boxShadow;
  float underside=exp(-dot(boxAt*vec2(.53,.88),boxAt*vec2(.53,.88)))*boxHalo;
  float detail=pow(.5+.5*sin(p.z*14.+sin(p.x*9.3)*.25),8.)*underside;
  float sleighShadow=exp(-dot(shipAt,shipAt)*1.35)*shipGlow*.15;
  vec3 c=vec3(.08,.112,.206)+cold*.025+streak*.028*exp(-r*.12);
  c+=vec3(.20,.22,.46)*reflected+vec3(.32,.27,.63)*reflection;
  c+=vec3(.11,.16,.34)*ice*fresnel+vec3(.23,.12,.115)*shipLight+vec3(.37,.25,.54)*pulse;
  c+=vec3(.12,.16,.39)*underside+vec3(.26,.26,.53)*detail;
  c*=1.-contact*.55-sleighShadow;
  gl_FragColor=vec4(c,(.49+fresnel*.19+reflected*.16+reflection*.1+contact*.23)*exp(-r*.039)*(1.-smoothstep(10.,25.,r)));}`
});
const floor=mesh(scene,floorGeo,floorMat,0,-.045,0);
floor.rotation.x=-Math.PI/2;
floor.renderOrder=-2;

const palettes=['#85a9e8','#bda4e7','#b7b9ff','#ffe3ff','#f7f6ff','#243760','#3e5285','#665c9e','#a298cb'].map(c=>new T.Color(c));
const treeUniforms={
  clock:{value:0},growth:{value:0},runner:{value:0},lamp:{value:0},
  viewerAngle:{value:0},mouth:{value:V(0,0,0)},center:{value:center}
};
function particleCloud(data,mode=''){
  const foliageSurface=mode==='foliage';
  const count=data.length;
  const positions=new Float32Array(count*3);
  const colors=new Float32Array(count*3);
  const sizes=new Float32Array(count),alphas=new Float32Array(count);
  for(let i=0;i<count;i++){
    const p=data[i];
    palettes[p.color].toArray(colors,i*3);
    sizes[i]=p.size;
  }
  const geo=new T.BufferGeometry();
  if(mode){
    const branches=new Float32Array(count*4), garland=new Float32Array(count);
    for(let i=0;i<count;i++){
      const p=data[i], offset=i*4;
      branches[offset]=p.y;branches[offset+1]=p.a;branches[offset+2]=p.r;branches[offset+3]=p.delay;
      alphas[i]=p.phase;garland[i]=p.garland?1:0;
    }
    geo.setAttribute('branch',new T.BufferAttribute(branches,4));
    geo.setAttribute('garland',new T.BufferAttribute(garland,1));
  }
  for(const [name,arr,n] of [['position',positions,3],['tint',colors,3],['size',sizes,1],['alpha',alphas,1]]){
    geo.setAttribute(name,new T.BufferAttribute(arr,n));
  }
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    blending:foliageSurface?T.NormalBlending:T.AdditiveBlending,
    defines:{...(mode?{TREE_MOTION:1}:{}),...(foliageSurface?{FOLIAGE:1}:{}),...(mode==='halo'?{HALO:1}:{})},
    uniforms:{pixels:{value:1},...(mode?treeUniforms:{})},
    vertexShader:particleVertex,
    fragmentShader:`varying vec3 c;varying float a;
      void main(){vec2 uv=gl_PointCoord-.5;float r=length(uv);float glow=exp(-r*r*19.)*.35;float core=exp(-r*r*105.);
      if(r>.5||a<.004)discard;
      #ifdef FOLIAGE
        float needle=length(vec2((uv.x+uv.y)*1.0,(uv.y-uv.x)*2.4));
        if(needle>.43)discard;
        gl_FragColor=vec4(pow(c,vec3(.66))*(1.12-needle),a*(1.-smoothstep(.18,.43,needle)));
      #else
        gl_FragColor=vec4(pow(c,vec3(.65)),a*(core+glow)*(1.-smoothstep(.34,.5,r)));
      #endif
      }`
  });
  const points=new T.Points(geo,mat);
  points.frustumCulled=false;
  scene.add(points);
  const p=V(0,0,0);
  function update(write,visible=true){
    points.visible=visible;
    if(!visible)return;
    for(let i=0;i<count;i++){alphas[i]=write(data[i],p,i);p.toArray(positions,i*3);}
    geo.attributes.position.needsUpdate=true;
    geo.attributes.alpha.needsUpdate=true;
  }
  return {update,mat,points};
}

const treeHeight=7.65;
const opening=11.05;
const emissionStart=11.7;
const suctionStart=15.0;
const suctionEnd=17.58;
const compressionStart=17.67;
const orbitStart=18.05;
const burstTime=21.05;
const branchSpreadEnd=26.6;
const revealTime=28.15;
const ease=(a,b,t)=>{
  const x=clamp((t-a)/(b-a));
  return x*x*x*(10+x*(-15+6*x));
};
// Whorled branches, drooping radial tips and offset garland strands
// follow the presentation of christmas-tree-reactbits.
const foliage=Array.from({length:198},(_,i)=>{
  const tier=i%11, y=(tier+.34)/11;
  const angle=(Math.floor(i/11)/18)*tau+tier*.49;
  return {y,angle,r:(1-y)**.85*3.42};
});
function branchPoint(i){
  const b=foliage[i%foliage.length];
  const radial=.11+.89*random()**.53;
  const spray=(random()-.5)*(1.10-.85*radial);
  return {
    y:clamp(b.y+(1-radial)*.065-.029*radial+(random()-.5)*(.025+.037*(1-radial))),
    a:b.angle+spray,
    r:b.r*radial*(1-Math.abs(spray)*.42),
    radial,
    delay:random()*1.25+b.y*1.45,
    phase:random()*tau
  };
}
const needles=particleCloud(Array.from({length:44000},(_,i)=>{
  const p=branchPoint(i);
  return {...p,color:Math.min(8,5+Math.floor(p.radial*3+random()*.88)),
    size:.065+random()*.08};
 }),'foliage');
const tree=particleCloud(Array.from({length:24000},(_,i)=>{
  if(i<19500){
    const p=branchPoint(i);
    const bulb=i%23===0;
    return {...p,color:bulb?4:(i%2), size:bulb?.172:.047+random()**2*.075};
  }
  const y=(i-19500)/4500;
  return {y,garland:true,a:y*tau*6.7+(i%2)*.22+(random()-.5)*.07,
    r:(1-y)**.85*3.52+.055+(random()-.5)*.10,
    delay:random()*1.15+y*1.42,phase:random()*tau,
    color:i%4===0?3:2,size:i%11===0?.226:.108};
}),'tree');
const branchHalo=particleCloud(Array.from({length:340},(_,i)=>{
  const p=branchPoint(i);
  return {...p,color:i%3?1:0,size:.32+random()*.41};
}),'halo');
const baubles=Array.from({length:72},(_,i)=>{
  const b=foliage[(i*17)%foliage.length];
  const r=b.r*(.84+random()*.12);
  const m=material(i%3===0?'#dfc2f3':i%3===1?'#859de4':'#dca49b',.58,.21);
  m.emissive.set(i%2?'#9c75d7':'#465bb5');m.emissiveIntensity=.45;
  const g=group(scene);
  const d=.043+random()*.075;
  sphere(g,m,0,0,0,d,d,d);
  mesh(g,new T.CylinderGeometry(d*.31,d*.38,d*.28,10),gold,0,d,0);
  return {g,a:b.angle+.21,r,y:.78+b.y*(treeHeight-.85)};
});
const fragments=particleCloud(Array.from({length:1800},()=>{
  const a=random()*tau;
  return {a,velocity:.2+random()*4.7,lift:(random()-.17)*3.9,
    phase:random()*tau,size:.045+random()**2*.2,color:random()>.55?1:2};
}));
const touchStars=particleCloud(Array.from({length:90},()=>{
  const angle=random()*tau, y=random()*2-1;
  const radial=Math.sqrt(1-y*y);
  return {x:Math.cos(angle)*radial,z:Math.sin(angle)*radial,y,
    speed:.35+random()*1.45,size:.09+random()*.17,color:random()>.6?4:1};
}));
const snow=particleCloud(Array.from({length:1000},()=>({
  x:(random()-.5)*44,z:(random()-.5)*45,y:random()*19,phase:random()*tau,
  size:.045+random()**2*.19,color:4
})));
const dust=particleCloud(Array.from({length:260},()=>({
  a:random()*tau,vel:.7+random()*4,lift:.4+random()*4,size:.055+random()*.12,color:random()>.6?1:4
})));
const lightRunner=particleCloud(Array.from({length:84},(_,i)=>({
  lag:i*.003,size:.13+.64*(1-i/84)**2,color:i%4?4:1
})));
const hoofOffsets=[
  [-.99,-.38,3.87],[-.78,-.4,3.15],[.63,-.37,2.9],[.66,-.41,2.21],
  [-.7,.065,1.17],[.7,.065,-.92]
];
const hoofSparks=particleCloud(Array.from({length:850},(_,i)=>({
  foot:i%hoofOffsets.length,age:random()*1.19,phase:random()*tau,
  spread:.15+random()*.71,size:.029+random()**2*.186,color:random()<.19?1:4
})));
const wake=particleCloud(Array.from({length:260},()=>({
  lag:random()*1.8,phase:random()*tau,size:.028+random()*.12,color:Math.floor(random()*5)
})));

const starShape=new T.Shape();
for(let i=0;i<8;i++){
  const a=Math.PI/2+i*Math.PI/4,r=i%2?.12:.44;
  const x=Math.cos(a)*r,y=Math.sin(a)*r;
  if(i===0)starShape.moveTo(x,y);else starShape.lineTo(x,y);
}
const starMaterial=new T.MeshStandardMaterial({
  color:'#fff0d9',emissive:'#ffc6ef',emissiveIntensity:1.3,metalness:.38,roughness:.23
});
const star=mesh(scene,new T.ExtrudeGeometry(starShape,{depth:.095,bevelSize:.058,bevelThickness:.052,bevelSegments:3}),starMaterial,center.x,treeHeight,center.z);
const starLight=new T.PointLight('#e8c5ff',0,6.5,1.78);
starLight.position.set(center.x,treeHeight-.19,center.z);
scene.add(starLight);
function flareTexture(){
  const image=document.createElement('canvas');
  image.width=image.height=128;
  const context=image.getContext('2d');
  const glow=context.createRadialGradient(64,64,0,64,64,64);
  glow.addColorStop(0,'rgba(255,244,255,.97)');
  glow.addColorStop(.13,'rgba(238,210,255,.64)');
  glow.addColorStop(.32,'rgba(168,142,240,.31)');
  glow.addColorStop(1,'rgba(140,154,250,0)');
  context.fillStyle=glow;
  context.fillRect(0,0,128,128);
  for(const angle of [0,Math.PI/2,Math.PI*.25,Math.PI*.75]){
    context.save();
    context.translate(64,64);context.rotate(angle);
    const ray=context.createLinearGradient(-62,0,62,0);
    ray.addColorStop(0,'rgba(193,174,255,0)');
    ray.addColorStop(.46,'rgba(222,201,255,.22)');
    ray.addColorStop(.5,'rgba(255,251,255,.95)');
    ray.addColorStop(.54,'rgba(222,201,255,.22)');
    ray.addColorStop(1,'rgba(193,174,255,0)');
    context.fillStyle=ray;
    context.beginPath();context.moveTo(-61,0);context.lineTo(0,-1.6);
    context.lineTo(61,0);context.lineTo(0,1.6);context.closePath();context.fill();
    context.restore();
  }
  return new T.CanvasTexture(image);
}
const glowMap=flareTexture();
const boxFlare=new T.Sprite(new T.SpriteMaterial({
  color:'#b9a1ff',map:glowMap,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false
}));
scene.add(boxFlare);
const starFlare=new T.Sprite(new T.SpriteMaterial({
  map:glowMap,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false
}));
starFlare.position.copy(star.position).add(V(0,0,.065));
scene.add(starFlare);
const shadowTexture=new T.CanvasTexture((()=>{
  const c=document.createElement('canvas');c.width=c.height=128;
  const ctx=c.getContext('2d'), gradient=ctx.createRadialGradient(64,64,5,64,64,60);
  gradient.addColorStop(0,'rgba(4,3,19,.96)');
  gradient.addColorStop(.4,'rgba(4,3,19,.64)');
  gradient.addColorStop(1,'rgba(4,3,19,0)');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128);
  return c;
})());
const shadow=mesh(scene,new T.PlaneGeometry(2.6,2.25),new T.MeshBasicMaterial({
  map:shadowTexture,transparent:true,depthWrite:false
}),0,.009,0);
shadow.rotation.x=-Math.PI/2;
shadow.renderOrder=1;
const ring=mesh(scene,new T.TorusGeometry(1,.011,7,88),new T.MeshBasicMaterial({
  color:'#bda4e7',transparent:true,depthWrite:false,blending:T.AdditiveBlending
}),center.x,.016,center.z);
ring.rotation.x=-Math.PI*.5;
const glimmer=particleCloud(Array.from({length:12},(_,i)=>({size:.58+i*.15,color: i%2?1:4})));

const flightEnd=4.45;
const arcEnd=8.6;
const flight=new T.CubicBezierCurve3(V(.05,8.2,-54),V(-.3,7,-26),V(3.45,5.05,2.4),V(3.42,4.9,5.6));
const departure=new T.CubicBezierCurve3(flight.v3,V(3.38,4.71,9.65),V(-5.4,4.29,9.92),V(-18,6.25,6.85));
const landingTime=10.25;
const dropTime=7.10;
function flightPosition(t){
  if(t<=flightEnd){
    const u=clamp(t/flightEnd);
    return flight.getPoint(u*u*(1.55-.55*u));
  }
  const u=clamp((t-flightEnd)/(arcEnd-flightEnd));
  return departure.getPoint(u+.06*u*(1-u));
}
function dropOrigin(){
  const p=flightPosition(dropTime);
  const v=flightPosition(dropTime+.01).sub(flightPosition(dropTime-.01)).normalize();
  return p.addScaledVector(v,-1.07).add(V(0,1.18,0));
}
const origin=dropOrigin();
const narrow=()=>innerWidth<=660;

const openingLens=new T.CubicBezierCurve3(V(2.45,2.13,4.25),V(4.7,2.65,7.0),V(2.5,6.75,10.4),V(-2.7,7.2,11.8));
const compressionLens=new T.CubicBezierCurve3(openingLens.v3,V(-5.85,5.6,11.4),V(-6.7,4.75,8.7),V(-6.35,4.15,9.4));
const revealLens=new T.CubicBezierCurve3(compressionLens.v3,V(-8.1,5.8,10.6),V(-6.2,6.7,15.6),V(1.02,5.83,16.8));

function flightYaw(t){
  const direction=flightPosition(t+.012).sub(flightPosition(t-.012));
  return Math.atan2(direction.x,direction.z);
}
function cameraShot(t,gift,ship){
  const arrive=ease(0,flightEnd,t);
  const bank=ease(4.25,7.1,t);
  const panGift=ease(dropTime,8.23,t);
  const touch=ease(8.1,landingTime,t);
  const position=V(lerp(0,3.8,arrive)-2.05*bank,lerp(5.65,5.28,arrive),lerp(19.7,14.6,arrive)+bank*2.6);
  const chase=gift.clone().add(V(lerp(4.15,2.72,touch),lerp(3.5,1.56,touch),lerp(6.9,3.85,touch)));
  position.lerp(chase,panGift);
  const aim=V(ship.x*.88-2.48*bank,ship.y+.34,ship.z+1.25);
  aim.lerp(gift.clone().add(V(0,.48,0)),panGift);

  const rise=ease(10.4,15.38,t);
  const coiling=ease(15.38,burstTime,t);
  const reveal=ease(burstTime,29.4,t);
  const wide=narrow()?1.23:1;
  const staged=t<=15.38?openingLens.getPoint(rise):
    t<=burstTime?compressionLens.getPoint(coiling):revealLens.getPoint(reveal);
  staged.x*=wide;
  staged.z*=wide;
  const blend=ease(10.45,11.62,t);
  position.lerp(staged,blend);
  const aimY=1.1+2.91*rise-1.57*ease(15.1,17.8,t)+ .67*ease(orbitStart,burstTime,t)+.99*ease(burstTime,26.1,t);
  aim.lerp(V(narrow()?0:-2.65*ease(26,30,t),aimY+(narrow()?.42:0)*reveal,.2),blend);

  camera.position.copy(position);
  camera.fov=lerp(narrow()?59:43,narrow()?49:39,reveal)-4*Math.sin(Math.PI*panGift);
  camera.updateProjectionMatrix();
  camera.lookAt(aim);
  camera.rotateZ(.07*Math.sin(Math.PI*bank)-.055*Math.sin(Math.PI*rise)+.046*Math.sin(Math.PI*coiling));
  sky.style.backgroundPosition=(50+position.x*.8)+'% '+(47+(position.y-4)*.6)+'%';
  aurora.style.setProperty('--drift',(Math.sin(t*.28)*7+position.x*.4)+'%');
  aurora.style.setProperty('--sway',(Math.sin(t*.23+1)*8)+'deg');
  aurora.style.setProperty('--haze',(.46+Math.sin(t*.2+1)*.13).toFixed(3));
}

function render(t){
  const ship=flightPosition(t);
  team.visible=t<arcEnd;
  team.position.copy(ship);
  team.rotation.set(-.035*Math.cos(t*2),flightYaw(t),-.34*Math.sin(Math.PI*smooth(4.18,8.4,t)),'YXZ');
  team.position.y+=Math.sin(t*3)*.08;
  if(team.visible)animateRiders(t);
  const fall=clamp((t-dropTime)/(landingTime-dropTime));
  const dt=t-landingTime;
  const bounced=dt>0&&dt<.66?.32*Math.abs(Math.sin(dt/.66*tau))*(1-dt/.66):0;
  const hovering=ease(opening,13.93,t);
  const tension=ease(compressionStart,burstTime,t);
  const lift=hovering*(1.08+.075*Math.sin((t-opening)*2.9));
  const tremor=hovering*(.018+.048*tension);
  dropped.g.visible=t>=dropTime&&t<burstTime;
  dropped.g.position.copy(origin).lerp(center,fall);
  dropped.g.position.y=lerp(origin.y,0,fall**1.63)+bounced+lift;
  dropped.g.position.x+=Math.sin(t*23)*tremor;
  dropped.g.position.z+=Math.cos(t*19)*tremor*.7;
  dropped.g.scale.set(1-.42*tension,1-.64*tension,1-.42*tension);
  const tumble=Math.sin(fall*Math.PI);
  dropped.g.rotation.set(tumble*.67*Math.sin(fall*8)+Math.sin(t*20)*tremor,
    fall*4.55+.18+hovering*.25*Math.sin(t*1.8),tumble*.66*Math.cos(fall*6.7)+Math.cos(t*22)*tremor);
  const lidOpen=ease(opening,opening+.73,t)*(1-ease(suctionEnd,compressionStart+.42,t));
  dropped.lid.position.set(-.35*lidOpen,.895+.75*lidOpen,.28*lidOpen);
  dropped.lid.rotation.set(-.76*lidOpen,0,.48*lidOpen);
  const burstAge=t-burstTime;
  const flash=burstAge>=0?Math.exp(-burstAge*5.6):0;
  const charge=ease(orbitStart,burstTime,t);
  const gathering=ease(suctionStart+.16,16.9,t)*(1-ease(17.36,17.65,t));
  const mouth=dropped.g.position.clone().add(V(0,.88*dropped.g.scale.y,0));
  giftLight.position.copy(mouth);
  giftLight.intensity=lidOpen*(5+gathering*7.8)+charge*(t<burstTime?10:3)+flash*31;
  giftLight.color.set(t<burstTime?'#c8adff':'#e8c4ff');
  boxFlare.position.copy(mouth);
  boxFlare.visible=lidOpen>.01||flash>.015;
  boxFlare.material.opacity=.13*lidOpen+.46*gathering+.47*flash;
  boxFlare.scale.setScalar(.86+gathering*.78+flash*3.8);
  atmosphere.style.setProperty('--blast',(.37*flash+.115*gathering).toFixed(3));
  atmosphere.style.setProperty('--stage-glow',(ease(burstTime+1.9,branchSpreadEnd,t)*.38).toFixed(3));
  floorMat.uniforms.time.value=t;
  floorMat.uniforms.glow.value=Math.min(1,lidOpen*.58+charge*.49+flash*.36);
  floorMat.uniforms.treeGlow.value=ease(burstTime+1.4,branchSpreadEnd,t)*.84;
  floorMat.uniforms.box.value.copy(dropped.g.position);
  floorMat.uniforms.boxShadow.value=dropped.g.visible?(1-ease(.02,.8,dropped.g.position.y))*.78:0;
  floorMat.uniforms.boxHalo.value=.18*lidOpen+.46*gathering+.58*flash+.17*charge*(1-ease(burstTime,burstTime+2,t));
  floorMat.uniforms.ship.value.copy(ship);
  floorMat.uniforms.shipGlow.value=(1-ease(7.3,arcEnd,t))*ease(2.7,4.4,t)*.68;
  moon.intensity=3.1+.69*ease(2.8,4.82,t)-.35*ease(8.9,10.2,t);
  rim.intensity=2.65+.46*Math.sin(t*.55)+flash*.55;
  cameraShot(t,dropped.g.position,ship);
  shadow.visible=dropped.g.visible;
  shadow.position.x=dropped.g.position.x;
  shadow.position.z=dropped.g.position.z;
  shadow.material.opacity=.83*Math.exp(-dropped.g.position.y*.56);
  shadow.scale.setScalar((1+dropped.g.position.y*.15)*(1-tension*.38));
  const jewellery=ease(24.6,27.25,t);
  for(const {g,a,r,y} of baubles){
    g.visible=jewellery>.005;
    g.scale.setScalar(jewellery);
    g.position.set(Math.cos(a+t*.095+viewerAngle)*r+center.x,y,Math.sin(a+t*.095+viewerAngle)*r+center.z);
  }

  const growth=ease(burstTime+.6,branchSpreadEnd,t);
  const lampTime=t-lightReplay+26.12;
  const runnerProgress=ease(26.12,28.76,lampTime);
  const runnerEnvelope=ease(26.12,26.40,lampTime)*(1-ease(28.61,28.97,lampTime));
  floorMat.uniforms.lampGlow.value=runnerEnvelope*(.09+.22*runnerProgress)+flash*.8;
  treeUniforms.clock.value=t;
  treeUniforms.growth.value=growth;
  treeUniforms.runner.value=runnerProgress;
  treeUniforms.lamp.value=runnerEnvelope;
  treeUniforms.viewerAngle.value=viewerAngle;
  treeUniforms.mouth.value.copy(mouth);
  const emitting=t>=emissionStart;
  tree.points.visible=emitting;
  branchHalo.points.visible=emitting;
  needles.points.visible=t>=burstTime+1.05;
  fragments.update((p,out)=>{
    const age=Math.max(0,burstAge), travel=(1-Math.exp(-age*2.45))*p.velocity;
    out.set(center.x+Math.cos(p.a)*travel,Math.max(.025,1.4+travel*p.lift*.63-age*age*.72),center.z+Math.sin(p.a)*travel);
    return burstAge>=0?(.95-.65*ease(0,.36,age))*(1-ease(.32,2.15,age)):0;
  },burstAge>=0&&burstAge<2.15);
  touchStars.update((p,out)=>{
    if(!sparkle){out.set(0,0,0);return 0;}
    const age=t-sparkle.time;
    if(age<0||age>1.25){out.set(0,0,0);return 0;}
    const f=(1-Math.exp(-age*4.5))*p.speed;
    out.set(sparkle.at.x+p.x*f,sparkle.at.y+p.y*f-age*age*.36,sparkle.at.z+p.z*f);
    return .88*(1-ease(.05,1.25,age));
  },Boolean(sparkle&&t>=sparkle.time&&t-sparkle.time<1.25));
  snow.update((p,out)=>{
    out.set(p.x+Math.sin(t*.5+p.phase)*.72,((p.y-t*(.21+p.size*3))%19+19)%19,p.z);
    return .23+p.size;
  });
  ring.visible=dt>=0&&dt<1.25;
  ring.scale.setScalar(.22+Math.max(0,dt)*3.7);
  ring.material.opacity=.82*(1-smooth(0,1.25,dt));
  dust.update((p,out)=>{
    const time=Math.max(0,dt);
    out.set(center.x+Math.cos(p.a)*p.vel*time,Math.max(.05,p.lift*time-time*time*2.6),center.z+Math.sin(p.a)*p.vel*time);
    return dt<0?0:.8*(1-smooth(.08,1.48,dt));
  },dt>=0&&dt<1.48);
  lightRunner.update((p,out)=>{
    const y=clamp(runnerProgress-p.lag);
    const angle=y*tau*6.7+t*.095+.085+viewerAngle;
    const radius=(1-y)**.85*3.52+.07;
    out.set(center.x+Math.cos(angle)*radius,.78+y*(treeHeight-.85),center.z+Math.sin(angle)*radius);
    return runnerEnvelope*(1-p.lag*3.05)*(.42+.38*Math.cos(p.lag*12));
  },runnerEnvelope>.002);
  hoofSparks.update((p,out)=>{
    const born=t-p.age;
    if(born<=0||born>=arcEnd){out.set(0,0,0);return 0;}
    const [x,y,z]=hoofOffsets[p.foot];
    const yaw=flightYaw(born);
    const leftRight=Math.sin(p.phase)*p.age*p.spread;
    const stride=p.foot<4?Math.sin(born*8.7+p.foot*1.33):0;
    const footX=x+leftRight, footZ=z+stride*.19-p.age*.94;
    out.copy(flightPosition(born));
    out.x+=footX*Math.cos(yaw)+footZ*Math.sin(yaw);
    out.z+=-footX*Math.sin(yaw)+footZ*Math.cos(yaw);
    out.y+=y+stride*.15-p.age*.48-p.age*p.age*.38;
    const pulse=p.foot<4?.39+.61*Math.max(0,-stride):.67;
    return pulse*.91*ease(0,.10,born)*(1-ease(.19,1.19,p.age));
  },t<arcEnd+1.19);
  wake.update((p,out)=>{
    const when=t-p.lag;
    const trailFade=1-smooth(.3,1.8,p.lag);
    out.copy(flightPosition(when-.19));
    out.x+=Math.sin(p.phase)*(p.lag*.49+.05);
    out.z-=.65;
    out.y+=Math.cos(p.phase)*p.lag*.44;
    return when<0||when>arcEnd?.0:trailFade*.65;
  },t<arcEnd+1.8);
  const shine=ease(25.25,27.25,t);
  star.visible=shine>.001;
  const twinkle=reduced.matches?.4:Math.pow(.5+.5*Math.sin(t*3.7),3)*(.74+.26*Math.sin(t*1.1));
  const arrival=ease(28.43,28.76,lampTime)*(1-ease(28.76,29.4,lampTime));
  const starPulse=.22+.72*twinkle+arrival*.95;
  star.scale.setScalar(shine);
  starMaterial.emissiveIntensity=.8+starPulse*1.55;
  starLight.intensity=shine*(1.3+3.5*starPulse);
  starFlare.visible=star.visible;
  starFlare.scale.setScalar(shine*(.97+.7*starPulse));
  starFlare.material.opacity=.21+.45*starPulse;
  star.lookAt(camera.position);
  star.rotateY(.3*Math.sin(t*1.65)+viewerAngle*.32);
  glimmer.update((p,out,i)=>{
    out.set(center.x+Math.cos(i*tau/12)*.1,treeHeight+.01,center.z+Math.sin(i*tau/12)*.1);
    return shine*(.07+starPulse*.08+.025*Math.sin(t*3+i));
  },star.visible);
  renderer.render(scene,camera);
  title.classList.toggle('visible',t>=revealTime);
  if(t>=revealTime){
    const phase=((t-revealTime)%6.2)/6.2;
    const pass=clamp(phase/.74);
    title.style.setProperty('--letter-light',(96-91*pass)+'%');
  }
  for(const [i,line] of blessingLines.entries()){
    const start=revealTime+.56+i*.92;
    const visibility=reduced.matches&&t>=duration?1:ease(start,start+1.15,t);
    line.style.opacity=visibility;
    line.style.transform='translateY('+((1-visibility)*7)+'px)';
  }
  timeline.value=Math.min(duration,t);
  timeline.style.setProperty('--played',(clamp(t/duration)*100)+'%');
}

let elapsed=reduced.matches?duration:0;
let paused=false, previous;
let idleStart=0, lastIdleFrame=0;
let introWatched=reduced.matches, lightReplay=26.12;
let soundEnabled=true, awaitingGesture=false, ambientActive=false;
let sparkle;
let manual=false;
let viewerAngle=0;
let drag;
renderer.domElement.addEventListener('pointerdown',event=>{
  if(elapsed<duration||manual||reduced.matches)return;
  drag={x:event.clientX,startX:event.clientX,startY:event.clientY,moved:false};
  renderer.domElement.setPointerCapture(event.pointerId);
});
renderer.domElement.addEventListener('pointermove',event=>{
  if(!drag)return;
  drag.moved ||= Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY)>7;
  if(!drag.moved)return;
  viewerAngle=(viewerAngle+(event.clientX-drag.x)*.007)%tau;
  drag.x=event.clientX;render(currentTime());
});
renderer.domElement.addEventListener('pointerup',event=>{
  if(!drag||drag.moved||elapsed<duration)return;
  const ray=new T.Raycaster();
  ray.setFromCamera({x:event.clientX/innerWidth*2-1,y:1-event.clientY/innerHeight*2},camera);
  const plane=new T.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(V(0,0,0)),center);
  const at=ray.ray.intersectPlane(plane,V(0,0,0));
  if(at) sparkle={at,time:currentTime()};
});
for(const event of ['lostpointercapture','pointerup','pointercancel']){
  renderer.domElement.addEventListener(event,()=>{drag=undefined;});
}
let renderScale=1, slowFrames=0, smoothFrames=0;
function resize(){
  renderer.setPixelRatio(Math.min(devicePixelRatio,innerWidth<700?1.25:1.5)*renderScale);
  renderer.setSize(innerWidth,innerHeight);
  camera.aspect=innerWidth/innerHeight;
  for(const c of [tree,needles,branchHalo,fragments,snow,dust,wake,hoofSparks,lightRunner,touchStars,glimmer])c.mat.uniforms.pixels.value=innerHeight*renderer.getPixelRatio();
  render(elapsed);
}
function sync(){
  play.textContent=elapsed>=duration?'重播':paused?'继续':'暂停';
  timeline.disabled=!introWatched;
  lights.hidden=elapsed<duration||reduced.matches;
  stage.classList.toggle('finished',elapsed>=duration);
}
play.onclick=()=>{
  if(elapsed>=duration){elapsed=0;paused=false;viewerAngle=0;idleStart=0;lightReplay=26.12;sparkle=undefined;ambientActive=false;ambient.currentTime=0;}
  else paused=!paused;
  sync();
  syncAudio();
};
function currentTime(){
  return elapsed>=duration&&idleStart?duration+(performance.now()-idleStart)/1000:elapsed;
}
timeline.addEventListener('input',()=>{
  if(!introWatched)return;
  elapsed=Number(timeline.value);
  if(elapsed<duration){ambientActive=false;ambient.currentTime=0;}
  idleStart=0;
  paused=elapsed<duration;
  lightReplay=26.12;
  sparkle=undefined;
  render(elapsed);
  sync();
  syncAudio();
});
lights.onclick=()=>{if(!idleStart)idleStart=performance.now();lightReplay=currentTime();};
renderer.domElement.tabIndex=0;
renderer.domElement.setAttribute('aria-label','圣诞树场景，片尾可拖动或用方向键旋转');
renderer.domElement.addEventListener('keydown',event=>{
  if(elapsed<duration||reduced.matches||!['ArrowLeft','ArrowRight'].includes(event.key))return;
  event.preventDefault();
  viewerAngle=(viewerAngle+(event.key==='ArrowLeft'?.15:-.15))%tau;
  render(currentTime());
});
function showSoundState(){
  const active=soundEnabled&&!awaitingGesture;
  music.textContent=active?'关闭声音':'开启声音';
  music.setAttribute('aria-pressed',String(active));
}
function syncAudio(){
  if(!soundEnabled||paused){
    audio.pause();
    ambient.pause();
    return;
  }
  const time=currentTime();
  const useAmbient=ambientActive||time>=(audio.duration||36)-.07;
  const track=useAmbient?ambient:audio;
  const other=useAmbient?audio:ambient;
  other.pause();
  if(!useAmbient&&Math.abs(audio.currentTime-time)>.12)audio.currentTime=time;
  track.play().then(()=>{
    if(!soundEnabled||paused){track.pause();return;}
    awaitingGesture=false;
    showSoundState();
  }).catch(error=>{
    if(error.name==='NotAllowedError'){
      awaitingGesture=true;
      showSoundState();
    }
  });
}
audio.addEventListener('ended',()=>{
  ambientActive=true;
  syncAudio();
});
for(const event of ['pointerdown','keydown']){
  addEventListener(event,event=>{
    if(awaitingGesture&&soundEnabled&&event.isTrusted&&!(event.target instanceof Element&&event.target.closest('#music')))syncAudio();
  });
}
music.onclick=()=>{
  if(awaitingGesture){soundEnabled=true;awaitingGesture=false;}
  else soundEnabled=!soundEnabled;
  showSoundState();
  syncAudio();
};
addEventListener('resize',resize);
sync();
window.preview={duration,seek(t){manual=true;elapsed=t;sync();render(t);}};
function frame(now){
  if(!manual&&!paused&&elapsed<duration){
    const before=elapsed;
    elapsed=Math.min(duration,elapsed+Math.min(.1,(now-(previous??now))/1000));
    render(elapsed);
    if(soundEnabled&&!audio.paused&&Math.abs(audio.currentTime-elapsed)>.34)audio.currentTime=elapsed;
    if(before<duration&&elapsed>=duration){introWatched=true;sync();}
  }
  if(!manual&&!reduced.matches&&elapsed>=duration){
    idleStart ||= now;
    if(now-lastIdleFrame>42){render(duration+(now-idleStart)/1000);lastIdleFrame=now;}
  }
  if(!manual&&previous&&document.visibilityState==='visible'){
    const interval=now-previous;
    if(interval>29&&interval<500){
      slowFrames++;
      smoothFrames=0;
    }else if(interval<22){
      smoothFrames++;
      slowFrames=Math.max(0,slowFrames-1);
    }
    if(slowFrames>30&&renderScale>.65){
      renderScale=Math.max(.65,renderScale-.15);slowFrames=0;resize();
    }else if(smoothFrames>250&&renderScale<1){
      renderScale=Math.min(1,renderScale+.1);smoothFrames=0;resize();
    }
  }
  previous=now;
  requestAnimationFrame(frame);
}
Promise.all([readModel('santa'),readModel('reindeer')]).then(([santa,reindeer])=>{
  prepareDriver(santa);
  prepareReindeer(reindeer);
  resize();
  window.preview.ready=true;
  syncAudio();
  requestAnimationFrame(frame);
}).catch(error=>{
  document.querySelector('.error').hidden=false;
  console.error(error);
});
