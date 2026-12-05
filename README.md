# 小源语言

一个面向手机和电脑的英韩语言学习网站。当前版本包含韩语 40 音、原创前 7 天故事、英韩加长听力、上传音频与字幕、豆包 AI 口语和转录、按自选词汇生成文章并高亮目标词，以及保存在当前浏览器的生词本。

## 本地预览

直接打开 `index.html`，或在项目目录运行：

```powershell
python -m http.server 8000
```

然后访问 `http://localhost:8000`。

## 发布到 GitHub Pages

仓库 Settings → Pages → Build and deployment 选择 **GitHub Actions**。推送到 `main` 后，工作流会自动发布站点。

打开 [https://seorin331-prog.github.io/xiaoyuan-language/](https://seorin331-prog.github.io/xiaoyuan-language/)。页面脚本使用相对路径 `./content.js` 和 `./app.js`，因此同一份文件在 GitHub Pages 子路径和 Vercel 域名根目录都能加载。

GitHub Pages 只托管静态文件。页面在 `seorin331-prog.github.io` 上时，`/api/ai` 和 `/api/tts` 会请求 `https://xiaoyuan-language.vercel.app`；在 Vercel 域名上打开时，这两个接口仍走当前域名。朗读优先使用豆包语音，额度用尽或服务不可用时退回浏览器语音。跟读识别使用浏览器 Web Speech API（支持时启用）。生词保存在本地浏览器。

## 让所有访客共用豆包 AI 和朗读

GitHub Pages 不能运行 Serverless Function，也不能安全保存共享 API Key。AI 由 `/api/ai` 转发到火山方舟，朗读由 `/api/tts` 转发到豆包语音。Key 留在 Vercel 环境变量，不会发到浏览器或提交到 GitHub。

部署共享版：

1. 在 [Vercel](https://vercel.com/new) 导入此 GitHub 仓库，Framework 选 **Other**，保留 `api/` 函数。
2. 在 Vercel 项目的 Environment Variables 添加 `ARK_API_KEY`，值为火山方舟新创建的 API Key。可选添加 `ARK_MODEL`；默认值为 `doubao-seed-2-1-lite-260915`。朗读使用 `ARK_TTS_API_KEY`，未设置时回退到 `ARK_API_KEY`。
3. 重新部署。访客应打开 GitHub Pages 地址；AI 和朗读仍然依赖 `https://xiaoyuan-language.vercel.app` 上的接口可以访问。在 Vercel 域名打开网站时，接口与页面同源。

公开 AI 会由网站所有者的火山方舟账户承担用量。后端对每个请求做长度限制，并设置了基础的每 IP 请求频率限制；上线后仍应在火山方舟控制台设置用量或账单告警。

听力资料可导入音频与 TXT/SRT/VTT 文字稿；SRT/VTT 时间戳可用于按句跳转。共享版豆包转录支持 MP3/WAV/AAC/M4A，小文件上限 2.5 MB。英语点词查释义使用 Free Dictionary API；读音也会显示可用的音频发音项。浏览器没有相应朗读音色时会退回系统语音。

