# ExifTool for Dopame OS

ExifTool 13.65 的照片元数据工具，迁移到 Dopame OS Linux x86_64。Star Hunter 千星项目
迁移挑战赛 C 档作品。应用 ID `exiftool`，包名 `app-exiftool-lora-sys`。

## 原项目

- 项目：ExifTool
- 上游：https://github.com/exiftool/exiftool
- 版本：tag `13.65`，commit `7326db194efdfa620d16994b3e33e536850490dc`
- 作者：Phil Harvey
- 许可证：Perl Artistic License 或 GNU GPL；本交付按 GPLv3 分发。GPLv3 文本见根
  `LICENSE`，包内见 `web/licenses/exiftool-LICENSE` 与 `web/runtime/exiftool/LICENSE`
- 上游源码未修改；没有 patches

## 改了什么

- 新增 Dopame OS 适配层：`index.html`、`src/frontend/`、`src/server.js`、
  `src/frontend/actions.js`。为什么：网页不能直接运行 ExifTool CLI，需要页面、Bun 后端和
  `acde:fs` 授权组成一个应用。
- 随包提供 Perl 5.42.2 与 ExifTool 13.65。为什么：Dopame OS 不保证系统 Perl/ExifTool；
  随包才能一次装好、离线运行。
- 文件访问只走 `acde:fs` 授权根。页面读取字节，后端在工作副本上运行 ExifTool，页面用
  `ifVersion` 写回；原始字节备份在应用数据目录。为什么：不绕过沙箱，保留原文件内容与其他
  标签，磁盘冲突时拒绝覆盖。
- 移除单文件选择与拖放入口。为什么：Dopame 的单文件句柄只读，无法写回原文件；改用
  Pictures place 或用户选择的文件夹。
- 新增 4 个交互功能：标签搜索、修改前后差异、撤销、GPS 地图。为什么：上游 CLI 没有这些
  交互；它们不替代核心功能。
- `.github/workflows/check.yml` 在 `acdev check` 前增加 `sh scripts/fetch-binaries.sh`
  （2 行）。为什么：`public/runtime` 不入库，CI 需要先取固定运行时。这是对官方工作流的
  修改，已披露。
- `scripts/guest-prepare.sh` 仍写死 `/home/tester/Pictures`；它只是测试辅助，不在交付包内。
  最终验收使用按 `xdg-user-dir` 定位的副本。

## 服务

- 随包带的：
  - Perl 5.42.2，SHA-256 `18d9dc642abbf94bfb9871ae4dbddd8477984557c627a9ffcf83c834935f681f`
  - ExifTool 13.65，SHA-256 `540b8f51ab3ac610742b19229cafc3e2bf264ad8b7b99333b0a3947b5e30f22a`
  - 版本记录：`web/runtime/VERSIONS.txt`
- 现场安装的：无。
- 通信方式：页面与 Bun 后端走同源 `/api/*`。构建 manifest 的 `backend.port` 是 3000，
  运行时把它映射为 `ACDE_APP_SOCKETS` 下的 AF_UNIX `3000.sock`；不需要选 TCP 端口。
  后端用 `perl` 子进程运行 ExifTool，通过 stdin/stdout 传文件字节。
- 数据库/缓存：无；修改前的原始字节备份写应用数据目录。

## 安装

1. 下载 Release 的 `app-exiftool-lora-sys-e77943a.zip`，或使用验收方从截止 main 重新打包的
   同一包目录。
2. 解压，得到直接包含 `package.json`、`web/`、`backend/` 的目录。
3. 把该目录放到 `~/.local/share/acde/packages/app-exiftool-lora-sys/`；目录名必须是
   `app-exiftool-lora-sys`。
4. 重启桌面会话。
5. 从系统应用入口打开 ExifTool。

不需要 `bun install`、不需要 `scripts/fetch-binaries.sh`、不需要 `acdev build`、不需要联网、
不需要改配置。下面的“开发”命令只用于改代码，不是安装步骤。

## 核心功能怎么验

1. **打开一张照片，按分组列出全部元数据**
   - 打开应用 → 「浏览图片文件夹」→ 选择 `alpha.jpg`。
   - 应看到预览、文件信息，以及按 EXIF / XMP / IPTC / GPS / MakerNotes 分组的标签；
     搜索框输入 `GPS` 只保留匹配标签，清空恢复。
   - 测试夹具 `alpha.jpg` 会带一条
     `Missing required JPEG ExifIFD tag 0xa002 ExifImageWidth` 警告；这是夹具本身的警告，
     不影响读取。

