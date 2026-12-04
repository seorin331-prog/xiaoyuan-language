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

网站是纯静态页面；语音播放使用浏览器语音合成，跟读识别使用浏览器 Web Speech API（支持时启用）。生词保存在本地浏览器。

## 豆包 API

首次使用 AI 口语、音频转录、词语释义或文章生成时，打开「豆包 API 设置」，填写火山方舟 API Key 与模型 ID / 推理接入点 ID，然后点「验证并保存」。默认模型为 `doubao-seed-2-1-lite-260915`。可在[火山方舟控制台](https://ark.volcengine.com/region:cn-beijing/apikey)创建 API Key 并查看可用模型。

密钥和模型 ID 保存在当前浏览器的 localStorage，由浏览器直接请求火山方舟，不经过本网站服务器，也不会提交到 GitHub。不要在公共设备保存密钥。公开网站的访客需要各自配置自己的 API Key，并在方舟控制台开通对应模型服务。

听力资料可导入音频与 TXT/SRT/VTT 文字稿；SRT/VTT 时间戳可用于按句跳转。无字幕的 MP3/WAV/AAC/M4A 音频可点豆包转录与翻译。英语点词查释义使用 Free Dictionary API；读音也会显示可用的音频发音项。浏览器没有相应朗读音色时会退回系统语音。

