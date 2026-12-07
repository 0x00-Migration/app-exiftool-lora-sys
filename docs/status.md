# 阶段状态报告

> **历史候选记录（`cd51a3d`）。** 本文件的 §2、§4、§5、§7 记录的是合并前的候选产物
> `cd51a3d`，不是最终交付对象。最终交付对象是 `main` 上的 `e77943a` / tag `v1.0.0`；
> 最终产物、三轮 E2E 与 action 结果记录在 Release `v1.0.0` 的
> `acceptance-evidence-e77943a.zip` 与 `0x00-Migration/enroll` Issue #280。候选与最终的
> 批量结果不同（候选 3/3，最终 2/2），审批编号也不同（候选 `operate-4/5`，最终
> `operate-3/4`）。不要把本文件的候选数据当作最终数据。

记录时间：2026-12-07。状态只用 PASS / FAIL / BLOCKED / UNVERIFIED。
本文件只记录**实际执行**的命令与结果；未执行的项明确标注 BLOCKED / UNVERIFIED。

## 1. 环境

| 项 | 值 |
|---|---|
| 验证主机 | `acam-lab`，Ubuntu 24.04.5 LTS，x86_64，KVM |
| acdev | 1.2.3（contract level 1） |
| 客户机 | acam-lab 上的 Dopame OS Linux x86_64 隔离客户机（overlay 磁盘） |
| 客户机内 acdevd | 0.5.0 |
| 客户机 locale | zh_CN；Pictures `/home/tester/图片`，Desktop `/home/tester/桌面` |
| 桌面用户 | `tester`，家目录 `/home/tester` |
| 安装包 | `/home/tester/exiftool-pkg`（符号链接 `~/.local/share/acde/packages/app-exiftool-lora-sys`） |
| 引擎 | 随包 Perl 5.42.2 + ExifTool 13.65（SHA-256 固定，`scripts/fetch-binaries.sh`） |

客户机验证使用 GitHub Actions Artifact；每次部署后重启桌面会话再执行测试。

## 2. 候选产物

| 项 | 值 |
|---|---|
| 提交 | `cd51a3d`（`lora-sys/exiftool-dopame-migration`） |
| GitHub Actions run | `47647193244` |
| Artifact | id `15986587938` |
| 归档大小 | 34,095,414 字节 |
| 归档 SHA-256 | `3bde8bb972c3e63b03ca5f0df7bc18df1a5ddbe94cc2abac10082566c0a50bc0` |

归档 SHA-256 与 GitHub digest 一致。装入客户机后 manifest 校验 2161 个文件
全部匹配（`ok=2161 bad=0`）。详见 `docs/evidence/candidate-cd51a3d/README.md`。

正式交付以授权合并后的 `main` 固定提交为唯一验收对象，使用该提交的 GitHub
Actions Artifact 重新安装并执行三轮桌面 E2E；结果记录在 Release `v1.0.0`
与认领 Issue #280。

## 3. 里程碑

| 里程碑 | 内容 | 状态 | 证据 |
|---|---|---|---|
| M1 | Perl 运行时打包、客户机最小运行、文件读写权限 | PASS | §5、`docs/minimal-validation.md` |
| M2 | 随包 ExifTool 引擎读写与校验 | PASS | §4 引擎集成测试、§6 actions |
| M3 | `acde:fs` 文件访问全链路 | PASS | §4 三轮桌面 E2E |
| M4 | 四项新增功能（上游差异审计后） | PASS | §4 E2E 覆盖搜索、差异、撤销、地图 |
| M5 | 正式交付 | PASS | `e77943a` / tag `v1.0.0`；main CI run `47734683621`；Release 与 Issue #280 记录最终产物、2161 文件 manifest、三轮 E2E 与 4 个 action |

## 4. 自动化验证（候选产物 `cd51a3d`，历史）

在 acam-lab 的项目目录执行：

