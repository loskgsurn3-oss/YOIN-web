# YOIN · Discover

## 上线边界

GitHub Pages 发布前端后，无需 API 即可根据本机档案查看 Cultural DNA。无档案时显示引导，线索不足时少列关键词。首页只显示已启用且有本周正式周刊的预览。没有样例周刊或前端密钥。云端功能需要以下独立部署，**请先确认迁移范围、外部数据处理及费用**。本次不运行生产 SQL、不部署函数、不设定时任务、不调用付费模型。

## 文件与数据流

- [完整 SQL](supabase/discovery.sql) 在单个事务中新建用户设置与画像、不可覆盖的周刊、可撤销的反馈三张表及一个服务端 RPC。启用 RLS，撤销匿名与登录角色的表访问和 RPC 执行权限。原表 yoin_entries 不变。
- [Edge Function](supabase/functions/discovery/index.ts) 通过 Supabase Auth 的 GET /auth/v1/user 验证每次 POST 的 Bearer。用户 ID 仅取验证结果。以用户 JWT 读取 yoin_entries 中本人 archive-v1 的 data.entries 和 updated_at。服务角色仅用于调用固定的发现功能 RPC。浏览器只发送操作及必要参数，不向函数提交档案副本、用户 ID 或生成结果。
- [画像](supabase/functions/discovery/core.js) 用已完成、愿望、个人评分加权，依据作品、类别、创作者、年代、地区、语言、类型和标签提取线索。跨媒介连接要求有共同证据。负向反馈影响探索方向与候选。手动更新每 10 分钟一次，无模型费用。打开页面时按本地档案重新计算，云端生成和手动更新时保存版本化画像。其他设备登录、重新进入前台或刷新后拉取，版本不同时按本机档案重算。
- [生成](supabase/functions/discovery/ai.js) 将画像、最近 30 条作品的白名单字段、最近 25 条反馈的类别、选择与创作者、最近 24 个推荐原名用于候选提议。仅另行授权后发送每条 notes 前 160 个字符。不发送封面文件、其他笔记字段或账号信息。私人标签、标题仍可能包含敏感信息。请求设置 store 为 false，供应商的安全日志保留仍受其政策约束。撤销授权不能收回已发送的请求。
- [核验](supabase/functions/discovery/catalog.js) 仅向目录查询候选作品信息。首版书籍限 Open Library 英文原著，电影由 TMDB 原名、导演和年份核对，音乐限 Apple 美国目录专辑。标题相同时只显示一次。检查来源、封面响应、档案和全部历史周刊。标题别名不完整可能漏掉异译，保守匹配可能排除同名作品。三类均核实后才请求主题、中文介绍和理由。文案经格式检查，仍可能有模型误读。核验失败保留上一期。
- [前端](discovery.js) 按周一日期关联每期及反馈。Wishlist 预填现有表单，用户保存后按原流程同步。反馈不改变评分。关闭推荐同时撤销笔记授权，保留已发行内容。清除操作删除该账号的推荐、反馈与云端画像，关闭生成，保留原档案、Wishlist、限流信息及编号计数。本地仍能从原档案计算画像。

## 确认后的部署顺序

1. 在 Supabase Dashboard 核对项目 qfdbfkrfssckzpccitlp 及现有 yoin_entries 的 user_id、id、data、updated_at 和按用户隔离的读取权限。先备份。在测试项目演练后，使用 SQL Editor 执行上方完整 SQL 一次。无需 db push。
2. Edge Functions → Secrets 设置下表参数。密钥只填后台，勿提交仓库、聊天、前端或 localStorage。先保持总开关关闭。

|环境变量|值或用途|
|---|---|
|SUPABASE_URL、SUPABASE_ANON_KEY、SUPABASE_SERVICE_ROLE_KEY|托管函数运行时内置，确认可用|
|YOIN_AI_ENABLED|默认关闭，仅 true 开启生成|
|YOIN_AI_USER_IDS|从 Authentication → Users 复制允许使用模型的用户 UUID，多个用英文逗号分隔，缺省无人可生成|
|YOIN_ORIGIN|默认 https://loskgsurn3-oss.github.io ，不带末尾斜杠及仓库路径|
|OPENAI_API_KEY|独立 API 项目的服务端密钥，配置预算提醒及速率限制|
|YOIN_MODEL|可选，默认 gpt-4.1-mini，需支持结构化输出|
|TMDB_READ_TOKEN|TMDB API Read Access Token，不含 Bearer 前缀|
|YOIN_CONTACT|Open Library 请求标识所用的公开联系邮箱|

3. 在仓库根目录使用 Supabase CLI。函数自行向 Auth 验证令牌，关闭网关的旧 JWT 校验不等于允许匿名读取。

```sh
supabase login
supabase functions deploy discovery --project-ref qfdbfkrfssckzpccitlp --no-verify-jwt
```

4. 先验证无令牌 POST 返回 401。使用两个独立测试账号验证空历史、设置隔离和手动画像，开关关闭时生成应返回 offline。核对 [TMDB 署名与标识](https://developer.themoviedb.org/docs/faq)、Apple 宣传素材与 Open Library 使用条款，按授权补充适用标识后再开放。This product uses the TMDB API but is not endorsed or certified by TMDB.
5. **获得费用确认后** 将 YOIN_AI_ENABLED 设为 true。白名单用户登录、同步，在 Settings → Discovery 启用推荐，按需单独授权笔记。前往 Discover 点 Generate first edition。两台设备同时打开应只产生同一编号。测试反馈、撤销、关闭和跨周。停用所有新生成时将总开关改回 false，无需删除表或档案。

## 周期与成本

使用 Asia/Shanghai 周一 00:00 为界。首次手动生成成功后按新周首次访问触发，页面保持可见时每分钟检查周界。无人访问的周不补发，无需 Cron。数据库行锁、3 分钟生成租约和用户与周一日期的联合主键防止并发重复刊发。失败后间隔 5 分钟重试，每账号上海自然日最多 3 次生成尝试。后续若要求无人访问也发刊，可另行审批专用定时处理函数，按 UTC 周日 16:00 调用，验证调度凭证，逐个处理已授权白名单用户并复用同一锁。当前公开函数不接受替他人生成的参数。

每期正常两次模型请求，每次最多输出 1800 tokens。仅作估算，若每百万输入和输出 tokens 分别为 0.40 和 1.60 美元，合计输入 8000、输出 2400，则每期约 0.007 美元，每用户每月约 0.031 美元。失败请求、重试、实际模型单价、托管及目录服务配额另计，不是费用上限。启用前查阅 [OpenAI 价格](https://openai.com/api/pricing/) 和各服务条款。

## 本地验证

Node 24 下执行 `node --test tests/discovery.test.mjs`，测试替换网络请求，不需要 API Key。运行 `deno check supabase/functions/discovery/index.ts` 检查函数。模拟结果无法代替真实 Supabase 多设备、模型质量和第三方目录可用性验收。
