# 四季存档 2026 · 小红书小工具

把一年的照片摊开：**四季档**按拍摄月份自动归到春 / 夏 / 秋 / 冬，生成年度存档海报；**九宫格**从照片里自动挑 9 张铺成 3×3；**年度奖状**写下名字与三件成就，生成一张给自己的奖状。三种版式都是 1080×1440，可保存到相册，也可一键唤起发笔记（带活动话题）。

为「小红书科技薯 · 年度存档小工具大赏」（2026.12.4–12.21）而做，覆盖三个方向：**#存档我的春夏秋冬**（四季档） / **#我的年度瞬间**（九宫格） / **#2026值得奖奖**（年度奖状）。

![四季档](preview-poster.png)
![九宫格](preview-grid.png)
![年度奖状](preview-cert.png)
![工具界面](note-image-demo.png)
![上传与发笔记一页卡](UPLOAD-CARD.png)

## 它做什么

1. 选 1–12 张照片（本地读取，不上传）。
2. 读 JPEG 的 EXIF `DateTimeOriginal` 取拍摄月份；没有 EXIF 时退回文件修改时间；按月份归到四季。点照片左上角的「春/夏/秋/冬」可手动改。
3. 顶部切换版式：
   - **四季档**：年份、标题、一句心情、四季照片（每季最多 3 张）、每张照片的月份、覆盖月份数与「最常在几月」。
   - **九宫格**：从照片里**先保证每个月份都有代表、再按均匀间隔补齐**到 9 张，按月份排序铺成 3×3；不足 9 张画虚线留白。
4. **保存到相册**：`writeTempFile` → `saveImageToPhotosAlbum`（客户端 9.42+）。
5. **发笔记**：`writeTempFile` → `postNote`，正文与话题按当前版式自动切换。

## 版本

- **v1.3.12（本轮）**：Chrome 61 兼容修正——去掉 flex `gap`（Chrome 84+ 才支持）改用 margin；`.photo` 的 `aspect-ratio`（Chrome 88+）改为 `padding-top:100%` + 绝对定位图片；grid 间距写成 `grid-gap` 兼容形式。206 单测 / 55 合规 / e2e / 压力仍全过；`es-check es2017` 通过。
- **v1.3.11**：补一张 **16:9 封面** `cover-16x9.png`（1280×720）——控制台封面比例要求不明时两种都有；`tools/cover-16x9.mjs` 可重渲染。
- **v1.3.10**：处理 **HEIC**（iPhone 默认格式）——容器解不了时给明确提示「这是 HEIC 照片，当前环境解不了；请在相册里转成 JPG 再试」，部分失败时提示里也标出 HEIC；不崩、不把假照片塞进列表。新增 `tools/heic-e2e.mjs`（注入伪 HEIC，断言提示与计数）。
- **v1.3.9**：补上提审素材 **`icon.png`（1024×1024 方形）**——奶油纸底 + 2026 衬线 +「年度存档」+ 四季四色圆点，`tools/icon.mjs` 可重渲染。降低人的操作成本，也覆盖控制台可能要求的图标位。
- **v1.3.8**：SUBMIT-GUIDE 增加「评选权重与笔记打法」——官方四维（使用 30% / 传播 20% / 视觉 30% / 主题 20%）+ 可照填的笔记清单（标题/首图/正文/话题/置顶评论/发布时间/二次传播），把分发当主战场。
- **v1.3.7**：加一道**第三方规范交叉核对**——用社区维护的 `minitool-zip-builder`（官方 1.6.0 Skill 基线）里的 `zip-artifact-spec.md` 逐条对照：入口在根、只允许 html/css/js/图片/字体/json、脚本必须外置且为**经典脚本**（不用 module/import）、禁内联事件/`eval`/WASM/iframe/外域资源、路径用 `./`、单 HTML——全部满足；其 `audit_artifact.mjs` 对 dist 与 zip 均 **PASS（0 warning）**。
- **v1.3.6**：按 2026-11 公开复盘校正提审信息——上传入口是 **creator.xiaohongshu.com → Builder hub → 小工具**；版本配置里要手动勾 **「本地存储」** 权限（否则线上保存失败）；审核约 **1–2 个工作日**，因此最晚 **12-18** 提交。卡片与指南同步。
- **v1.3.5**：新增**失败路径 e2e**（不改产品代码，只补验证）——相册拒绝、发笔记失败、赞赏未开通、旧客户端 9.40（<9.42）、存储读写被拒，全部走通且提示正确：保存失败显示「保存失败：…」、发笔记失败显示「发笔记失败：…」、赞赏被拒后入口隐藏并提示「暂未开通」、旧客户端提示「请升级 App」而不是静默下载、存储失败不崩。
- **v1.3.4**：处理 **EXIF 方向**——手机照片常把方向存在 EXIF 里。现代浏览器解码时会自动应用，但 Chrome 61 基线（安卓老 WebView）不会；现在读出 `orientation` 与 JPEG 原始宽高，只有在内核**没有**交换宽高（即未应用方向）时才手动把方向烘进像素，避免「旧机横着、现代机又转一次」。用一张 40×20、orientation=6 的合成 JPEG 验证：缩略图得到 20×40 竖图，且只应用一次。单测 201 → **206**。
- **v1.3.3**：照片改为**串行解码**（一次只解一张原图，避免 12 张 12MP 同时解码把手机内存打爆），并显示「处理中 n/N」进度；实测 12 张 12MP（4.52 MB JPEG）全部加入 **828 ms**、生成海报 **102 ms**、无异常。
- **v1.4**：新增**年度奖状**版式（名字 + 三件成就 → 1080×1440 奖状，含双线边框、超大 2026 水印、红色「四季存档」印章），版式切换会显示/隐藏对应输入卡；发笔记话题自动切换为 `#2026值得奖奖`；单测 195 → **201**。
- **v1.3.2**：九宫格的挑选改为**在月份轴上等距取样**（12 个月里挑 9 张会覆盖 1 月到 12 月，而不是只取前 9 个月）；统计行不再在「每月只有 1 张」时硬说「最常在 1 月」；新增 **12 张照片压力测试**（上限、第 13 张被拒绝、两种版式都生成、无异常）。
- **v1.3.1**：修内存问题——缩略图改成 canvas 生成的 dataURL（不再把 12 张原图的 objectURL 留在页面里），长边从 1024 降到 960，解码后立即 `revokeObjectURL`；e2e 断言页面里 **0 张 blob 图**。静态扫描的「唯一入口」改为只检查会进包的 4 个文件（`upload-card.html` 是开发用、不进 ZIP）。
- **v1.3**：接入平台 **赞赏（rewardAuthor，内测）** —— 生成过海报后才显示入口，客户端 9.53.3+ 且方法存在才展示；赞赏成功后开启「关闭挽留」；失败即隐藏入口不打扰。补一个 9.53.3+ 的 mock 端到端，验证保存 / 发笔记 / 赞赏的真实调用参数。
- **v1.25（本轮）**：新增 `UPLOAD-CARD.png`（1170×5175，一页版上传与发笔记清单，可直接存手机）+ 生成脚本 `tools/upload-card.mjs` 与源文件 `upload-card.html`。
- **v1.2**：新增九宫格版式与挑选算法（含 30 项单测），切版式会清空旧海报并重新生成；发笔记话题按版式切换。
- v1.1：纸面点阵、四季色条、品牌落款；修掉旧客户端里「保存到相册」静默降级为下载的误导行为；加使用态截图。
- v1.0：四季档、EXIF 月份、保存与发笔记。