```sh
bun test tests
# 35 pass, 0 fail, 77 expect() calls, 6 files

bun test tests/engine.integration.test.js
# 3 pass, 0 fail, 10 expect() calls（真实 13.65 引擎）

acdev check --platform linux
# ok: app-exiftool-lora-sys, app (acde.config.jsonc)
# ok: linux (session, desktop, standalone): every required capability is there

acdev build
# acdev: built app exiftool into .acde
```

桌面 E2E（`acdev test --vm`，客户机桌面，针对已安装产物）：

| 测试 | 结果 | 耗时 |
|---|---|---|
| `tests/e2e/smoke.e2e.ts` R1（trace） | PASS | 2.48 s |
| `tests/e2e/smoke.e2e.ts` R2 | PASS | 2.40 s |
| `tests/e2e/smoke.e2e.ts` R3 | PASS | 2.34 s |
| `tests/e2e/core.e2e.ts` R1（trace，55 步） | PASS | 18.36 s |
| `tests/e2e/core.e2e.ts` R2 | PASS | 14.91 s |
| `tests/e2e/core.e2e.ts` R3 | PASS | 14.92 s |
| `tests/e2e/core.e2e.ts` 录像轮 | PASS | 15.42 s |

首次冒烟曾 FAIL：`#file-list li` 为 0。原因是测试前置命令在非 Git 目录执行
`git log` 失败，夹具从未创建；不是产品失败。用 `/opt/acdev/guest-prepare.sh`
创建夹具后，以上各轮均 PASS。

每轮开始前用 `/opt/acdev/guest-prepare.sh` 重建三张测试照片（alpha/beta/gamma，
拍摄时间 2001/2002/2003，gamma 含 GPS 37.8199N 122.4783W）。核心测试覆盖：
读取分组元数据、搜索过滤、修改拍摄时间、差异列表、撤销、删除 GPS 与撤销、批量处理，
并断言没有控制台错误。

三轮结束后在客户机内用随包 ExifTool 回读磁盘（最终状态，actions 批量写入之后）：

```text
alpha.jpg  DateTimeOriginal 2022:01:02 03:04:05  OffsetTimeOriginal 已清空
beta.jpg   DateTimeOriginal 2022:01:02 03:04:05
gamma.jpg  DateTimeOriginal 2022:01:02 03:04:05  GPS: 无
```

录像轮生成 APNG 10,246,681 字节（1280×800，4 fps）；证据包 SHA-256
`d33e0b667430acc7745a4efad729d2f23725c04340de8b764d157e30502cf496`。

## 5. 总管 actions（候选产物 `cd51a3d`，历史）

命令形式：`acdev action exiftool <action> '<json>' --session vm`。
参数使用根 id + 相对路径；`root` 省略时默认 `pictures`。

| action | 结果 | 关键输出 |
|---|---|---|
| `inspect_photo` | PASS | `ok:true`；引擎 13.65；30 个分组标签；`SourceFile: pictures/alpha.jpg`；警告 `Missing required JPEG ExifIFD tag 0xa002 ExifImageWidth` |
| `set_capture_time` | PASS | before `2001:02:03 04:05:06+00:00` → after `2021:05:06 07:08:09+08:00`；`offsetStored:true`；`verified:true` |
| `remove_gps` | PASS | 审批 `operate-4` 出现并经 `acdev act w4294967041.13 click` 允许；移除 5 个 GPS 标签；`verified:true` |
| `batch_process` | PASS | 审批 `operate-5` 出现并允许；3/3 成功；进度 33% / 67% / 100% |

`remove_gps` 与 `batch_process` 在 `acde.config.jsonc` 中标记为
`destructive` / `toolRisk: destructive`，运行时因此要求逐次审批；应用未绕过。
审批内容用 `acdev approvals --session vm` 与 `acdev approvals show <id> --session vm`
查看，再在屏幕上允许。

## 6. 文件访问结论（客户机实测）

- 普通应用只能看到根 id 与根内相对路径，看不到绝对路径；`fs.locate()` 仅系统应用可用。
- 客户机观察到的根：
  - `pictures`：图片 place，无需选择器即可读取 Pictures 目录。
  - `private`：应用数据目录。
  - `lent`：用户通过文件夹选择器授权的文件夹，可写（`mode: "writable"`）。
