# 迁移与技术审计

记录时间：2026-12-06。审计对象：上游 ExifTool `13.65`（Tag `13.65`，
commit `7326db194efdfa620d16994b3e33e536850490dc`）。本文件基于阅读上游
`README`、`META.json`、`exiftool` 启动脚本、`lib/` 模块结构，以及在 acam-lab
（Ubuntu 24.04 x86_64）用随包 Perl 实际执行命令的结果。未在客户机实测的项会明确标注。

## 1. 上游基本事实

| 项 | 值 |
|---|---|
| 上游仓库 | https://github.com/exiftool/exiftool |
| 官网 | https://exiftool.org/ |
| 固定版本 | 13.65（生产版，2026-12-03） |
| 固定提交 | `7326db194efdfa620d16994b3e33e536850490dc` |
| 固定方式 | 官方 Tag `13.65` 归档 + SHA-256（`scripts/fetch-binaries.sh`；仓库若有 `upstream/exiftool` 子模块则优先） |
| 语言 | Perl 5（纯 Perl 为主，含少量核心 XS 依赖） |
| 许可证 | 与 Perl 相同：Perl Artistic License 或 GNU GPL（`README` 第 171 行起） |

不修改上游源码。当前迁移未发现需要平台兼容补丁的地方。

## 2. 运行时依赖审计

上游 `META.json` 的 `runtime.requires` 只有 `perl >= 5.004`。`runtime.recommends`
为可选模块，仅扩展部分格式能力，不是核心照片流程所必需：

- 可选（未随包提供）：Archive::Zip、Compress::Raw::Lzma、IO::Compress::Brotli、
  IO::Uncompress::Brotli、POSIX::strptime。
- 随包 Perl 已提供：Compress::Zlib、Digest::MD5、Digest::SHA、IO::Compress::RawDeflate、
  IO::Uncompress::RawInflate、Time::HiRes、Unicode::Normalize、Encode（均实测可用）。

ExifTool 自带 `lib/File/RandomAccess.pm` 与其全部 195 个 `lib/Image/ExifTool*` 模块，
通过 `exiftool` 脚本把自身 `lib/` 目录加入 `@INC` 加载，无需系统安装。

结论：核心照片格式（JPEG/TIFF/PNG/HEIC 及常见 RAW）不需要额外 CPAN 模块。

## 3. Perl 运行时打包决定

最大风险是“不依赖客户机预装 Perl”。方案与依据：

- 选用成熟、可重复构建的 relocatable Perl 发行版 `skaji/relocatable-perl`
  5.42.2（`perl-linux-amd64.tar.gz`）。该发行版把 `@INC` 计算为相对可执行文件，
  可整体移动后运行，无需系统 Perl。
- 该二进制实测只要求最高 `GLIBC_2.25` 符号（`objdump -T` 核实），可在 Ubuntu 18.04
  及更新的 glibc 系统上运行，兼容面广。
- 若客户机 glibc 低于 2.25（极少见），回退方案是改用同发行版的 musl 静态构建。
  该回退仅在客户机实测出现不兼容时启用。
- 归档按 SHA-256 固定，见 `scripts/fetch-binaries.sh` 与 `THIRD_PARTY_NOTICES.md`。

未采用“复制开发机整个 Perl 安装目录”的做法（不可重复、可能污染、可能失效）。

## 4. 参数与输出格式（实测）

- 读取：`exiftool -j -G1 -s -a <file>` 输出 JSON，键形如 `EXIF:Make`、`GPS:GPSLatitude`，
  前端按组前缀分组展示。以 `t/images/GPS.jpg` 实测，可得到完整 EXIF 组。
- 修改时间：`exiftool -overwrite_original -DateTimeOriginal="2021:05:04 10:20:30+08:00" <file>`
  写入成功，回读 `DateTimeOriginal` 为 `2021:05:04 10:20:30+08:00`，保留了时区偏移。
  同一文件的 `CreateDate`/`ModifyDate` 不因此改变（实测仍为原始值）。
- 删除 GPS：`exiftool -overwrite_original -GPS:all= <file>` 后，`GPSLatitude`/`GPSLongitude`
  为空，其余标签保留。
- 校验：`exiftool -validate -warning <file>`。上游测试图本身含少量 minor 警告，属图片自身属性。

## 5. 原始文件与工作副本

- 引擎不在用户原文件上原地执行，而是在应用数据目录的临时工作副本上运行 ExifTool。
- 修改流程：页面读取原字节 → 后端写工作副本并运行 ExifTool → 后端回读校验 →
  页面用带 `ifVersion` 的 `fs.writeFile` 写回授权根内的相对路径 → 页面再次读取确认。
