import { chatIdentity } from './chat-identity.js';
import { plays } from './play-styles.js';

const preferences = 'random_event_director_file_sources_v1';
// Only event data belongs here. In particular, never copy the whole chat,
// API configuration, prompt previews, discussion, or worldbook index.
const fields = [
    'eventPool', 'poolScene', 'poolFocusId', 'poolGenerated', 'eventPoolGenerationTurn',
    'poolRefreshTurns', 'pendingEvent', 'recentEvent', 'majorEvent', 'progression',
    'storyEpisode', 'storyHalted', 'storyPoolReferenceKey', 'storyPoolDate',
    'storyReferenceLabel', 'storyReferenceKey', 'storyDate', 'nextStoryPool',
    'stagePoolGuideId', 'storyPoolGuideId', 'fixedRoundProgress', 'nextDecision',
    'lastEventTurn', 'cycles', 'eventHistory',
];
const modeFields = ['storyMode', 'progressionMode', 'visualPlay', 'diceMode', 'doupoChoice'];

function eventData(state) {
    const data = {};
    for (const field of fields) if (state[field] !== undefined) data[field] = state[field];
    data.eventPool ??= [];
    data.cycles ??= {};
    return data;
}

function hasEvents(data) {
    return !!(data.pendingEvent || data.majorEvent || data.progression || data.storyEpisode ||
        data.eventPool?.length || data.eventHistory?.length || data.lastEventTurn || data.recentEvent ||
        data.poolGenerated);
}

function playKey(state) {
    if (state.storyMode) return 'dusk';
    if (state.progressionMode) return 'plot';
    return state.visualPlay === 'calm' ? 'calm' : 'change';
}

// Stable on HTTP as well as HTTPS. The full owner is checked on every read.
function fileName(owner) {
    let a = 2166136261, b = 5381;
    for (let i = 0; i < owner.length; i++) {
        const code = owner.charCodeAt(i);
        a = Math.imul(a ^ code, 16777619);
        b = Math.imul(b, 33) ^ code;
    }
    return 'chuyue-events-' + (a >>> 0).toString(16) + '-' + (b >>> 0).toString(16) + '.json';
}

function encode(value) {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(text);
}

