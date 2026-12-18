import * as T from 'three';
import { particleVertex, particleFragment } from './particle-motion.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const stage = document.querySelector('#stage');
const title = document.querySelector('.title');
const sky = document.querySelector('.sky');
const play = document.querySelector('#play');
const lights = document.querySelector('#lights');
const aurora = document.querySelector('.aurora');
const atmosphere = document.querySelector('.atmosphere');
const blessingLines = [...document.querySelectorAll('.blessing span')];
const giftModal = document.querySelector('#gift-modal');
const giftBadge = document.querySelector('#gift-badge');
const giftTitle = document.querySelector('#gift-title');
const giftBody = document.querySelector('#gift-body');
const giftClose = document.querySelector('#gift-close');
const knockRipple = document.querySelector('#knock-ripple');
const introSeal = document.querySelector('#intro-seal');
const sealCta = document.querySelector('#seal-cta');
let assetsReady = false;
function triggerKnockRipple() {
  if (!knockRipple) return;
  knockRipple.classList.remove('active');
  void knockRipple.offsetWidth;
  knockRipple.classList.add('active');
}

const audio = new Audio('./winter-score.mp3');
audio.preload = 'metadata';
const ambient = new Audio('./winter-ambient.ogg');
ambient.preload = 'metadata';
ambient.loop = true;
ambient.volume = 0.84;

// Web Audio API real-time beat / melody analyser
let audioCtx, audioAnalyser, audioFreqData;
let beatEnergy = 0, melodyEnergy = 0;
function initAudioAnalyser() {
  if (audioCtx) {
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return;
  }
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audioCtx = new Ctx();
    audioAnalyser = audioCtx.createAnalyser();
    audioAnalyser.fftSize = 256;
    audioAnalyser.smoothingTimeConstant = 0.82;
    audioFreqData = new Uint8Array(audioAnalyser.frequencyBinCount);
    const srcScore = audioCtx.createMediaElementSource(audio);
    const srcAmbient = audioCtx.createMediaElementSource(ambient);
    srcScore.connect(audioAnalyser);
    srcAmbient.connect(audioAnalyser);
    audioAnalyser.connect(audioCtx.destination);
  } catch {
    audioCtx = undefined;
    audioAnalyser = undefined;
  }
}
function sampleAudioBeat(t) {
  let targetBeat = 0.08 + 0.06 * Math.sin(t * 2.1);
  let targetMelody = 0.10 + 0.06 * Math.cos(t * 1.6);
  const playing = soundEnabled && !paused && (!audio.paused || !ambient.paused);
  if (playing && audioAnalyser && audioFreqData) {
    audioAnalyser.getByteFrequencyData(audioFreqData);
    let bassSum = 0, midSum = 0;
    for (let i = 1; i <= 10; i++) bassSum += audioFreqData[i];
    for (let i = 12; i <= 44; i++) midSum += audioFreqData[i];
    const bass = clamp((bassSum / (10 * 255) - 0.14) * 2.2);
    const mid = clamp((midSum / (33 * 255) - 0.10) * 2.4);
    targetBeat = bass;
    targetMelody = mid;
  }
  beatEnergy = lerp(beatEnergy, targetBeat, 0.18);
  melodyEnergy = lerp(melodyEnergy, targetMelody, 0.16);
}

// Lightweight Web Audio synthesized winter magic Foley SFX (zero external files)
function playTone(freq, startOffset, dur, vol, type = 'sine', endFreq = null) {
  if (!audioCtx || audioCtx.state !== 'running') return;
  try {
    const now = audioCtx.currentTime + startOffset;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + Math.min(0.02, dur * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  } catch {}
}
function playSealOpenSfx() {
  initAudioAnalyser();
  [523.25, 659.25, 783.99, 987.77, 1174.66].forEach((f, i) => playTone(f, i * 0.065, 0.72, 0.055, 'sine'));
}
function playGlassKnockSfx() {
  initAudioAnalyser();
  // Cute crisp glass/wood tap ("dong!")
  playTone(620, 0, 0.065, 0.12, 'triangle', 260);
  playTone(1480, 0, 0.045, 0.055, 'sine', 920);
}
function playGiftChimeSfx() {
  initAudioAnalyser();
  [783.99, 1046.5, 1318.5, 1567.98].forEach((f, i) => playTone(f, i * 0.055, 0.55, 0.045, 'sine'));
}
function playLanternSfx() {
  initAudioAnalyser();
  playTone(440, 0, 0.45, 0.035, 'sine', 880);
  playTone(659.25, 0.08, 0.52, 0.030, 'sine', 1318.5);
}
function playSnowWaveSfx() {
  initAudioAnalyser();
  [880, 1108.73, 1318.5, 1760].forEach((f, i) => playTone(f, i * 0.08, 0.85, 0.028, 'sine'));
}

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let introOpened = reduced.matches;
if (introOpened && introSeal) introSeal.classList.add('opened');
const duration = 31;
const V = (x, y, z) => new T.Vector3(x, y, z);
const clamp = (x) => Math.max(0, Math.min(1, x));
const smooth = (a, b, x) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); };
const ease = (a, b, t) => { const x = clamp((t - a) / (b - a)); return x * x * x * (10 + x * (-15 + 6 * x)); };
const easeOutBack = (x) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = clamp(x);
  return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
};
const lerp = T.MathUtils.lerp;
const tau = Math.PI * 2;
let seed = 1210;
const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

let renderer;
try {
  renderer = new T.WebGLRenderer({ alpha: false, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
} catch (error) {
  document.querySelector('.error').hidden = false;
  document.querySelector('.dock').hidden = true;
  throw error;
}
renderer.setClearColor(0x090d22, 1);
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.domElement.setAttribute('aria-hidden', 'true');
stage.insertBefore(renderer.domElement, document.querySelector('.shade'));

const scene = new T.Scene();
const pmrem = new T.PMREMGenerator(renderer);
const room = new RoomEnvironment();
const environment = pmrem.fromScene(room, 0.04, 0.1, 100, { size: 128 });
scene.environment = environment.texture;
scene.environmentIntensity = 0.55;
room.dispose();
pmrem.dispose();
scene.fog = new T.FogExp2('#0c1126', 0.0082);

const camera = new T.PerspectiveCamera(40, 1, 0.1, 220);

// Custom Cinematic Depth-of-Field Pass:
// - 28-tap Golden-Angle Vogel disk (zero concentric ringing)
// - Depth-aware foreground bleed rejection (zero ghost halo around reindeer/tree/QQxin)
// - Crisp focal deadzone around hero subject + creamy highlight-weighted background bokeh
class CinematicDOFPass extends Pass {
  constructor(sceneRef, cameraRef) {
    super();
    this.scene = sceneRef;
    this.camera = cameraRef;
    this._depthTarget = new T.WebGLRenderTarget(1, 1, {
      minFilter: T.NearestFilter,
      magFilter: T.NearestFilter,
      type: T.HalfFloatType,
    });
    this._depthMat = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, blending: T.NoBlending });
    this._oldClearColor = new T.Color();
    this.uniforms = {
      tDiffuse: { value: null },
      tDepth: { value: this._depthTarget.texture },
      uResolution: { value: new T.Vector2(1, 1) },
      uNear: { value: cameraRef.near },
      uFar: { value: cameraRef.far },
      uFocus: { value: 16.0 },
      uFocalBand: { value: 5.5 },
      uRange: { value: 26.0 },
      uMaxBlur: { value: 7.5 },
    };
    this._mat = new T.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        #include <packing>
        uniform sampler2D tDiffuse;
        uniform sampler2D tDepth;
        uniform vec2 uResolution;
        uniform float uNear;
        uniform float uFar;
        uniform float uFocus;
        uniform float uFocalBand;
        uniform float uRange;
        uniform float uMaxBlur;
        varying vec2 vUv;

        float readLinearDepth(vec2 coord) {
          float fragCoordZ = unpackRGBAToDepth(texture2D(tDepth, coord));
          float viewZ = perspectiveDepthToViewZ(fragCoordZ, uNear, uFar);
          return -viewZ;
        }

        float computeCoC(float depth) {
          // Smooth background-biased Circle of Confusion with a crisp deadzone around the hero subject
          float distPast = max(0.0, depth - (uFocus + uFocalBand));
          float bgCoc = smoothstep(0.0, uRange, distPast);
          float distFront = max(0.0, (uFocus - uFocalBand * 0.75) - depth);
          float fgCoc = smoothstep(0.0, uFocus * 0.65, distFront) * 0.35;
          return clamp(max(bgCoc, fgCoc), 0.0, 1.0);
        }

        void main() {
          vec4 centerCol = texture2D(tDiffuse, vUv);
          float centerDepth = readLinearDepth(vUv);
          float centerCoc = computeCoC(centerDepth);

          // Fast exit for crisp in-focus foreground pixels (reindeer, sleigh, tree, QQxin, snowman)
          if (centerCoc < 0.02) {
            gl_FragColor = centerCol;
            return;
          }

          vec2 texel = 1.0 / uResolution;
          float radiusPx = centerCoc * uMaxBlur;
          const int TAPS = 28;
          const float GOLDEN_ANGLE = 2.39996323;

          vec3 accum = centerCol.rgb;
          float totalW = 1.0;

          for (int i = 1; i <= TAPS; i++) {
            float fi = float(i);
            float r = sqrt((fi - 0.5) / float(TAPS)) * radiusPx;
            float theta = fi * GOLDEN_ANGLE;
            vec2 offset = vec2(cos(theta), sin(theta)) * r * texel;
            vec2 sampleUv = clamp(vUv + offset, vec2(0.001), vec2(0.999));

            float sDepth = readLinearDepth(sampleUv);
            float sCoc = computeCoC(sDepth);

            // Reject crisp foreground pixels from bleeding out into blurred background!
            float bleedGuard = (sDepth < centerDepth - 1.2) ? smoothstep(0.05, 0.35, sCoc) : 1.0;
            vec3 sCol = texture2D(tDiffuse, sampleUv).rgb;
            float luma = dot(sCol, vec3(0.299, 0.587, 0.114));
            // Subtle highlight-weighted creamy bokeh for warm cabin windows & lamps
            float bokehBoost = 1.0 + smoothstep(0.65, 1.4, luma) * 1.15 * centerCoc;
            float w = bleedGuard * bokehBoost;
            accum += sCol * w;
            totalW += w;
          }

          vec3 blurred = accum / totalW;
          gl_FragColor = vec4(mix(centerCol.rgb, blurred, smoothstep(0.02, 0.14, centerCoc)), centerCol.a);
        }
      `,
    });
    this._fsQuad = new FullScreenQuad(this._mat);
  }

  setSize(w, h) {
    this._depthTarget.setSize(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
    this.uniforms.uResolution.value.set(Math.max(1, w), Math.max(1, h));
  }

  render(rendererRef, writeBuffer, readBuffer) {
    // Render crisp depth map of opaque 3D geometry
    const oldOverride = this.scene.overrideMaterial;
    const oldBg = this.scene.background;
    this.scene.overrideMaterial = this._depthMat;
    this.scene.background = null;
    rendererRef.getClearColor(this._oldClearColor);
    const oldAlpha = rendererRef.getClearAlpha();
    const oldAutoClear = rendererRef.autoClear;
    rendererRef.autoClear = false;
    rendererRef.setClearColor(0xffffff, 1.0);
    rendererRef.setRenderTarget(this._depthTarget);
    rendererRef.clear();
    rendererRef.render(this.scene, this.camera);

    this.scene.overrideMaterial = oldOverride;
    this.scene.background = oldBg;
    rendererRef.setClearColor(this._oldClearColor, oldAlpha);
    rendererRef.autoClear = oldAutoClear;

    this.uniforms.tDiffuse.value = readBuffer.texture;
    if (this.renderToScreen) {
      rendererRef.setRenderTarget(null);
    } else {
      rendererRef.setRenderTarget(writeBuffer);
      if (this.clear) rendererRef.clear();
    }
    this._fsQuad.render(rendererRef);
  }
}

// Post-processing with Custom Cinematic DOF + UnrealBloomPass + OutputPass + Filmic Color Grading
class FilmicGradePass extends Pass {
  constructor() {
    super();
    this.uniforms = {
      tDiffuse: { value: null },
      uTime: { value: 0 },
    };
    this._mat = new T.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vec4 tex = texture2D(tDiffuse, vUv);
          vec3 col = tex.rgb;
          // Filmic S-curve contrast lift (deeper rich midnight shadows, luminous highlights)
          vec3 sCurve = col * col * (3.0 - 2.0 * col);
          col = mix(col, sCurve, 0.24);
          // Cinematic Split-Toning: cool midnight-indigo shadows + warm champagne-gold highlights
          float luma = dot(col, vec3(0.299, 0.587, 0.114));
          vec3 shadowTint = vec3(0.92, 0.96, 1.08);
          vec3 hiTint = vec3(1.05, 1.01, 0.96);
          col *= mix(shadowTint, hiTint, smoothstep(0.18, 0.78, luma));
          // Subtle filmic saturation boost for rich jewelry-like colors
          col = mix(vec3(luma), col, 1.10);
          // Gentle natural cinema-lens vignette drawing eye to the tree, QQxin & snowman
          vec2 uvC = vUv - 0.5;
          float vig = 1.0 - smoothstep(0.36, 0.88, length(uvC * vec2(1.08, 1.16))) * 0.28;
          col *= vig;
          gl_FragColor = vec4(clamp(col, 0.0, 1.0), tex.a);
        }
      `,
    });
    this._fsQuad = new FullScreenQuad(this._mat);
  }
  render(rendererRef, writeBuffer, readBuffer) {
    this.uniforms.tDiffuse.value = readBuffer.texture;
    if (this.renderToScreen) {
      rendererRef.setRenderTarget(null);
    } else {
      rendererRef.setRenderTarget(writeBuffer);
      if (this.clear) rendererRef.clear();
    }
    this._fsQuad.render(rendererRef);
  }
}

let composer;
let dofPass;
let bloomPass;
let gradePass;
function setupComposer(w, h, pr) {
  const rtOptions = { type: T.HalfFloatType, samples: 4 };
  let rt;
  try {
    rt = new T.WebGLRenderTarget(Math.max(1, Math.floor(w * pr)), Math.max(1, Math.floor(h * pr)), rtOptions);
  } catch {
    rt = new T.WebGLRenderTarget(Math.max(1, Math.floor(w * pr)), Math.max(1, Math.floor(h * pr)), { type: T.HalfFloatType });
  }
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  dofPass = new CinematicDOFPass(scene, camera);
  dofPass.setSize(w, h);
  composer.addPass(dofPass);
  bloomPass = new UnrealBloomPass(new T.Vector2(w, h), 0.26, 0.50, 0.84);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
  gradePass = new FilmicGradePass();
  composer.addPass(gradePass);
}
setupComposer(innerWidth, innerHeight, Math.min(devicePixelRatio, 1.5));

// Lighting rig: cool moonlight key, violet-indigo rim, warm golden accent fill
scene.add(new T.HemisphereLight('#bfd2ff', '#312344', 1.25));
const moon = new T.DirectionalLight('#dbe9ff', 3.4);
moon.position.set(-8, 14, 10);
scene.add(moon);
const rim = new T.DirectionalLight('#b49cff', 2.9);
rim.position.set(8, 8, -10);
scene.add(rim);
const warmFill = new T.DirectionalLight('#ffd7a8', 0.72);
warmFill.position.set(4, 3, 9);
scene.add(warmFill);

// 3D Winter Night Sky Dome + Procedural Nebula/Horizon Glow
const skyDomeMat = new T.ShaderMaterial({
  side: T.BackSide,
  depthWrite: false,
  fog: false,
  uniforms: { time: { value: 0 }, glow: { value: 0 } },
  vertexShader: `
    varying vec3 vDir;
    void main() {
      vDir = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    varying vec3 vDir;
    uniform float time;
    uniform float glow;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x),
                 mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
    }
    void main() {
      float h = clamp(vDir.y, -0.2, 1.0);
      vec3 zenith = vec3(0.010, 0.015, 0.048);
      vec3 mid = vec3(0.028, 0.040, 0.105);
      vec3 horizon = vec3(0.072, 0.074, 0.175);
      vec3 col = mix(horizon, mid, smoothstep(-0.04, 0.25, h));
      col = mix(col, zenith, smoothstep(0.20, 0.78, h));

      // Subtle Milky Way diagonal band
      float bandCoord = vDir.x * 0.55 + vDir.y * 0.72 - vDir.z * 0.42;
      float milky = exp(-bandCoord * bandCoord * 12.0) * smoothstep(0.02, 0.35, h);
      float n1 = noise(vDir.xz * 4.5 + vec2(time * 0.015, 0.0));
      float n2 = noise(vDir.xz * 9.0 - vec2(0.0, time * 0.01));
      col += vec3(0.09, 0.08, 0.20) * milky * (0.45 + 0.55 * n1 * n2);

      // Soft moonlit atmospheric bloom in upper-left sky
      vec3 moonDir = normalize(vec3(-0.42, 0.52, -0.74));
      float mGlow = pow(max(0.0, dot(vDir, moonDir)), 9.0);
      col += vec3(0.11, 0.15, 0.28) * mGlow;

      // Wispy high-altitude noctilucent winter clouds drifting softly past the moon
      vec2 cloudUv = vDir.xz / max(0.18, vDir.y + 0.14);
      float cl1 = noise(cloudUv * 1.45 + vec2(time * 0.014, -time * 0.006));
      float cl2 = noise(cloudUv * 3.1 - vec2(time * 0.009, time * 0.011));
      float cloud = smoothstep(0.46, 0.82, cl1 * 0.65 + cl2 * 0.35) * smoothstep(0.04, 0.26, h) * (1.0 - smoothstep(0.45, 0.85, h));
      vec3 cloudCol = mix(vec3(0.14, 0.18, 0.34), vec3(0.48, 0.58, 0.86), mGlow * 1.8 + 0.22);
      col += cloudCol * cloud * 0.42;

      // Horizon winter mist lift
      float mist = exp(-abs(h - 0.01) * 18.0);
      col += vec3(0.08, 0.08, 0.18) * mist * (0.55 + glow * 0.35);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
});
const skyDome = new T.Mesh(new T.SphereGeometry(135, 36, 24), skyDomeMat);
skyDome.renderOrder = -10;
scene.add(skyDome);

// 3D Flowing Silk Aurora Curtains in the northern sky
function createAuroraRibbon(radius, yBase, height, seedOffset, colorA, colorB) {
  const segX = 96;
  const segY = 12;
  const geo = new T.PlaneGeometry(1, 1, segX, segY);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) + 0.5;
    const v = pos.getY(i) + 0.5;
    const angle = (u - 0.5) * Math.PI * 1.12 + seedOffset * 0.22;
    const r = radius + Math.sin(u * Math.PI * 3.0 + seedOffset) * 7.5;
    pos.setXYZ(i, Math.sin(angle) * r, yBase + v * height, -Math.cos(angle) * r);
  }
  geo.computeVertexNormals();
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    fog: false,
    uniforms: {
      time: { value: 0 },
      seed: { value: seedOffset },
      beat: { value: 0 },
      colorA: { value: new T.Color(colorA) },
      colorB: { value: new T.Color(colorB) },
    },
    vertexShader: `
      varying vec2 vUv;
      uniform float time;
      uniform float seed;
      void main() {
        vUv = uv;
        vec3 p = position;
        float wave = sin(uv.x * 11.0 + time * 0.34 + seed) * 2.6 + cos(uv.x * 6.5 - time * 0.22) * 1.8;
        p.x += wave * (0.4 + uv.y * 0.6);
        p.z += cos(uv.x * 8.0 + time * 0.28 + seed) * 2.2;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float time;
      uniform float seed;
      uniform float beat;
      uniform vec3 colorA;
      uniform vec3 colorB;
      void main() {
        float curtain = max(0.0, sin(vUv.x * 26.0 + time * 0.55 + seed) * 0.5 + 0.5);
        float curtain2 = max(0.0, sin(vUv.x * 52.0 - time * 0.42 + seed * 2.0) * 0.5 + 0.5);
        float streak = pow(curtain, 2.2) * 0.65 + pow(curtain2, 3.0) * 0.35;
        float edgeX = smoothstep(0.0, 0.16, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));
        float edgeY = smoothstep(0.0, 0.18, vUv.y) * pow(max(0.0, 1.0 - vUv.y), 1.55);
        float alpha = edgeX * edgeY * (0.22 + 0.42 * streak) * (1.0 + beat * 0.62);
        vec3 col = mix(colorA, colorB, smoothstep(0.06, 0.68, vUv.y) + 0.18 * sin(vUv.x * 9.0 + time * 0.3));
        col *= 1.0 + beat * 0.35;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const m = new T.Mesh(geo, mat);
  m.renderOrder = -8;
  scene.add(m);
  return mat;
}
const auroraMatA = createAuroraRibbon(52, 6.2, 18, 0.15, '#4ed4c8', '#9f7cf5');
const auroraMatB = createAuroraRibbon(66, 9.5, 22, 1.65, '#6da2f5', '#e4a6ff');

// Deep-sky twinkling starfield
const skyStarCount = 2200;
const skyStarPos = new Float32Array(skyStarCount * 3);
const skyStarCol = new Float32Array(skyStarCount * 3);
const skyStarSize = new Float32Array(skyStarCount);
const skyStarPhase = new Float32Array(skyStarCount);
const starColors = ['#eef4ff', '#c9ddff', '#e4d2ff', '#ffe9cf', '#b7d4ff'].map(c => new T.Color(c));
for (let i = 0; i < skyStarCount; i++) {
  const u = random();
  const theta = random() * tau;
  const phi = Math.acos(0.04 + 0.96 * Math.pow(u, 0.75));
  const r = 95 + random() * 28;
  skyStarPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
  skyStarPos[i * 3 + 1] = r * Math.cos(phi);
  skyStarPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  starColors[Math.floor(random() * starColors.length)].toArray(skyStarCol, i * 3);
  skyStarSize[i] = 0.22 + Math.pow(random(), 3.2) * 0.95;
  skyStarPhase[i] = random() * tau;
}
const skyStarGeo = new T.BufferGeometry();
skyStarGeo.setAttribute('position', new T.BufferAttribute(skyStarPos, 3));
skyStarGeo.setAttribute('tint', new T.BufferAttribute(skyStarCol, 3));
skyStarGeo.setAttribute('size', new T.BufferAttribute(skyStarSize, 1));
skyStarGeo.setAttribute('phase', new T.BufferAttribute(skyStarPhase, 1));
const skyStarMat = new T.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: T.AdditiveBlending,
  fog: false,
  uniforms: { time: { value: 0 }, pixels: { value: 1 } },
  vertexShader: `
    attribute vec3 tint;
    attribute float size;
    attribute float phase;
    varying vec3 vCol;
    varying float vAlpha;
    uniform float time;
    uniform float pixels;
    void main() {
      vCol = tint;
      float tw = 0.55 + 0.45 * sin(time * (1.2 + fract(phase) * 2.4) + phase * 6.0);
      vAlpha = 0.42 + 0.58 * pow(tw, 2.0);
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = clamp(size * pixels * 0.18 / max(1.0, -mv.z), 1.3, 10.0);
    }
  `,
  fragmentShader: `
    varying vec3 vCol;
    varying float vAlpha;
    void main() {
      vec2 uv = gl_PointCoord - 0.5;
      float r = length(uv);
      if (r > 0.5) discard;
      float core = exp(-r * r * 42.0);
      float spike = (exp(-abs(uv.x) * 26.0) * exp(-abs(uv.y) * 6.0) + exp(-abs(uv.y) * 26.0) * exp(-abs(uv.x) * 6.0)) * 0.35;
      gl_FragColor = vec4(vCol, vAlpha * (core + spike));
    }
  `,
});
const skyStars = new T.Points(skyStarGeo, skyStarMat);
skyStars.renderOrder = -7;
scene.add(skyStars);

// Subtle shooting stars in the night sky
const meteorGroup = new T.Group();
scene.add(meteorGroup);
const meteors = Array.from({ length: 2 }, (_, idx) => {
  const mat = new T.MeshBasicMaterial({ color: '#eef4ff', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false });
  const m = new T.Mesh(new T.CylinderGeometry(0.015, 0.085, 5.2, 6), mat);
  m.rotation.z = Math.PI * 0.34;
  meteorGroup.add(m);
  return { mesh: m, mat, period: 11.5 + idx * 5.7, offset: 3.4 + idx * 6.2, startX: idx ? -38 : 34, startY: 32 + idx * 7, startZ: -64 - idx * 14 };
});

// ============================================================
// 0.5. LUMINOUS FULL MOON, SNOWY ALPINE MOUNTAINS, PINE FOREST & VILLAGE
// ============================================================
const moonGroup = new T.Group();
moonGroup.position.set(-34, 24, -84);
scene.add(moonGroup);
const moonMat = new T.ShaderMaterial({
  fog: false,
  vertexShader: `
    varying vec3 vNorm;
    varying vec3 vPos;
    void main() {
      vNorm = normalize(normalMatrix * normal);
      vPos = position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    varying vec3 vNorm;
    varying vec3 vPos;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x),
                 mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
    }
    void main() {
      float n = noise(vPos.xy * 0.55) * 0.65 + noise(vPos.xy * 1.35 + 4.2) * 0.35;
      float maria = smoothstep(0.32, 0.78, n);
      vec3 base = mix(vec3(0.76, 0.82, 0.96), vec3(0.98, 0.96, 1.0), maria);
      float rim = pow(max(0.0, 1.0 - abs(vNorm.z)), 2.2);
      gl_FragColor = vec4(base + vec3(0.18, 0.22, 0.35) * rim, 1.0);
    }
  `,
});
const moonDisc = new T.Mesh(new T.SphereGeometry(3.4, 28, 20), moonMat);
moonGroup.add(moonDisc);
const moonHaloTex = new T.CanvasTexture((() => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 64);
  g.addColorStop(0, 'rgba(225,238,255,0.58)');
  g.addColorStop(0.28, 'rgba(170,196,255,0.22)');
  g.addColorStop(0.62, 'rgba(130,152,240,0.06)');
  g.addColorStop(1, 'rgba(120,140,240,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return c;
})());
const moonHalo = new T.Sprite(new T.SpriteMaterial({ map: moonHaloTex, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
moonHalo.scale.setScalar(26);
moonGroup.add(moonHalo);

// Volumetric Moonlight God-Rays sloping softly from the full moon across the winter forest & frozen lake
const moonBeamMat = new T.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  side: T.DoubleSide,
  blending: T.AdditiveBlending,
  fog: false,
  uniforms: { time: { value: 0 } },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    varying vec2 vUv;
    uniform float time;
    void main() {
      float across = sin(vUv.x * 3.14159265);
      float softShaft = pow(max(0.0, across), 2.4);
      float along = smoothstep(0.0, 0.22, vUv.y) * pow(max(0.0, 1.0 - vUv.y), 1.6);
      float shimmer = 0.78 + 0.22 * sin(vUv.x * 9.0 + time * 0.25 + vUv.y * 3.0);
      vec3 col = mix(vec3(0.46, 0.62, 0.96), vec3(0.76, 0.72, 1.0), vUv.y);
      gl_FragColor = vec4(col, softShaft * along * shimmer * 0.085);
    }
  `,
});
const moonBeams = [
  { x: -16, y: 12.5, z: -28, w: 14, h: 36, rz: -0.52, ry: 0.22 },
  { x: -6, y: 11.5, z: -20, w: 12, h: 32, rz: -0.48, ry: 0.14 },
  { x: -24, y: 13.0, z: -36, w: 16, h: 38, rz: -0.56, ry: 0.30 },
];
for (const b of moonBeams) {
  const m = new T.Mesh(new T.PlaneGeometry(b.w, b.h), moonBeamMat);
  m.position.set(b.x, b.y, b.z);
  m.rotation.set(0, b.ry, b.rz);
  m.renderOrder = -3;
  scene.add(m);
}

// ============================================================
// 0.6. PROCEDURAL HIGH-RES PBR MICRO-TEXTURE SUITE (KNIT, VELVET, WOOD, SNOW, BRUSHED GOLD)
// ============================================================
function makeCanvasTex(size, drawFn, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  drawFn(c.getContext('2d'), size);
  const tex = new T.CanvasTexture(c);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

// 1. Ribbed Knit Sweater Bump Texture (vertical ribs + chevron knit stitches)
const knitBumpTex = makeCanvasTex(256, (ctx, s) => {
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, s, s);
  const cols = 32;
  const colW = s / cols;
  for (let i = 0; i < cols; i++) {
    const x = i * colW;
    const g = ctx.createLinearGradient(x, 0, x + colW, 0);
    g.addColorStop(0, '#444');
    g.addColorStop(0.5, '#e8e8e8');
    g.addColorStop(1, '#444');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, colW, s);
    ctx.strokeStyle = 'rgba(30,30,30,0.32)';
    ctx.lineWidth = 1;
    for (let y = 0; y < s; y += 6) {
      ctx.beginPath();
      ctx.moveTo(x + 1, y);
      ctx.lineTo(x + colW * 0.5, y + 3.5);
      ctx.lineTo(x + colW - 1, y);
      ctx.stroke();
    }
  }
}, 4, 4);

// 2. Micro-Crystalline Snow Bump Texture (soft powder grains + icy sparkle specks)
const snowBumpTex = makeCanvasTex(256, (ctx, s) => {
  const img = ctx.createImageData(s, s);
  let r = 9001;
  for (let i = 0; i < img.data.length; i += 4) {
    r = (Math.imul(r, 1664525) + 1013904223) >>> 0;
    const n = (r >>> 24) & 255;
    const spark = n > 246 ? 255 : Math.floor(110 + n * 0.45);
    img.data[i] = img.data[i + 1] = img.data[i + 2] = spark;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}, 3, 3);

// 3. Timber Wood Grain Bump Texture (alpine logs, chalet walls, pier planks)
const woodBumpTex = makeCanvasTex(256, (ctx, s) => {
  ctx.fillStyle = '#787878';
  ctx.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 2) {
    const v = Math.floor(115 + 48 * Math.sin(y * 0.24 + Math.sin(y * 0.05) * 4) + 22 * Math.cos(y * 0.61));
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, s, 2);
  }
  ctx.strokeStyle = 'rgba(25,25,25,0.45)';
  ctx.lineWidth = 1.5;
  for (let y = 32; y < s; y += 32) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y); ctx.stroke();
  }
}, 2, 2);

// 4. Fine Velvet Micro-Weave Bump Texture (sleigh, gift boxes, pleated skirt, suede boots)
const velvetBumpTex = makeCanvasTex(128, (ctx, s) => {
  const img = ctx.createImageData(s, s);
  let r = 4242;
  for (let i = 0; i < img.data.length; i += 4) {
    r = (Math.imul(r, 1664525) + 1013904223) >>> 0;
    const n = 100 + ((r >>> 24) & 110);
    img.data[i] = img.data[i + 1] = img.data[i + 2] = n;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}, 5, 5);

// 5. Brushed Gold Micro-Grain Texture
const goldBumpTex = makeCanvasTex(128, (ctx, s) => {
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y++) {
    const v = 115 + ((y * 37) % 36);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, s, 1);
  }
}, 3, 3);

// Procedural High-Detail Ridged Multifractal Alpine Mountain Ranges + Snowy Shoreline
function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function valueNoise2(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}
function ridgedFbm(x, y, octaves = 4) {
  let sum = 0, amp = 0.55, freq = 1.0, weight = 1.0;
  for (let o = 0; o < octaves; o++) {
    let n = 1.0 - Math.abs(valueNoise2(x * freq, y * freq) * 2.0 - 1.0);
    n = n * n * weight;
    weight = clamp(n * 1.85);
    sum += n * amp;
    freq *= 2.07;
    amp *= 0.48;
  }
  return sum;
}

function shoreElevation(x, z) {
  const r = Math.hypot(x, z);
  const bank = smooth(15.5, 34.0, r);
  const undulation = (valueNoise2(x * 0.08 + 3.1, z * 0.08 - 1.7) * 1.1 + valueNoise2(x * 0.19, z * 0.19) * 0.35);
  return -0.05 + bank * (0.45 + undulation * 1.25);
}

// Gentle undulating snow-covered lakeshore banks framing the frozen lake
function createSnowyShoreline() {
  const segR = 14, segA = 140;
  const geo = new T.BufferGeometry();
  const verts = [], uvs = [], indices = [];
  for (let ir = 0; ir <= segR; ir++) {
    const v = ir / segR;
    const rad = lerp(14.5, 44.0, v);
    for (let ia = 0; ia <= segA; ia++) {
      const u = ia / segA;
      const ang = u * tau;
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      const camDip = 1.0 - 0.72 * smooth(0.32, 0.92, Math.sin(ang));
      const y = -0.14 + Math.pow(v, 1.35) * (0.45 + valueNoise2(x * 0.09 + 2.4, z * 0.09) * 1.65) * camDip;
      verts.push(x, y, z);
      uvs.push(u, v);
    }
  }
  const stride = segA + 1;
  for (let ir = 0; ir < segR; ir++) {
    for (let ia = 0; ia < segA; ia++) {
      const a = ir * stride + ia, b = a + 1, c = a + stride, d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  geo.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new T.ShaderMaterial({
    transparent: true,
    uniforms: { fogColor: { value: new T.Color('#0c1126') } },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vWorld;
      varying float vRadial;
      void main() {
        vNormal = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vRadial = uv.y;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vNormal;
      varying vec3 vWorld;
      varying float vRadial;
      uniform vec3 fogColor;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        vec3 n = normalize(vNormal);
        vec3 moonDir = normalize(vec3(-0.42, 0.62, -0.66));
        float diff = max(0.0, dot(n, moonDir));
        vec3 shadowSnow = vec3(0.14, 0.19, 0.34);
        vec3 litSnow = vec3(0.56, 0.65, 0.86);
        vec3 col = mix(shadowSnow, litSnow, diff * 0.72 + 0.22);
        // Subtle icy snow sparkle
        vec2 cell = floor(vWorld.xz * 8.0);
        vec2 f = fract(vWorld.xz * 8.0) - 0.5;
        float glit = step(0.94, hash(cell)) * exp(-dot(f, f) * 42.0);
        col += vec3(0.5, 0.6, 0.9) * glit;
        float distFog = smoothstep(26.0, 52.0, length(vWorld.xz));
        col = mix(col, fogColor, distFog * 0.55);
        float edgeAlpha = smoothstep(0.0, 0.18, vRadial) * (1.0 - smoothstep(0.88, 1.0, vRadial));
        gl_FragColor = vec4(col, edgeAlpha * 0.96);
      }
    `,
  });
  const m = new T.Mesh(geo, mat);
  m.renderOrder = -3;
  scene.add(m);
}
createSnowyShoreline();

