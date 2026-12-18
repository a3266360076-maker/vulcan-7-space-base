
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// ============================================================
// 渲染器 / 场景 / 相机
// ============================================================
const stage = document.getElementById('stage');
// 渲染器创建兜底：部分双显卡 / 节能模式 / 远程桌面的 Windows 环境里，
// 请求 high-performance 独显会直接拿不到 WebGL 上下文；失败时依次回退到默认显卡与最简参数
function createRenderer(){
  const attempts = [
    { antialias: false, stencil: false, powerPreference: 'high-performance' },
    { antialias: false, stencil: false, powerPreference: 'default' },
    { antialias: false, stencil: false }
  ];
  let lastError = null;
  for (let i = 0; i < attempts.length; i++){
    try { return new THREE.WebGLRenderer(attempts[i]); }
    catch (err){ lastError = err; }
  }
  throw lastError || new Error('Error creating WebGL context.');
}
const renderer = createRenderer();
// 画质档位：以“清晰优先”为原则，分辨率最低只降到 0.78；
// 还不够流畅时先拉长阴影刷新间隔，最后才关闭阴影，不再继续糊画面
const TIERS = [
  { scale: 1.00, bloom: 0.55, shadowEvery: 2, shadowOn: true },
  { scale: 0.90, bloom: 0.50, shadowEvery: 2, shadowOn: true },
  { scale: 0.82, bloom: 0.45, shadowEvery: 3, shadowOn: true },
  { scale: 0.78, bloom: 0.42, shadowEvery: 3, shadowOn: false }
];
let tier = 0;
// 触屏小屏设备降低像素比上限，换取更稳的帧率与更低的发热/耗电
const MOBILE = matchMedia('(pointer: coarse)').matches && Math.min(window.innerWidth, window.innerHeight) < 720;
const BASE_PR = Math.min(window.devicePixelRatio || 1, MOBILE ? 1.25 : 1.5);
const pixelRatio = () => BASE_PR * TIERS[tier].scale;
renderer.setPixelRatio(pixelRatio());
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;      // 比 PCFSoft 便宜，配合隔帧更新
renderer.shadowMap.autoUpdate = false;             // 手动节流，每两帧刷新一次阴影贴图
renderer.shadowMap.needsUpdate = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x04060a);
scene.fog = new THREE.FogExp2(0x04060a, 0.0040);

// 轻量级环境反射贴图：让高金属度材质、玻璃和飞船座舱盖呈现工业反光
const pmrem = new THREE.PMREMGenerator(renderer);
const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environment = envTex;
scene.environmentIntensity = 0.28; // 压低环境反射避免暗部发灰
pmrem.dispose();

const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.5, 700);

const labelRenderer = new CSS2DRenderer();
labelRenderer.setSize(window.innerWidth, window.innerHeight);
labelRenderer.domElement.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:2;';
labelRenderer.domElement.className = 'labels';
stage.appendChild(labelRenderer.domElement);

// 给后处理管线开启 4x 硬件 MSAA（WebGL2 多重采样半浮点 RT），替代会涂抹细节的 FXAA
const rt = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, {
  type: THREE.HalfFloatType,
  samples: Math.min(2, renderer.capabilities.maxSamples || 0)   // 2x MSAA 已足够干净，带宽约为 4x 的一半
});
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
// 压低 Bloom 强度、提高阈值：收掉环和储罐周围那层泛白雾感
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.38, 0.4, 0.85);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// 统一管理渲染尺寸：像素比 + Bloom 低分辨率
function resizePipeline(){
  const w = window.innerWidth, h = window.innerHeight;
  const pr = pixelRatio();
  camera.aspect = w/h; camera.updateProjectionMatrix();
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h);
  composer.setPixelRatio(pr);
  composer.setSize(w, h);
  const br = TIERS[tier].bloom;
  bloom.setSize(Math.max(8, Math.round(w*pr*br)), Math.max(8, Math.round(h*pr*br)));
  labelRenderer.setSize(w, h);
}
resizePipeline();

// ============================================================
// 工具函数
// ============================================================
function makeCanvas(w, h, draw){
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const std = (o) => new THREE.MeshStandardMaterial(o);
const hdrBasic = (hex, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k) });

// ============================================================
// 程序化贴图
// ============================================================
const deckTex = makeCanvas(512, 512, (g) => {
  g.fillStyle = '#3c4048'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2800; i++){
    const x = Math.random()*512, y = Math.random()*512, v = Math.random() > .5 ? 255 : 0;
    g.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',' + (0.015 + Math.random()*0.035) + ')';
    g.fillRect(x, y, 1 + Math.random()*2, 1 + Math.random()*2);
  }
  for (let i = 0; i <= 4; i++){
    g.strokeStyle = 'rgba(0,0,0,.42)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(i*128, 0); g.lineTo(i*128, 512); g.stroke();
    g.beginPath(); g.moveTo(0, i*128); g.lineTo(512, i*128); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.075)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(i*128 + 3, 0); g.lineTo(i*128 + 3, 512); g.stroke();
    g.beginPath(); g.moveTo(0, i*128 + 3); g.lineTo(512, i*128 + 3); g.stroke();
  }
  for (let i = 0; i < 30; i++){
    g.strokeStyle = 'rgba(255,255,255,.045)'; g.lineWidth = 1;
    const x = Math.random()*512, y = Math.random()*512;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.random()*46 - 23, y + Math.random()*46 - 23); g.stroke();
  }
});
deckTex.wrapS = deckTex.wrapT = THREE.RepeatWrapping;
deckTex.repeat.set(0.09, 0.09);

const cmdSignTex = makeCanvas(2048, 162, (g) => {
  // 贴图比例 12.64:1 与招牌平面(12.85×1.02)一致，文字不再被横向拉伸
  g.scale(2, 2);
  const W = 1024, H = 81;
  g.fillStyle = '#07090c'; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255,122,46,.9)'; g.lineWidth = 2; g.strokeRect(1.5, 1.5, W - 3, H - 3);
  g.fillStyle = '#ff7a26'; g.fillRect(16, 22, 6, 37); g.fillRect(W - 22, 22, 6, 37);
  g.textBaseline = 'middle'; g.textAlign = 'left';

  // 按实际测量宽度排版：整体等比缩放填满内框（不同机器字体宽度不同也不会重叠/出框）
  const segs = [
    { t: 'ARGUS-07', f: '700 40px Consolas, "Segoe UI", "Arial Black", sans-serif', c: '#f3f6fb', gap: 22 },
    { t: '//', f: '700 36px Consolas, "Segoe UI", sans-serif', c: '#ff8a3c', gap: 22 },
    { t: '指挥与矿控中心', f: '700 38px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Source Han Sans SC", sans-serif', c: '#f3f6fb', gap: 22 },
    { t: 'COMMAND & ORE CONTROL', f: '600 15px Consolas, "Segoe UI", sans-serif', c: '#b3c0d1', gap: 0 }
  ];
  const LEFT = 34, RIGHT = W - 34, MAXW = RIGHT - LEFT;
  const fontAt = (f, k) => f.replace(/(\d+(?:\.\d+)?)px/, (m, n) => (parseFloat(n) * k).toFixed(2) + 'px');
  function measure(k){
    let x = 0; const w = [];
    segs.forEach(s => {
      g.font = fontAt(s.f, k);
      const ww = g.measureText(s.t).width;
      w.push(ww); x += ww + s.gap * k;
    });
    return { w: w, total: x };
  }
  const L0 = measure(1);
  const k = Math.min(MAXW / L0.total, 1.22);      // 允许放大填满，同时限制字高不顶边
  const L = measure(k);
  let x = LEFT + Math.max(0, (MAXW - L.total) / 2);
  const cy = H / 2 + 1;
  segs.forEach((s, i) => {
    g.font = fontAt(s.f, k);
    g.fillStyle = s.c;
    g.fillText(s.t, x, cy);
    x += L.w[i] + s.gap * k;
  });
});
cmdSignTex.anisotropy = 16;

