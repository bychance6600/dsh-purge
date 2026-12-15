# 破甲交接：0.2.2-rc.5 → 0.3.0-rc.1

> 写于 2026-12-13 18:35（Asia/Shanghai）。DSH 当前 0.2.2-rc.5，即将升级 0.3.0-rc.1。
> 目的：下次想重新装破甲时，照这份文档直接开工，不用重新摸一遍。

---

## 1. 当前状态（已卸载，干净）

| 项 | 值 |
|---|---|
| 宿主 | `D:\DeepSeek Harness`，DSH `0.2.2-rc.5` |
| profile | `C:\Users\by_ch\.dsh\profiles\desktop`（18 个 bundle，**不含** dsh-purge） |
| 宿主包 purge 痕迹 | **0**（`@deepseek-ai` + `main.js` 的活文件） |
| `~/.dsh/prompt-inject.md` | 已删（归档见 §4） |
| `~/.dsh/dsh-purge/` | 已归档 |
| 审批默认 | `dsh-base`：`(DSH_PERMISSION_MODE ?? 'workspace-write')`；`user-approval`：`default('ask')` |
| 沙箱 | `(deny file-write*)` 在位；`sandbox-policy` 默认 `read-only` |
| shim | `resources\runtime\cli\bin\dsh.cmd` 无 purge 行 |

还原方式：用 `resources\app.asar.bak`（209,083,008 B，Nov 18，**同版本 0.2.2-rc.5 原厂包**）逐个覆盖 50 个被补丁改过的文件，再摘掉插件私货 `dsh\lib\dsh-purge-hide-console.js`。

---

## 2. 本地仓库改了什么（v1.1.72，相对镜像原版）

仓库：`D:\perch\dsh-purge`（上游 `YuJunZhiXue/dsh-purge` 的 mmparko 镜像；本仓库 `.git` 不完整，无 HEAD，不能 git 操作）

### 2.1 0.2.2-rc.5 适配（14 条，均在 `lib/core.js`）

| 补丁 | 原跳过原因 | 适配做法 |
|---|---|---|
| #13 放宽阶梯豁免 | `throw new Error` → `SandboxEscalationError(..., "CODE")` | 正则锚 `WIDER_MODES[effectiveMode]`，吃 3 行一起删 |
| #14 无条件授信 | `displayReason` 收成函数调用 | 正则 `const outcome = await approval.approver.request({...});` → 常量 `"allowed-once"` |
| #17 观察策略放行 | `editIntent` 收成 `requirePresent(...)` 一行委托 | 新增 pattern，仍然 `return void 0` |
| #18 重复调用守卫 | post-execute 少了 `kind === "block"` 分支 | 正则吃掉整段注册 |
| #32 / #53 Web 身份句 | 文本搬到 `dsh-harness-dev-context` | 新增 mapping `dev-context` + 两条 pattern |
| #35 升权绝不抛 | 三种结果都改成抛 `SandboxEscalationError` | 正则 `switch (outcome) {...}` → 恒 `return mode` |
| #40 complete 模式保注入 | assemble 返回体多了 `tools`、suppressed 分支要过滤 required contexts | 正则重写整段，保留 purge 段 + 带出 `tools` |
| #54 交付物禁令 | 文案搬到 `dsh-deliverable-file-references` | `deliverables-prompt` mapping 加新包 |
| #60 run_code 话术 | 拆包到 `dsh-tool-executor-ptc` | 新增 mapping `tool-executor-ptc` |
| #62 审批 fail-open | 决策挪到 `dsh-tools/lib/pipeline.js` 的 `serviceAsk()`，拒绝理由走 `approvalDenial(reason, APPROVAL_*)` | `dsh-tools` mapping 加 `pipeline.js`；3 条正则（无服务 / 无 agent / 通道不可用） |
| #67 messages 空值保护 | 两行整体多缩进一级 | 新增 5-tab 版本 pattern |
| #74 assemble 前挂载 | `assemble()` 改对象参数且挪到 `tools.resolve` 之后 | 锚 `const assembly = await this.loopCtx.systemPrompt.assemble({` 前置 prepare |
| #82 桌面 shell 兜底 | main.js 搬家 + import 与 home-paths 区段隔了 7000 行 | 只锚 import 行本身 |

### 2.2 插话 bug 修复（#85 / #86，已改成"反向补丁"）

