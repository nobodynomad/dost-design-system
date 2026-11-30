// Build the standalone guide from the palette and stylesheet used by the site.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const theme = new URL('www/themes/morph/', root);
const require = createRequire(new URL('package.json', theme));
const sass = require('sass');
const postcss = require('postcss');
const read = file => readFileSync(file, 'utf8');
const uri = (file, mime) => 'data:' + mime + ';base64,' + readFileSync(file).toString('base64');
const cssFile = new URL('assets/styles/main.css', theme);
const stage = process.env.MORPH_PALETTE_STAGE && pathToFileURL(process.env.MORPH_PALETTE_STAGE + '/');
const styleSource = stage ? new URL('styles/', stage) : new URL('src/styles/', theme);
const sheet = postcss.parse(read(stage ? new URL('main.css', stage) : cssFile));
const roles = new Map();
const shadows = new Map();
const componentAliases = new Map();
const tokenRules = new Set();
sheet.walkDecls(/^--/, decl => {
  if (decl.prop.startsWith('--clr-') || decl.prop.startsWith('--shadow-')) {
    const tokens = decl.prop.startsWith('--clr-') ? roles : shadows;
    tokens.set(decl.prop, decl.value);
    tokenRules.add(decl.parent);
    return;
  }
  const role = decl.value.match(/^var\((--clr-[\w-]+)\)$/)?.[1];
  if (role) {
    if (!componentAliases.has(role)) componentAliases.set(role, new Set());
    componentAliases.get(role).add(decl.prop);
  }
});
const faces = sheet.nodes.filter(node => node.type === 'atrule' && node.name === 'font-face');

const hex = color => '#' + color.toSpace('rgb').channels.toArray()
  .map(value => Math.round(value).toString(16).padStart(2, '0')).join('').toUpperCase();
const scales = new Map();
const defaults = {};
const assignments = {};
const roleShades = {};
const placements = {};
function readRoleShades(map, prefix = '--clr') {
  for (const [key, value] of map.contents) {
    const name = prefix + '-' + (key instanceof sass.SassNumber ? key.value : key.text);
    if (value instanceof sass.SassMap) readRoleShades(value, name);
    else if (value instanceof sass.SassList) {
      const [family, step] = value.asList.toArray();
      roleShades[name] = [family.text, step.value];
    }
  }
}
const typography = sass.compileString('@use "base/typography"; @use "abstracts/tokens/theme-default" as theme; @use "abstracts/tokens/palette-assignments" as palette; $_: read-scales(theme.$theme-default-base-colors, theme.$original-scales, theme.$role-shades, palette.$assignments);', {
  loadPaths: [fileURLToPath(styleSource)], style: 'compressed',
  functions: { 'read-scales($map, $original, $bindings, $assigned)'([map, original, bindings, assigned]) {
    readRoleShades(bindings);
    for (const [group, shades] of original.contents) {
      defaults[group.text] = Object.fromEntries([...shades.contents].map(([step, color]) => [step.value, hex(color)]));
    }
    for (const [token, shade] of assigned.assertMap().contents) {
      const [family, step] = shade.asList.toArray();
      assignments[token.text] = [family.text, step.value];
    }
    for (const [group, shades] of map.contents) {
      const steps = new Map();
      for (const [step, color] of shades.contents) {
        if (step instanceof sass.SassNumber) steps.set(step.value, hex(color));
      }
      scales.set(group.text, steps);
    }
    return sass.sassNull;
  } },
});

function roleColor(role) {
  const raw = roles.get(role);
  assert.ok(raw, 'Missing theme role ' + role);
  if (raw.startsWith('#')) return raw.replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3').toUpperCase();
  let value;
  sass.compileString('$_: read-color(' + raw + ');', { functions: {
    'read-color($color)'([color]) { value = hex(color); return sass.sassNull; },
  } });
  return value;
}

