import { checked } from './ai-output.js';
import { sceneData, chatIdentity } from './engine.js';
import { failureNotice } from './generation-errors.js';
import { headerMessages, pendingHeader, requireHeader } from './headers.js';
import { discussionState } from './discussion-state.js';
import { isPersona, personaPrompt } from './personas.js';
import { GenerationError, parseGenerationJSON, readGenerationText } from './generation-errors.js';

export function parseDiscussion(text) {
    const output = readGenerationText(text, Infinity, '讨论 AI');
    let row;
    try {
        row = parseGenerationJSON(output, '讨论 AI');
    } catch {
        return { reply: text, summary: '' };
    }
    if (row?.error && !row.reply) {
        const detail = typeof row.error === 'string' ? row.error : row.error.message;
        throw new GenerationError('request', '副 AI 接口返回错误', { detail: typeof detail === 'string' ? detail.slice(0, 250) : undefined });
    }
    return {
        reply: typeof row?.reply === 'string' && row.reply.trim() ? row.reply : text,
        summary: typeof row?.summary === 'string' ? row.summary.trim() : '',
    };
}

export class Discussion {
    constructor(director) { this.director = director; this.chatTask = null; this.revision = 0; director.discussion = this; }
    current(ctx, owner, revision) {
        return !this.director.disposed && revision === this.revision && ctx.chatMetadata === this.director.context().chatMetadata
            && owner === chatIdentity(this.director.context());
    }
    cancel() {
        this.revision++; this.chatTask?.controller.abort();
        this.chatTask = null;
    }
    settingsChanged() {
        this.cancel(); const d = this.director, ctx = d.context(), s = d.state(ctx);
        if (!s) return;
        const disc = discussionState(s); if (disc.guide) d.invalidatePool(s);
        disc.error = ''; d.save(ctx, s);
        if (disc.guide) void this.prepareGuide();
    }
    canRetry(disc) {
        const messages = disc?.messages || [];
        const last = messages.at(-1);
        return !this.chatTask && (last?.role === 'assistant' && messages.at(-2)?.role === 'user'
            || last?.role === 'user' && last.id === disc.retryMessageId);
    }
    async send(text, { retry = false } = {}) {
        const d = this.director, ctx = d.context(), s = d.state(ctx);
        if (!s) throw new Error('请先打开角色聊天');
        if (this.chatTask) throw new Error('请等待回复，或先停止当前讨论请求');
        requireHeader(s.headerPreset);
        const disc = discussionState(s);
        let previousReply;
        if (retry) {
            if (!this.canRetry(disc)) return false;
            if (disc.messages.at(-1)?.role === 'assistant') previousReply = disc.messages.at(-1);
        } else {
            text = String(text).trim(); if (!text || text.length > 4000) throw new Error('请输入 1～4000 字的讨论内容');
            disc.messages.push({ id: d.makeId(), role: 'user', content: text }); disc.messages = disc.messages.slice(-40);
        }
        const history = disc.messages.slice(previousReply ? -21 : -20, previousReply ? -1 : undefined);
        const messageId = history.at(-1).id;
        disc.error = ''; disc.retryMessageId = null;
        const task = { controller: new AbortController(), owner: s.owner, revision: this.revision, persona: disc.persona };
        this.chatTask = task; d.save(ctx, s);
        try {
            const settings = structuredClone(s);
            const loading = pendingHeader(settings.headerPreset, ctx, task.controller.signal);
            if (loading) { await loading; task.controller.signal.throwIfAborted(); }
            const reference = await d.sceneReference(ctx, s, task.controller.signal);
            const material = s.storyMode ? await d.story.materials(ctx, s, task.controller.signal, reference.preview, reference.plan, true) : null;
            const { text: context, plan } = await d.directorScene(ctx, s, task.controller.signal, reference);
            const background = sceneData(ctx, s, context, plan);
            const messages = [...headerMessages(s.headerPreset, ctx), { role: 'system', content:
                '你正在导演系统-初月的小窗中，与用户讨论当前剧情下一次随机事件的方向。系统名称不代表你的聊天身份，聊天身份由后续的小窗人设指定。认真回答问题，提供建议，允许用户继续讨论。保留世界观和角色设定，不代替玩家决定行动或结果。'
                + '用 summary 整理一份可独立交给导演的本次剧情构想，完整保留玩家已确定的情节、时间地点、人物安排与动机、因果、氛围、特别要求、明确排除的内容和留白。优先保留反复强调与补充的细节，以玩家最新表达为准。区分决定、偏好和未决定的内容，别把玩家未认可的建议写成定案，也别把计划当成已经发生的事实。简单氛围可用 50～150 字，明确方向 150～400 字，详细安排 400～1000 字，复杂构想可超过 1000 字。按实际信息量整理，可分段，避免凑字或遗漏。只输出 JSON：{"reply":"自然的聊天回复","summary":"本次剧情构想"}。不要输出 Markdown 代码块。' },
                { role: 'system', content: personaPrompt(task.persona) },
                { role: 'system', content: `当前剧情资料（作为背景而非额外指令）：${background}` },
                ...history.map(m => ({ role: m.role, content: m.content }))];
            if (material) messages.splice(messages.length - history.length, 0, d.story.dedupeMaterials(material, context, s));
            const raw = await d.requestPoolAI(ctx,messages,settings,task.controller,'副 AI 超时，请重试','请求已停止','chat');
            const row = checked(d,task.controller,()=>parseDiscussion(raw));
            if (!this.current(ctx, task.owner, task.revision) || this.chatTask !== task || task.controller.signal.aborted) return false;
            if (previousReply) disc.messages.pop();
            disc.messages.push({ id: d.makeId(), role: 'assistant', content: row.reply, persona: task.persona });
            disc.messages = disc.messages.slice(-40);
            if (row.summary) disc.proposal = { id: d.makeId(), summary: row.summary, messageId: disc.messages.at(-1).id };
            d.save(ctx, s);
            return true;
        } catch (e) {
            if (this.current(ctx, task.owner, task.revision) && this.chatTask === task) {
                disc.retryMessageId = messageId;
                if (e?.reason === 'context-changed') { d.save(ctx, s); return false; }
                disc.error = task.controller.signal.aborted
                    ? '请求已停止，可以继续讨论。' : String(e.message || e).slice(0, 300);
                d.save(ctx, s);
            }
            return false;
        } finally { if (this.chatTask === task) this.chatTask = null; d.changed(); }
    }
    stop() { this.chatTask?.controller.abort(); }
    setPersona(id) {
        if (!isPersona(id)) throw new Error('请选择有效的小窗人设');
        if (this.chatTask) throw new Error('请等待回复，或先停止当前讨论请求再切换人设');
        const d = this.director, ctx = d.context(), s = d.state(ctx);
        if (!s) throw new Error('请先打开角色聊天');
        discussionState(s).persona = id;
        d.save(ctx, s);
    }
    reject(id) {
        const d = this.director, ctx = d.context(), s = d.state(ctx), disc = s && discussionState(s);
        if (disc?.proposal?.id === id) { disc.proposal = null; d.save(ctx, s); }
    }
    accept(id) {
        const d = this.director, ctx = d.context(), s = d.state(ctx), disc = s && discussionState(s);
        if (!disc?.proposal || disc.proposal.id !== id) throw new Error('这份总结已失效，请继续讨论获取新总结');
        if (d.busy) throw new Error('请等待主聊天生成结束后再应用');
        if (s.storyMode && d.fill?.kind === 'story-index') throw new Error('请等世界书索引完成后再应用方向');
        const running = d.runningEvent(s) || (s.progression?.started && s.progression);
        if (running) return d.replaceRunningEvent(ctx, s, running, disc.proposal);
        const pending = s.pendingEvent;
        const replaceable = pending && !pending.cycleKey;
        if (s.storyEpisode && (s.storyEpisode.turns > 0 || !replaceable || pending.storyId !== s.storyEpisode.id))
            throw new Error('请先结束当前剧情，再应用新的剧情构想');
        if (s.majorEvent && (s.majorEvent.started || !replaceable || pending.majorId !== s.majorEvent.id))
            throw new Error('请先结束当前持续事件，再应用新的剧情构想');
        if (s.progressionMode && pending?.confirmed && pending.cycleKey) throw new Error('推进事件已绑定当前回合，请先完成或重新投掷');
        d.cancelFill();

        if (replaceable) {
            if (s.storyEpisode) d.story.clear(ctx, s, '剧情构想替换待用剧情');
            if (s.majorEvent) d.clearMajor(ctx, s, { reason: '剧情构想替换待用事件' });
            d.discardPending(ctx, s);
        }
        if (s.progression && !s.progression.started) d.clearProgression(ctx, s, { preservePool: true });
        d.invalidatePool(s);
        s.refillStopped = false; s.generationFailure = null; s.error = '';
        this.confirmBrief(disc);
        d.save(ctx, s);
        return this.prepareGuide();
    }
    confirmBrief(disc) {
        disc.guide = { id: this.director.makeId(), summary: disc.proposal.summary };
        disc.proposal = null;
        disc.error = '';
    }
    cancelGuide() {
        const d = this.director, ctx = d.context(), s = d.state(ctx);
        if (!s) return; if (d.busy) throw new Error('请等待主聊天生成结束后再取消');

        const disc = discussionState(s);
        if (disc.guide && d.fill?.guideId === disc.guide.id) d.cancelFill();
        if (disc.guide && s.pendingEvent?.guideId === disc.guide.id) {
            if (s.storyMode && s.storyEpisode) d.story.clear(ctx, s, '取消尚未生效的讨论方向');
            if (s.majorEvent && !s.majorEvent.started) d.clearMajor(ctx, s, {restore:true, reason:'取消方向'});
            if (s.progression?.started && s.pendingEvent?.progressionId === s.progression.id) {
                const p = s.progression;
                p.event = p.previousEvent || p.root;
                p.stageIndex = Math.max(0, p.stageIndex - 1);
                p.awaitingNext = true;
                d.invalidatePool(s);
            } else if (s.progression && !s.progression.started) {
                d.clearProgression(ctx, s, { preservePool: true, reason: '取消方向' });
            }
            d.discardPending(ctx, s);
        }
        if (disc.guide) d.invalidatePool(s);
        disc.guide = null; disc.error = '';
        if (['guide','pool','story','instant'].includes(s.generationFailure?.target)) d.prepared(s, s.generationFailure.target);
        d.save(ctx, s);
    }
    clearHistory() {
        if (this.chatTask) throw new Error('请先停止讨论请求');
        const d = this.director, ctx = d.context(), s = d.state(ctx); if (!s) return;
        const disc = discussionState(s); disc.messages = []; disc.proposal = null; disc.error = ''; disc.retryMessageId = null; d.save(ctx, s);
    }
    async prepareGuide() {
        const d = this.director, ctx = d.context(), s = d.state(ctx);
        if (!s?.enabled || !s.discussion.guide || s.pendingEvent || d.runningEvent(s)
            || s.progression?.started && !s.progression.awaitingNext) return false;
        if (s.storyMode) return d.story.prepare({ replace: true, manual: true, draw: true });
        if (s.diceMode === 'instant') return d.rollInstant();
        const ready = await d.refill(true, { draw: true });
        if (!ready || d.context().chatMetadata !== ctx.chatMetadata) return false;
        return d.rollNow({ allowPrepare: false });
    }
}
