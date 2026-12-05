

import fs from "fs";
import path from "path";
import crypto from "crypto";

const REPO = process.env.MEMO_REPO || "hridhaan-s/memo-content";
const BRANCH = process.env.MEMO_BRANCH || "main";
const SITE = (process.env.MEMO_SITE_URL || "https://hridhaan.me").replace(/\/+$/, "");
const LOCAL = process.env.MEMO_LOCAL_DIR || "";
const GH = "https://api.github.com";
const MAX_UPLOAD = 4 * 1024 * 1024;
const MEDIA_TYPES = { "image/svg+xml": "svg", "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif", "application/pdf": "pdf", "video/mp4": "mp4", "video/webm": "webm" };
const EXT_TYPES = { svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif", avif: "image/avif", pdf: "application/pdf", mp4: "video/mp4", webm: "video/webm" };




function ghHeaders(extra) {
  return Object.assign({
    Authorization: "Bearer " + process.env.GITHUB_TOKEN,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "memo-hridhaan.me"
  }, extra || {});
}

async function gh(method, url, body) {
  const res = await fetch(GH + url, {
    method,
    headers: ghHeaders({ Accept: "application/vnd.github+json", "Content-Type": "application/json" }),
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
  if (!res.ok) {
    const err = new Error("GitHub " + method + " " + url + " → " + res.status + " " + (data && data.message || ""));
    err.status = res.status;
    throw err;
  }
  return data;
}

const store = LOCAL ? {
  async head() { return null; },
  async read(p) {
    try { return fs.readFileSync(path.join(LOCAL, p)); } catch (e) { return null; }
  },
  async write(files) {
    for (const f of files) {
      const full = path.join(LOCAL, f.path);
      if (f.delete) { try { fs.unlinkSync(full); } catch (e) {} continue; }
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, f.content);
    }
  }
} : {
  
  async head() {
    if (!process.env.GITHUB_TOKEN) return null;
    try { return (await gh("GET", "/repos/" + REPO + "/git/ref/heads/" + BRANCH)).object.sha; }
    catch (e) { if (e.status === 404 || e.status === 409) return null; throw e; }
  },

  
  async read(p, ref) {
    if (!process.env.GITHUB_TOKEN) return null;   
    const res = await fetch(GH + "/repos/" + REPO + "/contents/" + encodeURI(p) + "?ref=" + encodeURIComponent(ref || BRANCH), {
      headers: ghHeaders({ Accept: "application/vnd.github.raw" }),
      cache: "no-store"
    });
    if (res.status === 404 || res.status === 409) return null;   
    if (!res.ok) throw new Error("GitHub read " + p + " → " + res.status);
    return Buffer.from(await res.arrayBuffer());
  },

  
  
  
  async write(files, message, base) {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const head = base || await branchHead();
        const commit = await gh("GET", "/repos/" + REPO + "/git/commits/" + head);
        const tree = [];
        for (const f of files) {
          if (f.delete) {
            
            if (await this.read(f.path, head) !== null) tree.push({ path: f.path, mode: "100644", type: "blob", sha: null });
            continue;
          }
          const blob = await gh("POST", "/repos/" + REPO + "/git/blobs", {
            content: Buffer.from(f.content).toString("base64"), encoding: "base64"
          });
          tree.push({ path: f.path, mode: "100644", type: "blob", sha: blob.sha });
        }
        if (!tree.length) return;
        const newTree = await gh("POST", "/repos/" + REPO + "/git/trees", { base_tree: commit.tree.sha, tree });
        const newCommit = await gh("POST", "/repos/" + REPO + "/git/commits", { message, tree: newTree.sha, parents: [head] });
        await gh("PATCH", "/repos/" + REPO + "/git/refs/heads/" + BRANCH, { sha: newCommit.sha });
        return;
      } catch (e) {
        if (base && e.status === 422) { e.conflict = true; throw e; }
        if (attempt === 4 || (e.status !== 422 && e.status !== 409)) throw e;
        await new Promise(function (r) { setTimeout(r, 150 + Math.random() * 400 * (attempt + 1)); });
      }
    }
  }
};


