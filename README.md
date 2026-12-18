# 伏尔甘-7 / VULCAN-7 · 小行星采矿站

一个**单文件、完全离线**的 3D 太空基地演示。场景、模型、贴图、灯光、镜头巡游和 HUD 全部由代码程序化生成，不加载任何外部图片、模型或 CDN 脚本，双击 HTML 即可运行。

![伏尔甘-7 全景预览](docs/overview.png)

**在线体验：**
- GitHub Pages：https://a3266360076-maker.github.io/vulcan-7-space-base/helios-7-space-base.html
- 开源仓库：https://github.com/a3266360076-maker/vulcan-7-space-base
- 备用镜像：https://helios-7-space-base.app.workbuddy.host/?sharecode=TDAOLM2S5M

> 文件名 `helios-7-space-base.html` 为保持分享链接稳定而保留，站内名称已统一为「伏尔甘-7 / VULCAN-7」。

## 亮点

- **纯程序化建模**：六边形小行星地台、指挥与矿控中心、环形萃取塔、精炼储罐区、船坞 DOCK-03、浮空艇，全部由 Three.js 基础几何体拼装，零外部模型。
- **程序化贴图**：站名招牌、楼体标识、舱内屏幕、全息面板、太阳能板、金属面板法线/粗糙度贴图均由 Canvas 2D 实时绘制。
- **电影感镜头**：6 个机位自动巡游（全景总览 → 指挥舱入口 → 指挥中心内部 → 环形萃取塔 → 精炼储罐区 → 船坞 DOCK-03），带缓动、呼吸感与零分配插值。
- **氛围渲染**：ACES 色调映射、UnrealBloom 辉光、PMREM 室内环境反射、行星大气 Fresnel 光晕、泛光灯体积光锥、漂浮微尘粒子。
- **科幻 HUD**：实时遥测面板（日产量、萃取效率、储罐压力、熔炉负载等数值动态抖动）、机位导航列表、巡游进度条与当前状态标签，全部为轻量 HTML/CSS。
- **桌面与手机双端适配**：竖屏自动切换专属取景机位与更广视角，避免画面被裁切；HUD 在窄屏重排为紧凑布局，横屏矮屏自动收起次要信息；支持触屏拖动、双指缩放与全屏按钮。
- **清晰优先的性能自适应**：4 档画质梯度（分辨率系数 1.0 → 0.78），逐级降低 Bloom 分辨率、延长阴影刷新间隔，最后才关闭阴影；任何一级降档无效时会锁定档位，避免来回抖动。硬件 MSAA + Bloom 半分辨率渲染进一步降低带宽占用；触屏小屏设备自动降低像素比上限，减少发热与耗电。
- **健壮性兜底**：WebGL 上下文丢失时显示可一键刷新的提示层；无 JavaScript 时显示说明；支持从后台/bfcache 返回时重置时钟，避免画面跳变。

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
| 滚轮 / 双指捏合 | 缩放视角 |
| 鼠标右键拖拽 | 平移视角 |
| `空格` | 暂停 / 继续巡游（自由视角下按空格回到当前机位的巡游） |
| `1` ~ `6` | 直接跳到对应机位 |
| `R` | 从头重播巡游 |
| `F` | 进入 / 退出全屏 |
| `H` | 隐藏 / 显示界面（纯净观景） |
| 点击底部状态标签 | 暂停 / 恢复巡游（自由视角下回到巡游） |
| 点击「回到巡游」/「全屏」按钮 | 自由视角下一键回到自动巡游 / 切换全屏（手机端同样可用） |
| 点击底部进度条 | 跳到对应机位 |

**URL 参数**

- `?s=3` 或 `#s=3`：从第 3 个机位（1~6）开始
- `?adaptive=0`：关闭自动降档，始终使用最高画质

## 移动端体验

<img src="docs/mobile.png" alt="手机竖屏效果" width="300" align="right">

- **竖屏专属取景**：`app.js` 中每个机位都有 `m` 字段的移动端机位（更远距离 + 更广视角），Aspect 小于 0.82 时自动启用，横屏或桌面仍使用电影感原机位。
- **触控操作**：单指拖动环绕、双指捏合缩放并微调旋转；触控采用 `touch-action: none`，不会触发页面滚动或橡皮筋回弹。
- **紧凑 HUD**：窄屏下隐藏左侧机位导航与底部快捷键提示，遥测面板压缩为右上角小卡片，底部标题栏保留暂停、回到巡游与全屏按钮；矮屏横屏时自动隐藏遥测与长描述。
- **安全区适配**：`viewport-fit=cover` + `env(safe-area-inset-*)`，刘海屏/灵动岛不遮挡 HUD。

<br clear="right">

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
├─ .gitattributes              # 统一 LF 换行，保证跨平台构建一致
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

任何静态托管都可以直接部署（GitHub Pages / Cloudflare Pages / Netlify / 对象存储静态网站）。本仓库已开启 **GitHub Pages**（`main` 分支 `/ (root)`），每次推送后约 1 分钟自动更新：

https://a3266360076-maker.github.io/vulcan-7-space-base/helios-7-space-base.html

在自己的仓库复现：**Settings → Pages → Build and deployment → Source: Deploy from a branch → `main` + `/ (root)` → Save**。

## 浏览器要求

支持 WebGL 2 的现代浏览器（Chrome / Edge / Firefox / Safari 最新版）。核显或较老设备会自动降档；软件渲染模式下帧率较低属正常现象。

## License

[MIT](LICENSE)
