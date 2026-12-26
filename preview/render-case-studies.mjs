// Render trusted, repository-authored case studies into the isolated static preview.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const source = join(root, 'case-studies');
const output = join(root, 'case-study-site');
const check = process.argv.includes('--check');
const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const back = '<header class="site-head" id="live-style-header"><nav class="header-back" aria-label="Studio"><a class="back" href="/studio"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7M5 12h14"/></svg><span>Back to home</span></a></nav></header>';

for (const file of readdirSync(source).filter(file => /^[a-z0-9-]+\.json$/.test(file))) {
  const {title, bannerHtml, heroHtml, chapters} = JSON.parse(readFileSync(join(source,file),'utf8'));
  const ids = new Set();
  for (const chapter of chapters) {
    if (!/^[a-z0-9-]+$/.test(chapter.id) || ids.has(chapter.id)) throw Error('Invalid chapter ID: '+chapter.id);
    ids.add(chapter.id);
  }
  const nav = chapters.map(({id,label}) => '<a href="#'+id+'" aria-label="'+escape(label)+'"><span class="nav-mark" aria-hidden="true"></span><span class="nav-label">'+escape(label)+'</span></a>').join('');
  const article = chapters.map(({id,className,label,html}) => '<section id="'+id+'" class="'+escape(className)+'" data-nav-label="'+escape(label)+'">'+html+'</section>').join('');
  const document = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'self\'; script-src \'self\'; img-src \'self\'; font-src \'self\'; base-uri \'none\'; form-action \'none\'"><title>'+escape(title)+'</title><link rel="stylesheet" href="./case-study.css"></head><body class="mode-a">'+back+'<main class="body-wrap" id="top"><div class="hero-art case-banner">'+bannerHtml+'</div><div class="case-surface">'+heroHtml+'<div class="layout"><nav class="toc" aria-label="Case study chapters">'+nav+'</nav><article class="article">'+article+'</article></div></div></main><script src="./case-study.js" defer></script></body></html>\n';
  const target = join(output,file.replace(/\.json$/,'.html'));
  if (check) {
    if (readFileSync(target,'utf8') !== document) throw Error('Generated preview is stale: '+file);
  } else writeFileSync(target,document);
  console.log((check?'Verified ':'Rendered ')+file);
}