## 容器合规（对照官方《小工具容器能力清单》）

| 规则 | 本工具 |
| --- | --- |
| ZIP 根目录唯一入口 `index.html` | ✅ 是，且只有 4 个文件 |
| 脚本必须外置、禁止内联 `<script>` | ✅ 外置 `core.js` / `app.js` |
| 禁止行内事件处理器（`onclick=`） | ✅ 全部 `addEventListener` |
| 禁止外域引用 / 网络请求 / CDN | ✅ 无 `fetch`/`XHR`/`WebSocket`/外链/字体外链 |
| 禁止 `eval` / `new Function` / WASM / Worker / `<iframe>` | ✅ 静态扫描逐个断言 |
| ES2017 / Chrome 61 基线 | ✅ `acorn` 以 `ecmaVersion: 2017` 解析通过 |
| 本地缓存用容器 Storage，禁止回退浏览器存储 | ✅ 仅 `setStorage/getStorage`（9.46+），失败只提示不回退 |
| 图片预览 `data:`/`blob:` | ✅ 选图用 `URL.createObjectURL`，导出用 `canvas.toDataURL` |
| ZIP ≤ 10 MiB / 解压 ≤ 30 MiB / ≤ 2000 条目 | ✅ 19,508 B 压缩 / 61,258 B 解压 / 4 条目 |

## 可复跑的验证

```bash
node test/core.test.js                          # 206/206：季节、月份压缩、统计、两种版式不越界不重叠、九宫格挑选、换行、EXIF
node tools/static-scan.mjs .                     # 55/55：内联脚本、行内事件、外域引用、禁用 API、ES2017、体积
node tools/e2e.mjs .                             # 真 Chrome：两种版式各生成一次 1080×1440 + 切季节 + 降级提示
node tools/stress-12.mjs .                       # 12 张上限压力：两种版式 1080×1440 + 第 13 张被拒绝
node tools/stress-large.mjs .                     # 12 张 12MP 大图：耗时 + 结果（stress-large-report.json）
node tools/exif-e2e.mjs .                         # EXIF orientation=6 的 40×20 JPEG → 缩略图应为 20×40（方向只应用一次）
node tools/failure-e2e.mjs .                      # 失败路径：相册拒绝 / 发笔记失败 / 赞赏未开通 / 旧客户端 / 存储被拒
node tools/heic-e2e.mjs .                         # HEIC 解不了时给明确提示、不加假照片
powershell -File tools/build-zip.ps1 -Root .     # 打包 + 结构/体积/SHA256 校验（zip-report.json）
node tools/cover.mjs .                           # 提审封面 cover.png（四季档空白模板）
node tools/note-shot.mjs .                       # 使用态截图 note-image-demo.png
```