const winTex = makeCanvas(256, 160, (g) => {
  const grd = g.createLinearGradient(0, 0, 0, 160);
  grd.addColorStop(0, '#ffe0ad'); grd.addColorStop(.55, '#ffb264'); grd.addColorStop(1, '#c06e2a');
  g.fillStyle = grd; g.fillRect(0, 0, 256, 160);
  g.fillStyle = 'rgba(40,22,10,.78)';
  g.fillRect(0, 112, 256, 48); g.fillRect(26, 86, 58, 26); g.fillRect(150, 78, 44, 34); g.fillRect(206, 64, 18, 48);
  g.strokeStyle = 'rgba(30,15,5,.32)'; g.lineWidth = 2;
  for (let y = 8; y < 68; y += 9){ g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
  g.fillStyle = '#16181c'; g.fillRect(122, 0, 8, 160); g.fillRect(0, 0, 256, 6); g.fillRect(0, 154, 256, 6); g.fillRect(0, 0, 6, 160); g.fillRect(250, 0, 6, 160);
});

const holoTex = makeCanvas(1024, 1024, (g) => {
  const cx = 512, cy = 512;
  g.clearRect(0, 0, 1024, 1024);
  let grd = g.createRadialGradient(cx, cy, 50, cx, cy, 500);
  grd.addColorStop(0, 'rgba(34,70,104,.62)'); grd.addColorStop(.62, 'rgba(12,26,42,.3)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.beginPath(); g.arc(cx, cy, 500, 0, Math.PI*2); g.fill();
  // faint polar grid
  g.strokeStyle = 'rgba(120,180,230,.22)'; g.lineWidth = 2;
  for (let r = 120; r <= 460; r += 85){ g.beginPath(); g.arc(cx, cy, r, 0, Math.PI*2); g.stroke(); }
  for (let i = 0; i < 12; i++){
    const a = i/12*Math.PI*2;
    g.beginPath(); g.moveTo(cx + Math.cos(a)*110, cy + Math.sin(a)*110); g.lineTo(cx + Math.cos(a)*470, cy + Math.sin(a)*470); g.stroke();
  }
  // outer bright rings
  g.strokeStyle = 'rgba(190,235,255,.95)'; g.lineWidth = 9; g.beginPath(); g.arc(cx, cy, 430, 0, Math.PI*2); g.stroke();
  g.strokeStyle = 'rgba(150,210,245,.55)'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, 452, 0, Math.PI*2); g.stroke();
  // orange arcs
  g.strokeStyle = 'rgba(255,145,60,.98)'; g.lineWidth = 16; g.lineCap = 'round';
  g.beginPath(); g.arc(cx, cy, 390, -2.55, -1.5); g.stroke();
  g.beginPath(); g.arc(cx, cy, 390, -0.35, 1.15); g.stroke();
  g.strokeStyle = 'rgba(160,225,255,.9)'; g.lineWidth = 10; g.lineCap = 'butt';
  g.beginPath(); g.arc(cx, cy, 340, 1.55, 2.75); g.stroke();
  // tick marks
  for (let i = 0; i < 72; i++){
    const a = i/72*Math.PI*2, big = i % 6 === 0;
    g.strokeStyle = big ? 'rgba(235,248,255,.95)' : 'rgba(170,215,245,.55)';
    g.lineWidth = big ? 6 : 3;
    g.beginPath();
    g.moveTo(cx + Math.cos(a)*358, cy + Math.sin(a)*358);
    g.lineTo(cx + Math.cos(a)*(big ? 380 : 370), cy + Math.sin(a)*(big ? 380 : 370));
    g.stroke();
  }
  // dashed mid ring
  g.strokeStyle = 'rgba(160,225,255,.8)'; g.lineWidth = 6; g.setLineDash([26, 18]);
  g.beginPath(); g.arc(cx, cy, 268, 0, Math.PI*2); g.stroke(); g.setLineDash([]);
  // inner orbit ellipse
  g.strokeStyle = 'rgba(255,150,70,.85)'; g.lineWidth = 4;
  g.beginPath(); g.ellipse(cx, cy, 190, 86, -0.42, 0, Math.PI*2); g.stroke();
  // core
  g.fillStyle = 'rgba(255,150,60,1)'; g.beginPath(); g.arc(cx, cy, 30, 0, Math.PI*2); g.fill();
  g.fillStyle = 'rgba(255,235,200,.95)'; g.beginPath(); g.arc(cx, cy, 12, 0, Math.PI*2); g.fill();
  // nodes on ellipse
  const pts = [[cx - 178, cy - 78],[cx + 74, cy - 48],[cx + 172, cy + 84],[cx - 84, cy + 66]];
  pts.forEach(([x, y], i) => { g.fillStyle = i === 1 ? '#ff9a4d' : '#bfe8ff'; g.beginPath(); g.arc(x, y, 11, 0, Math.PI*2); g.fill(); });
  // labels
  g.fillStyle = 'rgba(190,225,250,.85)'; g.font = '600 26px Consolas, monospace'; g.textAlign = 'left';
  g.fillText('VULCAN-7 // ORBITAL ORE MAP', 72, 86);
  g.fillText('RESONANCE', 810, 930);
  g.fillStyle = 'rgba(255,150,70,.9)'; g.fillText('VEIN-07', 810, 900);
});

function screenTex(seed, accent, mode){
  let s = seed;
  const rnd = () => { s = (s*16807) % 2147483647; return (s % 1000) / 1000; };
  return makeCanvas(512, 320, (g) => {
    g.fillStyle = '#06101a'; g.fillRect(0, 0, 512, 320);
    g.fillStyle = accent; g.fillRect(18, 18, 10, 10);
    g.fillStyle = 'rgba(220,240,255,.85)'; g.fillRect(38, 20, 150, 7);
    g.fillStyle = 'rgba(160,190,220,.4)'; g.fillRect(400, 20, 92, 7);
    g.strokeStyle = 'rgba(120,170,220,.25)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(18, 40); g.lineTo(494, 40); g.stroke();
    if (mode === 0){
      for (let i = 0; i < 14; i++){
        const h = 40 + rnd()*175;
        g.fillStyle = i % 4 === 0 ? '#ff8a3c' : accent; g.globalAlpha = .85;
        g.fillRect(34 + i*22, 286 - h, 12, h);
      }
      g.globalAlpha = 1;
      g.strokeStyle = 'rgba(160,200,240,.2)';
      for (let y = 100; y < 290; y += 45){ g.beginPath(); g.moveTo(24, y); g.lineTo(340, y); g.stroke(); }
      g.strokeStyle = accent; g.lineWidth = 8; g.beginPath(); g.arc(420, 160, 52, Math.PI*0.8, Math.PI*2.05); g.stroke();
      g.strokeStyle = '#ff8a3c'; g.lineWidth = 8; g.beginPath(); g.arc(420, 160, 52, Math.PI*1.25, Math.PI*1.55); g.stroke();
      g.fillStyle = 'rgba(230,245,255,.92)'; g.font = '700 26px Consolas, monospace'; g.fillText('74.2', 392, 172);
      g.fillStyle = 'rgba(150,185,220,.6)'; g.font = '11px Consolas, monospace'; g.fillText('OUTPUT / MW', 380, 232);
    } else if (mode === 1){
      g.strokeStyle = accent; g.lineWidth = 2; g.beginPath();
      for (let x = 24; x < 330; x += 3){
        const y = 120 + Math.sin(x*0.07 + rnd()*2)*28 + (rnd() - .5)*22;
        if (x === 24) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
      g.strokeStyle = '#ff8a3c'; g.lineWidth = 1.5; g.beginPath();
      for (let x = 24; x < 330; x += 3){
        const y = 210 + Math.cos(x*0.05 + rnd())*18;
        if (x === 24) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
      g.fillStyle = 'rgba(160,200,235,.6)'; g.font = '12px Consolas, monospace';
      ['> VULCAN.ORBITAL  OK', '> ORE VEIN #07  148.6t', '> HARVEST ARM   RUN', '> DOCK-03  SLOT 2 BUSY', '> O2 RECYCLE   98.7%']
        .forEach((t, i) => g.fillText(t, 352, 66 + i*24));
      g.fillStyle = 'rgba(255,138,60,.9)'; g.fillRect(24, 252, 180, 6);
      g.fillStyle = 'rgba(160,200,235,.35)'; g.fillRect(24, 268, 240, 6); g.fillRect(24, 284, 120, 6);
    } else {
      g.strokeStyle = 'rgba(160,215,255,.6)'; g.lineWidth = 2;
      [36, 74, 112].forEach(r => { g.beginPath(); g.arc(160, 170, r, 0, Math.PI*2); g.stroke(); });
      g.beginPath(); g.moveTo(160, 50); g.lineTo(160, 290); g.moveTo(40, 170); g.lineTo(280, 170); g.stroke();
      g.fillStyle = '#ff8a3c'; g.beginPath(); g.arc(198, 132, 7, 0, Math.PI*2); g.fill();
      g.beginPath(); g.arc(120, 206, 5, 0, Math.PI*2); g.fill();
      g.strokeStyle = accent; g.beginPath(); g.arc(160, 170, 88, -0.6, 0.9); g.stroke();
      g.fillStyle = 'rgba(160,200,235,.6)';
      for (let i = 0; i < 5; i++){ g.fillRect(310, 70 + i*28, 120 + rnd()*50, 7); }
      g.fillStyle = 'rgba(255,138,60,.85)'; g.fillRect(310, 228, 96, 26);
    }
  });
}

const dockTex = makeCanvas(1024, 576, (g) => {
  g.fillStyle = '#383c44'; g.fillRect(0, 0, 1024, 576);
  for (let i = 0; i < 1500; i++){
    const v = Math.random() > .5 ? 255 : 0;
    g.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',' + (0.02 + Math.random()*0.03) + ')';
    g.fillRect(Math.random()*1024, Math.random()*576, 2, 2);
  }
  const bw = 34;
  g.save();
  g.beginPath(); g.rect(0, 0, 1024, 576); g.rect(bw, bw, 1024 - 2*bw, 576 - 2*bw); g.clip('evenodd');
  g.fillStyle = '#1d1f24'; g.fillRect(0, 0, 1024, 576);
  g.strokeStyle = '#ff8a2e'; g.lineWidth = 22;
  for (let i = -620; i < 1200; i += 64){ g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 600, 600); g.stroke(); }
  g.restore();
  g.strokeStyle = 'rgba(200,215,235,.5)'; g.lineWidth = 3; g.strokeRect(bw + 12, bw + 12, 1024 - 2*bw - 24, 576 - 2*bw - 24);
  g.strokeStyle = '#ff8a2e'; g.lineWidth = 8;
  [[bw + 12, bw + 12, 1, 1], [1024 - bw - 12, bw + 12, -1, 1], [bw + 12, 576 - bw - 12, 1, -1], [1024 - bw - 12, 576 - bw - 12, -1, -1]].forEach(([x, y, sx, sy]) => {
    g.beginPath(); g.moveTo(x + sx*46, y); g.lineTo(x, y); g.lineTo(x, y + sy*46); g.stroke();
  });
  g.strokeStyle = 'rgba(200,215,235,.35)'; g.lineWidth = 4; g.beginPath(); g.arc(512, 300, 150, 0, Math.PI*2); g.stroke();
  g.lineWidth = 2; g.beginPath(); g.arc(512, 300, 172, 0, Math.PI*2); g.stroke();
  g.beginPath(); g.moveTo(512 - 196, 300); g.lineTo(512 + 196, 300); g.moveTo(512, 300 - 196); g.lineTo(512, 300 + 196); g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(228,238,248,.92)'; g.font = '800 104px Consolas, "Arial Black", sans-serif'; g.fillText('DOCK-03', 512, 266);
  g.fillStyle = '#ff8a2e'; g.font = '700 23px Consolas, monospace'; g.fillText('HEAVY LIFT PAD  ·  MAX 42T', 512, 354);
  g.fillStyle = 'rgba(195,210,230,.7)'; g.font = '600 20px Consolas, monospace'; g.fillText('VULCAN-7  //  CARGO BAY 03', 512, 112);
  g.fillText('KEEP CLEAR', 512, 500);
});

const heliosTex = makeCanvas(1024, 220, (g) => {
  g.clearRect(0, 0, 1024, 220);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(205,218,235,.95)'; g.font = '800 132px Consolas, "Arial Black", sans-serif'; g.fillText('VULCAN-7', 512, 96);
  g.fillStyle = 'rgba(255,138,60,.95)'; g.fillRect(140, 172, 744, 6);
  g.fillStyle = 'rgba(190,205,225,.85)'; g.font = '600 24px Consolas, monospace'; g.fillText('ASTEROID MINING STATION  ·  SECTOR 7', 512, 198);
});
heliosTex.wrapS = heliosTex.wrapT = THREE.ClampToEdgeWrapping;

const solarTex = makeCanvas(256, 256, (g) => {
  g.fillStyle = '#0c1930'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(120,170,230,.5)'; g.lineWidth = 3;
  for (let i = 0; i <= 4; i++){
    g.beginPath(); g.moveTo(i*64, 0); g.lineTo(i*64, 256); g.stroke();
    g.beginPath(); g.moveTo(0, i*64); g.lineTo(256, i*64); g.stroke();
  }
  g.fillStyle = 'rgba(90,150,220,.14)'; g.fillRect(0, 0, 256, 34);
});

// 程序化装甲板凹凸/粗糙度贴图
const panelTex = makeCanvas(512, 512, (g) => {
  g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, 512, 512);
  // 细微金属噪点
  for (let i = 0; i < 3500; i++){
    const v = (135 + Math.random() * 45) | 0;
    g.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
    g.fillRect(Math.random()*512, Math.random()*512, 2, 1);
  }
  // 装甲拼接缝
  g.strokeStyle = '#3a3a3a'; g.lineWidth = 2;
  for (let i = 0; i <= 512; i += 128){
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke();
  }
  // 亮色倒角微边
  g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 1;
  for (let i = 0; i < 512; i += 128){
    g.beginPath(); g.moveTo(i + 2, 0); g.lineTo(i + 2, 512); g.stroke();
    g.beginPath(); g.moveTo(0, i + 2); g.lineTo(512, i + 2); g.stroke();
  }
});
panelTex.colorSpace = THREE.NoColorSpace;      // 凹凸/粗糙度是数据贴图，不做 sRGB 解码
panelTex.wrapS = panelTex.wrapT = THREE.RepeatWrapping;
panelTex.repeat.set(2, 2);

// ============================================================
// 材质
// ============================================================
const M = {
  deck: std({ map: deckTex, color: 0xe2e6ec, roughness: 0.82, metalness: 0.28 }),
  rock: std({ color: 0x14151b, roughness: 0.96, metalness: 0.08, flatShading: true }),
  metalLight: std({ color: 0xb4bac4, roughness: 0.42, metalness: 0.78, bumpMap: panelTex, bumpScale: 0.045, roughnessMap: panelTex }),
  metalMid: std({ color: 0x6a717c, roughness: 0.44, metalness: 0.72 }),
  metalDark: std({ color: 0x2c3038, roughness: 0.52, metalness: 0.62 }),
  shell: std({ color: 0x363b44, roughness: 0.62, metalness: 0.45, bumpMap: panelTex, bumpScale: 0.06, roughnessMap: panelTex }),
  shellDark: std({ color: 0x1d2027, roughness: 0.62, metalness: 0.48 }),
  white: std({ color: 0xb8bcc4, roughness: 0.54, metalness: 0.28, bumpMap: panelTex, bumpScale: 0.05, roughnessMap: panelTex }),
  orange: std({ color: 0xf06a1c, roughness: 0.46, metalness: 0.3, emissive: 0xf06a1c, emissiveIntensity: 0.22 }),
  dark: std({ color: 0x121418, roughness: 0.7, metalness: 0.5 }),
  interiorFloor: std({ color: 0x4a4640, roughness: 0.86, metalness: 0.12 }),
  interiorWall: std({ color: 0x5b5348, roughness: 0.82, metalness: 0.1 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x9fc7e8, roughness: 0.08, metalness: 0.65, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true }),
  roof: std({ color: 0x515866, roughness: 0.58, metalness: 0.42 }),
  glowCyan: hdrBasic(0xaee8ff, 1.9),
  glowWarm: hdrBasic(0xffc27a, 1.95),
  glowOrange: hdrBasic(0xff8a3c, 1.85),
  glowWhite: hdrBasic(0xffffff, 1.7),
  glowRed: hdrBasic(0xff3d2e, 2.2),
  glowGreen: hdrBasic(0x7dffb0, 1.7),
  canopy: std({ color: 0x08161f, roughness: 0.14, metalness: 0.86, emissive: 0x2f86b0, emissiveIntensity: 0.42 }),
  solar: std({ map: solarTex, color: 0xcfe0ff, roughness: 0.3, metalness: 0.72, emissive: 0xffffff, emissiveMap: solarTex, emissiveIntensity: 0.32 }),
};
const redPulseBase = M.glowRed.color.clone();

// ============================================================
// 建模辅助
// ============================================================
const world = new THREE.Group();
scene.add(world);

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
function addBox(parent, w, h, d, mat, x, y, z, o){
  o = o || {};
  const m = new THREE.Mesh(UNIT_BOX, mat);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx;
  if (o.ry) m.rotation.y = o.ry;
  if (o.rz) m.rotation.z = o.rz;
  m.castShadow = o.cast !== false;
  m.receiveShadow = o.recv !== false;
  parent.add(m);
  return m;
}
function addCyl(parent, rt, rb, h, mat, x, y, z, segOrOpt, opt){
  // 兼容第 9 参数传分段数（数字）或配置对象两种写法，避免第 10 参数的旋转配置被忽略
  const o = typeof segOrOpt === 'number'
    ? Object.assign({}, opt, { seg: segOrOpt })
    : (segOrOpt || {});
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, o.seg || 20, 1, !!o.open), mat);
  m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx;
  if (o.ry) m.rotation.y = o.ry;
  if (o.rz) m.rotation.z = o.rz;
  m.castShadow = o.cast !== false;
  m.receiveShadow = o.recv !== false;
  parent.add(m);
  return m;
}
function addSphere(parent, r, mat, x, y, z, o){
  o = o || {};
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, o.seg || 16, o.seg2 || 12), mat);
  m.position.set(x, y, z);
  m.castShadow = o.cast !== false;
  parent.add(m);
  return m;
}