function createMountainRange(innerR, outerR, maxHeight, segAngle, seedShift, tintLow, tintHigh) {
  const segR = 26;
  const geo = new T.BufferGeometry();
  const verts = [], uvs = [], indices = [];
  for (let ir = 0; ir <= segR; ir++) {
    const v = ir / segR;
    const rad = lerp(innerR, outerR, v);
    const ridgeProfile = Math.sin(v * Math.PI);
    for (let ia = 0; ia <= segAngle; ia++) {
      const u = ia / segAngle;
      const ang = u * tau;
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      const camClear = 1.0 - 0.70 * smooth(0.12, 0.86, Math.sin(ang));
      const nx = x * 0.026 + seedShift;
      const nz = z * 0.026 - seedShift * 0.7;
      const macro = Math.pow(Math.max(0.0, ridgedFbm(nx, nz, 5)), 0.78);
      const shoulder = valueNoise2(x * 0.022 - seedShift, z * 0.022 + seedShift) * 0.38;
      const mid = ridgedFbm(x * 0.075 - seedShift, z * 0.075 + seedShift, 3) * 0.20;
      const detail = valueNoise2(x * 0.16 + seedShift * 2.1, z * 0.16) * 0.10;
      const peak = (macro * 0.62 + shoulder + mid + detail) * maxHeight * Math.pow(Math.max(0, ridgeProfile), 0.84) * camClear;
      const y = -0.55 + peak;
      verts.push(x, y, z);
      uvs.push(u, clamp(peak / maxHeight));
    }
  }
  const stride = segAngle + 1;
  for (let ir = 0; ir < segR; ir++) {
    for (let ia = 0; ia < segAngle; ia++) {
      const a = ir * stride + ia, b = a + 1, c = a + stride, d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  geo.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new T.ShaderMaterial({
    uniforms: {
      tintLow: { value: new T.Color(tintLow) },
      tintHigh: { value: new T.Color(tintHigh) },
      fogColor: { value: new T.Color('#0c1126') },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vWorld;
      varying float vElev;
      void main() {
        vNormal = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vElev = uv.y;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vNormal;
      varying vec3 vWorld;
      varying float vElev;
      uniform vec3 tintLow;
      uniform vec3 tintHigh;
      uniform vec3 fogColor;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x),
                   mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.52;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.08;
          a *= 0.48;
        }
        return v;
      }
      void main() {
        // Procedural multi-octave rock crag normal perturbation for realistic alpine cliffs & glacier gullies
        vec2 uvRock = vWorld.xz * 0.14 + vec2(vWorld.y * 0.11, -vWorld.y * 0.08);
        float hC = fbm(uvRock);
        float hX = fbm(uvRock + vec2(0.08, 0.0));
        float hZ = fbm(uvRock + vec2(0.0, 0.08));
        vec3 n = normalize(vNormal + vec3((hC - hX) * 2.4, 0.0, (hC - hZ) * 2.4));

        float strata = noise(vec2(vWorld.y * 0.72 + hC * 2.2, vWorld.x * 0.09));
        vec3 moonDir = normalize(vec3(-0.42, 0.56, -0.71));
        vec3 rimDir = normalize(vec3(0.45, 0.42, -0.78));
        float diff = max(0.0, dot(n, moonDir));
        float rimLight = pow(max(0.0, dot(n, rimDir)), 2.6);
        float slope = clamp(n.y, 0.0, 1.0);
        // Wind-sculpted snowpack settling in gullies, upper ridges & gentler faces
        float snowLine = smoothstep(0.24, 0.58, vElev * 0.78 + slope * 0.46 + (hC - 0.46) * 0.34);
        vec3 rockDeep = mix(tintLow, tintHigh, diff * 0.50 + strata * 0.35 + hC * 0.25);
        vec3 snowShadow = vec3(0.22, 0.31, 0.56);
        vec3 snowLit = vec3(0.86, 0.92, 1.0);
        vec3 snowCol = mix(snowShadow, snowLit, clamp(diff * 0.85 + 0.18 + (hC - 0.5) * 0.22, 0.0, 1.0));
        vec3 col = mix(rockDeep, snowCol, snowLine);
        // Aurora cyan-violet rim light along icy crests
        col += vec3(0.20, 0.38, 0.62) * rimLight * smoothstep(0.15, 0.85, vElev);
        float dist = length(vWorld.xz);
        float footFog = 1.0 - smoothstep(-0.2, 4.5, vWorld.y);
        float distFog = smoothstep(42.0, 112.0, dist);
        col = mix(col, fogColor, clamp(footFog * 0.56 + distFog * 0.52, 0.0, 0.85));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const m = new T.Mesh(geo, mat);
  m.renderOrder = -5;
  scene.add(m);
  return m;
}
createMountainRange(34, 56, 9.8, 240, 0.6, '#0f1832', '#223460');
createMountainRange(48, 76, 17.2, 280, 2.5, '#0d152d', '#243564');
createMountainRange(68, 108, 24.5, 320, 5.4, '#0a1024', '#1d2b54');

// Soft aerial-perspective winter mist veil hugging the mountain foothills
const mistMat = new T.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  side: T.DoubleSide,
  blending: T.AdditiveBlending,
  uniforms: { time: { value: 0 } },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    varying vec2 vUv;
    uniform float time;
    void main() {
      float wave = 0.5 + 0.5 * sin(vUv.x * 28.0 + time * 0.18) * cos(vUv.x * 13.0 - time * 0.11);
      float vFade = smoothstep(0.0, 0.28, vUv.y) * pow(max(0.0, 1.0 - vUv.y), 2.1);
      vec3 col = mix(vec3(0.20, 0.28, 0.52), vec3(0.32, 0.44, 0.68), wave);
      gl_FragColor = vec4(col, vFade * (0.11 + 0.08 * wave));
    }
  `,
});
const mistRing = new T.Mesh(new T.CylinderGeometry(42, 42, 9.5, 72, 1, true), mistMat);
mistRing.position.y = 3.6;
mistRing.renderOrder = -4;
scene.add(mistRing);

// Sculta-sculpted Snowy Pine Forest, Nordic Winter Chalets & Cast-Iron Street Lamps
const cabinWindowMats = [];
// Dense multi-zone Nordic snowy pine forest (~680 instanced Sculta trees forming lush groves up to the mountain treeline)
const forestConfigs = [];
const cabinClearings = [
  [-16.8, -22.5], [-9.8, -26.8], [-23.5, -15.5],
  [14.2, -24.0], [21.8, -18.0], [7.4, -29.5],
];
function nearCabin(x, z) {
  for (const [cx, cz] of cabinClearings) {
    if (Math.hypot(x - cx, z - cz) < 3.6) return true;
  }
  return false;
}
function tryAddPine(x, z, scaleMin, scaleMax, liftExtra = 0) {
  // Keep central frozen lake, foreground bay & camera corridor completely clear
  if (z > 6.8 && Math.abs(x) < 13.8) return;
  if (z > -2.5 && z < 14.5 && x > -15.5 && x < 14.5) return;
  if (nearCabin(x, z)) return;
  let scale = scaleMin + random() * (scaleMax - scaleMin);
  // Keep trees directly beneath Santa's approach flight corridor shorter so the sleigh flies cleanly above the canopy
  if (z < -12 && Math.abs(x) < 6.5) {
    scale = Math.min(scale, 0.75 + random() * 0.35);
    liftExtra *= 0.45;
  }
  const yBase = shoreElevation(x, z) - 0.10 + liftExtra;
  forestConfigs.push({ x, y: yBase, z, scale, rot: random() * tau });
}

// Zone 1: Lakeshore foreground groves (clustered organic groupings)
for (let i = 0; i < 180; i++) {
  const ang = (i / 180) * tau + (random() - 0.5) * 0.09;
  const dist = 17.4 + random() * 10.5;
  tryAddPine(Math.cos(ang) * dist, Math.sin(ang) * dist, 0.72, 1.48);
}
// Zone 2: Dense mid-ground forest belt framing the entire valley
for (let i = 0; i < 360; i++) {
  const ang = (i / 360) * tau + (random() - 0.5) * 0.06;
  const dist = 25.5 + random() * 17.5;
  tryAddPine(Math.cos(ang) * dist, Math.sin(ang) * dist, 0.85, 1.85);
}
// Zone 3: Distant alpine foothill treeline blending forest seamlessly into the snowy mountains
for (let i = 0; i < 240; i++) {
  const ang = (i / 240) * tau + (random() - 0.5) * 0.05;
  const dist = 40.0 + random() * 14.0;
  const x = Math.cos(ang) * dist;
  const z = Math.sin(ang) * dist;
  if (z > 8) continue;
  const slopeLift = Math.max(0, (dist - 38.0) * 0.16);
  tryAddPine(x, z, 1.05, 2.15, slopeLift);
}

const forestSnowMats = [];
function instantiateScultaGroup(srcScene, configs, allowTilt = false) {
  srcScene.updateMatrixWorld(true);
  const parts = [];
  srcScene.traverse(node => {
    if (!node.isMesh) return;
    const geo = node.geometry.clone();
    geo.applyMatrix4(node.matrixWorld);
    const mat = node.material.clone();
    if (mat.color && (mat.color.r + mat.color.g + mat.color.b) > 1.45) {
      mat.emissive = new T.Color('#1a2a4e');
      mat.emissiveIntensity = 0.12;
      mat.bumpMap = snowBumpTex;
      mat.bumpScale = 0.025;
      forestSnowMats.push(mat);
    }
    parts.push({ geo, mat });
  });
  const count = configs.length;
  if (!count) return;
  const dummy = new T.Object3D();
  for (const { geo, mat } of parts) {
    const im = new T.InstancedMesh(geo, mat, count);
    for (let i = 0; i < count; i++) {
      const c = configs[i];
      dummy.position.set(c.x, c.y, c.z);
      dummy.rotation.set(allowTilt ? (c.rx ?? 0) : 0, c.rot, allowTilt ? (c.rz ?? 0) : 0);
      const sx = c.scale * (0.88 + ((i * 7) % 5) * 0.06);
      const sy = c.scale * (0.86 + ((i * 3) % 7) * 0.06);
      dummy.scale.set(sx, sy, sx);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    scene.add(im);
  }
}

function prepareScultaForest(pineScene, firScene) {
  // Natural mixed-species Nordic forest: alternating fuller spruce & tall slender alpine fir
  const spruces = [];
  const firs = [];
  for (let i = 0; i < forestConfigs.length; i++) {
    if (i % 2 === 0) spruces.push(forestConfigs[i]);
    else firs.push(forestConfigs[i]);
  }
  instantiateScultaGroup(pineScene, spruces, false);
  instantiateScultaGroup(firScene, firs, false);

  // Low snowy undergrowth shrubs nestled along the forest floor & shoreline (220 bushes)
  const shrubGeo = new T.DodecahedronGeometry(0.62, 1);
  const shrubDarkMat = new T.MeshStandardMaterial({ color: '#142542', roughness: 0.88 });
  const shrubSnowMat = new T.MeshStandardMaterial({ color: '#7d98c8', roughness: 0.68, emissive: '#182848', emissiveIntensity: 0.14 });
  const shrubPositions = [];
  for (let i = 0; i < 240; i++) {
    const ang = (i / 240) * tau + (random() - 0.5) * 0.12;
    const dist = 16.4 + random() * 20.0;
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;
    if (z > 6.5 && Math.abs(x) < 13.5) continue;
    if (z > -2 && z < 14 && x > -15 && x < 14) continue;
    shrubPositions.push({ x, y: shoreElevation(x, z) + 0.05, z, s: 0.55 + random() * 0.95, rot: random() * tau });
  }
  const sBase = new T.InstancedMesh(shrubGeo, shrubDarkMat, shrubPositions.length);
  const sTop = new T.InstancedMesh(shrubGeo, shrubSnowMat, shrubPositions.length);
  const d = new T.Object3D();
  for (let i = 0; i < shrubPositions.length; i++) {
    const p = shrubPositions[i];
    d.position.set(p.x, p.y, p.z);
    d.rotation.set(0, p.rot, 0);
    d.scale.set(p.s * 1.15, p.s * 0.65, p.s * 1.05);
    d.updateMatrix();
    sBase.setMatrixAt(i, d.matrix);
    d.position.set(p.x, p.y + 0.16 * p.s, p.z);
    d.scale.set(p.s * 0.95, p.s * 0.46, p.s * 0.88);
    d.updateMatrix();
    sTop.setMatrixAt(i, d.matrix);
  }
  sBase.instanceMatrix.needsUpdate = true;
  sTop.instanceMatrix.needsUpdate = true;
  scene.add(sBase, sTop);
}

function prepareScultaBoulders(boulderScene) {
  // 96 snow-capped alpine boulders lining the frozen shoreline & chalet clearings
  const boulderConfigs = [];
  for (let i = 0; i < 110; i++) {
    const ang = (i / 110) * tau + (random() - 0.5) * 0.10;
    const dist = 15.2 + Math.pow(random(), 1.3) * 16.5;
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;
    if (z > 6.5 && Math.abs(x) < 13.0) continue;
    if (z > -2 && z < 14 && x > -14.5 && x < 13.5) continue;
    boulderConfigs.push({
      x,
      y: shoreElevation(x, z) - 0.14,
      z,
      scale: 0.48 + random() * 1.05,
      rot: random() * tau,
      rx: (random() - 0.5) * 0.18,
      rz: (random() - 0.5) * 0.18,
    });
  }
  instantiateScultaGroup(boulderScene, boulderConfigs, true);
}

// Cozy snowy timber lakeside fences with warm string lights along left & right village shores
function buildLakesideFences() {
  const fenceWood = new T.MeshStandardMaterial({ color: '#33222a', roughness: 0.88 });
  const fenceSnow = new T.MeshStandardMaterial({ color: '#8da7d4', roughness: 0.65 });
  const bulbMat = new T.MeshBasicMaterial({ color: '#ffdf9e' });
  const postGeo = new T.CylinderGeometry(0.06, 0.075, 0.92, 6);
  const bulbGeo = new T.SphereGeometry(0.052, 6, 6);
  const segments = [
    { start: [-21.0, -14.5], end: [-13.2, -19.5], posts: 7 },
    { start: [-11.5, -21.2], end: [-5.0, -24.0], posts: 6 },
    { start: [10.5, -21.5], end: [18.5, -16.8], posts: 7 },
  ];
  for (const seg of segments) {
    const pts = [];
    for (let i = 0; i < seg.posts; i++) {
      const u = i / (seg.posts - 1);
      const x = lerp(seg.start[0], seg.end[0], u);
      const z = lerp(seg.start[1], seg.end[1], u);
      const y = shoreElevation(x, z);
      pts.push(V(x, y, z));
      const post = new T.Mesh(postGeo, fenceWood);
      post.position.set(x, y + 0.42, z);
      scene.add(post);
      const cap = new T.Mesh(new T.SphereGeometry(0.08, 6, 6), fenceSnow);
      cap.scale.set(1, 0.5, 1);
      cap.position.set(x, y + 0.88, z);
      scene.add(cap);
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const rail = link(scene, fenceWood, a.clone().add(V(0, 0.68, 0)), b.clone().add(V(0, 0.68, 0)), 0.035);
      rail.castShadow = false;
      // Draped warm fairy lights between fence posts
      for (let k = 1; k <= 3; k++) {
        const t = k / 4;
        const bx = lerp(a.x, b.x, t);
        const bz = lerp(a.z, b.z, t);
        const by = lerp(a.y, b.y, t) + 0.66 - Math.sin(t * Math.PI) * 0.18;
        const bulb = new T.Mesh(bulbGeo, bulbMat);
        bulb.position.set(bx, by, bz);
        scene.add(bulb);
      }
    }
  }
}
buildLakesideFences();

const chaletLocations = [
  { x: -16.8, z: -22.5, s: 1.08, rot: 0.52 },
  { x: -9.8, z: -26.8, s: 0.96, rot: 0.18 },
  { x: -23.5, z: -15.5, s: 0.92, rot: 0.85 },
  { x: 14.2, z: -24.0, s: 1.04, rot: -0.42 },
  { x: 21.8, z: -18.0, s: 0.94, rot: -0.78 },
  { x: 7.4, z: -29.5, s: 0.90, rot: -0.14 },
];

function prepareScultaVillage(chaletScene) {
  for (let i = 0; i < chaletLocations.length; i++) {
    const loc = chaletLocations[i];
    const cabin = chaletScene.clone(true);
    const yBase = shoreElevation(loc.x, loc.z) - 0.06;
    cabin.position.set(loc.x, yBase, loc.z);
    cabin.rotation.y = loc.rot;
    cabin.scale.setScalar(loc.s);
    cabin.traverse(node => {
      if (!node.isMesh) return;
      node.material = node.material.clone();
      const nm = (node.name + ' ' + (node.material.name || '')).toLowerCase();
      if (node.material.emissive && (node.material.emissive.r > 0.3 || nm.includes('window') || nm.includes('lamp') || nm.includes('dormer_glow'))) {
        node.material.emissive.set('#ffaa48');
        node.material.emissiveIntensity = 1.85;
        cabinWindowMats.push({ mat: node.material, phase: i * 1.37 });
      } else if (nm.includes('snow') || nm.includes('crest')) {
        node.material.bumpMap = snowBumpTex;
        node.material.bumpScale = 0.028;
      } else if (nm.includes('timber') || nm.includes('wall') || nm.includes('gable') || nm.includes('door')) {
        node.material.bumpMap = woodBumpTex;
        node.material.bumpScale = 0.032;
      }
    });
    scene.add(cabin);
    // Warm cozy ambient glow spilled from chalet windows onto the winter night
    const winHalo = new T.Sprite(new T.SpriteMaterial({
      color: '#ffbc6b',
      map: glowMap,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: T.AdditiveBlending,
      toneMapped: false,
    }));
    winHalo.position.set(loc.x, yBase + 1.2 * loc.s, loc.z + 0.9 * loc.s);
    winHalo.scale.setScalar(2.8 * loc.s);
    scene.add(winHalo);
  }
}

const lampLocations = [
  { x: -14.8, z: -20.2, s: 0.88 },
  { x: -8.2, z: -24.4, s: 0.84 },
  { x: -20.6, z: -13.6, s: 0.86 },
  { x: 12.2, z: -21.6, s: 0.88 },
  { x: 19.2, z: -16.4, s: 0.85 },
  { x: 5.8, z: -26.8, s: 0.82 },
];

function prepareScultaLamps(lampScene) {
  for (let i = 0; i < lampLocations.length; i++) {
    const loc = lampLocations[i];
    const lamp = lampScene.clone(true);
    const yBase = shoreElevation(loc.x, loc.z) - 0.05;
    lamp.position.set(loc.x, yBase, loc.z);
    lamp.scale.setScalar(loc.s);
    lamp.traverse(node => {
      if (!node.isMesh) return;
      node.material = node.material.clone();
      if (node.material.emissive && node.material.emissive.r > 0.3) {
        node.material.emissive.set('#ffb458');
        node.material.emissiveIntensity = 2.1;
        cabinWindowMats.push({ mat: node.material, phase: i * 0.91 + 0.5 });
      }
    });
    scene.add(lamp);
    const halo = new T.Sprite(new T.SpriteMaterial({
      color: '#ffcf88',
      map: glowMap,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: T.AdditiveBlending,
      toneMapped: false,
    }));
    halo.position.set(loc.x, yBase + 2.68 * loc.s, loc.z);
    halo.scale.setScalar(1.35 * loc.s);
    scene.add(halo);
  }
}

// 2 Snowy Nordic Lakeside Timber Piers extending gently onto the frozen lake
function prepareScultaPiers(pierScene) {
  const pierLocs = [
    { x: -16.8, z: -15.8, rot: 0.72, s: 1.05 },
    { x: 16.5, z: -16.8, rot: -0.68, s: 1.02 },
  ];
  for (let i = 0; i < pierLocs.length; i++) {
    const loc = pierLocs[i];
    const pier = pierScene.clone(true);
    pier.position.set(loc.x, -0.14, loc.z);
    pier.rotation.y = loc.rot;
    pier.scale.setScalar(loc.s);
    pier.traverse(node => {
      if (!node.isMesh) return;
      node.material = node.material.clone();
      if (node.material.emissive && node.material.emissive.r > 0.3) {
        node.material.emissive.set('#ffb456');
        node.material.emissiveIntensity = 2.1;
        cabinWindowMats.push({ mat: node.material, phase: i * 1.9 + 0.4 });
      }
    });
    scene.add(pier);
    const lanternWorld = V(0.82 * loc.s, 2.0 * loc.s, -2.0 * loc.s).applyAxisAngle(V(0, 1, 0), loc.rot).add(V(loc.x, -0.14, loc.z));
    const halo = new T.Sprite(new T.SpriteMaterial({
      color: '#ffcf88',
      map: glowMap,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      blending: T.AdditiveBlending,
      toneMapped: false,
    }));
    halo.position.copy(lanternWorld);
    halo.scale.setScalar(1.65);
    scene.add(halo);
  }
}

// Refined Physical Materials Library
function stdMat(color, metalness = 0.08, roughness = 0.42) {
  return new T.MeshStandardMaterial({ color, metalness, roughness });
}
function velvetMat(color, sheenColor, roughness = 0.52) {
  return new T.MeshPhysicalMaterial({
    color,
    metalness: 0.06,
    roughness,
    sheen: 0.92,
    sheenRoughness: 0.44,
    sheenColor: new T.Color(sheenColor),
    clearcoat: 0.08,
    bumpMap: velvetBumpTex,
    bumpScale: 0.012,
  });
}
function metalMat(color, metalness = 0.88, roughness = 0.19) {
  return new T.MeshPhysicalMaterial({
    color,
    metalness,
    roughness,
    clearcoat: 0.58,
    clearcoatRoughness: 0.14,
    bumpMap: goldBumpTex,
    bumpScale: 0.008,
  });
}

const gold = metalMat('#f3c57b', 0.88, 0.20);
const roseGold = metalMat('#e5a59c', 0.84, 0.22);
const trim = metalMat('#e2b28e', 0.78, 0.25);
const plum = velvetMat('#681c3a', '#c96f98', 0.42);
const purple = velvetMat('#6c44a8', '#d5b9ff', 0.44);
const royalBlue = velvetMat('#3b5ca6', '#9bc0ff', 0.44);
const ruby = velvetMat('#942048', '#f28eb0', 0.46);
const pearlWhite = new T.MeshPhysicalMaterial({ color: '#f3ebfa', metalness: 0.14, roughness: 0.24, clearcoat: 0.65, clearcoatRoughness: 0.16 });
const lilac = stdMat('#c4abf0', 0.38, 0.30);
const blue = stdMat('#85a9e8', 0.38, 0.32);
const satin = new T.MeshPhysicalMaterial({ color: '#ead9ff', metalness: 0.46, roughness: 0.24, clearcoat: 0.42, sheen: 0.55, sheenColor: new T.Color('#ffffff') });
const goldSatin = new T.MeshPhysicalMaterial({ color: '#f7d392', metalness: 0.72, roughness: 0.24, clearcoat: 0.38 });
const interior = stdMat('#271642', 0.05, 0.68);
const leather = stdMat('#3f212e', 0.12, 0.48);
const furTrim = velvetMat('#f5eef8', '#ffffff', 0.82);
const crystalMat = new T.MeshPhysicalMaterial({
  color: '#e5efff',
  emissive: '#7b94f0',
  emissiveIntensity: 0.32,
  metalness: 0.15,
  roughness: 0.06,
  clearcoat: 1.0,
  clearcoatRoughness: 0.04,
  transparent: true,
  opacity: 0.86,
});
const trunkMat = stdMat('#3c2a2e', 0.04, 0.84);
const boughMat = velvetMat('#1b2a4d', '#5878ba', 0.68);

const orb = new T.SphereGeometry(1, 20, 16);
const cube = new RoundedBoxGeometry(1, 1, 1, 4, 0.06);

function mesh(parent, geo, mat, x, y, z, sx = 1, sy = 1, sz = 1) {
  const item = new T.Mesh(geo, mat);
  item.position.set(x, y, z);
  item.scale.set(sx, sy, sz);
  parent.add(item);
  return item;
}
const sphere = (p, m, x, y, z, sx, sy, sz) => mesh(p, orb, m, x, y, z, sx, sy, sz);
const box = (p, m, x, y, z, sx, sy, sz) => mesh(p, cube, m, x, y, z, sx, sy, sz);
function tube(p, mat, coords, r, segments = 24, radialSegments = 10) {
  return mesh(p, new T.TubeGeometry(new T.CatmullRomCurve3(coords.map(q => V(...q))), segments, r, radialSegments, false), mat, 0, 0, 0);
}
function link(p, mat, a, b, width) {
  const mid = a.clone().lerp(b, 0.5);
  const item = mesh(p, new T.CylinderGeometry(width * 0.74, width, a.distanceTo(b), 10), mat, mid.x, mid.y, mid.z);
  item.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
  return item;
}
function group(p, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  g.position.set(x, y, z);
  p.add(g);
  return g;
}

// Luxury Velvet & Gold-Trimmed Parcel with 4-loop Sculpted Bow + Gem Brooch
const gemGeo = new T.OctahedronGeometry(1, 0);
function parcel(p, size, mat, ribbon, ornate = false) {
  const g = group(p);
  const panel = 0.075 * size;
  // Base & velvet walls
  box(g, interior, 0, panel * 0.6, 0, size * 0.94, panel, size * 0.94);
  for (const side of [-1, 1]) {
    box(g, mat, side * size * 0.465, size * 0.44, 0, panel, size * 0.88, size);
    box(g, mat, 0, size * 0.44, side * size * 0.465, size, size * 0.88, panel);
    // Satin cross ribbons on sides
    box(g, ribbon, side * size * 0.506, size * 0.44, 0, size * 0.014, size * 0.88, size * 0.178);
    box(g, ribbon, 0, size * 0.44, side * size * 0.506, size * 0.178, size * 0.88, size * 0.014);
    // Gold piping along lower edge
    tube(g, gold, [[-size * 0.49, panel * 0.9, side * size * 0.502], [0, panel * 0.9, side * size * 0.506], [size * 0.49, panel * 0.9, side * size * 0.502]], size * 0.011, 12);
    tube(g, gold, [[side * size * 0.502, panel * 0.9, -size * 0.49], [side * size * 0.506, panel * 0.9, 0], [side * size * 0.502, panel * 0.9, size * 0.49]], size * 0.011, 12);
  }
  // Corner gold brackets for extra crispness
  if (ornate) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        box(g, gold, sx * size * 0.492, size * 0.44, sz * size * 0.492, size * 0.032, size * 0.87, size * 0.032);
      }
    }
  }
  // Sculpted lid
  const lid = group(g, 0, size * 0.88, 0);
  box(lid, mat, 0, size * 0.026, 0, size * 1.085, size * 0.165, size * 1.085);
  box(lid, interior, 0, -size * 0.052, 0, size * 0.91, size * 0.045, size * 0.91);
  for (const side of [-1, 1]) {
    box(lid, gold, 0, size * 0.026, side * size * 0.546, size * 1.06, size * 0.018, size * 0.014);
    box(lid, gold, side * size * 0.546, size * 0.026, 0, size * 0.014, size * 0.018, size * 1.06);
  }
  box(lid, ribbon, 0, size * 0.014, 0, size * 0.195, size * 0.168, size * 1.095);
  box(lid, ribbon, 0, size * 0.015, 0, size * 1.095, size * 0.168, size * 0.195);

  // Full 4-loop bow + 2 trailing tails + diamond center clasp
  for (let b = 0; b < 4; b++) {
    const ang = b * Math.PI * 0.5 + Math.PI * 0.25;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const pts = [
      [0, size * 0.105, 0],
      [ca * size * 0.16, size * 0.30, sa * size * 0.16],
      [ca * size * 0.34, size * 0.25, sa * size * 0.34],
      [ca * size * 0.30, size * 0.13, sa * size * 0.30],
      [0, size * 0.105, 0],
    ];
    tube(lid, ribbon, pts, size * 0.036, 22, 10);
  }
  for (const side of [-1, 1]) {
    tube(lid, ribbon, [
      [0, size * 0.105, 0],
      [side * size * 0.18, size * 0.14, size * 0.19],
      [side * size * 0.30, size * 0.095, size * 0.38],
      [side * size * 0.37, size * 0.02, size * 0.48],
    ], size * 0.024, 16, 8);
  }
  const knot = sphere(lid, ribbon, 0, size * 0.125, 0, size * 0.088, size * 0.068, size * 0.088);
  knot.rotation.y = Math.PI * 0.25;
  if (ornate) {
    const clasp = mesh(lid, gemGeo, crystalMat, 0, size * 0.165, 0, size * 0.058, size * 0.042, size * 0.058);
    clasp.rotation.y = Math.PI * 0.25;
  }
  return { g, lid };
}

// ============================================================
// 1. ROYAL SLEIGH + 4 REINDEER + DYNAMIC REINS + SANTA
// ============================================================
const team = group(scene);
const sleigh = group(team);

const bodyShape = new T.Shape();
bodyShape.moveTo(-1.28, 0.34);
bodyShape.lineTo(0.88, 0.34);
bodyShape.bezierCurveTo(1.31, 0.39, 1.54, 0.72, 1.58, 1.03);
bodyShape.bezierCurveTo(1.28, 0.88, 1.10, 0.72, 0.76, 0.72);
bodyShape.lineTo(-0.42, 0.72);
bodyShape.bezierCurveTo(-0.80, 0.72, -1.02, 1.22, -1.16, 1.38);
bodyShape.bezierCurveTo(-1.38, 1.42, -1.50, 1.14, -1.45, 0.77);
bodyShape.quadraticCurveTo(-1.45, 0.48, -1.28, 0.34);
const shell = new T.ExtrudeGeometry(bodyShape, { depth: 0.105, bevelThickness: 0.048, bevelSize: 0.054, bevelSegments: 4 });
shell.rotateY(-Math.PI / 2);

const lanternLights = [];
const lanternFlares = [];
function flareTexture() {
  const image = document.createElement('canvas');
  image.width = image.height = 128;
  const ctx = image.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,250,255,1)');
  g.addColorStop(0.14, 'rgba(244,224,255,.72)');
  g.addColorStop(0.36, 'rgba(182,156,248,.32)');
  g.addColorStop(1, 'rgba(140,154,250,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  for (const [angle, width, len] of [[0, 1.8, 62], [Math.PI / 2, 1.8, 62], [Math.PI * 0.25, 1.1, 44], [Math.PI * 0.75, 1.1, 44]]) {
    ctx.save();
    ctx.translate(64, 64);
    ctx.rotate(angle);
    const ray = ctx.createLinearGradient(-len, 0, len, 0);
    ray.addColorStop(0, 'rgba(205,186,255,0)');
    ray.addColorStop(0.45, 'rgba(232,214,255,.26)');
    ray.addColorStop(0.5, 'rgba(255,253,255,.98)');
    ray.addColorStop(0.55, 'rgba(232,214,255,.26)');
    ray.addColorStop(1, 'rgba(205,186,255,0)');
    ctx.fillStyle = ray;
    ctx.beginPath();
    ctx.moveTo(-len, 0);
    ctx.lineTo(0, -width);
    ctx.lineTo(len, 0);
    ctx.lineTo(0, width);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  return new T.CanvasTexture(image);
}
const glowMap = flareTexture();

for (const side of [-1, 1]) {
  const glow = new T.PointLight('#ffb470', 2.6, 3.4, 1.9);
  glow.position.set(side * 0.68, 0.85, 0.68);
  sleigh.add(glow);
  lanternLights.push(glow);

  const lFlare = new T.Sprite(new T.SpriteMaterial({ color: '#ffca8a', map: glowMap, transparent: true, opacity: 0.56, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }));
  lFlare.position.set(side * 0.67, 0.84, 0.68);
  lFlare.scale.setScalar(0.75);
  sleigh.add(lFlare);
  lanternFlares.push(lFlare);
}

const escortLight = new T.PointLight('#c6d4ff', 3.4, 8.5, 1.7);
escortLight.position.set(1.8, 2.8, 2.6);
team.add(escortLight);

function prepareScultaSleigh(sleighScene) {
  sleighScene.traverse(node => {
    if (!node.isMesh) return;
    const nm = (node.name + ' ' + (node.material?.name || '')).toLowerCase();
    node.material = node.material.clone();
    if (nm.includes('gold')) {
      node.material.metalness = 0.90;
      node.material.roughness = 0.18;
      node.material.bumpMap = goldBumpTex;
      node.material.bumpScale = 0.008;
    } else if (nm.includes('crimson') || nm.includes('deck') || nm.includes('dash') || nm.includes('rear') || nm.includes('sack')) {
      node.material.roughness = 0.38;
      node.material.metalness = 0.14;
      node.material.bumpMap = velvetBumpTex;
      node.material.bumpScale = 0.015;
    } else if (nm.includes('lantern_glow')) {
      node.material.emissive.set('#ff9d4a');
      node.material.emissiveIntensity = 2.2;
    }
  });
  sleigh.add(sleighScene);
}

function swapGiftGeometry(targetObj, baseScene, lidScene, size, velvetMatRef, ribbonMatRef) {
  // Replace simple box geometry inside g & lid with Sculta sculpted luxury filigree gift box
  const toRemoveG = targetObj.g.children.filter(c => c !== targetObj.lid && !c.userData?.keepHit);
  for (const c of toRemoveG) targetObj.g.remove(c);
  const toRemoveLid = [...targetObj.lid.children];
  for (const c of toRemoveLid) targetObj.lid.remove(c);

  const bClone = baseScene.clone(true);
  bClone.scale.setScalar(size);
  bClone.traverse(n => {
    if (!n.isMesh) return;
    const nm = (n.name + ' ' + (n.material?.name || '')).toLowerCase();
    if (nm.includes('velvet')) n.material = velvetMatRef;
    else if (nm.includes('ribbon')) n.material = ribbonMatRef;
    else if (nm.includes('gold')) n.material = gold;
  });
  targetObj.g.add(bClone);

  const lClone = lidScene.clone(true);
  lClone.scale.setScalar(size);
  lClone.traverse(n => {
    if (!n.isMesh) return;
    const nm = (n.name + ' ' + (n.material?.name || '')).toLowerCase();
    if (nm.includes('velvet')) n.material = velvetMatRef;
    else if (nm.includes('ribbon') || nm.includes('bow')) n.material = ribbonMatRef;
    else if (nm.includes('gold')) n.material = gold;
    else if (nm.includes('gem')) n.material = crystalMat;
  });
  targetObj.lid.add(lClone);
}

for (const [x, y, z, size, m, rib] of [
  [-0.38, 1.06, -0.94, 0.42, royalBlue, goldSatin],
  [0.29, 1.20, -1.00, 0.36, purple, satin],
  [0.02, 1.38, -1.05, 0.28, ruby, goldSatin],
]) {
  const pack = parcel(sleigh, size, m, rib, false).g;
  pack.position.set(x, y, z);
  pack.rotation.y = x * 2.1;
}

// Santa & 4-Reindeer Team with Dynamic Real-Time Reins
const riders = [];
const dynamicReins = [];
const modelLoader = new GLTFLoader();
const driver = group(sleigh, 0, 1.11, -0.22);

function fitModel(model, height) {
  const bounds = new T.Box3().setFromObject(model);
  const center = bounds.getCenter(V(0, 0, 0));
  const scale = height / (bounds.max.y - bounds.min.y);
  model.scale.setScalar(scale);
  model.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
}
function prepareDriver(model) {
  fitModel(model, 1.76);
  model.traverse(node => {
    if (!node.isMesh) return;
    const geometry = node.geometry;
    const points = geometry.attributes.position;
    const bounds = geometry.boundingBox ?? (geometry.computeBoundingBox(), geometry.boundingBox);
    const height = bounds.max.y - bounds.min.y;
    for (let i = 0; i < points.count; i++) {
      const y = points.getY(i);
      const leg = clamp((bounds.min.y + 0.47 * height - y) / (0.47 * height));
      points.setY(i, y + leg * height * 0.28);
      points.setZ(i, points.getZ(i) + Math.pow(leg, 0.72) * height * 0.24);
    }
    points.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  });
  driver.add(model);
}

const reinAnchorL = V(-0.34, 1.32, 0.32);
const reinAnchorR = V(0.34, 1.32, 0.32);
const reinLineMat = new T.MeshStandardMaterial({ color: '#d7a86e', metalness: 0.55, roughness: 0.34 });

function createDynamicRein(startVec, endVec) {
  const segs = 14;
  const geo = new T.BufferGeometry();
  const positions = new Float32Array((segs + 1) * 3);
  geo.setAttribute('position', new T.BufferAttribute(positions, 3));
  const line = new T.Line(geo, new T.LineBasicMaterial({ color: '#e6c184', transparent: true, opacity: 0.86 }));
  team.add(line);
  return { line, geo, positions, start: startVec.clone(), end: endVec.clone(), segs };
}

function updateDynamicRein(rein, targetX, targetY, targetZ, sag) {
  const { start, positions, segs, geo } = rein;
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const x = lerp(start.x, targetX, u);
    const z = lerp(start.z, targetZ, u);
    const y = lerp(start.y, targetY, u) - Math.sin(u * Math.PI) * sag;
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
  }
  geo.attributes.position.needsUpdate = true;
}

function prepareReindeer(model) {
  fitModel(model, 1.78);
  // 4-reindeer staggered symmetrical team so all 4 are clearly visible without occluding Santa
  const formation = [
    { x: 0.76, z: 2.30, phase: 0.0, lead: false },
    { x: -0.76, z: 2.48, phase: 1.55, lead: false },
    { x: 0.46, z: 3.92, phase: 0.82, lead: true },
    { x: -0.46, z: 4.10, phase: 2.38, lead: true },
  ];
  for (const cfg of formation) {
    const mount = group(team, cfg.x, 0.42, cfg.z);
    const animal = model.clone(true);
    mount.add(animal);

    // Subtle warm golden glow on lead reindeer nose tip (keeping the GLB model's own detailed harness)
    if (cfg.lead) {
      const noseGlow = new T.Sprite(new T.SpriteMaterial({
        color: cfg.x > 0 ? '#ff9f8e' : '#ffe5b4',
        map: glowMap,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        blending: T.AdditiveBlending,
        toneMapped: false,
      }));
      noseGlow.position.set(0, 0.38, 0.74);
      noseGlow.scale.setScalar(0.24);
      mount.add(noseGlow);
    }

    const legs = [];
    animal.traverse(node => {
      if (!node.isMesh) return;
      node.geometry = node.geometry.clone();
      const points = node.geometry.attributes.position;
      const rest = points.array.slice();
      const indices = [];
      for (let i = 0; i < points.count; i++) {
        const y = rest[i * 3 + 1], z = rest[i * 3 + 2];
        if (y < -0.28) {
          indices.push({ i, weight: smooth(-0.28, -0.92, y), front: z > -0.10, side: rest[i * 3] > 0 });
        }
      }
      legs.push({ points, rest, indices });
    });

    const anchor = cfg.x > 0 ? reinAnchorR : reinAnchorL;
    const rein = createDynamicRein(anchor, V(cfg.x, 0.56, cfg.z + 0.20));
    dynamicReins.push(rein);
    riders.push({ mount, legs, phase: cfg.phase, baseX: cfg.x, baseZ: cfg.z, rein });
  }
}

function animateRiders(t) {
  // Expressive Santa motion: lively bob, subtle lean into turns, gentle forward pitch on gift release
  const dropLean = Math.sin(Math.PI * clamp((t - 6.75) / 0.85)) * 0.16;
  const bankTilt = Math.sin(Math.PI * smooth(4.18, 8.4, t)) * 0.11;
  driver.rotation.x = 0.045 * Math.sin(t * 4.4) - 0.02 + dropLean;
  driver.rotation.z = 0.032 * Math.sin(t * 2.4) - bankTilt;
  driver.rotation.y = 0.08 * Math.sin(t * 1.7);
  driver.position.y = 1.11 + 0.022 * Math.sin(t * 4.4 + 0.5);

  for (let i = 0; i < lanternLights.length; i++) {
    const flicker = 0.92 + 0.14 * Math.sin(t * 11.3 + i * 2.1) + 0.07 * Math.sin(t * 23.7 + i);
    lanternLights[i].intensity = 2.6 * flicker;
    lanternFlares[i].scale.setScalar(0.72 * flicker);
  }

  for (const r of riders) {
    const stride = t * 8.6 + r.phase;
    const bounce = 0.105 * Math.sin(stride);
    r.mount.position.y = 0.43 + bounce;
    r.mount.rotation.x = 0.092 * Math.sin(stride - 0.48);
    r.mount.rotation.z = 0.032 * Math.sin(stride * 0.5);
    for (const { points, rest, indices } of r.legs) {
      for (const { i, weight, front, side } of indices) {
        const swing = stride + (front ? 0 : 1.95) + (side ? 0.85 : 0);
        points.setY(i, rest[i * 3 + 1] + weight * (0.04 + 0.175 * Math.max(0, Math.sin(swing))));
        points.setZ(i, rest[i * 3 + 2] + weight * 0.245 * Math.cos(swing));
      }
      points.needsUpdate = true;
    }
    updateDynamicRein(r.rein, r.baseX, r.mount.position.y + 0.22, r.baseZ + 0.36, 0.24 - bounce * 0.45);
  }
}

function readModel(name) {
  const data = window.christmasModels?.[name];
  if (!data) throw new Error('Missing model ' + name);
  const bytes = Uint8Array.from(atob(data), char => char.charCodeAt(0));
  return modelLoader.parseAsync(bytes.buffer, '').then(gltf => gltf.scene);
}

// ============================================================
// 2. HERO VELVET GIFT BOX + INNER ENERGY CORE + MAGIC RING
// ============================================================
const dropped = parcel(scene, 1.04, purple, satin, true);
for (const side of [-1, 1]) {
  for (const x of [-0.29, 0.30]) {
    for (const [y, scale] of [[0.23, 0.064], [0.45, 0.095], [0.66, 0.048]]) {
      const coords = Array.from({ length: 17 }, (_, i) => {
        const a = i * tau / 16, r = i % 2 ? 0.28 : 1;
        return [x + Math.cos(a) * scale * r, y + Math.sin(a) * scale * r, side * 0.532];
      });
      tube(dropped.g, goldSatin, coords, 0.0055, 20, 6);
      tube(dropped.g, goldSatin, coords.map(([px, py, pz]) => [pz, py, px]), 0.0055, 20, 6);
    }
  }
}

// Magical glowing energy core inside the hero box during opening/compression
const boxCoreMat = new T.MeshBasicMaterial({ color: '#f3d9ff', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false });
const boxCore = mesh(scene, new T.IcosahedronGeometry(0.24, 2), boxCoreMat, 0, 0, 0);
const boxMagicRingMat = new T.MeshBasicMaterial({ color: '#d7b8ff', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false });
const boxMagicRing = mesh(scene, new T.TorusGeometry(0.65, 0.012, 8, 72), boxMagicRingMat, 0, 0, 0);
boxMagicRing.rotation.x = Math.PI * 0.5;

const giftLight = new T.PointLight('#d8b8ff', 0, 14, 1.6);
scene.add(giftLight);
const center = V(0.15, 0, 0.2);

// ============================================================
// 3. MIRRORED ICE LAKE FLOOR WITH SPARKLE & AURORA REFLECTION
// ============================================================
const floorGeo = new T.PlaneGeometry(130, 130);
const floorMat = new T.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: {
    time: { value: 0 },
    glow: { value: 0 },
    treeGlow: { value: 0 },
    lampGlow: { value: 0 },
    shipGlow: { value: 0 },
    boxShadow: { value: 0 },
    boxHalo: { value: 0 },
    snowCover: { value: 0 },
    globeReveal: { value: 0 },
    box: { value: V(0, 0, 0) },
    ship: { value: V(0, 0, 0) },
  },
  vertexShader: 'varying vec3 p; void main(){ p = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }',
  fragmentShader: `
    varying vec3 p;
    uniform vec3 ship, box;
    uniform float time, glow, treeGlow, lampGlow, shipGlow, boxShadow, boxHalo, snowCover, globeReveal;
    float hash(vec2 n) { return fract(sin(dot(n, vec2(37.12, 67.76))) * 43758.5453); }
    vec2 hash2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
    // Voronoi glacial ice crack network
    float iceCracks(vec2 uv) {
      vec2 i = floor(uv), f = fract(uv);
      float d1 = 8.0, d2 = 8.0;
      for (int y = -1; y <= 1; y++) {
        for (int x = -1; x <= 1; x++) {
          vec2 g = vec2(float(x), float(y));
          vec2 o = hash2(i + g);
          vec2 r = g + o - f;
          float d = dot(r, r);
          if (d < d1) { d2 = d1; d1 = d; }
          else if (d < d2) { d2 = d; }
        }
      }
      float edge = sqrt(d2) - sqrt(d1);
      return 1.0 - smoothstep(0.0, 0.045, edge);
    }
    void main() {
      float r = length(p.xz);
      float streak = pow(max(0.0, 0.5 + 0.5 * sin(p.z * 11.5 + sin(p.x * 2.2) * 2.1)), 13.0);
      vec2 cell = floor(p.xz * 12.0);
      vec2 cellUv = fract(p.xz * 12.0) - 0.5;
      float cold = hash(cell);
      // Soft circular crystalline ice micro-glitter (no blocky squares)
      float glitterPhase = hash(cell + 19.3) * 6.2831;
      float sparkDot = exp(-dot(cellUv, cellUv) * 44.0);
      float glitter = step(0.915, cold) * sparkDot * pow(max(0.0, 0.5 + 0.5 * sin(time * 2.6 + glitterPhase)), 4.0) * exp(-r * 0.09);

      // Subtle translucent glacial ice cracks catching moonlight & tree glow
      float cracks = iceCracks(p.xz * 0.34 + vec2(sin(p.z * 0.15) * 0.4, 0.0)) * exp(-r * 0.065);

      float reflected = exp(-length(p.xz * vec2(0.36, 0.21))) * glow;
      vec3 viewDir = normalize(cameraPosition - p);
      float fresnel = pow(max(0.0, 1.0 - abs(viewDir.y)), 2.9);

      // Shimmering silver moonlight reflection path across the frozen lake from upper-left moon
      float moonLane = exp(-pow((p.x + 3.2 - p.z * 0.24) * 0.22, 2.0)) * smoothstep(18.0, -18.0, p.z);
      float moonShimmer = moonLane * (0.30 + 0.70 * pow(max(0.0, 0.5 + 0.5 * sin(p.z * 6.5 + sin(p.x * 3.1 + time * 0.4) * 1.6)), 6.0));

      vec2 mirrorAt = p.xz + viewDir.xz * clamp(0.68 + 0.60 * p.z, 0.0, 6.2);
      vec2 treeAt = vec2((mirrorAt.x - 0.18) * 0.62, (p.z - 1.55) * 0.23);
      float reflection = exp(-dot(treeAt, treeAt)) * treeGlow * (0.34 + streak * 0.66);
      // Subtle golden reflection tint from ornaments/garland
      float goldRefl = exp(-dot(treeAt * 1.16, treeAt * 1.16)) * treeGlow * (0.28 + 0.72 * streak);

      vec2 shipAt = (p.xz - ship.xz) * vec2(0.50, 0.26);
      float shipLight = exp(-dot(shipAt, shipAt)) * shipGlow;
      float ice = pow(max(0.0, 0.5 + 0.5 * sin(p.z * 2.14 + p.x * 0.37 + sin(p.x * 3.4 + time * 0.45) * 0.22)), 3.0) * exp(-r * 0.12);
      float pulse = exp(-length((p.xz - vec2(0.15, 0.2)) * vec2(0.55, 0.23))) * lampGlow;

      vec2 boxAt = p.xz - box.xz;
      float contact = exp(-dot(boxAt * vec2(2.35, 2.65), boxAt * vec2(2.35, 2.65))) * boxShadow;
      float underside = exp(-dot(boxAt * vec2(0.52, 0.85), boxAt * vec2(0.52, 0.85))) * boxHalo;
      float detail = pow(max(0.0, 0.5 + 0.5 * sin(p.z * 14.0 + sin(p.x * 9.3) * 0.25)), 8.0) * underside;
      float sleighShadow = exp(-dot(shipAt, shipAt) * 1.35) * shipGlow * 0.15;

      // Subtle aurora reflection on distant ice
      float auroraWave = 0.5 + 0.5 * sin(p.x * 0.32 + time * 0.35 + sin(p.z * 0.2));
      vec3 auroraRefl = mix(vec3(0.08, 0.18, 0.30), vec3(0.20, 0.12, 0.34), auroraWave) * fresnel * 0.52;

      // Tree-base frosted snow halo ring
      float distTree = length(p.xz - vec2(0.15, 0.2));
      float baseHalo = exp(-pow((distTree - 2.6) * 0.85, 2.0)) * treeGlow * 0.24;

      vec3 c = vec3(0.022, 0.036, 0.086) + cold * 0.007 + streak * 0.026 * exp(-r * 0.10);
      c += auroraRefl;
      c += vec3(0.28, 0.36, 0.62) * moonShimmer * (0.42 + fresnel * 0.65);
      c += vec3(0.32, 0.44, 0.72) * cracks * (0.24 + treeGlow * 0.28 + moonShimmer * 0.45);
      c += vec3(0.24, 0.25, 0.54) * reflected + vec3(0.52, 0.40, 0.92) * reflection + vec3(0.52, 0.36, 0.18) * goldRefl * 0.72;
      c += vec3(0.10, 0.16, 0.34) * ice * fresnel + vec3(0.28, 0.15, 0.11) * shipLight + vec3(0.45, 0.30, 0.62) * pulse;
      c += vec3(0.14, 0.18, 0.42) * underside + vec3(0.28, 0.28, 0.56) * detail;
      c += vec3(0.52, 0.58, 0.90) * baseHalo;
      // Deepened winter frost & snow dusting across the frozen lake after radial snow wave
      float frostDust = (0.45 + 0.55 * sin(p.x * 0.55 + sin(p.z * 0.42) * 1.4)) * exp(-r * 0.045);
      c += vec3(0.24, 0.30, 0.46) * frostDust * snowCover;
      c += vec3(0.92, 0.96, 1.0) * glitter * (0.55 + treeGlow * 0.85 + snowCover * 1.35);
      c *= 1.0 - contact * 0.62 - sleighShadow;

      float alpha = (0.68 + fresnel * 0.22 + reflected * 0.16 + reflection * 0.15 + contact * 0.24) * exp(-r * 0.030) * (1.0 - smoothstep(16.0, 38.0, r));
      // During the Snow-Globe Music Box reveal, smoothly clip the outer infinite lake into the circular globe floor (r <= 5.65)!
      float globeDisk = 1.0 - smoothstep(5.48, 5.74, distTree);
      alpha *= mix(1.0, globeDisk, globeReveal);
      gl_FragColor = vec4(c, alpha);
    }
  `,
});
const floor = mesh(scene, floorGeo, floorMat, 0, -0.045, 0);
floor.rotation.x = -Math.PI / 2;
floor.renderOrder = -2;

// ============================================================
// 4. ENHANCED PARTICLE ENGINE (NEEDLES, LIGHTS, STARBURSTS, SNOW)
// ============================================================
// Expanded dreamy palette: ice-blue, lilac, periwinkle, warm rose-white, champagne gold, deep pine tones
const palettes = [
  '#88b2f2', // 0: ice blue
  '#c8a9f5', // 1: dreamy lilac
  '#bac0ff', // 2: starlight periwinkle
  '#ffe7c8', // 3: warm champagne gold
  '#fff8ff', // 4: pure star white
  '#1b2d54', // 5: deep midnight pine
  '#2c4375', // 6: frosted pine blue
  '#524c8c', // 7: twilight violet pine
  '#9388c4', // 8: silver-lavender tip
  '#ffd08a', // 9: rich warm gold bulb
].map(c => new T.Color(c));

const treeUniforms = {
  clock: { value: 0 },
  growth: { value: 0 },
  runner: { value: 0 },
  lamp: { value: 0 },
  beat: { value: 0 },
  viewerAngle: { value: 0 },
  mouth: { value: V(0, 0, 0) },
  center: { value: center },
};

function particleCloud(data, mode = '') {
  const foliageSurface = mode === 'foliage';
  const snowSurface = mode === 'snow';
  const count = data.length;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const alphas = new Float32Array(count);
  const kinds = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const p = data[i];
    palettes[p.color].toArray(colors, i * 3);
    sizes[i] = p.size;
    kinds[i] = p.kind ?? 0;
  }
  const geo = new T.BufferGeometry();
  const isTree = mode === 'tree' || mode === 'foliage' || mode === 'halo';
  if (isTree) {
    const branches = new Float32Array(count * 4), garland = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const p = data[i], offset = i * 4;
      branches[offset] = p.y;
      branches[offset + 1] = p.a;
      branches[offset + 2] = p.r;
      branches[offset + 3] = p.delay;
      alphas[i] = p.phase;
      garland[i] = p.garland ? 1 : 0;
    }
    geo.setAttribute('branch', new T.BufferAttribute(branches, 4));
    geo.setAttribute('garland', new T.BufferAttribute(garland, 1));
  }
  for (const [name, arr, n] of [
    ['position', positions, 3],
    ['tint', colors, 3],
    ['size', sizes, 1],
    ['alpha', alphas, 1],
    ['kind', kinds, 1],
  ]) {
    geo.setAttribute(name, new T.BufferAttribute(arr, n));
  }
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: foliageSurface ? T.NormalBlending : T.AdditiveBlending,
    defines: {
      ...(isTree ? { TREE_MOTION: 1 } : {}),
      ...(foliageSurface ? { FOLIAGE: 1 } : {}),
      ...(mode === 'halo' ? { HALO: 1 } : {}),
      ...(snowSurface ? { SNOW: 1 } : {}),
    },
    uniforms: { pixels: { value: 1 }, ...(isTree ? treeUniforms : {}) },
    vertexShader: particleVertex,
    fragmentShader: particleFragment,
  });
  const points = new T.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);
  const p = V(0, 0, 0);
  function update(write, visible = true) {
    points.visible = visible;
    if (!visible) return;
    for (let i = 0; i < count; i++) {
      alphas[i] = write(data[i], p, i);
      p.toArray(positions, i * 3);
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.alpha.needsUpdate = true;
  }
  return { update, mat, points };
}

const treeHeight = 7.65;
const opening = 11.05;
const emissionStart = 11.7;
const suctionStart = 15.0;
const suctionEnd = 17.58;
const compressionStart = 17.67;
const orbitStart = 18.05;
const burstTime = 21.05;
const branchSpreadEnd = 26.6;
const revealTime = 28.15;

// Whorled layered pine branches
const foliage = Array.from({ length: 216 }, (_, i) => {
  const tier = i % 12, y = (tier + 0.30) / 12;
  const angle = (Math.floor(i / 12) / 18) * tau + tier * 0.51;
  return { y, angle, r: Math.pow(1 - y, 0.84) * 3.46 };
});

function branchPoint(i) {
  const b = foliage[i % foliage.length];
  const radial = 0.10 + 0.90 * Math.pow(random(), 0.52);
  const spray = (random() - 0.5) * (1.12 - 0.84 * radial);
  return {
    y: clamp(b.y + (1 - radial) * 0.068 - 0.030 * radial + (random() - 0.5) * (0.024 + 0.036 * (1 - radial))),
    a: b.angle + spray,
    r: b.r * radial * (1 - Math.abs(spray) * 0.40),
    radial,
    delay: random() * 1.25 + b.y * 1.45,
    phase: random() * tau,
  };
}

// 46,000 layered pine needle clusters
const needles = particleCloud(Array.from({ length: 46000 }, (_, i) => {
  const p = branchPoint(i);
  return {
    ...p,
    color: Math.min(8, 5 + Math.floor(p.radial * 3.15 + random() * 0.85)),
    size: 0.064 + random() * 0.084,
    kind: 0,
  };
}), 'foliage');

// 26,000 starlight & dual-helix garland particles with diffraction star spikes
const tree = particleCloud(Array.from({ length: 26000 }, (_, i) => {
  if (i < 20500) {
    const p = branchPoint(i);
    const bulb = i % 19 === 0;
    const warmGold = i % 7 === 0;
    return {
      ...p,
      color: bulb ? (warmGold ? 9 : 4) : (warmGold ? 3 : (i % 2)),
      size: bulb ? 0.205 : 0.048 + Math.pow(random(), 2) * 0.078,
      kind: bulb ? 1.0 : (warmGold ? 0.55 : 0.15),
    };
  }
  // Dual-helix illuminated garland ribbons
  const idx = i - 20500;
  const strand = idx % 2;
  const y = idx / 5500;
  const isJewel = idx % 9 === 0;
  return {
    y,
    garland: true,
    a: y * tau * 6.7 + strand * Math.PI + (random() - 0.5) * 0.06,
    r: Math.pow(1 - y, 0.84) * 3.56 + 0.06 + (random() - 0.5) * 0.08,
    delay: random() * 1.15 + y * 1.42,
    phase: random() * tau,
    color: strand === 0 ? (isJewel ? 9 : 3) : (isJewel ? 4 : 2),
    size: isJewel ? 0.25 : 0.115,
    kind: isJewel ? 1.0 : 0.45,
  };
}), 'tree');

// 400 soft volumetric branch aura clouds
const branchHalo = particleCloud(Array.from({ length: 400 }, (_, i) => {
  const p = branchPoint(i);
  return { ...p, color: i % 5 === 0 ? 3 : (i % 3 ? 1 : 0), size: 0.34 + random() * 0.44, kind: 0 };
}), 'halo');

// ============================================================
// 5. SOLID TREE TRUNK, LAYERED BOUGHS, 124 ORNAMENTS & BASE GIFTS
// ============================================================
const treeCoreGroup = group(scene, center.x, 0, center.z);

// Sculpted frosted trunk
const trunk = mesh(treeCoreGroup, new T.CylinderGeometry(0.06, 0.36, treeHeight * 0.90, 14), trunkMat, 0, treeHeight * 0.45, 0);
// Subtle layered solid pine bough cones inside the particle shell for real volume & depth
const boughTiers = [];
for (let t = 0; t < 9; t++) {
  const u = t / 8;
  const r = Math.pow(1 - u * 0.88, 0.86) * 2.55;
  const h = 1.05 - u * 0.32;
  const y = 1.25 + u * (treeHeight - 2.0);
  const cone = mesh(treeCoreGroup, new T.ConeGeometry(r, h, 9, 1, true), boughMat, 0, y, 0);
  cone.rotation.y = t * 0.65;
  boughTiers.push({ mesh: cone, u });
}

// Dual physical glowing garland filaments spiraling up the tree
const garlandFilaments = [];
for (let s = 0; s < 2; s++) {
  const pts = [];
  const steps = 160;
  for (let i = 0; i <= steps; i++) {
    const y = i / steps;
    const ang = y * tau * 6.7 + s * Math.PI;
    const r = Math.pow(1 - y, 0.84) * 3.55 + 0.05;
    pts.push(V(Math.cos(ang) * r, 0.78 + y * (treeHeight - 0.85), Math.sin(ang) * r));
  }
  const mat = new T.MeshStandardMaterial({
    color: s === 0 ? '#ffe1a8' : '#d6c2ff',
    emissive: s === 0 ? '#f7b965' : '#9c86f0',
    emissiveIntensity: 0.95,
    metalness: 0.6,
    roughness: 0.25,
    transparent: true,
    opacity: 0,
  });
  const m = mesh(treeCoreGroup, new T.TubeGeometry(new T.CatmullRomCurve3(pts), 180, 0.014, 6, false), mat, 0, 0, 0);
  garlandFilaments.push({ mesh: m, mat });
}

// 124 Diverse 3D Ornaments: Mirrored Baubles, Faceted Crystal Icicles & Golden Mini-Stars
const ornamentPalette = [
  metalMat('#e6c8ff', 0.78, 0.16), // lilac chrome
  metalMat('#8faef2', 0.78, 0.18), // glacier blue chrome
  metalMat('#f4c882', 0.86, 0.16), // champagne gold
  metalMat('#e8a3a8', 0.80, 0.18), // rose gold
  pearlWhite,
];
ornamentPalette[0].emissive = new T.Color('#8e64cf');
ornamentPalette[0].emissiveIntensity = 0.26;
ornamentPalette[1].emissive = new T.Color('#4768c7');
ornamentPalette[1].emissiveIntensity = 0.26;
ornamentPalette[2].emissive = new T.Color('#c78b3c');
ornamentPalette[2].emissiveIntensity = 0.24;
ornamentPalette[3].emissive = new T.Color('#a6546c');
ornamentPalette[3].emissiveIntensity = 0.22;

const miniStarShape = new T.Shape();
for (let i = 0; i < 10; i++) {
  const a = Math.PI / 2 + i * Math.PI / 5;
  const r = i % 2 ? 0.36 : 1.0;
  if (i === 0) miniStarShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  else miniStarShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
}
const miniStarGeo = new T.ExtrudeGeometry(miniStarShape, { depth: 0.24, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.09, bevelSegments: 2 });
miniStarGeo.center();
const miniStarMat = new T.MeshStandardMaterial({ color: '#ffe5b0', emissive: '#ffbe66', emissiveIntensity: 0.9, metalness: 0.82, roughness: 0.18 });
const icicleGeo = new T.OctahedronGeometry(1, 0);
const wireMat = stdMat('#f0d092', 0.8, 0.25);

const ornaments = Array.from({ length: 124 }, (_, i) => {
  const b = foliage[(i * 19 + 5) % foliage.length];
  const r = b.r * (0.82 + random() * 0.15);
  const g = group(scene);
  const type = i % 5 === 0 ? 'icicle' : i % 6 === 0 ? 'star' : 'bauble';
  const d = 0.052 + random() * 0.068;

  // Fine golden hanging wire
  mesh(g, new T.CylinderGeometry(0.004, 0.004, 0.14, 5), wireMat, 0, d + 0.07, 0);

  if (type === 'bauble') {
    const m = ornamentPalette[i % ornamentPalette.length];
    sphere(g, m, 0, 0, 0, d, d, d);
    // Crown cap & hanger ring
    mesh(g, new T.CylinderGeometry(d * 0.28, d * 0.40, d * 0.30, 10), gold, 0, d * 0.96, 0);
    const hoop = mesh(g, new T.TorusGeometry(d * 0.18, d * 0.045, 6, 14), gold, 0, d * 1.18, 0);
    hoop.rotation.y = random() * Math.PI;
  } else if (type === 'icicle') {
    mesh(g, icicleGeo, crystalMat, 0, -d * 0.4, 0, d * 0.56, d * 1.65, d * 0.56);
    mesh(g, new T.CylinderGeometry(d * 0.22, d * 0.28, d * 0.24, 8), gold, 0, d * 1.15, 0);
  } else {
    mesh(g, miniStarGeo, miniStarMat, 0, 0, 0, d * 0.95, d * 0.95, d * 0.95);
  }
  return { g, a: b.angle + 0.18 + (random() - 0.5) * 0.16, r, y: 0.78 + b.y * (treeHeight - 0.85), yNorm: b.y, phase: random() * tau, type };
});

// 7 Interactive Luxury Gift Boxes nestled cleanly around the outer base of the finished tree
const giftNotes = [
  { title: '第一份惊喜 · 冬日星光', body: '这一整片极光与雪夜，都是专门为你点亮的。愿 QQ 馨在每一个寒冷的夜晚，都能被温柔与星光紧紧包围。' },
  { title: '第二份惊喜 · 好运常伴', body: '愿你接下来走过的每一段路都洒满阳光，所有小小的期待都能悄悄发芽，所有努力都有甜甜的回响。' },
  { title: '第三份惊喜 · 岁岁平安', body: '天冷的时候记得多穿一点，照顾好自己。愿你三餐四季都顺心，平安喜乐，永远保持心里那份明亮。' },
  { title: '第四份惊喜 · 浪漫时刻', body: '圣诞老人跨越雪山送来这棵树，而我想把整个冬天最温柔的一份心意，藏在这盒悄悄打开的星尘里送给你。' },
  { title: '第五份惊喜 · 自由闪耀', body: '不必追赶谁的脚步，你本身就足够耀眼。愿你永远自在、勇敢、明媚，去奔赴所有让你心动的人和风景。' },
  { title: '第六份惊喜 · 温暖相伴', body: '不管窗外有没有下雪，只要抬头看看这片夜空，希望你都能想起：有人一直真心盼着你开心。' },
  { title: '第七份惊喜 · 专属约定', body: '圣诞快乐，QQ 馨！愿今年、明年、以后的每一个冬天，都有新的美好与惊喜，准时来到你身边。' },
];
const baseGiftSpecs = [
  { ang: 0.32, dist: 3.18, size: 0.66, mat: purple, rib: goldSatin, rot: 0.4 },
  { ang: 1.15, dist: 3.10, size: 0.52, mat: ruby, rib: goldSatin, rot: 1.1 },
  { ang: 2.02, dist: 2.85, size: 0.60, mat: royalBlue, rib: satin, rot: -0.6 },
  { ang: 2.85, dist: 3.18, size: 0.48, mat: pearlWhite, rib: goldSatin, rot: 0.8 },
  { ang: 3.72, dist: 2.78, size: 0.56, mat: plum, rib: satin, rot: 1.5 },
  { ang: 4.65, dist: 3.05, size: 0.50, mat: purple, rib: satin, rot: -1.2 },
  { ang: 5.52, dist: 2.88, size: 0.46, mat: royalBlue, rib: goldSatin, rot: 0.2 },
];
const baseGiftsGroup = group(scene, center.x, -0.04, center.z);
const baseGiftHitTargets = [];
const baseGifts = baseGiftSpecs.map((spec, idx) => {
  const built = parcel(baseGiftsGroup, spec.size, spec.mat, spec.rib, idx % 2 === 0);
  const p = built.g;
  p.position.set(Math.cos(spec.ang) * spec.dist, 0, Math.sin(spec.ang) * spec.dist);
  p.rotation.y = spec.rot;
  p.visible = false;
  // Invisible slightly generous hit sphere for easy clicking
  const hit = new T.Mesh(
    new T.SphereGeometry(spec.size * 0.92, 8, 8),
    new T.MeshBasicMaterial({ visible: false })
  );
  hit.position.y = spec.size * 0.48;
  hit.userData.giftIndex = idx;
  hit.userData.keepHit = true;
  p.add(hit);
  baseGiftHitTargets.push(hit);
  return {
    g: p,
    lid: built.lid,
    size: spec.size,
    mat: spec.mat,
    rib: spec.rib,
    baseY: 0,
    delay: idx * 0.14,
    opened: false,
    openProgress: 0,
    nudgeTime: -99,
    ang: spec.ang,
    dist: spec.dist,
    note: giftNotes[idx],
    index: idx,
  };
});
let hoveredGiftIndex = -1;

// Invisible cone hit target for clicking the Christmas tree so QQxin can walk over and light it up!
const treeHitMesh = new T.Mesh(
  new T.ConeGeometry(3.05, 8.6, 12),
  new T.MeshBasicMaterial({ visible: false })
);
treeHitMesh.position.set(center.x, 4.3, center.z);
scene.add(treeHitMesh);

// ============================================================
// 5.4. CHIBI Q-VERSION QQ-XIN FIGURE (SCULTA 3D + AUTONOMOUS WORLD INTERACTION)
// ============================================================
const qqxinGroup = group(scene, center.x - 3.25, -0.04, center.z + 2.65);
qqxinGroup.rotation.y = 0.36;
qqxinGroup.visible = false;
const qqxinLight = new T.PointLight('#fff0e8', 0, 4.2, 1.9);
qqxinLight.position.set(center.x - 2.9, 1.8, center.z + 3.8);
scene.add(qqxinLight);
const qqxinHitMesh = new T.Mesh(
  new T.CapsuleGeometry(0.45, 0.95, 6, 10),
  new T.MeshBasicMaterial({ visible: false })
);
qqxinHitMesh.position.y = 0.95;
qqxinGroup.add(qqxinHitMesh);
let qqxinEyes = [];
let qqxinArmParts = [];
let qqxinJumpTime = -99;
let qqxinHovered = false;
let knock1Fired = false, knock2Fired = false, snowmanGreetFired = false;
let qqxinLookYaw = 0.36;
let qqxinLookPitch = 0;
let qqxinReactUntil = -99;
let qqxinTargetYaw = 0.36;
let qqxinTargetPitch = 0;

// Autonomous & user-triggered walking + multi-element interaction state machine
const qqxinWorldPos = V(center.x - 3.25, -0.04, center.z + 2.65);
let qqxinStateInit = false;
let qqxinWalkPhase = 0;
let qqxinNextAutoAt = 42.5;
let qqxinAutoCycle = 0;
const qqxinAct = {
  kind: 'idle',        // 'idle' | 'tree' | 'snowman' | 'gift' | 'home' | 'sky'
  dest: V(center.x - 3.25, -0.04, center.z + 2.65),
  lookAt: V(center.x, 2.0, center.z),
  arrived: true,
  arriveAt: -99,
  endAt: -99,
  actionFired: false,
  giftIdx: -1,
  bubble: '',
};

function commandQQxin(kind, dest, lookAt, nowSec, bubble = '', giftIdx = -1, holdSec = 3.6) {
  qqxinAct.kind = kind;
  qqxinAct.dest.copy(dest);
  qqxinAct.lookAt.copy(lookAt);
  qqxinAct.arrived = false;
  qqxinAct.arriveAt = -99;
  qqxinAct.endAt = nowSec + holdSec + 5.0;
  qqxinAct.actionFired = false;
  qqxinAct.giftIdx = giftIdx;
  qqxinAct.bubble = bubble;
  qqxinNextAutoAt = nowSec + holdSec + 8.5;
}

function getGiftStandPos(idx) {
  const bg = baseGifts[idx];
  const r = Math.max(4.05, bg.dist + 0.98);
  // Clamp angle to front semicircle so she stays clearly visible to the viewer
  const ang = bg.ang;
  return V(center.x + Math.cos(ang) * r, -0.04, center.z + Math.sin(ang) * r);
}

function reactQQxinTo(worldPos, nowSec, doHop = false, bubbleText = '') {
  const dx = worldPos.x - qqxinWorldPos.x;
  const dz = worldPos.z - qqxinWorldPos.z;
  const dy = worldPos.y - (qqxinWorldPos.y + 1.2);
  const horiz = Math.max(0.5, Math.hypot(dx, dz));
  qqxinTargetYaw = Math.atan2(dx, dz);
  qqxinTargetPitch = clamp(Math.atan2(dy, horiz) * 0.6) * -0.42;
  qqxinReactUntil = nowSec + 2.8;
  if (doHop) qqxinJumpTime = nowSec;
}

let qqxinRig = null;

// High-craft 1024x1024 hand-painted porcelain anime/Nendoroid face texture matching QQxin's reference photo
const qqxinFaceCanvas = document.createElement('canvas');
qqxinFaceCanvas.width = 1024;
qqxinFaceCanvas.height = 1024;
const qqxinFaceCtx = qqxinFaceCanvas.getContext('2d');
const qqxinFaceTex = new T.CanvasTexture(qqxinFaceCanvas);
qqxinFaceTex.colorSpace = T.SRGBColorSpace;
qqxinFaceTex.anisotropy = 4;
let lastQQxinBlink = -1;

function drawQQxinFace(blinkAmt = 0) {
  const ctx = qqxinFaceCtx;
  const W = 1024, H = 1024;
  // Golden Nendoroid chibi face layout (cylindrical UV aspect ~3.1:1 Y:X):
  // Bangs end at ~y=545; BIG expressive eyes centered at y=678; soft rosy cheeks at y=792; sweet smile at y=862.

  // 1. Warm soft porcelain-peach base skin (calibrated below bloom threshold for zero washout)
  const bg = ctx.createLinearGradient(0, 260, 0, H);
  bg.addColorStop(0.0, '#ecc6b8');
  bg.addColorStop(0.35, '#f7d8ca');
  bg.addColorStop(0.78, '#f3d0c0');
  bg.addColorStop(1.0, '#e2b6a6');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle soft forehead shadow right under the bangs for 3D depth!
  const bangShad = ctx.createLinearGradient(0, 480, 0, 585);
  bangShad.addColorStop(0, 'rgba(138, 86, 82, 0.24)');
  bangShad.addColorStop(1, 'rgba(138, 86, 82, 0)');
  ctx.fillStyle = bangShad;
  ctx.fillRect(320, 480, 384, 105);

  // Airbrushed rosy-peach cheek blush right under outer eye corners
  for (const [bx, by, rx, ry, alpha] of [
    [422, 796, 40, 56, 0.62],
    [602, 796, 40, 56, 0.62],
    [512, 756, 15, 22, 0.18],
  ]) {
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, rx);
    g.addColorStop(0, `rgba(255, 110, 128, ${alpha})`);
    g.addColorStop(0.55, `rgba(255, 148, 158, ${alpha * 0.44})`);
    g.addColorStop(1, 'rgba(255, 178, 186, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, tau);
    ctx.fill();
    ctx.restore();
  }

  // 2. Soft feathered dark-brown eyebrows peeking gently above the eyes
  ctx.strokeStyle = 'rgba(42, 24, 28, 0.72)';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  for (const dir of [-1, 1]) {
    const cx = 512 + dir * 58;
    ctx.beginPath();
    ctx.moveTo(cx - dir * 24, 548);
    ctx.quadraticCurveTo(cx + dir * 2, 524, cx + dir * 28, 550);
    ctx.stroke();
  }

  // 3. BIG ADORABLE NENDOROID DARK-CHOCOLATE ALMOND EYES (matching QQxin's photo!)
  const openH = Math.max(0.03, 1 - blinkAmt);
  for (const dir of [-1, 1]) {
    const ex = 512 + dir * 61;
    const ey = 678;
    const rx = 41;
    const ry = 104 * openH;

    // Subtle soft lower-lid aegyo-sal contour
    ctx.strokeStyle = 'rgba(196, 122, 118, 0.38)';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(ex - dir * 24, ey + 114);
    ctx.quadraticCurveTo(ex, ey + 130, ex + dir * 26, ey + 112);
    ctx.stroke();

    if (blinkAmt < 0.84) {
      ctx.save();
      // Big expressive almond eye clip
      ctx.beginPath();
      ctx.moveTo(ex - dir * rx, ey + 12);
      ctx.bezierCurveTo(ex - dir * rx * 0.58, ey - ry * 1.14, ex + dir * rx * 0.58, ey - ry * 1.12, ex + dir * rx, ey + 6);
      ctx.bezierCurveTo(ex + dir * rx * 0.52, ey + ry * 0.96, ex - dir * rx * 0.52, ey + ry * 0.96, ex - dir * rx, ey + 12);
      ctx.closePath();
      ctx.clip();

      // Sclera with delicate top lavender-grey eyelid shadow
      const scl = ctx.createLinearGradient(0, ey - ry, 0, ey + ry);
      scl.addColorStop(0.0, '#c6c0dc');
      scl.addColorStop(0.28, '#faf8ff');
      scl.addColorStop(1.0, '#fffdfd');
      ctx.fillStyle = scl;
      ctx.fillRect(ex - rx - 4, ey - ry - 4, rx * 2 + 8, ry * 2 + 8);

      // HUGE rich dark-chocolate -> warm-chestnut anime iris
      const irX = 30, irY = 88;
      ctx.save();
      ctx.translate(ex + dir * 1.5, ey + 4);
      ctx.scale(1, irY / irX);
      const irisG = ctx.createRadialGradient(0, 1, 2, 0, 0, irX);
      irisG.addColorStop(0.0, '#070305');
      irisG.addColorStop(0.42, '#1a0c10');
      irisG.addColorStop(0.75, '#542c28');
      irisG.addColorStop(0.92, '#221014');
      irisG.addColorStop(1.0, '#0e0608');
      ctx.fillStyle = irisG;
      ctx.beginPath();
      ctx.arc(0, 0, irX, 0, tau);
      ctx.fill();

      // Warm lower-iris luminous honey-chestnut crescent glow
      const glowG = ctx.createRadialGradient(0, 14, 1, 0, 14, 17);
      glowG.addColorStop(0, 'rgba(226, 148, 122, 0.80)');
      glowG.addColorStop(1, 'rgba(226, 148, 122, 0)');
      ctx.fillStyle = glowG;
      ctx.beginPath();
      ctx.arc(0, 14, 17, 0, tau);
      ctx.fill();

      // Deep glossy pupil
      ctx.fillStyle = '#050204';
      ctx.beginPath();
      ctx.arc(0, -1, 13.5, 0, tau);
      ctx.fill();
      ctx.restore();

      // BIG sparkling starlight catchlights (classic Nendoroid shine!)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.98)';
      ctx.beginPath();
      ctx.ellipse(ex - 10, ey - 32 * openH, 10.0, 26 * Math.max(0.45, openH), -0.15, 0, tau);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 250, 255, 0.92)';
      ctx.beginPath();
      ctx.ellipse(ex + 12, ey + 34 * openH, 5.2, 13 * Math.max(0.45, openH), 0, 0, tau);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 232, 240, 0.72)';
      ctx.beginPath();
      ctx.ellipse(ex - 15, ey + 18 * openH, 3.0, 7.5 * Math.max(0.45, openH), 0, 0, tau);
      ctx.fill();
      ctx.restore();

      // Lush glossy black winged upper eyeliner + cute upturned cat-eye flick
      ctx.strokeStyle = '#12090d';
      ctx.lineWidth = 15.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - dir * (rx + 1), ey + 8);
      ctx.bezierCurveTo(ex - dir * rx * 0.58, ey - ry * 1.18, ex + dir * rx * 0.58, ey - ry * 1.15, ex + dir * (rx + 10), ey - 10);
      ctx.stroke();

      // Delicate double-eyelid crease line
      ctx.strokeStyle = 'rgba(148, 86, 84, 0.48)';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(ex - dir * 28, ey - ry * 0.92 - 16);
      ctx.quadraticCurveTo(ex + dir * 3, ey - ry * 1.16 - 28, ex + dir * 32, ey - ry * 0.68 - 14);
      ctx.stroke();

      // Soft lower lash line
      ctx.strokeStyle = 'rgba(56, 32, 36, 0.55)';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(ex - dir * 22, ey + ry * 0.90 + 4);
      ctx.quadraticCurveTo(ex + dir * 3, ey + ry * 1.0 + 7, ex + dir * 30, ey + ry * 0.66);
      ctx.stroke();
    } else {
      // Graceful happy smiling closed-eye lashes during blink
      ctx.strokeStyle = '#140a0e';
      ctx.lineWidth = 14.0;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - dir * 34, ey + 10);
      ctx.quadraticCurveTo(ex, ey + 44, ex + dir * 42, ey + 4);
      ctx.stroke();
    }
  }

  // 4. Sweet tiny Korean-style rosy gradient smile lips right below nose!
  ctx.save();
  ctx.translate(512, 862);
  ctx.scale(1, 1.55);
  const lipG = ctx.createRadialGradient(0, 0, 2, 0, 0, 24);
  lipG.addColorStop(0.0, 'rgba(226, 72, 100, 0.96)');
  lipG.addColorStop(0.55, 'rgba(240, 118, 138, 0.72)');
  lipG.addColorStop(1.0, 'rgba(255, 190, 196, 0.0)');
  ctx.fillStyle = lipG;
  ctx.beginPath();
  ctx.arc(0, 0, 24, 0, tau);
  ctx.fill();
  ctx.restore();

  // Cute gentle happy smile curve
  ctx.strokeStyle = 'rgba(162, 48, 72, 0.86)';
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(489, 854);
  ctx.quadraticCurveTo(512, 876, 535, 854);
  ctx.stroke();

  // Glossy lower lip highlight dot
  ctx.fillStyle = 'rgba(255, 244, 248, 0.78)';
  ctx.beginPath();
  ctx.ellipse(512, 876, 8, 8, 0, 0, tau);
  ctx.fill();

  qqxinFaceTex.needsUpdate = true;
}
drawQQxinFace(0);

// Procedural silky vertical hair-strand bump texture for realistic anime hair sheen
const hairStrandBumpTex = (() => {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#808080';
  g.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 2) {
    const v = 104 + Math.floor(Math.sin(x * 0.75) * 26 + (Math.sin(x * 2.1) * 14));
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(x, 0, 2, 256);
  }
  const tex = new T.CanvasTexture(c);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(6, 2);
  return tex;
})();

// Procedural warm winter-tweed tartan plaid texture for QQxin's 20-pleat skirt
const skirtPlaidTex = (() => {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#8b6352';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = 'rgba(246, 232, 214, 0.34)';
  for (let i = 0; i < 256; i += 32) {
    g.fillRect(i, 0, 6, 256);
    g.fillRect(0, i, 256, 6);
  }
  g.fillStyle = 'rgba(168, 42, 54, 0.36)';
  for (let i = 14; i < 256; i += 32) {
    g.fillRect(i, 0, 4, 256);
    g.fillRect(0, i, 256, 4);
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(5, 2);
  return tex;
})();

function prepareQQxin(model) {
  const bounds = new T.Box3().setFromObject(model);
  const scale = 1.85 / Math.max(0.1, bounds.max.y - bounds.min.y);
  qqxinEyes = [];
  qqxinArmParts = [];

  // Build a true anatomical multi-joint skeletal rig in model-local coordinates (Y-up, +Z front)
  const rigRoot = new T.Group();
  rigRoot.scale.setScalar(scale);
  rigRoot.position.y = -bounds.min.y * scale;

  const pLegL = V(-0.094, 0.39, 0);
  const pLegR = V( 0.094, 0.39, 0);
  const pTorso = V(0, 0.57, 0);
  const pSkirt = V(0, 0.57, 0);
  const pArmL = V(-0.152, 0.812, 0);
  const pArmR = V( 0.152, 0.812, 0);
  const pHead = V(0, 0.955, 0);
  const pHairBack = V(0, 1.24, -0.15);
  const pSideLockL = V(-0.17, 1.30, 0.08);
  const pSideLockR = V( 0.17, 1.30, 0.08);

  const legL = new T.Group(); legL.position.copy(pLegL); rigRoot.add(legL);
  const legR = new T.Group(); legR.position.copy(pLegR); rigRoot.add(legR);
  const torso = new T.Group(); torso.position.copy(pTorso); rigRoot.add(torso);
  const skirt = new T.Group(); skirt.position.set(0, 0, 0); torso.add(skirt);
  const armL = new T.Group(); armL.position.copy(pArmL).sub(pTorso); torso.add(armL);
  const armR = new T.Group(); armR.position.copy(pArmR).sub(pTorso); torso.add(armR);
  const head = new T.Group(); head.position.copy(pHead).sub(pTorso); torso.add(head);
  const hairBack = new T.Group(); hairBack.position.copy(pHairBack).sub(pHead); head.add(hairBack);
  const sideLockL = new T.Group(); sideLockL.position.copy(pSideLockL).sub(pHead); head.add(sideLockL);
  const sideLockR = new T.Group(); sideLockR.position.copy(pSideLockR).sub(pHead); head.add(sideLockR);

  const meshes = [];
  model.traverse(node => { if (node.isMesh) meshes.push(node); });

  for (const node of meshes) {
    const rawName = (node.name || '').toLowerCase();
    const matName = (node.material?.name || '').toLowerCase();
    const name = rawName + ' ' + matName;

    node.geometry = node.geometry.clone();

    // Generate exact cylindrical front-face UVs for the smooth porcelain head BEFORE translating to head pivot!
    if (rawName === 'head') {
      node.geometry.computeBoundingBox();
      const hb = node.geometry.boundingBox;
      const posAttr = node.geometry.attributes.position;
      const uvArr = new Float32Array(posAttr.count * 2);
      const hSpan = Math.max(0.01, hb.max.y - hb.min.y);
      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i);
        const vy = posAttr.getY(i);
        const vz = posAttr.getZ(i);
        const u = 0.5 + (Math.atan2(vx, vz) / Math.PI) * 0.5;
        const v = (vy - hb.min.y) / hSpan;
        uvArr[i * 2] = u;
        uvArr[i * 2 + 1] = v;
      }
      node.geometry.setAttribute('uv', new T.BufferAttribute(uvArr, 2));
      node.material = new T.MeshPhysicalMaterial({
        map: qqxinFaceTex,
        emissive: '#301410',
        emissiveIntensity: 0.06,
        roughness: 0.42,
        clearcoat: 0.08,
        clearcoatRoughness: 0.50,
        sheen: 0.35,
        sheenColor: new T.Color('#ffd8cc'),
      });
    } else if (node.material) {
      if (name.includes('hair')) {
        // Soft silky satin-matte ebony hair (zero harsh plastic glare!)
        node.material = new T.MeshPhysicalMaterial({
          color: '#191320',
          roughness: 0.44,
          metalness: 0.04,
          clearcoat: 0.14,
          clearcoatRoughness: 0.38,
          sheen: 0.58,
          sheenRoughness: 0.45,
          sheenColor: new T.Color('#7466b2'),
          bumpMap: hairStrandBumpTex,
          bumpScale: 0.008,
        });
      } else if (name.includes('sweater') || name.includes('sleeve')) {
        node.material = new T.MeshPhysicalMaterial({
          color: '#e2d7c2',
          roughness: 0.84,
          metalness: 0.01,
          sheen: 0.45,
          sheenColor: new T.Color('#fff7e8'),
          bumpMap: knitBumpTex,
          bumpScale: 0.026,
        });
      } else if (name.includes('waist')) {
        node.material = new T.MeshPhysicalMaterial({
          color: '#c23a46',
          roughness: 0.54,
          sheen: 0.62,
          sheenColor: new T.Color('#ff9aa6'),
        });
      } else if (name.includes('skirt')) {
        node.material = new T.MeshPhysicalMaterial({
          map: skirtPlaidTex,
          roughness: 0.70,
          sheen: 0.55,
          sheenColor: new T.Color('#ebd8cc'),
          bumpMap: velvetBumpTex,
          bumpScale: 0.012,
        });
      } else if (name.includes('boot_camel')) {
        node.material = node.material.clone();
        node.material.bumpMap = velvetBumpTex;
        node.material.bumpScale = 0.015;
      } else if (name.includes('skin') || name.includes('hand')) {
        node.material = new T.MeshPhysicalMaterial({
          color: '#ffe4d8',
          emissive: '#381814',
          emissiveIntensity: 0.15,
          roughness: 0.42,
          sheen: 0.45,
          sheenColor: new T.Color('#ffd8cc'),
        });
      } else if (name.includes('earring') || name.includes('silver')) {
        node.material = new T.MeshStandardMaterial({
          color: '#eef6ff',
          emissive: '#b8d8ff',
          emissiveIntensity: 0.48,
          metalness: 0.95,
          roughness: 0.08,
        });
      }
    }

    // Determine target joint group and pivot
    let parentJoint = torso;
    let pivot = pTorso;
    if (rawName.includes('leg_l') || rawName.includes('boot_l') || rawName.includes('boot_sole_l') || rawName.includes('boot_cuff_l') || rawName.includes('boot_bow_l')) {
      parentJoint = legL; pivot = pLegL;
    } else if (rawName.includes('leg_r') || rawName.includes('boot_r') || rawName.includes('boot_sole_r') || rawName.includes('boot_cuff_r') || rawName.includes('boot_bow_r')) {
      parentJoint = legR; pivot = pLegR;
    } else if (rawName.includes('arm_l')) {
      parentJoint = armL; pivot = pArmL;
    } else if (rawName.includes('arm_r')) {
      parentJoint = armR; pivot = pArmR;
    } else if (rawName === 'skirt') {
      parentJoint = skirt; pivot = pSkirt;
    } else if (rawName === 'hair_back') {
      parentJoint = hairBack; pivot = pHairBack;
    } else if (rawName === 'side_lock_l') {
      parentJoint = sideLockL; pivot = pSideLockL;
    } else if (rawName === 'side_lock_r') {
      parentJoint = sideLockR; pivot = pSideLockR;
    } else if (
      rawName === 'head' || rawName === 'hair_crown' || rawName === 'bangs' ||
      rawName === 'ears' || rawName === 'earrings' || rawName === 'nose'
    ) {
      parentJoint = head; pivot = pHead;
    }

    node.geometry.translate(-pivot.x, -pivot.y, -pivot.z);
    node.position.set(0, 0, 0);
    parentJoint.add(node);
  }

  // Delicate glowing crystal snowflake hairclip mounted directly onto rig.head so it tilts with her head!
  const clipGroup = new T.Group();
  clipGroup.position.set(0.16, 1.33 - pHead.y, 0.13);
  clipGroup.rotation.set(0.2, 0.5, -0.35);
  const clipMat = new T.MeshStandardMaterial({ color: '#eef6ff', emissive: '#a8d4ff', emissiveIntensity: 1.4, metalness: 0.6, roughness: 0.15 });
  for (let k = 0; k < 3; k++) {
    const bar = new T.Mesh(new T.BoxGeometry(0.088, 0.011, 0.010), clipMat);
    bar.rotation.z = (k * Math.PI) / 3;
    clipGroup.add(bar);
  }
  const clipGem = new T.Mesh(new T.OctahedronGeometry(0.018, 0), gold);
  clipGroup.add(clipGem);
  head.add(clipGroup);

  qqxinRig = { root: rigRoot, torso, head, hairBack, sideLockL, sideLockR, skirt, armL, armR, legL, legR };
  qqxinGroup.add(rigRoot);
}

// ============================================================
// 5.45. POST-FINALE WINTER MAGIC: RADIAL SNOW WAVE, SNOW DEEPENING & SPIRAL SNOWMAN SUMMON
// ============================================================
const snowWaveStart = 31.15;
const snowDeepenStart = 32.1;
const snowDeepenEnd = 35.1;
const spiralStart = 34.7;
const snowmanSummonStart = 36.5;
const snowmanBaseOffset = V(2.18, -0.04, 3.85);

const snowmanGroup = group(scene, center.x + snowmanBaseOffset.x, -0.04, center.z + snowmanBaseOffset.z);
snowmanGroup.rotation.y = -0.42;
snowmanGroup.visible = false;
const snowmanLight = new T.PointLight('#dff0ff', 0, 4.8, 1.8);
snowmanLight.position.set(center.x + 3.6, 1.8, center.z + 3.2);
scene.add(snowmanLight);
const snowmanHitMesh = new T.Mesh(
  new T.CapsuleGeometry(0.52, 0.95, 6, 10),
  new T.MeshBasicMaterial({ visible: false })
);
snowmanHitMesh.position.y = 0.95;
snowmanGroup.add(snowmanHitMesh);
let snowmanJumpTime = -99;
let snowmanHovered = false;

function prepareSnowman(model) {
  const bounds = new T.Box3().setFromObject(model);
  const scale = 1.92 / Math.max(0.1, bounds.max.y - bounds.min.y);
  model.scale.setScalar(scale);
  model.position.y = -bounds.min.y * scale;
  model.traverse(node => {
    if (!node.isMesh || !node.material) return;
    const nm = (node.name + ' ' + (node.material.name || '')).toLowerCase();
    if (nm.includes('snow') || nm.includes('ball')) {
      node.material = new T.MeshPhysicalMaterial({
        color: '#f2f7ff',
        roughness: 0.58,
        metalness: 0.02,
        clearcoat: 0.22,
        clearcoatRoughness: 0.42,
        sheen: 0.45,
        sheenColor: new T.Color('#dceeff'),
        bumpMap: snowBumpTex,
        bumpScale: 0.026,
      });
    } else if (nm.includes('scarf') || nm.includes('mitten')) {
      node.material = node.material.clone();
      node.material.bumpMap = knitBumpTex;
      node.material.bumpScale = 0.022;
    } else if (nm.includes('hat_black') || nm.includes('hat_crown') || nm.includes('hat_brim')) {
      node.material = node.material.clone();
      node.material.bumpMap = velvetBumpTex;
      node.material.bumpScale = 0.014;
      node.material.roughness = 0.54;
    } else if (nm.includes('mini_lantern_glow')) {
      node.material = new T.MeshStandardMaterial({
        color: '#ffefc4',
        emissive: '#ffb24a',
        emissiveIntensity: 2.4,
        roughness: 0.14,
      });
    } else if (nm.includes('twig') || nm.includes('arms') || nm.includes('brows')) {
      node.material = node.material.clone();
      node.material.bumpMap = woodBumpTex;
      node.material.bumpScale = 0.025;
    } else {
      node.material = node.material.clone();
    }
  });
  // Warm Christmas glow halo around the snowman's dangling mini lantern!
  const lanternHalo = new T.Sprite(new T.SpriteMaterial({
    map: glowMap,
    color: '#ffbe62',
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    blending: T.AdditiveBlending,
    toneMapped: false,
  }));
  lanternHalo.position.set(-0.62 * scale, (0.96 - bounds.min.y) * scale, 0.12 * scale);
  lanternHalo.scale.setScalar(0.72);
  snowmanGroup.add(lanternHalo);
  snowmanGroup.add(model);
}

// ============================================================
// 5.46. GRAND FINALE CRYSTAL SNOW-GLOBE MUSIC BOX (SCULTA BAROQUE PEDESTAL + FRESNEL DOME)
// ============================================================
const globeRevealStart = 39.2;
const globeRevealEnd = 46.2;
const globeCenter = V(center.x, 4.15, center.z);
const globeRadius = 6.95;

const musicBoxGroup = group(scene, center.x, -0.04, center.z);
musicBoxGroup.visible = false;
let musicBoxKeyPivot = null;

// Engraved golden front nameplate ("To. QQ馨") on the music-box pedestal
const plaqueTex = (() => {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 160;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 512, 160);
  bg.addColorStop(0, '#1a1428');
  bg.addColorStop(0.5, '#261e3c');
  bg.addColorStop(1, '#181226');
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 160);
  g.strokeStyle = 'rgba(244, 212, 138, 0.72)';
  g.lineWidth = 4;
  g.strokeRect(10, 10, 492, 140);
  g.fillStyle = '#f8e0a8';
  g.font = '600 62px "Songti SC", "Noto Serif CJK SC", Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('✦ To. QQ馨 ✦', 256, 82);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
})();

const musicBoxLight = new T.PointLight('#ffdfaa', 0, 18, 1.5);
musicBoxLight.position.set(center.x + 2.5, -1.2, center.z + 10.5);
scene.add(musicBoxLight);

function prepareMusicBox(model) {
  const meshes = [];
  model.traverse(n => { if (n.isMesh) meshes.push(n); });
  for (const node of meshes) {
    const nm = (node.name + ' ' + (node.material?.name || '')).toLowerCase();
    if (nm.includes('gold') || nm.includes('brass')) {
      node.material = new T.MeshStandardMaterial({
        color: '#f2ca74',
        metalness: 0.90,
        roughness: 0.22,
        bumpMap: goldBumpTex,
        bumpScale: 0.012,
      });
    } else if (nm.includes('pedestal')) {
      node.material = new T.MeshPhysicalMaterial({
        color: '#1b1428',
        roughness: 0.30,
        metalness: 0.14,
        clearcoat: 0.72,
        clearcoatRoughness: 0.18,
      });
    }
    if (nm.includes('windup_key')) {
      // Re-center wind-up key around its right-side shaft axis (x=5.86, y=-1.12, z=0) so it spins smoothly!
      const pivotPos = V(5.86, -1.12, 0);
      node.geometry = node.geometry.clone();
      node.geometry.translate(-pivotPos.x, -pivotPos.y, -pivotPos.z);
      node.position.set(0, 0, 0);
      musicBoxKeyPivot = new T.Group();
      musicBoxKeyPivot.position.copy(pivotPos);
      musicBoxKeyPivot.add(node);
      musicBoxGroup.add(musicBoxKeyPivot);
    } else {
      musicBoxGroup.add(node);
    }
  }
  // Mount the engraved golden "To. QQ馨" nameplate right onto the front plaque inset
  const plaqueMesh = new T.Mesh(
    new T.PlaneGeometry(2.14, 0.64),
    new T.MeshStandardMaterial({
      map: plaqueTex,
      emissiveMap: plaqueTex,
      emissive: '#ffe4a8',
      emissiveIntensity: 0.45,
      roughness: 0.28,
      metalness: 0.35,
    })
  );
  plaqueMesh.position.set(0, -1.05, 5.99);
  musicBoxGroup.add(plaqueMesh);
}

// Crystal Snow-Globe Glass Dome (trimmed seamlessly at y = -0.04 where it meets the gold bezel!)
const globeThetaMax = Math.acos(-4.19 / globeRadius);
const globeGlassGeo = new T.SphereGeometry(globeRadius, 72, 48, 0, tau, 0, globeThetaMax);
const globeGlassMat = new T.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  side: T.FrontSide,
  uniforms: {
    time: { value: 0 },
    reveal: { value: 0 },
  },
  vertexShader: `
    varying vec3 vWorldPos;
    varying vec3 vWorldNormal;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      vWorldNormal = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: `
    varying vec3 vWorldPos;
    varying vec3 vWorldNormal;
    uniform float time, reveal;
    void main() {
      vec3 N = normalize(vWorldNormal);
      vec3 V = normalize(cameraPosition - vWorldPos);
      float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
      // Ultra-clear center, luminous pearlescent icy-blue & champagne Fresnel glass rim!
      float rim = pow(max(0.0, 1.0 - ndv), 2.8);
      float sharpRim = pow(max(0.0, 1.0 - ndv), 6.2);

      // Curved studio-window specular reflection arcs on upper-left & subtle lower-right bounce
      vec3 L1 = normalize(vec3(-0.55, 0.72, 0.42));
      vec3 H1 = normalize(L1 + V);
      float spec1 = pow(max(0.0, dot(N, H1)), 42.0) * 0.92;
      float broadArc = pow(max(0.0, dot(N, H1)), 9.0) * 0.16;

      vec3 L2 = normalize(vec3(0.62, -0.18, 0.76));
      vec3 H2 = normalize(L2 + V);
      float spec2 = pow(max(0.0, dot(N, H2)), 28.0) * 0.42;

      // Subtle animated prismatic glass shimmer along the sphere rim
      float shimmer = 0.5 + 0.5 * sin(vWorldPos.y * 2.2 - time * 1.1 + vWorldPos.x * 1.3);
      vec3 rimCol = mix(vec3(0.76, 0.88, 1.0), vec3(1.0, 0.91, 0.74), shimmer * 0.42);
      vec3 col = rimCol * (rim * 0.68 + sharpRim * 0.85)
               + vec3(0.95, 0.98, 1.0) * (spec1 + broadArc)
               + vec3(1.0, 0.86, 0.64) * spec2;

      float alpha = clamp(0.022 + rim * 0.46 + sharpRim * 0.42 + spec1 * 0.65 + spec2 * 0.30 + broadArc * 0.25, 0.0, 0.92) * reveal;
      gl_FragColor = vec4(col, alpha);
    }
  `,
});
const globeGlass = new T.Mesh(globeGlassGeo, globeGlassMat);
globeGlass.position.copy(globeCenter);
globeGlass.renderOrder = 25;
globeGlass.visible = false;
// Non-blocking raycast so users can click gifts, QQxin, Snowman & Christmas tree inside the snow globe!
globeGlass.raycast = () => {};
scene.add(globeGlass);

let globeZoomTarget = 0;
let globeZoom = 0;

// Expanding crystalline snow wave rings radiating out from the Christmas tree center
const snowWaveRingA = mesh(scene, new T.TorusGeometry(1, 0.025, 8, 120), new T.MeshBasicMaterial({
  color: '#e5f3ff',
  transparent: true,
  opacity: 0,
  depthWrite: false,
  blending: T.AdditiveBlending,
}), center.x, 0.08, center.z);
snowWaveRingA.rotation.x = -Math.PI * 0.5;
snowWaveRingA.visible = false;

const snowWaveRingB = mesh(scene, new T.TorusGeometry(1, 0.016, 8, 120), new T.MeshBasicMaterial({
  color: '#b8dcff',
  transparent: true,
  opacity: 0,
  depthWrite: false,
  blending: T.AdditiveBlending,
}), center.x, 0.14, center.z);
snowWaveRingB.rotation.x = -Math.PI * 0.5;
snowWaveRingB.visible = false;

// 850 radial crystalline snowflakes bursting outward from the Christmas tree
const radialSnowBurst = particleCloud(Array.from({ length: 850 }, (_, i) => ({
  angle: (i / 850) * tau + (random() - 0.5) * 0.14,
  speed: 4.5 + random() * 11.5,
  y0: 0.4 + random() * 5.8,
  lift: (random() - 0.32) * 2.2,
  delay: random() * 0.72,
  phase: random() * tau,
  size: 0.11 + random() * 0.22,
  color: i % 4 === 0 ? 0 : 4,
  kind: 0.9,
})), 'snow');

// 650 extra deepened winter snowstorm flakes that fade in as the winter snow element intensifies
const deepSnow = particleCloud(Array.from({ length: 650 }, () => ({
  x: (random() - 0.5) * 46,
  z: (random() - 0.5) * 46,
  y: random() * 22,
  phase: random() * tau,
  drift: 0.5 + random() * 0.9,
  size: 0.13 + random() * 0.22,
  color: 4,
  kind: 0.92,
})), 'snow');

// 4 intertwined spiraling columns of upward snowflakes summoning the 3D Snowman!
const snowmanSpiral = particleCloud(Array.from({ length: 420 }, (_, i) => ({
  strand: i % 4,
  u: (Math.floor(i / 4)) / 105,
  phase: random() * tau,
  jitter: (random() - 0.5) * 0.16,
  size: 0.10 + random() * 0.19,
  color: i % 3 === 0 ? 0 : 4,
  kind: i % 2 === 0 ? 0.95 : 0.6,
})), 'snow');

const spiralBaseRing = mesh(scene, new T.TorusGeometry(0.95, 0.014, 8, 72), new T.MeshBasicMaterial({
  color: '#d8eeff',
  transparent: true,
  opacity: 0,
  depthWrite: false,
  blending: T.AdditiveBlending,
}), center.x + snowmanBaseOffset.x, 0.04, center.z + snowmanBaseOffset.z);
spiralBaseRing.rotation.x = -Math.PI * 0.5;
spiralBaseRing.visible = false;

// ============================================================
// 5.5. SKY WISH LANTERNS (CLICK SKY TO RELEASE) & 3D STARDUST FIREWORKS
// ============================================================
const lanternPool = [];
const lanternPaperMat = new T.MeshStandardMaterial({
  color: '#ffdf9e',
  emissive: '#ff9638',
  emissiveIntensity: 1.55,
  roughness: 0.48,
  transparent: true,
  opacity: 0.92,
  side: T.DoubleSide,
});
const lanternRimMat = new T.MeshStandardMaterial({ color: '#472a1d', roughness: 0.8 });
const lanternCoreMat = new T.MeshBasicMaterial({ color: '#fff5d6' });
const lanternGeo = new T.CylinderGeometry(0.24, 0.16, 0.48, 12, 1, true);
const lanternRimGeo = new T.TorusGeometry(0.16, 0.012, 6, 16);
const lanternFlameGeo = new T.SphereGeometry(0.055, 8, 8);

for (let i = 0; i < 12; i++) {
  const lg = new T.Group();
  lg.visible = false;
  const body = new T.Mesh(lanternGeo, lanternPaperMat);
  body.position.y = 0.24;
  lg.add(body);
  const rim = new T.Mesh(lanternRimGeo, lanternRimMat);
  rim.rotation.x = Math.PI * 0.5;
  lg.add(rim);
  const flame = new T.Mesh(lanternFlameGeo, lanternCoreMat);
  flame.position.y = 0.08;
  lg.add(flame);
  const halo = new T.Sprite(new T.SpriteMaterial({
    color: '#ffbe6b',
    map: glowMap,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    blending: T.AdditiveBlending,
    toneMapped: false,
  }));
  halo.position.y = 0.20;
  halo.scale.setScalar(1.35);
  lg.add(halo);
  scene.add(lg);
  lanternPool.push({
    g: lg,
    halo,
    active: false,
    born: 0,
    origin: V(0, 0, 0),
    driftX: 0,
    driftZ: 0,
    riseSpeed: 0.72,
    phase: random() * tau,
  });
}
let lanternCursor = 0;
function spawnWishLantern(at, nowSec) {
  const item = lanternPool[lanternCursor % lanternPool.length];
  lanternCursor++;
  item.active = true;
  item.born = nowSec;
  item.origin.copy(at);
  item.origin.y = Math.max(0.9, item.origin.y);
  item.driftX = (random() - 0.5) * 0.42;
  item.driftZ = -0.32 - random() * 0.35;
  item.riseSpeed = 0.68 + random() * 0.32;
  item.phase = random() * tau;
  item.g.position.copy(item.origin);
  item.g.scale.setScalar(0.01);
  item.g.visible = true;
  playLanternSfx();
  if (elapsed >= duration && nowSec > 31.4) {
    reactQQxinTo(V(at.x, at.y + 3.5, at.z), nowSec, false, '星愿灯飞向极光啦 ✨');
  }
}

// Background Multi-Shape 3D Stardust Fireworks (Chrysanthemum, Dual Ring & Romantic Heart!)
const FW_SLOTS = 4;
const FW_PER_BURST = 168;
const fwTotal = FW_SLOTS * FW_PER_BURST;
const fwPositions = new Float32Array(fwTotal * 3);
const fwColors = new Float32Array(fwTotal * 3);
const fwSizes = new Float32Array(fwTotal);
const fwAlphas = new Float32Array(fwTotal);
const fwKinds = new Float32Array(fwTotal);
const fwGeo = new T.BufferGeometry();
fwGeo.setAttribute('position', new T.BufferAttribute(fwPositions, 3));
fwGeo.setAttribute('tint', new T.BufferAttribute(fwColors, 3));
fwGeo.setAttribute('size', new T.BufferAttribute(fwSizes, 1));
fwGeo.setAttribute('alpha', new T.BufferAttribute(fwAlphas, 1));
fwGeo.setAttribute('kind', new T.BufferAttribute(fwKinds, 1));
const fwMat = new T.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: T.AdditiveBlending,
  uniforms: { pixels: { value: 1 } },
  vertexShader: particleVertex,
  fragmentShader: particleFragment,
});
const fwPoints = new T.Points(fwGeo, fwMat);
fwPoints.frustumCulled = false;
scene.add(fwPoints);

