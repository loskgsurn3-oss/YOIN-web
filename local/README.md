# WeRead · Windows 本机预览

本机预览仅供本人在可信电脑使用。先核对微信读书官方 API 协议是否允许你的本地使用方式。此试验使用官方 Skill 1.0.6 文档的网关请求格式，独立 Node 客户端未获腾讯单独认证。默认不发布书架。主动开启 Phone sync 后，仅发布加密的已确认书目与进度至本人 Supabase，不提供公网转发。不要开放端口、转发地址或共享 Windows 账号。

1. 下载分支 ZIP 并全部解压。保持目录结构。需 Node 24+ 和已安装的腾讯 weread-skills 1.0.6。
2. 在 Supabase → Authentication → Users 找到自己用于 YOIN 登录的用户 UID。不要使用项目 ID 或服务端密钥。
3. 若旧服务仍在运行，先按 Ctrl+C。双击解压后根目录的 Start YOIN.cmd。首次在弹窗填写 UID 与微信读书 API Key，点击 Open YOIN。勾选 Remember on this Windows account 后，两项内容会通过 Windows DPAPI 加密后保存至 %LOCALAPPDATA%\YOIN\weread.dpapi。未勾选时仅本次使用。保存前只检查格式，未验证官方授权。Windows 当前用户下的其他进程也有能力解密，请仅在私人账户使用。不要将凭据放进脚本。无需改系统脚本策略。若组织限制运行，请联系管理员。
4. 服务在 127.0.0.1:18736 监听成功后自动打开默认浏览器的 Reading Room。如没有自动打开，可在看到启动成功提示后访问 http://127.0.0.1:18736/#archive/books 。保持终端开启。Settings 登录自己的 YOIN 账号，如需关联原档案请先下载云端档案。不要在预览版编辑主档案。主档案上传和 Discover 自动生成已在本机预览禁用。网页会话使用 sessionStorage，正式站点不受影响。
5. Settings → Integrations → Connect locally。服务通过固定项目 Auth 验证当前用户与启动时输入的 UID。只选用本人对应的微信读书账号。请始终使用同一账号的密钥，切换微信读书账号前先 Disconnect。首次连接及北京时间每日首次加载时同步，手动间隔 15 分钟，每批最多更新五本详情，按阅读更新时间优先，逐个请求。暂停或断开前等待同步结束。失败保留上一完整快照。
6. Reading Room → WeRead Shelf. → 点击封面 确认关联或独立导入。未确认不写档案。时间优先 readingTime，缺失或零时回退 recordReadingTime，不相加。不读取私人笔记接口。新进度、选择和书目以未加密 JSON 存在 Windows 用户目录 .yoin-weread 下。Disconnect 清除当前快照和选择，仅留账号与限频时间。关闭所有预览窗口后在 PowerShell 按 Ctrl+C 结束服务释放密钥。断开不会撤销官方密钥。

手机、其他电脑及 GitHub Pages 不直接连接此服务。可选择启用加密阅读副本，未启用主档案上传、后台计划任务或自动启动。实测前建议先用少量书核对章节、时长和完成日期。

封面独立于阅读进度。每次同步使用可用的官方书架封面，待导入列表与确认窗口也会展示缩略图。已确认新增的本机书目若缺图或加载失败，连接开启时可单独调用同一 bookId 的 /book/info，每 15 分钟最多补查 5 本，同一本在该时段最多请求一次。仅保留允许的 HTTPS 图片地址，不代理图片。源站无可用图片时仍会显示占位图。更新本机程序无需断开连接或重新导入。
展开待导入列表时也会在同一限额内尝试补查缺失或加载失败的缩略图，已导入书目优先。忽略的条目不参与。

## 更换或清除凭据

先停止本机服务，再双击根目录 Forget YOIN Key.cmd 并确认。该操作只删除 DPAPI 凭据文件，不删除 .yoin-weread 书架缓存。再次启动可以重新填写。Disconnect 会清除书架关联，不能替代清除密钥。撤销密钥请在微信读书官方页面进行。切换不同微信读书账号时不要复用原有书架关联。

桌面启动不会持久保存 Supabase 登录密码或会话。新浏览器会话仍需登录。主档案修改只在当前标签页有效。仍保留 local/start.ps1 的临时输入方式。

## 没有看到弹窗时

关掉卡住的旧启动窗口。双击 Start YOIN Console.cmd 可直接在终端完成首次设置，无需运行 .ps1 或更改系统执行策略。依次输入本人 UID、微信读书密钥（隐藏输入），在 Remember 提示处输入 Y 保存，直接回车仅使用一次。与 Start YOIN.cmd 共用当前 Windows 账户的 DPAPI 凭据。弹窗入口等待上限为 3 分钟。两种入口只需运行一个。

## 重新打开网页

启动后可关闭网页，保留启动窗口。再次双击 Start YOIN.cmd 会检查本机服务并请求默认浏览器重新打开 Reading Room。如果关闭了启动窗口，再次双击会重新启动服务。使用新版前请先停掉旧版。若浏览器未打开，可在服务显示 YOIN ready 后手动访问 http://127.0.0.1:18736/#archive/books 。

## Phone sync

使用同一私人电脑、同一浏览器普通窗口与同一 YOIN 账号。Settings → Integrations → Phone sync → Enable phone sync，阅读提示后确认。在手机的正式网站或常用 PWA 中登录同一账号，Settings → Integrations → Pair with computer，输入电脑显示的配对码。不要将配对码、密钥或含有它们的截图发给别人。手机无需微信读书密钥。详见 [同步说明](../WEREAD.md)。
