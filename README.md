# 408 学习台

面向计算机考研 408 的交互学习工具。用名词解释串起知识卡和易错点，再通过硬件图谱、机制过程和算法演示理解状态如何变化。

[在线体验](https://anjiuyu.github.io/408-study-desk/) · [知识与易错点导图](https://anjiuyu.github.io/408-study-desk/?view=map) · [机制过程](https://anjiuyu.github.io/408-study-desk/?view=processes) · [算法演示](https://anjiuyu.github.io/408-study-desk/?view=algorithms)

- **术语与知识** · 从卡片内打开术语解释，沿关联名词继续查阅。按学科、考纲范围和易错点浏览导图。
- **结构与机制** · 在硬件层级间下钻，按步骤观察部件连接和机制状态。
- **算法与复习** · 通过可回放的步骤查看算法状态、判断依据和变化。卡片评级决定下次复习日期，进度保存在本机，支持导出和导入。

![第二类 VMM 经宿主操作系统访问真实硬件的机制图](docs/mechanism-demo.svg)

*虚拟化机制演示。高亮连线表示第二类 VMM 经宿主操作系统访问真实硬件的过程。*

## 源码导览

| 路径 | 可以查看的实现 |
| --- | --- |
| [index.html](index.html) | 页面入口、各功能区和卡片模板 |
| [src/core/](src/core/) | 页面切换、术语索引、复习卡片、资源请求和优先级 |
| [src/components/](src/components/) | 通用样式与加载进度组件 |
| [src/modules/](src/modules/) | 硬件图谱、机制过程、算法模型与渲染、复习调度 |
| [data/](data/) | 脱离私人学习进度的公开知识卡、名词、导图和易错点数据 |
| [scripts/](scripts/) | 静态构建、资源指纹、分包和非视觉加载校验 |

```mermaid
flowchart TD
    entry["页面入口"]
    preview["首批卡片与术语"]
    scheduler["后台资源队列"]
    glossary["名词正文和关联索引"]
    knowledge["知识卡、易错点与导图"]
    demos["硬件、机制、算法"]
    state["本地复习进度"]
    entry --> preview
    entry --> scheduler
    preview --> state
    scheduler --> glossary --> knowledge --> demos
```

首屏携带真实总量以及首批 18 张卡片和 24 个术语，正文可立即展开。后台依次准备名词、知识与导图、硬件与演示。全文搜索等待所需数据就绪，避免在索引不完整时把漏检显示成零结果。功能样式随板块加载，算法分包按原有依赖顺序执行。

同一发布内容在调整前后的静态构建结果如下。gzip 体积按各文件单独压缩后求和，访问耗时还会受到网络和设备影响。

| 首屏范围 | 原版 | 当前版 |
| --- | ---: | ---: |
| HTML、首屏样式和启动脚本数量 | 30 | 7 |
| 首屏样式请求 | 24 | 1 |
| 首屏资源 gzip 估算 | 363 KiB | 103 KiB |
| 启动资料脚本原始体积 | 1,266 KiB | 57 KiB |

## 本地构建

使用 Node.js 22。从仓库根目录执行：

```sh
node scripts/build.cjs
node scripts/check-loading.cjs
```

构建后双击 `dist/index.html`。在 GitHub 上查看 [发布流程](.github/workflows/pages.yml)。GitHub Actions 从源码构建，验证加载阶段与板块状态，再部署 `dist/`。

[site-files.json](site-files.json) 记录源码文件与发布路径的对应关系。构建会为静态资源计算内容指纹，并生成页面上的加载计划。