function ramp(group, tags) {
  const captions = {};
  for (const [token, label] of tags) {
    const [family, step] = placements['--clr-' + token];
    if (family === group) (captions[step] ??= []).push(label);
  }
  const aliases = new Map(group === 'neutral' ? [[0, 'white'], [13, 'black']] : []);
  const tiles = [...scales.get(group)].map(([step, color]) =>
    '<li id="shade-' + group + '-' + step + '" data-step="' + step + '"><i aria-hidden="true" style="--ink:' + color + '"></i>' +
    '<a href="#tokens" data-lookup-color="' + color + '" aria-label="Токены цвета ' + color + '"><code>' + color + '</code></a><small>' +
    step + (captions[step] ? ' · ' + captions[step].join(', ') : '') + (aliases.has(step) ? ' · ' + aliases.get(step) : '') + '</small></li>');
  return '<ol class="ramp-strip" aria-label="Шкала ' + group + '" data-scale="' + group + '">' + tiles.join('') + '</ol>';
}

function swatch(role, label, group) {
  const value = roleColor(role);
  return '<label class="swatch"><input disabled type="color" data-paint="' + role + '" value="' + value +
    '" aria-label="' + group + ' · ' + label + '"><span>' + label + '</span><code>' + value + '</code></label>';
}

const states = [
  ['danger', 'Ошибка', 'error-circle', 'Проверьте номер телефона.'],
  ['success', 'Успех', 'checkmark-circle', 'Заявка принята.'],
  ['attention', 'Предупреждение', 'warning', 'Проверьте код страны перед отправкой.'],
  ['info', 'Информация', 'info', 'Специалист перезвонит по указанному номеру.'],
];

