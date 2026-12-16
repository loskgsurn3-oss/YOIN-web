> Windows 本机预览见 [local/README.md](local/README.md)。下文描述线上第一阶段。

# WeRead Integration · 第一阶段

开发分支只提供界面、只读数据转换和独立适配器测试。没有生产 API 调用、密钥、数据库迁移或假账号。未连接时，Reading Room 显示本来就标为“进行中”的书和记录日期。Settings → Integrations 显示 Not connected。不会估算百分比、时长或纸书页数。首页保持原样。

[桌面测试截图](tests/previews/wr1280.png) · [移动测试截图](tests/previews/wr390.png)

截图仅为隔离测试样例，包含无封面情况；示例不会注入站点。

## 模块

- weread-core.js 只接受书目、进度和目录字段。缺少明确公开标记的条目不展示。章节 UID 与目录关联，百分比 1 表示 1%，时间长度按秒换算。优先返回官方 readerLink，其次 deepLink，不拼接地址。首版仅识别微信读书域名的 HTTPS 阅读地址。目录封面只允许受限 HTTPS 图片来源。
- weread-provider.js 的默认导出为 null。createProvider 供隔离测试验证首次访问、手动同步、快速重复点击、冷却、选择与失败回退。不包含服务端凭证。仅在有适配器时按北京时间每天首次访问触发；前端限流仅作体验保护，不能替代服务端锁。完整书架与旧状态比对，最多刷新 5 本变化的书。其他条目等待后续批次，不把尚未获取的进度当作 0%。手动间隔 15 分钟，属于项目暂定值。
- weread.js 与 weread.css 提供在读书、待确认列表、已有档案关联、导入确认、忽略与恢复、详情、暂停、断开及异常提示。仅在明确确认后通过适配器保存关联。优先推荐 ISBN 匹配项，其次匹配书名与作者；多个版本不自动合并。确认新增时使用独立记录日期，缺少可靠完成时间时由本人指定。
- index.html 的 Archive、Calendar、Issues 在展示时合并独立数据。读完事件要求 100% 且存在有效的非未来 finishTime，按上海日期归档。与原记录同日则合并，同月只统计一次，跨月保留原日期和读完事件。未更改原始档案或私人评分、笔记、封面、标签。独立导入不写入 db.entries，因此不会进入现有 JSON 备份、Supabase 主档案或 DeepSeek。断开时清除独立数据，不删除原有档案。独立导入条目当前仅支持查看与解除关联。
- sw.js 在分支中使用 v15，缓存静态文件，不缓存上游用户 API。

## 测试

运行 `node --test tests/*.test.mjs`。浏览器测试需要 Python Playwright 及 Chromium 和 WebKit，在项目根目录启动 `python -m http.server 8267 --bind 127.0.0.1` 后执行以下命令。需要指定 Chromium 可执行文件时设置 YOIN_CHROMIUM。仅在测试浏览器中拦截模块注入内存数据，所有外部 HTTPS 请求均被测试拦截。

```sh
python tests/weread-browser.py
python tests/weread-browser.py wk
```

## 后续接入边界

核对 [腾讯官方文档](https://github.com/Tencent/WeChatReading) 和 [API 协议](https://weread.qq.com/policy?type=api_agreement) 的适用场景与授权范围后，再单独确认生产接入。当前未实现真实 weread-sync、自动联网、持久化或多设备锁。若允许采用独立云端接入，应在服务端验证 Supabase 身份与唯一白名单，单独处理最少字段、账号切换、密钥撤销、限频及清理；不可直接将当前模拟适配器作为安全边界。未启用 Marginalia、统计、笔记或任何模型调用。
