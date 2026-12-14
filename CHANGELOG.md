# Changelog

本仓库所有值得注意的变更都会记录在此。格式基于 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)。

## [Unreleased]

### ✨ 新增：Bitget 加密行情 / K 线备用源

- 加密货币报价优先走 Binance；Binance 不可用或缺少某品种时，自动按单符号向 Bitget 补齐，
  正常路径零额外请求。字段换算：`lastPrice`→现价、`openPrice24h`→开盘、`price24hPcnt`（小数）×100→涨跌%。
- 加密日/周/月 K 在 Binance 失败时回退 Bitget（原生 `1D/1W/1M`）；Bitget 单页最多 90 根，
  按 `endTime` 向前翻页凑够请求根数（日 K 默认 120 / 放大后 320）。
- 浏览器直连降级路径采用相同的 Binance → Bitget 顺序。
- Bitget 作为独立数据源接入既有熔断/指标护栏（`runGuarded("bitget")`），与 Binance 互不影响。

## [v1.8.1] - 2026-12-07

### ✨ 新增：标题栏显示名可自定义

- 标题栏左侧的「股市行情 · DeepSeek 在线」不再写死：**设置 → 股市行情 → 行情设置 → 显示名称** 可改，
  输入即时生效并同步作用于标题栏与浏览器标签页；「恢复默认」一键回到内置文案
- 值经宿主 Config 持久化（0.2.x `configForms`，0.1.x 回落 `settingsScope`），
  localStorage 仅作启动缓存；写入节流 250ms，避免逐字符写 `settings.yaml`
- 宿主 schema 新增 `title`（`string`，≤40，默认 `""`）；宿主默认空串时不覆盖浏览器里已保存的自定义名
- 标题栏名字加 tooltip，指向该设置入口

### 🔧 市场索引

- `market/index.json` 新增 1.8.1 版本条目（git 源固定到 1.8.1 的 40 位 commit SHA），
  保留 1.8.0 条目以便回退

### ✅ 验证

- `node --test`：**65/65 通过**（新增 `tests/title-setting.test.js` 8 项）
- 合规门禁 21/21、产物自检 `tools/verify-pack.mjs`、`market/validate.mjs` 官方校验

- 新增 `market/index.json`（DSH 0.2.1+ 插件市场索引 format 1）：git 源固定到 v1.8.0 的
  40 位 commit SHA（不依赖 npm 发布）、`publishTimestamp` 为 Unix 秒、图标内嵌 data URL；
  已用官方 `@deepseek-ai/dsh-plugin-market-index` 的 `parseMarketIndex` 校验，
  CI 新增独立 job 防止后续改动破坏格式。
