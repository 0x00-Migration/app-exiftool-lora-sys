# 最终交付验收记录（e77943a / v1.0.0）

记录时间：2026-12-07。状态只用 PASS / FAIL / BLOCKED / UNVERIFIED。
本文件是最终证据的索引；原始文件在 Release `v1.0.0` 与 `0x00-Migration/enroll`
Issue #280，不在本仓库重复提交。

## 1. 交付对象

| 项 | 值 |
|---|---|
| 仓库 | `https://github.com/0x00-Migration/app-exiftool-lora-sys` |
| `main` 提交 | `e77943ae6744f35f4a0efdc0fb1903a0c6d26a02` |
| Tag | `v1.0.0`（指向同一提交） |
| PR | #10 |
| main CI run | `47734683621`，success |
| Artifact | id `16023575902`，名称 `package-e77943ae6744f35f4a0efdc0fb1903a0c6d26a02` |
| Artifact digest | `sha256:3bdd89a140f571c5e0a2937770c5a88de0f99961d1adef84219072ca0851708d` |
| Artifact 到期 | 2027-01-06T02:18:37Z（30 天） |

## 2. Release 资产

Release：https://github.com/0x00-Migration/app-exiftool-lora-sys/releases/tag/v1.0.0

| 资产 | 大小（字节） | SHA-256 |
|---|---|---|
| `app-exiftool-lora-sys-e77943a.zip` | 34,095,414 | `3bdd89a140f571c5e0a2937770c5a88de0f99961d1adef84219072ca0851708d` |
| `app-exiftool-lora-sys-e77943a.zip.sha256` | 100 | `61d83ba2504b1a4f3f8549148295e0c22f368ee552401e9374f712422a75440f` |
| `acceptance-evidence-e77943a.zip` | 21,246,507 | `2d63715207febb6d2c4bf27596f42983e71f90da10a5e1d7af11d0e54aad5f8d` |

包 SHA-256 与 GitHub Release 页面、`.sha256` sidecar 三者一致；下载后已复核。

**同一提交的 tag run** `47746163046` 也成功，artifact `16026709981` 的 digest 为
`sha256:e049319c4500b69b1ae729f98c56155a4e8c6c2772f31cabbc84dc3974a05df5`，大小同为
34,095,414 字节。zip 字节不同但文件清单一致；不要声称字节级可复现。

## 3. 包内容

- 2161 个文件；证据包内 `artifact-manifest.txt` 2161 行，`manifest-check.txt` 为
  `ok=2161 bad=0`。
- 包目录直接包含 `package.json`、`web/`、`backend/`；`web/runtime/` 内有 Perl 5.42.2
  与 ExifTool 13.65。
- `web/runtime/VERSIONS.txt` 记录两个 SHA-256；`web/licenses/exiftool-LICENSE` 与
  `web/runtime/exiftool/LICENSE` 均为 GPLv3 文本（`3972dc97…`）。
- 包内没有服务声明；构建 manifest 的 `backend.port` 是 3000，运行时映射为
  `ACDE_APP_SOCKETS` 下的 AF_UNIX `3000.sock`。

## 4. 干净客户机安装（Issue #280）

在 acam-lab 的隔离 Dopame OS Linux x86_64 客户机（overlay 磁盘）中：

1. 删除旧包目录，解压 main CI artifact，共 2161 个文件。
2. `sha256sum -c artifact-manifest.txt`：`ok=2161 bad=0`。
3. 随包 Perl 5.42.2 / ExifTool 13.65 可执行。
4. 重启桌面会话，从系统入口打开应用。

## 5. 三轮桌面 E2E（最终产物）

| 轮次 | smoke | core | 结果 |
|---|---|---|---|
| R1 | 6.36 s | 18.62 s | PASS |
| R2 | 2.28 s | 14.85 s | PASS |
| R3（录像轮） | 2.35 s | 15.65 s | PASS |

每轮开始前重建夹具 alpha/beta/gamma。录像为 APNG（`video.png`，53 帧）。这是普通 UI
E2E，不是总管 GUI 操作录像。

## 6. 总管 action（`--session vm`）

| action | 结果 | 关键输出 | 审批 |
|---|---|---|---|
| `inspect_photo` | PASS | `ok:true`；alpha.jpg；354 字节；分组标签；`0xa002` 警告 | 不需要 |
| `set_capture_time` | PASS | before `2001:02:03 04:05:06+00:00` → after `2021:05:06 07:08:09+08:00`；`offsetStored:true`；`verified:true` | 不需要 |
| `remove_gps` | PASS | 移除 5 个 GPS 标签；`verified:true` | `operate-3` |
| `batch_process` | PASS | `total:2 / succeeded:2 / failed:0`；进度 50% / 100% | `operate-4` |

审批编号只出现在 Issue #280 的正文，不在证据包的 action JSON 里；JSON 以 `pending`
开头，随后是输出。`acdev action` 的开发模式不弹审批，不能冒充总管审批路径。

## 7. 落盘回读

`readback.txt`：alpha/beta 的 `DateTimeOriginal` 为 `2022:01:02 03:04:05`；alpha 的
`OffsetTimeOriginal` 已清空；gamma 为 `2003:04:05 06:07:08`，无 GPS。该文件只打印
`DateTimeOriginal`，GPS/offset 的结论来自 action 输出与 ExifTool 回读命令。

## 8. 未验证 / 缺口

- 官方“数据不丢”：应用无设置项，未执行“改设置→退出→重开→比对”，UNVERIFIED。
- 官方“跑得稳”：三轮 E2E 每轮重建夹具，未执行“第二遍用第一遍的数据”，UNVERIFIED。
- 总管 +10（GUI 操作）与 +15（自然语言调用）：没有单独 trace / 录像，UNVERIFIED。
- 文件夹选择器自动化：UNVERIFIED（系统门户无法预先应答），手工 PASS。
- 包内许可证文本与 Perl 源码提供缺口：见 `THIRD_PARTY_NOTICES.md`。
- PR #10 的截图/录像在 90 天临时 CDN；长期证据以本 Release 与 Issue #280 为准。
- CI artifact 于 2027-01-06 到期；Release 资产长期保留。