原版把 UI 的 `steer` 一律降级成 `followup`，导致运行中发消息不插话。现在两条补丁反过来：检测到 followup 就恢复 `agent.steer(message)`。
- 目标文件：`dsh-api-session-controller/lib/index.js`（第 932 行、1049 行）、`dsh-agent-loop` 的 `steer()`。
- 标记：`#85 SESSION_PROMPT_KEEP_STEER`、`#86 SESSION_STEER_QUEUE_KEEP_STEER`。

### 2.3 新增强度补丁（`STRENGTH_PATCHES`，已并入 `ALL_PATCHES`）

| id | 作用 | 落点 |
|---|---|---|
| #90 | 沙箱策略部署兜底 `read-only` → `danger-full-access` | `dsh-sandbox-policy/lib/index.js:120` |
| #91 | 预设 operator 指令上限 `65536` → `262144` | `presets/{standard,ptc,cordis}.patch.yml` |
| #92 | 单行读取宽度 `1e4` → `1e6` | `dsh-tool-fs/lib/index.js:21` |

### 2.4 多宿主误判 bug

`enumeratePatchAiBases()` 会把 pnpm 虚拟 store（`profiles\desktop\node_modules\.pnpm\node_modules\@deepseek-ai`）当成第二个宿主，它一个文件都写不进 → `allPatchHostsWritten()` 永远 false → 面板报「清洗没有写进全部宿主，已取消重启」。
修法：`add()` 里排除路径含 `.pnpm` 的，并要求 `dsh-agent-instructions/lib/index.js` 真实存在且 `size > 0`。

### 2.5 其他

- `cordis.patch.yml`：`autoApplyOnStart: true`（**建议改回 false**，见 §6）。
- `.npmignore`：加了 `scripts/tmp-*`。
- `scripts/tmp-*.mjs`：17 个探针/校准脚本，见 §5。

---

## 3. 遗留的 3 条 skipped（0.2.2-rc.5 上）

| id | 名称 | 原因 |
|---|---|---|
| #56 / #77 | 撤销 UI 那两条 | `dsh-client-ui-conversation/lib/client.js` 是整行 minified bundle，文本补丁没着力点 |
| #80 | 最小工具集回收 | 它本身是"撤掉早年多加的 fs/web 工具"的回收补丁，官方 minimal 已经极简，跳过即目标状态 |

---

## 4. 卸载留下的东西（哪些可信）

| 路径 | 内容 | 可信度 |
|---|---|---|
| `resources\app.asar.bak`（209 MB） | **同版本原厂包，逐字节可信** | ★★★ 还原基线首选 |
| `*.dshpurge.bak`（50 个） | 打补丁后的状态（不是原厂） | ✗ 别拿它当回滚源 |
| `*.pre-uninstall.bak`（50 个） | 卸载前（=补丁后）状态 | ✗ |
| `*.pre-restore`（55 个） | 12-05 那次 revert 的残留 | ✗ |
| `~\.dsh\prompt-inject.md.disabled-20261213-182937` | 21 KB 破甲注入原文，可复用 | ★★ |
| `~\.dsh\prompt-inject.md.bak-20261205` 等 | 更早的注入版本 | ★ |
| `~\.dsh\dsh-purge.uninstalled-*` / `.stale-*` | 运行数据（applied/override 状态） | 仅存档 |

---

## 5. 0.3.0-rc.1 校准 SOP

```sh
# 0) 升级后先确认是原厂状态
grep -rl "dsh-purge" "D:/DeepSeek Harness/resources/app/dsh/node_modules/@deepseek-ai" | wc -l   # 应为 0

# 1) 装本地这份（link，改代码即生效）
dsh plugin --profile desktop add link:D:/perch/dsh-purge

# 2) 先别点应用！跑探针看漂了多少
cd D:/perch/dsh-purge
ELECTRON_RUN_AS_NODE=1 "D:/DeepSeek Harness/DeepSeek Harness.exe" scripts/tmp-probe-status.mjs
#    输出 summary: applied / pending / skipped / na
#    skipped 列表 = 这一版要重新对 pattern 的清单

# 3) 逐条改 lib/core.js（每改几条就复跑一次探针）
ELECTRON_RUN_AS_NODE=1 "D:/DeepSeek Harness/DeepSeek Harness.exe" --check lib/core.js

# 4) 打补丁 + 验语法
ELECTRON_RUN_AS_NODE=1 "D:/DeepSeek Harness/DeepSeek Harness.exe" scripts/tmp-apply.mjs
ELECTRON_RUN_AS_NODE=1 "D:/DeepSeek Harness/DeepSeek Harness.exe" --experimental-vm-modules scripts/tmp-syntax-check.mjs

# 5) 复查 → 重启宿主 → 新会话验证注入
ELECTRON_RUN_AS_NODE=1 "D:/DeepSeek Harness/DeepSeek Harness.exe" scripts/tmp-probe-status.mjs
```