const catalog = [
  ['Фон и поверхности', [
    ['background-neutral-1-rest', 'neutral', 'Фон страницы, шапки, меню и полей ввода.'],
    ['background-neutral-1-hover', 'neutral', 'Фон прозрачной кнопки или кликабельной метки при наведении.'],
    ['background-neutral-2-rest', 'neutral', 'Карточки характеристик, блок обратной связи и второстепенная кнопка.'],
    ['background-neutral-2-hover', 'neutral', 'Фон второстепенной кнопки при наведении.'],
    ['background-neutral-3-rest', 'neutral', 'Более заметный серый фон поверхности. В резерве.'],
    ['background-neutral-3-hover', 'neutral', 'Фон поверхности третьего уровня при наведении. В резерве.'],
    ['background-accent-1-rest', 'accent', 'Фон кнопки «Связаться с нами», выбранных чекбоксов и радиокнопок.'],
    ['background-accent-1-hover', 'accent', 'Фон основной кнопки при наведении.'],
    ['background-accent-2-rest', 'accent', 'Светлая акцентная подложка выделенного фрагмента текста.'],
    ['background-accent-2-hover', 'accent', 'Светлая акцентная подложка при наведении. В резерве.'],
    ['background-disabled', 'neutral', 'Заливка недоступных кнопок и полей формы.'],
    ['background-inverted', 'neutral', 'Тёмный фон всплывающей подсказки и подложка первого экрана.'],
    ['background-backdrop', 'neutral', 'Затемнение страницы за модальным окном или выдвижной панелью.'],
  ]],
  ['Текст и иконки', [
    ['foreground-neutral-1', 'neutral', 'Основной текст страницы и заголовки. Весь текст таблиц в разделах «Конфигурация» и «Технические характеристики».'],
    ['foreground-neutral-2', 'neutral', 'Подписи и пояснения к полям формы, подписи в карточках основных характеристик и число мест под названием конфигурации.'],
    ['foreground-neutral-3', 'neutral', 'Плейсхолдер (placeholder) внутри пустого поля, например образец номера в поле телефона или подсказка в строке поиска.'],
    ['foreground-control-icon', 'neutral', 'Иконки полей ввода, стрелка списка и кнопки очистки поля и показа пароля.'],
    ['foreground-accent', 'accent', 'Иконки основных характеристик и текст выбранной вкладки.'],
    ['foreground-on-emphasis', 'neutral', 'Надпись на основной кнопке и галочка выбранного чекбокса.'],
    ['foreground-inverted', 'neutral', 'Текст на тёмном фоне, в том числе заголовок на фото фургона и цифры на схеме грузового отсека.'],
    ['foreground-disabled', 'neutral', 'Текст недоступной кнопки, вкладки или подписи чекбокса.'],
  ]],
  ['Ссылки', [
    ['foreground-link-1-rest', 'accent', 'Обычная текстовая ссылка.'],
    ['foreground-link-1-hover', 'accent', 'Ссылка при наведении, в том числе в шапке и футере.'],
    ['foreground-link-2-rest', 'neutral', 'Второстепенная ссылка в обычном состоянии.'],
    ['foreground-link-2-hover', 'accent', 'Второстепенная ссылка при наведении.'],
    ['foreground-link-on-emphasis-rest', 'neutral', 'Ссылка на насыщенном акцентном фоне.'],
    ['foreground-link-on-emphasis-hover', 'neutral', 'Ссылка на акцентном фоне при наведении.'],
  ]],
  ['Границы и разделители', [
    ['border-neutral-1', 'neutral', 'Контур поля имени, телефона, выпадающего списка и чекбокса.'],
    ['border-neutral-2', 'neutral', 'Линии между строками таблицы, границы шапки и футера.'],
    ['border-accent-1', 'accent', 'Линия выбранной вкладки, контур основной кнопки и выбранного чекбокса.'],
    ['border-accent-2', 'accent', 'Мягкая акцентная обводка. В резерве.'],
    ['border-on-emphasis-1', 'neutral', 'Светлая обводка для элементов на тёмном фоне. В резерве.'],
    ['border-on-emphasis-2', 'neutral', 'Вторая обводка для элементов на насыщенном фоне. В резерве.'],
    ['border-disabled', 'neutral', 'Контур недоступных кнопок и полей ввода.'],
  ]],
  ['Фокус с клавиатуры', [
    ['focus-outline-color', 'accent', 'Внешнее кольцо вокруг кнопки, ссылки или вкладки при переходе клавишей Tab.'],
    ['focus-shadow-color', 'neutral', 'Светлая полоска между элементом и внешним кольцом фокуса.'],
  ]],
  ...states.map(([id, title, , message]) => [title, [
    ['background-' + id + '-2-rest', id, 'Светлый фон поля и сообщения этого статуса.'],
    ['border-' + id + '-2', id, 'Обводка поля и рамка сообщения рядом с ним.'],
    ['foreground-' + id, id, id === 'danger' ? 'Текст ошибки под полем и звёздочка обязательного поля.' : 'Текст сообщения, например «' + message.replace(/\.$/, '') + '».'],
    ['foreground-' + id + '-icon', id, 'Иконка рядом с текстом сообщения.'],
    ['background-' + id + '-2-hover', id, 'Светлый фон при наведении. В резерве.'],
    ['background-' + id + '-1-rest', id, 'Насыщенная заливка для этого статуса.'],
    ['background-' + id + '-1-hover', id, 'Насыщенная заливка при наведении. В резерве.'],
    ['border-' + id + '-1', id, id === 'danger' ? 'Яркий контур поля или списка с ошибкой, когда в нём стоит курсор.' : 'Яркий контур для этого статуса. В резерве.'],
  ]]),
  ['Тени', [
    ['--shadow-xs', 'neutral', 'Самая короткая тень. В резерве.'],
    ['--shadow-sm', 'neutral', 'Малая тень. В резерве.'],
    ['--shadow-md', 'neutral', 'Тень выпадающих меню модельного ряда и выбора языка.'],
    ['--shadow-lg', 'neutral', 'Крупная тень. В резерве.'],
    ['--shadow-xl', 'neutral', 'Тень модального окна и выдвижной панели.'],
  ]],
];

