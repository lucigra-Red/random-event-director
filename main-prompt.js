import { cleanedNarrative, cleanNarrativeText } from './story-text.js';
import { GenerationError } from './generation-errors.js';
import { manager, previewSources, filterPreview } from './preview-sources.js';
import { mainPresetFilter } from './preset-filter.js';


// Capture text only, without request parameters, credentials, images or tool schemas.
export function mainPromptText(payload, state, cycleKey = null, ctx = null, capture = null) {
    const source = payload?.messages ?? payload?.prompt;
    const stripPreset = mainPresetFilter(ctx);
    const owned = [...new Set([state.cycles[cycleKey]?.injection, state.pendingEvent?.injection,
        ...Object.values(state.cycles).slice(-40).map(c => c.injection)].filter(Boolean))];
    const clean = (value, role) => {
        if (typeof value !== 'string') return '';
        let text = value;
        for (const injection of owned) text = text.replaceAll(injection, '');
        return stripPreset(text.trim(), role);
    };
    let text;
    if (typeof source === 'string') {
        text = clean(source);
        capture?.({ rows: [{role: '', body: text}], original: source.length });
    }
    else if (Array.isArray(source)) text = source.map(row => {
        const role = ['system', 'user', 'assistant', 'tool', 'function'].includes(row?.role) ? row.role : 'context';
        const body = typeof row?.content === 'string' ? clean(row.content, role)
            : Array.isArray(row?.content) ? row.content.filter(part => part?.type === 'text').map(part => clean(part.text, role)).filter(Boolean).join('\n') : '';
        return { role, body };
    }).filter(row => row.body);
    else return '';
    if (Array.isArray(text)) {
        capture?.({ rows: text, original: source.reduce((sum, row) => sum + (typeof row?.content === 'string'
            ? row.content.length : Array.isArray(row?.content) ? row.content.reduce((n, part) => n + (part?.text?.length || 0), 0) : 0), 0) });
        text = text.map(({role, body}) => '[' + role + ']\n' + body).join('\n\n');
    }
    return text;
}

const normalized = text => text.trim().replace(/\r\n?/g, '\n').replace(/[^\S\n]+/gu, ' ').replace(/ *\n */g, '\n');
export function trimPromptHistory(rows, chat, plan, { matchWholeRowsAcrossRoles = false } = {}) {
    const index = new Map();
    const key = (role, text) => role + '\n' + text;
    const extracted = new Map();
    plan.raw.forEach((raw, i) => {
        const { speaker, text } = plan.recent[i];
        if (!extracted.has(raw)) extracted.set(raw, new Map());
        extracted.get(raw).set(speaker, text);
    });
    for (const m of chat) {
        if (typeof m?.mes !== 'string' || !m.mes.trim()) continue;
        const speaker = typeof m.name === 'string' && !/[\r\n]/.test(m.name) ? m.name.trim() : '';
        const known = extracted.get(m.mes)?.get(speaker || (m.is_user ? '玩家' : '角色'));
        const texts = new Set([m.mes, ...(m.is_user ? [] : [cleanedNarrative(m), known])].filter(Boolean));
        for (const body of [...texts]) {
            if (speaker) for (const colon of [':', '：']) {
                texts.add(speaker + colon + ' ' + body.trim());
                texts.add(speaker + colon + body.trim());
            }
        }
        const role = m.is_user ? 'user' : 'assistant';
        for (const text of texts) {
            const lines = normalized(text).split('\n');
            if (!lines[0]) continue;
            const roles = lines.join('').length >= 12 ? [role, ''] : [role];
            for (const kind of roles) {
                const id = key(kind, lines[0]);
                if (!index.has(id)) index.set(id, []);
                index.get(id).push(lines);
            }
        }
    }
    const preserved = new Set();
    let removed = 0;
    const context = [];
    for (const { role, body } of rows) {
        // Host formatting can change choices and variable blocks around the same reply.
        // Only discard a full assistant row when its entire cleaned text matches history.
        if (role === 'assistant') {
            const clean = normalized(cleanNarrativeText(body));
            const candidates = clean && index.get(key(role, clean.split('\n', 1)[0]));
            if (candidates && candidates.some(lines => lines.join('\n') === clean)) {
                removed += body.length;
                continue;
            }
        }
        const raw = body.split(/\r\n?|\n/), lines = raw.map(normalized), kept = [];
        for (let i = 0; i < raw.length;) {
            const sameRole = index.get(key(role, lines[i])) || [];
            const candidates = matchWholeRowsAcrossRoles && i === 0 && (role === 'user' || role === 'assistant')
                ? [...sameRole, ...(index.get(key('', lines[i])) || []).filter(candidate => candidate.length === lines.length)]
                : sameRole;
            const match = candidates.reduce((best, candidate) =>
                candidate.length > (best?.length || 0) &&
                (candidate.length === raw.length || candidate.length > 1 ||
                    (role && (i === 0 || !lines[i - 1]) && (i + 1 === lines.length || !lines[i + 1]))) &&
                candidate.every((line, j) => line === lines[i + j]) ? candidate : best, null);
            if (match) {
                removed += raw.slice(i, i + match.length).join('\n').length;
                i += match.length;
            } else kept.push(raw[i++]);
        }
        const remaining = kept.join('\n').trim();
        if (remaining) {
            if (role === 'user' || role === 'assistant' || !role) preserved.add(normalized(remaining));
            context.push(role ? '[' + role + ']\n' + remaining : remaining);
        }
    }
    return { text: context.join('\n\n'), removed,
        plan: { ...plan, recent: plan.recent.filter((_, i) => !preserved.has(normalized(plan.raw[i]))),
            samples: plan.samples.filter(i => !preserved.has(normalized(plan.raw[i])))
                .map(i => i - plan.raw.slice(0, i).filter(text => preserved.has(normalized(text))).length) } };
}

