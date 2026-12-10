import fs from 'node:fs';

const rate=44100;
const ambient=process.argv.includes('--ambient');
const bar=3.85;
const length=Math.round((ambient?bar*9:36)*rate);
const left=new Float32Array(length);
const right=new Float32Array(length);
const tau=2*Math.PI;
let seed=1210;
const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const hz=note=>440*2**((note-69)/12);
const sine=(f,t)=>Math.sin(tau*f*t);

function layer(start,duration,pan,voice){
  const offset=Math.floor(start*rate);
  const end=ambient?Math.floor(duration*rate):Math.min(length-offset,Math.floor(duration*rate));
  const l=Math.sqrt((1-pan)*.5),r=Math.sqrt((1+pan)*.5);
  for(let i=0;i<end;i++){
    const x=voice(i/rate);
    const index=(i+offset)%length;
    left[index]+=x*l;
    right[index]+=x*r;
  }
}

function bell(start,note,volume,pan,decay=.55){
  const f=hz(note);
  layer(start,decay*5,pan,t=>{
    const attack=Math.min(1,t/.007);
    return volume*attack*Math.exp(-t/decay)*(sine(f,t)+.35*Math.exp(-t/.26)*sine(f*2.014,t)+.17*Math.exp(-t/.12)*sine(f*3.84,t));
  });
}

const chords=[[50,57,64,66],[47,54,62,66],[43,55,62,69],[45,57,61,64],[50,57,62,69],[47,54,62,66],[43,55,59,66],[45,57,64,67],[50,57,64,66]];
const melody=[[74,76,81,78],[76,74,69,71],[74,78,76,74],[73,76,81,79],[78,81,86,81],[78,76,74,71],[74,78,83,81],[79,76,73,76],[74,78,81,86]];
for(let i=0;i<chords.length;i++){
  const at=i*bar;
  for(const [j,note] of chords[i].entries()){
    const f=hz(note);
    layer(at,bar+.95,-.45+j*.3,t=>{
      const env=Math.min(1,t/.96)*Math.max(0,Math.min(1,(bar+.95-t)/1.3));
      return .039*env*(sine(f,t)+.42*sine(f*.999,t)+.24*sine(f*2.004,t))*(.84+.16*sine(.27,t));
    });
  }
  for(const [j,note] of melody[i].entries()){
    const when=at+[.26,1.16,2.12,2.94][j];
    bell(when,note,.105,(j%2?1:-1)*.22,.73);
    bell(when+.23,note,.024,(j%2?-1:1)*.59,.47);
  }
}

function wind(start,duration,amount,pan){
  let low=0,slow=0;
  layer(start,duration,pan,t=>{
    low+=.048*((random()*2-1)-low);
    slow+=.006*(low-slow);
    return amount*(low-slow)*Math.sin(Math.PI*t/duration)**2*(.72+.28*sine(5.2,t));
  });
}

if(!ambient){
wind(1.05,6.1,.33,-.19);
wind(3.05,3.77,.81,-.2);
wind(5.17,2.61,.29,-.66);
for(let i=0;i<16;i++){
  const at=2.42+i*.24-i*i*.00135;
  const close=Math.min(1,(at-2.3)/2);
  for(let j=0;j<3;j++)bell(at+j*.022,88+(i+j*3)%10,.011+.037*close,i%2?-.33:.18,.09);
  if(i>2){
    const f=94+random()*47;
    layer(at+.046,.16,i%2?-.28:.16,t=>{
      return close*Math.exp(-t*41)*(.10*sine(f,t)+.07*(random()*2-1));
    });
  }
}

wind(7.08,3.05,.38,.26);
layer(10.25,.73,0,t=>Math.exp(-t*9)*(.31*sine(81-31*t,t)+.14*(random()*2-1)*Math.exp(-t*14)));
layer(10.56,.25,0,t=>.12*sine(73,t)*Math.exp(-t*19));
bell(11.19,86,.11,.21,.27);
for(let i=0;i<20;i++)bell(11.57+i*.148,74+i%13,.038+i*.0018,Math.sin(i*.64)*.56,.18);
wind(14.99,2.52,.56,.05);
for(let i=0;i<23;i++)bell(15.35+i*.085,90-i%16,.022+random()*.028,Math.sin(i*1.7)*.57,.09);
layer(17.57,.91,0,t=>.21*sine(66-24*t,t)*Math.min(1,t/.2)*Math.exp(-t*3.1));
wind(18.02,3.04,.29,-.1);
for(let i=0;i<18;i++)bell(18.22+i*.15,74+i%12,.022+Math.pow(i/18,2)*.042,Math.sin(i)*.62,.16);

layer(21.05,1.44,0,t=>Math.exp(-t*4.2)*(.29*sine(75-39*t,t)+.17*(random()*2-1)*Math.exp(-t*5)));
wind(20.97,1.8,.56,0);
for(let i=0;i<40;i++)bell(21.07+random()*1.8,69+Math.floor(random()*23),.018+random()*.026,random()*1.56-.78,.12+random()*.24);
for(let i=0;i<11;i++)bell(22.95+i*.23,[74,76,78,81,83,86,88,90,93,95,98][i],.072,Math.sin(i*.74)*.47,.42);
for(let i=0;i<21;i++)bell(26.20+i*.118,[74,76,78,81,83,85,86][i%7]+Math.floor(i/7)*7,.037,Math.sin(i*.7)*.52,.18);
bell(28.78,98,.079,0,.65);
}

const pcm=Buffer.alloc(44+length*4);
pcm.write('RIFF',0);pcm.writeUInt32LE(pcm.length-8,4);pcm.write('WAVEfmt ',8);
pcm.writeUInt32LE(16,16);pcm.writeUInt16LE(1,20);pcm.writeUInt16LE(2,22);
pcm.writeUInt32LE(rate,24);pcm.writeUInt32LE(rate*4,28);
pcm.writeUInt16LE(4,32);pcm.writeUInt16LE(16,34);pcm.write('data',36);pcm.writeUInt32LE(length*4,40);
for(let i=0;i<length;i++){
  const fade=ambient?1:Math.min(1,(length-i)/(rate*2.15));
  pcm.writeInt16LE(Math.round(32767*Math.tanh(left[i]*1.45)*fade),44+4*i);
  pcm.writeInt16LE(Math.round(32767*Math.tanh(right[i]*1.45)*fade),46+4*i);
}
fs.writeFileSync(new URL(ambient?'./winter-ambient.wav':'./winter-score.wav',import.meta.url),pcm);
