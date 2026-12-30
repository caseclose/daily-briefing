#!/usr/bin/env node
/**
 * Zero-dependency static site generator for Daily Briefing.
 * Reads briefings/YYYY-MM-DD.md (with or without YAML frontmatter)
 * and writes a GitHub Pages-ready site to _site/.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const BRIEFINGS_DIR = path.join(ROOT, "briefings");
const ASSETS_DIR = path.join(ROOT, "assets");
const OUT_DIR = path.join(ROOT, "_site");
const SITE_URL = "https://caseclose.github.io/daily-briefing";
const SITE_TITLE = "每日晨报 / Daily Briefing";
const SITE_SUBTITLE = "大模型 · AI 科技 · 美股与宏观｜北京时间每日 7:30 更新";
const REPO_URL = "https://github.com/caseclose/daily-briefing";
const WEEKDAYS = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
const DATE_FILE_RE = /^(\d{4}-\d{2}-\d{2})\.md$/;

function assetVersion(filename) {
  const filePath = path.join(ASSETS_DIR, filename);
  if (!fs.existsSync(filePath)) return "";
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex").slice(0, 8);
}

function assetHref(prefix, filename) {
  const version = assetVersion(filename);
  return version ? `${prefix}assets/${filename}?v=${version}` : `${prefix}assets/${filename}`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeXml(value) {
  return escapeHtml(value);
}

function weekdayFromDate(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

function formatDateLabel(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return `${y}年${m}月${d}日`;
}

function formatTitleHtml(title) {
  return escapeHtml(title).replace(
    /(\d{4}年\d{1,2}月\d{1,2}日(?:（[^）]+）)?)/g,
    '<span class="title-date">$1</span>',
  );
}

function rfc822Date(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d, 7 - 8, 30, 0));
  return utc.toUTCString().replace("GMT", "+0000");
}

function stripMarkdown(text) {
  return String(text)
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+[.)]\s+/gm, "")
    .replace(/[*_~]+/g, "")
    .replace(/^>\s?/gm, "")
    .replace(/\|/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseYamlScalar(raw) {
  const value = raw.trim();
  if (!value) return "";
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    const inner = value.slice(1, -1);
    if (value.startsWith('"')) {
      return inner.replace(/\\"/g, '"').replace(/\\\\/g, "\\");
    }
    return inner.replace(/''/g, "'");
  }
  return value;
}

function parseFrontmatter(raw) {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  if (!text.startsWith("---\n") && text !== "---") {
    return { data: {}, body: text };
  }
  const end = text.indexOf("\n---", 3);
  if (end === -1) return { data: {}, body: text };
  const yaml = text.slice(4, end);
  let body = text.slice(end + 4);
  if (body.startsWith("\n")) body = body.slice(1);
  const data = {};
  for (const line of yaml.split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    data[key] = parseYamlScalar(line.slice(idx + 1));
  }
  return { data, body };
}

function inferTitle(date, body) {
  const first = body
    .split("\n")
    .map((line) => line.trim())
    .find(Boolean);
  if (first) {
    const cleaned = stripMarkdown(first);
    if (cleaned && cleaned.length <= 90 && /(晨报|简报|要闻)/.test(cleaned)) {
      return cleaned;
    }
  }
  return `每日晨报｜${formatDateLabel(date)}（${weekdayFromDate(date)}）`;
}

function inferSummary(body) {
  const lines = body.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    if (/先看结论|核心结论|先看几条结论/.test(lines[i])) {
      for (let j = i + 1; j < lines.length; j += 1) {
        const raw = lines[j].trim();
        if (!raw) continue;
        const text = stripMarkdown(raw.replace(/^\d+[.)、．]\s*/, ""));
        if (text) return text.length > 140 ? `${text.slice(0, 140)}…` : text;
      }
    }
  }
  for (const line of lines) {
    const text = stripMarkdown(line);
    if (text && !/(晨报|简报)/.test(text)) {
      return text.length > 140 ? `${text.slice(0, 140)}…` : text;
    }
  }
  const fallback = stripMarkdown(body);
  return fallback.length > 140 ? `${fallback.slice(0, 140)}…` : fallback;
}

