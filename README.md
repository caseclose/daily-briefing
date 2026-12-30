# 每日晨报 / Daily Briefing

公开的中文每日晨报站点，覆盖大模型、AI 科技、美股与宏观。北京时间每日 7:30 更新。

- 站点：<https://caseclose.github.io/daily-briefing/>
- 仓库：<https://github.com/caseclose/daily-briefing>
- RSS：<https://caseclose.github.io/daily-briefing/feed.xml>

## 归档结构

每期晨报是一份 Markdown 文件：

```text
briefings/YYYY-MM-DD.md
```

例如 `briefings/2026-12-30.md`。文件可以带 YAML frontmatter（`date`、`title`、`summary`），也可以是纯 Markdown。构建脚本会从文件名推断日期和中文星期，并从正文推断标题与摘要。

后续自动更新可以直接把新的 `briefings/YYYY-MM-DD.md` 提交到 `main`。

## 本地预览

需要 Node.js 18 或更高版本，无需安装第三方依赖。

```bash
node scripts/build.mjs
python3 -m http.server 4173 --directory _site
```

然后打开 <http://127.0.0.1:4173/>。

构建产物写在 `_site/`，包括：

- `index.html`：最新一期全文 + 往期目录
- `briefings/YYYY-MM-DD/index.html`：单期页面
- `feed.xml`：RSS 2.0
- `briefings.json`：供前端搜索使用的元数据
- `.nojekyll`

站点使用相对路径，因此既可以在本地打开，也可以部署在 GitHub Pages 项目路径 `/daily-briefing/` 下。

## 部署

推送到 `main` 后，GitHub Actions 会运行 `.github/workflows/pages.yml`，构建并发布到 GitHub Pages。仓库的 Pages 来源需设为 GitHub Actions。

## 许可

[MIT](LICENSE) © 2026 Feng Wang / caseclose
