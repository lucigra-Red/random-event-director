import { GenerationError } from './generation-errors.js';
import { mainPresetFilter } from './preset-filter.js';


// Capture text only, without request parameters, credentials, images or tool schemas.
export function mainPromptText(payload, state, cycleKey = null, ctx = null) {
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
    if (typeof source === 'string') text = clean(source);
    else if (Array.isArray(source)) text = source.map(row => {
        const role = ['system', 'user', 'assistant', 'tool', 'function'].includes(row?.role) ? row.role : 'context';
        const body = typeof row?.content === 'string' ? clean(row.content, role)
            : Array.isArray(row?.content) ? row.content.filter(part => part?.type === 'text').map(part => clean(part.text, role)).filter(Boolean).join('\n') : '';
        return body ? `[${role}]\n${body}` : '';
    }).filter(Boolean).join('\n\n');
    else return '';
    return text;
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
        if (dryRun === true && this.task?.started) this.task.data = data;
    }
    async read(ctx, state, signal) {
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
                { detail: '请切换聊天补全或文本补全，或关闭“提示词参考”。' });
        const task = { marker: this.director.makeId() };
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
                    const text = mainPromptText(copy, state, null, this.context());
                    if (text) return text;
                } catch {
                    if (this.task !== task || stale()) return '';
                    this.director.trace('提示词参考', 'warn', '预览副本处理失败，沿用酒馆已组装的提示词。');
                }
            }
            return mainPromptText(data, state, null, this.context());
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
