// The native radio groups and the sliders hold the committed inputs.
// Number fields may contain uncommitted drafts; no input drives a calculation.
for (const field of ['latitude', 'diameter']) {
    const slider = document.getElementById(`${field}-slider`);
    const number = document.getElementById(`${field}-number`);
    const error = document.getElementById(`${field}-error`);

    function validate() {
        const value = number.valueAsNumber;
        const valid = Number.isFinite(value) && value >= Number(number.min) && value <= Number(number.max);
        const message = valid ? '' : `Enter a number between ${number.min} and ${number.max}.`;
        if (valid) {
            number.removeAttribute('aria-invalid');
        } else {
            number.setAttribute('aria-invalid', 'true');
        }
        if (error.textContent !== message) error.textContent = message;
        return valid;
    }

    function commit() {
        if (!validate()) return;
        slider.value = number.value;
        // The range may normalize a long decimal. Both controls show its committed value.
        if (number.valueAsNumber !== Number(slider.value)) number.value = slider.value;
    }

    slider.addEventListener('input', () => {
        number.value = slider.value;
        validate();
    });
    number.addEventListener('input', validate);
    number.addEventListener('change', commit);
    number.addEventListener('blur', commit);
    number.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') commit();
    });
    validate();
}