const fwFlashLight = new T.PointLight('#ffdca8', 0, 48, 1.5);
scene.add(fwFlashLight);

const fwPaletteSets = [
  [new T.Color('#ffe09e'), new T.Color('#fff7e6'), new T.Color('#9ec4ff')], // Champagne Gold & Ice Blue
  [new T.Color('#e0b3ff'), new T.Color('#ffcfdf'), new T.Color('#ffe4a8')], // Lilac & Rose Gold
  [new T.Color('#ff9ec4'), new T.Color('#ffd0e3'), new T.Color('#fff2fa')], // Romantic Heart Pink
  [new T.Color('#8ce6ff'), new T.Color('#d2baff'), new T.Color('#ffffff')], // Aurora Cyan & Star White
];

const fwBursts = Array.from({ length: FW_SLOTS }, (_, slot) => ({
  slot,
  active: false,
  born: -99,
  launchOrigin: V(0, 0, -22),
  apex: V(0, 12, -22),
  ascendDur: 0.85,
  lifeDur: 3.1,
  particles: Array.from({ length: FW_PER_BURST }, () => ({ vx: 0, vy: 0, vz: 0, drag: 1.5, phase: random() * tau })),
}));
let fwCursor = 0;
let nextAutoFirework = 27.8;

function launchFirework(nowSec, forcedHeart = false) {
  const b = fwBursts[fwCursor % FW_SLOTS];
  fwCursor++;
  const shape = forcedHeart ? 'heart' : (fwCursor % 3 === 0 ? 'heart' : fwCursor % 2 === 0 ? 'ring' : 'sphere');
  const pal = shape === 'heart' ? fwPaletteSets[2] : fwPaletteSets[fwCursor % fwPaletteSets.length];
  const side = fwCursor % 2 === 0 ? 1 : -1;
  const x = side * (3.5 + random() * 9.5) + (random() - 0.5) * 3.0;
  const z = -16.5 - random() * 11.5;
  const y = 9.5 + random() * 4.8;
  b.active = true;
  b.born = nowSec;
  b.launchOrigin.set(x * 0.85, 0.2, z);
  b.apex.set(x, y, z);
  b.ascendDur = 0.72 + random() * 0.24;
  b.lifeDur = 3.0 + random() * 0.5;
  b.tint = pal[0];

  const baseIdx = b.slot * FW_PER_BURST;
  for (let i = 0; i < FW_PER_BURST; i++) {
    const p = b.particles[i];
    const col = pal[i % pal.length];
    col.toArray(fwColors, (baseIdx + i) * 3);
    fwKinds[baseIdx + i] = i % 3 === 0 ? 1.0 : 0.55;
    fwSizes[baseIdx + i] = i === 0 ? 0.34 : 0.11 + random() * 0.14;
    p.phase = random() * tau;

    if (shape === 'heart') {
      // 3D parametric heart shell facing the viewer
      const u = (i / FW_PER_BURST) * tau;
      const hx = 16 * Math.pow(Math.sin(u), 3) / 16;
      const hy = (13 * Math.cos(u) - 5 * Math.cos(2 * u) - 2 * Math.cos(3 * u) - Math.cos(4 * u)) / 16;
      const speed = 3.9 + (random() - 0.5) * 0.65;
      p.vx = hx * speed;
      p.vy = hy * speed + 0.5;
      p.vz = (random() - 0.5) * 1.1;
      p.drag = 1.65;
    } else if (shape === 'ring') {
      const ang = (i / FW_PER_BURST) * tau;
      const layer = i % 2 === 0 ? 4.8 : 2.9;
      const tilt = 0.45;
      p.vx = Math.cos(ang) * layer + (random() - 0.5) * 0.4;
      p.vy = Math.sin(ang) * layer * Math.cos(tilt) + (random() - 0.5) * 0.4;
      p.vz = Math.sin(ang) * layer * Math.sin(tilt) + (random() - 0.5) * 0.4;
      p.drag = 1.55;
    } else {
      const u = random() * 2 - 1;
      const theta = random() * tau;
      const rad = Math.sqrt(Math.max(0, 1 - u * u));
      const speed = 2.4 + Math.pow(random(), 0.45) * 3.8;
      p.vx = Math.cos(theta) * rad * speed;
      p.vy = u * speed;
      p.vz = Math.sin(theta) * rad * speed;
      p.drag = 1.45 + random() * 0.4;
    }
  }
  fwGeo.attributes.tint.needsUpdate = true;
  fwGeo.attributes.size.needsUpdate = true;
  fwGeo.attributes.kind.needsUpdate = true;
  if (nowSec > 31.5 && qqxinGroup.visible && (forcedHeart || (qqxinAct.arrived && (qqxinAct.kind === 'idle' || qqxinAct.kind === 'home')))) {
    reactQQxinTo(b.apex, nowSec, false, forcedHeart ? '哇，好浪漫的爱心烟花 ❤' : '');
  }
}

