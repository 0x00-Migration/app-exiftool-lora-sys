# 第一阶段技术可行性验证记录

记录时间：2026-12-06。本文件只记录实际执行过的命令与结果。未执行的项明确标注
BLOCKED / UNVERIFIED，不写计划项。

## 1. 环境

| 项 | 值 |
|---|---|
| 验证主机（宿主侧） | `acam-lab`，Ubuntu 24.04.5 LTS, x86_64, kernel 6.17 |
| Perl 运行时 | relocatable-perl 5.42.2（`perl-linux-amd64.tar.gz`） |
| ExifTool | 13.65（Git Tag，commit `7326db1`） |
| 客户机 | acam-lab 上的 Dopame OS 隔离客户机（`~/.local/share/acdev/vm`） |

## 2. Perl 与 ExifTool 独立运行（宿主侧，已完成）

在 `~/exiftool-spike` 解包随包 Perl 与 ExifTool，不依赖系统 Perl 与系统 ExifTool。

```sh
./perl/bin/perl -v
# This is perl 5, version 42, subversion 2 (v5.42.2)
./perl/bin/perl exiftool-13.65/exiftool -ver
# 13.65
```

动态库兼容性：

```sh
objdump -T perl/bin/perl | grep -o 'GLIBC_[0-9.]*' | sort -V | tail -1
# GLIBC_2.25
ldd perl/bin/perl
# libc.so.6, libm.so.6, libdl.so.2, libpthread.so.0, /lib64/ld-linux-x86-64.so.2
```

结论：该 Perl 只要求最高 `GLIBC_2.25`，兼容面广。客户机实测结果见第 5 节。

## 3. 核心引擎行为（宿主侧，已完成，使用上游测试图）

测试图来自上游 `t/images/`（`GPS.jpg`、`ExifTool.jpg`），真实执行而非模拟。

- 读取分组元数据：`exiftool -j -G1 -s -a GPS.jpg` 输出含 `EXIF:Make`、`EXIF:FNumber`、
  `GPS:GPSLatitude` 等键。
- 修改拍摄时间：
  ```sh
  exiftool -overwrite_original -DateTimeOriginal="2021:05:04 10:20:30+08:00" "中文 空格.jpg"
  # exit=0；回读 DateTimeOriginal = 2021:05:04 10:20:30+08:00
  # CreateDate/ModifyDate 保持原值
  ```
- 删除 GPS：
  ```sh
  exiftool -overwrite_original -GPS:all= gps.jpg
  # exit=0；回读 GPSLatitude/GPSLongitude 为空，其余标签保留
  ```
- Unicode/空格文件名（`中文 空格.jpg`）读取、改写、回读正常。
- `-validate -warning`：上游测试图本身含少量 minor 警告（如图片自身的 ExifIFD:FileSource），
  属图片原有属性，非工具错误。

## 4. 可选 Perl 模块（宿主侧，已完成）

随包 Perl 实测可用：Compress::Zlib、Digest::MD5、Digest::SHA、IO::Compress::RawDeflate、
IO::Uncompress::RawInflate、Time::HiRes、Unicode::Normalize、Encode。
未提供（上游仅为 recommends）：Archive::Zip、Compress::Raw::Lzma、Brotli 系列、POSIX::strptime。
核心照片格式不需要这些模块。

## 5. Dopame OS 客户机验证（已完成）

环境：acam-lab 上的 Dopame OS Linux x86_64 隔离客户机，acdev 1.2.3（contract level 1），
客户机内 acdevd 0.5.0，KVM 加速，桌面用户 `tester`。

1. 随包运行时在客户机内运行：安装包 `/home/tester/exiftool-pkg` 内的
   `web/runtime/perl/bin/perl` + `web/runtime/exiftool/exiftool` 由后端调用，
   `inspect_photo` 返回 `ExifToolVersion` 与真实标签；`guest-verify.sh` 用同一运行时直接读取
   照片，输出 `DateTimeOriginal`、`OffsetTimeOriginal`、`GPSLatitude`、`GPSLongitude`。
   状态 PASS。
2. 文件读写：窗口内通过 `acde:fs` 的 `pictures` place 读取 Pictures 目录、写入并回读三张
   测试照片；三轮桌面 E2E 全部通过，磁盘回读与 UI 结果一致（见 `docs/status.md`）。
   状态 PASS。
3. 客户机观察到的根：`pictures`（图片 place）、`private`（应用数据）、`lent`（用户选择的
   文件夹，可写）。普通应用看不到绝对路径，`fs.locate()` 仅系统应用可用。

## 6. 文件访问架构结论（客户机确认）

设计的文件通道只经 `acde:fs`：页面读取授权文件字节 → 后端在临时工作副本上运行 ExifTool →
页面用带 `ifVersion` 的写入写回 → 页面再次读取确认。客户机实测确认该链路可用，不需要
“后端直接读写用户路径”的增强路径。单文件选择器返回的句柄在客户机内为只读
（`createWritable` 被拒绝），因此产品只支持图片 place 与用户选择的文件夹；该限制已从产品中移除
单文件入口，而不是绕过授权。
