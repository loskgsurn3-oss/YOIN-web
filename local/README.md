# WeRead · Windows 本机预览

本机预览仅供本人在可信电脑使用。先核对微信读书官方 API 协议是否允许你的本地使用方式。此试验使用官方 Skill 1.0.6 文档的网关请求格式，独立 Node 客户端未获腾讯单独认证。不会上传微信读书数据至 Supabase，不提供公网转发。不要开放端口、转发地址或共享 Windows 账号。

1. 下载分支 ZIP 并全部解压。保持目录结构。需 Node 24+ 和已安装的腾讯 weread-skills 1.0.6。
2. 在 Supabase → Authentication → Users 找到自己用于 YOIN 登录的用户 UID。不要使用项目 ID 或服务端密钥。
3. 在解压目录打开 PowerShell，执行 `Get-Content -Raw .\local\start.ps1` 可检查启动脚本。执行 `.\local\start.ps1`，按提示输入 UID 和微信读书 API Key。若 Windows 安全策略阻止运行，请先停止，无需调整系统策略。密钥仅经本地标准输入进入进程内存。若端口被占用或启动失败，不要打开地址。
4. 在服务成功启动后用独立隐私窗口访问 http://127.0.0.1:18736/ 。Settings 登录自己的 YOIN 账号，如需关联原档案请先下载云端档案。不要在预览版编辑主档案。主档案上传和 Discover 自动生成已在本机预览禁用。网页会话使用 sessionStorage，正式站点不受影响。
5. Settings → Integrations → Connect locally。服务通过固定项目 Auth 验证当前用户与启动时输入的 UID。只选用本人对应的微信读书账号。每次启动须输入同一账号的密钥，切换微信读书账号前先 Disconnect。首次连接及北京时间每日首次加载时同步，手动间隔 15 分钟，每批最多更新五本详情，按阅读更新时间优先，逐个请求。暂停或断开前等待同步结束。失败保留上一完整快照。
6. Reading Room → Pending imports 确认关联或独立导入。未确认不写档案。时间优先 readingTime，缺失或零时回退 recordReadingTime，不相加。不读取私人笔记接口。新进度、选择和书目以未加密 JSON 存在 Windows 用户目录 .yoin-weread 下。Disconnect 清除当前快照和选择，仅留账号与限频时间。关闭所有预览窗口后在 PowerShell 按 Ctrl+C 结束服务释放密钥。断开不会撤销官方密钥。

手机、其他电脑及 GitHub Pages 不连接此服务。未启用云端同步、后台计划任务或自动启动。实测前建议先用少量书核对章节、时长和完成日期。