function updateFireworks(t) {
  // Continuously auto-launch celebratory fireworks in the night sky behind the tree once revealed
  if (t >= 27.6 && !manual && !reduced.matches && t >= nextAutoFirework) {
    launchFirework(t, false);
    nextAutoFirework = t + 2.6 + random() * 1.8;
  }
  let anyActive = false;
  let flashMax = 0;
  let flashPos = null;
  let flashCol = null;

  for (const b of fwBursts) {
    const baseIdx = b.slot * FW_PER_BURST;
    const age = t - b.born;
    if (!b.active || age < 0 || age > b.ascendDur + b.lifeDur) {
      b.active = false;
      for (let i = 0; i < FW_PER_BURST; i++) fwAlphas[baseIdx + i] = 0;
      continue;
    }
    anyActive = true;
    if (age < b.ascendDur) {
      // Ascending rocket trail
      const u = age / b.ascendDur;
      const easeU = 1 - Math.pow(1 - u, 2.2);
      for (let i = 0; i < FW_PER_BURST; i++) {
        if (i < 16) {
          const lagU = Math.max(0, easeU - i * 0.016);
          const rx = lerp(b.launchOrigin.x, b.apex.x, lagU);
          const ry = lerp(b.launchOrigin.y, b.apex.y, lagU);
          const rz = lerp(b.launchOrigin.z, b.apex.z, lagU);
          fwPositions[(baseIdx + i) * 3] = rx;
          fwPositions[(baseIdx + i) * 3 + 1] = ry;
          fwPositions[(baseIdx + i) * 3 + 2] = rz;
          fwAlphas[baseIdx + i] = (1 - i / 16) * 0.92;
        } else {
          fwAlphas[baseIdx + i] = 0;
        }
      }
    } else {
      const ba = age - b.ascendDur;
      const norm = ba / b.lifeDur;
      const flash = Math.exp(-ba * 7.0);
      if (flash > flashMax) {
        flashMax = flash;
        flashPos = b.apex;
        flashCol = b.tint;
      }
      for (let i = 0; i < FW_PER_BURST; i++) {
        const p = b.particles[i];
        const move = (1 - Math.exp(-ba * p.drag)) / p.drag;
        const px = b.apex.x + p.vx * move;
        const py = b.apex.y + p.vy * move - ba * ba * 0.62;
        const pz = b.apex.z + p.vz * move;
        fwPositions[(baseIdx + i) * 3] = px;
        fwPositions[(baseIdx + i) * 3 + 1] = py;
        fwPositions[(baseIdx + i) * 3 + 2] = pz;
        const twinkle = 0.65 + 0.35 * Math.sin(t * 14 + p.phase);
        fwAlphas[baseIdx + i] = (1 - smooth(0.32, 1.0, norm)) * twinkle * 1.1;
      }
    }
  }
  fwPoints.visible = anyActive;
  if (anyActive) {
    fwGeo.attributes.position.needsUpdate = true;
    fwGeo.attributes.alpha.needsUpdate = true;
  }
  if (flashPos && flashMax > 0.02) {
    fwFlashLight.position.copy(flashPos);
    fwFlashLight.color.copy(flashCol);
    fwFlashLight.intensity = flashMax * 28;
  } else {
    fwFlashLight.intensity = 0;
  }
}

