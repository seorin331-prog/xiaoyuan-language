# 小源语言

一个面向手机和电脑的英韩语言学习网站。当前版本包含韩语 40 音、原创前 7 天故事、LS100 四步精听流程，以及保存在当前浏览器的生词本。

## 本地预览

直接打开 `index.html`，或在项目目录运行：

```powershell
python -m http.server 8000
```

然后访问 `http://localhost:8000`。

## 发布到 GitHub Pages

仓库 Settings → Pages → Build and deployment 选择 **GitHub Actions**。推送到 `main` 后，工作流会自动发布站点。

网站是纯静态页面；语音播放使用浏览器语音合成，跟读识别使用浏览器 Web Speech API（支持时启用）。生词保存在本地浏览器。
