# AGENTS.md

## 1. 项目目标

本项目参加 Star Hunter 千星项目迁移挑战赛。

- 迁移项目：ExifTool
- 应用 ID：`exiftool`
- 目标平台：Dopame OS Linux x86_64
- 项目档位：C
- 目标：完成官方核心功能、全部加分项与正式交付，争取该档位满分

唯一目标是完成比赛交付。不把本项目扩展为商业产品或通用照片管理平台。

## 2. 权威资料

开发前必须阅读与当前任务相关的官方资料：

- 赛事规则：https://0x00.community/zh-CN/events/star-hunter/
- 选手指南：https://0x00.community/zh-CN/events/star-hunter/guide/
- 项目清单：https://0x00.community/zh-CN/events/star-hunter/projects/
- GitHub 清单：https://github.com/0x00-Migration/enroll/blob/main/PROJECTS.md
- Dopame 开发文档：https://docs.dopame.ai/zh/
- 上游仓库：https://github.com/exiftool/exiftool
- 上游官网：https://exiftool.org/

官方网页不可访问时用其他官方渠道核实，并记录无法访问的具体原因。不得根据旧项目经验猜测最新规则。

## 3. 上游与版本

- 上游固定为官方 Tag `13.65`（commit `7326db194efdfa620d16994b3e33e536850490dc`）。
- `scripts/fetch-binaries.sh` 按固定版本与 SHA-256 获取 ExifTool CLI 与 Perl 运行时，产物目录 `public/runtime/`。若仓库存在 `upstream/exiftool` 子模块则优先从子模块复制，否则下载 Tag 归档。
- 采用“官方 Tag 归档 + SHA-256 固定”而非 Git 子模块作为主路径：受限网络下子模块克隆不可靠，归档校验提供同等的版本固定与完整性保证，且构建可重复。
- 不修改上游源码；如平台兼容确需修改，补丁单独维护并说明原因与影响。
- 不重写 ExifTool 的 EXIF/GPS/XMP 解析引擎。

## 4. 运行架构

- 页面（`index.html` + `src/frontend/`）负责文件选择、预览、编辑入口与结果展示。
- 页面通过 `acde:fs` 能力访问用户授权的文件，这是唯一的文件读写通道。
- 普通应用看不到绝对路径：文件以根 id（`pictures` place、`private`、用户选择的文件夹 `lent`）
  加根内相对路径标识；单文件选择句柄在 Dopame 内只读，不提供单文件编辑入口。
- Bun 后端（`src/server.js` + `src/backend/`）运行随包 Perl + ExifTool 引擎，只处理页面传入的字节，不直接访问用户文件。
- 一次修改的完整链路：页面读取原文件字节 → 后端在工作副本上运行 ExifTool → 后端重新读取并校验 → 页面用带版本校验的写入写回原文件 → 页面再次读取并确认。
- 所有用户文件访问都受 `acde:fs` 的根目录授权与版本冲突检查约束，不绕过系统沙箱。

详见 `docs/migration-audit.md` 与 `docs/minimal-validation.md`。

## 5. 交付与验证流程

1. 第一阶段技术可行性验证（Perl 运行时打包、Dopame OS 客户机最小运行、文件读写权限）必须先于完整 UI。
2. 核心功能：读取分组元数据、修改拍摄时间、删除 GPS、批量处理。
3. 四项新增功能需先做上游差异审计，禁止把上游已有能力当作新增功能。
4. 四层测试：单元测试、真实引擎集成测试、主机 acdev 集成测试、Dopame OS 桌面 E2E。
5. 正式发布前必须在 acam-lab 的隔离 Dopame OS 客户机中完成三轮完整 E2E。
6. 所有结论以真实代码、真实执行和真实产物为依据；状态只用 PASS / FAIL / BLOCKED / UNVERIFIED。

## 6. 代码规则

- 简单优先；类型安全；注释解释原因而非行为。
- 不为旧代码保留兼容层；无用代码直接删除。
- 优先用现有依赖与成熟库；新增依赖前先核对文档与类型定义。
- 不 force push，不删除 main，不修改其他参赛项目，不擅自改官方工作流或创建 Release。

## 7. 常用命令

```bash
bun install --frozen-lockfile     # 安装开发依赖
sh scripts/fetch-binaries.sh      # 获取 Perl 与 ExifTool 运行依赖（校验 SHA-256）
bun test tests                    # 单元测试
acdev doctor                     # 环境检查
acdev check --platform linux     # 静态检查
acdev build                      # 构建应用包（.acde/）
acdev test --timeout 180000      # 主机集成测试
```

## 8. 证据与记录

- 每个阶段记录真实执行的命令与结果，保存于 `docs/`。
- 不伪造测试、证据或成功状态。
- 阶段报告包含：已完成工作、commit/Issue/PR、验证命令与结果、可复核证据、失败与阻塞、下一步、需要用户决定的事项。