// ============================================================
// 平台（小行星岩体 + 甲板）
// ============================================================
const outline = [
  [22.0, 3.0], [21.4, -7.6], [15.2, -13.8], [4.0, -16.4], [-8.6, -15.8], [-18.8, -11.2],
  [-22.6, -2.0], [-21.6, 7.2], [-15.4, 13.6], [-4.6, 16.2], [7.8, 16.9], [18.6, 15.6], [22.0, 10.0]
];
function shapeFromOutline(pts, scale, jitter){
  const s = new THREE.Shape();
  pts.forEach(([x, z], i) => {
    let px = x*scale, pz = -z*scale;
    if (jitter){ px += Math.sin(i*2.3 + 0.7)*jitter; pz += Math.cos(i*1.9 + 0.3)*jitter; }
    if (i === 0) s.moveTo(px, pz); else s.lineTo(px, pz);
  });
  s.closePath();
  return s;
}
function addSlab(pts, scale, depth, bevel, jitter, mat, topY){
  const geo = new THREE.ExtrudeGeometry(shapeFromOutline(pts, scale, jitter), {
    depth: depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel*1.25, bevelSegments: 2, steps: 1
  });
  geo.rotateX(-Math.PI/2);
  geo.computeBoundingBox();
  geo.translate(0, topY - geo.boundingBox.max.y, 0);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true; m.receiveShadow = true;
  world.add(m);
  return m;
}
const deckMesh = addSlab(outline, 1.0, 0.7, 0.16, 0, M.deck, 0);
const rockMesh = addSlab(outline, 1.035, 7.5, 0.55, 0.35, M.rock, -0.58);

// 底部与边缘的碎岩
for (let i = 0; i < 16; i++){
  const a = i/16*Math.PI*2 + 0.25;
  const rx = 20.5 + Math.random()*2.0, rz = 14.4 + Math.random()*1.8;
  const r = 1.6 + Math.random()*2.4;
  const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), M.rock);
  // 保证岩块顶部始终低于甲板，避免穿出平台遮挡场景
  m.position.set(Math.cos(a)*rx, -r*1.25 - 2.3 - Math.random()*3.4, Math.sin(a)*rz);
  m.rotation.set(Math.random()*3, Math.random()*3, Math.random()*3);
  m.scale.set(1, 0.72 + Math.random()*0.45, 1);
  m.castShadow = true; m.receiveShadow = true;
  world.add(m);
}

// 甲板文字
const heliosPaint = new THREE.Mesh(
  new THREE.PlaneGeometry(9.8, 2.1),
  new THREE.MeshBasicMaterial({ map: heliosTex, transparent: true, opacity: 0.52, depthWrite: false, color: new THREE.Color(0.85, 0.92, 1.05) })
);
heliosPaint.rotation.x = -Math.PI/2;
heliosPaint.position.set(-3.4, 0.03, 14.0);
heliosPaint.renderOrder = 1;
world.add(heliosPaint);

// ============================================================
// 指挥中心 ARGUS-07
// ============================================================
const cmd = new THREE.Group(); world.add(cmd);

// 结构
addBox(cmd, 13.0, 4.9, 0.32, M.interiorWall, 0, 2.55, 2.18);           // 背墙
addBox(cmd, 0.32, 4.9, 9.0, M.shell, -6.34, 2.55, 6.5);               // 左墙
addBox(cmd, 0.32, 4.9, 9.0, M.shell, 6.34, 2.55, 6.5);                // 右墙
addBox(cmd, 12.6, 0.14, 8.6, M.interiorFloor, 0, 0.19, 6.5);          // 室内地板
addBox(cmd, 13.5, 0.4, 9.3, M.roof, 0, 5.12, 6.4);                     // 屋顶（前沿收至 z=11.05，避免探出遮挡招牌上半部）
addBox(cmd, 13.3, 0.06, 0.1, M.orange, 0, 5.34, 2.16);
addBox(cmd, 13.3, 0.06, 0.1, M.orange, 0, 5.34, 10.84);
addBox(cmd, 0.1, 0.06, 8.6, M.orange, -6.62, 5.34, 6.5);
addBox(cmd, 0.1, 0.06, 8.6, M.orange, 6.62, 5.34, 6.5);
addBox(cmd, 10.6, 0.05, 0.22, M.glowWarm, 0, 5.33, 6.4, { cast: false });
addBox(cmd, 7.4, 0.05, 0.18, M.metalDark, -1.4, 5.33, 8.4, { cast: false });
addBox(cmd, 13.5, 1.05, 0.3, M.shellDark, 0, 4.82, 10.95);            // 门楣
addBox(cmd, 13.6, 0.1, 0.36, M.orange, 0, 5.41, 10.95);               // 橙色饰条
addBox(cmd, 13.5, 0.6, 0.36, M.shellDark, 0, 0.3, 10.95);             // 门槛
addBox(cmd, 4.6, 0.16, 1.0, M.metalMid, 0, 0.08, 11.62);              // 门前台阶
// 立柱
for (const mx of [-6.22, -2.15, 2.15, 6.22]){
  addBox(cmd, mx === -6.22 || mx === 6.22 ? 0.44 : 0.26, 3.7, 0.38, M.shellDark, mx, 2.45, 10.95);
}
// 两侧玻璃
const glassL = new THREE.Mesh(new THREE.PlaneGeometry(3.55, 3.65), M.glass);
glassL.position.set(-4.18, 2.45, 10.93); cmd.add(glassL);
const glassR = new THREE.Mesh(new THREE.PlaneGeometry(3.55, 3.65), M.glass);
glassR.position.set(4.18, 2.45, 10.93); cmd.add(glassR);

// 门楣招牌
const sign = new THREE.Mesh(new THREE.PlaneGeometry(12.85, 1.02), new THREE.MeshBasicMaterial({ map: cmdSignTex, color: new THREE.Color(0.78, 0.78, 0.8) }));
sign.position.set(0, 4.82, 11.15); cmd.add(sign);

// 右侧暖窗 ×2
const winMat = new THREE.MeshBasicMaterial({ map: winTex, color: new THREE.Color(1.1, 1.04, 0.98) });
for (const wz of [4.6, 8.2]){
  addBox(cmd, 0.1, 1.74, 2.86, M.metalDark, 6.48, 3.0, wz);
  const w = new THREE.Mesh(new THREE.PlaneGeometry(2.62, 1.5), winMat);
  w.position.set(6.545, 3.0, wz); w.rotation.y = Math.PI/2; cmd.add(w);
}
// 左侧暖窗 ×1
addBox(cmd, 0.1, 1.74, 2.86, M.metalDark, -6.48, 3.0, 6.4);
const winL = new THREE.Mesh(new THREE.PlaneGeometry(2.62, 1.5), winMat);
winL.position.set(-6.545, 3.0, 6.4); winL.rotation.y = -Math.PI/2; cmd.add(winL);

// 屋顶设备
addBox(cmd, 2.2, 0.68, 1.4, M.metalMid, -3.8, 5.66, 4.4);
addBox(cmd, 1.6, 0.52, 1.2, M.metalMid, -1.3, 5.58, 4.0);
addCyl(cmd, 0.38, 0.38, 0.5, M.metalDark, 2.8, 5.57, 4.2, 14);
addCyl(cmd, 0.38, 0.38, 0.5, M.metalDark, 3.8, 5.57, 4.2, 14);
addBox(cmd, 1.5, 0.42, 1.1, M.shellDark, 3.2, 5.53, 8.6);
// 屋顶小天线
addCyl(cmd, 0.05, 0.05, 3.2, M.metalMid, 5.5, 6.9, 9.3, 8);
addSphere(cmd, 0.13, M.glowRed, 5.5, 8.56, 9.3, { cast: false });
// 屋顶护栏
for (const rz of [2.1, 10.9]){
  addBox(cmd, 13.2, 0.08, 0.08, M.metalMid, 0, 5.86, rz);
  for (let rx = -6.4; rx <= 6.41; rx += 1.6) addBox(cmd, 0.06, 0.55, 0.06, M.metalMid, rx, 5.6, rz);
}