function excerptFrom(body, summary) {
  const text = stripMarkdown(body);
  if (!text) return summary || "";
  return text.length > 280 ? `${text.slice(0, 280)}…` : text;
}

function isHr(line) {
  return /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line);
}

function isHeading(line) {
  return /^ {0,3}#{1,6}\s+\S/.test(line);
}

function isBlockquote(line) {
  return /^ {0,3}>/.test(line);
}

function listMatch(line) {
  const match = /^( {0,})([-*+]|\d+[.)])\s+(.*)$/.exec(line);
  if (!match) return null;
  return {
    indent: match[1].length,
    ordered: /^\d/.test(match[2]),
    text: match[3],
  };
}

function isTableDivider(line) {
  return /^\s*\|?(\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/.test(line);
}

function isTableRow(line) {
  return /\|/.test(line) && !isHr(line);
}

function splitTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);
  return trimmed.split("|").map((cell) => cell.trim());
}

function renderInline(text) {
  const slots = [];
  const stash = (html) => {
    const token = `\u0000${slots.length}\u0000`;
    slots.push(html);
    return token;
  };

  let src = String(text);
  src = src.replace(/`([^`]+)`/g, (_, code) => stash(`<code>${escapeHtml(code)}</code>`));
  src = src.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (_, alt, href, title) => {
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
    return stash(
      `<img src="${escapeHtml(href)}" alt="${escapeHtml(alt)}"${titleAttr} loading="lazy">`,
    );
  });
  src = src.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (_, label, href, title) => {
    const safeHref = escapeHtml(href);
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
    const external = /^https?:\/\//i.test(href);
    const extra = external ? ' target="_blank" rel="noopener noreferrer"' : "";
    return stash(`<a href="${safeHref}"${titleAttr}${extra}>${renderInline(label)}</a>`);
  });

  src = escapeHtml(src);
  src = src.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  src = src.replace(/__([^_]+)__/g, "<strong>$1</strong>");
  src = src.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
  src = src.replace(/(^|[^_\w])_([^_\n]+)_(?!_)/g, "$1<em>$2</em>");
  src = src.replace(/\u0000(\d+)\u0000/g, (_, i) => slots[Number(i)]);
  return src;
}

function renderMarkdown(markdown) {
  const lines = String(markdown).replace(/\r\n/g, "\n").split("\n");
  const html = [];
  let i = 0;

  const peek = () => lines[i];

  while (i < lines.length) {
    const line = peek();
    if (line.trim() === "") {
      i += 1;
      continue;
    }

    if (isHeading(line)) {
      const match = /^ {0,3}(#{1,6})\s+(.*?)(?:\s+#*)?\s*$/.exec(line);
      const level = match[1].length;
      html.push(`<h${level}>${renderInline(match[2])}</h${level}>`);
      i += 1;
      continue;
    }

    if (isHr(line)) {
      html.push("<hr>");
      i += 1;
      continue;
    }

    if (isBlockquote(line)) {
      const quoted = [];
      while (i < lines.length && (isBlockquote(lines[i]) || (quoted.length && lines[i].trim() === ""))) {
        if (lines[i].trim() === "") {
          quoted.push("");
        } else {
          quoted.push(lines[i].replace(/^ {0,3}> ?/, ""));
        }
        i += 1;
        if (i < lines.length && lines[i].trim() !== "" && !isBlockquote(lines[i])) break;
      }
      html.push(`<blockquote>${renderMarkdown(quoted.join("\n"))}</blockquote>`);
      continue;
    }

    if (isTableRow(line) && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
      const header = splitTableRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && isTableRow(lines[i]) && lines[i].trim() !== "") {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      const thead = `<thead><tr>${header.map((cell) => `<th>${renderInline(cell)}</th>`).join("")}</tr></thead>`;
      const tbody = `<tbody>${rows
        .map((row) => `<tr>${row.map((cell) => `<td>${renderInline(cell)}</td>`).join("")}</tr>`)
        .join("")}</tbody>`;
      html.push(`<div class="table-wrap"><table>${thead}${tbody}</table></div>`);
      continue;
    }

    const list = listMatch(line);
    if (list) {
      const rendered = renderList(lines, i, list.indent);
      html.push(rendered.html);
      i = rendered.next;
      continue;
    }

    const para = [];
    while (i < lines.length) {
      const current = lines[i];
      if (current.trim() === "") break;
      if (isHeading(current) || isHr(current) || isBlockquote(current) || listMatch(current)) break;
      if (isTableRow(current) && i + 1 < lines.length && isTableDivider(lines[i + 1])) break;
      para.push(current);
      i += 1;
    }
    html.push(`<p>${renderInline(para.join("\n")).replaceAll("\n", "<br>\n")}</p>`);
  }

  return html.join("\n");
}

function renderList(lines, start, baseIndent) {
  const first = listMatch(lines[start]);
  const ordered = first.ordered;
  const items = [];
  let i = start;

  while (i < lines.length) {
    if (lines[i].trim() === "") {
      let j = i + 1;
      while (j < lines.length && lines[j].trim() === "") j += 1;
      if (j >= lines.length) break;
      const nextItem = listMatch(lines[j]);
      const nextIndent = (lines[j].match(/^ */) || [""])[0].length;
      if (nextItem && nextItem.indent >= baseIndent) {
        i = j;
        continue;
      }
      if (nextIndent > baseIndent) {
        i = j;
        continue;
      }
      break;
    }

    const item = listMatch(lines[i]);
    if (item && item.indent < baseIndent) break;
    if (item && item.indent === baseIndent && item.ordered !== ordered && items.length) break;

    if (item && item.indent === baseIndent) {
      const body = [item.text];
      i += 1;
      while (i < lines.length) {
        const current = lines[i];
        if (current.trim() === "") {
          let j = i + 1;
          while (j < lines.length && lines[j].trim() === "") j += 1;
          if (j >= lines.length) break;
          const nextItem = listMatch(lines[j]);
          const nextIndent = (lines[j].match(/^ */) || [""])[0].length;
          if ((nextItem && nextItem.indent >= baseIndent) || nextIndent > baseIndent) {
            body.push("");
            i += 1;
            continue;
          }
          break;
        }
        const nested = listMatch(current);
        const indent = (current.match(/^ */) || [""])[0].length;
        if (nested && nested.indent <= baseIndent) break;
        if (!nested && indent <= baseIndent && current.trim() !== "") break;
        body.push(current.slice(Math.min(current.length, baseIndent + 2)));
        i += 1;
      }
      items.push(body.join("\n"));
      continue;
    }

    if (item && item.indent > baseIndent) {
      if (!items.length) items.push("");
      const nested = renderList(lines, i, item.indent);
      items[items.length - 1] += `\n${nested.raw}`;
      i = nested.next;
      continue;
    }

    break;
  }

  const tag = ordered ? "ol" : "ul";
  const htmlItems = items.map((item) => {
    const rendered = renderMarkdown(item);
    const content = rendered || `<p>${renderInline(item)}</p>`;
    return `<li>${content}</li>`;
  });

  return {
    html: `<${tag}>\n${htmlItems.join("\n")}\n</${tag}>`,
    raw: lines.slice(start, i).join("\n"),
    next: i,
  };
}

function loadBriefings() {
  if (!fs.existsSync(BRIEFINGS_DIR)) {
    throw new Error(`Missing briefings directory: ${BRIEFINGS_DIR}`);
  }
  const files = fs
    .readdirSync(BRIEFINGS_DIR)
    .filter((name) => DATE_FILE_RE.test(name))
    .sort();
  if (!files.length) throw new Error("No briefings/YYYY-MM-DD.md files found");

  return files.map((name) => {
    const dateFromName = DATE_FILE_RE.exec(name)[1];
    const raw = fs.readFileSync(path.join(BRIEFINGS_DIR, name), "utf8");
    const { data, body } = parseFrontmatter(raw);
    const date = data.date && /^\d{4}-\d{2}-\d{2}$/.test(data.date) ? data.date : dateFromName;
    const weekday = weekdayFromDate(date);
    const title = (data.title || "").trim() || inferTitle(date, body);
    const summary = (data.summary || "").trim() || inferSummary(body);
    return {
      date,
      weekday,
      title,
      summary,
      excerpt: excerptFrom(body, summary),
      body,
      html: renderMarkdown(body),
      source: name,
    };
  }).sort((a, b) => (a.date < b.date ? 1 : -1));
}

function relPrefix(depth) {
  return depth === 0 ? "./" : "../".repeat(depth);
}

function themeBootScript() {
  return `(() => { try { const stored = localStorage.getItem("color-scheme"); if (stored === "light" || stored === "dark") { document.querySelector('meta[name="color-scheme"]').setAttribute("content", stored); } } catch (e) {} })();`;
}

function layout({ title, description, prefix, canonicalPath, body, pageClass }) {
  const canonical = `${SITE_URL}${canonicalPath}`;
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <script>${themeBootScript()}</script>
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="canonical" href="${escapeHtml(canonical)}">
  <link rel="alternate" type="application/rss+xml" title="${escapeHtml(SITE_TITLE)}" href="${prefix}feed.xml">
  <link rel="icon" href="${prefix}assets/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="${assetHref(prefix, "style.css")}">
</head>
<body class="${pageClass}">
  <a class="skip-link" href="#content">跳到正文</a>
  <header class="site-header">
    <div class="wrap header-inner">
      <div class="brand">
        <a class="brand-link" href="${prefix}index.html">
          <span class="brand-kicker">Daily Briefing</span>
          <strong class="brand-title">每日晨报</strong>
        </a>
        <p class="brand-sub">
          <span class="brand-sub-full">${escapeHtml(SITE_SUBTITLE)}</span>
          <span class="brand-sub-short">大模型 · AI 科技 · 美股宏观 · 每日 7:30</span>
        </p>
      </div>
      <nav class="header-actions" aria-label="站点导航">
        <a href="${REPO_URL}" target="_blank" rel="noopener noreferrer">GitHub</a>
        <a href="${prefix}feed.xml">RSS</a>
        <button type="button" class="theme-toggle" data-theme-toggle aria-label="切换颜色主题">
          <span class="theme-toggle-light">
            <span class="theme-label">切换到深色</span>
            <span class="theme-icon" aria-hidden="true">🌙</span>
          </span>
          <span class="theme-toggle-dark">
            <span class="theme-label">切换到浅色</span>
            <span class="theme-icon" aria-hidden="true">☀️</span>
          </span>
        </button>
      </nav>
    </div>
  </header>
  ${body}
  <footer class="site-footer">
    <div class="wrap footer-inner">
      <p>公开整理大模型、AI 科技、美股与宏观信息，不构成投资建议。</p>
      <p><a href="${REPO_URL}" target="_blank" rel="noopener noreferrer">caseclose/daily-briefing</a> · <a href="${prefix}feed.xml">RSS</a></p>
    </div>
  </footer>
  <script src="${assetHref(prefix, "app.js")}" defer></script>
</body>
</html>
`;
}