async function branchHead() {
  try {
    return (await gh("GET", "/repos/" + REPO + "/git/ref/heads/" + BRANCH)).object.sha;
  } catch (e) {
    if (e.status !== 404 && e.status !== 409) throw e;
  }
  const readme = Buffer.from("# Memo content\n\nPosts and media for hridhaan.me/memo, written by /admin. Don't edit by hand unless you mean it.\n").toString("base64");
  try {
    
    const tree = await gh("POST", "/repos/" + REPO + "/git/trees", {
      tree: [{ path: "README.md", mode: "100644", type: "blob", content: Buffer.from(readme, "base64").toString() }]
    });
    const c = await gh("POST", "/repos/" + REPO + "/git/commits", { message: "Memo: start content branch", tree: tree.sha, parents: [] });
    await gh("POST", "/repos/" + REPO + "/git/refs", { ref: "refs/heads/" + BRANCH, sha: c.sha });
    return c.sha;
  } catch (e) {
    
    await gh("PUT", "/repos/" + REPO + "/contents/README.md", { message: "Memo: first commit", content: readme, branch: BRANCH });
    return (await gh("GET", "/repos/" + REPO + "/git/ref/heads/" + BRANCH)).object.sha;
  }
}




function loadSeed() {
  try { return JSON.parse(fs.readFileSync(path.join(process.cwd(), "memo-seed.json"), "utf8")); }
  catch (e) { return { settings: {}, posts: [] }; }
}

async function readJSON(p, ref) {
  const buf = await store.read(p, ref);
  return buf ? JSON.parse(buf.toString("utf8")) : null;
}


async function getIndex(ref) {
  const idx = await readJSON("index.json", ref);
  if (idx) return { idx, seeded: false };
  const seed = loadSeed();
  return {
    idx: { settings: seed.settings || {}, posts: (seed.posts || []).map(meta) },
    seeded: true,
    seedPosts: seed.posts || []
  };
}

async function getPost(slug, ref) {
  const p = await readJSON("posts/" + slug + ".json", ref);
  if (p) return p;
  
  if (!(await getIndex(ref)).seeded) return null;
  return (loadSeed().posts || []).find(function (x) { return x.slug === slug; }) || null;
}


async function commit(files, message, current, base) {
  if (current.seeded) {
    for (const sp of current.seedPosts) {
      if (!files.some(function (f) { return f.path === "posts/" + sp.slug + ".json"; })) {
        files.push({ path: "posts/" + sp.slug + ".json", content: JSON.stringify(sp, null, 2) });
      }
    }
  }
  await store.write(files, message, base);
}


async function mutate(build, message) {
  for (let attempt = 0; ; attempt++) {
    const base = await store.head();
    const current = await getIndex(base || undefined);
    const out = await build(current, base || undefined);
    try {
      await commit(out.files, message(out), current, base || undefined);
      return out;
    } catch (e) {
      if (!e.conflict || attempt >= 4) throw e;
      await new Promise(function (r) { setTimeout(r, 100 + Math.random() * 300); });
    }
  }
}

function textOf(html) {
  return String(html || "")
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|h\d|li|blockquote|pre)>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, " ").trim();
}

function meta(p) {
  const text = textOf(p.html);
  const words = text ? text.split(" ").length : 0;
  const firstImg = /<img[^>]+src="([^"]+)"/i.exec(p.html || "");
  return {
    slug: p.slug,
    title: p.title || "Untitled",
    date: p.date,
    updated: p.updated || p.date,
    tags: p.tags || [],
    visibility: p.visibility || "public",
    pinned: Boolean(p.pinned),
    excerpt: p.excerpt || (text.length > 180 ? text.slice(0, 177).replace(/\s+\S*$/, "") + "…" : text),
    words,
    readMins: Math.max(1, Math.round(words / 220)),
    cover: firstImg ? firstImg[1] : null
  };
}

function sortPosts(list) {
  return list.slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
}

function slugify(s) {
  return String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "untitled";
}

function cleanTags(t) {
  return (Array.isArray(t) ? t : String(t || "").split(","))
    .map(function (x) { return String(x).trim().toLowerCase().replace(/[^a-z0-9 _-]/g, "").slice(0, 24); })
    .filter(Boolean).slice(0, 8);
}