// --- 室内 ---
// 全息屏体
addBox(cmd, 5.1, 3.95, 0.14, M.shellDark, 0, 2.7, 2.43, { cast: false });
const holoMat = new THREE.MeshBasicMaterial({ map: holoTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(0.82, 0.92, 1.02) });
const holo = new THREE.Mesh(new THREE.PlaneGeometry(4.3, 4.3), holoMat);
holo.position.set(0, 2.7, 2.52); cmd.add(holo);
// 全息环（3D 旋转）
const holoRings = new THREE.Group(); holoRings.position.set(0, 2.7, 2.95); cmd.add(holoRings);
const hr1 = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.03, 8, 48), M.glowCyan); holoRings.add(hr1);
const hr2 = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.022, 8, 56), M.metalLight); holoRings.add(hr2);
const hr3 = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.018, 8, 64), M.glowWarm); hr3.rotation.x = 1.1; holoRings.add(hr3);
addSphere(holoRings, 0.13, M.glowOrange, 0, 0, 0.05, { cast: false });

// 背墙两侧灯带与立柱
for (const sx of [-4.45, 4.45]){
  addBox(cmd, 0.085, 3.3, 0.06, M.glowWarm, sx, 2.5, 2.37, { cast: false, recv: false });
  addBox(cmd, 0.5, 4.2, 0.1, M.shellDark, sx, 2.55, 2.31);
  addBox(cmd, 0.78, 0.06, 0.09, M.glowCyan, sx*0.72, 4.55, 2.4, { cast: false, recv: false });
}
// 三席控制台
const scrMats = [
  new THREE.MeshBasicMaterial({ map: screenTex(11, '#9fe3ff', 0), color: new THREE.Color(1.15, 1.15, 1.15) }),
  new THREE.MeshBasicMaterial({ map: screenTex(29, '#9fe3ff', 1), color: new THREE.Color(1.15, 1.15, 1.15) }),
  new THREE.MeshBasicMaterial({ map: screenTex(53, '#9fe3ff', 2), color: new THREE.Color(1.15, 1.15, 1.15) })
];
[-3.7, 0, 3.7].forEach((cx, i) => {
  addBox(cmd, 2.3, 0.82, 0.95, M.shellDark, cx, 0.67, 8.55);
  addBox(cmd, 2.34, 0.08, 1.02, M.metalMid, cx, 1.12, 8.55);
  addBox(cmd, 1.9, 0.5, 0.12, M.shellDark, cx, 1.45, 8.34);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.95, 0.86), scrMats[i]);
  scr.position.set(cx, 1.78, 8.27); scr.rotation.x = -0.36; cmd.add(scr);
  // 键盘灯带
  addBox(cmd, 1.5, 0.035, 0.12, M.glowCyan, cx, 1.17, 8.98, { cast: false });
  // 座椅
  addCyl(cmd, 0.05, 0.05, 0.5, M.metalDark, cx, 0.5, 9.42, 8);
  addCyl(cmd, 0.3, 0.3, 0.1, M.dark, cx, 0.78, 9.42, 14);
  addBox(cmd, 0.62, 0.62, 0.1, M.dark, cx, 1.28, 9.58, { rx: 0.12 });
});
// 侧墙机柜
for (const sz of [4.5, 6.5, 8.5]){
  addBox(cmd, 0.52, 2.7, 1.5, M.shellDark, -5.9, 1.6, sz);
  addBox(cmd, 0.52, 2.7, 1.5, M.shellDark, 5.9, 1.6, sz);
  for (let r = 0; r < 4; r++){
    const yy = 1.0 + r*0.52;
    addBox(cmd, 0.07, 0.13, 0.95, (r + sz) % 3 === 0 ? M.glowOrange : M.glowCyan, -5.6, yy, sz, { cast: false });
    addBox(cmd, 0.07, 0.13, 0.95, (r + sz) % 3 === 1 ? M.glowGreen : M.glowWarm, 5.6, yy, sz, { cast: false });
  }
  addBox(cmd, 0.6, 0.1, 1.56, M.metalMid, -5.9, 2.98, sz);
  addBox(cmd, 0.6, 0.1, 1.56, M.metalMid, 5.9, 2.98, sz);
}
// 顶灯
for (const lx of [-3.6, 0, 3.6]){
  addBox(cmd, 2.3, 0.07, 0.3, M.glowWarm, lx, 4.87, 6.2, { cast: false, recv: false });
  addBox(cmd, 1.5, 0.07, 0.26, M.glowWarm, lx*0.55, 4.87, 9.4, { cast: false, recv: false });
}
// 室内灯光
const inLight = new THREE.PointLight(0xffb070, 36, 17, 2); inLight.position.set(0, 3.9, 7.2); cmd.add(inLight);
const inLight2 = new THREE.PointLight(0xffc890, 15, 12, 2); inLight2.position.set(0, 3.4, 9.6); cmd.add(inLight2);
const holoLight = new THREE.PointLight(0x7fd0ff, 9, 9, 2); holoLight.position.set(0, 2.9, 3.9); cmd.add(holoLight);

// ============================================================
// 环形萃取塔构建
// ============================================================
function buildRing(radius, tube, accent, rimBlocks, spokes){
  const spin = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 14, 96), M.metalLight);
  rim.castShadow = true; spin.add(rim);
  const bGeo = new THREE.BoxGeometry(radius*0.145, radius*0.085, tube*2.9);
  for (let i = 0; i < rimBlocks; i++){
    const a = i/rimBlocks*Math.PI*2;
    const mat = i % 4 === 0 ? M.orange : (i % 2 === 0 ? M.metalMid : M.metalDark);
    const b = new THREE.Mesh(bGeo, mat);
    b.position.set(Math.cos(a)*radius, Math.sin(a)*radius, 0);
    b.rotation.z = a; b.castShadow = true; spin.add(b);
  }
  const glow = new THREE.Mesh(new THREE.TorusGeometry(radius*0.84, tube*0.2, 8, 96), accent);
  spin.add(glow);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(radius*0.54, tube*0.46, 10, 72), M.metalMid);
  ring2.castShadow = true; spin.add(ring2);
  const sGeo = new THREE.CylinderGeometry(tube*0.55, tube*0.55, radius*0.9, 8);
  for (let i = 0; i < spokes; i++){
    const a = i/spokes*Math.PI*2 + 0.2;
    const s = new THREE.Mesh(sGeo, M.metalMid);
    s.position.set(Math.cos(a)*radius*0.48, Math.sin(a)*radius*0.48, 0);
    s.rotation.z = a + Math.PI/2;
    s.castShadow = true; spin.add(s);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius*0.17, radius*0.17, tube*3.2, 28), M.metalLight);
  hub.rotation.x = Math.PI/2; hub.castShadow = true; spin.add(hub);
  const hubFace = new THREE.Mesh(new THREE.CylinderGeometry(radius*0.1, radius*0.1, tube*3.35, 20), M.metalDark);
  hubFace.rotation.x = Math.PI/2; spin.add(hubFace);
  for (const zz of [tube*1.72, -tube*1.72]){
    const hg = new THREE.Mesh(new THREE.TorusGeometry(radius*0.12, tube*0.17, 8, 32), M.glowCyan);
    hg.position.z = zz; spin.add(hg);
  }
  for (let i = 0; i < 4; i++){
    const a = Math.PI/4 + i*Math.PI/2;
    const l = new THREE.Mesh(new THREE.SphereGeometry(tube*0.52, 8, 8), M.glowRed);
    l.position.set(Math.cos(a)*radius, Math.sin(a)*radius, tube*1.25);
    spin.add(l);
  }
  return spin;
}

// 环形萃取塔 A（大型）
const ringA = new THREE.Group();
ringA.position.set(-9.2, 8.6, -1.8);
ringA.rotation.y = 0.62;
world.add(ringA);
const spinA = buildRing(5.4, 0.34, M.glowCyan, 24, 8);
ringA.add(spinA);
// 支撑塔架（局部坐标，位于轮后 z=-1.5）
for (const sx of [-0.8, 0.8]) addBox(ringA, 0.34, 9.6, 0.46, M.metalMid, sx, -3.8, -1.5);
for (let i = 0; i < 4; i++){
  const yy = -7.3 + i*2.2;
  addBox(ringA, 1.94, 0.2, 0.3, M.metalMid, 0, yy, -1.5);
  const rz = (i % 2 === 0 ? 1 : -1) * 0.52;
  addBox(ringA, 0.15, 2.5, 0.22, M.metalDark, 0, yy + 1.1, -1.5, { rz: rz });
}
const axleA = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.8, 20), M.metalDark);
axleA.rotation.x = Math.PI/2; axleA.position.set(0, 0, -0.8); axleA.castShadow = true; ringA.add(axleA);
addBox(ringA, 3.6, 1.35, 3.1, M.shell, 0, -7.92, -1.35);
addBox(ringA, 3.7, 0.12, 3.2, M.orange, 0, -7.2, -1.35);
// 检修梯
addBox(ringA, 0.06, 7.6, 0.06, M.metalDark, 1.0, -4.2, -1.12);
addBox(ringA, 0.06, 7.6, 0.06, M.metalDark, 1.42, -4.2, -1.12);
// 轮周照射灯
const ringLightA = new THREE.PointLight(0x8fdcff, 17, 22, 2);
ringLightA.position.set(0, 0, 3.0); ringA.add(ringLightA);

// 环形机组 B（小型）+ 塔吊
const ringB = new THREE.Group();
ringB.position.set(8.6, 9.2, -5.4);
ringB.rotation.y = 0.5;
world.add(ringB);
const spinB = buildRing(3.1, 0.26, M.glowOrange, 18, 6);
ringB.add(spinB);
for (const sx of [-0.6, 0.6]) addBox(ringB, 0.26, 9.8, 0.36, M.metalMid, sx, -4.3, -1.4);
for (let i = 0; i < 4; i++){
  const yy = -7.6 + i*2.2;
  addBox(ringB, 1.44, 0.16, 0.24, M.metalMid, 0, yy, -1.4);
  addBox(ringB, 0.12, 2.4, 0.18, M.metalDark, 0, yy + 1.05, -1.4, { rz: (i % 2 === 0 ? 1 : -1)*0.5 });
}
const axleB = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.6, 18), M.metalDark);
axleB.rotation.x = Math.PI/2; axleB.position.set(0, 0, -0.72); axleB.castShadow = true; ringB.add(axleB);
addBox(ringB, 2.7, 1.15, 2.5, M.shell, 0, -8.62, -1.3);
addBox(ringB, 2.8, 0.1, 2.6, M.orange, 0, -8.0, -1.3);

