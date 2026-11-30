const specialForm = document.querySelector('.feedback__form');
const specialStatus = specialForm.querySelector('[role="status"]');
const contactMethods = specialForm.querySelectorAll('[name="contact_method"]');
const contactFields = specialForm.querySelectorAll('[data-contact]');
const interestSelect = specialForm.elements.interest;
const customInterestField = specialForm.querySelector('[data-custom-interest]');
const customInterestInput = customInterestField.querySelector('input');

function updateCustomInterest() {
  const show = interestSelect.value === 'other';
  customInterestField.hidden = !show;
  customInterestInput.disabled = !show;
}

interestSelect.addEventListener('input', updateCustomInterest);
interestSelect.addEventListener('change', updateCustomInterest);
updateCustomInterest();

for (const method of contactMethods) {
  method.addEventListener('change', () => {
    for (const field of contactFields) {
      const active = field.dataset.contact === method.value;
      field.hidden = !active;
      field.querySelector('input').disabled = !active;
    }
  });
}

for (const link of document.querySelectorAll('[data-interest]')) {
  link.addEventListener('click', () => {
    interestSelect.value = link.dataset.interest;
    updateCustomInterest();
  });
}

specialForm.addEventListener('submit', event => {
  event.preventDefault();
  // shortcut: no application endpoint yet; connect delivery before collecting requests.
  specialStatus.dataset.validationStatus = 'error';
  specialStatus.textContent = translateDost('Заявка не отправлена. Позвоните нам по номеру +998 90 915 70 09');
});
