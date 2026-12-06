# 阶段状态报告

记录时间：2026-12-06。状态只用 PASS / FAIL / BLOCKED / UNVERIFIED。
本文件只记录**实际执行**的命令与结果；未执行的项明确标注 BLOCKED / UNVERIFIED。

## 1. 环境

| 项 | 值 |
|---|---|
| 验证主机 | `acam-lab`，Ubuntu 24.04.5 LTS，x86_64，KVM |
| acdev | 1.2.3（contract level 1） |
| 客户机 | acam-lab 上的 Dopame OS Linux x86_64 隔离客户机（overlay 磁盘） |
| 客户机内 acdevd | 0.5.0 |
| 桌面用户 | `tester`，家目录 `/home/tester`，Pictures 目录 `/home/tester/Pictures` |
| 安装包 | `/home/tester/exiftool-pkg`（符号链接 `~/.local/share/acde/packages/app-exiftool-lora-sys`） |
| 引擎 | 随包 Perl 5.42.2 + ExifTool 13.65（SHA-256 固定，`scripts/fetch-binaries.sh`） |

客户机验证使用最终构建产物；每次部署后重启桌面会话再执行测试。

## 2. 里程碑

| 里程碑 | 内容 | 状态 | 证据 |
|---|---|---|---|
| M1 | Perl 运行时打包、客户机最小运行、文件读写权限 | PASS | §3、§5、`docs/minimal-validation.md` |
| M2 | 随包 ExifTool 引擎读写与校验 | PASS | §3 引擎集成测试、§4 actions |
| M3 | `acde:fs` 文件访问全链路 | PASS | §3 三轮 E2E、§5 文件夹授权 |
| M4 | 四项新增功能（上游差异审计后） | PASS | §3 E2E 覆盖搜索、差异、撤销、地图 |
| M5 | 正式交付 | BLOCKED | 构建与验证已完成；提交、PR、Release 需用户授权 |

## 3. 自动化验证（最终产物）

在 acam-lab 的 `/home/lora/work/exiftool-migration` 执行：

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

桌面 E2E（`acdev test --vm`，客户机内运行）：

| 测试 | 结果 | 耗时 |
|---|---|---|
| `tests/e2e/smoke.e2e.ts` | PASS | 6.12 s |
| `tests/e2e/core.e2e.ts` 第 1 轮 | PASS | 14.79 s |
| `tests/e2e/core.e2e.ts` 第 2 轮 | PASS | 14.95 s |
| `tests/e2e/core.e2e.ts` 第 3 轮 | PASS | 15.16 s |

每轮开始前用 `/opt/acdev/guest-prepare.sh` 重建三张测试照片（alpha/beta/gamma，
拍摄时间 2001/2002/2003，gamma 含 GPS 37.8199N 122.4783W）。核心测试覆盖：
读取分组元数据、搜索过滤、修改拍摄时间、差异列表、撤销、删除 GPS 与撤销、批量处理，
并断言没有控制台错误。

三轮结束后 `guest-verify.sh` 回读磁盘：

```text
alpha.jpg  DateTimeOriginal 2020:02:29 09:15:00  OffsetTimeOriginal +00:00
beta.jpg   DateTimeOriginal 2020:02:29 09:15:00  OffsetTimeOriginal +00:00
gamma.jpg  DateTimeOriginal 2020:02:29 09:15:00  OffsetTimeOriginal +00:00
gamma.jpg  GPSLatitude / GPSLongitude 仍在（撤销已恢复）
```

截图：`.acde/e2e-round-1.png`、`e2e-round-2.png`、`e2e-round-3.png`（构建产物目录，未入库）。

## 4. 总管 actions（acdev 1.2.3，最终产物）

命令形式：`acdev action exiftool <action> '<json>' --session vm`。
参数使用根 id + 相对路径；`root` 省略时默认 `pictures`。

| action | 参数 | 结果 | 磁盘回读 |
|---|---|---|---|
| `inspect_photo` | `{"path":"alpha.jpg"}` | PASS，`ok:true`，`SourceFile: pictures/alpha.jpg`，`System:FileSize: 354 bytes` | — |
| `set_capture_time` | `{"path":"alpha.jpg","datetime":"2022-05-06 07:08:09"}` | PASS，`verified:true`，before `2001:02:03 04:05:06+00:00` → after `2022:05:06 07:08:09+00:00` | `2022:05:06 07:08:09`，偏移 `+00:00` |
| `remove_gps` | `{"path":"gamma.jpg"}` | PASS，系统确认页出现（`destructive`，`app.operate`），允许后 `verified:true`，删除 5 个 GPS 标签 | 无 GPS 标签，拍摄时间保留 |
| `batch_process` | `{"operation":"set_capture_time","datetime":"2023-01-02 03:04:05","paths":["alpha.jpg","beta.jpg","gamma.jpg"]}` | PASS，`succeeded:3`，`failed:0` | 三张均为 `2023:01:02 03:04:05` |

`remove_gps` 的确认页由 `acdev approvals --session vm` 查看，`acdev approvals show operate-3`
显示到屏幕，`acdev act <允许按钮> click` 允许；这是平台对破坏性 action 的强制确认，应用未绕过。

## 5. 文件访问结论（客户机实测）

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

## 6. 本阶段修复的缺陷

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

## 7. 未验证 / 阻塞

- 文件夹选择器交互：自动化 UNVERIFIED（见 §5），手工 PASS。
- `acdev check` 提示 `package.json` 固定 SDK tarball 而当前 acdev 使用项目内 `.acde-sdk`；
  仅为警告，构建与运行不受影响。状态 UNVERIFIED（未执行 `acdev sdk update`）。
- 提交、PR、Release：BLOCKED，等待用户授权。

## 8. 下一步

1. 用户授权后提交分支、创建 PR，并附上验证命令与截图。
2. 按赛程要求准备正式交付材料；创建 Release 需单独授权。
3. 清理本地 `public/runtime`（已加入 `.gitignore`，不入库）。