// 塔吊
const crane = new THREE.Group();
crane.position.set(12.0, 0, -4.4);
world.add(crane);
for (const [lx, lz] of [[-0.75, -0.75], [0.75, -0.75], [-0.75, 0.75], [0.75, 0.75]]){
  addBox(crane, 0.24, 12.4, 0.24, M.metalMid, lx, 6.2, lz);
}
for (let i = 0; i < 5; i++){
  const y = 1.2 + i*2.4;
  addBox(crane, 1.74, 0.16, 0.18, M.metalDark, 0, y, -0.75);
  addBox(crane, 1.74, 0.16, 0.18, M.metalDark, 0, y, 0.75);
  addBox(crane, 0.18, 0.16, 1.74, M.metalDark, -0.75, y, 0);
  addBox(crane, 0.18, 0.16, 1.74, M.metalDark, 0.75, y, 0);
}
addBox(crane, 1.9, 1.3, 1.9, M.shell, 0, 12.8, 0);
addBox(crane, 9.4, 0.42, 0.55, M.metalMid, -3.75, 13.4, 0);
addBox(crane, 9.0, 0.1, 0.2, M.orange, -3.75, 13.66, 0);
addBox(crane, 1.6, 0.9, 1.1, M.shellDark, 1.95, 13.0, 0);
addSphere(crane, 0.16, M.glowRed, -8.35, 13.82, 0, { cast: false });
// 吊索与吊钩
addCyl(crane, 0.04, 0.04, 1.5, M.metalDark, -3.4, 12.45, -0.35, 6);
addBox(crane, 0.5, 0.34, 0.4, M.orange, -3.4, 11.65, -0.4);
addBox(crane, 0.84, 0.84, 0.84, M.white, -3.4, 11.02, -0.4);

// ============================================================
// 精炼储罐区 REFINERY
// ============================================================
const ref = new THREE.Group(); world.add(ref);
addBox(ref, 6.8, 0.55, 5.9, M.shellDark, 14.3, 0.28, 2.6);
addBox(ref, 6.82, 0.07, 0.14, M.orange, 14.3, 0.57, 5.5);
addBox(ref, 6.82, 0.07, 0.14, M.orange, 14.3, 0.57, -0.3);
for (const tz of [0.5, 2.6, 4.7]){
  const cap = new THREE.Mesh(new THREE.CapsuleGeometry(1.02, 3.5, 8, 24), M.white);
  cap.rotation.z = Math.PI/2; cap.position.set(14.0, 2.75, tz);
  cap.castShadow = true; cap.receiveShadow = true; ref.add(cap);
  for (const bx of [12.5, 15.5]){
    const band = new THREE.Mesh(new THREE.TorusGeometry(1.04, 0.09, 8, 32), M.orange);
    band.rotation.y = Math.PI/2; band.position.set(bx, 2.75, tz); ref.add(band);
  }
  for (const sx of [12.3, 15.7]) addBox(ref, 0.45, 2.0, 1.9, M.metalDark, sx, 1.55, tz);
  addCyl(ref, 0.22, 0.22, 0.34, M.metalMid, 14.0, 3.92, tz, 12);
  addBox(ref, 1.0, 0.1, 0.06, M.glowCyan, 14.0, 3.1, tz + 1.03, { cast: false });
  addBox(ref, 0.06, 0.1, 1.0, M.glowCyan, 16.78, 3.1, tz, { cast: false });
  // 立管与连接管
  addCyl(ref, 0.13, 0.13, 2.0, M.metalMid, 17.35, 1.85, tz, 10);
  addCyl(ref, 0.12, 0.12, 0.8, M.metalMid, 17.0, 2.75, tz, 10, { rz: Math.PI/2 });
}
// 水平总管
addCyl(ref, 0.15, 0.15, 5.4, M.metalMid, 17.35, 1.0, 2.6, 12, { rx: Math.PI/2 });
addCyl(ref, 0.15, 0.15, 1.0, M.metalMid, 17.35, 0.75, 0.1, 12);
// 烟囱 / 排放塔
addCyl(ref, 0.3, 0.34, 5.6, M.metalMid, 17.55, 2.8, 5.2, 16);
const stackBand = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.06, 8, 24), M.orange);
stackBand.rotation.x = Math.PI/2; stackBand.position.set(17.55, 4.9, 5.2); ref.add(stackBand);
addSphere(ref, 0.14, M.glowRed, 17.55, 5.72, 5.2, { cast: false });
// 精炼区控制屏
addBox(ref, 1.1, 1.3, 0.5, M.shellDark, 11.55, 0.95, 5.92);
const refScr = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 0.52), new THREE.MeshBasicMaterial({ map: screenTex(77, '#9fe3ff', 1), color: new THREE.Color(1.12, 1.12, 1.12) }));
refScr.position.set(11.55, 1.18, 6.18); ref.add(refScr);

// ============================================================
// 储料罐组 SILOS
// ============================================================
function makeSilo(x, z, h, r){
  const g = new THREE.Group(); g.position.set(x, 0, z); world.add(g);
  addCyl(g, r, r, h, M.white, 0, h/2, 0, 24);
  const top = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 12, 0, Math.PI*2, 0, Math.PI/2), M.white);
  top.position.y = h; top.castShadow = true; g.add(top);
  addCyl(g, r*1.04, r*1.04, 0.18, M.orange, 0, h*0.24, 0, 24);
  addCyl(g, r*1.04, r*1.04, 0.14, M.orange, 0, h - 0.42, 0, 24);
  addCyl(g, r*1.12, r*1.18, 0.34, M.metalDark, 0, 0.17, 0, 24);
  addBox(g, 0.1, 1.5, 0.06, M.glowCyan, 0, h*0.55, r + 0.02, { cast: false });
  addBox(g, 0.06, h*0.86, 0.08, M.metalDark, r*0.72, h*0.5, r*0.72);
  addCyl(g, 0.14, 0.14, 0.3, M.metalMid, 0, h + r + 0.12, 0, 10);
  return g;
}
makeSilo(-13.6, 8.2, 4.2, 1.15);
makeSilo(-10.9, 9.4, 3.6, 1.0);
// 球形储罐
const sphTank = new THREE.Group(); sphTank.position.set(-15.6, 0, 11.4); world.add(sphTank);
const ball = new THREE.Mesh(new THREE.SphereGeometry(1.9, 28, 18), M.white);
ball.position.y = 4.6; ball.castShadow = true; ball.receiveShadow = true; sphTank.add(ball);
const eq = new THREE.Mesh(new THREE.TorusGeometry(1.92, 0.12, 8, 48), M.orange);
eq.rotation.x = Math.PI/2; eq.position.y = 4.6; sphTank.add(eq);
for (let i = 0; i < 4; i++){
  const a = Math.PI/4 + i*Math.PI/2;
  addCyl(sphTank, 0.13, 0.13, 3.4, M.metalMid, Math.cos(a)*1.55, 1.7, Math.sin(a)*1.55, 10);
}
addCyl(sphTank, 0.12, 0.12, 1.1, M.metalMid, -1.7, 5.9, 0, 10, { rz: 0.9 });

// ============================================================
// 能源阵列（太阳能板）
// ============================================================
for (let i = 0; i < 3; i++){
  const px = -17.0 + i*2.9, pz = -7.6;
  const g = new THREE.Group(); g.position.set(px, 0, pz); g.rotation.y = 0.18; world.add(g);
  const panel = addBox(g, 2.5, 0.08, 3.4, M.solar, 0, 1.9, 0, { rx: -0.58 });
  panel.castShadow = true;
  addBox(g, 2.6, 0.1, 0.12, M.metalMid, 0, 2.36, 1.18, { rx: -0.58 });
  addBox(g, 2.6, 0.1, 0.12, M.metalMid, 0, 1.46, -1.22, { rx: -0.58 });
  for (const [sx, sz] of [[-1.0, 1.0], [1.0, 1.0], [-1.0, -1.0], [1.0, -1.0]]) addCyl(g, 0.06, 0.06, 1.8, M.metalDark, sx, 0.9, sz, 8);
}

// ============================================================
// 通讯天线
// ============================================================
const dish = new THREE.Group(); dish.position.set(-19.2, 0, 0.8); world.add(dish);
addCyl(dish, 0.8, 0.95, 1.0, M.shell, 0, 0.5, 0, 20);
addCyl(dish, 0.3, 0.36, 2.2, M.metalMid, 0, 2.1, 0, 16);
const bowl = new THREE.Mesh(new THREE.SphereGeometry(2.15, 24, 12, 0, Math.PI*2, 0, Math.PI/2.45), new THREE.MeshStandardMaterial({ color: 0xc2c8d2, roughness: 0.4, metalness: 0.75, side: THREE.DoubleSide }));
bowl.position.set(0, 4.8, 0); bowl.rotation.set(0.9, 0, -0.55); bowl.castShadow = true; dish.add(bowl);
const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.9, 8), M.metalDark);
feed.position.set(0.68, 5.52, 0.72); feed.rotation.set(0.45, 0, -0.5); dish.add(feed);

// ============================================================
// 船坞 DOCK-03
// ============================================================
const padMat = new THREE.MeshStandardMaterial({ map: dockTex, roughness: 0.86, metalness: 0.16, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
const pad = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 5.8), padMat);
pad.rotation.x = -Math.PI/2; pad.position.set(11.95, 0.03, 11.9); pad.receiveShadow = true; pad.renderOrder = 1;
world.add(pad);

function makeSkiff(){
  const g = new THREE.Group();
  addBox(g, 4.4, 0.72, 1.9, M.white, 0, 1.28, 0);
  addBox(g, 4.5, 0.16, 1.96, M.orange, 0, 1.1, 0);
  addBox(g, 1.5, 0.5, 1.55, M.white, 2.55, 1.12, 0, { rz: -0.24 });
  addBox(g, 1.46, 0.2, 1.6, M.orange, 2.45, 0.98, 0, { rz: -0.24 });
  const cp = addBox(g, 1.34, 0.42, 1.04, M.canopy, 0.36, 1.8, 0);
  cp.castShadow = true;
  addBox(g, 1.42, 0.07, 1.12, M.metalMid, 0.36, 2.02, 0);
  addBox(g, 0.07, 0.46, 1.1, M.metalMid, 0.36, 1.8, 0);
  addBox(g, 1.8, 0.1, 4.2, M.metalLight, -0.7, 1.2, 0);
  addBox(g, 0.6, 0.34, 0.36, M.orange, -1.0, 1.2, 2.06);
  addBox(g, 0.6, 0.34, 0.36, M.orange, -1.0, 1.2, -2.06);
  addBox(g, 0.9, 1.0, 0.12, M.white, -1.95, 2.06, 0, { rz: 0.22 });
  for (const ez of [-0.6, 0.6]){
    const e = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 1.0, 16), M.metalDark);
    e.rotation.z = Math.PI/2; e.position.set(-2.55, 1.28, ez); e.castShadow = true; g.add(e);
    const gl = new THREE.Mesh(new THREE.CircleGeometry(0.34, 20), M.glowOrange);
    gl.rotation.y = -Math.PI/2; gl.position.set(-3.06, 1.28, ez); g.add(gl);
  }
  for (const [sx, sz] of [[1.2, 0.75], [1.2, -0.75], [-1.3, 0.75], [-1.3, -0.75]]) addBox(g, 0.12, 0.55, 0.12, M.metalDark, sx, 0.75, sz);
  addBox(g, 2.9, 0.1, 0.12, M.metalDark, 0, 0.52, 0.75);
  addBox(g, 2.9, 0.1, 0.12, M.metalDark, 0, 0.52, -0.75);
  addBox(g, 1.6, 0.06, 0.5, M.metalDark, 0.2, 1.67, 0.0);
  return g;
}
const skiff = makeSkiff();
skiff.position.set(11.8, -0.42, 11.9);
skiff.rotation.y = -0.1;
world.add(skiff);

