import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import * as sass from 'sass';
import { fileURLToPath } from 'node:url';

const theme = fileURLToPath(new URL('../', import.meta.url));
const html = readFileSync(resolve(theme, '../../../design-system.html'), 'utf8');
const css = readFileSync(resolve(theme, 'assets/styles/main.css'), 'utf8');
const guide = readFileSync(resolve(theme, '../../../colors-morph-ant.html'), 'utf8');
const palette = JSON.parse(guide.match(/<script type="application\/json" id="palette-data">(.*?)<\/script>/)[1]);
const binding = (token, family, step) => palette.assignments[token] ?? [family, step];
test('the portable color guide matches the current theme, artwork and page styles', () => {
	execFileSync(process.execPath, [resolve(theme, '../../../scripts/export_colors.mjs'), '--check']);
});

test('the color catalog maps every public color and shadow to its purpose and source shade', () => {
	const rows = [...guide.matchAll(/<tr data-catalog-token="([^"]+)">([\s\S]*?)<\/tr>/g)];
	const tokens = [...new Set([...css.matchAll(/(--(?:clr|shadow)-[\w-]+)\s*:/g)].map(match => match[1]))];
	assert.deepEqual(rows.map(([, name]) => name).sort(), tokens.sort());
	for (const [, name, row] of rows) {
		assert.ok(row.includes('<code>' + name + '</code>'), name);
		assert.match(row, /<th scope="row">[^<]+<\/th>/);
		const source = row.match(/href="#(shade-[\w-]+)"/);
		assert.ok(source ? guide.includes('id="' + source[1] + '"') : row.includes('Контрастный чёрный'), name);
	}
	const rowFor = name => rows.find(([, key]) => key === name)[2];
	for (const [role, defaultStep, purpose] of [['neutral-3', 6, 'Плейсхолдер'], ['neutral-2', 7, 'Подписи'], ['control-icon', 8, 'Иконки']]) {
		const name = '--clr-foreground-' + role;
		const [family, step] = binding(name, 'neutral', defaultStep);
		assert.ok(rowFor(name).includes(purpose));
		assert.ok(rowFor(name).includes(palette.scales[family][step]));
		assert.ok(rowFor(name).includes('href="#shade-' + family + '-' + step + '"'));
	}
	const [family, step] = palette.assignments['--clr-background-backdrop'] ?? binding('--clr-background-inverted', 'neutral', 13);
	assert.ok(rowFor('--clr-background-backdrop').includes(palette.scales[family][step] + '66'));
	assert.match(rowFor('--clr-background-backdrop'), /40%/);
	assert.match(rowFor('--shadow-md'), /выпадающих меню.*Состав тени/);
});