2. **修改拍摄时间并保存**
   - 选择 `alpha.jpg` → 「拍摄时间」输入 `2021-05-06 07:08:09`，时区偏移 `+08:00` →
     「保存时间」。
   - 应看到「拍摄时间已保存并校验。」；「本次修改」列出变化；重新读取为
     `2021:05:06 07:08:09+08:00`。
   - 最终 action 证据：`before 2001:02:03 04:05:06+00:00` →
     `after 2021:05:06 07:08:09+08:00`，`offsetStored:true`，`verified:true`。落盘回读
     alpha/beta 为 `2022:01:02 03:04:05`（这是最终验收批量写入后的值）。

3. **删除 GPS 信息**
   - 选择带 GPS 的照片（验收夹具 `gamma.jpg`）→ 「删除 GPS」→ 确认「删除」。
   - 应看到「已删除 5 个 GPS 标签，并校验无残留。」；GPS 分组消失；撤销可恢复。
   - 最终 action 证据：删除 5 个标签，`verified:true`。注意 `act-gps.json` 的输出不含
     文件名；目标文件见 Issue #280。

4. **批量处理一个目录里的照片**
   - 载入 Pictures place（或选择一个文件夹）→ 「批量操作」选「设置拍摄时间」或
     「删除 GPS」→ 填参数 → 「处理全部」。
   - 应看到逐项结果与「完成：成功 N 张，失败 0 张。」；失败的项不阻断其余项。
   - 最终 action 证据是 2 个文件、`succeeded:2 / total:2`；同轮 UI E2E 的批量结果是
     3 个元素。两者不是同一批数据，不能混写。

## 新功能

上游 ExifTool 是命令行工具，没有下面这些交互；这些是适配层新增的能力，不替代核心功能。

- **交互式标签搜索**：读取照片后，在「元数据」搜索框输入值（如 `GPS`），实时过滤分组标签
  并显示匹配计数；清空恢复全部。验证：输入 `GPS` → 只剩 GPS 相关标签；清空 → 恢复。
- **修改前后差异**：修改拍摄时间或删除 GPS 后，「本次修改」列出新增、变化、删除的标签。
  验证：改时间 → 看到 `DateTimeOriginal` 的 before/after；撤销 → 列表清空。
- **撤销**：每次写入前保留被编辑文件的原始字节；点击「撤销」恢复该文件，并重新读取确认。
  验证：改时间 → 撤销 → 状态「已恢复到上一版本。」；再读为原值。
- **GPS 地图查看**：有 GPS 时显示坐标与「在地图中查看」；点击后在系统浏览器打开
  OpenStreetMap。验证：选择带 GPS 的照片 → 点击 → 浏览器打开对应坐标。需要浏览器和网络；
  不需要密钥。

## 总管

### 总管能操作

界面用标准 ARIA 暴露操作语义，没有自定义 `acde:*` 语义：

- 照片列表：`#file-list` 是 `role="listbox"`；每张照片是 `role="option"`，可访问名称是
  文件名与大小，带 `aria-selected`；列表用 `aria-activedescendant` 指向当前项。
- 键盘：列表获得焦点后，`ArrowUp` / `ArrowDown` 切换，`Enter` / `Space` 选择。
- 状态：`#engine` 与 `#status` 是 `role="status" aria-live="polite"`；批量结果
  `#batch-results` 是 `aria-live="polite"`。
- 控件：按钮有可见文字（「浏览图片文件夹」「选择文件夹」「清空」「撤销」「保存时间」
  「删除 GPS」「处理全部」）；输入框有标签（「日期时间」「时区偏移」）；批量选择有
  「批量操作」。搜索框的 `aria-label` 是英文 `Search tags or values`，可见占位符是
  「搜索标签或值」。
- 确认框：原生 `<dialog>`，`aria-labelledby="confirm-title"`；按钮「删除」「取消」。

这些语义让总管可以按角色和名称操作；**没有单独录制总管 GUI 操作的 trace 或录像**，
验收时由主办方总管执行。

### 总管能调用

`acde.config.jsonc` 声明 4 个 action，`src/frontend/actions.js` 处理。`root` 省略时默认
`pictures`；`path` 必须是根内相对路径，不能以 `/` 开头、不能含 `..`。

| action | 作用 | 输入 | 输出 | annotations |
|---|---|---|---|---|
| `inspect_photo` | 读取一张照片的分组标签与警告 | `{root?, path}`，必填 `path` | `{file, tags, warnings}` | `readOnly`, `toolRisk:"readOnly"` |
| `set_capture_time` | 设置拍摄时间并校验 | `{root?, path, datetime}`，必填 `path`, `datetime` | `{before?, after, verified}` | `destructive:false`, `toolRisk:"risky"` |
| `remove_gps` | 删除全部 GPS 标签并校验 | `{root?, path}`，必填 `path` | `{removed?, verified}` | `destructive:true`, `toolRisk:"destructive"` |
| `batch_process` | 对一个目录或路径列表批量设置时间/删除 GPS | `{root?, operation, directory?, paths?, datetime?}`，必填 `operation` | `{total, succeeded, failed, results}` | `destructive:true`, `toolRisk:"destructive"`, `longRunning:true` |