function updateLanterns(t) {
  for (const l of lanternPool) {
    if (!l.active) continue;
    const age = t - l.born;
    if (age < 0 || age > 28) {
      l.active = false;
      l.g.visible = false;
      continue;
    }
    const pop = ease(0, 0.7, age);
    const fadeOut = 1 - ease(22, 28, age);
    const sway = Math.sin(t * 1.4 + l.phase) * 0.14;
    l.g.position.set(
      l.origin.x + l.driftX * age + Math.sin(t * 0.8 + l.phase) * 0.45,
      l.origin.y + l.riseSpeed * age,
      l.origin.z + l.driftZ * age + Math.cos(t * 0.65 + l.phase) * 0.32
    );
    l.g.rotation.set(sway * 0.5, t * 0.25 + l.phase, sway);
    l.g.scale.setScalar(pop * fadeOut);
    l.halo.material.opacity = (0.48 + 0.18 * Math.sin(t * 6.5 + l.phase)) * pop * fadeOut;
  }
}

function openGiftCard(gift) {
  gift.opened = true;
  giftBadge.textContent = `第 ${gift.index + 1} / ${baseGifts.length} 份惊喜`;
  giftTitle.textContent = gift.note.title;
  giftBody.textContent = gift.note.body;
  giftModal.classList.add('open');
  const wp = V(0, 0, 0);
  gift.g.getWorldPosition(wp);
  wp.y += gift.size * 0.85;
  sparkle = { at: wp, time: currentTime() };
  playGiftChimeSfx();
}
function closeGiftCard() {
  giftModal.classList.remove('open');
}
giftClose.onclick = closeGiftCard;
giftModal.addEventListener('click', e => { if (e.target === giftModal) closeGiftCard(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && giftModal.classList.contains('open')) closeGiftCard(); });

