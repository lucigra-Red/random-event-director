// Only repair punctuation outside strings, or literal controls inside strings.
// Never evaluate model output or complete an unfinished string.
function clean(text) {
    let quoted = false, escaped = false, result = '';
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (escaped) escaped = false;
        else if (quoted && c === '\\') escaped = true;
        else if (c === '"') quoted = !quoted;
        else if (quoted && c < ' ') { result += JSON.stringify(c).slice(1, -1); continue; }
        else if (!quoted && c === ',') {
            let j = i + 1;
            while (/\s/.test(text[j])) j++;
            if (text[j] === ']' || text[j] === '}') continue;
        }
        result += c;
    }
    return result;
}

function balancedEnd(s, start) {
    let depth = 0, string = false;
    for (let i = start; i < s.length; i++) {
        const c = s[i];
        if (string && c === '\\') { i++; continue; }
        if (c === '"') string = !string;
        if (string) continue;
        if (c === '[' || c === '{') depth++;
        else if ((c === ']' || c === '}') && !--depth) return i + 1;
    }
    return -1;
}

function salvage(s) {
    // Recover only complete direct array members of a recognizable event list.
    // An extraction rule or another field may precede events. Only accept a
    // top-level events key, never a quoted example or a nested suggestion.
    let start = 0;
    if (s[0] === '{') {
        let depth = 1, quoted = false;
        for (let i = 1; i < s.length && depth; i++) {
            const c = s[i];
            if (quoted && c === '\\') { i++; continue; }
            if (c === '"') {
                if (!quoted && depth === 1 && s.startsWith('"events"', i)) {
                    const key = s.slice(i).match(/^"events"\s*:\s*\[/);
                    if (key) { start = i + key[0].length - 1; break; }
                }
                quoted = !quoted;
            } else if (!quoted && (c === '[' || c === '{')) depth++;
            else if (!quoted && (c === ']' || c === '}')) depth--;
        }
    }
    const prefix = s.slice(start).match(/^\[\s*/);
    if (!prefix) return [];
    const rows = [];
    for (let i = start + prefix[0].length; s[i] === '{';) {
        const end = balancedEnd(s, i);
        if (end < 0) break;
        try { rows.push(JSON.parse(s.slice(i, end))); } catch { break; }
        i = end;
        while (/[\s,]/.test(s[i])) i++;
    }
    return rows;
}

function unwrap(value) {
    if (Array.isArray(value)) return { events: value };
    if (value && typeof value === 'object') {
        if (Array.isArray(value.events)) return value;
        if (typeof (value.content ?? value.description ?? value.eventContent) === 'string') return { events: [value] };
    }
    return value;
}

export function readObject(input, { events = false, strict = false, info = {} } = {}) {
    if (strict) return JSON.parse(input);
    const normalize = value => {
        const nested = value?.data ?? value?.result;
        if (nested && typeof nested === 'object' && !['events','exclude','entries','reply','allowed','content'].some(k => k in value)) {
            value = nested; info.repaired = true;
        }
        if (!events) return value;
        const output = unwrap(value);
        if (output !== value) info.repaired = true;
        return output;
    };
    try { return normalize(JSON.parse(input)); } catch { /* try the final answer */ }
    info.repaired = true;
    const body = input.slice(input.lastIndexOf('</think>') < 0 ? 0 : input.lastIndexOf('</think>') + 8);
    const blocks = [...body.matchAll(/\x60{3}(?:json)?\s*([\s\S]*?)\x60{3}/gi)];
    const text = clean(blocks.at(-1)?.[1] ?? body);
    const found = [];
    for (let i = 0; i < text.length; i++) {
        if (!['{','['].includes(text[i])) continue;
        const end = balancedEnd(text, i);
        if (end < 0) {
            if (!events) throw new SyntaxError();
            const rows = salvage(text.slice(i));
            if (rows.length) found.push({ events: rows });
            info.truncated = true;
            break;
        }
        try { found.push(normalize(JSON.parse(text.slice(i, end)))); } catch { /* malformed segment */ }
        i = end - 1;
    }
    if (events) {
        const batches = found.filter(row => Array.isArray(row?.events));
        // Several standalone events form one batch. For multiple complete
        // answers keep the last, so an earlier example can't pad the count.
        if (batches.length && batches.every(row => row.events.length === 1))
            return { ...batches.at(-1), events: batches.flatMap(row => row.events) };
        if (batches.length) return batches.at(-1);
    } else if (found.length === 1) return found[0];
    throw new SyntaxError();
}
