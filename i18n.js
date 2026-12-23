// i18n.js — UI text in 21 languages.
//
// The Chinese text is the key, so the game code stays readable (tr = translate):
//   tr('中柱！')                     → "Off the post!"
//   tr('第 {n} 关', { n: 3 })        → "Level 3"
// Translations live in lang/<code>.json as { "中文原文": "translation" }. A missing key falls back to Chinese.
// Static HTML: an element with data-t gets its own text translated; data-t-aria translates aria-label.
//
// Language: ?lang=xx (the makegame.store player passes it), else the browser language, else English.

export const LANGS = [
  'zh',
  'en',
  'ja',
  'ko',
  'es',
  'pt',
  'fr',
  'de',
  'ar',
  'hi',
  'ms',
  'id',
  'fil',
  'tr',
  'it',
  'ru',
  'pl',
  'uk',
  'vi',
  'th',
  'fa',
];
const HTML_LANG = { zh: 'zh-CN', fil: 'tl' };

// The deploy build folds the default translation into its entry script. A
// source checkout needs no bundler and continues to request lang/en.json.
/* global __RANGE_EN__ */
const english = typeof __RANGE_EN__ === 'undefined' ? null : JSON.parse(__RANGE_EN__);
let dict = {};
export let lang = 'zh';

function pick() {
  const wanted = [
    new URLSearchParams(location.search).get('lang'),
    ...(navigator.languages || [navigator.language]),
  ];
  for (const raw of wanted) {
    if (!raw) continue;
    const code = raw.toLowerCase();
    if (code === 'tl' || code.startsWith('tl-')) return 'fil';
    if (code === 'in') return 'id'; // old Android code for Indonesian
    const base = code.split('-')[0];
    if (LANGS.includes(base)) return base;
  }
  return 'en';
}

/** Choose the language and load its table. Call once, before any tr(). */
export async function loadLang() {
  lang = pick();
  if (lang === 'en' && english) {
    dict = english;
  } else if (lang !== 'zh') {
    // A stalled translation must not leave an otherwise ready menu inert.
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 3500);
    try {
      const response = await fetch(new URL(`./lang/${lang}.json`, import.meta.url), {
        signal: controller.signal,
        priority: 'high',
      });
      if (!response.ok) throw new Error('Missing translation');
      const data = await response.json();
      if (typeof data?.['暂停'] !== 'string') throw new Error('Invalid translation');
      dict = data;
    } catch {
      dict = english || {};
      lang = english ? 'en' : 'zh';
    } finally {
      clearTimeout(deadline);
    }
  }
  document.documentElement.lang = HTML_LANG[lang] || lang;
  return lang;
}

/** Translate one string; {name} placeholders are filled from vars. */
export function tr(key, vars) {
  let s = dict[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  return s;
}

/** Translate the static markup once at start-up. */
export function translateDOM(root = document) {
  for (const el of root.querySelectorAll('[data-t]')) el.textContent = tr(el.textContent.trim());
  for (const el of root.querySelectorAll('[data-t-aria]')) el.setAttribute('aria-label', tr(el.dataset.tAria));
}

/** Long translations: keep one line and shrink the font until the text fits its box. */
export function fitText(elements) {
  for (const el of elements) {
    if (!el.clientWidth) continue;
    el.style.removeProperty('font-size');
    el.style.whiteSpace = 'nowrap';
    // 用文字本身的宽度来量：从右往左的文字溢出在左边，scrollWidth 量不到
    const range = document.createRange();
    range.selectNodeContents(el);
    const cs = getComputedStyle(el);
    const room = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const tooWide = () => range.getBoundingClientRect().width > room + 1;
    let size = parseFloat(cs.fontSize);
    for (let i = 0; i < 20 && tooWide(); i++) el.style.fontSize = (size *= 0.94) + 'px';
  }
}