// ============================================================
// 6. 3D FACETED CRYSTAL TREE-TOPPER STAR + ARMILLARY GOLD RINGS
// ============================================================
function createFaceted3DStarGeometry(points = 8, outerR = 0.48, innerR = 0.17, depth = 0.16) {
  const verts = [];
  const total = points * 2;
  for (let i = 0; i < total; i++) {
    const a1 = Math.PI / 2 + (i * tau) / total;
    const a2 = Math.PI / 2 + ((i + 1) * tau) / total;
    const r1 = i % 2 === 0 ? outerR : innerR;
    const r2 = (i + 1) % 2 === 0 ? outerR : innerR;
    const x1 = Math.cos(a1) * r1, y1 = Math.sin(a1) * r1;
    const x2 = Math.cos(a2) * r2, y2 = Math.sin(a2) * r2;
    // Front facet
    verts.push(0, 0, depth, x1, y1, 0, x2, y2, 0);
    // Back facet
    verts.push(0, 0, -depth, x2, y2, 0, x1, y1, 0);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  return geo;
}

const starTopper = group(scene, center.x, treeHeight + 0.08, center.z);
const starMaterial = new T.MeshPhysicalMaterial({
  color: '#fff4de',
  emissive: '#ffd5a8',
  emissiveIntensity: 1.45,
  metalness: 0.42,
  roughness: 0.12,
  clearcoat: 1.0,
  clearcoatRoughness: 0.06,
});
const starOuter = mesh(starTopper, createFaceted3DStarGeometry(8, 0.48, 0.16, 0.16), starMaterial, 0, 0, 0);
const starInner = mesh(starTopper, createFaceted3DStarGeometry(8, 0.30, 0.11, 0.22), crystalMat, 0, 0, 0);
starInner.rotation.z = Math.PI / 8;

// Dual rotating golden armillary star-orbit rings around the topper
const starRingA = mesh(starTopper, new T.TorusGeometry(0.56, 0.011, 10, 64), gold, 0, 0, 0);
const starRingB = mesh(starTopper, new T.TorusGeometry(0.66, 0.008, 10, 64), roseGold, 0, 0, 0);
starRingA.rotation.x = Math.PI * 0.32;
starRingB.rotation.y = Math.PI * 0.42;

const starLight = new T.PointLight('#f5d4ff', 0, 8.5, 1.65);
starLight.position.set(center.x, treeHeight - 0.15, center.z);
scene.add(starLight);

// Auxiliary particle clouds (burst fragments, interactive sparkles, multi-depth snow, landing dust, dual light-runners, hoof sparks, sleigh wake)
const fragments = particleCloud(Array.from({ length: 2200 }, () => {
  const a = random() * tau;
  return {
    a,
    velocity: 0.2 + random() * 5.0,
    lift: (random() - 0.15) * 4.1,
    phase: random() * tau,
    size: 0.045 + Math.pow(random(), 2) * 0.21,
    color: random() > 0.65 ? 9 : (random() > 0.45 ? 1 : 2),
    kind: random() > 0.55 ? 0.9 : 0.2,
  };
}));

const touchStars = particleCloud(Array.from({ length: 140 }, () => {
  const angle = random() * tau, y = random() * 2 - 1;
  const radial = Math.sqrt(1 - y * y);
  return {
    x: Math.cos(angle) * radial,
    z: Math.sin(angle) * radial,
    y,
    speed: 0.35 + random() * 1.85,
    size: 0.08 + random() * 0.20,
    color: random() > 0.65 ? 9 : (random() > 0.4 ? 4 : 1),
    kind: 0.95,
  };
}));

// Multi-depth crystalline snowfall (1400 flakes)
const snow = particleCloud(Array.from({ length: 1400 }, () => {
  const big = random() > 0.72;
  return {
    x: (random() - 0.5) * 48,
    z: (random() - 0.5) * 48,
    y: random() * 21,
    phase: random() * tau,
    drift: 0.35 + random() * 0.75,
    size: big ? 0.14 + random() * 0.16 : 0.045 + Math.pow(random(), 2) * 0.11,
    color: 4,
    kind: big ? 0.85 : 0.15,
  };
}), 'snow');

// Soft dreamy foreground floating bokeh dust orbs (cinema lens atmosphere!)
const fgBokeh = particleCloud(Array.from({ length: 42 }, (_, i) => ({
  x: (random() - 0.5) * 26,
  y: 0.6 + random() * 9.5,
  z: 4.5 + random() * 11.0,
  phase: random() * tau,
  speed: 0.18 + random() * 0.35,
  size: 0.28 + random() * 0.42,
  color: i % 3 === 0 ? 3 : (i % 2 ? 0 : 1),
  kind: 0,
})));

const dust = particleCloud(Array.from({ length: 340 }, () => ({
  a: random() * tau,
  vel: 0.7 + random() * 4.4,
  lift: 0.45 + random() * 4.2,
  size: 0.055 + random() * 0.13,
  color: random() > 0.55 ? 4 : 1,
  kind: 0.65,
})));

// Dual-helix light runners racing up both garlands simultaneously
const lightRunner = particleCloud(Array.from({ length: 168 }, (_, i) => {
  const strand = i % 2;
  const idx = Math.floor(i / 2);
  return {
    strand,
    lag: idx * 0.0032,
    size: 0.14 + 0.68 * Math.pow(1 - idx / 84, 2),
    color: strand === 0 ? (idx % 3 ? 9 : 4) : (idx % 3 ? 4 : 1),
    kind: idx < 18 ? 1.0 : 0.55,
  };
}));

const hoofOffsets = [
  [-0.50, -0.38, 4.08], [0.46, -0.38, 3.92],
  [-0.50, -0.38, 2.54], [0.50, -0.38, 2.38],
  [-0.74, 0.08, 1.17], [0.74, 0.08, -0.92],
];
const hoofSparks = particleCloud(Array.from({ length: 1050 }, (_, i) => ({
  foot: i % hoofOffsets.length,
  age: random() * 1.25,
  phase: random() * tau,
  spread: 0.14 + random() * 0.72,
  size: 0.032 + Math.pow(random(), 2) * 0.19,
  color: i % 5 === 0 ? 9 : (random() < 0.25 ? 1 : 4),
  kind: random() > 0.5 ? 0.85 : 0.25,
})));

const wake = particleCloud(Array.from({ length: 460 }, () => ({
  lag: random() * 2.35,
  phase: random() * tau,
  size: 0.035 + random() * 0.15,
  color: [0, 1, 2, 3, 9][Math.floor(random() * 5)],
  kind: random() > 0.45 ? 0.85 : 0.35,
})));

// Dual flowing 3D glowing magic ribbon trails behind sleigh runners
function createSleighRibbon(side, colorHex) {
  const segs = 44;
  const geo = new T.BufferGeometry();
  const positions = new Float32Array((segs + 1) * 2 * 3);
  const alphas = new Float32Array((segs + 1) * 2);
  const indices = [];
  for (let i = 0; i <= segs; i++) {
    const fade = Math.pow(1 - i / segs, 1.4) * smooth(0, 0.08, i / segs);
    alphas[i * 2] = fade;
    alphas[i * 2 + 1] = fade;
    if (i < segs) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }
  geo.setAttribute('position', new T.BufferAttribute(positions, 3));
  geo.setAttribute('aFade', new T.BufferAttribute(alphas, 1));
  geo.setIndex(indices);
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    uniforms: { color: { value: new T.Color(colorHex) }, opacity: { value: 0.55 } },
    vertexShader: `
      attribute float aFade;
      varying float vFade;
      void main() {
        vFade = aFade;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying float vFade;
      uniform vec3 color;
      uniform float opacity;
      void main() {
        gl_FragColor = vec4(color, vFade * opacity);
      }
    `,
  });
  const m = new T.Mesh(geo, mat);
  m.frustumCulled = false;
  scene.add(m);
  return { mesh: m, geo, positions, segs, side };
}
const sleighRibbons = [
  createSleighRibbon(-1, '#ffd99c'),
  createSleighRibbon(1, '#b8c8ff'),
];

// Reindeer frosty breath mist particles during winter night flight
const breathOffsets = [
  [0.76, 0.72, 2.95], [-0.76, 0.72, 3.12],
  [0.46, 0.72, 4.58], [-0.46, 0.72, 4.76],
];
const breathMist = particleCloud(Array.from({ length: 160 }, (_, i) => ({
  deer: i % 4,
  age: random() * 0.95,
  phase: random() * tau,
  size: 0.14 + random() * 0.22,
  color: 4,
  kind: 0,
})));

// Gift drop parabolic stardust comet trail (7.10s -> 10.25s)
const dropTrail = particleCloud(Array.from({ length: 240 }, (_, i) => ({
  lag: (i / 240) * 0.78,
  phase: random() * tau,
  spread: 0.04 + random() * 0.18,
  size: 0.045 + Math.pow(1 - i / 240, 1.6) * 0.20,
  color: i % 3 === 0 ? 9 : (i % 2 ? 1 : 4),
  kind: i < 70 ? 0.95 : 0.45,
})));

// Rotating crystalline snowflake magic circle on the frozen lake during gift charge-up
const iceMagicGroup = group(scene, center.x, 0.018, center.z);
const iceMagicMat = new T.MeshBasicMaterial({ color: '#d7c2ff', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false });
const iceMagicGoldMat = new T.MeshBasicMaterial({ color: '#ffe1a8', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false });
const mRingOuter = mesh(iceMagicGroup, new T.TorusGeometry(1.75, 0.014, 6, 96), iceMagicMat, 0, 0, 0);
mRingOuter.rotation.x = Math.PI * 0.5;
const mRingInner = mesh(iceMagicGroup, new T.TorusGeometry(1.18, 0.010, 6, 72), iceMagicGoldMat, 0, 0, 0);
mRingInner.rotation.x = Math.PI * 0.5;
for (let k = 0; k < 2; k++) {
  const tri = mesh(iceMagicGroup, new T.TorusGeometry(1.62, 0.009, 4, 3), k === 0 ? iceMagicMat : iceMagicGoldMat, 0, 0, 0);
  tri.rotation.x = Math.PI * 0.5;
  tri.rotation.z = k * Math.PI / 3;
}
for (let k = 0; k < 6; k++) {
  const a = k * tau / 6;
  const spoke = mesh(iceMagicGroup, new T.BoxGeometry(0.012, 0.004, 3.4), iceMagicMat, 0, 0, 0);
  spoke.rotation.y = a;
}
iceMagicGroup.visible = false;

const boxFlare = new T.Sprite(new T.SpriteMaterial({
  color: '#c6adff',
  map: glowMap,
  transparent: true,
  depthWrite: false,
  blending: T.AdditiveBlending,
  toneMapped: false,
}));
scene.add(boxFlare);

const starFlare = new T.Sprite(new T.SpriteMaterial({
  color: '#fff1dc',
  map: glowMap,
  transparent: true,
  depthWrite: false,
  blending: T.AdditiveBlending,
  toneMapped: false,
}));
starFlare.position.copy(starTopper.position).add(V(0, 0, 0.08));
scene.add(starFlare);

const shadowTexture = new T.CanvasTexture((() => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const gradient = ctx.createRadialGradient(64, 64, 5, 64, 64, 60);
  gradient.addColorStop(0, 'rgba(4,3,19,.96)');
  gradient.addColorStop(0.4, 'rgba(4,3,19,.64)');
  gradient.addColorStop(1, 'rgba(4,3,19,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  return c;
})());
const shadow = mesh(scene, new T.PlaneGeometry(2.6, 2.25), new T.MeshBasicMaterial({
  map: shadowTexture,
  transparent: true,
  depthWrite: false,
}), 0, 0.009, 0);
shadow.rotation.x = -Math.PI / 2;
shadow.renderOrder = 1;

// Soft grounded ice contact shadows under QQxin, 3D Snowman & base gift boxes
function createContactShadow(radius = 1.1) {
  const m = mesh(scene, new T.PlaneGeometry(radius * 2, radius * 2), new T.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  }), 0, 0.008, 0);
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 1;
  m.visible = false;
  return m;
}
const qqxinShadow = createContactShadow(0.95);
const snowmanShadow = createContactShadow(1.05);

// Dual shockwave rings on gift landing
const ring = mesh(scene, new T.TorusGeometry(1, 0.012, 8, 96), new T.MeshBasicMaterial({
  color: '#d4bcff',
  transparent: true,
  depthWrite: false,
  blending: T.AdditiveBlending,
}), center.x, 0.016, center.z);
ring.rotation.x = -Math.PI * 0.5;
const ring2 = mesh(scene, new T.TorusGeometry(1, 0.008, 8, 96), new T.MeshBasicMaterial({
  color: '#ffe2b0',
  transparent: true,
  depthWrite: false,
  blending: T.AdditiveBlending,
}), center.x, 0.022, center.z);
ring2.rotation.x = -Math.PI * 0.5;

const glimmer = particleCloud(Array.from({ length: 18 }, (_, i) => ({
  size: 0.45 + (i % 6) * 0.16,
  color: i % 3 === 0 ? 9 : (i % 2 ? 1 : 4),
  kind: 0.9,
})));

// ============================================================
// 7. CINEMATIC FLIGHT PATHS & CAMERA CHOREOGRAPHY
// ============================================================
const flightEnd = 4.45;
const arcEnd = 8.6;
const flight = new T.CubicBezierCurve3(V(0.05, 13.8, -54), V(-0.3, 11.4, -26), V(3.45, 5.85, 2.4), V(3.42, 5.25, 5.6));
const departure = new T.CubicBezierCurve3(flight.v3, V(3.38, 5.15, 9.65), V(-5.4, 5.8, 9.92), V(-18, 10.2, 6.85));
const landingTime = 10.25;
const dropTime = 7.10;

function flightPosition(t) {
  if (t <= flightEnd) {
    const u = clamp(t / flightEnd);
    return flight.getPoint(u * u * (1.55 - 0.55 * u));
  }
  const u = clamp((t - flightEnd) / (arcEnd - flightEnd));
  return departure.getPoint(u + 0.06 * u * (1 - u));
}
function dropOrigin() {
  const p = flightPosition(dropTime);
  const v = flightPosition(dropTime + 0.01).sub(flightPosition(dropTime - 0.01)).normalize();
  return p.addScaledVector(v, -1.07).add(V(0, 1.18, 0));
}
const origin = dropOrigin();
const narrow = () => innerWidth <= 660;

const openingLens = new T.CubicBezierCurve3(V(2.45, 2.13, 4.25), V(4.7, 2.65, 7.0), V(2.5, 6.75, 10.4), V(-2.7, 7.2, 11.8));
const compressionLens = new T.CubicBezierCurve3(openingLens.v3, V(-5.85, 5.6, 11.4), V(-6.7, 4.75, 8.7), V(-6.35, 4.15, 9.4));
const revealLens = new T.CubicBezierCurve3(compressionLens.v3, V(-8.1, 5.8, 10.6), V(-6.2, 6.7, 15.6), V(1.02, 5.83, 16.8));

function flightYaw(t) {
  const direction = flightPosition(t + 0.012).sub(flightPosition(t - 0.012));
  return Math.atan2(direction.x, direction.z);
}

let viewerAngle = 0;
let viewerVelocity = 0;
let viewerPitch = 0;
let targetPitch = 0;

function cameraShot(t, gift, ship) {
  const arrive = ease(0, flightEnd, t);
  const bank = ease(4.25, 7.1, t);
  const panGift = ease(dropTime, 8.23, t);
  const touch = ease(8.1, landingTime, t);
  const position = V(lerp(0, 3.8, arrive) - 2.05 * bank, lerp(6.6, 5.45, arrive), lerp(19.7, 14.6, arrive) + bank * 2.6);
  const chase = gift.clone().add(V(lerp(4.15, 2.72, touch), lerp(3.5, 1.56, touch), lerp(6.9, 3.85, touch)));
  position.lerp(chase, panGift);
  const aim = V(ship.x * 0.88 - 2.48 * bank, ship.y + 0.34, ship.z + 1.25);
  aim.lerp(gift.clone().add(V(0, 0.48, 0)), panGift);

  const rise = ease(10.4, 15.38, t);
  const coiling = ease(15.38, burstTime, t);
  const reveal = ease(burstTime, 29.4, t);
  const wide = narrow() ? 1.36 : 1;
  const staged = t <= 15.38 ? openingLens.getPoint(rise) :
    t <= burstTime ? compressionLens.getPoint(coiling) : revealLens.getPoint(reveal);
  staged.x *= wide;
  staged.z *= wide;

  // Gentle organic breathing & interactive vertical pitch exploration after reveal
  if (t > 29.4 && !reduced.matches) {
    staged.y += Math.sin((t - 29.4) * 0.45) * 0.18 + viewerPitch * 3.2;
    staged.x += Math.sin((t - 29.4) * 0.28) * 0.22;
  }

  const blend = ease(10.45, 11.62, t);
  position.lerp(staged, blend);
  const aimY = 1.1 + 2.91 * rise - 1.57 * ease(15.1, 17.8, t) + 0.67 * ease(orbitStart, burstTime, t) + 0.99 * ease(burstTime, 26.1, t);
  aim.lerp(V(narrow() ? 0 : -2.65 * ease(26, 30, t), aimY + (narrow() ? 0.68 : 0) * reveal, 0.2), blend);

  // Act 4 Grand Finale (39.2s -> 46.2s): Smooth cinematic pull-back revealing the entire scene inside a Crystal Snow-Globe Music Box!
  globeZoom = lerp(globeZoom, globeZoomTarget, 0.08);
  const rawGlobeReveal = ease(globeRevealStart, globeRevealEnd, t);
  const globePull = clamp(rawGlobeReveal + globeZoom, 0, 1.25);
  if (globePull > 0.001) {
    const musicBoxCam = V(
      center.x + (narrow() ? 0.0 : -4.4) + Math.sin((t - 29.4) * 0.24) * 0.35,
      (narrow() ? 8.2 : 6.4) + viewerPitch * 4.5 + Math.sin((t - 29.4) * 0.38) * 0.20,
      center.z + (narrow() ? 29.5 : 23.6)
    );
    const musicBoxAim = V(center.x + (narrow() ? 0.0 : -3.55), narrow() ? 3.9 : 3.65, center.z);
    position.lerp(musicBoxCam, clamp(globePull, 0, 1));
    if (globePull > 1) {
      // Extra gentle zoom-out headroom if user scrolls further out
      position.z += (globePull - 1) * 8.0;
    }
    aim.lerp(musicBoxAim, clamp(globePull, 0, 1));
  }

  camera.position.copy(position);
  camera.fov = lerp(narrow() ? 59 : 43, narrow() ? 49 : 39, reveal) - 4 * Math.sin(Math.PI * panGift) + clamp(globePull, 0, 1) * 3.0;
  camera.updateProjectionMatrix();
  camera.lookAt(aim);
  camera.rotateZ(0.065 * Math.sin(Math.PI * bank) - 0.05 * Math.sin(Math.PI * rise) + 0.042 * Math.sin(Math.PI * coiling));
  sky.style.backgroundPosition = (50 + position.x * 0.8) + '% ' + (47 + (position.y - 4) * 0.6) + '%';
  aurora.style.setProperty('--drift', (Math.sin(t * 0.28) * 7 + position.x * 0.4) + '%');
  aurora.style.setProperty('--sway', (Math.sin(t * 0.23 + 1) * 8) + 'deg');
  aurora.style.setProperty('--haze', (0.32 + Math.sin(t * 0.2 + 1) * 0.08).toFixed(3));
}

