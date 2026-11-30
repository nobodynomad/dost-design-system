const callbackForm = document.querySelector('.feedback__form');
const callbackButton = callbackForm.querySelector('[type="submit"]');
const callbackStatus = callbackForm.querySelector('[role="status"]');
const callbackInputs = Array.from(callbackForm.querySelectorAll('input'));

function clearCallbackStatus() {
  callbackStatus.removeAttribute('data-validation-status');
  callbackStatus.replaceChildren();
}

function validateCallbackInput(input) {
  const feedback = document.getElementById(input.getAttribute('aria-describedby'));
  const wrapper = input.closest(input.type === 'checkbox' ? '.checkbox' : '.input-text');
  const valid = input.validity.valid;
  const text = feedback.querySelector('span');
  if (valid) {
    input.removeAttribute('aria-invalid');
    wrapper.removeAttribute('data-validation-status');
    text.textContent = '';
  } else {
    input.setAttribute('aria-invalid', 'true');
    wrapper.dataset.validationStatus = 'error';
    text.textContent = input.type === 'checkbox' || !input.value.trim() ? input.dataset.requiredMessage : input.dataset.formatMessage;
  }
  feedback.hidden = valid;
  return valid;
}

callbackForm.noValidate = true;
for (const input of callbackInputs) {
  input.addEventListener('input', () => {
    if (callbackStatus.dataset.validationStatus === 'success') clearCallbackStatus();
    if (input.hasAttribute('aria-invalid')) validateCallbackInput(input);
  });
}

callbackForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (callbackButton.disabled) return;
  clearCallbackStatus();
  const [firstInvalid] = callbackInputs.filter(input => !validateCallbackInput(input));
  if (firstInvalid) {
    firstInvalid.focus();
    return;
  }
  if (callbackForm.method === 'dialog' || location.protocol === 'file:') {
    callbackStatus.dataset.validationStatus = 'info';
    callbackStatus.textContent = translateDost('Заявка не отправлена. Для обратного звонка откройте страницу на сервере проекта');
    return;
  }

  const fields = new URLSearchParams(new FormData(callbackForm));
  callbackButton.disabled = true;
  for (const input of callbackInputs) {
    if (input.type === 'checkbox') input.disabled = true;
    else input.readOnly = true;
  }
  callbackStatus.dataset.validationStatus = 'info';
  callbackStatus.textContent = translateDost('Отправляем заявку…');
  try {
    const response = await fetch(callbackForm.action, { method: 'POST', body: fields });
    if (response.status !== 201) {
      callbackStatus.dataset.validationStatus = 'error';
      callbackStatus.textContent = translateDost(response.status === 422
        ? 'Проверьте имя, номер телефона и согласие'
        : 'Не удалось отправить заявку. Попробуйте ещё раз');
      return;
    }
    callbackForm.reset();
    callbackStatus.dataset.validationStatus = 'success';
    callbackStatus.replaceChildren(document.getElementById('feedback-success').content.cloneNode(true));
  } catch {
    callbackStatus.dataset.validationStatus = 'error';
    callbackStatus.textContent = translateDost('Не удалось отправить заявку. Проверьте соединение и попробуйте ещё раз');
  } finally {
    for (const input of callbackInputs) {
      if (input.type === 'checkbox') input.disabled = false;
      else input.readOnly = false;
    }
    callbackButton.disabled = false;
  }
});