test('the site and standalone files use the same Morph × Ant palette and status roles', () => {
	const root = resolve(theme, '../../..');
	const filename = 'colors-morph-ant.html';
	assert.deepEqual(readdirSync(root).filter(name => /^colors(?:-[\w-]+)?\.html$/.test(name)), [filename]);
	const page = readFileSync(resolve(root, filename), 'utf8');
	const model = readFileSync(resolve(root, 'dost-model-standalone.html'), 'utf8');
	const tokenMap = source => new Map([...source.matchAll(/(--clr-[\w-]+)\s*:\s*([^;}]+)/g)].map(([, role, value]) => [role, value.trim()]));
	const tokens = tokenMap(css);
	assert.deepEqual(tokenMap(page), tokens);
	assert.deepEqual(tokenMap(model), tokens);
	assert.ok(html.includes('href="' + filename + '#try"'));
	assert.ok(page.includes('src="data:image/webp;base64,' + readFileSync(resolve(root, 'model-assets/dost-single.webp')).toString('base64') + '"'));
	assert.doesNotMatch(page, /id="reference-select"|data-palette=/);

	const scale = name => [...page.split('data-scale="' + name + '">')[1].split('</ol>')[0]
		.matchAll(/<code>(#[A-F\d]{6})<\/code>/g)].map(match => match[1]);
	for (const [family, steps] of Object.entries(palette.scales)) assert.deepEqual(scale(family), Object.values(steps));
	assert.deepEqual(Object.values(palette.defaults.neutral), [
		'#FFFFFF', '#F5F5F5', '#ECECEC', '#E2E2E2', '#CFCFCF', '#B7B7B7', '#9C9C9C',
		'#818181', '#656565', '#585858', '#414141', '#333333', '#282828', '#111111',
	]);
	assert.equal(palette.defaults.danger[4], '#FF4D4F');
	for (const [group, seed] of Object.entries({ accent: '#007A66', success: '#52C41A', attention: '#FAAD14', danger: '#F5222D', info: '#1677FF' })) {
		const steps = scale(group);
		assert.equal(steps.length, 10);
		assert.equal(palette.defaults[group][5], seed);
		const hover = group === 'accent' ? palette.roles['--clr-background-accent-1-hover'][1] : 6;
		const samples = [['background-' + group + '-1-rest', 5], ['background-' + group + '-1-hover', hover]];
		if (group !== 'accent') samples.push(
			['background-' + group + '-2-rest', 0], ['border-' + group + '-2', 2],
			['foreground-' + group, 5], ['foreground-' + group + '-icon', 5],
		);
		for (const [role, step] of samples) {
			const token = '--clr-' + role;
			const [family, selected] = binding(token, group, step);
			const color = palette.scales[family][selected];
			const actual = tokens.get(token).replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3').toUpperCase();
			assert.equal(actual, color, token);
			if (group === 'accent' || !role.includes('-1-')) {
				assert.ok(page.includes('data-paint="' + token + '" value="' + color + '"'));
			}
		}
	}
});

test('the theme resolves every color role and keeps neutral and status scales independent of the accent', () => {
	const defined = new Set([...css.matchAll(/(--clr-[\w-]+):/g)].map(match => match[1]));
	for (const source of [css, ...['design-system.css', 'dost-model.css', 'typography.css']
		.map(file => readFileSync(resolve(theme, '../../..', file), 'utf8'))]) {
		assert.doesNotMatch(source, /--dost-/);
		for (const [, role] of source.matchAll(/var\((--clr-[a-z0-9-]+)/g)) assert.ok(defined.has(role), role);
	}
	let firstBase;
	for (const seed of ['#007a66', '#ffdc64', '#767676', '#000000', '#ffffff']) {
		const result = sass.compileString(`
			@use "sass:list"; @use "sass:map"; @use "sass:meta";
			@use "abstracts/tokens/theme-default" as t with ($accent: ${seed}, $shade-overrides: ());
			$base: t.$theme-default-base-colors;
			$neutral: map.get($base, "neutral");
			@if list.length(t.$accent-scale) != 10 or map.get(t.$accent-scale, 5) != ${seed} { @error "Accent ramp"; }
			@if t.contrast(t.$on-accent, t.$accent) < 4.5 or t.contrast(t.$on-accent, t.$accent-hover) < 4.5 { @error "Button contrast"; }
			@if t.contrast(t.$accent-ink, map.get($neutral, 3)) < 4.5 or t.contrast(t.$muted-on-accent, t.$accent) < 4.5 { @error "Link contrast"; }
			.probe { --base: #{meta.inspect(map.remove($base, "accent"))}; }
		`, { loadPaths: [resolve(theme, 'src/styles')], logger: sass.Logger.silent });
		const base = result.css.match(/--base: ([^;]+);/)[1];
		firstBase ??= base;
		assert.equal(base, firstBase, 'Neutral and status ramps must stay independent');
	}
});

test('editing one primitive preserves its neighbours and updates neutral aliases and contrast choices', () => {
	sass.compileString(`
		@use "sass:map";
		@use "abstracts/tokens/theme-default" as t with ($shade-overrides: (
			"neutral": (0: #fafafa, 13: #121314), "accent": (5: #ffffff), "danger": (5: #123456),
		));
		@if map.get(t.$neutral, "white") != #fafafa or t.$shadow-color != #121314 { @error "Neutral aliases"; }
		@if t.$on-accent != #121314 or map.get(t.$accent-scale, 5) != #fff { @error "Accent contrast"; }
		@if map.get(t.$accent-scale, 4) != map.get(t.$original-scales, "accent", 4) { @error "Adjacent step changed"; }
		@if map.get(t.$status-scales, "danger", 5) != #123456 { @error "Status override"; }
	`, { loadPaths: [resolve(theme, 'src/styles')], logger: sass.Logger.silent });
});

test('the theme and standalone page contain the DOST brand assets', () => {
	for (const weight of ['ExtraLight', 'Light', 'Regular', 'Medium', 'SemiBold', 'Bold', 'ExtraBold', 'Black']) {
		const name = `Bounded-${weight}.otf`;
		const font = readFileSync(resolve(theme, 'src/fonts', name));
		assert.deepEqual(readFileSync(resolve(theme, 'assets/fonts', name)), font);
	}
	assert.match(html, /<link[^>]+href="www\/themes\/morph\/assets\/styles\/main\.css(?:\?[^"]*)?"/, 'the guide must use the shared theme stylesheet');

	for (const name of ['dost-logo-dark.svg', 'dost-logo-white.svg', 'dost-logo-extended-dark.svg', 'dost-logo-extended-white.svg', 'dost-pattern-green.svg', 'dost-pattern-gray.svg']) {
		const asset = readFileSync(resolve(theme, 'src/images/brand', name));
		assert.deepEqual(readFileSync(resolve(theme, 'assets/images', name)), asset);
		assert.ok(html.includes(`data:image/svg+xml;base64,${asset.toString('base64')}`));
	}
});
