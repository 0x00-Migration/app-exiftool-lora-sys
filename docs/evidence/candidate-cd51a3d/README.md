# 候选产物验收记录（cd51a3d）

> **历史候选记录。** 本文件只覆盖合并前候选 `cd51a3d`。最终交付对象是 `main` 上的
> `e77943a` / tag `v1.0.0`；最终产物、三轮 E2E、action 审批与落盘回读记录在 Release
> `v1.0.0` 的 `acceptance-evidence-e77943a.zip`（SHA-256
> `2d63715207febb6d2c4bf27596f42983e71f90da10a5e1d7af11d0e54aad5f8d`）与
> `0x00-Migration/enroll` Issue #280。候选与最终的批量结果（3/3 vs 2/2）和审批编号
> （`operate-4/5` vs `operate-3/4`）不同；不要把本文件的数字当作最终数据。

记录时间：2026-12-07。状态只用 PASS / FAIL / BLOCKED / UNVERIFIED。
本文件只记录实际执行的命令与看到的结果。所有时间均为客户机本地时间。

## 1. 候选产物

| 项 | 值 |
|---|---|
| 仓库 | `https://github.com/0x00-Migration/app-exiftool-lora-sys` |
| 分支 | `lora-sys/exiftool-dopame-migration` |
| 提交 | `cd51a3d`（Fix GPS, offset, and undo correctness） |
| GitHub Actions run | `47647193244` |
| Artifact | id `15986587938`，名称 `app-exiftool-lora-sys` |
| 归档大小 | 34,095,414 字节 |
| 归档 SHA-256 | `3bde8bb972c3e63b03ca5f0df7bc18df1a5ddbe94cc2abac10082566c0a50bc0` |
| 来源 | GitHub Actions Artifact，非本地构建 |

归档 SHA-256 与 GitHub 页面给出的 digest 一致，下载后在本机复核。

随包运行时（取自产物 `web/runtime/VERSIONS.txt`）：

```
perl        5.42.2  sha256=18d9dc642abbf94bfb9871ae4dbddd8477984557c627a9ffcf83c834935f681f
exiftool    13.65   sha256=540b8f51ab3ac610742b19229cafc3e2bf264ad8b7b99333b0a3947b5e30f22a
```

## 2. 干净客户机安装

客户机为 acam-lab 上的 Dopame OS Linux x86_64 隔离客户机（KVM，overlay 磁盘），
桌面用户 `tester`。本次系统为中文 locale：

| 目录 | 路径 |
|---|---|
| Pictures | `/home/tester/图片` |
| Desktop | `/home/tester/桌面` |
| 安装位置 | `/home/tester/exiftool-pkg` |
| 包链接 | `~/.local/share/acde/packages/app-exiftool-lora-sys` |

命令（在 acam-lab 上执行）：

```sh
acdev vm push /home/lora/work/accept/pkg /home/tester/exiftool-pkg
acdev vm push /home/lora/work/accept/artifact-manifest.txt /home/tester/artifact-manifest.txt
acdev vm run 'cd /home/tester/exiftool-pkg && sha256sum -c /home/tester/artifact-manifest.txt'
acdev vm run 'chown -R tester:tester /home/tester/exiftool-pkg /home/tester/artifact-manifest.txt'
acdev vm run 'su - tester -c "mkdir -p ~/.local/share/acde/packages && \
  ln -sfn /home/tester/exiftool-pkg ~/.local/share/acde/packages/app-exiftool-lora-sys && \
  ls -l ~/.local/share/acde/packages"'
```

结果：manifest 覆盖 2161 个文件，`sha256sum -c` 输出 `ok=2161 bad=0`。PASS。

说明：macOS 解压得到的 manifest 哈希（`5bd8c969…`）与 Linux 侧（`9861f635…`）
不同，原因是 macOS 大小写不敏感文件系统合并了 `Pod/` 与 `pod/` 目录。按大小写
不敏感比较，两侧文件集合与内容完全一致；客户机校验以 Linux 侧 manifest 为准。

## 3. 桌面 E2E

所有 E2E 均通过 `acdev test --vm` 在客户机桌面上运行，驱动已安装的产物。

### 3.1 冒烟

| 轮次 | 结果 | 耗时 |
|---|---|---|
| R1（trace） | PASS | 2.48s |
| R2 | PASS | 2.40s |
| R3 | PASS | 2.34s |

