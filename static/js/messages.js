import { errorMessage } from './dom.js';

export function showError(message) {
    errorMessage.textContent = message;
    errorMessage.classList.remove('success');
    errorMessage.classList.add('show');
}

export function showSuccess(message) {
    errorMessage.textContent = message;
    errorMessage.classList.add('show', 'success');
    setTimeout(() => clearError(), 3000);
}

export function clearError() {
    errorMessage.classList.remove('show', 'success');
}
