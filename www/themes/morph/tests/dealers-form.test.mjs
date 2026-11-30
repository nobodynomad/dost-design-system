import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

test('dealer callback form validates and reports when sending is unavailable', () => {
	const html = readFileSync(new URL('../../../../dost-dealers.html', import.meta.url), 'utf8');
	const script = html.match(/<script>\s*([\s\S]*?)<\/script>\s*<\/body>/)[1];
	const handlers = {};
	const status = { dataset: {}, textContent: '' };
	const inputs = [
		{ value: 'Иван', valid: false, focus() { this.focused = true; } },
		{ value: '+998 90 123 45 67', valid: true, focus() { this.focused = true; } },
		{ value: 'yes', valid: false, focus() { this.focused = true; } },
	];
	let requests = 0;
	const form = {
		querySelector: () => status,
		querySelectorAll: () => inputs,
		addEventListener: (type, handler) => { handlers[type] = handler; },
	};
	const document = {
		querySelector: () => form,
		addEventListener: (_type, handler) => handler(),
	};
	vm.runInNewContext(script, {
		document, validateCallbackInput: input => input.valid, translateDost: message => message,
		fetch: () => { requests++; },
	});
	const submit = () => handlers.submit({ preventDefault() {}, stopImmediatePropagation() {} });
	submit();
	assert.equal(inputs[0].focused, true);
	assert.equal(status.dataset.validationStatus, undefined);
	inputs[0].valid = true;
	submit();
	assert.equal(inputs[2].focused, true);
	assert.equal(status.dataset.validationStatus, undefined);
	inputs[2].valid = true;
	submit();
	assert.equal(requests, 0);
	assert.equal(status.dataset.validationStatus, 'error');
	assert.equal(status.textContent, 'Заявка не отправлена. Форма пока не подключена');
	assert.equal(inputs[0].value, 'Иван');
});