// ============================================================
// 8. MAIN RENDER CHOREOGRAPHY
// ============================================================
function render(t) {
  sampleAudioBeat(t);
  skyDomeMat.uniforms.time.value = t;
  mistMat.uniforms.time.value = t;
  moonBeamMat.uniforms.time.value = t;
  auroraMatA.uniforms.time.value = t;
  auroraMatB.uniforms.time.value = t;
  auroraMatA.uniforms.beat.value = beatEnergy;
  auroraMatB.uniforms.beat.value = melodyEnergy;
  skyStarMat.uniforms.time.value = t;

  // Shooting stars animation
  for (const m of meteors) {
    const cycle = (t + m.offset) % m.period;
    const active = cycle < 0.95;
    m.mesh.visible = active;
    if (active) {
      const u = cycle / 0.95;
      const dir = m.startX > 0 ? -1 : 1;
      m.mesh.position.set(m.startX + dir * u * 36, m.startY - u * 16, m.startZ);
      m.mesh.rotation.z = dir * -Math.PI * 0.34;
      m.mat.opacity = Math.sin(u * Math.PI) * 0.85;
    }
  }

  // Cozy distant cabin windows gentle warm breathing
  for (const w of cabinWindowMats) {
    w.mat.emissiveIntensity = 1.65 + 0.35 * Math.sin(t * 1.8 + w.phase);
  }

  // Sleigh & 4 reindeer flight
  const ship = flightPosition(t);
  team.visible = t < arcEnd;
  team.position.copy(ship);
  team.rotation.set(-0.035 * Math.cos(t * 2), flightYaw(t), -0.34 * Math.sin(Math.PI * smooth(4.18, 8.4, t)), 'YXZ');
  team.position.y += Math.sin(t * 3) * 0.08;
  if (team.visible) animateRiders(t);

  // Hero gift box drop, elastic squash-and-stretch landing, hover & energy compression
  const fall = clamp((t - dropTime) / (landingTime - dropTime));
  const dt = t - landingTime;
  const bounced = dt > 0 && dt < 0.72 ? 0.34 * Math.abs(Math.sin(dt / 0.72 * tau)) * (1 - dt / 0.72) : 0;
  const squash = dt > 0 && dt < 0.36 ? Math.sin(dt / 0.36 * Math.PI) * 0.14 * (1 - dt / 0.36) : 0;
  const hovering = ease(opening, 13.93, t);
  const tension = ease(compressionStart, burstTime, t);
  const lift = hovering * (1.08 + 0.078 * Math.sin((t - opening) * 2.9));
  const tremor = hovering * (0.016 + 0.048 * tension);

  dropped.g.visible = t >= dropTime && t < burstTime;
  dropped.g.position.copy(origin).lerp(center, fall);
  dropped.g.position.y = lerp(origin.y, 0, Math.pow(fall, 1.63)) + bounced + lift;
  dropped.g.position.x += Math.sin(t * 23) * tremor;
  dropped.g.position.z += Math.cos(t * 19) * tremor * 0.7;
  dropped.g.scale.set(
    (1 + squash * 0.85) * (1 - 0.42 * tension),
    (1 - squash * 1.15) * (1 - 0.64 * tension),
    (1 + squash * 0.85) * (1 - 0.42 * tension)
  );
  const tumble = Math.sin(fall * Math.PI);
  dropped.g.rotation.set(
    tumble * 0.67 * Math.sin(fall * 8) + Math.sin(t * 20) * tremor,
    fall * 4.55 + 0.18 + hovering * 0.28 * Math.sin(t * 1.7),
    tumble * 0.66 * Math.cos(fall * 6.7) + Math.cos(t * 22) * tremor
  );

  // Graceful hovering lid separation
  const lidOpen = ease(opening, opening + 0.78, t) * (1 - ease(suctionEnd, compressionStart + 0.42, t));
  dropped.lid.position.set(-0.36 * lidOpen, 0.895 + 0.78 * lidOpen + 0.05 * Math.sin(t * 3.5) * lidOpen, 0.28 * lidOpen);
  dropped.lid.rotation.set(-0.74 * lidOpen, 0.35 * lidOpen * Math.sin(t * 1.9), 0.46 * lidOpen);

  const burstAge = t - burstTime;
  const flash = burstAge >= 0 ? Math.exp(-burstAge * 5.4) : 0;
  const charge = ease(orbitStart, burstTime, t);
  const gathering = ease(suctionStart + 0.16, 16.9, t) * (1 - ease(17.36, 17.65, t));
  const mouth = dropped.g.position.clone().add(V(0, 0.88 * dropped.g.scale.y, 0));

  // Inner box glowing energy core & levitation magic ring
  const coreVis = (lidOpen * 0.55 + gathering * 0.9 + charge * 1.1) * (t < burstTime ? 1 : 0);
  boxCore.visible = coreVis > 0.01;
  if (boxCore.visible) {
    boxCore.position.copy(mouth).add(V(0, 0.12, 0));
    boxCore.scale.setScalar(0.55 + charge * 0.85 + Math.sin(t * 12) * 0.08);
    boxCore.rotation.set(t * 1.8, t * 2.4, 0);
    boxCoreMat.opacity = Math.min(0.95, coreVis * 0.85);
  }
  boxMagicRing.visible = coreVis > 0.01;
  if (boxMagicRing.visible) {
    boxMagicRing.position.copy(mouth).add(V(0, 0.05, 0));
    boxMagicRing.scale.setScalar(0.85 + gathering * 0.45 + charge * 0.65);
    boxMagicRing.rotation.z = t * 1.6;
    boxMagicRingMat.opacity = Math.min(0.75, coreVis * 0.55);
  }

  giftLight.position.copy(mouth);
  giftLight.intensity = lidOpen * (5.2 + gathering * 8.2) + charge * (t < burstTime ? 11 : 3.2) + flash * 32;
  giftLight.color.set(t < burstTime ? '#cbb0ff' : '#f2d0ff');

  boxFlare.position.copy(mouth);
  boxFlare.visible = lidOpen > 0.01 || flash > 0.015;
  boxFlare.material.opacity = 0.16 * lidOpen + 0.48 * gathering + 0.52 * flash;
  boxFlare.scale.setScalar(0.9 + gathering * 0.85 + flash * 4.2);

  skyDomeMat.uniforms.glow.value = Math.min(1, lidOpen * 0.4 + flash + ease(burstTime + 1.5, branchSpreadEnd, t) * 0.7);
  atmosphere.style.setProperty('--blast', (0.34 * flash + 0.10 * gathering).toFixed(3));
  atmosphere.style.setProperty('--stage-glow', (ease(burstTime + 1.9, branchSpreadEnd, t) * 0.34).toFixed(3));

  floorMat.uniforms.time.value = t;
  floorMat.uniforms.glow.value = Math.min(1, lidOpen * 0.62 + charge * 0.52 + flash * 0.42);
  floorMat.uniforms.treeGlow.value = ease(burstTime + 1.4, branchSpreadEnd, t) * 0.92;
  floorMat.uniforms.box.value.copy(dropped.g.position);
  floorMat.uniforms.boxShadow.value = dropped.g.visible ? (1 - ease(0.02, 0.8, dropped.g.position.y)) * 0.82 : 0;
  floorMat.uniforms.boxHalo.value = 0.20 * lidOpen + 0.48 * gathering + 0.60 * flash + 0.18 * charge * (1 - ease(burstTime, burstTime + 2, t));
  floorMat.uniforms.ship.value.copy(ship);
  floorMat.uniforms.shipGlow.value = (1 - ease(7.3, arcEnd, t)) * ease(2.7, 4.4, t) * 0.72;

  moon.intensity = 3.1 + 0.68 * ease(2.8, 4.82, t) - 0.32 * ease(8.9, 10.2, t);
  rim.intensity = 2.65 + 0.48 * Math.sin(t * 0.55) + flash * 0.65;

  cameraShot(t, dropped.g.position, ship);

  shadow.visible = dropped.g.visible;
  shadow.position.x = dropped.g.position.x;
  shadow.position.z = dropped.g.position.z;
  shadow.material.opacity = 0.84 * Math.exp(-dropped.g.position.y * 0.56);
  shadow.scale.setScalar((1 + dropped.g.position.y * 0.15) * (1 - tension * 0.38));

  // Solid tree trunk, layered pine boughs & spiral garland filaments
  const coreGrow = ease(burstTime + 1.15, branchSpreadEnd, t);
  treeCoreGroup.visible = coreGrow > 0.005;
  treeCoreGroup.rotation.y = -(t * 0.088 + viewerAngle);
  if (treeCoreGroup.visible) {
    trunk.scale.set(coreGrow, coreGrow, coreGrow);
    for (const tier of boughTiers) {
      const s = ease(burstTime + 1.2 + tier.u * 1.4, branchSpreadEnd, t);
      tier.mesh.scale.setScalar(s);
    }
    const gFade = ease(23.4, 26.8, t);
    for (let s = 0; s < garlandFilaments.length; s++) {
      garlandFilaments[s].mat.opacity = gFade * 0.52;
      garlandFilaments[s].mat.emissiveIntensity = 0.75 + 0.35 * Math.sin(t * 2.4 + s * Math.PI);
    }
  }

  // Diverse 3D ornaments with cascading elastic pop-in and gentle wind sway
  for (const o of ornaments) {
    const startAt = 24.1 + o.yNorm * 1.65;
    const u = clamp((t - startAt) / 1.25);
    const pop = u > 0 ? easeOutBack(u) : 0;
    o.g.visible = pop > 0.005;
    if (o.g.visible) {
      o.g.scale.setScalar(pop);
      const ang = o.a + t * 0.088 + viewerAngle;
      const sway = Math.sin(t * 1.6 + o.phase) * 0.055;
      o.g.position.set(Math.cos(ang) * o.r + center.x, o.y, Math.sin(ang) * o.r + center.z);
      o.g.rotation.z = sway;
      o.g.rotation.y = o.type === 'icicle' || o.type === 'star' ? t * 0.85 + o.phase : ang;
    }
  }

  // Base gift boxes blooming around the tree foot (anchored cleanly on the ice) + interactive unboxing lid animation
  const baseGiftBase = 25.4;
  baseGiftsGroup.rotation.y = 0;
  for (const bg of baseGifts) {
    const u = clamp((t - (baseGiftBase + bg.delay)) / 1.15);
    const pop = u > 0 ? easeOutBack(u) : 0;
    bg.g.visible = pop > 0.005;
    if (bg.g.visible) {
      const hovered = hoveredGiftIndex === bg.index && elapsed >= duration;
      bg.openProgress = lerp(bg.openProgress, bg.opened ? 1 : 0, 0.11);
      const nudgeAge = t - (bg.nudgeTime ?? -99);
      const nudging = nudgeAge >= 0 && nudgeAge < 1.1;
      const nudgeBounce = nudging ? Math.abs(Math.sin(nudgeAge * Math.PI * 3.0)) * 0.16 * (1 - nudgeAge / 1.1) : 0;
      const nudgeTilt = nudging ? Math.sin(nudgeAge * Math.PI * 5.0) * 0.14 * (1 - nudgeAge / 1.1) : 0;
      const liftHover = (hovered ? 0.09 + 0.03 * Math.sin(t * 5.0) : 0) + nudgeBounce;
      bg.g.position.y = lerp(bg.g.position.y, liftHover, 0.22);
      bg.g.rotation.z = lerp(bg.g.rotation.z, nudgeTilt, 0.28);
      bg.g.scale.setScalar(pop * (hovered ? 1.08 : 1.0) * (1 + nudgeBounce * 0.45));
      const op = bg.openProgress;
      bg.lid.position.set(-0.22 * bg.size * op, bg.size * (0.88 + 0.52 * op), 0.16 * bg.size * op);
      bg.lid.rotation.set(-0.82 * op, 0.25 * op, 0.42 * op);
    }
  }

  // QQxin Chibi entrance: peek from bottom of screen -> knock twice on glass -> leap into winter scene -> interact with world!
  const peekStart = 27.2;
  const knock1At = 28.55;
  const knock2At = 29.25;
  const leapStart = 30.25;
  const leapEnd = 31.35;

  // Keep QQxin home spot cleanly outside the Christmas tree & gift ring
  const qOffX = narrow() ? -1.85 : -3.25;
  const qOffZ = narrow() ? 3.25 : 2.65;
  const homeX = center.x + qOffX;
  const homeZ = center.z + qOffZ;
  const homePos = V(homeX, -0.04, homeZ);
  const smXNow = center.x + (narrow() ? 1.65 : snowmanBaseOffset.x);
  const smZNow = center.z + (narrow() ? 3.95 : snowmanBaseOffset.z);

  let qqxinCloseupBlend = 0;
  qqxinGroup.visible = t >= peekStart;
  if (qqxinGroup.visible) {
    // Compute close-up screen-bottom anchor directly in front of the camera
    const camFwd = V(0, 0, -1).applyQuaternion(camera.quaternion);
    const camRight = V(1, 0, 0).applyQuaternion(camera.quaternion);
    const camUp = V(0, 1, 0).applyQuaternion(camera.quaternion);
    const peekDist = 3.25;
    const screenAnchor = camera.position.clone()
      .addScaledVector(camFwd, peekDist)
      .addScaledVector(camRight, narrow() ? 0.0 : -0.35)
      .addScaledVector(camUp, -1.24);

    if (t < leapStart) {
      // Phase A: Peek gently up at eye-level with a cute 3/4 waving silhouette (zero body ramming, zero looking up chin!)
      const rise = ease(peekStart, 28.25, t);
      qqxinCloseupBlend = rise;
      const k1 = Math.exp(-Math.pow((t - knock1At) / 0.11, 2));
      const k2 = Math.exp(-Math.pow((t - knock2At) / 0.11, 2));
      const knockPulse = Math.max(k1, k2);
      if (t >= knock1At && !knock1Fired && !manual) {
        knock1Fired = true;
        triggerKnockRipple();
        playGlassKnockSfx();
        sparkle = { at: screenAnchor.clone().addScaledVector(camUp, 1.02).addScaledVector(camRight, 0.28), time: t };
      }
      if (t >= knock2At && !knock2Fired && !manual) {
        knock2Fired = true;
        triggerKnockRipple();
        playGlassKnockSfx();
      }
      const pos = screenAnchor.clone()
        .addScaledVector(camUp, lerp(-1.25, 0.0, rise) + Math.sin(t * 2.6) * 0.016);
      qqxinGroup.position.copy(pos);
      qqxinGroup.scale.setScalar(0.86);
      qqxinGroup.lookAt(camera.position);
      qqxinGroup.rotateY(-0.22); // Subtle 3/4 angle so raised knocking/waving arm reads gracefully!

      if (qqxinRig) {
        const waving = t > 29.45;
        const armRaise = ease(27.55, 28.15, t);
        const waveOsc = waving ? Math.sin((t - 29.45) * 11.5) * 0.28 : 0;
        // Eye-level adorable head tilt (slightly forward-level so eyes shine directly at viewer!)
        qqxinRig.head.rotation.x = lerp(qqxinRig.head.rotation.x, 0.04 + Math.sin(t * 2.1) * 0.025, 0.14);
        qqxinRig.head.rotation.y = lerp(qqxinRig.head.rotation.y, 0.18 + (waving ? Math.sin((t - 29.45) * 3.5) * 0.10 : 0), 0.14);
        qqxinRig.head.rotation.z = lerp(qqxinRig.head.rotation.z, 0.11 + Math.sin(t * 2.4) * 0.035, 0.14);
        // Calm torso breathing
        qqxinRig.torso.rotation.set(0, 0, Math.sin(t * 1.8) * 0.022);
        qqxinRig.torso.scale.set(1, 1 + Math.sin(t * 2.6) * 0.012, 1);
        // Right arm raises gracefully to tap the glass twice, then lifts to wave warmly!
        const targetArmRX = waving ? -2.08 : (-1.42 * armRaise - knockPulse * 0.24);
        const targetArmRZ = waving ? (-0.34 + waveOsc) : (-0.28 * armRaise);
        qqxinRig.armR.rotation.x = lerp(qqxinRig.armR.rotation.x, targetArmRX, 0.28);
        qqxinRig.armR.rotation.z = lerp(qqxinRig.armR.rotation.z, targetArmRZ, 0.24);
        // Left arm rests softly slightly outward
        qqxinRig.armL.rotation.x = lerp(qqxinRig.armL.rotation.x, -0.14 + Math.sin(t * 2.2) * 0.04, 0.14);
        qqxinRig.armL.rotation.z = lerp(qqxinRig.armL.rotation.z, 0.18, 0.14);
        // Legs relaxed
        qqxinRig.legL.rotation.x = lerp(qqxinRig.legL.rotation.x, 0, 0.16);
        qqxinRig.legR.rotation.x = lerp(qqxinRig.legR.rotation.x, 0, 0.16);
        // Flowing hair secondary sway
        qqxinRig.hairBack.rotation.x = lerp(qqxinRig.hairBack.rotation.x, 0.08 + Math.sin(t * 2.2) * 0.03, 0.12);
        qqxinRig.hairBack.rotation.z = lerp(qqxinRig.hairBack.rotation.z, -qqxinRig.head.rotation.z * 0.55, 0.12);
        qqxinRig.sideLockL.rotation.z = lerp(qqxinRig.sideLockL.rotation.z, -qqxinRig.head.rotation.z * 0.4 + Math.sin(t * 2.4) * 0.03, 0.12);
        qqxinRig.sideLockR.rotation.z = lerp(qqxinRig.sideLockR.rotation.z, -qqxinRig.head.rotation.z * 0.4 - Math.sin(t * 2.4) * 0.03, 0.12);
        qqxinRig.skirt.rotation.set(0, 0, 0);
      }
      qqxinLight.intensity = rise * 0.68;
      qqxinLight.position.copy(camera.position).addScaledVector(camFwd, 1.35).addScaledVector(camUp, 0.45);
    } else if (t < leapEnd) {
      // Phase B: Graceful parabolic leap from screen glass into the snowy lake beside the tree!
      const u = clamp((t - leapStart) / (leapEnd - leapStart));
      const eu = ease(0, 1, u);
      qqxinCloseupBlend = 1 - eu;
      const pos = screenAnchor.clone().lerp(homePos, eu);
      pos.y += Math.sin(u * Math.PI) * 2.1;
      qqxinGroup.position.copy(pos);
      qqxinGroup.scale.setScalar(lerp(0.88, 1.0, eu));
      qqxinGroup.rotation.set(0, 0.36 - viewerAngle * 0.35 + (1 - eu) * tau, Math.sin(u * Math.PI) * 0.12);
      if (qqxinRig) {
        const arc = Math.sin(u * Math.PI);
        qqxinRig.armL.rotation.set(-0.6 * arc, 0, 0.55 * arc);
        qqxinRig.armR.rotation.set(-0.6 * arc, 0, -0.55 * arc);
        qqxinRig.legL.rotation.x = 0.28 * arc;
        qqxinRig.legR.rotation.x = -0.22 * arc;
        qqxinRig.hairBack.rotation.x = 0.38 * arc;
        qqxinRig.head.rotation.set(0, 0, 0);
        qqxinRig.torso.rotation.set(0.12 * arc, 0, 0);
      }
      qqxinLight.intensity = lerp(2.2, 1.35, eu);
      qqxinLight.position.set(pos.x + 0.35, pos.y + 1.8, pos.z + 1.35);
    } else {
      // Phase C: Alive in the winter world — walks with articulated limbs & interacts with the Tree, Gifts & Snowman!
      if (!qqxinStateInit) {
        qqxinStateInit = true;
        qqxinWorldPos.copy(homePos);
        qqxinAct.dest.copy(homePos);
        qqxinAct.kind = 'idle';
        qqxinAct.arrived = true;
        qqxinLookYaw = 0.36;
      }

      // First greeting right after Snowman materializes: QQxin trots over to greet him!
      if (t >= snowmanSummonStart + 0.45 && !snowmanGreetFired && !manual) {
        snowmanGreetFired = true;
        commandQQxin('snowman', V(smXNow - 1.18, -0.04, smZNow + 0.18), V(smXNow, 1.25, smZNow), t, '', -1, 3.4);
      }

      // Autonomous living cycle: every ~8.5s pick a real world interaction (gift -> tree -> snowman -> home)
      if (!manual && !reduced.matches && t >= qqxinNextAutoAt && qqxinAct.arrived && t >= qqxinAct.endAt) {
        const mode = qqxinAutoCycle % 4;
        qqxinAutoCycle++;
        if (mode === 0) {
          const frontIndices = [1, 2, 3, 0];
          const gIdx = frontIndices[(qqxinAutoCycle >> 2) % frontIndices.length];
          const gPos = V(0, 0, 0);
          baseGifts[gIdx].g.getWorldPosition(gPos);
          commandQQxin('gift', getGiftStandPos(gIdx), V(gPos.x, 0.5, gPos.z), t, '', gIdx, 3.2);
        } else if (mode === 1) {
          commandQQxin('tree', V(center.x - 0.72, -0.04, center.z + 4.08), V(center.x, 3.8, center.z), t, '', -1, 3.5);
        } else if (mode === 2 && snowmanGroup.visible) {
          commandQQxin('snowman', V(smXNow - 1.18, -0.04, smZNow + 0.18), V(smXNow, 1.25, smZNow), t, '', -1, 3.4);
        } else {
          commandQQxin('home', homePos, V(camera.position.x, 1.35, camera.position.z), t, '', -1, 2.4);
        }
      }

      // Smooth arc-preserving locomotion around the Christmas tree (never clips through r < 4.02!)
      const toDestX = qqxinAct.dest.x - qqxinWorldPos.x;
      const toDestZ = qqxinAct.dest.z - qqxinWorldPos.z;
      const distToDest = Math.hypot(toDestX, toDestZ);
      let isWalking = false;

      if (!qqxinAct.arrived && distToDest > 0.08) {
        isWalking = true;
        const speed = 1.65;
        const step = Math.min(distToDest, speed * 0.0167);
        const dirX = toDestX / distToDest;
        const dirZ = toDestZ / distToDest;
        qqxinWorldPos.x += dirX * step;
        qqxinWorldPos.z += dirZ * step;
        const rx = qqxinWorldPos.x - center.x;
        const rz = qqxinWorldPos.z - center.z;
        const rad = Math.hypot(rx, rz);
        const minTreeRad = 4.02;
        if (rad < minTreeRad && rad > 0.01) {
          qqxinWorldPos.x = center.x + (rx / rad) * minTreeRad;
          qqxinWorldPos.z = center.z + (rz / rad) * minTreeRad;
        }
        qqxinWalkPhase += 0.23;
        qqxinTargetYaw = Math.atan2(dirX, dirZ);
        qqxinTargetPitch = 0;
      } else if (!qqxinAct.arrived) {
        qqxinAct.arrived = true;
        qqxinAct.arriveAt = t;
        qqxinAct.endAt = t + (qqxinAct.kind === 'home' ? 2.0 : 3.4);
        if (!qqxinAct.actionFired) {
          qqxinAct.actionFired = true;
          if (qqxinAct.kind === 'tree') {
            lightReplay = t;
            sparkle = { at: V(center.x - 0.35, 2.35, center.z + 2.65), time: t };
          } else if (qqxinAct.kind === 'snowman') {
            snowmanJumpTime = t;
            sparkle = { at: V((qqxinWorldPos.x + smXNow) * 0.5, 1.35, (qqxinWorldPos.z + smZNow) * 0.5), time: t };
          } else if (qqxinAct.kind === 'gift' && qqxinAct.giftIdx >= 0 && baseGifts[qqxinAct.giftIdx]) {
            const bg = baseGifts[qqxinAct.giftIdx];
            bg.nudgeTime = t;
            const gp = V(0, 0, 0);
            bg.g.getWorldPosition(gp);
            gp.y += bg.size * 0.95;
            sparkle = { at: gp, time: t };
          }
        }
      }

      // Shortest-angle body yaw interpolation
      const interacting = qqxinAct.arrived && t < qqxinAct.endAt && qqxinAct.kind !== 'idle' && qqxinAct.kind !== 'home';
      const reacting = t < qqxinReactUntil || interacting;
      let desiredYaw = 0.36;
      let desiredHeadPitch = 0;
      if (isWalking) {
        desiredYaw = qqxinTargetYaw;
        desiredHeadPitch = 0.03;
      } else if (t < qqxinReactUntil) {
        desiredYaw = qqxinTargetYaw;
        desiredHeadPitch = qqxinTargetPitch;
      } else if (interacting) {
        const ldx = qqxinAct.lookAt.x - qqxinWorldPos.x;
        const ldz = qqxinAct.lookAt.z - qqxinWorldPos.z;
        const ldy = qqxinAct.lookAt.y - (qqxinWorldPos.y + 1.15);
        desiredYaw = Math.atan2(ldx, ldz);
        desiredHeadPitch = clamp(Math.atan2(ldy, Math.max(0.5, Math.hypot(ldx, ldz))) * 0.55) * -0.48;
      }
      let yawDiff = ((desiredYaw - qqxinLookYaw + Math.PI * 3) % tau) - Math.PI;
      qqxinLookYaw += yawDiff * (isWalking ? 0.16 : 0.10);
      qqxinLookPitch = lerp(qqxinLookPitch, desiredHeadPitch, 0.12);

      // Jump / playful hop (only full spin when user clicks QQxin directly!)
      const jumpAge = t - qqxinJumpTime;
      const jumping = jumpAge >= 0 && jumpAge < 0.92;
      const jumpArc = jumping ? Math.sin((jumpAge / 0.92) * Math.PI) * 0.54 : 0;
      const jumpSpin = jumping ? ease(0, 0.92, jumpAge) * tau : 0;

      const walkBob = isWalking ? Math.abs(Math.sin(qqxinWalkPhase)) * 0.095 : 0;
      const interactBounce = interacting ? Math.abs(Math.sin((t - qqxinAct.arriveAt) * 5.0)) * 0.075 : 0;
      const bob = reduced.matches ? 0 : (isWalking ? walkBob : Math.abs(Math.sin(t * 2.0)) * 0.018 + beatEnergy * 0.025 + interactBounce);
      const hoverBoost = qqxinHovered && elapsed >= duration ? 1.06 : 1.0;

      qqxinGroup.scale.setScalar(hoverBoost);
      qqxinGroup.position.set(qqxinWorldPos.x, qqxinWorldPos.y + bob + jumpArc, qqxinWorldPos.z);
      qqxinGroup.rotation.set(0, qqxinLookYaw + jumpSpin, 0);

      // Drive the 10-joint hierarchical skeletal rig for lifelike motion!
      if (qqxinRig) {
        const wp = qqxinWalkPhase;
        let tArmLX = -0.06, tArmLZ = 0.14;
        let tArmRX = -0.06, tArmRZ = -0.14;
        let tLegLX = 0, tLegRX = 0;
        let tTorsoX = 0, tTorsoY = 0, tTorsoZ = 0;
        let tHeadX = qqxinLookPitch, tHeadY = 0, tHeadZ = 0;
        let tHairX = 0.06 + Math.sin(t * 1.9) * 0.03;
        let tSkirtZ = 0;

        if (jumping) {
          const arc = Math.sin((jumpAge / 0.92) * Math.PI);
          tArmLX = -1.6 * arc; tArmLZ = 0.5 * arc;
          tArmRX = -1.6 * arc; tArmRZ = -0.5 * arc;
          tLegLX = 0.35 * arc; tLegRX = -0.25 * arc;
          tHairX = 0.36 * arc;
          tHeadZ = 0.12 * arc;
        } else if (isWalking) {
          // Real alternating walking stride + opposite arm swing + hip/torso twist + trailing hair!
          const s = Math.sin(wp);
          tLegLX = s * 0.48;
          tLegRX = -s * 0.48;
          tArmLX = -s * 0.42;
          tArmRX = s * 0.42;
          tArmLZ = 0.15;
          tArmRZ = -0.15;
          tTorsoX = 0.06;
          tTorsoY = s * 0.10;
          tTorsoZ = s * 0.055;
          tHeadZ = -s * 0.05;
          tHairX = 0.20 + Math.abs(s) * 0.09;
          tSkirtZ = -s * 0.065;
        } else if (interacting) {
          const it = t - qqxinAct.arriveAt;
          if (qqxinAct.kind === 'tree') {
            // Look up in awe & raise both arms to cast starlight magic up the tree!
            tHeadX = -0.32;
            tHeadZ = Math.sin(it * 2.4) * 0.08;
            tTorsoX = -0.08;
            tArmRX = -2.18 + Math.sin(it * 6.5) * 0.14;
            tArmRZ = -0.28 + Math.sin(it * 5.0) * 0.16;
            tArmLX = -1.85 + Math.cos(it * 6.5) * 0.14;
            tArmLZ = 0.28 - Math.sin(it * 5.0) * 0.16;
            tHairX = 0.18;
          } else if (qqxinAct.kind === 'snowman') {
            // Warm cheerful wave & playful head tilt greeting the Snowman!
            tHeadZ = 0.14 + Math.sin(it * 3.2) * 0.05;
            tTorsoZ = Math.sin(it * 3.8) * 0.05;
            tArmRX = -2.08;
            tArmRZ = -0.22 + Math.sin(it * 10.5) * 0.28;
            tArmLX = -0.22;
            tArmLZ = 0.20;
            tHairX = 0.12 + Math.abs(Math.sin(it * 5.0)) * 0.06;
          } else if (qqxinAct.kind === 'gift') {
            // Lean forward curiously to peek & gently tap the gift box!
            tTorsoX = 0.18;
            tHeadX = 0.22;
            tHeadZ = -0.14;
            tArmRX = -1.18 + Math.sin(it * 8.5) * 0.20;
            tArmRZ = -0.16;
            tArmLX = 0.18;
            tArmLZ = 0.22;
            tHairX = 0.04;
          }
        } else {
          // Lively idle breathing, gentle beat sway & curious head glances!
          const beatSway = Math.sin(t * 2.0) * (0.045 + beatEnergy * 0.04);
          tTorsoZ = beatSway;
          tHeadY = Math.sin(t * 0.85) * 0.16;
          tHeadZ = Math.sin(t * 1.15 + 0.6) * 0.09;
          tArmLX = -0.08 + Math.sin(t * 2.0) * 0.06;
          tArmRX = -0.08 - Math.sin(t * 2.0) * 0.06;
          tArmLZ = 0.15 + Math.abs(beatSway) * 0.4;
          tArmRZ = -0.15 - Math.abs(beatSway) * 0.4;
          tSkirtZ = -beatSway * 0.5;
        }

        const k = 0.18;
        qqxinRig.legL.rotation.x = lerp(qqxinRig.legL.rotation.x, tLegLX, k);
        qqxinRig.legR.rotation.x = lerp(qqxinRig.legR.rotation.x, tLegRX, k);
        qqxinRig.armL.rotation.x = lerp(qqxinRig.armL.rotation.x, tArmLX, k);
        qqxinRig.armL.rotation.z = lerp(qqxinRig.armL.rotation.z, tArmLZ, k);
        qqxinRig.armR.rotation.x = lerp(qqxinRig.armR.rotation.x, tArmRX, k);
        qqxinRig.armR.rotation.z = lerp(qqxinRig.armR.rotation.z, tArmRZ, k);
        qqxinRig.torso.rotation.x = lerp(qqxinRig.torso.rotation.x, tTorsoX, k);
        qqxinRig.torso.rotation.y = lerp(qqxinRig.torso.rotation.y, tTorsoY, k);
        qqxinRig.torso.rotation.z = lerp(qqxinRig.torso.rotation.z, tTorsoZ, k);
        qqxinRig.torso.scale.set(1, 1 + Math.sin(t * 2.6) * 0.015, 1);
        qqxinRig.head.rotation.x = lerp(qqxinRig.head.rotation.x, tHeadX, 0.14);
        qqxinRig.head.rotation.y = lerp(qqxinRig.head.rotation.y, tHeadY, 0.12);
        qqxinRig.head.rotation.z = lerp(qqxinRig.head.rotation.z, tHeadZ, 0.14);
        qqxinRig.hairBack.rotation.x = lerp(qqxinRig.hairBack.rotation.x, tHairX, 0.12);
        qqxinRig.hairBack.rotation.z = lerp(qqxinRig.hairBack.rotation.z, -tTorsoZ * 0.8 - tHeadZ * 0.5, 0.12);
        qqxinRig.sideLockL.rotation.z = lerp(qqxinRig.sideLockL.rotation.z, -tHeadZ * 0.45 + Math.sin(t * 2.3) * 0.03, 0.12);
        qqxinRig.sideLockR.rotation.z = lerp(qqxinRig.sideLockR.rotation.z, -tHeadZ * 0.45 - Math.sin(t * 2.3) * 0.03, 0.12);
        qqxinRig.skirt.rotation.z = lerp(qqxinRig.skirt.rotation.z, tSkirtZ, 0.14);
      }

      qqxinShadow.visible = true;
      qqxinShadow.position.set(qqxinWorldPos.x, 0.008, qqxinWorldPos.z);
      qqxinShadow.material.opacity = 0.62 * Math.exp(-(bob + jumpArc) * 1.4);
      qqxinShadow.scale.setScalar(1 + (bob + jumpArc) * 0.25);

      qqxinLight.intensity = 1.38 + beatEnergy * 0.45;
      qqxinLight.position.set(qqxinWorldPos.x + 0.35, 1.8, qqxinWorldPos.z + 1.35);
    }

    // Smooth painted anime blinking every ~3.6s (only redraws 1024px face canvas during the 0.18s blink!)
    const blinkCycle = t % 3.6;
    const blinkAmt = blinkCycle > 3.42 ? Math.sin(((blinkCycle - 3.42) / 0.18) * Math.PI) : 0;
    const quantizedBlink = blinkAmt < 0.01 ? 0 : Math.round(blinkAmt * 16) / 16;
    if (quantizedBlink !== lastQQxinBlink) {
      lastQQxinBlink = quantizedBlink;
      drawQQxinFace(quantizedBlink);
    }
  } else {
    qqxinLight.intensity = 0;
    qqxinShadow.visible = false;
  }
  if (t < leapEnd) qqxinShadow.visible = false;

  // Particle tree uniforms & runner wave + real-time audio beat reactivity
  const growth = ease(burstTime + 0.6, branchSpreadEnd, t);
  const lampTime = t - lightReplay + 26.12;
  const runnerProgress = ease(26.12, 28.76, lampTime);
  const runnerEnvelope = ease(26.12, 26.40, lampTime) * (1 - ease(28.61, 28.97, lampTime));
  floorMat.uniforms.lampGlow.value = runnerEnvelope * (0.12 + 0.25 * runnerProgress) + flash * 0.82 + beatEnergy * 0.26 * growth;

  treeUniforms.clock.value = t;
  treeUniforms.growth.value = growth;
  treeUniforms.runner.value = runnerProgress;
  treeUniforms.lamp.value = runnerEnvelope;
  treeUniforms.beat.value = beatEnergy;
  treeUniforms.viewerAngle.value = viewerAngle;
  treeUniforms.mouth.value.copy(mouth);

  const emitting = t >= emissionStart;
  tree.points.visible = emitting;
  branchHalo.points.visible = emitting;
  needles.points.visible = t >= burstTime + 0.95;

  fragments.update((p, out) => {
    const age = Math.max(0, burstAge), travel = (1 - Math.exp(-age * 2.45)) * p.velocity;
    out.set(center.x + Math.cos(p.a) * travel, Math.max(0.025, 1.4 + travel * p.lift * 0.63 - age * age * 0.72), center.z + Math.sin(p.a) * travel);
    return burstAge >= 0 ? (0.96 - 0.64 * ease(0, 0.36, age)) * (1 - ease(0.32, 2.25, age)) : 0;
  }, burstAge >= 0 && burstAge < 2.25);

  touchStars.update((p, out) => {
    if (!sparkle) { out.set(0, 0, 0); return 0; }
    const age = t - sparkle.time;
    if (age < 0 || age > 1.45) { out.set(0, 0, 0); return 0; }
    const f = (1 - Math.exp(-age * 4.2)) * p.speed;
    out.set(sparkle.at.x + p.x * f, sparkle.at.y + p.y * f - age * age * 0.34, sparkle.at.z + p.z * f);
    return 0.95 * (1 - ease(0.08, 1.45, age));
  }, Boolean(sparkle && t >= sparkle.time && t - sparkle.time < 1.45));

  snow.update((p, out) => {
    out.set(
      p.x + Math.sin(t * 0.45 * p.drift + p.phase) * 0.92,
      ((p.y - t * (0.24 + p.size * 2.8)) % 21 + 21) % 21,
      p.z + Math.cos(t * 0.38 * p.drift + p.phase) * 0.45
    );
    return 0.24 + p.size * 1.15;
  });

  fgBokeh.update((p, out) => {
    out.set(
      p.x + Math.sin(t * p.speed + p.phase) * 1.25,
      p.y + Math.cos(t * p.speed * 0.75 + p.phase) * 0.55,
      p.z
    );
    return (0.14 + 0.12 * Math.sin(t * 1.4 + p.phase)) * ease(0, 2.0, t);
  });

  ring.visible = dt >= 0 && dt < 1.35;
  ring.scale.setScalar(0.22 + Math.max(0, dt) * 3.8);
  ring.material.opacity = 0.85 * (1 - smooth(0, 1.35, dt));
  ring2.visible = dt >= 0.14 && dt < 1.45;
  ring2.scale.setScalar(0.18 + Math.max(0, dt - 0.14) * 2.9);
  ring2.material.opacity = 0.65 * (1 - smooth(0.14, 1.45, dt));

  // Rotating crystalline snowflake magic circle under the charging gift box
  const magicFade = ease(landingTime, landingTime + 1.1, t) * (1 - ease(burstTime, burstTime + 1.6, t));
  iceMagicGroup.visible = magicFade > 0.005;
  if (iceMagicGroup.visible) {
    iceMagicGroup.rotation.y = t * 0.42;
    const pulseScale = 0.88 + 0.28 * ease(opening, burstTime, t) + flash * 0.7;
    iceMagicGroup.scale.setScalar(pulseScale);
    iceMagicMat.opacity = magicFade * (0.28 + 0.38 * charge + flash * 0.5);
    iceMagicGoldMat.opacity = magicFade * (0.22 + 0.45 * charge + flash * 0.5);
  }

  // Gift drop parabolic comet trail (7.10s -> 10.25s)
  dropTrail.update((p, out) => {
    const sampleT = t - p.lag;
    if (sampleT < dropTime || sampleT > landingTime) { out.set(0, 0, 0); return 0; }
    const u = clamp((sampleT - dropTime) / (landingTime - dropTime));
    out.copy(origin).lerp(center, u);
    out.y = lerp(origin.y, 0.35, Math.pow(u, 1.63));
    const swirl = p.phase + sampleT * 7.5;
    const r = p.spread * (0.4 + p.lag * 2.4);
    out.x += Math.cos(swirl) * r;
    out.z += Math.sin(swirl) * r;
    out.y += Math.sin(swirl * 1.3) * r * 0.5;
    return (1 - p.lag / 0.78) * 0.92 * ease(dropTime, dropTime + 0.12, sampleT);
  }, t >= dropTime && t < landingTime + 0.82);

  // Dual flowing 3D glowing ribbon trails behind sleigh runners
  const ribbonVis = t > 0.15 && t < arcEnd + 2.2;
  for (const rib of sleighRibbons) {
    rib.mesh.visible = ribbonVis;
    if (!ribbonVis) continue;
    const { positions, segs, side, geo } = rib;
    for (let i = 0; i <= segs; i++) {
      const sampleT = Math.max(0, t - (i / segs) * 2.05);
      const pos = flightPosition(Math.min(arcEnd, sampleT));
      const yaw = flightYaw(Math.min(arcEnd - 0.02, Math.max(0.02, sampleT)));
      const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
      const localX = side * 0.74, localZ = -1.42;
      const wx = pos.x + localX * cosY + localZ * sinY;
      const wz = pos.z - localX * sinY + localZ * cosY;
      const wy = pos.y + 0.14 + Math.sin(sampleT * 3) * 0.08;
      const halfW = 0.055 * (1 - (i / segs) * 0.65);
      const idx = i * 6;
      positions[idx] = wx;
      positions[idx + 1] = wy + halfW;
      positions[idx + 2] = wz;
      positions[idx + 3] = wx;
      positions[idx + 4] = wy - halfW;
      positions[idx + 5] = wz;
    }
    geo.attributes.position.needsUpdate = true;
    rib.mesh.material.uniforms.opacity.value = 0.52 * (1 - ease(arcEnd, arcEnd + 2.1, t));
  }

  // Reindeer frosty winter breath mist
  breathMist.update((p, out) => {
    const born = t - p.age;
    if (born <= 0.1 || born >= arcEnd) { out.set(0, 0, 0); return 0; }
    const [bx, by, bz] = breathOffsets[p.deer];
    const yaw = flightYaw(born);
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const lx = bx + Math.sin(p.phase) * p.age * 0.32;
    const lz = bz - p.age * 0.85;
    out.copy(flightPosition(born));
    out.x += lx * cosY + lz * sinY;
    out.z += -lx * sinY + lz * cosY;
    out.y += by + p.age * 0.35 + Math.sin(born * 8.6 + p.deer) * 0.09;
    return 0.24 * Math.sin((p.age / 0.95) * Math.PI) * (1 - ease(arcEnd - 0.5, arcEnd, born));
  }, t < arcEnd + 0.95);

  dust.update((p, out) => {
    const time = Math.max(0, dt);
    out.set(center.x + Math.cos(p.a) * p.vel * time, Math.max(0.05, p.lift * time - time * time * 2.6), center.z + Math.sin(p.a) * p.vel * time);
    return dt < 0 ? 0 : 0.85 * (1 - smooth(0.08, 1.52, dt));
  }, dt >= 0 && dt < 1.52);

  lightRunner.update((p, out) => {
    const y = clamp(runnerProgress - p.lag);
    const angle = y * tau * 6.7 + p.strand * Math.PI + t * 0.088 + 0.085 + viewerAngle;
    const radius = Math.pow(1 - y, 0.84) * 3.56 + 0.08;
    out.set(center.x + Math.cos(angle) * radius, 0.78 + y * (treeHeight - 0.85), center.z + Math.sin(angle) * radius);
    return runnerEnvelope * (1 - p.lag * 2.95) * (0.48 + 0.42 * Math.cos(p.lag * 12));
  }, runnerEnvelope > 0.002);

  hoofSparks.update((p, out) => {
    const born = t - p.age;
    if (born <= 0 || born >= arcEnd) { out.set(0, 0, 0); return 0; }
    const [x, y, z] = hoofOffsets[p.foot];
    const yaw = flightYaw(born);
    const leftRight = Math.sin(p.phase) * p.age * p.spread;
    const stride = p.foot < 4 ? Math.sin(born * 8.6 + p.foot * 1.35) : 0;
    const footX = x + leftRight, footZ = z + stride * 0.19 - p.age * 0.94;
    out.copy(flightPosition(born));
    out.x += footX * Math.cos(yaw) + footZ * Math.sin(yaw);
    out.z += -footX * Math.sin(yaw) + footZ * Math.cos(yaw);
    out.y += y + stride * 0.15 - p.age * 0.46 - p.age * p.age * 0.36;
    const pulse = p.foot < 4 ? 0.42 + 0.58 * Math.max(0, -stride) : 0.72;
    return pulse * 0.94 * ease(0, 0.10, born) * (1 - ease(0.19, 1.25, p.age));
  }, t < arcEnd + 1.25);

  wake.update((p, out) => {
    const when = t - p.lag;
    const trailFade = 1 - smooth(0.3, 1.95, p.lag);
    out.copy(flightPosition(when - 0.19));
    out.x += Math.sin(p.phase) * (p.lag * 0.48 + 0.05);
    out.z -= 0.65;
    out.y += Math.cos(p.phase) * p.lag * 0.44;
    return when < 0 || when > arcEnd ? 0 : trailFade * 0.72;
  }, t < arcEnd + 1.95);

  // 3D Crystal Star Topper & Armillary Rings
  const shine = ease(25.15, 27.15, t);
  const starPop = shine > 0 ? easeOutBack(shine) : 0;
  starTopper.visible = shine > 0.001;
  const twinkle = reduced.matches ? 0.45 : Math.pow(0.5 + 0.5 * Math.sin(t * 3.5), 2.4) * (0.72 + 0.28 * Math.sin(t * 1.15));
  const arrival = ease(28.43, 28.76, lampTime) * (1 - ease(28.76, 29.55, lampTime));
  const starPulse = 0.28 + 0.72 * twinkle + arrival * 1.15 + beatEnergy * 0.55;

  starTopper.scale.setScalar(starPop * (1 + beatEnergy * 0.06));
  starOuter.rotation.y = t * 0.48 + viewerAngle * 0.6;
  starInner.rotation.y = -t * 0.62 + viewerAngle * 0.4;
  starRingA.rotation.y = t * 0.72;
  starRingA.rotation.z = t * 0.34;
  starRingB.rotation.x = t * 0.58;
  starRingB.rotation.z = -t * 0.44;

  starMaterial.emissiveIntensity = 0.52 + starPulse * 0.68;
  starLight.intensity = shine * (1.5 + 2.8 * starPulse);
  starFlare.visible = starTopper.visible;
  starFlare.scale.setScalar(shine * (0.88 + 0.55 * starPulse));
  starFlare.material.opacity = 0.16 + 0.28 * starPulse;

  // Post-finale 3-act Winter Magic:
  // Act 1 (31.15s -> 34.5s): Radial snowflake wave expanding from the Christmas tree center
  const swAge = t - snowWaveStart;
  if (swAge >= 0 && !snowWaveSfxFired && !manual) {
    snowWaveSfxFired = true;
    playSnowWaveSfx();
  }
  snowWaveRingA.visible = swAge >= 0 && swAge < 3.1;
  if (snowWaveRingA.visible) {
    const u = swAge / 3.1;
    snowWaveRingA.scale.setScalar(0.6 + Math.pow(u, 0.78) * 26.0);
    snowWaveRingA.material.opacity = 0.85 * Math.sin(u * Math.PI) * (1 - u * 0.45);
  }
  const swAgeB = swAge - 0.32;
  snowWaveRingB.visible = swAgeB >= 0 && swAgeB < 3.0;
  if (snowWaveRingB.visible) {
    const u = swAgeB / 3.0;
    snowWaveRingB.scale.setScalar(0.5 + Math.pow(u, 0.82) * 23.0);
    snowWaveRingB.material.opacity = 0.65 * Math.sin(u * Math.PI) * (1 - u * 0.45);
  }
  radialSnowBurst.update((p, out) => {
    const a = swAge - p.delay;
    if (a <= 0 || a > 3.2) { out.set(0, 0, 0); return 0; }
    const dist = (1 - Math.exp(-a * 1.15)) * p.speed * 1.9 + a * 2.2;
    const ang = p.angle + a * 0.35;
    out.set(
      center.x + Math.cos(ang) * dist,
      Math.max(0.08, p.y0 + p.lift * a + Math.sin(a * 3.2 + p.phase) * 0.35 - a * a * 0.14),
      center.z + Math.sin(ang) * dist
    );
    return 1.05 * ease(0, 0.25, a) * (1 - ease(1.4, 3.2, a));
  }, swAge >= 0 && swAge < 4.0);

  // Act 2 (32.1s -> 35.1s): Deepen winter snow elements across lake, forest & sky
  const snowDeepen = ease(snowDeepenStart, snowDeepenEnd, t);
  floorMat.uniforms.snowCover.value = snowDeepen;
  for (const fm of forestSnowMats) {
    fm.emissiveIntensity = 0.12 + snowDeepen * 0.24;
  }
  deepSnow.update((p, out) => {
    out.set(
      p.x + Math.sin(t * 0.52 * p.drift + p.phase) * 1.25,
      ((p.y - t * (0.34 + p.size * 2.6)) % 22 + 22) % 22,
      p.z + Math.cos(t * 0.44 * p.drift + p.phase) * 0.65
    );
    return snowDeepen * (0.38 + p.size * 1.45);
  }, snowDeepen > 0.005);

  // Act 3 (34.7s -> 38.6s): 4 intertwined spiraling columns of upward snowflakes summoning the stationary 3D Snowman!
  const smOffX = narrow() ? 1.65 : snowmanBaseOffset.x;
  const smOffZ = narrow() ? 3.95 : snowmanBaseOffset.z;
  const smX = center.x + smOffX;
  const smZ = center.z + smOffZ;
  const spAge = t - spiralStart;
  const spActive = spAge >= 0 && spAge < 4.3;
  spiralBaseRing.visible = spActive;
  if (spActive) {
    const spEnv = ease(0, 0.55, spAge) * (1 - ease(3.1, 4.3, spAge));
    spiralBaseRing.position.set(smX, 0.04, smZ);
    spiralBaseRing.rotation.z = t * 1.8;
    spiralBaseRing.scale.setScalar(0.5 + 0.65 * ease(0, 1.2, spAge));
    spiralBaseRing.material.opacity = spEnv * 0.72;
  }
  snowmanSpiral.update((p, out) => {
    if (!spActive) { out.set(0, 0, 0); return 0; }
    const progress = clamp((spAge - p.u * 1.45) / 2.25);
    if (progress <= 0 || progress >= 1) { out.set(0, 0, 0); return 0; }
    const converge = ease(1.65, 2.75, spAge);
    const baseRad = lerp(1.15 * (1 - progress * 0.55), 0.18 + 0.35 * (1 - progress), converge);
    const angle = p.strand * (tau / 4) + progress * tau * 2.8 + t * 3.6 + p.jitter;
    const h = progress * 2.75 + Math.sin(p.phase + t * 4) * 0.08;
    out.set(
      smX + Math.cos(angle) * (baseRad + p.jitter * 0.5),
      Math.max(0.05, h),
      smZ + Math.sin(angle) * (baseRad + p.jitter * 0.5)
    );
    const fadeIn = ease(0, 0.16, progress);
    const fadeOut = 1 - ease(0.75, 1.0, progress);
    const globalOut = 1 - ease(3.0, 4.3, spAge);
    return 1.15 * fadeIn * fadeOut * globalOut;
  }, spActive);

  // 3D Snowman materializes from the swirling snowflakes!
  const smPopU = clamp((t - snowmanSummonStart) / 1.35);
  const smPop = smPopU > 0 ? easeOutBack(smPopU) : 0;
  snowmanGroup.visible = smPop > 0.005;
  if (snowmanGroup.visible) {
    const jAge = t - snowmanJumpTime;
    const jumping = jAge >= 0 && jAge < 0.9;
    const jumpArc = jumping ? Math.sin((jAge / 0.9) * Math.PI) * 0.52 : 0;
    const jumpSpin = jumping ? ease(0, 0.9, jAge) * tau : 0;
    const summonSpin = (1 - ease(0, 1.0, smPopU)) * Math.PI * 1.5;
    const sway = reduced.matches ? 0 : Math.sin(t * 2.0 + 1.2) * 0.055 * (1 + beatEnergy * 0.65);
    const bob = reduced.matches ? 0 : Math.abs(Math.sin(t * 2.0 + 1.2)) * 0.025 + beatEnergy * 0.035;
    const hoverBoost = snowmanHovered && elapsed >= duration ? 1.07 : 1.0;
    // Turn warmly toward QQxin when she walks over to greet him!
    const qqVisit = qqxinAct.kind === 'snowman' && qqxinAct.arrived && t < qqxinAct.endAt;
    const smBaseYaw = qqVisit ? Math.atan2(qqxinWorldPos.x - smX, qqxinWorldPos.z - smZ) : -0.45;
    snowmanGroup.scale.setScalar(smPop * hoverBoost);
    snowmanGroup.position.set(smX, -0.04 + bob + jumpArc, smZ);
    snowmanGroup.rotation.set(0, smBaseYaw + summonSpin + jumpSpin, sway);
    snowmanLight.intensity = smPop * (1.35 + beatEnergy * 0.5) + (spActive ? 1.4 : 0);
    snowmanLight.position.set(smX - 0.35, 1.8, smZ + 1.35);
    snowmanShadow.visible = true;
    snowmanShadow.position.set(smX, 0.008, smZ);
    snowmanShadow.material.opacity = 0.65 * smPop * Math.exp(-(bob + jumpArc) * 1.3);
    snowmanShadow.scale.setScalar(smPop * (1 + (bob + jumpArc) * 0.22));
  } else {
    snowmanLight.intensity = spActive ? 1.8 * ease(0, 0.8, spAge) : 0;
    snowmanLight.position.set(smX, 1.4, smZ + 1.1);
    snowmanShadow.visible = false;
  }

  updateFireworks(t);
  updateLanterns(t);

  glimmer.update((p, out, i) => {
    const a = i * tau / 18 + t * 0.45;
    const rad = 0.14 + 0.28 * ((i % 3) / 2);
    out.set(center.x + Math.cos(a) * rad, treeHeight + 0.08 + Math.sin(a * 2 + t) * 0.14, center.z + Math.sin(a) * rad);
    return shine * (0.12 + starPulse * 0.12 + 0.04 * Math.sin(t * 3.4 + i));
  }, starTopper.visible);

  // Act 4: Crystal Snow-Globe Music Box reveal (39.2s -> 46.2s)
  const globeRev = ease(globeRevealStart, globeRevealEnd, t);
  const globeVis = clamp(globeRev * 1.15, 0, 1);
  floorMat.uniforms.globeReveal.value = globeRev;
  globeGlass.visible = globeVis > 0.005;
  if (globeGlass.visible) {
    globeGlassMat.uniforms.time.value = t;
    globeGlassMat.uniforms.reveal.value = ease(0.05, 0.95, globeVis);
  }
  musicBoxGroup.visible = globeVis > 0.005;
  if (musicBoxGroup.visible) {
    const riseMB = ease(0.0, 0.82, globeVis);
    musicBoxGroup.position.set(center.x, lerp(-2.6, -0.04, riseMB), center.z);
    musicBoxGroup.scale.setScalar(lerp(0.92, 1.0, riseMB));
    musicBoxLight.intensity = riseMB * 2.6;
    if (musicBoxKeyPivot && !reduced.matches) {
      // Continuously turn the brass wind-up key in sync with the winter music box melody!
      musicBoxKeyPivot.rotation.x = t * 1.15;
    }
  } else {
    musicBoxLight.intensity = 0;
  }

  // Dynamic cinematic Depth-of-Field auto-focus tracking (sleigh -> hero gift -> close-up QQxin knock -> Christmas tree / Music Box)
  if (dofPass) {
    const shipDist = camera.position.distanceTo(ship);
    const boxDist = camera.position.distanceTo(dropped.g.position);
    const treeFocusPos = V(center.x, 3.6, center.z);
    const treeDist = camera.position.distanceTo(treeFocusPos);
    const toBox = ease(dropTime, 8.3, t);
    const toTree = ease(burstTime, 25.5, t);
    let focusDist = lerp(lerp(shipDist, boxDist, toBox), treeDist, toTree);
    focusDist = lerp(focusDist, 3.15, qqxinCloseupBlend);
    dofPass.uniforms.uFocus.value = Math.max(2.2, focusDist);
    // Wide crisp focal deadzone around sleigh/tree; tight shallow DOF during QQxin close-up knock!
    dofPass.uniforms.uFocalBand.value = lerp(lerp(4.5, 6.2, toTree), 1.4, qqxinCloseupBlend);
    dofPass.uniforms.uRange.value = lerp(lerp(22.0, 28.0, toTree), 12.0, qqxinCloseupBlend);
    dofPass.uniforms.uMaxBlur.value = lerp(lerp(8.5, 6.8, toTree), 10.5, qqxinCloseupBlend);
  }

  // Subtle dynamic bloom boost on burst & runner arrival
  if (bloomPass) {
    bloomPass.strength = 0.25 + flash * 0.28 + arrival * 0.18;
  }

  composer.render();

  title.classList.toggle('visible', t >= revealTime);
  if (t >= revealTime) {
    const phase = ((t - revealTime) % 6.2) / 6.2;
    const pass = clamp(phase / 0.74);
    title.style.setProperty('--letter-light', (96 - 91 * pass) + '%');
  }
  for (const [i, line] of blessingLines.entries()) {
    const start = revealTime + 0.22 + i * 0.72;
    const visibility = reduced.matches && t >= duration ? 1 : ease(start, start + 0.88, t);
    line.style.opacity = visibility;
    line.style.transform = 'translateY(' + ((1 - visibility) * 7) + 'px)';
  }
}