function scrub(html) {
  let safe = String(html || "");
  safe = safe.replace(/<iframe\b([^>]*)><\/iframe>/gi, function (tag, attrs) {
    const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attrs);
    if (!src) return "";
    let u;
    try { u = new URL(src[1]); } catch (e) { return ""; }
    const host = u.hostname.toLowerCase();
    const allowed = u.protocol === "https:" &&
      ((host === "www.youtube-nocookie.com" && u.pathname.startsWith("/embed/")) ||
       (host === "player.vimeo.com" && u.pathname.startsWith("/video/")));
    if (!allowed) return "";
    return '<iframe src="' + esc(u.href) + '" title="Embedded video" loading="lazy" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>';
  });
  return safe
    .replace(/<(script|style|object|embed|form|noscript)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<\/?(script|style|object|embed|form|noscript|meta|link|base)\b[^>]*>/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
}



function secret() {
  return process.env.MEMO_SECRET ||
    crypto.createHash("sha256").update("memo|" + (process.env.MEMO_PASSWORD || "") + "|" + (process.env.GITHUB_TOKEN || "")).digest("hex");
}

function sign(exp) {
  return crypto.createHmac("sha256", secret()).update("memo-admin|" + exp).digest("hex");
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function authed(req) {
  const h = req.headers.authorization || "";
  const m = /^Bearer (\d+)\.([a-f0-9]{64})$/.exec(h);
  if (!m || !process.env.MEMO_PASSWORD) return false;
  if (Number(m[1]) < Date.now()) return false;
  return safeEqual(sign(m[1]), m[2]);
}




function esc(s) {
  return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function jsonForScript(o) {
  return JSON.stringify(o).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

function absolutize(u) {
  if (!u) return u;
  return /^https?:/i.test(u) ? u : SITE + (u.startsWith("/") ? "" : "/") + u;
}

function publicIndex(idx) {
  return {
    settings: idx.settings || {},
    posts: sortPosts(idx.posts.filter(function (p) { return p.visibility === "public"; }))
  };
}

async function renderPage(res, slug) {
  let tpl;
  try { tpl = fs.readFileSync(path.join(process.cwd(), "blog.html"), "utf8"); }
  catch (e) { res.status(500).send("blog.html missing from the function bundle"); return; }

  // if GitHub is having a moment, still serve the shell; the page retries from the browser
  let idx;
  try { idx = (await getIndex()).idx; }
  catch (e) { console.error(e); const seed = loadSeed(); idx = { settings: seed.settings || {}, posts: (seed.posts || []).map(meta) }; }
  const data = { index: publicIndex(idx), post: null, slug: slug || "" };
  let title = "Memo — Hridhaan Sahay";
  let desc = "Notes, logs and half-finished thoughts by Hridhaan Sahay.";
  let image = SITE + "/assets/img/memo-preview.svg";
  let status = 200;

  if (slug) {
    let p = null;
    try { p = await getPost(slug); } catch (e) { console.error(e); }
    if (p && p.visibility !== "draft") {
      const m = meta(p);
      data.post = Object.assign({}, m, { html: p.html });
      title = m.title + " — Memo";
      desc = m.excerpt;
      // Use the same Memo preview artwork for every note link preview.
    } else {
      status = 404;
      title = "Not found — Memo";
    }
  }

  const url = SITE + "/memo" + (slug ? "/" + slug : "");
  const head = [
    "<title>" + esc(title) + "</title>",
    '<meta name="description" content="' + esc(desc) + '">',
    '<link rel="canonical" href="' + esc(url) + '">',
    '<meta property="og:title" content="' + esc(title) + '">',
    '<meta property="og:description" content="' + esc(desc) + '">',
    '<meta property="og:url" content="' + esc(url) + '">',
    '<meta property="og:type" content="' + (data.post ? "article" : "website") + '">',
    '<meta property="og:site_name" content="Memo">',
    image ? '<meta property="og:image" content="' + esc(absolutize(image)) + '">' : "",
    '<meta name="twitter:card" content="summary_large_image">',
    '<meta name="twitter:image" content="' + esc(absolutize(image)) + '">',
    data.post && data.post.visibility === "unlisted" ? '<meta name="robots" content="noindex">' : ""
  ].filter(Boolean).join("\n  ");

  const html = tpl
    .replace(/<title>[\s\S]*?<\/title>/, head)
    .replace("<!--MEMO_DATA-->", '<script id="memo-data" type="application/json">' + jsonForScript(data) + "</script>");

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=15, stale-while-revalidate=300");
  res.status(status).send(html);
}

async function renderRSS(res) {
  const { idx } = await getIndex();
  const posts = publicIndex(idx).posts.slice(0, 30);
  const items = [];
  for (const m of posts) {
    const p = await getPost(m.slug);
    const body = String(p && p.html || "").replace(/(src|href)="\/(?!\/)/g, '$1="' + SITE + "/");
    items.push(
      "<item><title>" + esc(m.title) + "</title>" +
      "<link>" + SITE + "/memo/" + m.slug + "</link>" +
      '<guid isPermaLink="true">' + SITE + "/memo/" + m.slug + "</guid>" +
      "<pubDate>" + new Date(m.date).toUTCString() + "</pubDate>" +
      m.tags.map(function (t) { return "<category>" + esc(t) + "</category>"; }).join("") +
      "<description>" + esc(m.excerpt) + "</description>" +
      "<content:encoded><![CDATA[" + body.replace(/]]>/g, "]]]]><![CDATA[>") + "]]></content:encoded></item>"
    );
  }
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom"><channel>' +
    "<title>Memo — Hridhaan Sahay</title><link>" + SITE + "/blog</link>" +
    '<atom:link href="' + SITE + '/memo/rss.xml" rel="self" type="application/rss+xml"/>' +
    "<description>Notes, logs and half-finished thoughts by Hridhaan Sahay.</description><language>en</language>" +
    items.join("") + "</channel></rss>";
  res.setHeader("Content-Type", "application/rss+xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=3600");
  res.status(200).send(xml);
}




function json(res, status, body, cache) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", cache || "no-store");
  res.status(status).send(JSON.stringify(body));
}

function configured() {
  return LOCAL || process.env.GITHUB_TOKEN;
}

export default async function handler(req, res) {
  const q = req.query || {};
  try {
    if (req.method === "GET") {
      if (q.page !== undefined) return await renderPage(res, q.page === "_index" ? "" : slugify(q.page) === q.page ? q.page : "");
      if (q.rss !== undefined) return await renderRSS(res);

      if (q.media) {
        const name = String(q.media);
        if (!/^[a-f0-9]{16}\.(svg|png|jpg|webp|gif|avif|pdf|mp4|webm)$/.test(name)) return json(res, 400, { error: "bad media name" });
        const buf = await store.read("media/" + name);
        if (!buf) return json(res, 404, { error: "not found" });
        res.setHeader("Content-Type", EXT_TYPES[name.split(".").pop()]);
        res.setHeader("X-Content-Type-Options", "nosniff");
        if (name.endsWith(".pdf")) res.setHeader("Content-Disposition", "inline; filename=\"memo-attachment.pdf\"");
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        return res.status(200).send(buf);
      }

      if (q.socials !== undefined) {
        const saved = await readJSON("socials.json");
        const links = Array.isArray(saved) ? saved : [
  {
    "id": "github",
    "name": "GitHub",
    "handle": "@hridhaan-s",
    "url": "https://github.com/hridhaan-s",
    "category": "Socials",
    "description": "Code and open source",
    "logo": "",
    "enabled": true,
    "order": 0
  },
  {
    "id": "linkedin",
    "name": "LinkedIn",
    "handle": "/in/hridhaan-sahay",
    "url": "https://www.linkedin.com/in/hridhaan-sahay",
    "category": "Socials",
    "description": "Professional network",
    "logo": "",
    "enabled": true,
    "order": 1
  },
  {
    "id": "youtube",
    "name": "YouTube",
    "handle": "@Astro-2HR",
    "url": "https://www.youtube.com/@Astro-2HR",
    "category": "Socials",
    "description": "Videos and astronomy",
    "logo": "",
    "enabled": true,
    "order": 2
  },
  {
    "id": "slack",
    "name": "Slack",
    "handle": "Hack Club",
    "url": "https://hackclub.enterprise.slack.com/team/U0A1984JZBM",
    "category": "Socials",
    "description": "Hack Club community",
    "logo": "",
    "enabled": true,
    "order": 3
  },
  {
    "id": "email",
    "name": "General",
    "handle": "hi@hridhaan.me",
    "url": "mailto:hi@hridhaan.me",
    "category": "Email",
    "description": "General enquiries",
    "logo": "",
    "enabled": true,
    "order": 4
  },
  {
    "id": "memo",
    "name": "Memo",
    "handle": "hridhaan.me/memo",
    "url": "https://hridhaan.me/memo",
    "category": "Elsewhere",
    "description": "Notes and writing",
    "logo": "",
    "enabled": true,
    "order": 5
  },
  {
    "id": "projects",
    "name": "Projects",
    "handle": "hridhaan.me/projects",
    "url": "https://hridhaan.me/projects",
    "category": "Elsewhere",
    "description": "Things I've built",
    "logo": "",
    "enabled": true,
    "order": 6
  },
  {
    "id": "astrophotography",
    "name": "Astrophotography",
    "handle": "hridhaan.me/astrophotography",
    "url": "https://hridhaan.me/astrophotography",
    "category": "Elsewhere",
    "description": "Night-sky photography",
    "logo": "",
    "enabled": true,
    "order": 7
  }
];
        return json(res, 200, { links: links.filter(x => x && x.enabled !== false).sort((a, b) => (a.order || 0) - (b.order || 0)) }, "public, s-maxage=30, stale-while-revalidate=300");
      }

      if (q.list !== undefined) {
        const { idx } = await getIndex();
        return json(res, 200, publicIndex(idx), "public, s-maxage=15, stale-while-revalidate=300");
      }

      if (q.post) {
        const p = await getPost(String(q.post));
        if (!p || p.visibility === "draft") return json(res, 404, { error: "not found" });
        return json(res, 200, Object.assign(meta(p), { html: p.html }), "public, s-maxage=15, stale-while-revalidate=300");
      }

      if (q.admin) {
        if (!authed(req)) return json(res, 401, { error: "Log in again." });
        if (q.admin === "socials") {
          const saved = await readJSON("socials.json");
          const links = Array.isArray(saved) ? saved : [
  {
    "id": "github",
    "name": "GitHub",
    "handle": "@hridhaan-s",
    "url": "https://github.com/hridhaan-s",
    "category": "Socials",
    "description": "Code and open source",
    "logo": "",
    "enabled": true,
    "order": 0
  },
  {
    "id": "linkedin",
    "name": "LinkedIn",
    "handle": "/in/hridhaan-sahay",
    "url": "https://www.linkedin.com/in/hridhaan-sahay",
    "category": "Socials",
    "description": "Professional network",
    "logo": "",
    "enabled": true,
    "order": 1
  },
  {
    "id": "youtube",
    "name": "YouTube",
    "handle": "@Astro-2HR",
    "url": "https://www.youtube.com/@Astro-2HR",
    "category": "Socials",
    "description": "Videos and astronomy",
    "logo": "",
    "enabled": true,
    "order": 2
  },
  {
    "id": "slack",
    "name": "Slack",
    "handle": "Hack Club",
    "url": "https://hackclub.enterprise.slack.com/team/U0A1984JZBM",
    "category": "Socials",
    "description": "Hack Club community",
    "logo": "",
    "enabled": true,
    "order": 3
  },
  {
    "id": "email",
    "name": "General",
    "handle": "hi@hridhaan.me",
    "url": "mailto:hi@hridhaan.me",
    "category": "Email",
    "description": "General enquiries",
    "logo": "",
    "enabled": true,
    "order": 4
  },
  {
    "id": "memo",
    "name": "Memo",
    "handle": "hridhaan.me/memo",
    "url": "https://hridhaan.me/memo",
    "category": "Elsewhere",
    "description": "Notes and writing",
    "logo": "",
    "enabled": true,
    "order": 5
  },
  {
    "id": "projects",
    "name": "Projects",
    "handle": "hridhaan.me/projects",
    "url": "https://hridhaan.me/projects",
    "category": "Elsewhere",
    "description": "Things I've built",
    "logo": "",
    "enabled": true,
    "order": 6
  },
  {
    "id": "astrophotography",
    "name": "Astrophotography",
    "handle": "hridhaan.me/astrophotography",
    "url": "https://hridhaan.me/astrophotography",
    "category": "Elsewhere",
    "description": "Night-sky photography",
    "logo": "",
    "enabled": true,
    "order": 7
  }
];
          return json(res, 200, { links: links.slice().sort((a, b) => (a.order || 0) - (b.order || 0)) });
        }
        if (q.admin === "list") {
          const { idx } = await getIndex();
          return json(res, 200, { settings: idx.settings || {}, posts: sortPosts(idx.posts), repo: LOCAL ? "local folder" : REPO + "@" + BRANCH });
        }
        if (q.admin === "post") {
          const p = await getPost(String(q.slug || ""));
          return p ? json(res, 200, p) : json(res, 404, { error: "not found" });
        }
      }
      return json(res, 400, { error: "unknown request" });
    }

    if (req.method !== "POST") return json(res, 405, { error: "method not allowed" });

    let body = req.body || {};
    if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }

    if (body.action === "login") {
      if (!process.env.MEMO_PASSWORD) return json(res, 500, { error: "MEMO_PASSWORD isn't set on the server." });
      const given = crypto.createHash("sha256").update(String(body.password || "")).digest();
      const real = crypto.createHash("sha256").update(process.env.MEMO_PASSWORD).digest();
      if (!crypto.timingSafeEqual(given, real)) {
        await new Promise(function (r) { setTimeout(r, 900); });   
        return json(res, 401, { error: "Wrong password." });
      }
      const exp = Date.now() + 30 * 24 * 3600 * 1000;
      return json(res, 200, { token: exp + "." + sign(exp), expires: exp, configured: Boolean(configured()) });
    }

    if (!authed(req)) return json(res, 401, { error: "Log in again." });
    if (!configured()) return json(res, 500, { error: "GITHUB_TOKEN isn't set on the server, so nothing can be saved." });

    if (body.action === "socials") {
      if (!Array.isArray(body.links) || body.links.length > 100) return json(res, 400, { error: "Provide up to 100 social links." });
      const links = body.links.map(function (item, index) {
        const name = String(item.name || "").trim().slice(0, 48);
        const url = String(item.url || "").trim().slice(0, 2048);
        const logo = String(item.logo || "").trim().slice(0, 2048);
        const category = String(item.category || "Social").trim().slice(0, 24);
        if (!name || !/^(https:\/\/|mailto:)/i.test(url)) throw new Error("Each link needs a name and a valid HTTPS or email URL.");
        if (logo && !(/^\/api\/memo\?media=[a-f0-9]{16}\.(svg|png|jpg|webp|gif|avif)$/i.test(logo) || /^https:\/\//i.test(logo))) throw new Error("Logo must be an uploaded image or HTTPS image URL.");
        return {
          id: String(item.id || crypto.randomBytes(8).toString("hex")).replace(/[^a-z0-9_-]/gi, "").slice(0, 40),
          name, handle: String(item.handle || "").trim().slice(0, 80), url,
          category: category || "Social", description: String(item.description || "").trim().slice(0, 120),
          logo, enabled: item.enabled !== false, order: index
        };
      });
      await store.write([{ path: "socials.json", content: JSON.stringify(links, null, 2) }], "Socials: update public links");
      return json(res, 200, { ok: true, links });
    }

    if (body.action === "upload") {
      const ext = MEDIA_TYPES[body.type];
      if (!ext) return json(res, 400, { error: "Supported uploads: PNG, JPEG, WebP, GIF, AVIF and PDF." });
      const buf = Buffer.from(String(body.data || ""), "base64");
      if (!buf.length) return json(res, 400, { error: "Empty image." });
      if (body.type === "image/svg+xml") {
        const svg = buf.toString("utf8");
        if (!/^\s*<svg[\s>]/i.test(svg) || /<!DOCTYPE|<!ENTITY|<\s*(script|foreignObject|iframe|object|embed)\b|\bon[a-z]+\s*=|(?:href|xlink:href)\s*=\s*["']\s*(?:https?:|\/\/|javascript:|data:)|url\s*\(/i.test(svg)) {
          return json(res, 400, { error: "This SVG contains unsupported or unsafe content. Export a simple standalone SVG logo." });
        }
      }

      if (buf.length > MAX_UPLOAD) return json(res, 413, { error: "File is over the 4 MB upload limit." });
      const name = crypto.createHash("sha256").update(buf).digest("hex").slice(0, 16) + "." + ext;
      if (!(await store.read("media/" + name))) {
        await store.write([{ path: "media/" + name, content: buf }], "Memo: add image " + name);
      }
      return json(res, 200, { url: "/api/memo?media=" + name, name });
    }

    function indexFile(idx) {
      return { path: "index.json", content: JSON.stringify({ settings: idx.settings || {}, posts: sortPosts(idx.posts) }, null, 2) };
    }

    if (body.action === "save") {
      const input = body.post || {};
      const title = String(input.title || "").trim().slice(0, 200) || "Untitled";
      const original = input.originalSlug ? slugify(input.originalSlug) : null;

      const out = await mutate(async function (current, base) {
        const idx = current.idx;
        let slug = slugify(input.slug || title);
        
        const taken = function (s) { return idx.posts.some(function (p) { return p.slug === s && s !== original; }); };
        if (taken(slug)) {
          let n = 2;
          while (taken(slug + "-" + n)) n++;
          slug = slug + "-" + n;
        }

        const prev = original ? (await getPost(original, base)) : null;
        const now = new Date().toISOString();
        const post = {
          slug,
          title,
          date: /^\d{4}-\d{2}-\d{2}/.test(input.date || "") ? String(input.date).slice(0, 10) : (prev && prev.date) || now.slice(0, 10),
          updated: now,
          tags: cleanTags(input.tags),
          visibility: ["public", "unlisted", "draft"].indexOf(input.visibility) !== -1 ? input.visibility : "draft",
          pinned: Boolean(input.pinned),
          excerpt: String(input.excerpt || "").trim().slice(0, 300),
          html: scrub(input.html)
        };

        const m = meta(post);
        idx.posts = idx.posts.filter(function (p) { return p.slug !== slug && p.slug !== original; });
        idx.posts.push(m);

        const files = [{ path: "posts/" + slug + ".json", content: JSON.stringify(post, null, 2) }, indexFile(idx)];
        if (original && original !== slug) files.push({ path: "posts/" + original + ".json", delete: true });
        if (current.seeded) current.seedPosts = current.seedPosts.filter(function (s) { return s.slug !== original && s.slug !== slug; });
        return { files, post, meta: m, isUpdate: Boolean(prev) };
      }, function (o) { return (o.isUpdate ? "Memo: update " : "Memo: new ") + o.post.slug; });

      return json(res, 200, { ok: true, post: out.post, meta: out.meta });
    }

    if (body.action === "delete") {
      const slug = slugify(body.slug);
      await mutate(async function (current) {
        const idx = current.idx;
        idx.posts = idx.posts.filter(function (p) { return p.slug !== slug; });
        if (current.seeded) current.seedPosts = current.seedPosts.filter(function (s) { return s.slug !== slug; });
        return { files: [{ path: "posts/" + slug + ".json", delete: true }, indexFile(idx)] };
      }, function () { return "Memo: delete " + slug; });
      return json(res, 200, { ok: true });
    }

    if (body.action === "settings") {
      const s = body.settings || {};
      const out = await mutate(async function (current) {
        const idx = current.idx;
        const next = Object.assign({}, idx.settings);
        if (Object.prototype.hasOwnProperty.call(s, "intro")) next.intro = scrub(s.intro).slice(0, 20000);
        if (typeof s.accent === "string" && /^#[0-9a-fA-F]{6}$/.test(s.accent)) next.accent = s.accent.toLowerCase();
        idx.settings = next;
        return { files: [indexFile(idx)], settings: idx.settings };
      }, function () { return "Memo: update settings"; });
      return json(res, 200, { ok: true, settings: out.settings });
    }

    return json(res, 400, { error: "unknown action" });
  } catch (e) {
    console.error(e);
    return json(res, 500, { error: e.message || "Server error" });
  }
}
