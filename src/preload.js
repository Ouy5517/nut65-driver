'use strict';

const HIDE_PATTERNS = [/ICP备/, /公安备案/, /第三方键盘支持查询/, /跳转到屏幕修改网站/];
const MENU_PAGES = [['/', '改键', 'Ctrl+1'], ['/lighting.html', '灯效', 'Ctrl+2']];

function mountNavigation() {
  const bar = document.createElement('header');
  bar.className = 'nut-bar';
  bar.innerHTML = '<div class="nut-bar-inner">' +
    '<div class="nut-brand"><span class="nut-mark" aria-hidden="true"></span>NUT65</div>' +
    '<nav class="nut-nav" aria-label="工作区"></nav></div>';

  const nav = bar.querySelector('nav');
  for (const [path, label, shortcut] of MENU_PAGES) {
    const link = document.createElement('a');
    link.href = path;
    link.textContent = label;
    link.title = shortcut;
    if (path === '/') link.setAttribute('aria-current', 'page');
    nav.append(link);
  }
  document.body.prepend(bar);
}

function cleanText(element) {
  if (!element || element.children.length > 2) return;
  const text = element.textContent.trim();
  if (text.length > 40) return;
  const homeLink = element.matches('a[href^="http"]') && /^HOME$/i.test(text);
  element.toggleAttribute('data-nut-hidden', homeLink || HIDE_PATTERNS.some(pattern => pattern.test(text)));
}

function cleanAddedContent(records) {
  const selector = 'a, span, div, p, button, center, footer';
  for (const {target, addedNodes} of records) {
    const parent = target.nodeType === Node.TEXT_NODE ? target.parentElement : target;
    if (parent?.matches(selector)) cleanText(parent);
    for (const node of addedNodes) {
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      if (node.matches(selector)) cleanText(node);
      node.querySelectorAll(selector).forEach(cleanText);
    }
  }
}

function updateSearchHelp() {
  const searching = document.querySelector('[data-nut-searching="true"]');
  const existing = document.querySelector('.nut-search-help');
  if (!searching) {
    existing?.remove();
    return;
  }
  if (existing?.previousElementSibling === searching) return;
  existing?.remove();

  const help = document.createElement('div');
  help.className = 'nut-search-help';
  help.innerHTML = '<span>请确认 USB 已连接，并按 Fn+T 切到有线模式。</span><button type="button">重新搜索</button>';
  help.querySelector('button').addEventListener('click', () => location.reload());
  searching.after(help);
}

window.addEventListener('DOMContentLoaded', () => {
  if (location.hostname !== '127.0.0.1' || location.pathname === '/lighting.html') return;
  document.documentElement.setAttribute('data-nut-via', '');
  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = '/desktop.css';
  document.head.append(stylesheet);

  mountNavigation();
  const root = document.getElementById('root');
  if (!root) return;

  cleanAddedContent([{target: root, addedNodes: [root]}]);
  updateSearchHelp();
  const observer = new MutationObserver(records => {
    cleanAddedContent(records);
    updateSearchHelp();
  });
  observer.observe(root, {
    childList: true, characterData: true, subtree: true,
    attributes: true, attributeFilter: ['data-nut-searching'],
  });
});