// ============================================================
// 9. SILKY 60FPS LOOP, INERTIAL INTERACTION & AUDIO SYNC
// ============================================================
let elapsed = reduced.matches ? duration : 0;
let paused = false, previous;
let idleStart = 0;
let introWatched = reduced.matches, lightReplay = 26.12;
let soundEnabled = true, awaitingGesture = false, ambientActive = false;
let sparkle;
let manual = false;
let drag;

renderer.domElement.addEventListener('pointerdown', event => {
  if (elapsed < duration || manual || reduced.matches) return;
  drag = { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, moved: false };
  viewerVelocity = 0;
  renderer.domElement.setPointerCapture(event.pointerId);
});
renderer.domElement.addEventListener('pointermove', event => {
  if (!drag) {
    // Hover detection on QQxin chibi & base gift boxes after reveal
    if (elapsed >= duration && !manual && !reduced.matches) {
      const ray = new T.Raycaster();
      ray.setFromCamera({ x: event.clientX / innerWidth * 2 - 1, y: 1 - event.clientY / innerHeight * 2 }, camera);
      const qHits = ray.intersectObject(qqxinHitMesh, false);
      qqxinHovered = qHits.length > 0;
      const smHits = (!qqxinHovered && snowmanGroup.visible) ? ray.intersectObject(snowmanHitMesh, false) : [];
      snowmanHovered = smHits.length > 0;
      const hits = (qqxinHovered || snowmanHovered) ? [] : ray.intersectObjects(baseGiftHitTargets, false);
      hoveredGiftIndex = hits.length ? hits[0].object.userData.giftIndex : -1;
      renderer.domElement.style.cursor = (qqxinHovered || snowmanHovered || hoveredGiftIndex >= 0) ? 'pointer' : '';
    }
    return;
  }
  drag.moved ||= Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 6;
  if (!drag.moved) return;
  // Natural drag direction: dragging right turns the front of the Christmas tree to the right!
  const dx = -(event.clientX - drag.x) * 0.0068;
  const dy = (event.clientY - drag.y) * 0.0028;
  viewerAngle = (viewerAngle + dx) % tau;
  viewerVelocity = dx * 0.92;
  targetPitch = Math.max(-0.35, Math.min(0.45, targetPitch + dy));
  drag.x = event.clientX;
  drag.y = event.clientY;
});
renderer.domElement.addEventListener('pointerup', event => {
  if (!drag || drag.moved || elapsed < duration) return;
  const ray = new T.Raycaster();
  ray.setFromCamera({ x: event.clientX / innerWidth * 2 - 1, y: 1 - event.clientY / innerHeight * 2 }, camera);
  // 0. Check if clicking the QQxin chibi figure
  if (ray.intersectObject(qqxinHitMesh, false).length) {
    const nowSec = currentTime();
    qqxinJumpTime = nowSec;
    const wp = V(0, 0, 0);
    qqxinGroup.getWorldPosition(wp);
    wp.y += 1.65;
    sparkle = { at: wp, time: nowSec };
    playGiftChimeSfx();
    launchFirework(nowSec, true);
    giftBadge.textContent = '✦ 专属主角 · QQ 馨 ✦';
    giftTitle.textContent = '圣诞快乐，可爱的 QQ 馨';
    giftBody.textContent = '你就是这个冬夜里最闪闪发光的小主角！愿黑长直微风吹拂的每一天，都有星光、烟花和满怀的好运一直陪着你。';
    giftModal.classList.add('open');
    return;
  }
  // 0.5. Check if clicking the summoned 3D Snowman
  if (snowmanGroup.visible && ray.intersectObject(snowmanHitMesh, false).length) {
    const nowSec = currentTime();
    snowmanJumpTime = nowSec;
    const wp = V(0, 0, 0);
    snowmanGroup.getWorldPosition(wp);
    commandQQxin('snowman', V(wp.x - 1.18, -0.04, wp.z + 0.18), V(wp.x, 1.25, wp.z), nowSec, '雪人你好呀 ⛄', -1, 3.4);
    wp.y += 1.5;
    sparkle = { at: wp, time: nowSec };
    playGiftChimeSfx();
    giftBadge.textContent = '✦ 冰雪小守护 · 圣诞雪人 ✦';
    giftTitle.textContent = '由魔法雪花凝聚而成的雪人';
    giftBody.textContent = '当整片冬夜的雪花为你旋转凝聚，我就诞生在圣诞树旁啦！这个冬天，我会一直守在这里，陪 QQ 馨看漫天雪落与星光烟花。';
    giftModal.classList.add('open');
    return;
  }
  // 1. Check if clicking one of the 7 base gift boxes
  const giftHits = ray.intersectObjects(baseGiftHitTargets, false);
  if (giftHits.length) {
    const idx = giftHits[0].object.userData.giftIndex;
    if (baseGifts[idx]) {
      const nowSec = currentTime();
      const gp = V(0, 0, 0);
      baseGifts[idx].g.getWorldPosition(gp);
      commandQQxin('gift', getGiftStandPos(idx), V(gp.x, 0.5, gp.z), nowSec, '拆开礼物啦 🎁', idx, 3.0);
      openGiftCard(baseGifts[idx]);
    }
    return;
  }
  // 1.5. Check if clicking the Christmas tree itself -> QQxin walks over and lights up the tree!
  if (ray.intersectObject(treeHitMesh, false).length) {
    const nowSec = currentTime();
    commandQQxin('tree', V(center.x - 0.72, -0.04, center.z + 4.08), V(center.x, 3.8, center.z), nowSec, '点亮圣诞树的星光 ✨', -1, 3.5);
    playGiftChimeSfx();
    return;
  }
  // 2. Otherwise release a glowing wish lantern + stardust burst in the night sky
  const plane = new T.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(V(0, 0, 0)), center);
  const at = ray.ray.intersectPlane(plane, V(0, 0, 0));
  if (at) {
    const nowSec = currentTime();
    sparkle = { at, time: nowSec };
    spawnWishLantern(at, nowSec);
  }
});
for (const ev of ['lostpointercapture', 'pointerup', 'pointercancel']) {
  renderer.domElement.addEventListener(ev, () => { drag = undefined; });
}

let renderScale = 1, slowFrames = 0, smoothFrames = 0;
function resize() {
  const pr = Math.min(devicePixelRatio, innerWidth < 700 ? 1.35 : 1.75) * renderScale;
  renderer.setPixelRatio(pr);
  renderer.setSize(innerWidth, innerHeight);
  composer.setPixelRatio(pr);
  composer.setSize(innerWidth, innerHeight);
  if (bloomPass) bloomPass.resolution.set(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  if (dofPass) dofPass.setSize(innerWidth, innerHeight);
  const px = innerHeight * pr;
  skyStarMat.uniforms.pixels.value = px;
  fwMat.uniforms.pixels.value = px;
  for (const c of [tree, needles, branchHalo, fgBokeh, fragments, snow, deepSnow, radialSnowBurst, snowmanSpiral, dust, wake, hoofSparks, breathMist, dropTrail, lightRunner, touchStars, glimmer]) {
    c.mat.uniforms.pixels.value = px;
  }
  render(currentTime());
}

function sync() {
  const done = elapsed >= duration;
  play.hidden = !done;
  lights.hidden = !done || reduced.matches;
  stage.classList.toggle('finished', done);
}

play.onclick = () => {
  elapsed = 0;
  paused = false;
  viewerAngle = 0;
  viewerVelocity = 0;
  viewerPitch = 0;
  targetPitch = 0;
  idleStart = 0;
  lightReplay = 26.12;
  nextAutoFirework = 28.0;
  sparkle = undefined;
  ambientActive = false;
  ambient.currentTime = 0;
  knock1Fired = false;
  knock2Fired = false;
  snowmanGreetFired = false;
  snowWaveSfxFired = false;
  qqxinReactUntil = -99;
  qqxinStateInit = false;
  qqxinNextAutoAt = 42.5;
  qqxinAutoCycle = 0;
  qqxinAct.kind = 'idle';
  qqxinAct.arrived = true;
  qqxinAct.endAt = -99;
  qqxinAct.actionFired = false;
  globeZoomTarget = 0;
  globeZoom = 0;
  closeGiftCard();
  for (const bg of baseGifts) { bg.opened = false; bg.openProgress = 0; bg.nudgeTime = -99; }
  for (const l of lanternPool) { l.active = false; l.g.visible = false; }
  for (const b of fwBursts) { b.active = false; }
  sync();
  syncAudio();
};

function currentTime() {
  return elapsed >= duration && idleStart ? duration + (performance.now() - idleStart) / 1000 : elapsed;
}

lights.onclick = () => {
  if (!idleStart) idleStart = performance.now();
  lightReplay = currentTime();
};

renderer.domElement.tabIndex = 0;
renderer.domElement.setAttribute('aria-label', '圣诞树场景，片尾可拖动或用方向键旋转');
renderer.domElement.addEventListener('keydown', event => {
  if (elapsed < duration || reduced.matches || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  viewerVelocity += event.key === 'ArrowLeft' ? 0.042 : -0.042;
});
renderer.domElement.addEventListener('wheel', event => {
  if (elapsed < duration) return;
  event.preventDefault();
  globeZoomTarget = clamp(globeZoomTarget + Math.sign(event.deltaY) * 0.14, -0.92, 0.25);
}, { passive: false });

function syncAudio() {
  const time = currentTime();
  const useAmbient = ambientActive || time >= (audio.duration || 36) - 0.07;
  const track = useAmbient ? ambient : audio;
  const other = useAmbient ? audio : ambient;
  other.pause();
  if (!useAmbient && Math.abs(audio.currentTime - time) > 0.12) audio.currentTime = time;
  initAudioAnalyser();
  track.play().then(() => {
    awaitingGesture = false;
  }).catch(error => {
    if (error.name === 'NotAllowedError') {
      awaitingGesture = true;
    }
  });
}

audio.addEventListener('ended', () => {
  ambientActive = true;
  syncAudio();
});

for (const ev of ['pointerdown', 'touchstart', 'keydown']) {
  addEventListener(ev, () => {
    if (awaitingGesture || (audio.paused && ambient.paused)) syncAudio();
  });
}

let snowWaveSfxFired = false;
function openIntroSeal() {
  if (introOpened || !assetsReady) return;
  introOpened = true;
  if (introSeal) introSeal.classList.add('opened');
  playSealOpenSfx();
  syncAudio();
}
if (introSeal) {
  introSeal.addEventListener('click', openIntroSeal);
  introSeal.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openIntroSeal(); }
  });
}

addEventListener('resize', resize);
sync();
window.preview = {
  duration,
  seek(t) {
    manual = true;
    introOpened = true;
    if (introSeal) introSeal.classList.add('opened');
    elapsed = t;
    idleStart = 0;
    sync();
    render(t);
  },
};

let preIntroClock = 0;
function frame(now) {
  const dtSec = Math.min(0.1, (now - (previous ?? now)) / 1000);
  if (!manual && !introOpened) {
    // Gently animate snowfall & aurora behind the frosted intro seal while waiting for user click
    preIntroClock += dtSec;
    skyDomeMat.uniforms.time.value = preIntroClock;
    mistMat.uniforms.time.value = preIntroClock;
    auroraMatA.uniforms.time.value = preIntroClock;
    auroraMatB.uniforms.time.value = preIntroClock;
    skyStarMat.uniforms.time.value = preIntroClock;
    snow.update((p, out) => {
      out.set(
        p.x + Math.sin(preIntroClock * 0.45 * p.drift + p.phase) * 0.92,
        ((p.y - preIntroClock * (0.24 + p.size * 2.8)) % 21 + 21) % 21,
        p.z + Math.cos(preIntroClock * 0.38 * p.drift + p.phase) * 0.45
      );
      return 0.24 + p.size * 1.15;
    });
    composer.render();
    previous = now;
    requestAnimationFrame(frame);
    return;
  }
  if (!manual && !paused && elapsed < duration) {
    const before = elapsed;
    elapsed = Math.min(duration, elapsed + dtSec);
    render(elapsed);
    if (soundEnabled && !audio.paused && Math.abs(audio.currentTime - elapsed) > 0.34) audio.currentTime = elapsed;
    if (before < duration && elapsed >= duration) { introWatched = true; sync(); }
  }
  if (!manual && !reduced.matches && elapsed >= duration) {
    idleStart ||= now;
    // Inertial rotation damping & smooth pitch easing at full 60fps
    if (!drag) {
      viewerAngle = (viewerAngle + viewerVelocity) % tau;
      viewerVelocity *= Math.pow(0.06, dtSec);
      if (Math.abs(viewerVelocity) < 0.00005) viewerVelocity = 0;
      targetPitch *= Math.pow(0.18, dtSec);
    }
    viewerPitch = lerp(viewerPitch, targetPitch, 1 - Math.exp(-8 * dtSec));
    render(duration + (now - idleStart) / 1000);
  }
  if (!manual && previous && document.visibilityState === 'visible') {
    const interval = now - previous;
    if (interval > 32 && interval < 500) {
      slowFrames++;
      smoothFrames = 0;
    } else if (interval < 22) {
      smoothFrames++;
      slowFrames = Math.max(0, slowFrames - 1);
    }
    if (slowFrames > 32 && renderScale > 0.65) {
      renderScale = Math.max(0.65, renderScale - 0.15);
      slowFrames = 0;
      resize();
    } else if (smoothFrames > 260 && renderScale < 1) {
      renderScale = Math.min(1, renderScale + 0.1);
      smoothFrames = 0;
      resize();
    }
  }
  previous = now;
  requestAnimationFrame(frame);
}

Promise.all([
  readModel('santa'),
  readModel('reindeer'),
  readModel('sleigh'),
  readModel('giftBase'),
  readModel('giftLid'),
  readModel('pine'),
  readModel('fir'),
  readModel('boulder'),
  readModel('chalet'),
  readModel('pier'),
  readModel('lamp'),
  readModel('qqxin'),
  readModel('snowman'),
  readModel('musicBox'),
]).then(([santa, reindeer, sleighModel, giftBase, giftLid, pine, fir, boulder, chalet, pier, lamp, qqxin, snowman, musicBox]) => {
  prepareScultaSleigh(sleighModel);
  swapGiftGeometry(dropped, giftBase, giftLid, 1.04, purple, satin);
  for (const bg of baseGifts) {
    swapGiftGeometry(bg, giftBase, giftLid, bg.size, bg.mat, bg.rib);
  }
  prepareDriver(santa);
  prepareReindeer(reindeer);
  prepareScultaForest(pine, fir);
  prepareScultaBoulders(boulder);
  prepareScultaVillage(chalet);
  prepareScultaPiers(pier);
  prepareScultaLamps(lamp);
  prepareQQxin(qqxin);
  prepareSnowman(snowman);
  prepareMusicBox(musicBox);
  assetsReady = true;
  if (sealCta) sealCta.textContent = '点击开启惊喜';
  resize();
  window.preview.ready = true;
  if (introOpened) syncAudio();
  requestAnimationFrame(frame);
}).catch(error => {
  document.querySelector('.error').hidden = false;
  console.error(error);
});
