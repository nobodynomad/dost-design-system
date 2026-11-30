import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

test('gallery selection and backdrop closing keep the selected image in sync', () => {
	const script = readFileSync(new URL('../../../../model-assets/gallery/gallery.js', import.meta.url), 'utf8');
	const element = (extra = {}) => ({
		listeners: {}, attrs: {},
		addEventListener(type, handler) { this.listeners[type] = handler; },
		setAttribute(name, value) { this.attrs[name] = String(value); },
		fire(type, event = {}) { this.listeners[type]?.(event); },
		...extra,
	});
	const images = ['side', 'front', 'road'].map(name => ({ src: name, currentSrc: name, alt: name }));
	const slides = images.map(image => element({ querySelector: () => image, focus() { this.focused = true; } }));
	const strip = { getBoundingClientRect: () => ({ left: 0, right: 100 }), scrollBy() {} };
	const makePick = () => element({ parentElement: strip, getBoundingClientRect: () => ({ left: 0, right: 50 }) });
	const picks = images.map(makePick);
	const largePicks = images.map(makePick);
	const status = element();
	const largeStatus = element();
	const largeImage = element();
	const track = element({ clientWidth: 100, scrollLeft: 0, scrollTo({ left }) { this.scrollLeft = left; } });
	const prev = element(), next = element(), largePrev = element(), largeNext = element(), close = element();
	let dialog;
	const gallery = {
		closest: () => ({ querySelector: () => dialog }),
		querySelector: selector => ({ '.model-gallery__track': track, '[data-gallery-status]': status,
			'[data-gallery-prev]': prev, '[data-gallery-next]': next })[selector],
		querySelectorAll: selector => selector === '.model-gallery__slide' ? slides : picks,
	};
	dialog = element({
		open: false,
		querySelector: selector => ({ '.model-lightbox__image': largeImage, '[data-lightbox-status]': largeStatus,
			'[data-lightbox-close]': close, '[data-lightbox-prev]': largePrev, '[data-lightbox-next]': largeNext })[selector],
		querySelectorAll: () => largePicks,
		getBoundingClientRect: () => ({ left: 100, right: 500, top: 100, bottom: 500 }),
		showModal() { this.open = true; },
		close() { this.open = false; this.fire('close'); },
	});
	const document = { documentElement: { lang: 'ru' }, querySelectorAll: () => [gallery] };
	vm.runInNewContext(script, { document });

	picks[2].fire('click');
	assert.equal(track.scrollLeft, 200);
	assert.equal(picks[2].attrs['aria-pressed'], 'true');
	prev.fire('click');
	assert.equal(picks[1].attrs['aria-pressed'], 'true');
	assert.equal(status.textContent, 'Изображение 2 из 3');
	document.documentElement.lang = 'uz';
	slides[1].fire('click');
	assert.equal(dialog.open, true);
	assert.equal(largeImage.src, 'front');
	assert.equal(largeStatus.textContent, '3 ta rasmdan 2-si');
	largePicks[2].fire('click');
	assert.equal(largeImage.src, 'road');
	const inside = { target: dialog, clientX: 150, clientY: 150 };
	dialog.fire('pointerdown', inside);
	dialog.fire('click', inside);
	assert.equal(dialog.open, true);
	const outside = { target: dialog, clientX: 10, clientY: 10 };
	dialog.fire('pointerdown', outside);
	dialog.fire('click', outside);
	assert.equal(dialog.open, false);
	assert.equal(picks[2].attrs['aria-pressed'], 'true');
	assert.equal(slides[2].focused, true);
});