function archiveList(briefings, prefix, currentDate) {
  return briefings
    .map((item) => {
      const current = item.date === currentDate ? ' aria-current="page"' : "";
      return `<li data-archive-item data-search="${escapeHtml(
        `${item.date} ${item.weekday} ${item.title} ${item.summary} ${item.excerpt}`.toLowerCase(),
      )}">
        <a href="${prefix}briefings/${item.date}/"${current}>
          <time datetime="${item.date}">${item.date}</time>
          <span class="archive-weekday">${escapeHtml(item.weekday)}</span>
          <span class="archive-summary">${escapeHtml(item.summary)}</span>
        </a>
      </li>`;
    })
    .join("\n");
}

function archivePanel(briefings, prefix, currentDate) {
  const dates = briefings.map((item) => item.date);
  const min = dates[dates.length - 1];
  const max = dates[0];
  return `<aside class="archive-panel" aria-labelledby="archive-heading">
    <div class="archive-tools">
      <h2 id="archive-heading">往期晨报</h2>
      <label class="search-label" for="briefing-search">搜索
        <input id="briefing-search" type="search" placeholder="关键词、日期或公司" autocomplete="off" data-search-input>
      </label>
      <label class="jump-label" for="briefing-jump">按日期跳转
        <input id="briefing-jump" type="date" min="${min}" max="${max}" data-date-jump data-prefix="${prefix}">
      </label>
      <p class="search-status" data-search-status hidden></p>
    </div>
    <ol class="archive-list" data-archive-list>
      ${archiveList(briefings, prefix, currentDate)}
    </ol>
  </aside>`;
}

