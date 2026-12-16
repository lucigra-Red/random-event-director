import test from 'node:test';
import assert from 'node:assert/strict';
import { Director } from '../engine.js';
import { completedStory } from '../story-worldbook.js';
import { requestPool } from '../api.js';
import { progressKey, linked, doupoMaterials } from '../doupo.js';
import { nativeHeaderReference } from '../headers.js';
import { Discussion } from '../discussion.js';

const yes = '<!-- chuyue_plot_complete:true -->\n尾声。\n<状态>结束</状态>';
function fixture(mode, endingMode = 'fixed') {
    let n = 0, prompt;
    const ctx = { characterId: 0, characters: [{ avatar: 'a' }], chatId: 'a', chatMetadata: {}, chat: [], extensionSettings: {} };
    const d = new Director({ context: () => ctx, inject: v => prompt = v, makeId: () => String(++n),
        log() {}, defer() {}, persist() {}, changed() {}, rng: () => 0, request: async () => JSON.stringify({ events: [{ title:'下一步', content:'新线索' + (++n) }] }) });
    ctx.getPresetManager = () => ({ getCompletionPresetByName: () => ({
        prompts: [{ identifier: 'p', role: 'system', content: 'style' }],
    }) });
    const s = d.state();
    s.headerPreset = nativeHeaderReference('demo');
    Object.assign(s, { enabled: true, targetCount: 1, injectionMode: 'system', triggerProbability: 0, endingMode, storyTurns: 2, doupoTurns: 3,
        majorEventTurns: 2, stageTurns: 2, progressionMode: mode === 'chain', progressionCycles: 2, poolGenerated: true });
    const event = { id: 'a', title: '初遇', content: '相遇', severity: mode === 'major' ? 'major' : 'ordinary', weight: 10, doupoNode: 0 };
    s.eventPool = [event];
    if (mode === 'story' || mode === 'doupo') {
        s.storyMode = true;
        if (mode === 'doupo') {
            ctx.characters[0].data = { extensions: { TavernHelper_scripts: [{ data: { chuyueCollab: 'chuyue.collab.doupo.v1' } }] } };
            s.doupoChoice = 'on'; s.doupoAllowed = []; s.storyPoolReferenceKey = progressKey(ctx, s);
        }
        assert.ok(d.story.select(ctx, s));
    }
    function start() { ctx.chat.push({ is_user: true, mes: '继续' }); d.start(); d.intercept(); return prompt; }
    function reply(mes = '正文') {
        ctx.chat.push({ mes, gen_finished: 'done' });
        d.receive(ctx.chat.length - 1); d.end('normal');
    }
    return { d, ctx, s, start, reply };
}
test('只接受完整首行标记，允许后置状态栏', () => {
    assert.equal(completedStory(yes), true);
    assert.equal(completedStory('正文\n' + yes), null);
    assert.equal(completedStory('<!-- chuyue_plot_complete:false -->\n正文'), false);
});
for (const mode of ['story', 'doupo', 'major', 'chain']) for (const ending of ['fixed','smart']) {
    test(mode + ' ' + ending, async () => {
        const { d, s, start, reply } = fixture(mode, ending);
        if (!s.storyMode) { assert.ok(await d.rollNow()); await new Promise(r => setImmediate(r)); }
        if (mode === 'chain') {
            assert.ok(d.confirmEvent()); start(); reply();
            assert.ok(s.progression.awaitingNext); await d.refill();
            assert.equal(s.progression.stageIndex, 1);
        }
        const current = () => s.storyEpisode || s.majorEvent || s.progression;
        const target = mode === 'doupo' ? 3 : 2;
        for (let i = 1; i <= target; i++) {
            const p = start();
            assert.match(p, /chuyue_plot_complete:true/); assert.ok(!p.includes('chuyue_plot_complete:false'));
            assert.equal(p.includes(ending === 'smart' ? '收尾提醒' : '进入收尾阶段'), i === target);
            reply('正文');
        }
        if (ending === 'smart') {
            assert.equal(current().turns, target);
            assert.match(start(), /收尾提醒/); reply(yes);
        }
        if (mode === 'chain') {
            assert.equal(s.progression.awaitingNext, true);
            await d.refill(); assert.equal(s.progression.stageIndex, 2);
            start(); reply(yes);
            assert.equal(s.progression, null);
        }
        assert.ok(!current());
    });
}
test('刷新恢复遗漏的完整楼层，暂停和重放不计数', () => {
    const { d, ctx, s, start, reply } = fixture('story', 'smart');
    start(); ctx.chat.push({ mes: '完成正文', gen_finished: 'ok' }); d.switchChat();
    assert.equal(s.storyEpisode.turns, 1);
    d.switchChat(); assert.equal(s.storyEpisode.turns, 1);
    d.update({ enabled: false }); ctx.chat.push({ mes: yes, gen_finished: 'ok' }); d.update({ enabled: true });
    d.switchChat(); assert.equal(s.storyEpisode.turns, 1);
    start(); reply('未结束'); assert.equal(s.storyEpisode.turns, 2);
    d.start('regenerate'); ctx.chat.pop(); d.intercept('regenerate'); reply(yes);
    assert.equal(s.storyEpisode.turns, 2);
});
test('副 AI 请求不主动携带输出限制', async () => {
    let body;
    await requestPool({ ChatCompletionService: { sendRequest(p) { body = p; return { content: 'ok' }; } } },
        [], { headerPreset: nativeHeaderReference('demo'), maxOutputTokens: 2200 }, new AbortController().signal, { endpoint: 'https://test.invalid/v1', apiKey:'x', model:'test' });
    assert.ok(!('max_tokens' in body || 'max_completion_tokens' in body));
});
for (const phase of ['complete', 'incomplete', 'stopped']) test('强制模式：首行 true 等待完整正文和传输 ' + phase, () => {
    const { d, ctx, s, start } = fixture('story', 'smart');
    s.injectionMode = 'force';
    start();
    const bound = d.forcedEvent(), info = { requestRole:'foreground', eventPresent:true };
    d.transport(bound, 'start', info);
    ctx.chat.push({ mes: yes, gen_finished: 'done' });
    d.receive(ctx.chat.length - 1);
    assert.equal(s.storyEpisode.turns, 0);
    if (phase === 'stopped') d.stop(true);
    d.transport(bound, phase, info);
    d.end('normal'); d.switchChat();
    if (phase === 'complete') assert.equal(s.storyEpisode, null);
    else assert.equal(s.storyEpisode.turns, 0);
});

