import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const page = fileURLToPath(new URL('../../../../dost-model.html', import.meta.url));
const html = readFileSync(page, 'utf8');
const text = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/&shy;/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');

test('the model page keeps the requested specifications and demo actions', () => {
	for (const value of ['до 1 110 кг', 'до 13,5 м³', 'Evotech A275', '2,7 л', 'Евро-5', '200 000 км', '3 места', 'до 7 мест', '10,5 м³', '2 390 кг', '2 570 кг', '3 500 кг', '170 мм']) {
		assert.ok(text.includes(value), `Missing specification: ${value}`);
	}
	const hero = html.match(/<section class="hero"[^>]*>[\s\S]*?<\/section>/)[0];
	assert.match(text, /Цельнометаллический фургон DOST CV-130 \/ CV-135 от 340 000 000 сум/);
	assert.match(hero, /<div class="hero__actions" hidden>/);
	const brochure = hero.match(/<button\b([^>]*)>Скачать брошюру<\/button>/);
	assert.ok(brochure, 'Missing text-only brochure button');
	assert.match(brochure[1], /\bbtn--primary\b/);
	assert.match(brochure[1], /\btype="button"/);
	assert.doesNotMatch(brochure[1], /\bdisabled\b|\bonclick\b/);
	assert.match(hero, /<a\b[^>]*href="#feedback"[^>]*>Расчёт кредита<\/a>/);
	assert.doesNotMatch(text, /Подробнее/i);
	assert.match(text, /Информативная приборная панель/);
	assert.match(text, /Сиденье водителя с регулировками/);
	assert.match(text, /Кондиционер доступен в зависимости от комплектации/);
	assert.doesNotMatch(text, /18 направлений|USB-разъём|≈ 1 900|1 045|2 455/);
	assert.doesNotMatch(text, /иллюстраци|иллюстративн|предварительн|уточня[ею]|из примера|требуют подтверждения|\*/iu);
});

test('technical specifications expose the reference values without replacing the brief', () => {
	const section = html.match(/<section class="section section--technical"[\s\S]*?<\/section>/)?.[0];
	assert.ok(section, 'Missing technical specifications section');
	assert.equal((section.match(/class="tabs__trigger"/g) || []).length, 5);
	assert.equal((section.match(/class="tabs__panel" hidden/g) || []).length, 4);
	for (const value of ['4 × 2', '3&nbsp;745', '3&nbsp;631', '1&nbsp;861', '1&nbsp;927', '730', 'до 1&nbsp;110', '2&nbsp;390', '2&nbsp;570', '930', '78,5 кВт', '220,5 Н·м', '185/75R16C']) {
		assert.ok(section.includes(value), `Missing technical specification: ${value}`);
	}
	assert.doesNotMatch(section, /до 1(?:&nbsp;|\s)500/);
});

test('the model sections and the agreed DOST destinations remain available', () => {
	const footer = html.match(/<footer\b[\s\S]*?<\/footer>/)[0];
	for (const name of ['Facebook', 'YouTube']) {
		assert.match(footer, new RegExp(`<a href="https://dostauto\\.uz/" aria-label="${name}">`));
	}
	assert.match(footer, /<a href="https:\/\/dostauto\.uz\/">Акции<\/a>/);
	for (const section of ['specifications', 'configurations', 'cargo', 'comfort', 'technical']) {
		assert.ok(html.includes(`id="${section}"`));
	}
});

test('each callback field has its own inline error and accepts the supported input formats', () => {
	for (const [field, valid, invalid] of [
		['name', 'Анна-Мария', '   '],
		['phone', '+998 (90) 123-45-67', '123abc'],
	]) {
		const input = html.match(new RegExp('<input\\b[^>]*id="feedback-' + field + '"[^>]*>'))[0];
		assert.match(input, /\srequired(?:\s|>)/);
		const errorId = input.match(/aria-describedby="([^"]+)"/)[1];
		assert.equal(errorId, 'feedback-' + field + '-error');
		const error = html.match(new RegExp('<span\\b[^>]*id="' + errorId + '"[^>]*>[\\s\\S]*?</svg>'))[0];
		assert.match(error, /data-validation-status="error"/);
		assert.match(error, /\shidden(?:\s|>)/);
		assert.match(error, /#icon-error-circle-filled/);
		const pattern = new RegExp('^(?:' + input.match(/pattern="([^"]+)"/)[1] + ')$', 'v');
		assert.ok(pattern.test(valid));
		assert.ok(!pattern.test(invalid));
	}
});