首轮冒烟曾 FAIL：`#file-list li` 为 0。原因是测试前置命令在非 Git 目录执行
`git log` 失败，夹具从未创建；不是产品失败。用 `/opt/acdev/guest-prepare.sh`
创建 3 张夹具后重跑，以上三轮均为 PASS。

### 3.2 核心流程

同一用例覆盖：载入目录、分组元数据、搜索、修改拍摄时间、删除 GPS、批量处理。

| 轮次 | 结果 | 耗时 |
|---|---|---|
| R1（trace，55 步） | PASS | 18.36s |
| R2 | PASS | 14.91s |
| R3 | PASS | 14.92s |
| 录像轮 | PASS | 15.42s |

录像轮生成 APNG 10,246,681 字节（1280×800，4 fps）。已转码为 H.264 MP4
用于 PR 展示。

夹具（`/opt/acdev/guest-prepare.sh`，按 `xdg-user-dir PICTURES` 定位）：

- `alpha.jpg`：DateTimeOriginal 2001:02:03 04:05:06，无 GPS
- `beta.jpg`：2002:03:04 05:06:07，无 GPS
- `gamma.jpg`：2003:04:05 06:07:08，GPS 37.8199N 122.4783W

客户机为中文 locale，Pictures 实际为 `/home/tester/图片`。仓库内
`scripts/guest-prepare.sh` 仍写死 `/home/tester/Pictures`；本次验收改用按
`xdg-user-dir` 定位的临时副本，未改动已冻结的候选产物。

## 4. 总管 action（`acdev action … --session vm`）

| action | 结果 | 关键输出 |
|---|---|---|
| `inspect_photo` | PASS | ok；引擎 13.65；30 个分组标签；`SourceFile: pictures/alpha.jpg`；警告 `Missing required JPEG ExifIFD tag 0xa002 ExifImageWidth` |
| `set_capture_time` | PASS | before `2001:02:03 04:05:06+00:00` → after `2021:05:06 07:08:09+08:00`；`offsetStored: true`；`verified: true` |
| `remove_gps` | PASS | 审批 `operate-4` 出现并经 `acdev act … click` 允许；移除 5 个 GPS 标签；`verified: true` |
| `batch_process` | PASS | 审批 `operate-5` 出现并允许；3/3 成功；进度 33% / 67% / 100% |

`remove_gps` 与 `batch_process` 在 `acde.config.jsonc` 中标记为
`destructive` / `toolRisk: destructive`，因此运行时要求逐次审批；审批通过后
才写入文件。

## 5. 落盘复核

在客户机内用随包 ExifTool 读取处理后的文件：

```sh
RT=/home/tester/exiftool-pkg/web/runtime
"$RT/perl/bin/perl" "$RT/exiftool/exiftool" -DateTimeOriginal -OffsetTimeOriginal -GPS:all \
  /home/tester/图片/alpha.jpg /home/tester/图片/beta.jpg /home/tester/图片/gamma.jpg
```

结果：

- alpha / beta / gamma 的 `DateTimeOriginal` 均为 `2022:01:02 03:04:05`
- alpha 的 `OffsetTimeOriginal` 已清空
- gamma 无任何 GPS 标签

与 UI 中的批量结果、修改 diff 和 action 返回值一致。PASS。

## 6. 修改披露

相对基线 `5199ca5`，本候选还包含 `.github/workflows/check.yml` 的 2 行改动，
在 `acdev check --platform linux` 之前增加：

```yaml
      - name: Fetch pinned runtime
        run: sh scripts/fetch-binaries.sh
```

原因：`acdev check` 需要 `public/runtime` 存在，而该目录不入库。该改动属于
官方工作流修改，需用户单独确认；未获确认前不合并。

## 7. 证据文件

| 文件 | 说明 |
|---|---|
| `core-r1/trace.txt` / `.html` | 55 步 E2E 轨迹 |
| `core-r1/trace/*.png` | 每步截图 |
| `video.apng` | 核心流程录像 |
| `smoke-r2-trace/` | 冒烟轨迹 |
| `smoke-failed-no-fixtures.png` | 首次冒烟因夹具缺失而失败 |

完整证据包大小 21,420,797 字节，SHA-256
`d33e0b667430acc7745a4efad729d2f23725c04340de8b764d157e30502cf496`。

## 8. 正式交付对象

正式交付以授权合并后的 `main` 固定提交为唯一验收对象，使用该提交的 GitHub
Actions Artifact 重新安装并执行三轮桌面 E2E。最终产物 ID、SHA-256、安装校验、
E2E 计时与 action 结果记录在 Release `v1.0.0` 与认领 Issue #280。