async function readArchive(owner) {
    const response = await fetch('/user/files/' + fileName(owner), { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error('读取独立存档失败 · HTTP ' + response.status);
    const file = await response.json();
    if (file.version !== 1 || file.owner !== owner) throw new Error('独立存档与当前聊天不匹配');
    for (const entry of [file.current, file.previous].filter(Boolean)) {
        if (!Array.isArray(entry.data?.eventPool) || !entry.data.cycles || typeof entry.data.cycles !== 'object'
            || Array.isArray(entry.data.cycles) || (entry.data.eventHistory && !Array.isArray(entry.data.eventHistory))) {
            throw new Error('独立存档的事件数据不完整');
        }
    }
    if (!file.current) throw new Error('独立存档缺少当前进度');
    return file;
}

async function upload(ctx, file) {
    const response = await fetch('/api/files/upload', {
        method: 'POST', headers: ctx.getRequestHeaders(), signal: AbortSignal.timeout(15000),
        body: JSON.stringify({ name: fileName(file.owner), data: encode(file) }),
    });
    if (!response.ok) throw new Error('写入独立存档失败 · HTTP ' + response.status);
    if (!(await response.json()).path) throw new Error('酒馆未确认保存独立存档');
}

export function describeEvents(state, time) {
    const track = state?.storyEpisode || state?.progression || state?.majorEvent;
    const title = track?.event?.title || state?.pendingEvent?.event?.title;
    const parts = [title || '暂无进行中的事件'];
    if (track) parts.push('已推进 ' + (track.turns || 0) + ' 回合');
    parts.push('候选 ' + (state?.eventPool?.length || 0));
    if (time) parts.push(new Date(time).toLocaleString());
    return parts.join(' · ');
}

export class EventArchive {
    constructor(director, key) {
        this.director = director;
        this.key = key;
        this.writes = new Map();
    }
    current(ctx) {
        const s = this.session;
        return s && s.metadata === ctx.chatMetadata && s.owner === chatIdentity(ctx) ? s : null;
    }
    enter(ctx) {
        const owner = chatIdentity(ctx);
        if (!owner) { this.session = null; return; }
        if (this.current(ctx)) return;
        const raw = ctx.chatMetadata[this.key];
        const state = raw?.owner === owner ? raw : {};
        const session = this.session = {
            owner, metadata: ctx.chatMetadata, source: 'chat', loading: false,
            initial: state, last: null, notice: '', file: null, overlay: null,
        };
        if (ctx.extensionSettings?.[preferences]?.[owner]) void this.select('file', true);
        return session;
    }
    // Browsing chats must not serialize their event history. Take a baseline
    // only when the engine actually opens the state for editing.
    begin(ctx) {
        const session = this.current(ctx);
        if (session && session.last === null) {
            this.baseline(session, session.initial);
        }
    }
    baseline(session, state) {
        session.hadEvents = hasEvents(state);
        session.last = session.hadEvents || session.overlay ? JSON.stringify(eventData(state)) : '';
        delete session.initial;
    }
    live(session) {
        return !this.director.disposed && this.current(this.director.context()) === session;
    }
    report(session, error) {
        this.director.trace('独立事件存档', 'warn', error.message, {}, session.owner, '');
        if (this.live(session)) {
            session.notice = error.message;
            this.director.changed();
        }
    }
    async select(source, automatic = false) {
        const d = this.director, ctx = d.context(), session = this.current(ctx);
        if (!session || session.loading || d.busy || d.fill || d.discussion?.chatTask) return;
        const owner = session.owner;
        session.notice = '';
        try {
            let overlay = null;
            if (source !== 'chat') {
                const base = d.viewState(ctx);
                if (!base) return;
                session.loading = true;
                d.changed();
                await this.writes.get(owner);
                const file = await readArchive(owner);
                if (!this.live(session)) return;
                session.file = file;
                const entry = source === 'previous' ? file?.previous : file?.current;
                if (!entry) throw new Error('暂未找到这份独立存档，当前进度已保留。');
                overlay = { ...base, version: 1, owner, error: '', generationFailure: null,
                    refillAttempt: null, refillStopped: false, eventSavedAt: entry.savedAt };
                for (const field of fields) delete overlay[field];
                for (const field of modeFields) if (Object.hasOwn(entry.mode, field)) overlay[field] = entry.mode[field];
                const play = plays.find(item => item.key === playKey(overlay));
                if (!session.metadata[this.key] || play.key !== playKey(base)) {
                    const preset = overlay.storyMode ? base.storyDirectorPreset :
                        base.storyMode && base.visualPlay === overlay.visualPlay ? base.regularDirectorPreset : null;
                    overlay.directorPreset = { ...(preset || play.directorPreset) };
                    if (!session.metadata[this.key]) {
                        overlay.contextMessages = play.settings.contextMessages;
                        overlay.targetCount = play.settings.targetCount;
                    }
                }
                Object.assign(overlay, eventData(structuredClone(entry.data)));
            }
            if (!this.live(session)) return;
            d.run = null;
            d.clear();
            session.overlay = overlay;
            session.source = source;
            const selected = overlay || session.metadata[this.key] || {};
            this.baseline(session, selected);
            session.notice = source === 'previous' ? '正在查看上一份进度，可确认恢复或切回当前存档。' : '';
            if (!automatic && source !== 'previous' && ctx.extensionSettings) {
                const prefs = ctx.extensionSettings[preferences] ??= {};
                if (source === 'file') prefs[owner] = true;
                else delete prefs[owner];
                ctx.saveSettingsDebounced?.();
            }
        } catch (error) {
            this.report(session, error);
        } finally {
            session.loading = false;
            if (this.live(session)) d.changed();
        }
    }
    restore() {
        const d = this.director, ctx = d.context(), session = this.current(ctx);
        if (!session?.overlay || session.loading || d.busy || d.fill || d.discussion?.chatTask) return;
        d.save(ctx, session.overlay, true);
    }
    // A selected file stays detached until an event changes or recovery is confirmed.
    save(ctx, state, force = false) {
        const session = this.current(ctx);
        if (!session || session.loading || !ctx.getRequestHeaders) return;
        this.begin(ctx);
        const active = hasEvents(state);
        if (!active && !session.hadEvents && !force && !session.overlay) return;
        const data = eventData(state);
        const serialized = JSON.stringify(data);
        if (!force && serialized === session.last) {
            // Persist unrelated setting edits without copying the preview into the chat.
            if (session.overlay === state) {
                const original = ctx.chatMetadata[this.key] || {};
                const settings = { ...state };
                for (const field of [...fields, ...modeFields, 'eventSavedAt', 'directorPreset']) delete settings[field];
                ctx.chatMetadata[this.key] = { eventPool: [], cycles: {}, ...original, ...settings };
            }
            return;
        }
        session.hadEvents = active;
        session.last = serialized;
        const savedAt = Date.now();
        state.eventSavedAt = savedAt;
        if (session.overlay === state) {
            ctx.chatMetadata[this.key] = state;
            session.overlay = null;
            if (session.source === 'previous') session.source = ctx.extensionSettings?.[preferences]?.[session.owner] ? 'file' : 'chat';
            session.notice = '';
        }
        const mode = Object.fromEntries(modeFields.map(key => [key, state[key]]));
        const entry = { savedAt, mode, data: JSON.parse(serialized) };
        const owner = session.owner;
        const previousWrite = this.writes.get(owner);
        const task = (async () => {
            await previousWrite;
            const old = session.file ?? await readArchive(owner);
            const same = old && JSON.stringify(old.current.data) === serialized;
            const file = { version: 1, owner, current: entry, previous: same ? old.previous : old?.current || null };
            await upload(ctx, file);
            session.file = file;
            session.notice = '';
        })().catch(error => this.report(session, error)).finally(() => {
            if (this.writes.get(owner) === task) this.writes.delete(owner);
        });
        this.writes.set(owner, task);
    }
}