function catalogRow([key, family, use]) {
  const shadow = shadows.get(key);
  const name = shadow ? key : '--clr-' + key;
  const assigned = assignments[name];
  let [group, step] = assigned ?? roleShades[name] ?? [family, shadow ? 13 : null];
  let color, opacity = '', dependency = '';
  if (key === 'background-backdrop') {
    if (assigned) {
      color = scales.get(group).get(step);
      opacity = '66';
      dependency = '<small>Непрозрачность 40%</small>';
    } else {
      const mix = roles.get(name).match(/^color-mix\(in srgb,\s*var\((--clr-[\w-]+)\)\s+([\d.]+)%,\s*transparent\)$/);
      assert.ok(mix, 'Expected a translucent backdrop in the theme');
      color = roleColor(mix[1]);
      [group, step] = assignments[mix[1]] ?? roleShades[mix[1]];
      opacity = Math.round(255 * Number(mix[2]) / 100).toString(16).padStart(2, '0').toUpperCase();
      dependency = '<small>Из <code>' + mix[1] + '</code> · ' + mix[2] + '%</small>';
    }
  } else {
    color = shadow ? scales.get(group).get(step) : roleColor(name);
  }
  if (step !== null) assert.equal(color, scales.get(group).get(step), 'Rebuild the theme for ' + name);
  placements[name] = [group, step];
  // A mid-tone accent can require pure black ink beyond the neutral scale.
  assert.ok(step !== null || (group === 'neutral' && color === '#000000' && key.includes('on-emphasis')), name);
  const source = step === null ? 'Контрастный чёрный' :
    '<a href="#shade-' + group + '-' + step + '">' + group + ' · ' + step + '</a>';
  const aliases = [...(componentAliases.get(name) || [])].map(alias => '<code>' + alias + '</code>');
  const layers = shadow ? '<details><summary>Состав тени</summary><code>' + shadow + '</code></details>' : '';
  const chip = shadow ? '<i class="shadow-chip" style="box-shadow:var(' + name + ')"' :
    '<i class="color-chip" style="--paint:var(' + name + ')"';
  return '<tr data-catalog-token="' + name + '"><th scope="row">' + use + '</th><td class="token-id" id="' + name.slice(2) + '"><code>' + name + '</code>' +
    (aliases.length ? '<small>В компонентах ' + aliases.join(', ') + '</small>' : '') + dependency + '</td><td><div class="token-paint">' +
    chip + ' aria-hidden="true"></i><div><code>' + color + opacity + '</code>' + source + layers + '</div></div></td></tr>';
}

const catalogHtml = catalog.map(([title, entries]) =>
  '<tbody><tr><th class="token-group" scope="rowgroup" colspan="3">' + title + '</th></tr>\n' +
  entries.map(catalogRow).join('\n') + '</tbody>').join('\n');
assert.deepEqual(Object.keys(placements).sort(), [...roles.keys(), ...shadows.keys()].sort());
for (const token of Object.keys(assignments)) assert.ok(Object.hasOwn(placements, token), token);