`batch_process` 的 `operation` 是 `set_capture_time` 或 `remove_gps`；`directory:""` 表示
根目录本身；`paths` 用于显式文件列表。成功返回 `{ok:true, output}`，失败返回
`{error:{code, message}}`。

调用示例（路径相对于 `pictures`）：

```sh
acdev action exiftool inspect_photo '{"path":"alpha.jpg"}'
acdev action exiftool set_capture_time '{"path":"alpha.jpg","datetime":"2021:05:06 07:08:09+08:00"}'
acdev action exiftool remove_gps '{"path":"gamma.jpg"}'
acdev action exiftool batch_process '{"operation":"remove_gps","directory":""}'
```

在 Dopame OS 客户机上，最终验收使用 `--session vm` 形式：

```sh
acdev action exiftool remove_gps '{"path":"gamma.jpg"}' --session vm
acdev action exiftool batch_process '{"operation":"remove_gps","paths":["alpha.jpg","beta.jpg"]}' --session vm
```

`remove_gps` 与 `batch_process` 标记为 destructive，运行时会弹审批；允许后才写入。最终
验收记录的是 `operate-3`（remove_gps）与 `operate-4`（batch_process），见 Issue #280。
`acdev action` 的开发模式不弹审批，不能拿它冒充总管审批路径。

**未验证**：没有录制总管用自然语言选择 action 的 trace；4 个 action 本身已在客户机用
`--session vm` 跑通。

## 开发

```sh
bun install --frozen-lockfile
sh scripts/fetch-binaries.sh
bun test tests
bun test tests/engine.integration.test.js
acdev check --platform linux
acdev build
```

测试结果：`bun test tests` 35 pass / 0 fail / 77 expect；引擎集成 3 pass / 0 fail（真实
13.65）。桌面 E2E 用 `acdev test --vm` 在 acam-lab 的客户机跑 3 轮：smoke 6.36 / 2.28 /
2.35 s，core 18.62 / 14.85 / 15.65 s，视频轮 15.65 s。

CI（`.github/workflows/check.yml`）只运行 `sh scripts/fetch-binaries.sh`、
`acdev check --platform linux`、`acdev build`，上传 `.acde/` 为 artifact；**不运行
`bun test`，不运行 E2E**。测试和 E2E 是在 acam-lab 上单独执行的。

## 发布与证据

- Release：https://github.com/0x00-Migration/app-exiftool-lora-sys/releases/tag/v1.0.0
- 包：`app-exiftool-lora-sys-e77943a.zip`，34,095,414 字节，SHA-256
  `3bdd89a140f571c5e0a2937770c5a88de0f99961d1adef84219072ca0851708d`
- 证据包：`acceptance-evidence-e77943a.zip`，21,246,507 字节，SHA-256
  `2d63715207febb6d2c4bf27596f42983e71f90da10a5e1d7af11d0e54aad5f8d`
- `.sha256` sidecar：`app-exiftool-lora-sys-e77943a.zip.sha256`，内容与上面的包 SHA 一致
- main CI：run `47734683621`，success；artifact `16023575902`，digest `sha256:3bdd89a…`；
  artifact 30 天后到期（2027-01-06），Release 资产长期保留
- 最终验收记录：`0x00-Migration/enroll` Issue #280
- 文件清单：2161 个文件；证据包内 `manifest-check.txt` 为 `ok=2161 bad=0`

**关于哈希**：Release 的包是 main run `47734683621` 的 artifact。同一提交的 tag run
`47746163046` 也构建成功，artifact `16026709981` 的 digest 是 `sha256:e049319c…`，大小
同样是 34,095,414 字节。两次 zip 的字节不同，但文件清单一致；不要声称 zip 字节级可复现。
验收方按截止时的 main 重新打包，也会得到不同的 zip SHA；**2161 文件清单才是内容身份**。

**关于候选文档**：`docs/status.md` 和 `docs/evidence/candidate-cd51a3d/README.md` 记录的是
合并前候选 `cd51a3d`；最终对象是 `e77943a` / Release v1.0.0 / Issue #280。候选文档里的
3/3、operate-4/5 是候选数据，不是最终数据。

## 已知限制与未验证

- 只在 Dopame OS Linux x86_64 验证；其他平台未验证。
- Dopame 的单文件选择句柄只读，应用不提供单文件编辑或拖放；请用 Pictures place 或选择
  一个文件夹。
