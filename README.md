# 生态监测台

生态监测站记录野外样方数据，沿样线核对比对植被覆盖与物种分布。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 监测样地 | `plot` | 监测样地 | 样地编号、样地类型、所在区域 |
| 植被样方 | `quadrat` | 植被样方 | 样方编号、植被类型、盖度 |
| 土壤剖面 | `soil` | 土壤剖面 | 剖面编号、土层深度、土壤类型 |
| 水样记录 | `watersample` | 水样记录 | 采样点编号、pH值、溶解氧 |
| 空气质量 | `airquality` | 空气质量 | 监测站点、污染物、浓度值 |
| 动物观测 | `wildlife` | 动物观测 | 物种名称、个体数量、活动类型 |
| 物候记录 | `phenology` | 物候记录 | 物种名称、物候阶段、记录日期 |
| 冠层覆盖 | `canopy` | 冠层覆盖 | 观测点编号、覆盖类型、郁闭度 |
| 凋落物 | `litter` | 凋落物 | 收集器编号、干重、收集日期 |
| 根系采样 | `root` | 根系采样 | 采样深度、根生物量、采样日期 |
| 昆虫诱捕 | `insect` | 昆虫诱捕 | 诱捕器编号、诱捕方式、捕获数量 |
| 鸟类调查 | `bird` | 鸟类调查 | 调查样线、鸟种名称、遇见数量 |
| 两栖调查 | `amphibian` | 两栖调查 | 调查水体、物种名称、数量统计 |
| 栖息地评估 | `habitat` | 栖息地评估 | 评估区域、栖息地类型、质量等级 |
| 干扰记录 | `disturbance` | 干扰记录 | 干扰类型、影响面积、发生日期 |
| 恢复样地 | `restoration` | 恢复样地 | 恢复措施、实施年份、覆盖面积 |
| 碳储量 | `carbon` | 碳储量 | 碳库类型、碳密度、估算方法 |
| 年度汇总 | `summary` | 年度汇总 | 汇总年份、监测指标、汇总人员 |

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `eco-monitor:entries` 这一项，或调用 `resetModule(模块)`。

## 年度汇总「新版发布 / 旧版兼容 / 回滚续办」

年度汇总带一套独立的本地档案与发布状态，用来演练一次带历史数据的升级、兼容与回滚。

### 入口与地址

| 入口 | 地址 | 说明 |
| --- | --- | --- |
| 旧书签（旧发布） | `/summary` | 升级前就在用的原年报地址；迁移期与回滚后继续受理，新版显示可接手后只读 |
| 新版 | `/summary-v2` | 独立入口，便于和旧页分两页打开 |
| 发布与迁移面板 | `/release` | 部署演练、开始升级、标记可接手、完成切换、回滚、迁移批处理 |
| 碳库对账 | `/carbon-reconcile` | 另一入口，核对原回执与新版记录的对应关系 |
| 碳储量模块 | `/carbon` | 页面下方的「年度核销回执」可按原编号查签收与正式回执 |

旧地址 `/legacy/summary`、`/annual-old` 也指向旧书签页面。

### 数据与状态

- `frontend/src/data/annual-archive.ts`：既有年度档案样例，上一年度 3 条 + 既有档案
  1297 条，共 1300 条。原编号 `C0`（首条草稿）、`C1`（原待确认）、`C2`（旧格式已确认）……
  是跨版本唯一业务键。
- `frontend/src/domain/annual-release.ts`：发布阶段、迁移采用、碳库签收/核销、具名复核任务、
  回执与对账的纯函数；`frontend/src/data/annual-release-store.ts` 负责 `localStorage`
  持久化（`eco-monitor:annual-archive`、`eco-monitor:annual-release`）。
- 释放顺序：`legacy → migrating → ready → current`，任一阶段可 `rolledback` 再重新升级。

### 关键业务约束（与测试一一对应）

1. 旧书签首开保留旧格式原编号与有效状态，首条为草稿；旧端已确认的 `C2` 不会被改回草稿。
2. 迁移期间旧页继续受理；新版显示「可接手」后旧页只读，但原编号和状态仍保留。
3. 旧端已办成的同年报，新版办理迁移采用只补凭据、沿用原状态，不被迁移资料覆盖；
   迁移批处理会跳过旧端已办成的原编号。
4. 原编号是幂等键：同一件碳库核销刷新后重办沿用同一请求，不重复受理；正式入账只出一张回执。
5. 切换未完成时碳库只能挂具名复核任务，不能出账；切换完成后迁移班或碳库任一先办，另一方不得再发。
6. 回滚后旧地址仍能按原编号查到实际签收和已办回执；再正式升级仍记得实际版本。
7. 发布切换与旧端确认冲突时，在原编号上记「交叠待对账」，由碳库对账核对原回执与新版记录。

### 测试

```bash
cd frontend
npm test                 # 领域纯函数 + 既有业务测试
npm run build            # 含 vue-tsc 类型检查
```

端到端回归（1280×800 Chromium，需 playwright 与可用的 Chromium）：

```bash
cd frontend
npm run dev &            # 或先起好 http://127.0.0.1:5173
CHROMIUM_PATH=/usr/bin/chromium python tests/e2e/annual_release_e2e.py
CHROMIUM_PATH=/usr/bin/chromium python tests/e2e/annual_release_migration_branch_e2e.py
```

可用环境变量 `APP_BASE_URL` 指向其它地址；脚本只清 `eco-monitor:annual-*` 相关状态，
不碰既有 `eco-monitor:entries`。

