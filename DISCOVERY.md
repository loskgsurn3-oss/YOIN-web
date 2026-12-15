# Discover · DeepSeek 部署手册

前端可独立运行。只有完成后端部署、加入白名单、启用总开关并由用户主动开启推荐后，才允许生成。无需定时任务。所有密钥只填入 Supabase，禁止写入仓库、网页、聊天或本地存储。

## 生产部署顺序

每步验证成功后再继续。项目标识为 `qfdbfkrfssckzpccitlp`。以下链接均指向此项目。

### 1 · 只读检查

打开 [SQL Editor](https://supabase.com/dashboard/project/qfdbfkrfssckzpccitlp/sql/new)，新建查询，复制 [discovery-preflight.sql](supabase/discovery-preflight.sql) 全文，点击 Run。只返回五个布尔值。不应有 false 或 null。此查询仅确认存在读取策略，仍需在 [Policies](https://supabase.com/dashboard/project/qfdbfkrfssckzpccitlp/auth/policies) 核实 yoin_entries 对登录用户的 SELECT 策略限制为本人 user_id，且没有其他宽松策略。若同名表或 RPC 已存在，请先比对版本，不要删除重建。

### 2 · 一次性建表

确认项目备份、档案表权限和预检结果后，在同一个 SQL Editor 新查询中执行一次 [完整 discovery.sql](supabase/discovery.sql)。脚本在单个事务中新建三张表与一个 RPC，不修改 yoin_entries。无需 db push。完成后运行以下检查，三行均应为 true、false、false。第二条查询应为 false、false、true。

```sql
select relname, relrowsecurity,
 has_table_privilege('anon',oid,'SELECT') as anon_read,
 has_table_privilege('authenticated',oid,'SELECT') as user_read
from pg_class where relnamespace='public'::regnamespace
and relname in ('yoin_discovery_users','yoin_editions','yoin_discovery_feedback');
select has_function_privilege('anon','public.yoin_discovery(uuid,text,jsonb)','EXECUTE'),
 has_function_privilege('authenticated','public.yoin_discovery(uuid,text,jsonb)','EXECUTE'),
 has_function_privilege('service_role','public.yoin_discovery(uuid,text,jsonb)','EXECUTE');
```

### 3 · 部署函数，总开关保持关闭

打开 [Edge Functions](https://supabase.com/dashboard/project/qfdbfkrfssckzpccitlp/functions)，确认现有 book-search 保留。网页编辑器建议使用[单文件版 index.ts](supabase/dashboard/discovery/index.ts)。在名为 discovery 的函数中将 index.ts 全文替换为单文件版内容，无需添加其他文件。选择 Deploy。此文件由仓库根目录执行 `sh supabase/dashboard/build.sh` 从四个源文件打包生成，修改源文件后请重新生成。

仅对 discovery 关闭旧版网关 Verify JWT with legacy secret，函数会向 Auth 的 /auth/v1/user 校验每个 POST。无需更改 book-search。若网页编辑器不支持多文件，在最新仓库根目录使用 Supabase CLI 代替网页部署。

```sh
supabase login
supabase functions deploy discovery --project-ref qfdbfkrfssckzpccitlp --no-verify-jwt
```

无令牌检查应返回 401。本人登录后应能读取空状态。用户 ID 取自已验证的令牌，不采信客户端指定的身份。用用户令牌读取本人 archive-v1 和调用 book-search，服务密钥仅用于私有 RPC。

```sh
curl -i -X POST https://qfdbfkrfssckzpccitlp.supabase.co/functions/v1/discovery -H 'Content-Type: application/json' -d '{"action":"state"}'
```

### 4 · 服务端变量和白名单

在 [Edge Functions → Secrets](https://supabase.com/dashboard/project/qfdbfkrfssckzpccitlp/functions/secrets) 添加以下名称与值。每个名称单独一行，不加引号。先保存 false。

|名称|值|
|---|---|
|YOIN_AI_ENABLED|先填 false，完成检查后再改成 true|
|DEEPSEEK_API_KEY|本人 DeepSeek API Key 原值，不加 Bearer|
|TMDB_READ_TOKEN|TMDB API Read Access Token 原值，不加 Bearer，不是短 API Key|
|YOIN_CONTACT|允许公开给 Open Library 的联系邮箱或项目联系页面|
|YOIN_AI_USER_IDS|到 [Authentication → Users](https://supabase.com/dashboard/project/qfdbfkrfssckzpccitlp/auth/users) 复制本人账号 User UID。只填允许生成的 UUID，多人以半角逗号分隔，留空无人可生成|
|YOIN_ORIGIN|可省略。默认 https://loskgsurn3-oss.github.io ，不含路径与末尾斜线|

SUPABASE_URL、SUPABASE_ANON_KEY 和 SUPABASE_SERVICE_ROLE_KEY 为托管运行时内置变量。无需在前端或函数源码填写。无需 OpenAI 密钥。总开关只控制新模型调用，已有周刊仍可查看。

### 5 · 小范围真实验收

先用隔离的测试账号及非私人测试档案，检查未登录返回 401、不同用户不共享记录、未授权账号无法生成。确认现有 book-search 在登录后能查到中文译本，检查 [TMDB 署名要求](https://developer.themoviedb.org/docs/faq) 及目录素材许可。This product uses the TMDB API but is not endorsed or certified by TMDB.

只将测试账号加入白名单，确认付费预算后在 Secrets 修改 YOIN_AI_ENABLED 为 true。登录 [YOIN](https://loskgsurn3-oss.github.io/YOIN-web/)，确认同步成功，在 Settings → Discovery 启用推荐，私人笔记保持关闭。打开 Discover，点击 Generate first edition 一次。失败先检查函数日志的状态、授权与供应商余额，不要粘贴令牌或私人档案。需要停止新请求时将总开关改回 false。

逐项打开 Source 核对标题、创作者、年份和版本。与已有作品及历史推荐比对，检查 Why this pick? 与 Cultural DNA 的 Cross-media Connections。手机和电脑登录同一测试账号并同时打开，编号和日期应相同。单端反馈后另一端回到前台或刷新应看到相同状态。另一个账号应无权读取。仅在测试账号验证清除历史及失败回退，不清除正式账号数据。验收通过后再将正式账号加入白名单。

## 核验、隐私和费用

- [核验代码](supabase/functions/discovery/catalog.js) 优先向既有 book-search 发出带用户 JWT 的 POST，查询中文版本并比对书名、作者、出版日期、豆瓣条目链接，封面不可用时尝试 ISBN。Open Library 补充原著。优先考虑中文、日韩文学及各国译作。只有来源提供原名时才作为独立原名显示，书籍年份采用所选版本日期。TMDB 核对电影原名、中文名、导演和上映年。Apple 支持多地区歌曲和专辑，含古典及器乐录音，核对表演者和录音发行年份。跨区回退可能只取得英文目录名。目录缺失、异译或版本年份差异可能漏选或漏判，无法核验三类时保留上期。
- [本地画像](supabase/functions/discovery/core.js) 根据状态、评分、类别、创作者、年代、地区、语言、类型和标签计算。Reanalyse 每 10 分钟一次，不触发模型费用。每周生成时 [DeepSeek](supabase/functions/discovery/ai.js) 结合媒介之间的节奏、质感、氛围、叙事等关系推荐。含已有画像关键词的跨媒介观察可写入本期画像。改变档案或反馈后先按实际数据重算，下次周刊补充 AI 观察。生成文案仍可能误读作品。
- 发送给模型的资料包括画像、最多 30 条精选作品元数据、25 条反馈摘要与 24 个历史推荐原名。题名和标签可能含私人信息。仅单独授权后发送每条 notes 前 160 个字符，其他笔记字段、账号和图片不发送。撤销不能收回已发出的内容。清除历史会删除本人周刊、反馈和云端画像，关闭推荐并保留原档案、Wishlist、编号和防滥用计数。
- 使用 [DeepSeek JSON 模式](https://api-docs.deepseek.com/guides/json_mode)，固定 deepseek-flash，关闭思考。每次至多两次请求，输出上限分别为 2000 和 1200 tokens。每次 messages 的序列化输入上限 20000 UTF-8 字节，超限中止。字节上限并非精确 token 数。以 [官方价格](https://api-docs.deepseek.com/quick_start/pricing) 为准，若每百万输入和输出分别为 0.30 和 1.20 美元，两次合计输入 8000、输出 2400 tokens 约 0.0053 美元。重试可能另计费，示例不构成费用上限。
- 上海周一切换，首次手动成功后每周首次访问触发。用户行锁、3 分钟租约和用户与周的联合主键防止重发。失败保留上期，无自动模型重试。两次尝试至少间隔 5 分钟，每用户每周最多 3 次尝试、6 次模型请求。清除历史不会重置当周限制。无人访问无需 Cron。

## 本地验证

Node 24 执行 `node --test tests/discovery.test.mjs`。安装测试依赖 `npm install --no-save --package-lock=false @electric-sql/pglite@0.6.3` 后运行 `node tests/discovery-sql.mjs`，仅在内存数据库创建测试角色与表。执行 `deno check supabase/functions/discovery/index.ts` 检查函数。模拟测试无法代替真实 Supabase、DeepSeek 和 TMDB 验收。

## 核验故障排查

在 discovery → Logs 中查找包含 discovery_verification 的 error 事件，时间范围应包含本次请求。旧版本没有此日志，历史失败无法补录。cat 表示未找到匹配作品的类别。counts 汇总各来源的 HTTP 状态、超时、无法访问、无匹配、封面缺失、重复或候选格式错误。不会输出请求网址、令牌、用户标识、候选名称或档案内容。目录鉴权出错时先检查相应服务，避免重复生成。失败的候选请求仍可能产生模型费用。

中文版本核对增加 Google Books 作为补充，查询仅含候选书名与作者。优先选带封面的核实作品，若封面不可用但作品信息和来源已核实，保留作品并使用现有封面回退。任何类别都没有合格候选时仍不发行。无需变更 SQL 或 Secrets。

音乐候选使用 Apple 区域目录、标题及演奏者别名，古典乐可匹配带乐章编号的完整标题。优先同年版本，最多允许相差一年并保留目录的实际年份。若全部候选均无法经 Apple 验证，则用 MusicBrainz 的 recording 或 release-group 交叉查找，发送的查询仅含候选标题和音乐人。该来源可能限流，未取得封面时保留占位。apple_empty 表示查询无结果，apple_mismatch_artist、apple_mismatch_title、apple_mismatch_year 分别表示结果中存在不同音乐人、标题或年份。它们按查询累计，可能同时出现。更新部署只需替换 discovery 的 index.ts，无需修改 SQL、Secrets 或重置费用保护。

## 缺失书封

由 book-covers.js 在浏览器中补图，无需重发周刊或重新部署函数。原图与 ISBN 回退失效后，按 ISBN 或来源链接复用已有手动图片，并从搜索结果、Google Books、Apple Books 与 Open Library 查找。书名与作者均需匹配，已知跨语言对照可用于寻找其他版本。仅有手填信息、无公开来源且无 ISBN 的档案不主动联网搜图。请求不包含私人笔记、账号令牌或评分。浏览器最多缓存 100 条通过加载检查的公开封面地址，最多 7 天。未获转载授权的第三方图片不重新上传；保存表单时沿用档案的 cover 字段与原同步机制。旧周刊读取时补图，不写回原周刊。

运行 `node --test tests/*.test.mjs` 验证目录匹配、错误作者、域名限制、去重与手动封面优先级。
