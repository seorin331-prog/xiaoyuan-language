# 小源语言

一个面向手机和电脑的英韩语言学习网站。当前版本包含韩语 40 音、原创前 7 天故事、英韩加长听力、上传音频与字幕、Gemini AI 口语和转录、按自选词汇生成文章并高亮目标词，以及保存在当前浏览器的生词本。

## 本地预览

直接打开 `index.html`，或在项目目录运行：

```powershell
python -m http.server 8000
```

然后访问 `http://localhost:8000`。

## 发布到 GitHub Pages

仓库 Settings → Pages → Build and deployment 选择 **GitHub Actions**。推送到 `main` 后，工作流会自动发布站点。

网站是纯静态页面；语音播放使用浏览器语音合成，跟读识别使用浏览器 Web Speech API（支持时启用）。生词保存在本地浏览器。

## Gemini 功能

首次使用 AI 口语、音频转录或文章生成时，在页面的「Gemini 设置」粘贴自己的 Gemini API Key。密钥保存在当前浏览器的 localStorage，并由浏览器直接发送到 Google Gemini API，不经过本网站服务器。不要在公共设备保存密钥；公开网站的访客需要各自配置自己的密钥。

听力资料可导入音频与 TXT/SRT/VTT 文字稿；SRT/VTT 时间戳可用于按句跳转。无字幕的音频可点 AI 转录与翻译，由 Gemini 生成双语句子和估算时间戳。英语点词查释义使用 Free Dictionary API；读音也会显示可用的音频发音项。浏览器没有相应朗读音色时会退回系统语音。