- 普通应用看不到绝对路径，只能使用根目录 id 与根内相对路径。因此 `fs.locate()` 不用于本应用；
  action 以“根 id + 根内相对路径”定位文件，默认根为 `pictures`。
- 系统选择器返回的单文件句柄在 Dopame 客户机内只读（`createWritable()` 被拒绝），
  因此不作为写入通道，产品也不提供单文件入口；用户选择的文件夹会成为可写的 `lent` 根。
- 因此 ExifTool 的 `*_original` 备份只可能出现在丢弃的临时目录内；用户目录不留残渣。
  对用户原始照片，应用在写回前把原始字节另存到应用数据目录 `backups/` 作为保险副本。

## 6. 文件命名与 Unicode

- 实测中文、空格文件名（`中文 空格.jpg`）读取、改写、回读均正常。
- 后端把文件名用于临时文件时只取 basename 并清理分隔符，避免路径穿越。

## 7. 目标平台兼容性

- Perl 运行时与 ExifTool 为 x86_64 Linux 构建，动态链接 glibc（最高需 GLIBC_2.25）。
- 已在真实 Dopame OS 客户机（acdev 1.2.3）实测随包 Perl/ExifTool 启动与读写，
  结果见 `docs/minimal-validation.md` 第 5 节与 `docs/status.md`。

## 8. 上游已有能力（不得当作新增功能）

以下均为上游 13.65 已支持，应用只是调用，不算新增功能：

- 读取/写入/创建 EXIF、XMP、IPTC、GPS、MakerNotes 等元数据类型。
- 修改任意标签（含拍摄时间、GPS）。
- 批量按通配符/目录递归处理、`-csv`/`-json` 输出、`-validate` 校验。
- 时间与 GPS 的多种表示、时区偏移、坐标系转换。

四项新增功能将在 M4 前单独做差异审计，明确“上游没有、应用新增”的边界，
写入本文档的新增章节，不在此处预判。

## 9. 新增功能差异审计（M4）

本节只把“上游 ExifTool 13.65 没有、应用自己实现”的交互能力列为新增功能。
核心功能（分组读取、改拍摄时间、删 GPS、批量处理）不计入新增分。
审计依据：上游 `exiftool` 应用文档（https://exiftool.org/）列出的选项与
`lib/Image/ExifTool.pm` 的能力范围；ExifTool 是命令行程序，没有图形界面状态。

| 新增功能 | 上游是否已有 | 应用实现 | 差异说明 |
|---|---|---|---|
| 交互式标签搜索 | 否（仅有脚本级筛选） | `src/frontend/app.js` `renderMeta`，搜索框 `#search` | 上游 `-if`/`-p` 在命令行按文件筛选或格式化输出，不保留逐键输入的过滤状态；应用对已读取的分组标签和值做实时过滤，并显示匹配计数。 |
| 修改前后差异视图 | 否 | `src/frontend/diff.js`，`app.js` `commitEdit`/`renderChanges` | 上游没有“同一文件修改前后标签对比”的命令；`-validate` 报告标签一致性警告，不报告变化。应用对比两次读取结果，列出新增、修改、删除的标签。 |
| 撤销上一版本 | 部分相关但不相同 | `src/frontend/operations.js` `restoreBytes`，`app.js` `undoEdit` | 上游 `-restore_original` 依赖 ExifTool 写出的 `FILE_original` 备份；本应用用字节穿梭，用户目录不会留下 `_original` 文件，因此无法用该选项撤销。应用在会话内保留修改前字节，用带 `ifVersion` 的写入恢复，并在写入后重新读取确认。 |
| GPS 位置在地图中查看 | 否 | `src/backend/engine/exiftool.js` `readPosition`，`app.js` GPS 卡片链接 | 上游只输出坐标文本，不渲染地图、不访问网络。应用用 `-n` 取得十进制坐标，仅在用户点击时打开 OpenStreetMap；删除 GPS 前可先确认拍摄地点。 |

不列为新增功能的能力：

- 批量处理的进度、取消与逐项结果属于核心功能“批量处理一个目录”的界面组成，不单独计分。
- 分组展示、拍摄时间与时区偏移、GPS 删除、`-json`/`-csv`/`-validate` 等均为上游已有能力。

上述四项的界面行为已在 acam-lab 的隔离 Dopame OS 客户机（acdev 1.2.3、随包 ExifTool 13.65）
连续三轮桌面 E2E 中验证，见 `docs/status.md` 第 3.5 节。
