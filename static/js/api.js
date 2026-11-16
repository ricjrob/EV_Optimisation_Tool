// Backend errors are HTTP 4xx/5xx with JSON {"detail": "<string>"}.
async function errorFromResponse(response, fallbackMessage) {
    let detail = null;
    try {
        const body = await response.json();
        detail = body?.detail || body?.error || null;
    } catch {
        // Non-JSON error body: fall back to the generic message.
    }
    if (Array.isArray(detail)) {
        detail = detail.map(item => item?.msg ?? JSON.stringify(item)).join('; ');
    } else if (detail !== null && typeof detail !== 'string') {
        detail = JSON.stringify(detail);
    }
    return new Error(detail || fallbackMessage);
}

export async function getJson(url, fallbackMessage) {
    const response = await fetch(url);
    if (!response.ok) {
        throw await errorFromResponse(response, fallbackMessage);
    }
    return response.json();
}

export async function postJson(url, payload, fallbackMessage) {
    const response = await fetch(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
    });
    if (!response.ok) {
        throw await errorFromResponse(response, fallbackMessage);
    }
    return response.json();
}
