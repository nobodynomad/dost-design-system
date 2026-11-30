document.querySelectorAll('.model-gallery').forEach(gallery => {
  const track = gallery.querySelector('.model-gallery__track');
  const slides = Array.from(gallery.querySelectorAll('.model-gallery__slide'));
  const picks = Array.from(gallery.querySelectorAll('[data-gallery-pick]'));
  const status = gallery.querySelector('[data-gallery-status]');
  const dialog = gallery.closest('.model-technical-media').querySelector('.model-lightbox');
  const largeImage = dialog.querySelector('.model-lightbox__image');
  const largePicks = Array.from(dialog.querySelectorAll('[data-lightbox-pick]'));
  const largeStatus = dialog.querySelector('[data-lightbox-status]');
  let current = 0;
  let largeCurrent = 0;
  let pressedOutside = false;

  function updateSelection(buttons, selected, announcement) {
    buttons.forEach((button, index) => button.setAttribute('aria-pressed', index === selected));
    announcement.textContent = document.documentElement.lang === 'uz'
      ? `${slides.length} ta rasmdan ${selected + 1}-si`
      : `Изображение ${selected + 1} из ${slides.length}`;
    const selectedButton = buttons[selected];
    const strip = selectedButton.parentElement;
    const item = selectedButton.getBoundingClientRect();
    const bounds = strip.getBoundingClientRect();
    if (item.left < bounds.left) strip.scrollBy({ left: item.left - bounds.left, behavior: 'auto' });
    else if (item.right > bounds.right) strip.scrollBy({ left: item.right - bounds.right, behavior: 'auto' });
  }

  function moveGallery(next) {
    current = (next + slides.length) % slides.length;
    updateSelection(picks, current, status);
    track.scrollTo({ left: current * track.clientWidth, behavior: 'auto' });
  }

  function showLarge(next) {
    largeCurrent = (next + slides.length) % slides.length;
    const source = slides[largeCurrent].querySelector('img');
    largeImage.src = source.currentSrc || source.src;
    largeImage.alt = source.alt;
    updateSelection(largePicks, largeCurrent, largeStatus);
  }

  gallery.querySelector('[data-gallery-prev]').addEventListener('click', () => moveGallery(current - 1));
  gallery.querySelector('[data-gallery-next]').addEventListener('click', () => moveGallery(current + 1));
  picks.forEach((pick, index) => pick.addEventListener('click', () => moveGallery(index)));
  track.addEventListener('scroll', () => {
    const next = Math.max(0, Math.min(slides.length - 1, Math.round(track.scrollLeft / track.clientWidth)));
    if (next !== current) {
      current = next;
      updateSelection(picks, current, status);
    }
  }, { passive: true });
  slides.forEach((slide, index) => slide.addEventListener('click', () => {
    dialog.showModal();
    showLarge(index);
  }));
  dialog.querySelector('[data-lightbox-close]').addEventListener('click', () => dialog.close());
  dialog.querySelector('[data-lightbox-prev]').addEventListener('click', () => showLarge(largeCurrent - 1));
  dialog.querySelector('[data-lightbox-next]').addEventListener('click', () => showLarge(largeCurrent + 1));
  largePicks.forEach((pick, index) => pick.addEventListener('click', () => showLarge(index)));
  function outsideDialog(event) {
    const bounds = dialog.getBoundingClientRect();
    return event.target === dialog && (event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom);
  }
  dialog.addEventListener('pointerdown', event => { pressedOutside = outsideDialog(event); });
  dialog.addEventListener('click', event => {
    if (pressedOutside && outsideDialog(event)) dialog.close();
    pressedOutside = false;
  });
  dialog.addEventListener('close', () => {
    moveGallery(largeCurrent);
    slides[largeCurrent].focus({ preventScroll: true });
  });
  dialog.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      showLarge(largeCurrent + (event.key === 'ArrowLeft' ? -1 : 1));
    }
  });
});
