import { checked } from './ai-output.js';
import { choose, poolPrompt } from './engine.js';
import { GenerationError } from './generation-errors.js';
import { crisisRule } from './crises.js';
import { pendingHeader } from './headers.js';
import { reading, requestReading } from './story-text.js';
import { indexed, startIndex, splitBatches, nextBatch, acceptBatch, missingIds, finishIndex, indexMessages, plotNames, castNames } from './story-index.js';
import { parseStoryJSON, storyMaterials, storyMessage, storyPromptKey, sameStoryWindow } from './story-worldbook.js';
import { currentStoryTime, storyTime } from './story-time.js';
import { linked, doupoMaterials, unlocked, progressKey } from './doupo.js';

export class StoryMode {
    constructor(director) { this.d = director; }
    current(ctx, s, epoch, signal, allowPaused = false) {
        const d = this.d;
        return !d.disposed && !signal.aborted && d.epoch === epoch && d.context().chatMetadata === ctx.chatMetadata
            && d.state()?.owner === s.owner && (s.enabled || allowPaused) && s.storyMode;
    }
    async buildIndex(ctx, s, task, send) {
        const d = this.d, signal = task.controller.signal;
        const current = () => this.current(ctx, s, task.epoch, signal, true);
        const job = s.storyDraft || await startIndex(ctx, signal);
        if (!current()) return false;
        s.storyDraft = job;
        const step = async (ids, last, repair = false) => {
            task.repair = repair;
            d.trace('剧情索引', 'info', repair ? '正在补读遗漏或重复的条目' : '正在读取第 ' + (job.done + 1) + ' / ' + job.batches.length + ' 批',
                { entries:ids.length, completed:job.rows.length, total:job.entries.length }, s.owner, '');
            d.changed();
            const raw = await send(indexMessages(job, ids, last), ids.length ? (last ? 'finalIndex' : 'index') : 'indexTypes');
            if (!current() || s.storyDraft !== job) return false;
            const count = job.rows.length;
            checked(d,task.controller,()=>acceptBatch(job, ids, parseStoryJSON(raw), last));
            if (last && (!job.storyMode || !job.characterMode)) {
                d.trace('剧情索引', 'info', '已保留有效索引条目，继续读取时可补齐缺失的类型。', { saved: job.rows.length - count }, s.owner, '');
            }
            if (!repair) job.done++;
            d.save(ctx, s);
            return true;
        };
        if (job.done === job.batches.length && (!job.storyMode || !job.characterMode)) {
            if (!await step([], true, true)) return false;
        }
        while (job.done < job.batches.length) {
            const ids = nextBatch(job);
            if (!await step(ids, job.done === job.batches.length - 1)) return false;
        }
        // One targeted pass only. Further gaps wait for an explicit retry.
        const missing = new Set(missingIds(job));
        if (missing.size) {
            const groups = splitBatches(job.entries.filter(e => missing.has(e.i)));
            for (const ids of groups) if (!await step(ids, false, true)) return false;
        }
        if (!current()) return false;
        const index = finishIndex(job);
        s.storyIndex = index;
        delete s.storyDraft;
        s.storyDate = ''; this.resetMaterials(s);
        d.trace('剧情索引就绪','success','全部条目已核对，已保存卡内世界书索引。',
            { entries:index.total, usable:index.materials.length, batches:job.batches.length, storyMode:index.storyMode, characterMode:index.characterMode },s.owner,'');
        d.save(ctx,s);
        return true;
    }
    resetMaterials(s) {
        this.d.invalidatePool(s);
        s.storyReferenceKey = ''; s.storyPoolReferenceKey = ''; s.storyReferenceLabel = ''; s.storyPoolDate = '';
    }
    configure(field, value) {
        const d = this.d, ctx = d.context(), s = d.state(ctx);
        const options = field === 'storyMode' ? plotNames : field === 'characterMode' ? castNames : null;
        if (!indexed(s?.storyIndex) || !s.storyMode || linked(ctx,s) || !options || !Object.hasOwn(options, value)) return false;
        if (d.fill || d.busy || d.discussion?.chatTask || d.discussion?.guideTask) return false;
        s.storyIndex[field] = value;
        this.resetMaterials(s);
        d.save(ctx,s);
        return true;
    }
    async materials(ctx, s, signal, suppliedPrompt = '', plan = null, previewAttempted = false) {
        if (linked(ctx,s)) {
            const m = await doupoMaterials(ctx,s,signal);
            return {role:'user',content:JSON.stringify({斗破设定:m.setting,说明:'资料可能描述其他时期。结合本局正文，只使用当前成立的设定。'})};
        }
        if (!indexed(s.storyIndex)) throw new Error('请手动读取世界书，建立完整剧情索引');
        const index = s.storyIndex;
        const entries = index.materials;
        signal?.throwIfAborted();
        const time = currentStoryTime(ctx);
        const dated = storyMaterials(entries, time);
        const recent = (plan || reading(ctx, s)).recent.map(m => m.text).join('\n');
        let prompt = suppliedPrompt;
        if (!dated.length && !prompt && !previewAttempted) {
            try {
                prompt = await this.d.previewMainPrompt(ctx, s, signal);
            } catch (error) {
                signal?.throwIfAborted();
                if (this.d.disposed ||
                    this.d.context().chatMetadata !== ctx.chatMetadata) throw error;
                this.d.trace('剧情定位回退', 'warn', '提示词预览不可用，使用近期正文与世界书通用设定。', { reason: error.reason || 'preview' }, s.owner, '');
            }
        }
        signal?.throwIfAborted();
        const message = storyMessage(entries, index, time, dated, prompt, recent, s.storyEchoes);
        const data = JSON.parse(message.content);
        s.storyDate = time?.text || '';
        s.storyReferenceKey = dated.length ? 'date:' + time.text
            : data.positioning_source + ':' + s.storyDate + ':' + storyPromptKey(prompt || recent);
        s.storyReferenceLabel = dated.length ? time.text : prompt ? '当前提示词剧情' : '近期正文与通用设定';
        this.d.trace('剧情资料读取', 'success', '本次定位依据：' + s.storyReferenceLabel,
            { storyTime: s.storyDate || null, storyTimeSource: time?.floor, source: data.positioning_source, totalEntries: entries.length,
                selectedEntries: data.worldbook.length, characters: message.content.length }, s.owner, '');
        return message;
    }
    dedupeMaterials(message, reference, state) {
        if (!reference) return message;
        const data = JSON.parse(message.content);
        if (!Array.isArray(data.worldbook)) return message;
        const normalize = text => text.trim().replace(/\s+/g, ' ');
        const context = normalize(reference);
        let removed = 0;
        for (const entry of data.worldbook) {
            if (typeof entry.content !== 'string') continue;
            const content = normalize(entry.content);
            if (content.length < 24 || !context.includes(content)) continue;
            removed += entry.content.length;
            delete entry.content;
        }
        if (!removed) return message;
        this.d.trace('世界书去重', 'info', '已保留索引条目的定位与限制，复用预览中已有的正文。',
            { worldbookFilteredChars: removed }, state.owner, '');
        return { ...message, content: JSON.stringify(data) };
    }
    prepare(options = {}) {
        const { manual = false, rebuild = false, reroll = false, draw = !manual || reroll } = options;
        const key = rebuild ? 'index' : reroll ? 'story-reroll' : draw ? 'story-roll' : 'story-pool';
        return this.d.preparations.run(key, () => this.prepareStory({ ...options, draw, reroll }), manual);
    }
    async prepareStory({ replace = false, manual = false, rebuild = false, indexOnly = false, reroll, draw }) {
        const d = this.d, ctx = d.context(), s = d.state(ctx);
        if (!s || !s.enabled && !indexOnly || !s.storyMode || d.disposed || d.busy || d.fill || d.discussion?.guideTask) return false;
        // First full-worldbook reading always requires an explicit read/rebuild action.
        const collab = linked(ctx,s);
        if (!collab && !indexed(s.storyIndex) && !rebuild) {
            if (manual) d.requestStoryReading?.();
            d.trace('剧情索引等待', 'skip', '首次使用需手动点击读取世界书，未发送副AI请求。', {}, s.owner, '');
            return false;
        }
        if (!manual && s.storyHalted) return false;
        if (draw && manual) s.storyHalted = false;
        if (s.storyEpisode) {
            if (rebuild) throw new Error('请先结束当前剧情，再重建索引');
            // Manual refresh replaces candidates only. Only a reroll replaces the active episode.
            if (!manual || (!replace && !reroll) || indexOnly) return false;
        }
        if (!manual && (d.refillBlocked(s, 'story') || s.storyManual)) return false;
        const shouldSelect = draw && (!s.storyEpisode || reroll);
        if ((s.storyPoolGuideId || null) !== (s.discussion.guide?.id || null)) replace = true;
        const time = currentStoryTime(ctx);
        const poolTime = storyTime(s.storyPoolDate || s.storyPoolReferenceKey?.slice(5));
        if (!collab && !replace && !rebuild && time && poolTime && s.storyPoolReferenceKey?.startsWith('date:') &&
            s.poolGenerated && s.eventPool.length && indexed(s.storyIndex) && sameStoryWindow(s.storyIndex.materials, poolTime, time)) {
            d.trace('剧情事件池复用', 'info', '适用剧情资料未变化，继续使用已有候选。', { count: s.eventPool.length }, s.owner, '');
            return !shouldSelect || this.select(ctx, s, reroll);
        }

        const controller = new AbortController(), epoch = d.epoch;
        const task = { controller, epoch, owner: s.owner, kind: rebuild ? 'story-index' : 'story',
            guideId: indexOnly ? null : s.discussion.guide?.id, reroll };
        d.fill = task; s.error = ''; d.save(ctx, s);
        const checkReroll = () => {
            if (reroll && d.busy) throw new GenerationError('context-changed', '主聊天正在生成，已保留当前剧情，请稍后重投。');
        };
        const send = async (messages, kind = 'story') => {
            controller.signal.throwIfAborted();
            if (!this.current(ctx, s, epoch, controller.signal, indexOnly)) throw new Error('剧情准备已取消');
            return d.requestPoolAI(ctx, messages, s, controller, '剧情准备超时', '剧情准备已取消', kind);
        };
        try {
            const loading = !indexOnly && pendingHeader(s.headerPreset, ctx, controller.signal);
            if (loading) { await loading; controller.signal.throwIfAborted(); }
            if (collab) {
                const m = await doupoMaterials(ctx,s,controller.signal);
                if (!this.current(ctx,s,epoch,controller.signal,indexOnly)) return false;
                if (indexOnly) return true;
                checkReroll();
                if (!replace && s.storyPoolReferenceKey === m.key && s.eventPool.length && (!shouldSelect || this.select(ctx,s,reroll))) return true;
                const allowed = await unlocked(m, messages => send(messages,'unlock'), parse => checked(d,controller,parse));
                const allowedIds = new Set(allowed.map(x => x.id));
                const reference = await d.sceneReference(ctx, s, controller.signal, true);
                const {text, plan} = await d.directorScene(ctx, s, controller.signal, reference);
                const messages = poolPrompt(ctx,s,s.targetCount,text,plan);
                requestReading(messages, plan);
                const sources = allowed.map(x => ({ ...x, 原著参考: m.plots.get(x.id)?.slice(0,2400) }));
                if (s.discussion.guide?.summary) messages.push({role:'user',content:'结合已解锁前置，遵循本次讨论方向：' + s.discussion.guide.summary});
                messages.push({role:'user',content:JSON.stringify({已解锁节点:sources,设定:m.setting})},
                    {role:'system',content:'斗破联动：只从上述已解锁节点引出预计可展开 ' + s.doupoTurns + ' 回合的剧情。每项增加整数 nodeId。原著结局不可直接写成已发生。若无合适节点，以 nodeId 0 写本局眼前原创的小目标、打听消息或准备资源，不引入任何原著节点或跳过前置。不得把准备写成已经取得物品或完成门槛。沿用所选导演预设的风格，输出 events 数组。'});
                const rule = crisisRule(messages, s, d.rng);
                const raw = await send(messages, 'doupo');
                const events = d.readEvents(controller,raw,s.targetCount,messages,s,{...rule, allowedNodes:allowedIds});
                for (const e of events) delete e.castNote;
                if (!this.current(ctx,s,epoch,controller.signal)) return false;
                if (progressKey(ctx,s) !== m.key) throw new GenerationError('context-changed', '本局正文已变化，请重新核对剧情前置');
                checkReroll();

                s.storyPoolReferenceKey = m.key; s.storyReferenceLabel = '斗破 · 本局剧情'; s.storyPoolDate = '';
                s.doupoAllowed = [...allowedIds];
                s.eventPool = events; s.poolGenerated = true; s.eventPoolGenerationTurn = ctx.chat.length;
                s.generationFailure = null; s.refillStopped = false;
                d.trace('斗破前置核对','info',`就近核对 ${m.nearby.length} 个节点，放行 ${allowed.length} 个。`,{},s.owner,'');
                return this.commitPool(ctx, s, shouldSelect, reroll);
            }
            if (rebuild && !await this.buildIndex(ctx,s,task,send)) return false;
            if (indexOnly) { s.refillStopped = false; s.generationFailure = null; d.save(ctx, s); return true; }
            task.kind = 'story'; d.changed();
            const messages = await d.poolMessages(ctx, s, s.targetCount, controller.signal);
            if (!this.current(ctx, s, epoch, controller.signal)) return false;
            const referenceTime = storyTime(s.storyDate);
            const referenceKey = s.storyReferenceKey, referenceLabel = s.storyReferenceLabel;
            checkReroll();
            if (!replace && s.poolGenerated && s.eventPool.length && s.storyPoolReferenceKey === referenceKey) {
                return !shouldSelect || this.select(ctx, s, reroll);
            }
            const rule = crisisRule(messages, s, d.rng);
            const response = await send(messages);
            const events = d.readEvents(controller, response, s.targetCount, messages, s, rule);
            for (const event of events) {
                if (s.storyIndex?.characterMode === 'fixed') delete event.castNote;
                event.duration = s.storyTurns;
            }
            if (!this.current(ctx, s, epoch, controller.signal)) return false;
            const liveTime = currentStoryTime(ctx);
            if (!sameStoryWindow(s.storyIndex.materials, referenceTime, liveTime)) throw new GenerationError('context-changed', '准备期间正文日期已改变，请重新投掷');
            checkReroll();
            s.storyDate = liveTime?.text || ''; s.storyPoolDate = s.storyDate;
            s.storyPoolReferenceKey = referenceKey.startsWith('date:') ? 'date:' + s.storyDate : referenceKey;
            s.storyReferenceKey = s.storyPoolReferenceKey;
            s.storyReferenceLabel = referenceKey.startsWith('date:') ? s.storyDate : referenceLabel;
            s.eventPool = events; s.poolGenerated = true;
            s.eventPoolGenerationTurn = ctx.chat.length; s.poolFocusId = `story:${referenceKey}`;
            s.refillStopped = false; s.generationFailure = null; s.error = '';

            d.trace('剧情事件池就绪', 'success', '已根据' + referenceLabel + '生成剧情池。', { storyTime: s.storyDate || null, source: referenceLabel, count: events.length }, s.owner, '');
            return this.commitPool(ctx, s, shouldSelect, reroll);
        } catch (error) {
            if (d.discardObsolete(error, controller.signal, task.kind, s.owner)) return false;
            if (!d.disposed && epoch === d.epoch && d.context().chatMetadata === ctx.chatMetadata && s.storyMode && (s.enabled || indexOnly)) {
                d.generationFailed(ctx, s, error, task.kind, { reroll, draw });
                d.fail(error);
            }
            return false;
        } finally { if (d.fill === task) d.fill = null; d.changed(); }
    }
    commitPool(ctx, s, draw, reroll) {
        s.storyPoolGuideId = s.discussion.guide?.id || null;
        s.nextStoryPool = !!s.storyEpisode && !draw;
        s.refillAttempt = null;
        if (draw) return this.select(ctx, s, reroll);
        this.d.save(ctx, s);
        return true;
    }
    select(ctx, s, reroll = false) {
        if ((s.storyEpisode && !reroll) || !s.eventPool.length) return false;
        if (linked(ctx,s)) {
            if (progressKey(ctx,s) !== s.storyPoolReferenceKey || !Array.isArray(s.doupoAllowed)) return false;
            const candidates = s.eventPool.filter(e => e.doupoNode === 0 || s.doupoAllowed.includes(e.doupoNode));
            if (!candidates.length) return false;
            s.eventPool = candidates;
        }
        const event = choose(s.eventPool, this.d.rng);
        if (reroll && s.storyEpisode) this.detach(s);
        s.nextStoryPool = false;
        s.refillStopped = false; s.generationFailure = null; s.error = '';
        event.status = 'pending'; s.eventPool = s.eventPool.filter(e => e.id !== event.id);
        s.storyEpisode = { id: this.d.makeId(), event: { ...event }, date: s.storyPoolDate, reference: s.storyReferenceLabel, turns: 0, duration: linked(ctx, s) ? s.doupoTurns : s.storyTurns };
        this.d.beginTrack(ctx, s, s.storyEpisode);
        s.pendingEvent = { cycleKey: null, event, storyId: s.storyEpisode.id, confirmed: true,
            guideId: s.discussion.guide?.id || null, injection: this.d.eventInjection(event, s, ctx) };
        this.d.save(ctx, s); return true;
    }
    detach(s) {
        const id = s.storyEpisode?.id;
        this.d.clear();
        s.storyEpisode = null; s.pendingEvent = null;
        // Clear stored injections so a later retry cannot leak a discarded direction.
        for (const cycle of Object.values(s.cycles)) if (id && cycle.storyId === id) { cycle.event = null; cycle.injection = ''; cycle.storyId = null; }
    }
    clear(ctx, s, reason = '手动结束剧情', discardPool = true) {
        const episode = s.storyEpisode;
        if (!linked(ctx,s) && episode?.turns > 0) {
            const { title, core, content } = episode.event;
            s.storyEchoes = [...(s.storyEchoes || []), { title, core, direction:content,
                floor:episode.floors.at(-1)?.id ?? ctx.chat.length - 1 }].slice(-3);
        }
        this.d.cancelFill(); this.detach(s);
        if (discardPool) { s.eventPool = []; s.poolGenerated = false; s.storyPoolGuideId = null; }
        s.nextStoryPool = false;
        s.refillAttempt = null; s.refillStopped = false; s.generationFailure = null; s.error = '';
        this.d.trace('剧情引导结束', 'info', reason, { storyTime: s.storyDate }, s.owner, ''); this.d.save(ctx, s);
    }
    async roll(reroll = false) {
        const d = this.d, ctx = d.context(), s = d.state(ctx);
        if (!s?.storyMode || !s.enabled || d.busy || d.fill || d.discussion?.guideTask) return false;
        s.storyHalted = false;
        if (s.storyEpisode && !reroll) return true;
        return this.prepare({ manual: true, draw: true, reroll });
    }
    end() {
        const d = this.d, ctx = d.context(), s = d.state(ctx);
        if (!s?.storyMode || d.busy) return false;
        this.clear(ctx, s); s.storyHalted = true; s.discussion.guide = null; d.save(ctx, s); return true;
    }
}