实测记录（2026-12-15，本机 Chrome 159，Windows）：

- `e2e-report.json`：7 张照片 → 四季档 `春 夏 夏 秋 冬 春 冬`、海报 1080×1440；切到九宫格 → 提示语与 9 格版式正确、海报 1080×1440；切回四季档 `aria-pressed=true`；切版式后旧海报正确失效；浏览器内保存降级为下载、发笔记提示需在小红书内打开；`browserErrors: []`。
- `compliance-report.json`：55 项全部 PASS，包体 61,258 B。
- `zip-report.json`：根入口 ✅、HTML 数 1、非法路径 0、SHA256 `83aa9352…`。
- 平台调用（mock，9.53.3+）：`writeTempFile` 收到 `data:image/png;base64,…`；`saveImageToPhotosAlbum` 收到 `tmp://poster.png`；`postNote` 收到 `pageType=photo_publish`、同一路径、含两个话题的正文；`rewardAuthor` 被调用、`setCloseRetentionEnabled({enabled:true})` 被调用。

## 赞赏（平台内测能力）

活动规则允许的唯一站内付费形态是「赞赏」。本工具只在**确认可用**时展示入口：

- 客户端 9.53.3+（`9533`）且 `rewardAuthor` 方法存在；
- 生成过海报之后才出现，避免一进来就要钱；
- 赞赏成功后调用 `setCloseRetentionEnabled({enabled: true})`（官方要求与赞赏配合使用）；
- 调用失败 → 隐藏入口并提示「暂未开通」，不再反复打扰。

**未验证**：赞赏能力需要平台开通（内测），本机无法确认当前账号是否已开通；上架后若入口不出现，说明未开通，属于预期降级。

## 未验证（不冒充已验证）

- **没有在真实小红书客户端/真机里跑过**：本机没有开发者账号，也没有可登录的客户端。`saveImageToPhotosAlbum`、`postNote`、`setStorage`、`rewardAuthor` 的调用参数按官方文档写，并用 mock 端到端验证过调用序列，但真机回执未测。
- 选图依赖容器对 `<input type="file">` 的支持（官方能力清单 §2.3：系统选择器接管，仅支持图片/视频），这一点已按文档核对，但真机行为未测。
- **没有提交提审**：需要你的账号（见 `SUBMIT-GUIDE.md`）。
- 活动页原文未逐字核对，时间线与奖项来自两篇独立二手解读（WeaveFox 2026-12-07 / 12-09），以官方活动页为准。

## 文件结构

```
index.html          入口（唯一 HTML）
style.css           样式（可内联，这里外置）
core.js             纯逻辑：季节映射 / 统计 / 两种版式 / 九宫格挑选 / 换行 / EXIF（无 DOM）
app.js              界面、Canvas 海报、平台 API 适配
test/core.test.js   Node 断言（206）
tools/static-scan.mjs 静态合规扫描（55）→ compliance-report.json
tools/e2e.mjs       真浏览器 e2e → e2e-report.json / preview-poster.png / preview-grid.png
tools/build-zip.ps1 打包 + 校验 → annual-2026-minitool.zip / zip-report.json
tools/stress-12.mjs 12 张照片压力测试 → stress-season.png / stress-grid.png / stress-report.json
tools/stress-large.mjs 12×12MP 大图压力 → stress-large.png / stress-large-report.json
tools/exif-e2e.mjs  EXIF 方向测试 → exif-orientation-report.json
tools/failure-e2e.mjs 失败路径测试 → failure-report.json
tools/icon.mjs     渲染提审图标 → icon.png（1024×1024）
tools/heic-e2e.mjs HEIC 拒绝路径测试 → 控制台输出
tools/cover-16x9.mjs 渲染 16:9 封面 → cover-16x9.png（1280×720）
注：third-party-audit.txt 是社区 Skill 的 audit_artifact.mjs 对我们 dist/zip 的输出（PASS）
tools/cover.mjs     提审封面 → cover.png
tools/note-shot.mjs 使用态截图 → note-image-demo.png
SUBMIT-GUIDE.md     10 分钟提审与发笔记步骤
```

## 本地预览

直接打开 `index.html`（file:// 即可，无网络依赖）。浏览器里「保存到相册」会降级为下载 PNG，「发笔记」会提示需在小红书内打开——这是预期行为。

## 许可

MIT。海报版式与规则代码为本仓库原创；不包含任何第三方资源。