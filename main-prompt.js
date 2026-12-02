import { isSecondaryPayload, requestGenerationType } from './request-isolation.js';

const PREVIEW_MARKER = '__red_prompt_preview';

// Capture text only, without request parameters, credentials, images or tool schemas.
export function mainPromptText(payload, state, limit = state.contextChars, cycleKey = null) {
    const source = payload?.messages ?? payload?.prompt;
    const owned = [...new Set([state.cycles[cycleKey]?.injection, state.pendingEvent?.injection,
        ...Object.values(state.cycles).slice(-40).map(c => c.injection)].filter(Boolean))];
    let scanned = 0;
    const clean = value => {
        if (typeof value !== 'string' || scanned >= 2000000) return '';
        let text = value.slice(0, 2000000 - scanned); scanned += text.length;
        for (const injection of owned) text = text.replaceAll(injection, '');
        return text.trim();
    };
    let text;
    if (typeof source === 'string') text = clean(source);
    else if (Array.isArray(source)) text = source.slice(0, 2000).map(row => {
        const body = typeof row?.content === 'string' ? clean(row.content)
            : Array.isArray(row?.content) ? row.content.slice(0, 100).filter(part => part?.type === 'text').map(part => clean(part.text)).filter(Boolean).join('\n') : '';
        const role = ['system', 'user', 'assistant', 'tool', 'function'].includes(row?.role) ? row.role : 'context';
        return body ? `[${role}]\n${body}` : '';
    }).filter(Boolean).join('\n\n');
    else return '';
    if (text.length <= limit) return text;
    // Preserve both initial world/system information and the most recent conversation.
    const marker = '\n[中间部分因字数上限省略]\n';
    const head = Math.floor((limit - marker.length) / 2);
    return text.slice(0, head) + marker + text.slice(-(limit - marker.length - head));
}

// Assemble through the normal host pipeline and intercept only the marked transport.
export class PromptPreview {
    constructor(director, context, doc) { Object.assign(this, { director, context, doc }); this.task = null; }
    async read(ctx, state, signal) {
        if (this.task || this.director.busy || ctx.streamingProcessor && !ctx.streamingProcessor.isFinished)
            throw new Error('主提示词正在组装或主聊天正在生成，请结束后重试');
        const settingsEvent = ctx.eventTypes?.CHAT_COMPLETION_SETTINGS_READY;
        if (!['openai', 'textgenerationwebui'].includes(ctx.mainApi) || typeof ctx.generate !== 'function'
            || !ctx.eventTypes?.GENERATE_AFTER_DATA || ctx.mainApi === 'openai' && !settingsEvent)
            throw new Error('当前酒馆连接无法预览主提示词；请切换聊天补全或文本补全，或关闭“提示词参考”');
        if (signal?.aborted) throw new Error('提示词参考已取消');
        const task = { state, settingsEvent, metadata: ctx.chatMetadata, marker: this.director.makeId(),
            text: '', started: false, marked: false, cancelled: false,
            // Luker treats AbortError as a reason to abort the shared controller.
            // Its normal cleanup also recognizes an "aborted" message.
            stopError: new Error('Chuyue prompt preview aborted before dispatch') };
        this.task = task;
        const input = this.doc?.querySelector?.('#send_textarea'), draft = input?.value;
        const restore = () => { if (input && !input.value && draft) { input.value = draft; input.dispatchEvent(new Event('input', { bubbles: true })); } };
        // Never execute an unsent slash command or send the user's draft.
        if (input?.value) { input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true })); }
        let timer;
        const stopped = new Promise((_, reject) => {
            const cancel = message => { task.cancelled = true; reject(new Error(message)); };
            task.cancel = () => cancel('提示词参考已取消');
            signal?.addEventListener('abort', task.cancel, { once: true });
            timer = setTimeout(() => cancel('当前提示词组装超时，请检查其他扩展后重试'), 20000);
        });
        const generate = Promise.resolve().then(() => {
            if (task.cancelled || signal?.aborted || this.director.disposed || this.context().chatMetadata !== task.metadata)
                throw task.stopError;
            // An external signal makes the host reuse its previous controller.
            // quietImage is carried in host notifications and unused without a quiet prompt.
            return ctx.generate('normal', { automatic_trigger: true, quietImage: task.marker });
        }).catch(error => {
            if (error === task.stopError || task.blocked && error?.name === 'AbortError') return;
            if (!task.blocked && (error?.name === 'AbortError' || error?.message === 'Generation was aborted.'))
                throw new Error('读取当前提示词时，酒馆提前中止了生成；请重试', { cause: error });
            throw error;
        }).finally(() => {
            clearTimeout(timer); signal?.removeEventListener('abort', task.cancel); restore();
            if (task.started) ctx.activateSendButtons?.();
            if (this.task === task) this.task = null;
        });
        task.done = generate;
        try {
            await Promise.race([generate, stopped]);
            if (task.cancelled || signal?.aborted || this.director.disposed || this.context().chatMetadata !== task.metadata)
                throw new Error('提示词参考已取消或聊天已切换');
            if (!task.text) throw new Error('未取得当前主提示词，模拟请求可能被其他扩展提前终止；已停止事件生成');
            return task.text;
        } finally { clearTimeout(timer); signal?.removeEventListener('abort', task.cancel); }
    }
    start(options, dryRun) {
        const task = this.task;
        if (!task || dryRun || options?.quietImage !== task.marker) return false;
        task.started = true; return true;
    }
    markAssembled(payload, dryRun) {
        const task = this.task;
        const type = requestGenerationType(payload);
        if (!task?.started || task.marked || dryRun || !payload || isSecondaryPayload(payload)
            || type && type !== 'normal') return;
        if (typeof payload.prompt === 'string') {
            payload[PREVIEW_MARKER] = task.marker;
        } else {
            const rows = payload.prompt ?? payload.messages;
            if (!Array.isArray(rows)) return;
            // The chat host builds a new settings object from these rows.
            // Clone before marking so shared prompt objects stay untouched.
            const marked = rows.map(row => row && typeof row === 'object' ? { ...row, [PREVIEW_MARKER]: task.marker } : row);
            if (payload.prompt === rows) payload.prompt = marked;
            else payload.messages = marked;
        }
        task.marked = true;
    }
    markSettings(name, payload) {
        const task = this.task;
        if (!task?.marked || name !== task.settingsEvent || !Array.isArray(payload?.messages)
            || !payload.messages.some(row => row?.[PREVIEW_MARKER] === task.marker)) return;
        payload[PREVIEW_MARKER] = task.marker;
    }
    blockRequest({ route, payload, secondary }) {
        const task = this.task;
        if (!task?.marked || secondary || !['chat-backend', 'text-backend'].includes(route)) return null;
        const type = requestGenerationType(payload);
        if (type && type !== 'normal') return null;
        if (payload?.[PREVIEW_MARKER] !== task.marker
            && !(Array.isArray(payload?.messages) && payload.messages.some(row => row?.[PREVIEW_MARKER] === task.marker))) return null;
        task.blocked = true;
        if (!task.cancelled && this.context().chatMetadata === task.metadata)
            task.text = mainPromptText(payload, task.state, task.state.contextChars);
        return task.stopError;
    }
    cancel() {
        const task = this.task;
        task?.cancel?.();
        return task?.done;
    }
}