// Both SillyTavern and Luker return after GENERATE_AFTER_DATA when dryRun is true.
// A preview never owns the send button, the draft, a live reply, or its transport.
export class PromptPreview {
    constructor(director, context) {
        this.director = director;
        this.context = context;
        this.task = null;
    }
    start(options, dryRun) {
        if (dryRun === true && this.task && options?.quietImage === this.task.marker)
            this.task.started = true;
    }
    assembled(data, dryRun) {
        // Keep a reference until the host has finished running the remaining hooks.
        if (dryRun === true && this.task?.started) {
            this.task.data = data;
            try { this.task.sources = previewSources(this.context(), this.task.previous); }
            catch { this.task.sources = null; }
        }
    }
    async read(ctx, state, signal, capture) {
        const metadata = ctx.chatMetadata;
        const stale = () => signal?.aborted || this.director.disposed || this.context().chatMetadata !== metadata;
        const waitingSince = Date.now();
        while (true) {
            if (stale()) throw new GenerationError('cancelled', '已取消等待酒馆');
            const stream = this.context().streamingProcessor;
            if (!this.task && !this.director.busy && (!stream || stream.isFinished || stream.isStopped || stream.abortController?.signal.aborted)) break;
            if (Date.now() - waitingSince >= 60000)
                throw new GenerationError('prompt-busy', '等待酒馆释放生成任务已超过 60 秒，尚未请求副 AI');
            await new Promise(resolve => setTimeout(resolve, 150));
        }
        if (!['openai', 'textgenerationwebui'].includes(ctx.mainApi) || typeof ctx.generate !== 'function'
            || !ctx.eventTypes?.GENERATE_AFTER_DATA)
            throw new GenerationError('prompt-unsupported', '当前酒馆连接无法预览主提示词',
                { detail: '自动使用近期正文时，预览中的世界书与记忆可能不可用。' });
        const task = { marker: this.director.makeId(), previous: manager(ctx)?.messages };
        this.task = task;
        let timer;
        const stopped = new Promise((_, reject) => {
            const stop = error => {
                if (this.task === task) this.task = null;
                reject(error);
            };
            task.cancel = () => stop(new GenerationError('cancelled', '提示词参考已取消'));
            signal?.addEventListener('abort', task.cancel, { once: true });
            timer = setTimeout(() => stop(new GenerationError('prompt-timeout', '等待酒馆组装提示词已超时（60 秒），本次候选生成请求尚未发送')), 60000);
        });
        const assemble = async () => {
            await ctx.generate('normal', { automatic_trigger: true, quietImage: task.marker }, true);
            if (this.task !== task || stale()) return '';
            const data = task.data;
            task.started = false;
            if (!data) return '';
            // Let final message processors contribute on a detached copy. There is
            // no sendRequest/fetch after this hook, even if it outlives cancellation.
            const rows = data.prompt ?? data.messages;
            const ready = ctx.eventTypes.CHAT_COMPLETION_SETTINGS_READY;
            if (Array.isArray(rows) && ready && ctx.eventSource?.emit && !this.director.busy) {
                try {
                    const copy = { type: 'normal', messages: structuredClone(rows), dryRun: true };
                    await ctx.eventSource.emit(ready, copy);
                    if (this.task !== task || stale()) return '';
                    const filtered = filterPreview(copy.messages, task.sources);
                    const text = mainPromptText({ messages: filtered }, state, null, this.context(), value => capture?.({...value, before:copy.messages}));
                    if (text) return text;
                } catch {
                    if (this.task !== task || stale()) return '';
                    this.director.trace('提示词参考', 'warn', '预览副本处理失败，沿用酒馆已组装的提示词。');
                }
            }
            const filtered = filterPreview(data.messages ?? data.prompt, task.sources);
            return mainPromptText({ messages: filtered }, state, null, this.context(), value => capture?.({...value, before:data.messages ?? data.prompt}));
        };
        try {
            const text = await Promise.race([assemble(), stopped]);
            if (this.task !== task || stale()) throw new GenerationError('cancelled', '提示词预览已失效');
            if (!text) throw new GenerationError('empty-prompt', '未取得当前主提示词');
            return text;
        } catch (error) {
            if (error instanceof GenerationError) throw error;
            throw new GenerationError('prompt-interrupted', '酒馆未能完成提示词预览', { detail: error?.message });
        } finally {
            clearTimeout(timer);
            signal?.removeEventListener('abort', task.cancel);
            if (this.task === task) this.task = null;
        }
    }
    cancel() { this.task?.cancel(); }
}