- 文件夹选择器的系统门户无法在自动化里预先应答；该项自动化 UNVERIFIED，手工 PASS。E2E
  使用无需门户的 Pictures place。
- 应用没有设置项；「数据不丢」没有设置可改。照片修改直接写回授权文件夹，重启后仍在；
  官方要求的“改一项设置再重开比对”没有执行，标为 UNVERIFIED。
- 三轮 E2E 每轮开始前重建夹具；官方“第二遍用第一遍留下的数据”没有单独执行，标为
  UNVERIFIED。
- 总管 +10（GUI 操作）与 +15（自然语言调用）没有单独录像；语义与 action 已实现，验收时
  由主办方总管执行。
- `alpha.jpg` 的 `Missing required JPEG ExifIFD tag 0xa002 ExifImageWidth` 是测试夹具
  警告，不是应用错误。
- GPS 地图需要浏览器和网络；核心功能不需要网络。
- `scripts/guest-prepare.sh` 写死 `/home/tester/Pictures`；它不在交付包内，最终验收用按
  `xdg-user-dir` 定位的副本。
- `acdev check` 会提示 `package.json` 固定 SDK tarball 而当前使用项目内 `.acde-sdk`；
  只是警告，构建与运行不受影响，未执行 `acdev sdk update`。
- 包内 `package.json` 的 `version` 是 `0.0.0`，没有 `license` 字段；Release/tag 是
  `v1.0.0`。这是构建模板的现状，本次 docs-only 更新没有改变包。
- 包内只有 ExifTool 的 GPLv3 文本；适配层 MIT 文本、Perl 许可证文本、两个 CPAN 模块声明、
  Perl 源码提供方式不在包内。详见 `THIRD_PARTY_NOTICES.md` 的“包内缺口”。
- PR #10 的截图/录像在 90 天临时 CDN 上；长期证据以 Release 的证据包和 Issue #280 为准。
- CI artifact 30 天后到期；Release 资产长期保留。
- 验收方按截止 main 重新打包，zip SHA 会与 Release 不同；以 2161 文件 manifest 比对内容。

## 许可证

- 上游 ExifTool 13.65：Phil Harvey，Artistic License 或 GPLv3；本交付按 GPLv3 分发，
  根 `LICENSE` 是 GPLv3 文本，包内 `web/licenses/exiftool-LICENSE` 与
  `web/runtime/exiftool/LICENSE` 是同一文本。
- 适配层：MIT；见 `LICENSE-MIT`。如果审核方把适配层视为 ExifTool 的衍生作品，它也按
  GPLv3/Artistic 提供。
- 随包 Perl 5.42.2：Artistic 或 GPLv3；本交付按 GPLv3。对应源码：
  https://www.cpan.org/src/5.0/perl-5.42.2.tar.gz；包内是二进制，不含源码。
- 随包 `App::cpanminus` 1.7049 与 `App::ChangeShebang` 0.10：Perl 5 许可证。
- 完整来源、版本、SHA-256、许可证文本位置与包内缺口见 `THIRD_PARTY_NOTICES.md`。

## 交付状态

| 项 | 状态 | 说明 |
|---|---|---|
| 完整打包 | PASS | 2161 文件，随包运行时与引擎齐全 |
| 独立运行 | PASS | 干净 Dopame OS，重启桌面会话后从入口打开；无额外依赖/配置/命令 |
| 功能完整 | PASS | 4 条核心功能均有实现与证据 |
| 一次装好 | PASS（安装已实测） | 最终验收的干净安装与重启流程；本 README 按该步骤写 |
| 数据不丢 | UNVERIFIED | 应用无设置项；没有执行“改设置→退出→重开→比对”；照片数据在授权文件夹 |
| 跑得稳 | UNVERIFIED（3 轮 PASS） | 3 轮独立 E2E 全 PASS；官方“两遍同数据”未单独执行 |
| README 说实话 | PASS | 安装、使用、上游差异、已知问题、未验证项均已写明 |
| 总管能操作（+10） | UNVERIFIED | ARIA 语义已实现；无总管 GUI trace |
| 总管能调用（+15） | PARTIAL | 4 个 action 已跑通并有审批记录；无自然语言 trace |
| 新功能（+5×4） | PASS（实现与 E2E） | 搜索、diff、撤销、GPS 地图；README 已给验证步骤 |
| 许可证 | PARTIAL | 无未知许可证；包内文本/源码提供有缺口，见 notices |

`v1.0.0` tag 和 Release 固定在 `e77943a`。本次 README/文档是截止前的 docs-only 补充；
不改代码、不改包内容、不改 tag/Release。验收按截止时 main 重新打包。
