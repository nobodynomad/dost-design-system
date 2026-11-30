function dostCopyKey(value) {
  return value.replaceAll('\u00ad', '').trim().replace(/\s+/g, ' ');
}

function translateDost(value) {
  if (document.documentElement.lang !== 'uz') return value;
  const key = dostCopyKey(value);
  const price = /^от ([\d ]+) сум$/.exec(key);
  if (price) return price[1].replaceAll(' ', '\u00a0') + '\u00a0so‘mdan';
  return Object.hasOwn(dostUzCopy, key) ? value.replace(value.trim(), () => dostUzCopy[key]) : value;
}

function applyDostCopy(root) {
  for (const item of root.querySelectorAll('p, label, dt')) {
    const parts = dostUzMarkup[dostCopyKey(item.textContent)];
    if (!Array.isArray(parts) || parts.some(part => typeof part === 'number' && !item.children[part])) continue;
    const children = [...item.children];
    item.replaceChildren(...parts.map(part => typeof part === 'number' ? children[part] : part));
  }

  const text = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = text.nextNode(); node; node = text.nextNode()) {
    if (!node.parentElement?.closest('script, style')) node.data = translateDost(node.data);
  }

  const attributes = ['alt', 'aria-label', 'aria-description', 'aria-roledescription', 'title', 'placeholder',
    'data-required-message', 'data-format-message', 'content'];
  for (const item of root.querySelectorAll(attributes.map(name => `[${name}]`).join(','))) {
    for (const name of attributes) {
      if (item.hasAttribute(name)) item.setAttribute(name, translateDost(item.getAttribute(name)));
    }
  }
  root.querySelectorAll('template').forEach(template => applyDostCopy(template.content));
}

function dostDocumentInLanguage(name, language) {
  return name.replace(/^(dost-(?:privacy|offer))(?:-uz)?\.html$/, `$1${language === 'uz' ? '-uz' : ''}.html`);
}

function dostLinkInLanguage(href, language) {
  if (href.startsWith('#page=')) {
    const route = new URLSearchParams(href.slice(1));
    route.set('page', dostDocumentInLanguage(route.get('page'), language));
    if (language === 'uz') route.set('lang', language);
    else route.delete('lang');
    return '#' + route;
  }
  const local = /^(dost-[a-z-]+\.html)(?=[?#]|$)/.exec(href);
  if (local) {
    const url = new URL(href, location.href);
    if (language === 'uz') url.searchParams.set('lang', language);
    else url.searchParams.delete('lang');
    return dostDocumentInLanguage(local[1], language) + url.search + url.hash;
  }
  if (/^https:\/\/(?:www\.)?dostauto\.uz\//.test(href) && href.includes('lang=ru') && language === 'uz') {
    const url = new URL(href);
    url.searchParams.set('lang', language);
    return url.href;
  }
  return href;
}

function initDostLanguage() {
  const bundled = document.getElementById('site-data') !== null;
  const route = new URLSearchParams(bundled ? location.hash.slice(1) : location.search);
  const page = (bundled ? route.get('page') : location.pathname.split('/').at(-1)) || 'dost-home.html';
  const selected = route.get('lang');
  const language = selected === 'ru' || selected === 'uz' ? selected : document.documentElement.lang;

  function switchHref(nextLanguage) {
    if (bundled) {
      const target = new URLSearchParams(route);
      target.set('page', dostDocumentInLanguage(page, nextLanguage));
      target.set('lang', nextLanguage);
      return '#' + target;
    }
    const url = new URL(location.href);
    if (url.pathname.endsWith('.html')) {
      url.pathname = url.pathname.slice(0, url.pathname.lastIndexOf('/') + 1) + dostDocumentInLanguage(page, nextLanguage);
    }
    url.searchParams.set('lang', nextLanguage);
    return url.href;
  }

  if (dostDocumentInLanguage(page, language) !== page) {
    location.replace(switchHref(language));
    return;
  }

  document.documentElement.lang = language;
  if (language === 'uz') {
    applyDostCopy(document);
    document.querySelectorAll('.legal-document article').forEach(article => { article.lang = 'uz'; });
    document.querySelectorAll('.legal-related a[lang="ru"]').forEach(link => { link.lang = link.hreflang = 'uz'; });
    document.querySelectorAll('form[role="search"] [name="lang"]').forEach(input => { input.value = 'uz'; });
  }

  for (const link of document.querySelectorAll('a[href]')) {
    const linkLanguage = link.closest('.legal-language') ? link.hreflang || language : language;
    const href = link.getAttribute('href');
    const localized = dostLinkInLanguage(href, linkLanguage);
    if (localized !== href) link.setAttribute('href', localized);
  }

  const summary = document.querySelector('.site-language summary');
  summary.firstChild.textContent = language.toUpperCase() + ' ';
  summary.setAttribute('aria-label', language === 'uz' ? 'Sayt tili, o‘zbekcha' : 'Язык сайта, русский');
  document.querySelector('.site-language__options').replaceChildren(...Object.entries({ ru: 'Русский', uz: 'O‘zbekcha' })
    .map(([code, label]) => {
      const active = code === language;
      const item = document.createElement(active ? 'span' : 'a');
      item.lang = code;
      item.textContent = label;
      if (active) item.setAttribute('aria-current', 'true');
      else {
        item.hreflang = code;
        item.href = switchHref(code);
      }
      return item;
    }));
}

initDostLanguage();

const header = document.querySelector('.site-header');
const menu = header.querySelector('.site-menu');
const compact = window.matchMedia('(max-width: 82.5rem)');

function resetNavigation() {
  header.querySelectorAll('details[open]').forEach(item => { item.open = false; });
  menu.open = !compact.matches;
}

resetNavigation();
compact.addEventListener('change', resetNavigation);

function closeOutside(event) {
  for (const item of header.querySelectorAll('details[open]')) {
    if (item === menu && !compact.matches) continue;
    if (!item.contains(event.target)) item.open = false;
  }
}

document.addEventListener('click', closeOutside);
document.addEventListener('focusin', event => {
  closeOutside(event);
  if (event.target instanceof Element && event.target.matches('.home-tabs .tabs__trigger:focus-visible')) {
    event.target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
});

document.addEventListener('tabs:change', event => {
  if (event.target instanceof Element && event.target.classList.contains('home-tabs')) {
    event.detail?.trigger?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
});

const cardRows = document.querySelectorAll('.specifications, .service-topics, .dealers-program__list, .special-benefits');
function updateCardRows() {
  cardRows.forEach(row => {
    if (row.scrollWidth > row.clientWidth + 1) row.setAttribute('tabindex', '0');
    else row.removeAttribute('tabindex');
  });
}
if (cardRows.length) {
  updateCardRows();
  window.addEventListener('resize', updateCardRows);
}

header.addEventListener('click', event => {
  const link = event.target.closest('a[href^="#"]');
  if (link && link.getAttribute('href') !== '#models-catalog') resetNavigation();
});

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  const search = header.querySelector('#site-search');
  if (search.matches(':popover-open')) {
    event.preventDefault();
    search.hidePopover();
    return;
  }
  const panel = header.querySelector('.models-menu[open], .site-language[open]')
    || (compact.matches && menu.open ? menu : null);
  if (panel) {
    panel.open = false;
    panel.querySelector('summary').focus();
  }
});