function briefingArticle(item, { prefix, showNav, prev, next }) {
  const nav = showNav
    ? `<nav class="briefing-nav" aria-label="相邻日期">
        ${prev ? `<a rel="prev" href="${prefix}briefings/${prev.date}/">← ${prev.date} ${escapeHtml(prev.weekday)}</a>` : "<span></span>"}
        <a href="${prefix}index.html">返回首页</a>
        ${next ? `<a rel="next" href="${prefix}briefings/${next.date}/">${next.date} ${escapeHtml(next.weekday)} →</a>` : "<span></span>"}
      </nav>`
    : "";
  return `<article class="briefing" id="content">
    <header class="briefing-header">
      <p class="date-badge"><time datetime="${item.date}">${item.date}</time> · ${escapeHtml(item.weekday)}</p>
      <h1>${formatTitleHtml(item.title)}</h1>
      <p class="briefing-summary">${escapeHtml(item.summary)}</p>
    </header>
    <div class="briefing-body">
      ${item.html}
    </div>
    ${nav}
  </article>`;
}

function renderHome(briefings) {
  const latest = briefings[0];
  const prefix = relPrefix(0);
  const body = `<main class="wrap home-layout">
    ${briefingArticle(latest, { prefix, showNav: false })}
    ${archivePanel(briefings, prefix, latest.date)}
  </main>`;
  return layout({
    title: SITE_TITLE,
    description: latest.summary,
    prefix,
    canonicalPath: "/",
    body,
    pageClass: "page-home",
  });
}