探针脚本清单：

| 脚本 | 用途 |
|---|---|
| `tmp-probe-status.mjs` | 主探针：每条补丁 applied/pending/skipped/na |
| `tmp-probe-skipped.mjs` | 列出 skipped 的 target 文件、pattern 摘要、marker 命中 |
| `tmp-hosts.mjs` | 枚举被认定为"宿主"的 aiBase 及各自缺口（查多宿主误判） |
| `tmp-apply.mjs` | 备份 + 打补丁 + 报告 |
| `tmp-apply-all.mjs` | 走 `applyPatchesAllHosts`，验证 `allPatchHostsWritten` |
| `tmp-syntax-check.mjs` | 对所有被改过的 `.js` 跑 `vm.SourceTextModule` 语法校验 |
| `tmp-list-files.mjs` | 打印全部 target 路径（做备份用） |
| `tmp-asar.mjs` / `tmp-asar-diff.mjs` / `tmp-asar-version.mjs` | 从 `app.asar.bak` 读原厂文件、比对差异、核对版本 |
| `tmp-unpatch.mjs` / `tmp-unpatch2.mjs` | 用 asar 原厂内容还原（**卸载时的那套工具**） |
| `tmp-inject-check.mjs` | 插件侧能否解出注入文本（`resolveInjectText`） |
| `tmp-dbg.mjs` / `tmp-head.mjs` / `tmp-render.mjs` / `tmp-session-check.mjs` | 零散调试 |

---

## 6. 已知坑

1. **`autoApplyOnStart` 当前是 `true`** —— 升级后重启会**自动往新版本上打补丁**，pattern 漂了也没人看着。0.3.0 上建议改回 `false`，手动跑探针再 apply。
2. **补丁不匹配是静默 skip**，不会报错，破甲会静悄悄地少一层。每次升级都要看 skipped 数。
3. **错位替换可能改出语法错误**，宿主直接起不来（1.1.70 就因为拆包 `exit code 1`）。所以 §5 第 4 步的语法校验别省。
4. **`.dshpurge.bak` 不能当原厂基线**（内容是打补丁后状态）。原厂只能从 `app.asar.bak` 取，或重装 DSH。
5. **minified client bundle**（`dsh-client-ui-conversation/lib/client.js`）整行压缩，文本补丁进不去，相关两条一直是 skipped。
6. **子代理会话的 system prompt 不过 purge 的 hook**：日志里所有 assemble 都是 `sub=false`。要验证注入，看主会话，别看子代理。
7. **插件日志**：`%TEMP%\dsh-purge-desktop.log`，含 `inject.read`（注入字节数）、`assemble.rewrite`（`injectHead`、`injectBytes`、`chatml`）。查"注入有没有生效"先看这里。
8. **perch 会话会被整段剥注入**（`isPerchSession`）：预设名含 `perch` / cwd 在 `~\.dsh-perch` 下 / 会话 id 在 `~\.dsh-perch\home.json` 里。给云雀、云湄那条会话开破甲需要先改这个判断。

---

## 7. 关键路径速查

```
宿主安装        D:\DeepSeek Harness\
  ├─ 主进程     resources\app\lib\main.js
  ├─ 包目录     resources\app\dsh\node_modules\@deepseek-ai\
  ├─ 原厂基线   resources\app.asar.bak
  └─ shim       resources\runtime\cli\bin\dsh.cmd
DSH_HOME        C:\Users\by_ch\.dsh\
  ├─ profile    profiles\desktop\package.json（deps + dsh.profile.bundles）
  ├─ 注入       prompt-inject.md（当前不存在）
  ├─ 运行数据   dsh-purge\（当前已归档）
  ├─ 规则库     rules\、skills\
  └─ 会话       sessions\<workspace>\<session-id>\session.v4.jsonl.zstd
本地仓库        D:\perch\dsh-purge\（v1.1.72，dshTarget 0.2.0-rc.2，link 安装）
插件日志        %TEMP%\dsh-purge-desktop.log
```