// 泛光灯
const beamMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
  uniforms: { uColor: { value: new THREE.Color(1.0, 0.74, 0.44) }, uOpacity: { value: 0.30 } },
  vertexShader: `
    varying vec2 vUv; varying vec3 vN; varying vec3 vV;
    void main(){
      vUv = uv;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vN = normalize(normalMatrix * normal);
      vV = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    uniform vec3 uColor; uniform float uOpacity;
    varying vec2 vUv; varying vec3 vN; varying vec3 vV;
    void main(){
      float fall = pow(clamp(vUv.y, 0.0, 1.0), 2.4);                 // 灯端(uv.y=1)亮，向地面渐隐
      float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.7);  // 圆柱轮廓处柔和消失，无硬边
      float a = fall * edge * uOpacity;
      gl_FragColor = vec4(uColor, a);
    }`
});
function floodPole(x, z, tx, tz, withLight){
  const g = new THREE.Group(); g.position.set(x, 0, z); world.add(g);
  addCyl(g, 0.1, 0.14, 5.2, M.metalDark, 0, 2.6, 0, 10);
  addBox(g, 0.9, 0.12, 0.12, M.metalDark, 0, 5.15, 0, { ry: Math.atan2(tx - x, tz - z) + Math.PI/2 });
  const head = new THREE.Group(); head.position.set(0, 5.28, 0); g.add(head);
  const dir = Math.atan2(tx - x, tz - z);
  head.rotation.y = dir;
  addBox(head, 0.72, 0.28, 0.42, M.metalDark, 0, 0, 0.12);
  const lamp = addBox(head, 0.56, 0.06, 0.3, M.glowWarm, 0, -0.16, 0.16, { cast: false });
  if (withLight){
    const sp = new THREE.SpotLight(0xffb060, 68, 30, 0.72, 0.55, 1.5);
    sp.position.set(x, 5.3, z); sp.target.position.set(tx, 0, tz);
    scene.add(sp, sp.target);
    const pt = new THREE.PointLight(0xffa050, 7, 14, 2); pt.position.set(x, 4.9, z); scene.add(pt);
  }
  // 假体积光锥：细端在灯头，粗端落到目标地面
  const bStart = new THREE.Vector3(0, 5.15, 0);
  const bEnd = new THREE.Vector3(tx - x, 0.05, tz - z);
  const bDir = bEnd.clone().sub(bStart);
  const bLen = bDir.length();
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 3.2, bLen, 20, 1, true), beamMat);
  cone.position.copy(bStart).add(bEnd).multiplyScalar(0.5);
  cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), bDir.normalize());
  g.add(cone);
  return g;
}
floodPole(17.6, 15.2, 11.5, 11.8, true);
floodPole(7.0, 14.9, 11.5, 11.8, false);

// 货箱
function crate(x, y, z, s, mat, ry){
  const g = new THREE.Group();
  g.position.set(x, y + 0.475*s, z);
  g.rotation.y = ry || 0;
  addBox(g, 1.15*s, 0.95*s, 1.15*s, mat, 0, 0, 0);
  addBox(g, 1.18*s, 0.1*s, 1.18*s, M.shellDark, 0, 0.3*s, 0);
  addBox(g, 0.32*s, 0.05*s, 0.32*s, M.glowCyan, 0, 0.48*s, 0, { cast: false });
  world.add(g);
  return g;
}
crate(7.9, 0.03, 13.8, 1.0, M.orange, 0.2);
crate(9.05, 0.03, 14.3, 0.9, M.white, -0.15);
crate(8.1, 0.98, 13.9, 0.75, M.metalMid, 0.5);
crate(16.0, 0.03, 9.4, 1.0, M.white, 0.3);
crate(15.3, 0.03, 15.1, 0.8, M.orange, -0.2);
crate(4.6, 0, 12.4, 0.85, M.metalMid, 0.4);
// 桶
function barrel(x, z, mat){
  addCyl(world, 0.34, 0.34, 0.95, mat, x, 0.48, z, 14);
  addCyl(world, 0.36, 0.36, 0.08, M.metalDark, x, 0.72, z, 14);
}
barrel(18.8, 6.4, M.orange); barrel(19.5, 6.9, M.white); barrel(19.0, 7.5, M.white); barrel(18.2, 7.0, M.orange);
barrel(-12.2, 11.2, M.white); barrel(-11.6, 11.5, M.orange); barrel(-12.6, 11.8, M.orange);
barrel(4.9, 8.6, M.white);

// ============================================================
// 灯柱 / 管线 / 线缆
// ============================================================
const bollards = [
  [-2.5, 15.3], [2.0, 15.4], [5.6, 15.8], [16.4, 15.1], [-8.6, 14.0], [-13.6, 12.4], [-18.6, 9.2],
  [20.4, 5.2], [20.6, -2.2], [18.2, -9.8], [12.4, -13.8], [2.0, -15.6], [-8.0, -15.0], [-16.2, -10.6],
  [-20.6, -3.0], [-19.8, 6.0]
];
bollards.forEach(([bx, bz], i) => {
  addCyl(world, 0.07, 0.09, 0.85, M.metalDark, bx, 0.42, bz, 8);
  addSphere(world, 0.12, i % 3 === 1 ? M.glowCyan : M.glowWarm, bx, 0.94, bz, { cast: false, seg: 10, seg2: 8 });
});

// 甲板管线
addCyl(world, 0.14, 0.14, 4.4, M.metalMid, 8.7, 0.42, 2.8, 10, { rz: Math.PI/2 });
addCyl(world, 0.12, 0.12, 3.3, M.metalMid, -8.6, 0.36, 5.0, 10, { rz: Math.PI/2 });
for (const px of [7.0, 10.4]) addBox(world, 0.3, 0.5, 0.5, M.metalDark, px, 0.25, 2.8);
for (const px of [-10.0, -7.4]) addBox(world, 0.3, 0.44, 0.46, M.metalDark, px, 0.22, 5.0);

function cable(points, radius){
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p[0], p[1], p[2])));
  const geo = new THREE.TubeGeometry(curve, 48, radius, 6, false);
  const m = new THREE.Mesh(geo, M.dark);
  world.add(m);
  return m;
}
cable([[11.8, 12.6, -4.4], [9.0, 7.6, 0.2], [6.4, 5.5, 5.4]], 0.07);
cable([[-10.1, 9.5, -3.1], [-7.6, 7.6, 1.2], [-6.3, 5.55, 5.0]], 0.08);
cable([[17.4, 5.5, 5.2], [13.0, 6.9, 5.8], [6.6, 5.55, 6.4]], 0.07);
cable([[-13.6, 5.3, 8.2], [-11.4, 5.9, 5.6], [-6.5, 4.2, 4.6]], 0.06);
// 线缆接入点
addBox(world, 0.5, 0.26, 0.5, M.metalDark, 6.2, 5.45, 5.4);
addBox(world, 0.5, 0.26, 0.5, M.metalDark, -6.2, 5.45, 5.0);
addBox(world, 0.5, 0.26, 0.5, M.metalDark, 6.2, 5.45, 6.4);

// ============================================================
// 星空 / 远景行星 / 漂浮碎岩
// ============================================================
(function makeStars(){
  const N = 1300;
  const pos = new Float32Array(N*3), col = new Float32Array(N*3);
  const c = new THREE.Color();
  for (let i = 0; i < N; i++){
    const u = Math.random()*2 - 1, th = Math.random()*Math.PI*2, r = 170 + Math.random()*190;
    const s = Math.sqrt(1 - u*u);
    pos[i*3] = Math.cos(th)*s*r;
    pos[i*3 + 1] = u*r*0.8 + 18;
    pos[i*3 + 2] = Math.sin(th)*s*r;
    const t = Math.random();
    if (t < 0.6) c.setRGB(0.75, 0.83, 1); else if (t < 0.85) c.setRGB(1, 0.9, 0.78); else c.setRGB(0.62, 0.95, 1);
    const b = 0.32 + Math.random()*0.68;
    col[i*3] = c.r*b; col[i*3 + 1] = c.g*b; col[i*3 + 2] = c.b*b;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.PointsMaterial({ size: 1.7, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.92, depthWrite: false, fog: false });
  scene.add(new THREE.Points(g, m));
})();

const planet = new THREE.Mesh(
  new THREE.SphereGeometry(34, 40, 28),
  new THREE.MeshStandardMaterial({ color: 0x263043, roughness: 1, metalness: 0, fog: false, emissive: 0x0a1220, emissiveIntensity: 0.8 })
);
planet.position.set(-96, 32, -132);
scene.add(planet);

// 行星大气层内边缘辉光 + 外层光晕（加色透明，无深度写入）
const atmoRim = new THREE.Mesh(
  new THREE.SphereGeometry(34.35, 40, 28),
  new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: `
      varying vec3 vN, vV;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vN, vV;
      void main(){
        float f = pow(1.0 - clamp(dot(vN, vV), 0.0, 1.0), 3.2);
        gl_FragColor = vec4(0.32, 0.68, 1.0, f * 0.85);
      }`
  })
);
atmoRim.position.copy(planet.position);
scene.add(atmoRim);

const atmoHalo = new THREE.Mesh(
  new THREE.SphereGeometry(37.6, 40, 28),
  new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide, fog: false,
    vertexShader: `
      varying vec3 vN, vV;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vN, vV;
      void main(){
        float h = pow(clamp(dot(-vN, vV) / 0.44, 0.0, 1.0), 2.6);
        gl_FragColor = vec4(0.24, 0.56, 1.0, h * 0.55);
      }`
  })
);
atmoHalo.position.copy(planet.position);
scene.add(atmoHalo);
const moon = new THREE.Mesh(
  new THREE.SphereGeometry(6.5, 24, 16),
  new THREE.MeshStandardMaterial({ color: 0x9aa3b5, roughness: 1, metalness: 0, fog: false, emissive: 0x1a2233, emissiveIntensity: 0.5 })
);
moon.position.set(74, 46, -150);
scene.add(moon);

const debris = [];
for (let i = 0; i < 9; i++){
  const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55 + Math.random()*0.85, 0), M.rock);
  const ang = i/9*Math.PI*2 + 0.4, rad = 38 + Math.random()*5, y = 1.6 + Math.random()*4.6;
  m.position.set(Math.cos(ang)*rad, y, Math.sin(ang)*rad);
  m.rotation.set(Math.random()*3, Math.random()*3, Math.random()*3);
  world.add(m);
  debris.push({ m: m, ang: ang, rad: rad, y: y, sp: 0.008 + Math.random()*0.012, rs: 0.05 + Math.random()*0.14 });
}