function renderBriefingPage(briefings, index) {
  const item = briefings[index];
  const newer = index > 0 ? briefings[index - 1] : null;
  const older = index < briefings.length - 1 ? briefings[index + 1] : null;
  const prefix = relPrefix(2);
  const body = `<main class="wrap article-layout">
    <div class="article-main">
      <p class="back-home"><a href="${prefix}index.html">← 返回首页</a></p>
      ${briefingArticle(item, { prefix, showNav: true, prev: older, next: newer })}
    </div>
    ${archivePanel(briefings, prefix, item.date)}
  </main>`;
  return layout({
    title: `${item.title} · ${SITE_TITLE}`,
    description: item.summary,
    prefix,
    canonicalPath: `/briefings/${item.date}/`,
    body,
    pageClass: "page-briefing",
  });
}

function renderFeed(briefings) {
  const items = briefings
    .map((item) => {
      const link = `${SITE_URL}/briefings/${item.date}/`;
      return `    <item>
      <title>${escapeXml(item.title)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <pubDate>${rfc822Date(item.date)}</pubDate>
      <description>${escapeXml(item.summary)}</description>
    </item>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeXml(SITE_TITLE)}</title>
    <link>${SITE_URL}/</link>
    <description>${escapeXml(SITE_SUBTITLE)}</description>
    <language>zh-CN</language>
    <lastBuildDate>${rfc822Date(briefings[0].date)}</lastBuildDate>
${items}
  </channel>
</rss>
`;
}

function renderJson(briefings) {
  return `${JSON.stringify(
    briefings.map((item) => ({
      date: item.date,
      weekday: item.weekday,
      title: item.title,
      summary: item.summary,
      excerpt: item.excerpt,
      url: `briefings/${item.date}/`,
    })),
    null,
    2,
  )}\n`;
}

function copyAssets() {
  const dest = path.join(OUT_DIR, "assets");
  fs.mkdirSync(dest, { recursive: true });
  for (const name of fs.readdirSync(ASSETS_DIR)) {
    fs.copyFileSync(path.join(ASSETS_DIR, name), path.join(dest, name));
  }
}

function writeFile(rel, content) {
  const full = path.join(OUT_DIR, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

function build() {
  const briefings = loadBriefings();
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  copyAssets();
  writeFile(".nojekyll", "");
  writeFile("index.html", renderHome(briefings));
  writeFile("feed.xml", renderFeed(briefings));
  writeFile("briefings.json", renderJson(briefings));
  briefings.forEach((_, index) => {
    const item = briefings[index];
    writeFile(path.join("briefings", item.date, "index.html"), renderBriefingPage(briefings, index));
  });
  console.log(`Built ${briefings.length} briefings into ${path.relative(ROOT, OUT_DIR)}/`);
}

build();
