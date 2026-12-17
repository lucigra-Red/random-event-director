import { sceneFields } from './major-events.js';
import { isPersona, normalizePersona } from './personas.js';
const checked = new WeakSet();
const text = value => typeof value === 'string' ? value : '';
const bounded = (value, max) => typeof value === 'string' ? value.slice(0, max) : '';
export function discussionState(state, defaultPersona) {
    if (state.discussion && checked.has(state.discussion)) return state.discussion;
    const raw = state.discussion || {};
    const messages = Array.isArray(raw.messages) ? raw.messages.slice(-40).filter(m => m && ['user', 'assistant'].includes(m.role))
        .map(m => ({ id: bounded(m.id, 100), role: m.role, content: text(m.content),
            ...(m.role === 'assistant' && isPersona(m.persona) ? { persona: m.persona } : {}) })).filter(m => m.content) : [];
    const proposal = raw.proposal?.id && raw.proposal?.summary ? { id: bounded(raw.proposal.id, 100), summary: text(raw.proposal.summary) } : null;
    const guide = raw.guide?.id && raw.guide?.summary ? { id: bounded(raw.guide.id, 100), summary: text(raw.guide.summary),
        majorId: bounded(raw.guide.majorId, 100) || null,
        progressionFocus: bounded(raw.guide.progressionFocus, 220),
        pool: (Array.isArray(raw.guide.pool) ? raw.guide.pool : []).slice(0, 6).filter(e => e?.id && e.title && e.content)
            .map(e => ({ id: bounded(e.id, 100), title: text(e.title), content: text(e.content), type: bounded(e.type, 40),
                weight: Math.min(100, Math.max(1, Math.round(Number(e.weight) || 10))),
                ...sceneFields(e), castNote: bounded(e.castNote, 240), status: 'available' })) } : null;
    state.discussion = { persona: normalizePersona(raw.persona, defaultPersona), messages, proposal, guide, lastUsed: text(raw.lastUsed), error: bounded(raw.error, 300),
        retryMessageId: messages.at(-1)?.role === 'user' && messages.at(-1).id === raw.retryMessageId ? raw.retryMessageId : null };
    checked.add(state.discussion); return state.discussion;
}