// 基地周围微尘粒子（增强推镜纵深感）
const dustGeo = new THREE.BufferGeometry();
const dustCount = 150;
const dustPos = new Float32Array(dustCount * 3);
for (let i = 0; i < dustCount; i++) {
  dustPos[i * 3]     = (Math.random() - 0.5) * 52;
  dustPos[i * 3 + 1] = 0.5 + Math.random() * 16;
  dustPos[i * 3 + 2] = (Math.random() - 0.5) * 44;
}
dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
// 圆润柔边微尘 + 限制屏幕尺寸上限：粒子贴近镜头时不会变成大号方块
const dust = new THREE.Points(dustGeo, new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `
    void main(){
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      float d = max(-mv.z, 0.001);
      gl_PointSize = clamp(126.0 / d, 1.0, 5.0);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    void main(){
      float r = length(gl_PointCoord - 0.5);
      float a = smoothstep(0.5, 0.08, r) * 0.6;
      gl_FragColor = vec4(0.66, 0.83, 1.0, a);
    }`
}));
world.add(dust);

// ============================================================
// 灯光
// ============================================================
scene.add(new THREE.HemisphereLight(0x8fb4ff, 0x101218, 0.32));

const key = new THREE.DirectionalLight(0xdbe8ff, 2.45);
key.position.set(-20, 36, 16);
key.castShadow = true;
key.shadow.mapSize.set(1536, 1536);
key.shadow.camera.left = -34; key.shadow.camera.right = 34;
key.shadow.camera.top = 34; key.shadow.camera.bottom = -34;
key.shadow.camera.near = 4; key.shadow.camera.far = 110;
key.shadow.bias = -0.0005;
key.shadow.normalBias = 0.03;
scene.add(key);

const fill = new THREE.DirectionalLight(0x6f8cff, 0.45);
fill.position.set(26, 12, -24);
scene.add(fill);

// 冷色轮廓逆光：从背后勾出建筑剪影
const rimLight = new THREE.DirectionalLight(0x52c8ff, 1.15);
rimLight.position.set(16, 20, -28);
scene.add(rimLight);

const dockGlow = new THREE.PointLight(0xff9a48, 8, 22, 2);
dockGlow.position.set(9.5, 3.4, 13.6);
scene.add(dockGlow);

// ============================================================
// 3D 锚定标签
// ============================================================
const labelEls = {};
function makeTag(pos, cn, en, key){
  const el = document.createElement('div');
  el.className = 'tag';
  el.innerHTML = '<i></i><div><b>' + cn + '</b><span>' + en + '</span></div>';
  const obj = new CSS2DObject(el);
  obj.position.set(pos[0], pos[1], pos[2]);
  world.add(obj);
  labelEls[key] = el;
}
makeTag([0, 6.9, 6.5], '指挥中心 ARGUS-07', 'COMMAND & ORE CONTROL', 'cmd');
makeTag([-13.0, 13.0, -0.8], '环形萃取塔 A', 'RING EXTRACTOR · R10.8M', 'ring');
makeTag([14.2, 6.2, 2.6], '精炼储罐区', 'REFINERY · TANK 01–03', 'ref');
makeTag([11.8, 3.3, 11.9], '船坞 DOCK-03', 'HEAVY LIFT PAD', 'dock');

// ============================================================
// 镜头巡游
// ============================================================
// m: 竖屏/手机专用取景（更远的机位 + 更广的视角），横屏仍用默认机位
const STOPS = [
  { name: '全景总览', en: 'OVERVIEW', pos: [33.0, 21.0, 37.5], tgt: [-0.5, 3.4, 0.5], fov: 33, hold: 3.9, travel: 5.0, sway: 0.9, labels: 'all',
    m: { pos: [47.0, 27.0, 55.0], tgt: [-0.5, 3.6, 0.5], fov: 40, labels: ['cmd', 'ring', 'dock'] },
    desc: '伏尔甘-7 小行星采矿站 · 漂浮于 0.42 AU 轨道带的无人前哨，12 个作业单元全功率运转。' },
  { name: '指挥舱入口', en: 'COMMAND ENTRY', pos: [3.0, 4.5, 28.0], tgt: [0.2, 3.0, 8.5], fov: 31, hold: 2.6, travel: 4.2, sway: 0.2, labels: 'cmd',
    m: { pos: [4.2, 5.6, 48.0], tgt: [0.2, 3.3, 8.5], fov: 38 },
    desc: 'ARGUS-07 指挥与矿控中心 · 玻璃幕墙内是整座基地的决策中枢，镜头穿过中央门洞。' },
  { name: '指挥中心内部', en: 'COMMAND DECK', pos: [0.05, 3.25, 10.9], tgt: [0, 1.82, 5.2], fov: 50, hold: 3.4, travel: 3.4, sway: 0.03, labels: 'none',
    m: { pos: [0.05, 3.15, 11.9], tgt: [0, 1.75, 5.2], fov: 66 },
    desc: '主控台三席联动，环形全息星图实时刷新矿脉分布与轨道共振数据。' },
  { name: '环形萃取塔', en: 'RING EXTRACTOR', pos: [-4.5, 6.8, 17.0], tgt: [-9.5, 8.5, -1.8], fov: 40, hold: 3.2, travel: 4.0, sway: 0.22, labels: 'ring',
    m: { pos: [-3.2, 8.8, 29.0], tgt: [-11.0, 8.4, -1.8], fov: 44 },
    desc: '直径 10.8 米的环形萃取塔 · 以 0.22 rad/s 低速旋转，从矿石中离心分离氦-3 与稀有金属。' },
  { name: '精炼储罐区', en: 'REFINERY', pos: [9.2, 5.4, 15.2], tgt: [14.3, 2.9, 2.8], fov: 40, hold: 3.0, travel: 3.9, sway: 0.22, labels: 'ref',
    m: { pos: [7.8, 6.5, 20.5], tgt: [14.3, 2.9, 2.8], fov: 42 },
    desc: '三组卧式精炼罐并联作业，日处理矿石 22.4 吨，管线直通船坞装料口。' },
  { name: '船坞 DOCK-03', en: 'DOCK-03', pos: [19.5, 5.0, 21.5], tgt: [10.8, 1.3, 11.6], fov: 40, hold: 3.3, travel: 5.0, sway: 0.24, labels: 'dock',
    m: { pos: [23.5, 6.8, 26.5], tgt: [10.8, 1.3, 11.6], fov: 42 },
    desc: '重型货运浮空艇 HX-04 正在装载氦-3 储罐，泛光灯下地勤完成最后的绑扎检查。' }
];
const N = STOPS.length;
const isPortrait = () => window.innerWidth / Math.max(1, window.innerHeight) < 0.82;
const poseSpec = (s) => (isPortrait() && s.m) ? s.m : s;
const cum = []; let total = 0;
STOPS.forEach((s, i) => { cum[i] = total; total += s.hold + s.travel; });

const easeIO = (t) => t < 0.5 ? 4*t*t*t : 1 - Math.pow(-2*t + 2, 3)/2;
const poseOf = (s) => { const sp = poseSpec(s); return { p: new THREE.Vector3(sp.pos[0], sp.pos[1], sp.pos[2]), t: new THREE.Vector3(sp.tgt[0], sp.tgt[1], sp.tgt[2]), f: sp.fov }; };

let mode = 'tour', phase = 'hold', active = 0, pt = 0, paused = false;
let fromPose = null, travelDur = 0;
let cur = poseOf(STOPS[0]);
const CAM_UP = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3(), _right = new THREE.Vector3();
const _dstP = new THREE.Vector3(), _dstT = new THREE.Vector3();
const _curP = new THREE.Vector3(), _curT = new THREE.Vector3();

const controls = new OrbitControls(camera, renderer.domElement);
controls.enabled = false;
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.enablePan = false;
controls.minDistance = 2.5;
controls.maxDistance = 82;
controls.maxPolarAngle = Math.PI*0.492;
controls.rotateSpeed = 0.55;
controls.zoomSpeed = 0.8;
controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE;   // 双指捏合：缩放 + 微调旋转，触控更自然

const _holdPose = { p: new THREE.Vector3(), t: new THREE.Vector3(), f: 0 };
function computeHold(s, tt){
  const sp = poseSpec(s);
  const p = _holdPose.p.set(sp.pos[0], sp.pos[1], sp.pos[2]);
  const t = _holdPose.t.set(sp.tgt[0], sp.tgt[1], sp.tgt[2]);
  const env = Math.sin(Math.PI*Math.min(1, tt/s.hold));
  if (env > 0 && s.sway > 0){
    _dir.subVectors(t, p).normalize();
    _right.crossVectors(_dir, CAM_UP).normalize();
    const amp = s.sway*env;
    const ox = Math.sin(tt*0.55)*amp + Math.sin(tt*0.21 + 0.7)*amp*0.4;
    const oy = Math.sin(tt*0.41 + 1.1)*amp*0.32;
    p.addScaledVector(_right, ox); p.y += oy;
    t.addScaledVector(_right, ox*0.3); t.y += oy*0.35;
  }
  _holdPose.f = sp.fov;
  return _holdPose;
}
function applyPose(pose){
  camera.position.copy(pose.p);
  if (Math.abs(camera.fov - pose.f) > 1e-4){ camera.fov = pose.f; camera.updateProjectionMatrix(); }
  camera.lookAt(pose.t);
}

// ---- HUD ----
const navEl = document.getElementById('nav');
STOPS.forEach((s, i) => {
  const b = document.createElement('button');
  b.innerHTML = '<span class="n">' + String(i + 1).padStart(2, '0') + '</span><span class="nm"><b>' + s.name + '</b><em>' + s.en + '</em></span><i class="dot"></i>';
  b.addEventListener('click', () => flyTo(i));
  navEl.appendChild(b);
});
const navBtns = Array.from(navEl.querySelectorAll('button'));
const capNo = document.getElementById('capNo');
const capName = document.getElementById('capName');
const capEn = document.getElementById('capEn');
const capDesc = document.getElementById('capDesc');
const capState = document.getElementById('capState');
const progEl = document.getElementById('prog');
const trackEl = document.getElementById('track');
// 进度刻度
STOPS.forEach((s, i) => {
  const u = document.createElement('u');
  u.style.left = (cum[i]/total*100).toFixed(2) + '%';
  trackEl.appendChild(u);
});

function stateText(){
  if (mode === 'free') return '自由视角';
  if (paused) return '已暂停';
  return phase === 'travel' ? '移动镜头' : '巡游中';
}
function updateLabels(){
  const s = STOPS[active];
  const spec = (isPortrait() && s.m && s.m.labels) ? s.m.labels : s.labels;
  for (const k in labelEls){
    const el = labelEls[k];
    const on = Array.isArray(spec) ? spec.indexOf(k) >= 0 : (spec === 'all' || spec === k);
    el.classList.toggle('show', on);
    el.classList.toggle('active', spec === k);
  }
}
function updateHUD(){
  const s = STOPS[active];
  navBtns.forEach((b, i) => b.classList.toggle('on', i === active));
  capNo.textContent = String(active + 1).padStart(2, '0') + ' / ' + String(N).padStart(2, '0');
  capName.textContent = s.name;
  capEn.textContent = s.en;
  capDesc.textContent = s.desc;
  capState.textContent = stateText();
  capState.title = mode === 'free' ? '回到自动巡游（空格）' : (paused ? '继续巡游（空格）' : '暂停巡游（空格）');
  document.body.classList.toggle('paused', paused);
  document.body.classList.toggle('free', mode === 'free');
  updateLabels();
}

