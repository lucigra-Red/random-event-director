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
    const proposal = raw.proposal?.id && raw.proposal?.summary ? { id: bounded(raw.proposal.id, 100), summary: text(raw.proposal.summary), messageId: bounded(raw.proposal.messageId, 100) || (messages.at(-1)?.role === 'assistant' && !messages.at(-1)?.refused ? messages.at(-1).id : '') } : null;
    const guide = raw.guide?.id && raw.guide?.summary
        ? { id: bounded(raw.guide.id, 100), summary: text(raw.guide.summary) } : null;
    if (guide && Array.isArray(raw.guide.pool) && raw.guide.pool.length && !state.storyMode && !state.progression?.started) {
        const candidates = raw.guide.pool.filter(item => item?.id && item.title && item.content);
        if (candidates.length) {
            state.eventPool = candidates.map(item => ({ ...item, ...sceneFields(item), status: 'available' }));
            state.stagePoolGuideId = guide.id;
            state.poolGenerated = true;
        }
    }
    const retryUser = messages.at(messages.at(-1)?.role === 'assistant' ? -2 : -1);
    state.discussion = { persona: normalizePersona(raw.persona, defaultPersona), messages, proposal, guide, lastUsed: text(raw.lastUsed), error: bounded(raw.error, 300),
        retryMessageId: retryUser?.role === 'user' && retryUser.id === raw.retryMessageId ? raw.retryMessageId : null };
    checked.add(state.discussion); return state.discussion;
}
