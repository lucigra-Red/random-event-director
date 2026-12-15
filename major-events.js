// The existing majorEvent slot also holds ordinary multi-turn scenes in 3.0.
const brief = (v, n = 160) => typeof v === 'string' ? v.trim().slice(0, n) : '';
export function sceneFields(row) {
    const fields = {};
    for (const key of ['summary', 'core', 'development', 'closing']) {
        const value = brief(row[key]);
        if (value) fields[key] = value;
    }
    if (row.character && typeof row.character === 'object') {
        const parts = ['name','identity','appearance','personality','motivation','meeting']
            .map(key => brief(row.character[key], 36)).filter(Boolean);
        if (parts.length) fields.castNote = parts.join('，');
    }
    const n = Math.round(Number(row.duration));
    const duration = (min, max, fallback) => Number.isFinite(n) && n > 0 ? Math.max(min, Math.min(max, n)) : fallback;
    if (row.severity === 'flash') return { ...fields, severity: 'flash', duration: 1 };
    if (row.severity === 'major') return { ...fields, severity: 'major', duration: duration(4, 8, 5) };
    // Legacy custom presets only provide an opening. Keep it single-use.
    if (row.duration != null || fields.core || fields.development || fields.closing)
        fields.duration = duration(2, 3, 2);
    return { ...fields, severity: 'ordinary' };
}

export function sceneDetail(e) {
    return e ? [e.content, e.core, e.development, e.closing, e.castNote].filter(Boolean).join('\n') : '';
}

export function majorInjection(track) {
    const e = track.event;
    if (!track.started) return ['「' + e.title + '」' + e.content, e.core].filter(Boolean).join('\n');
    const last = track.turns + 1 >= track.duration;
    return ['延续「' + e.title + '」，不重复开端，略过已解决或失效的内容。',
        e.core || (e.development ? '' : e.content), last ? e.closing : e.development].filter(Boolean).join('\n');
}

export function majorTurnEvent(major) {
    return { id: `${major.id}:ongoing`, title: major.event.title, content: major.event.content,
        type: major.event.type, weight: 10, severity: 'ordinary', majorContinuation: true, status: 'pending' };
}