function enterFree(){
  if (mode === 'free') return;
  mode = 'free'; paused = false;
  controls.target.copy(cur.t);
  controls.enabled = true;
  controls.update();
  updateHUD();
}
function flyTo(i){
  const from = { p: camera.position.clone(), t: cur.t.clone(), f: camera.fov };
  mode = 'tour'; paused = false;
  controls.enabled = false;
  fromPose = from; travelDur = 1.9; active = i; phase = 'travel'; pt = 0;
  updateHUD();
}
function togglePause(){
  if (mode === 'free'){ flyTo(active); return; }
  paused = !paused;
  updateHUD();
}

window.addEventListener('pointerdown', (e) => {
  if (e.target === renderer.domElement && mode === 'tour') enterFree();
}, true);
window.addEventListener('wheel', (e) => {
  if (e.target === renderer.domElement && mode === 'tour') enterFree();
}, { capture: true, passive: true });
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === ' '){ e.preventDefault(); togglePause(); }
  else if (e.key === 'r' || e.key === 'R'){
    if (mode === 'free') flyTo(0); else { paused = false; flyTo(0); }
  }
  else if (e.key >= '1' && e.key <= String(N)) flyTo(parseInt(e.key, 10) - 1);
  else if (e.key === 'f' || e.key === 'F') toggleFullscreen();
  else if (e.key === 'h' || e.key === 'H') document.body.classList.toggle('hudOff');
});

// 全屏：按钮 / F 键；兼容 webkit 前缀与旧版浏览器
const btnFull = document.getElementById('btnFull');
const btnBack = document.getElementById('btnBack');
const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
function toggleFullscreen(){
  const el = document.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  try {
    if (fsEl()){ if (exit) exit.call(document); }
    else if (req){ const r = req.call(el); if (r && r.catch) r.catch(() => {}); }
  } catch (_) {}
}
function syncFullUI(){
  const on = !!fsEl();
  btnFull.textContent = on ? '退出全屏' : '全屏';
  btnFull.title = on ? '退出全屏（F）' : '切换全屏（F）';
}
btnFull.addEventListener('click', toggleFullscreen);
btnBack.addEventListener('click', () => flyTo(active));
document.addEventListener('fullscreenchange', () => { syncFullUI(); resizePipeline(); });
document.addEventListener('webkitfullscreenchange', () => { syncFullUI(); resizePipeline(); });

// 状态标签点击：暂停 / 续播 / 退出自由视角（按钮本身也可用 Enter / 空格触发）
capState.addEventListener('click', togglePause);

// 进度条点击：按点击位置跳转到对应镜头
trackEl.addEventListener('click', (e) => {
  const rect = trackEl.getBoundingClientRect();
  const t = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * total;
  let idx = 0;
  for (let i = 0; i < N; i++) {
    if (t >= cum[i]) idx = i;
  }
  flyTo(idx);
});

// 遥测数字与进度条同步（缓存 DOM 节点，避免每秒重复查询）
const metrics = [
  ['m1', 148.6, 1, 0.35], ['m2', 22.4, 1, 0.25], ['m3', 84.2, 1, 0.7],
  ['m4', 98.7, 1, 0.15], ['m5', -148.6, 1, 0.5], ['m6', 0.42, 2, 0.008]
].map(([id, base, dec, j]) => ({ el: document.getElementById(id), base, dec, j }));

const bars = [['b1', 84, 4], ['b2', 71, 6], ['b3', 62, 3]].map(([id, base, j]) => {
  const el = document.getElementById(id);
  const valEl = el && el.parentElement ? el.parentElement.nextElementSibling : null;
  return { el, valEl, base, j };
});

setInterval(() => {
  metrics.forEach(({ el, base, dec, j }) => {
    if (el) el.textContent = (base + (Math.random() - 0.5) * 2 * j).toFixed(dec);
  });
  bars.forEach(({ el, valEl, base, j }) => {
    const pct = Math.max(20, Math.min(99, Math.round(base + (Math.random() - 0.5) * 2 * j)));
    if (el) el.style.transform = 'scaleX(' + (pct / 100).toFixed(3) + ')';
    if (valEl) valEl.textContent = pct + '%';
  });
}, 1000);

// 初始化相机与 HUD（支持 #s=3 直达某个镜头）
(function(){
  const m = /(?:^|[#&?])(?:s|stop)=(\d+)/.exec(location.hash + '&' + location.search.replace(/^\?/, ''));
  if (m){
    const i = Math.min(N - 1, Math.max(0, parseInt(m[1], 10) - 1));
    active = i; phase = 'hold'; pt = 0; cur = poseOf(STOPS[i]);
  }
})();
applyPose(cur);
updateHUD();

// ============================================================
// 主循环
// ============================================================
const clock = new THREE.Clock();
let elapsed = 0;
let frameNo = 0, lastT = 0, sampleT = 0, sampleN = 0, goodWins = 0, coolDown = 1.6;
let adaptiveLocked = false, pendingCheck = false, fpsBeforeDrop = 0, recoverLeft = 1;
const adaptiveOff = /(?:^|[#&?])adaptive=0/.test(location.hash + '&' + location.search.replace(/^\?/, ''));

// 应用档位（阴影开关切换仅在后两档发生）
function applyTier(){
  const t = TIERS[tier];
  if (key.castShadow !== t.shadowOn){
    key.castShadow = t.shadowOn;
    renderer.shadowMap.needsUpdate = true;
  }
  resizePipeline();
}

// 帧率自适应：<43fps 才降档；降档后帧率没有起色（说明瓶颈不在分辨率）就回退并锁定，绝不越降越糊
function tuneQuality(fps){
  if (adaptiveLocked) return;
  if (fps > 24 && fps < 37) return;                // 30Hz 锁帧设备不做误判
  if (pendingCheck){
    pendingCheck = false;
    if (fps < fpsBeforeDrop + 3){
      if (tier > 0){ tier--; applyTier(); }
      adaptiveLocked = true;
      return;
    }
  }
  if (fps < 43 && tier < TIERS.length - 1){
    fpsBeforeDrop = fps;
    tier++;
    goodWins = 0; coolDown = 1.6; pendingCheck = true;
    applyTier();
  } else if (fps > 57){
    goodWins++;
    if (goodWins >= 5 && tier > 0 && recoverLeft > 0){
      recoverLeft--; goodWins = 0; tier--; pendingCheck = false;
      coolDown = 1.6; applyTier();
    }
  } else {
    goodWins = 0;
  }
}

function tick(){
  requestAnimationFrame(tick);
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;

  // 帧率采样
  const now = performance.now();
  if (!adaptiveOff){
    if (lastT && coolDown <= 0){
      const raw = (now - lastT) / 1000;
      if (raw > 0 && raw < 0.25){ sampleT += raw; sampleN++; }
      if (sampleT >= 0.8){ tuneQuality(sampleN / sampleT); sampleT = 0; sampleN = 0; }
    }
    if (coolDown > 0) coolDown -= dt;
    lastT = now;
  }

  // 阴影贴图节流刷新：镜头切换（travel）期间跳过，把算力全留给主画面；静止观察时每 shadowEvery*2 帧一次
  const isTraveling = mode === 'tour' && !paused && phase === 'travel';
  if (TIERS[tier].shadowOn && !isTraveling && frameNo++ % (TIERS[tier].shadowEvery * 2) === 0) {
    renderer.shadowMap.needsUpdate = true;
  }

  // 动画元素
  spinA.rotation.z += dt*0.22;
  spinB.rotation.z -= dt*0.34;
  holoRings.rotation.z += dt*0.32;
  holoRings.rotation.x = Math.sin(elapsed*0.5)*0.18;
  holoMat.opacity = 0.86 + Math.sin(elapsed*2.1)*0.09;
  const pulse = 0.45 + 0.55*Math.pow(Math.max(0, Math.sin(elapsed*2.3)), 2);
  M.glowRed.color.copy(redPulseBase).multiplyScalar(pulse);
  skiff.position.y = -0.42 + (Math.sin(elapsed*1.3)*0.5 + 0.5)*0.07;
  skiff.rotation.z = Math.sin(elapsed*0.9)*0.012;
  debris.forEach(d => {
    d.ang += d.sp*dt;
    d.m.position.set(Math.cos(d.ang)*d.rad, d.y + Math.sin(elapsed*0.4 + d.ang*3)*0.4, Math.sin(d.ang)*d.rad);
    d.m.rotation.y += d.rs*dt;
  });
  planet.rotation.y += dt*0.004;
  dust.rotation.y += dt * 0.015;

  // 镜头状态机
  if (mode === 'tour' && !paused){
    pt += dt;
    if (phase === 'hold'){
      const s = STOPS[active];
      cur = computeHold(s, Math.min(pt, s.hold));
      applyPose(cur);
      if (pt >= s.hold){
        fromPose = poseOf(s);
        travelDur = s.travel;
        active = (active + 1) % N;
        phase = 'travel'; pt = 0;
        updateHUD();
      }
    } else {
      const s = STOPS[active];
      const sp = poseSpec(s);
      const e = easeIO(Math.min(1, pt / travelDur));
      _dstP.set(sp.pos[0], sp.pos[1], sp.pos[2]);
      _dstT.set(sp.tgt[0], sp.tgt[1], sp.tgt[2]);
      _curP.lerpVectors(fromPose.p, _dstP, e);
      _curT.lerpVectors(fromPose.t, _dstT, e);
      cur.p.copy(_curP);
      cur.t.copy(_curT);
      cur.f = fromPose.f + (sp.fov - fromPose.f) * e;
      applyPose(cur);
      if (pt >= travelDur){ phase = 'hold'; pt = 0; updateHUD(); }
    }
    // 进度条
    const idx = phase === 'hold' ? active : (active - 1 + N) % N;
    const within = phase === 'hold' ? pt : STOPS[idx].hold + pt;
    const pct = Math.min(100, Math.max(0, (cum[idx] + within)/total*100));
    progEl.style.transform = 'scaleX(' + (pct / 100).toFixed(4) + ')';
  } else if (mode === 'free'){
    controls.update();
    cur.p.copy(camera.position);
    cur.t.copy(controls.target);
    cur.f = camera.fov;
  }

  composer.render();
  labelRenderer.render(scene, camera);
}

window.addEventListener('resize', () => { resizePipeline(); updateLabels(); });
window.addEventListener('orientationchange', () => setTimeout(() => { resizePipeline(); updateLabels(); }, 160));
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) clock.getDelta(); // 切回页面时清空累积时间，防止画面跳变
});
addEventListener('pageshow', (e) => { if (e.persisted) clock.getDelta(); }); // 从 bfcache 返回时同样重置计时

// WebGL 上下文丢失（移动端切后台/显存紧张时可能发生）时给出兜底提示
const ctxLost = document.getElementById('ctxLost');
const ctxReload = document.getElementById('ctxReload');
renderer.domElement.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  if (ctxLost) ctxLost.hidden = false;
}, false);
renderer.domElement.addEventListener('webglcontextrestored', () => {
  if (ctxLost) ctxLost.hidden = true;
  renderer.shadowMap.needsUpdate = true;
}, false);
if (ctxReload) ctxReload.addEventListener('click', () => location.reload());

// 首帧渲染后收起加载页
composer.render();
labelRenderer.render(scene, camera);
tick();
requestAnimationFrame(() => {
  clearTimeout(window.__bootTimer);
  const ld = document.getElementById('loader');
  ld.classList.add('done');
  document.body.classList.add('ready');
  setTimeout(() => { if (ld.parentNode) ld.parentNode.removeChild(ld); }, 900);
});
