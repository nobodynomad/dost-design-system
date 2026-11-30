// Embedded in the portable guide. Only the local project server advertises write access.
(async function enablePaletteEditor() {
  if (location.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) return;
  const note = document.querySelector('#editor-note');
  let palette = JSON.parse(document.querySelector('#palette-data').textContent);
  let saving = false;
  let refreshVersion = 0;
  const channel = 'BroadcastChannel' in window ? new BroadcastChannel('dost-project-palette') : null;
  const status = document.createElement('small');
  status.className = 'token-save-status';
  status.setAttribute('role', 'status');
  const currentRow = token => tokenTable.querySelector('[data-catalog-token="' + CSS.escape(token) + '"]');
  const dialog = document.querySelector('#shade-editor');
  const hexInput = dialog.querySelector('#shade-hex');
  const colorInput = dialog.querySelector('#shade-color');
  const reset = dialog.querySelector('#shade-reset');
  const shadeStatus = dialog.querySelector('#shade-status');
  let editingShade;
  let editingRevision;

  function showSavedShade(keepDraft = false) {
    const [family, step] = editingShade;
    const saved = palette.scales[family][step];
    editingRevision = palette.revision;
    if (!keepDraft) hexInput.value = colorInput.value = saved;
    hexInput.removeAttribute('aria-invalid');
    reset.hidden = saved === palette.defaults[family][step];
    reset.textContent = 'Вернуть исходный ' + palette.defaults[family][step];
  }

  function addPickers() {
    const options = document.createElement('select');
    options.className = 'token-picker';
    for (const [family, shades] of Object.entries(palette.scales)) {
      const group = document.createElement('optgroup');
      group.label = family;
      for (const step of Object.keys(shades)) group.append(new Option(family + ' · ' + step, family + '/' + step));
      options.append(group);
    }
    for (const row of rowText.keys()) {
      const token = row.dataset.catalogToken;
      const [family, step] = palette.roles[token];
      const picker = options.cloneNode(true);
      picker.setAttribute('aria-label', 'Ступень цвета для ' + token);
      if (palette.assignments[token] || step === null) picker.add(new Option('По настройке темы', ''));
      picker.value = step === null ? '' : family + '/' + step;
      const label = row.querySelector('.token-paint > div');
      const link = label.querySelector('a');
      if (link) {
        link.title = 'Открыть ступень ' + link.textContent;
        const hex = label.querySelector('code');
        link.textContent = hex.textContent;
        hex.replaceWith(link);
      }
      label.insertBefore(picker, label.querySelector('details'));
    }
  }

  async function readSavedProject(editedToken, expectedNewVersion = false) {
    const version = ++refreshVersion;
    const response = await fetch(location.pathname, { cache: 'no-store' });
    if (!response.ok) throw Error('Не удалось обновить справочник.');
    const next = new DOMParser().parseFromString(await response.text(), 'text/html');
    if (version !== refreshVersion) return;
    const metadata = next.querySelector('#palette-data').textContent;
    const updatedPalette = JSON.parse(metadata);
    if (expectedNewVersion && updatedPalette.revision === palette.revision) {
      throw Error('После ручного изменения исходников пересоберите тему и справочник.');
    }
    palette = updatedPalette;
    document.querySelector('#palette-data').textContent = metadata;
    document.querySelector('#palette-theme').textContent = next.querySelector('#palette-theme').textContent;
    for (const row of next.querySelectorAll('[data-catalog-token]')) {
      const current = currentRow(row.dataset.catalogToken);
      rowText.set(current, row.textContent);
      current.replaceChildren(...row.children);
    }
    for (const tile of next.querySelectorAll('.ramp-strip li')) {
      const current = document.getElementById(tile.id);
      current.firstElementChild.style.cssText = tile.firstElementChild.style.cssText;
      current.querySelector('small').textContent = tile.querySelector('small').textContent;
      const link = current.querySelector('a');
      const fresh = tile.querySelector('a');
      link.dataset.lookupColor = fresh.dataset.lookupColor;
      link.setAttribute('aria-label', fresh.getAttribute('aria-label'));
      link.querySelector('code').textContent = fresh.textContent;
    }
    for (const base of document.querySelectorAll('[data-base]')) base.textContent = palette.scales[base.dataset.base][5];
    document.querySelector('meta[name="description"]').content = next.querySelector('meta[name="description"]').content;
    for (const input of inputs) {
      const role = input.dataset.paint;
      const original = input.value === input.defaultValue.toLowerCase();
      input.defaultValue = next.querySelector('[data-paint="' + role + '"]').defaultValue;
      if (original || role === editedToken) input.value = input.defaultValue;
    }
    tokenSearch.placeholder = next.querySelector('#token-search').placeholder;
    addPickers();
    updateColors();
    filterTokens();
    if (editedToken && currentRow(editedToken).hidden) {
      tokenSearch.value = editedToken;
      filterTokens();
    }
  }

  async function checkVersion() {
    const response = await fetch('/api/palette', { cache: 'no-store' });
    if (!response.ok) throw Error('Редактор недоступен.');
    const { revision } = await response.json();
    if (!saving && !dialog.open && revision !== palette.revision) {
      await readSavedProject(undefined, true);
      return true;
    }
    return false;
  }

  try {
    if (!await checkVersion()) addPickers();
  } catch (error) {
    note.textContent = error.message;
    return;
  }
  note.textContent = 'Выберите ступень в строке токена. Выбор сразу сохранится в проекте. Нажмите на HEX, чтобы открыть оттенок в шкале.';
  document.querySelector('#shade-edit-note').hidden = false;
  for (const link of shadeLinks) {
    const tile = link.closest('li');
    const family = tile.closest('ol').dataset.scale;
    const step = Number(tile.dataset.step);
    const chip = tile.firstElementChild;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'shade-edit';
    button.style.cssText = chip.style.cssText;
    button.title = 'Изменить HEX ' + family + ' · ' + step;
    button.setAttribute('aria-label', button.title);
    button.setAttribute('aria-haspopup', 'dialog');
    chip.replaceWith(button);
    button.addEventListener('click', () => {
      editingShade = [family, step];
      dialog.querySelector('h2').textContent = family + ' · ' + step;
      shadeStatus.textContent = '';
      showSavedShade();
      dialog.showModal();
      hexInput.focus();
      hexInput.select();
    });
  }
  const linkedRow = document.getElementById(location.hash.slice(1))?.closest('[data-catalog-token]');
  if (linkedRow) linkedRow.scrollIntoView({ block: 'center' });
  async function saveChange(change) {
    if (saving) return;
    saving = true;
    refreshVersion++;
    const row = change.token && currentRow(change.token);
    const output = row ? status : shadeStatus;
    const baseRevision = row ? palette.revision : editingRevision;
    const controls = '.token-picker, .shade-edit, #shade-editor input, #shade-editor button';
    const focused = document.activeElement;
    for (const control of document.querySelectorAll(controls)) control.disabled = true;
    if (row) row.cells[2].append(output);
    output.textContent = 'Сохраняю в проект…';
    let committed = false;
    try {
      const response = await fetch('/api/palette', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...change, revision: baseRevision }),
      });
      if (!response.ok) {
        if (response.status === 409) {
          await readSavedProject(undefined, baseRevision === palette.revision);
          if (!row) {
            showSavedShade(true);
            const [family, step] = editingShade;
            throw Error('Палитра изменилась. Сейчас в проекте ' + palette.scales[family][step] + '. Проверьте цвет и повторите сохранение.');
          }
        }
        const message = response.headers.get('content-type')?.startsWith('text/plain') && await response.text();
        throw Error(message || 'Не удалось сохранить цвет. Обновите страницу и попробуйте ещё раз.');
      }
      const { revision } = await response.json();
      committed = true;
      channel?.postMessage(revision);
      await readSavedProject(change.token);
      if (!row) showSavedShade();
      output.textContent = 'Сохранено в проекте';
    } catch (error) {
      if (row) {
        const [family, step] = palette.roles[change.token];
        row.querySelector('.token-picker').value = step === null ? '' : family + '/' + step;
      }
      output.textContent = committed ? 'Цвет сохранён. Обновите страницу, чтобы увидеть его.' :
        error instanceof TypeError ? 'Нет связи с проектом. Обновите страницу и проверьте цвет.' : error.message;
    } finally {
      if (row) row.cells[2].append(output);
      for (const control of document.querySelectorAll(controls)) control.disabled = false;
      if (document.activeElement === document.body) {
        const target = row ? row.querySelector('.token-picker') : hexInput;
        (focused.isConnected && !focused.hidden && focused !== document.body ? focused : target).focus({ preventScroll: true });
      }
      saving = false;
    }
  }
  tokenTable.addEventListener('change', event => {
    if (!event.target.matches('.token-picker')) return;
    const [family, step] = event.target.value.split('/');
    saveChange({ token: event.target.closest('tr').dataset.catalogToken, shade: family ? [family, Number(step)] : null });
  });
  const normalizedHex = () => {
    const digits = hexInput.value.trim().replace(/^#/, '').toUpperCase();
    if (/^[0-9A-F]{6}$/.test(digits)) return '#' + digits;
    if (/^[0-9A-F]{3}$/.test(digits)) return '#' + Array.from(digits, char => char + char).join('');
    return null;
  };
  hexInput.addEventListener('input', () => {
    const hex = normalizedHex();
    if (hex) colorInput.value = hex;
    hexInput.removeAttribute('aria-invalid');
    shadeStatus.textContent = '';
  });
  colorInput.addEventListener('input', () => {
    hexInput.value = colorInput.value.toUpperCase();
    hexInput.removeAttribute('aria-invalid');
    shadeStatus.textContent = '';
  });
  dialog.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    const hex = normalizedHex();
    if (hex) return saveChange({ shade: editingShade, hex });
    hexInput.setAttribute('aria-invalid', 'true');
    shadeStatus.textContent = 'Введите 3 или 6 символов HEX, например #B7B7B7.';
    hexInput.focus();
  });
  reset.addEventListener('click', () => saveChange({ shade: editingShade, hex: null }));
  dialog.querySelector('#shade-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
  const sync = () => { if (!saving) checkVersion().catch(error => { note.textContent = error.message; }); };
  dialog.addEventListener('close', sync);
  if (channel) channel.onmessage = sync;
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
})();
