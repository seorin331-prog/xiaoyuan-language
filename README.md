# 小源语言

韩语跟着小源在澄桥过 90 天，英语走精听。这一版先跑通 7 天：韩语 40 音通过后打开第 1 天到第 7 天的六步日记，英语有大约 7 天的原创精听，以及剧集、播客、导入和熏听。听力播放器、连读讲解、点词、生词本、复习、打卡和跟读是同一套，切换语言只换内容。

## 本地预览

在项目目录启动一个静态服务器：

```powershell
python -m http.server 8000
```

打开 `http://localhost:8000`。页面用相对路径加载，GitHub Pages 的子路径和 Vercel 根目录都能用。

## AI 和朗读

浏览器只请求这两个接口：

- `/api/ai`：火山方舟对话，用于讲解、咖啡馆对话、转写、分句和等级判断。
- `/api/tts`：豆包语音合成 2.0。

密钥只放在 Vercel 环境变量里，不要写进仓库、网页或日志。常用变量是 `ARK_API_KEY`、可选的 `ARK_MODEL`，以及朗读用的 `ARK_TTS_API_KEY`（不填则回退到 `ARK_API_KEY`）。字符上限用 `ARK_TTS_CHAR_LIMIT`，默认 20000。额度用尽后把 `ARK_TTS_DISABLED` 设为 `1`，新实例就不会再去请求合成。

在 `seorin331-prog.github.io` 打开时，这两个接口会发到 `https://xiaoyuan-language.vercel.app`。在 Vercel 域名上打开时，接口与页面同源。

免费朗读额度用完后，接口返回 HTTP 402 `{ "error": "quota_exhausted" }`。网页会弹出“额度已用完”，并把这个状态记在浏览器里，之后不再请求 `/api/tts`，避免进入按量计费。这是上游合成额度，不是会员或充值。讲解、跟读评分和其他 AI 仍然走 `/api/ai`。

YouTube、Apple Podcasts、RSS、Bilibili、抖音和小红书如果没有单独的数据接口，导入页会标明尚未连接。本地文件、站内材料和按场景生成的练习可以完成学习闭环。

## 检查

```powershell
npm test
```
