import { errorMessage } from './dom.js';

export function showError(message) {
    errorMessage.textContent = message;
    errorMessage.classList.add('show');
}

export function showSuccess(message) {
    errorMessage.textContent = message;
    errorMessage.style.background = '#efe';
    errorMessage.style.color = '#0a7;';
    errorMessage.style.borderColor = '#cfc';
    errorMessage.classList.add('show');
    setTimeout(() => clearError(), 3000);
}

export function clearError() {
    errorMessage.classList.remove('show');
    errorMessage.style.background = '';
    errorMessage.style.color = '';
    errorMessage.style.borderColor = '';
}
