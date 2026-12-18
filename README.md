# 伏尔甘-7 / VULCAN-7 · 小行星采矿站

一个**单文件、完全离线**的 3D 太空基地演示。场景、模型、贴图、灯光、镜头巡游和 HUD 全部由代码程序化生成，不加载任何外部图片、模型或 CDN 脚本，双击 HTML 即可运行。

![伏尔甘-7 全景预览](docs/overview.png)

**在线体验：** https://helios-7-space-base.app.workbuddy.host/?sharecode=TDAOLM2S5M

> 文件名 `helios-7-space-base.html` 为保持分享链接稳定而保留，站内名称已统一为「伏尔甘-7 / VULCAN-7」。

## 亮点

- **纯程序化建模**：六边形小行星地台、指挥与矿控中心、环形萃取塔、精炼储罐区、船坞 DOCK-03、浮空艇，全部由 Three.js 基础几何体拼装，零外部模型。
- **程序化贴图**：站名招牌、楼体标识、舱内屏幕、全息面板、太阳能板、金属面板法线/粗糙度贴图均由 Canvas 2D 实时绘制。
- **电影感镜头**：6 个机位自动巡游（全景总览 → 指挥舱入口 → 指挥中心内部 → 环形萃取塔 → 精炼储罐区 → 船坞 DOCK-03），带缓动、呼吸感与零分配插值。
- **氛围渲染**：ACES 色调映射、UnrealBloom 辉光、PMREM 室内环境反射、行星大气 Fresnel 光晕、泛光灯体积光锥、漂浮微尘粒子。
- **科幻 HUD**：实时遥测面板（日产量、萃取效率、储罐压力、熔炉负载等数值动态抖动）、机位导航列表、巡游进度条与当前状态标签，全部为轻量 HTML/CSS。
- **清晰优先的性能自适应**：4 档画质梯度（分辨率系数 1.0 → 0.78），逐级降低 Bloom 分辨率、延长阴影刷新间隔，最后才关闭阴影；任何一级降档无效时会锁定档位，避免来回抖动。硬件 MSAA + Bloom 半分辨率渲染进一步降低带宽占用。

## 快速开始

**方式一：直接打开**

双击 `helios-7-space-base.html`，用 Chrome / Edge / Safari / Firefox 打开即可（建议开启硬件加速）。

**方式二：本地静态服务**

```bash
python -m http.server 8080
# 浏览器访问 http://localhost:8080/helios-7-space-base.html
```

## 操作说明

| 操作 | 效果 |
| --- | --- |
| 鼠标左键拖拽 / 单指拖动 | 切换到自由视角，手动环绕基地 |
| 滚轮 | 缩放视角 |
| 鼠标右键拖拽 | 平移视角 |
| `空格` | 暂停 / 继续巡游（自由视角下按空格回到当前机位的巡游） |
| `1` ~ `6` | 直接跳到对应机位 |
| `R` | 从头重播巡游 |
| 点击底部状态标签 | 暂停 / 恢复巡游 |
| 点击底部进度条 | 跳到对应机位 |

**URL 参数**

- `?s=3` 或 `#s=3`：从第 3 个机位（1~6）开始
- `?adaptive=0`：关闭自动降档，始终使用最高画质

## 项目结构

```text
.
├─ helios-7-space-base.html    # 交付产物：单文件离线版（含内联打包的 three.js 与场景代码）
├─ docs/overview.png           # README 预览截图
├─ .workbuddy/src/
│  ├─ app.js                   # 场景、材质、灯光、镜头巡游、HUD 与交互的源码
│  └─ build.mjs                # 打包脚本：esbuild 将 app.js + three.js 内联进 HTML
├─ package.json                # 仅用于开发构建（esbuild + three）
├─ LICENSE                     # MIT
└─ .gitignore
```

## 修改与重新构建

1. 安装依赖（首次）：

   ```bash
   npm install
   ```

2. 修改源码：
   - 场景/相机/交互逻辑：`.workbuddy/src/app.js`
   - 页面结构、HUD 文案与 CSS 样式：`helios-7-space-base.html` 的 `<style>` 与 `<body>` 部分

3. 重新打包：

   ```bash
   npm run build
   ```

   `build.mjs` 会把 `app.js`、`three@0.170.0` 及所需 addons 压缩为 IIFE，替换 HTML 中标记 `/* three.js r170 + addons + 场景代码 已整体打包内联，离线可用 */` 之后的脚本内容。**请勿手动编辑 HTML 里已打包的压缩脚本**，下一次构建会覆盖它。

## 技术栈

- [Three.js](https://threejs.org/) r170（`three@0.170.0`）：WebGLRenderer、EffectComposer、UnrealBloomPass、OutputPass、PMREMGenerator、RoomEnvironment、OrbitControls、CSS2DRenderer
- 自定义 `ShaderMaterial`：体积光锥、微尘粒子、行星大气
- Canvas 2D 程序化贴图
- [esbuild](https://esbuild.github.io/)：离线打包内联

## 部署为在线网页

任何静态托管都可以直接部署（GitHub Pages / Cloudflare Pages / Netlify / 对象存储静态网站）。

以 **GitHub Pages** 为例：

1. 仓库 **Settings → Pages → Build and deployment**；
2. Source 选 **Deploy from a branch**，Branch 选 `main` + `/ (root)`，保存；
3. 约 1 分钟后访问 `https://<你的用户名>.github.io/<仓库名>/helios-7-space-base.html`。

## 浏览器要求

支持 WebGL 2 的现代浏览器（Chrome / Edge / Firefox / Safari 最新版）。核显或较老设备会自动降档；软件渲染模式下帧率较低属正常现象。

## License

[MIT](LICENSE)