const messages = states.map(([id, title, icon, message]) => {
  const base = scales.get(id).get(5);
  const paints = [
    ['--message-bg', '--clr-background-' + id + '-2-rest', 'Фон'],
    ['--message-border', '--clr-border-' + id + '-2', 'Обводка'],
    ['--message-icon', '--clr-foreground-' + id + '-icon', 'Иконка'],
    ['--message-text', '--clr-foreground-' + id, 'Текст'],
  ];
  const aliases = paints.map(([alias, role]) => alias + ':var(' + role + ')').join(';');
  const controls = paints.map(([, role, label]) => swatch(role, label, title)).join('\n');
  const svg = read(new URL('src/images/icons/' + icon + '-filled.svg', theme))
    .replace(/ fill="[^"]*"/g, '')
    .replace('<svg ', '<svg aria-hidden="true" focusable="false" ');
  return '<article class="status-row" id="state-' + id + '" data-state="' + id + '"><div class="status-example"><div data-live>' +
    '<div class="message" style="' + aliases + '">' + svg + '<div><h3>' + title + '</h3><p>' + message +
    '</p></div></div></div><span class="reading"></span></div><div class="swatches">' + controls +
    '</div><details class="scale-details"><summary>Базовый цвет <code data-base="' + id + '">' + base + '</code> · 10 оттенков</summary>' +
    ramp(id, paints.map(([, role, label]) => [role.slice(6), label.toLowerCase()])) + '</details></article>';
});

const quick = [
  ['background-neutral-2-rest', 'Фон карточки'], ['foreground-neutral-1', 'Основной текст'],
  ['foreground-neutral-2', 'Подписи'], ['border-neutral-2', 'Линии'],
  ['background-accent-1-rest', 'Кнопка'], ['background-accent-1-hover', 'Кнопка при наведении'],
];
const seed = scales.get('accent').get(5);
const parts = {
  SEED: seed,
  PALETTEDATA: JSON.stringify({
    revision: createHash('sha256').update(read(new URL('abstracts/tokens/_palette-assignments.scss', styleSource))).digest('hex'),
    assignments, roles: placements, defaults,
    scales: Object.fromEntries([...scales].map(([name, steps]) => [name, Object.fromEntries(steps)])),
  }),
  EDITOR: read(new URL('scripts/palette-controls.js', root)),
  PLACEHOLDER: roleColor('--clr-foreground-neutral-3'),
  THEME: [...faces, ...tokenRules, typography.css].join('\n').replace(/url\((["']?)(\.\.\/fonts\/[^)"']+)\1\)/g,
    (_, _quote, path) => 'url(' + uri(new URL(path, cssFile), 'font/otf') + ')'),
  LOGO: uri(new URL('src/images/brand/dost-logo-dark.svg', theme), 'image/svg+xml'),
  VAN: uri(new URL('model-assets/dost-single.webp', root), 'image/webp'),
  NEUTRALS: ramp('neutral', [['background-neutral-1-rest','страница'],['background-neutral-2-rest','карточки'],
    ['border-neutral-2','линии'],['foreground-neutral-3','плейсхолдеры'],['foreground-neutral-2','подписи'],
    ['border-neutral-1','контуры'],['foreground-control-icon','иконки полей'],['foreground-link-2-rest','второстепенные ссылки'],['foreground-neutral-1','текст']]),
  ACCENTS: ramp('accent', [['background-accent-2-rest','выбор'],['background-accent-2-hover','наведение на выбор'],
    ['background-accent-1-rest','кнопка'],['background-accent-1-hover','наведение']]),
  CATALOG: catalogHtml,
  QUICK: quick.map(([name, title]) => swatch('--clr-' + name, title, 'Карточка')).join('\n'),
  MESSAGES: messages.join('\n'),
  STATEOPTIONS: states.map(([id, title]) => '<option value="' + id + '">' + title + '</option>').join(''),
  LICENSE: read(new URL('src/fonts/OFL.txt', theme)),
  ICONLICENSE: read(new URL('src/images/icons/LICENSE', theme)),
};
const html = read(new URL('scripts/colors.template.html', root)).replace(/\{\{([A-Z]+)\}\}/g, (_, key) => {
  assert.ok(Object.hasOwn(parts, key), key);
  return parts[key];
});
assert.doesNotMatch(html, /url\((["']?)\.\.\/fonts\//);
const output = new URL('colors-morph-ant.html', stage || root);
if (process.argv.includes('--check')) assert.ok(read(output) === html, 'Refresh colors-morph-ant.html with node scripts/export_colors.mjs');
else writeFileSync(output, html);