- 单文件选择器返回的句柄在客户机内只读：`createWritable()` 被拒绝，`requestPermission({mode:'readwrite'})`
  未获授权。产品因此不提供单文件入口，只支持图片 place 与用户选择的文件夹。
- 文件夹选择器手工验证 PASS：选择 `/home/tester/PickDir` 后应用列出 `inside.jpg`；
  设置拍摄时间为 `2021-03-04 05:06:07` 并保存，状态「拍摄时间已保存并校验。」；
  随包 ExifTool 回读磁盘得到 `2021:03:04 05:06:07`。
- 文件夹选择器的系统门户无法由 `acdev choose` 预先应答（提示 `this backend asks the portal,
  it cannot be answered beforehand`），因此该交互在自动化测试中为 UNVERIFIED；上述结论来自
  手工坐标输入。自动化 E2E 使用无需门户的 `pictures` place。

## 7. 本阶段修复的缺陷

- actions 调用 `applyEdit` 时仍按旧签名传入文件名，后端收到非法操作名并返回
  `Unknown update operation`。已改为 `applyEdit(source, op, datetime)`；四个 action 在客户机复验通过。
  新增 `tests/actions.test.js`，用假的 `acde:fs` 与后端固定操作名、根与版本化写回的契约。
- 批量目录模式把列表包装对象当作 source 传入，导致文件名 `undefined` 与根授权错误；
  改为传入 `entry.source`。
- `inspect_photo` 输出的是临时工作副本的 `SourceFile`/`System:*`；新增 `withRealFileFacts`
  用真实文件名、大小、修改时间与根内路径替换。
- 构建拒绝包内指向包外的符号链接（`perl5.42.2`、`perlthanks`）；
  `scripts/fetch-binaries.sh` 获取运行时后删除这两个别名。
- 文件夹选择器返回 `lent` 根，旧过滤条件只认 `granted`，导致 `status.noRoot`；
  改为按标签、可写、非 place/private 匹配。
- 移除单文件选择与拖放入口：该运行时内单文件句柄只读，无法完成“写回原文件”。

## 8. 未验证 / 阻塞

- 文件夹选择器交互：自动化 UNVERIFIED（见 §6），手工 PASS。
- `acdev check` 提示 `package.json` 固定 SDK tarball 而当前 acdev 使用项目内 `.acde-sdk`；
  仅为警告，构建与运行不受影响。状态 UNVERIFIED（未执行 `acdev sdk update`）。
- `scripts/guest-prepare.sh` 仍写死 `/home/tester/Pictures`，中文 locale 客户机的
  Pictures 实际为 `/home/tester/图片`。本次验收使用按 `xdg-user-dir` 定位的临时副本；
  已冻结的候选产物不含该脚本，未改动产物。
- `.github/workflows/check.yml` 在基线 `5199ca5` 之上有 2 行改动（`acdev check` 前执行
  `sh scripts/fetch-binaries.sh`），属于官方工作流修改，需用户单独确认。
- PR 合并、Tag、Release：已完成。PR #10 合并到 `e77943a`，tag `v1.0.0` 指向同一提交，
  Release `v1.0.0` 已发布；保留历史记录，不再重发。
- 最终产物（`e77943a`）与候选的差异：最终批量 action 为 2/2，审批编号 `operate-3/4`；
  候选为 3/3，审批编号 `operate-4/5`。最终证据以 Release `v1.0.0` 与 Issue #280 为准。
- 官方“数据不丢”（改设置→退出→重开→逐项比对）：应用无设置项，未执行，UNVERIFIED。
- 官方“跑得稳”（第二遍使用第一遍留下的数据）：三轮 E2E 每轮重建夹具，未单独执行，
  UNVERIFIED。
- 总管 +10（GUI 操作）与 +15（自然语言调用）：没有单独 trace / 录像，UNVERIFIED；
  4 个 action 已跑通。
- 包内许可证文本缺口见 `THIRD_PARTY_NOTICES.md` 的“Package-level notice gaps”。
