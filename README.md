# ExifTool for Dopame OS

ExifTool 的照片元数据工具，迁移到 Dopame OS Linux x86_64，作为 Star Hunter 千星项目
迁移挑战赛的 C 档参赛作品。

应用直接调用随包提供的 Perl 运行时与上游 ExifTool 13.65 引擎，读取和修改照片元数据，
不重写任何解析逻辑。

## 功能

- 读取分组元数据（EXIF / XMP / IPTC / GPS / MakerNotes 等），可搜索。
- 修改照片拍摄时间（EXIF DateTimeOriginal），支持时区偏移。
- 删除照片的 GPS 定位信息。
- 批量处理目录或选定照片，显示逐项结果。
- 所有修改都会在保存后用 ExifTool 重新读取校验；原始文件内容与其他元数据保持完整。

在上述核心功能之外，应用新增了四项上游命令行没有的交互能力（见
`docs/migration-audit.md` 第 9 节）：

- 交互式标签搜索：对已读取的分组标签和值实时过滤，并显示匹配计数。
- 修改前后差异：列出本次修改新增、变化、删除的标签。
- 撤销：恢复本次修改前的字节，写入后重新读取确认。
- GPS 地图查看：把坐标换算为十进制，点击后在地图中打开拍摄地点。

## 总管调用

`acde.config.jsonc` 声明四个功能，由 `src/frontend/actions.js` 处理，走与窗口相同的
后端接口和 `acde:fs` 授权：

| 功能 | 作用 |
|---|---|
| `inspect_photo` | 读取一张照片的分组标签与警告 |
| `set_capture_time` | 设置一张照片的拍摄时间并校验 |
| `remove_gps` | 删除一张照片的全部 GPS 标签并校验 |
| `batch_process` | 对一个目录或路径列表批量设置时间或删除 GPS |

## 架构

- 前端：`index.html` + `src/frontend/`，通过 `acde:fs` 能力读取图片 place（`pictures`）或
  用户选择的文件夹，并写回授权根内的相对路径。
- 后端：`src/server.js` + `src/backend/`（Bun），运行随包 `public/runtime/` 中的 Perl + ExifTool。
- 文件访问全部经由页面授权：后端只处理页面传入的字节，写回由页面带版本校验完成，不绕过沙箱。
  普通应用看不到绝对路径；Dopame 的单文件选择句柄为只读，因此应用只支持图片 place 与
  用户选择的文件夹，不提供单文件编辑。

## 开发

```bash
bun install --frozen-lockfile
sh scripts/fetch-binaries.sh
bun test tests
acdev check --platform linux
acdev build
```

运行依赖版本与校验记录见 `THIRD_PARTY_NOTICES.md` 与 `scripts/fetch-binaries.sh`。

## 许可证

本项目代码见 `LICENSE`。随包分发的 ExifTool 与 Perl 运行时的来源、版本与许可证见
`THIRD_PARTY_NOTICES.md`。
