// Tiny callback registry so tab modules can trigger each other without circular imports.
const handlers = new Map();

export function onAction(name, handler) {
    handlers.set(name, handler);
}

export function triggerAction(name) {
    return handlers.get(name)?.();
}