test('首行只有标记没有正文时不结束，未到目标时可以自然结束', () => {
    const { d, s, start, reply } = fixture('story', 'smart');
    start(); reply('<!-- chuyue_plot_complete:true -->');
    assert.equal(s.storyEpisode.turns, 0);
    d.switchChat(); start(); reply(yes);
    assert.equal(s.storyEpisode, null);
});

test('联动脚本识别一次即可，世界书改变不影响本聊天，其他聊天独立', async () => {
    const { d, ctx, s } = fixture('plain');
    ctx.characters[0].data = { extensions: { TavernHelper_scripts: [{ data: { chuyueCollab: 'chuyue.collab.doupo.v1' } }] } };
    assert.ok(d.syncDoupoMode());
    ctx.characters[0].data = { character_book: { entries: [{ comment: '更新（故事线-7）', content: '新版' }] } };
    assert.equal((await doupoMaterials(ctx, s)).plots.get(7), '新版');
    ctx.characters[0].data = {};
    d.syncDoupoMode();
    assert.ok(linked(ctx, s));
    assert.equal((await doupoMaterials(ctx, s)).plots.size, 0);
    ctx.chatId = 'other'; ctx.chatMetadata = {};
    assert.ok(!linked(ctx, d.state()));
});
test('缺少正文提取规则时，后续请求恢复设定的楼层数', async () => {
    const { d, s, ctx } = fixture('plain');
    s.contextMessages = 16;
    ctx.chat = Array.from({ length: 20 }, (_, i) => ({ mes: '正文' + i, gen_finished: 'ok', is_user: i % 2 === 1 }));
    const lengths = [];
    d.request = async (_, messages) => {
        lengths.push(JSON.parse(messages.find(x => x.role === 'user').content).recent_story.length);
        return JSON.stringify({ events: [{ title: '剧情', content: '新线索' + lengths.length }] });
    };
    for (let i = 0; i < 3; i++) assert.ok(await d.refill(true));
    assert.deepEqual(lengths, [4, 16, 16]);
});
test('命轨进行中确认方向，等到下一阶段再生成，取消后可以重新抽取', async () => {
    const { d, s, start, reply } = fixture('chain');
    const disc = new Discussion(d);
    const calls = [];
    d.request = async (_, messages) => {
        calls.push(JSON.stringify(messages));
        return JSON.stringify({ events: Array.from({length:3}, (_,i) => ({ title: '剧情', content: '线索' + calls.length + '-' + i })) });
    };
    await d.rollNow(); d.confirmEvent(); start(); reply(); await d.refill();
    start(); reply();
    s.discussion.proposal = { id: 'p', summary: '下一段见面' };
    disc.accept('p');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls.length, 1);
    start(); reply(); await d.refill();
    assert.equal(calls.length, 2);
    assert.match(calls[1], /下一段见面/);
    assert.equal(s.pendingEvent.guideId, s.discussion.guide.id);
    disc.cancelGuide();
    assert.ok(s.progression.awaitingNext);
    assert.ok(await d.rollNow());
    assert.doesNotMatch(calls.at(-1), /下一段见面/);
    assert.equal(s.progression.stageIndex, 2);
});
test('即时投掷只在投掷时使用讨论方向，回复成功后清除', async () => {
    const { d, s, start, reply } = fixture('plain');
    const disc = new Discussion(d);
    s.diceMode = 'instant';
    const calls = [];
    d.request = async (_, messages) => {
        calls.push(JSON.stringify(messages));
        return JSON.stringify({ events: [{ title: '门外', content: '有人敲门' }] });
    };
    s.discussion.proposal = { id: 'a', summary: '唯一的讨论方向' };
    disc.accept('a');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls.length, 0);
    assert.ok(await d.rollNow());
    assert.equal(calls.length, 1);
    assert.match(calls[0], /唯一的讨论方向/);
    start(); reply();
    assert.equal(s.discussion.guide, null);
});
for (const empty of [true, false]) test((empty ? '空回' : '停止') + '后重投命轨，重生成只使用新事件一次', async () => {
    const { d, s, ctx, start, reply } = fixture('chain');
    s.targetCount = 2;
    d.request = async () => JSON.stringify({ events: [{title:'甲',content:'甲出现'}, {title:'乙',content:'乙出现'}] });
    await d.rollNow(); d.confirmEvent(); start(); reply(); await d.refill();
    const first = s.pendingEvent.event.id;
    start();
    if (empty) reply('');
    else { d.stop(true); d.end('normal'); }
    assert.ok(await d.perform('reroll'));
    const next = s.pendingEvent.event.id;
    assert.notEqual(first, next);
    d.start('regenerate'); d.intercept('regenerate');
    if (empty) ctx.chat.pop();
    ctx.chat.push({mes:'新正文', gen_finished:'done'});
    d.receive(ctx.chat.length - 1, 'regenerate'); d.end('regenerate');
    assert.equal(s.cycles[d.run.cycleKey].event.id, next);
    assert.equal(s.pendingEvent, null);
    assert.equal(s.progression.turns, 1);
    start();
    assert.ok(s.cycles[d.run.cycleKey].event.progressionContinuation);
});
test('删除当前阶段楼层后重新计算收尾时机', () => {
    const { d, ctx, s, start, reply } = fixture('story');
    start(); reply();
    ctx.chat.pop(); d.invalidate('delete', ctx.chat.length);
    assert.equal(s.storyEpisode.turns, 0);
    assert.doesNotMatch(start(), /进入收尾阶段/);
});