- 核实 awesome-dsh-plugin 收录 [PR #1766](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/1766)
  已于 2026-08-18 合并（收录条目 `category: theme`、描述仍准确，无需修正），
  README「方式三」更新为官方市场 + 自定义索引源两种可用路径。

## [v1.8.0] - 2026-11-23

> 版本号说明：v1.7.0–v1.7.2 已由 9 月的另一条并行开发线发布（设置权威持久化、
> 官网品牌图标、K 线零柱修复等），公开标签保留不重写。本次发布跳号至 **1.8.0**，
> 并将两条开发线合流：吸收并行线 v1.7.2 的 K 线零柱防护，其余以本线
> （0.2.x 双栈适配、33 项合规门禁、56 用例）为准。

### 🚑 DSH 0.2.x 存活修复（核心）

按 DSH **0.2.2-rc.5** 的官方包 `.d.ts` 契约逐项核对，修复两处会让插件在 0.2.x 上
**整体失效**的接线问题：

- **客户端硬依赖收敛**：`exports.inject` 从 `["slots","settingsScope","remote"]`
  改为 `["slots"]`。`settingsScope` 在 0.2.x 已删除，cordis 会一直等待该服务，
  导致 `apply` 永不执行（表现：皮肤与面板全部不出现，而非局部降级）。
  `remote` 本就通过 `ctx.get("remote")` 软探测，不再声明为硬依赖。
- **设置读法双栈**：新增 `configForms` 适配层——0.2.x 用
  `ctx.configForms.get(entryId)`（`getSnapshot/subscribe/set`，带 revision 冲突保护），
  0.1.x 回退 `ctx.get("settingsScope").bind()`。设置卡与面板控件统一经
  `adoptConfig()/writeConfig()` 读写，消灭多处散落的双写逻辑。
- **宿主设置注册双栈**：优先 `ctx.settings.configure({ auto: true })`（0.2.x 官方形态，
  官方按 `Config` schema 自动生成配置页）；无 `configure` 时回退已移除的
  `installSection`（0.1.x）。
- **清单补齐 0.2.x 字段**：`dsh.manifestVersion: 1`、`engines.dsh`
  （`>=0.1.2-rc.1 <0.3.0-0`）、`icon: assets/icon.svg`。

### 🛡 合规检查 v2（21 → 33 项）

- 删除失效映射（`settingsScope → dsh-client-ui-settings` 不再作为注入要求）
- 新增：`pkg.manifest-version`、`pkg.engines-dsh`、`pkg.icon`、
  `pkg.client-entry`（`exports["./client"]` 可解析）、
  `pkg.client-bundle-id`（`__ModuleLoader__` id = 包名）、
  `client.inject-minimal`（硬依赖白名单）、
  `pkg.no-legacy-settings`（禁止硬注入 `settingsScope`）、
  `docs.route-disclosure`（README 路由访问披露）、
  `api.no-internal-route`（只允许业务路由，指标/调试端点禁止挂路由）、
  `reliability.guard-wired`（熔断与指标模块必须真实接线）、
  `storage.bounded`（存储 key 带版本、本地词典有上限且读取校验）、
  `stream.sse-guard`（SSE 头 no-transform / 心跳 / 连接上限 / 客户端看门狗）
- `pkg.settings-api-current` 改为要求 `configure({auto})`，`installSection` 仅作回退

### ⚙️ 数据管线可靠性（P2）

- **腾讯单点兜底**（P1）：腾讯行情缺失的符号逐符号回落新浪 `hq.sinajs.cn`——
  美股 `gb_`（指数 `gb_$dji`）、港股 `rt_hk`、A股/深市/沪指同码；映射不确定的符号
  （如 `hkHSI` 字母指数）**返回缺失而不是猜代码**。字段布局按 2026-11 实测样本对齐
  （美股 `f[26]` 为昨收、A股无涨跌额需用昨收算），并作为黄金样本写进测试。
  实测：屏蔽腾讯后 A股/深市/沪指/港股/美股个股/美指六类全部补齐，价格与腾讯侧一致。

- **失败退避 + 熔断**（`lib/core/breaker.js`）：每个数据源独立计数，
  连续失败 5 次开闸，退避阶梯 5s → 10s → 30s（封顶），到期放行**一次**半开探针；
  探针失败立即重新开闸，成功则闭合并降一级。开闸期间**不产生网络请求**（快速失败），
  行情按"该源无数据"降级，绝不影响其他源。
- **上游统一护栏**：`runGuarded()` 包裹 tencent / binance / frankfurter / yahoo / sina
  五类调用，成功与失败都记账；"多次形态/多端点重试"算**同一次逻辑调用**，
  避免 CDN 抖动造成的假失败把源误判为不可用。
- **观测指标**（`lib/core/metrics.js`）：每路由 `hits/misses`、每源 `ok/errors/avg ms`、
  降级事件（`circuit-open`、`us-kline-yahoo-fallback`、`frankfurter-prev-miss`），
  每 5 分钟一行 `info` 日志汇总（空闲周期不输出），**不挂任何 HTTP 端点**。
- **运行态隔离**：`apply` 时清空缓存/熔断/指标窗口，热重载与多次 `apply` 不会带上上一轮的失败计数。
- 腾讯行情按 60 符号分片并发（`TENCENT_BATCH_SIZE`），quotes 输入去重、
  缓存键与符号顺序无关。

### 📡 SSE 行情推送（P2「轮询时效」）

- 新增只读路由 `GET /plugins/dsh-stock/api/stream?symbols=...`（`text/event-stream`）：
  服务端**一个轮询循环**按"所有连接订阅的符号并集"拉取（与 `/quotes` 共享同一份缓存），
  再按各连接订阅裁剪下发；因此两个标签页只产生一次上游请求。
- 响应头按 SSE 规范带 `cache-control: no-cache, no-transform` + `x-accel-buffering: no`，
  15s 心跳、订阅后立即推一次、连接上限 8（超出 429）、断连即回收连接并在最后一个连接
  断开时停掉循环（不空转打上游）；插件卸载/热重载时统一 `disposeStreams()`。
- 客户端 `createQuoteStream()`：连上即进入推送模式并暂停轮询请求；**看门狗 25s 收不到任何帧
  就永久回退轮询**——把 0.2.2 默认 gzip 可能缓冲 SSE 的"正确性风险"降级为"最多晚 25s 的
  性能问题"（验收 A4 仍然需要在真机确认，但已不再阻塞发布）。
- 新增 `__streamStats()` 测试钩子（**不挂路由**，进程内可读），用于断言连接与循环的回收。

### 🏷 包名迁移（ADR-5 / D1）

- 包名从 `@linxin666/dsh-client-ui-skin-stock` 统一为 **`dsh-stock-terminal`**
  （与仓库名、profile 依赖键、市场条目一致）。同步改动：
  `package.json name`、`cordis.patch.yml` 的 `insert.name`、`skin.json package`、
  客户端 `__ModuleLoader__.load({ id })` 与 CSS 标签 id、合规检查 `PLUGIN_PKG`、本地安装脚本。
  **entry id 仍为 `ui-skin-stock`**（不变，profile 里同一条复用）。
- ⚠️ 升级需清理旧接线（否则会同时存在两条 entry）：删旧依赖/旧目录 + 删 home patch 里的旧 name 行，
  详见 README「从旧版本升级」。npm 尚未发布新名，registry 路径依旧不可用（git 源与本地脚本可用）。

### 🔍 本地词典增量（P3）

- 加入自选 / 在持仓里手工输入的品种沉淀到 `localStorage["dsh.stock.userDict.v1"]`，
  联想时**本地优先**（同匹配度 +6 分），下拉标注「· 本地」。冷门代码在离线或代理异常时仍可搜到。
- 上限 200 条（`USER_DICT_MAX`）按最近使用排序，重复加入前置而非堆积；
  读取时逐字段校验（防手改/旧版本写坏），名称占位不覆盖已有名称。

### 📝 文档

- README 新增「路由与访问控制」：说明 4 条自定义路由不经 DSH Connection token 认证、
  依赖同源护栏与参数边界，并给出 loopback 部署建议
- 新增兼容性矩阵（1.7.x 双栈 / 1.6.x 仅 0.1.x）

### 📦 测试（17 → 56 个用例）

- 宿主端：新增 `configure` 与 `installSection` 两条路径的断言；分片、缓存键顺序无关、
  输入去重；**熔断 5 次后快速失败不再打上游**、**熔断按源隔离**、「指标不挂路由」；
  **腾讯空切片回退新浪**（用真实抓包的 GBK 字节做黄金样本）、腾讯齐全时不触发兜底、
  双源全挂仍回 `ok:true` 空切片
- 客户端：断言 `exports.inject` 只含 `slots`、设置读取优先 `configForms`
- 新增 `tests/resilience.test.js`：退避阶梯逐级上升/封顶、半开单探针、按源隔离、
  指标计数与汇总、`take` 清零（注入假时钟，毫秒级完成）
- 新增 `tests/dict.test.js`：**从 bundle 原文抽取词典段放进 vm 执行**（测真实上线代码，
  不另写等价实现）——加入即可搜到、本地优先、重复前置、上限截断、占位不覆盖名称、
  真实 localStorage 往返恢复、市场标签推断
- 新增 `tests/stream.test.js`：**真实 node:http 服务器 + 真实 socket** 订阅 `/stream`，
  验证状态码/响应头（no-transform）/hello 与 quotes 帧/断连回收/8 连接上限 429/
  多标签页命中同一缓存
- 新增 `tests/stream-client.test.js`：抽取 `src/client/stream.ts` 进 vm，用假 EventSource +
  假定时器验证看门狗回退、onerror 回退、坏帧容错、update 重建、dispose 幂等

### 🐞 K 线零柱防护（吸收并行线 v1.7.2 的修复）

- 开盘前/停牌期行情可能返回 `price=0 / open=0`，今日柱合并会把零柱写进序列，
  把价格轴压扁成一条线、K 线图不可用。合并条件收紧为
  `q.open > 0 && q.price > 0`（保留 `Number.isFinite` 防 NaN），并补回归断言。

## [v1.6.0] - 2026-09-08

### 🔧 宿主 1.3（0.1.3-alpha.2）API 适配核对整改（核心）

针对官方最新版本（npm dist-tag `alpha` = 0.1.3-alpha.2，即"1.3"）逐项核对插件 API 与宿主契约，
发现并修复 3 处残留旧 API / 声明问题（此前 v1.5.0 整改未覆盖客户端侧）：

- 客户端读回系统设置改用 `settingsScope` 的 `getSnapshot()`（宿主 `SettingsScope` 只有
  `getSnapshot()/set()/unset()/mutate()/subscribe()`，**无 `get(field)`**；旧 `get()` 被 try/catch 吞掉
  导致设置卡永远读不回已保存的刷新间隔/跑马灯开关）
- 状态栏"工作区"计数从旧 `connection.api.workspace.list()` 迁移到新 `ctx.remote.session.list()`
  （`ConnectionHandle` 无 `.api`；`workspace` remote 已移除 `list`，替代为 session 域）；
  `exports.inject` 同步声明 `remote` 服务
- `dsh.client.inject` 移除已停更的 `@deepseek-ai/dsh-client-runtime`（npm 最高 0.1.1-rc.2，
  1.3 不再提供该平台模块），补上 `@deepseek-ai/dsh-api-remotes`（`remote` 服务提供方，
  两侧一致检查通过）

### ✅ 合规与工程化

- `cordis.patch.yml` 的 insert `id` 还原为短标识 `ui-skin-stock`（与 skin.json `wiring.id`、
  install-local.mjs `ENTRY_ID` 一致；官方 patch 约定 id 是短加载器标识、name 才是包名），
  修复 `patch.format` 自检 FAIL
- 合规检查映射表补充 `remote → @deepseek-ai/dsh-api-remotes`；客户端测试断言同步
- 全面验证：`node tools/verify-pack.mjs`（产物/语法/白名单）+ `node tools/check-dsh-compliance.mjs`
  （21 项全绿）+ `node --test`（形态与宿主端用例）

### 📦 安装/升级

- 本地升级：`node tools/install-local.mjs`（推荐；npm registry 已下架该包，E404，不支持 npm 安装）
- CLI 升级（若已通过 git 源安装）：`dsh plugin --profile web update @linxin666/dsh-client-ui-skin-stock`
- 支持 DSH：**0.1.2-rc.1 及以上（含 0.1.3-alpha.2）**（建议跟随 DSH 官方最新 rc 版本）

## [v1.5.0] - 2026-09-06

### 🔧 面向 DSH 新版本的兼容性整改（核心）

本版本**针对 DSH 0.1.2-rc.1+ 官方 API 变更**进行整改。旧版本插件在最新 DSH 上会因导入
已移除的 `installSettingsSection` / `settingsNamespace` 而**加载失败**，本版本彻底修复：

- 设置接入迁移到最新官方 API：`ctx.inject(["settings"])` 可选注入 + `ctx.settings.installSection(...)`
  （与 `dsh-bash-local` 等官方插件同款形态；dsh-settings ≥ 0.1.2-rc.1 已删除旧导出）
- 新增 `export const Config`（schemastery schema）：支持在 cordis.yml 中通过 `config` 字段组合配置
- 依赖迁移：`schemastery` → `@deepseek-ai/schemastery`（官方 vendored 3.18.2，与 dsh-settings 一致）
- 客户端 `require("react")` 契约补齐：`react` 声明为 `peerDependencies`（^18.2.0，skin-center 同款）
- `dsh.client.inject` 从空列表补全为运行时/语言/渲染器/设置提供方，与客户端 `exports.inject`
  （`slots` / `settingsScope`）两侧一致

### 🛡 防御式整改

- `minute` 路由补齐符号分类校验（此前唯一未校验的入口；与 `kline`/`quotes` 同源 `classifySymbol`）
- 分时点数上限 `MAX_MINUTE_POINTS = 480`（防御上游异常超大响应）
- 日志统一走 cordis `ctx.logger`（缺失时回退 console）

### ✅ 合规与工程化

- 合规检查 13 项 → **21 项**：新增 settings API 兼容性、Config 导出、react peer、client-inject 两侧一致、
  prepare 脚本、files 白名单覆盖截图、minute 符号校验、CI 存在
- 新增 `tools/verify-pack.mjs`（`prepare` / `verify` 自检：必备文件 + JSON 可解析 + `node --check` 语法 + 白名单自洽）
- 新增 `tests/`（14 个 node:test 用例：真实 `apply` → 注册路由 → 执行 handler → 断言；
  客户端 ModuleLoader 形态与防 XSS 基线）
- 新增 `.github/workflows/ci.yml`（Node 20/22：合规 + 自检 + 单测 + `npm pack --dry-run` 断言 tarball 完整性）
- `files` 白名单补齐 `assets`（修复 `screenshots.json` 引用截图不在发布包的问题）
- `tools/install-local.mjs` 拷贝清单补齐 `screenshots.json` + `assets`

### 📦 安装/升级

- 本地升级：`node tools/install-local.mjs`（推荐；npm registry 已下架该包，E404，不支持 npm 安装）
- CLI 升级（若已通过 git 源安装）：`dsh plugin --profile web update @linxin666/dsh-client-ui-skin-stock`
- 支持 DSH：**0.1.2-rc.1 及以上**（建议跟随 DSH 官方最新 rc 版本）
