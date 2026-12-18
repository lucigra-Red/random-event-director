// Dedicated worker for a single OpenAI-compatible request via the host's own backend.
// No imports from the page, no persistent credentials, no retries.
function failure(data, status) {
    const error = data?.error ?? data;
    const message = error?.message || data?.message || (typeof error === 'string' && error);
    return Object.assign(new Error(message || '副 AI 接口返回错误'), {
        status: status || error?.status || error?.code || data?.status,
    });
}

function contentText(value) {
    if (typeof value === 'string') return value;
    if (!Array.isArray(value)) return '';
    return value.map(p => typeof p === 'string' ? p : ['text', 'output_text'].includes(p?.type) ? p.text : '').join('');
}

async function readStream(response, includeFinish) {
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let buffer = '', text = '', json = false, hasEvents = false;
    let finishReason, refusal;
    const result = () => includeFinish ? { content: text, finish_reason: finishReason, refusal } : text;
    function consume(block) {
        const lines = block.split(/\r\n|\r|\n/);
        const data = lines.filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
        if (!data.trim()) return false;
        hasEvents = true;
        if (data.trim() === '[DONE]') return true;
        if (lines.some(line => /^event:\s*error\s*$/.test(line))) {
            let detail;
            try { detail = JSON.parse(data); } catch { detail = data; }
            throw failure(detail);
        }
        const frame = JSON.parse(data);
        if (frame?.error) throw failure(frame);
        const choice = frame?.choices?.[0];
        if (includeFinish) {
            finishReason = choice?.finish_reason ?? finishReason;
            refusal ||= Boolean(choice?.delta?.refusal || choice?.message?.refusal);
        }
        const chunk = contentText(choice?.delta?.content ?? choice?.message?.content ?? choice?.text);
        if (chunk) {
            text += chunk;
            self.postMessage({ progress: text.length });
        }
        return false;
    }
    try {
        while (true) {
            const { value, done } = await reader.read();
            buffer += decoder.decode(value, { stream: !done });
            // Some compatible backends answer a streaming request with one JSON document.
            if (!hasEvents && /^\s*[\[{]/.test(buffer)) json = true;
            if (!json) {
                const blocks = buffer.split(/\r\n\r\n|\n\n|\r\r/);
                buffer = blocks.pop();
                for (const block of blocks) if (consume(block)) return result();
            }
            if (done) break;
        }
        if (json) return JSON.parse(buffer);
        if (buffer.trim()) consume(buffer);
        if (!hasEvents && buffer.trim()) throw new SyntaxError();
        return result();
    } finally {
        await reader.cancel().catch(() => {});
    }
}

self.onmessage = async ({ data: { action, headers, payload, includeFinish } }) => {
    try {
        const endpoint = action === 'status' ? 'status' : 'generate';
        const response = await fetch('/api/backends/chat-completions/' + endpoint, {
            method: 'POST', mode: 'same-origin', credentials: 'same-origin', cache: 'no-store',
            headers, body: JSON.stringify(payload),
        });
        if (!response.ok) {
            const raw = await response.text();
            let detail;
            try { detail = JSON.parse(raw); } catch { detail = raw.slice(0, 500); }
            throw failure(detail, response.status);
        }
        const result = payload.stream && response.body ? await readStream(response, includeFinish) : await response.json();
        if (result?.error) throw failure(result);
        self.postMessage({ result });
    } catch (e) {
        self.postMessage({ error: { name: e.name, message: e.message, status: e.status } });
    }
};
