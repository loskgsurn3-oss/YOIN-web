# YOIN 图书检索

## 授权边界

[官方 Skill](https://github.com/Tencent/WeChatReading/blob/main/skills/SKILL.md) 1.0.6 使用同一身份密钥。[搜索](https://github.com/Tencent/WeChatReading/blob/main/skills/search.md) 与[图书详情](https://github.com/Tencent/WeChatReading/blob/main/skills/book.md) 是目录检索，书架和进度是私人数据。公开书目也需认证。scope 指搜索类别，不是另发的只读凭证。

[API 协议](https://weread.qq.com/policy?type=api_agreement) 3.1、3.2、3.3、5.1、5.5、6.2 涉及本人使用、配额、本地密钥、认可方式和数据处理。未确认自建云端目录代理获准。当前只在启动器以本人身份请求，真实授权适用性仍须核实。正式网页不向电脑转发请求。无 Cookie、图片代理、日志或后台预抓取。检索框原文会作为 context 送交微信读书，勿输入私人笔记或凭证。只在选择后请求对应版本。窗口限流为应用侧保护，并非官方承诺的配额。

## 隔离

启动器的 /weread-search 独立于 /weread-sync。仅接受登录本人请求，固定书城与图书详情两条路径。书目搜索不写阅读快照。手动保存为档案后，按普通书籍参与用户已启用的档案功能。没有自动导入或发送书架、划线、私人笔记。封面 URL 由浏览器直接访问，已知默认图和极小图被拒绝。不同译本作为独立候选。缺失图片允许经校验且没有已知版本冲突的 ISBN 补图，无法确认时保留手动上传。

正式网页保留原 book-search 服务。新 weread-search 函数草案默认关闭，客户端 hostedCatalog 也关闭。未调用、未部署、未配置密钥。若日后获准，需单独核定多实例配额、授权主体、密钥保存地、查询上下文及封面展示权限，验证登录与唯一账号限制后再逐步发布。禁止将个人凭证作为公众查询服务。

## 回归验证

运行 node --test tests/*.test.mjs。网页根目录在 127.0.0.1:8267 提供时运行 python tests/catalog-browser.py。测试中用模拟回包验证详情、来源和上传。实机复核请分别搜索少年来了、涅朵奇卡、玻璃球游戏、企鹅的忧郁、金阁寺、性别打结，核对作者、封面、出版社、ISBN 和链接。中文、外文版本分开记录，避免把外文命中计入中文版覆盖率。
