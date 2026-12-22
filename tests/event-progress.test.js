import test from 'node:test';
import assert from 'node:assert/strict';
import { Director } from '../engine.js';
import { completedStory } from '../story-worldbook.js';
import { requestPool } from '../api.js';
import { progressKey, linked, doupoMaterials } from '../doupo.js';
import { nativeHeaderReference } from '../headers.js';
import { Discussion } from '../discussion.js';

const prose = '众人沿着山路进入营地。'.repeat(50);
const yes = '<!-- chuyue_plot_complete:true -->\n尾声。\n<状态>结束</状态>' + prose;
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
    function reply(mes = prose) {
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
            assert.ok(p.includes(current().endToken)); assert.doesNotMatch(p, /chuyue_plot_complete/);
            assert.equal(p.includes(ending === 'smart' ? '收尾提醒' : '进入收尾阶段'), i === target);
            reply(prose);
        }
        if (ending === 'smart') {
            assert.equal(current().turns, target);
            assert.match(start(), /收尾提醒/); reply(current().endToken + prose);
        }
        if (mode === 'chain') {
            assert.equal(s.progression.awaitingNext, true);
            await d.refill(); assert.equal(s.progression.stageIndex, 2);
            start(); reply(current().endToken + prose);
            assert.equal(s.progression, null);
        }
        assert.ok(!current());
    });
}
test('进卡不读正文，下一次正常生成补计遗漏楼层，暂停和重放不计数', () => {
    const { d, ctx, s, start, reply } = fixture('story', 'smart');
    start();
    let reads = 0;
    ctx.chat.push({ get mes() { reads++; return prose; }, gen_finished: 'ok' });
    d.switchChat();
    assert.equal(reads, 0);
    assert.equal(s.storyEpisode.turns, 0);
    d.start('normal');
    assert.ok(reads > 0);
    assert.equal(s.storyEpisode.turns, 1);
    d.switchChat(); assert.equal(s.storyEpisode.turns, 1);
    d.update({ enabled: false }); ctx.chat.push({ mes: yes, gen_finished: 'ok' }); d.update({ enabled: true });
    d.switchChat(); assert.equal(s.storyEpisode.turns, 1);
    start(); reply(prose); assert.equal(s.storyEpisode.turns, 2);
    d.start('regenerate'); ctx.chat.pop(); d.intercept('regenerate'); reply(yes);
    assert.equal(s.storyEpisode.turns, 2);
});
test('副 AI 请求不主动携带输出限制', async () => {
    let body;
    await requestPool({ ChatCompletionService: { sendRequest(p) { body = p; return { content: 'ok' }; } } },
        [], { headerPreset: nativeHeaderReference('demo'), maxOutputTokens: 2200 }, new AbortController().signal, { endpoint: 'https://test.invalid/v1', apiKey:'x', model:'test' });
    assert.ok(!('max_tokens' in body || 'max_completion_tokens' in body));
});
for (const phase of ['complete', 'incomplete', 'stopped']) test('强制模式：专属标识 以完成楼层为准 ' + phase, () => {
    const { d, ctx, s, start } = fixture('story', 'smart');
    s.injectionMode = 'force';
    start();
    const bound = d.forcedEvent(), info = { requestRole:'foreground', eventPresent:true };
    d.transport(bound, 'start', info);
    ctx.chat.push({ mes: s.storyEpisode.endToken + prose, gen_finished: 'done' });
    if (phase === 'stopped') d.stop(true);
    d.receive(ctx.chat.length - 1);
    if (phase !== 'stopped') assert.equal(s.storyEpisode, null);
    d.transport(bound, phase, info);
    d.end('normal'); d.switchChat();
    if (phase !== 'stopped') assert.equal(s.storyEpisode, null);
    else assert.equal(s.storyEpisode.turns, 0);
});

test('重大事件在传输不可见且正文延迟写入时正常计数', async () => {
    const { d, ctx, s, start } = fixture('major', 'smart');
    s.injectionMode = 'force';
    assert.ok(await d.rollNow());
    start();
    d.run.requestStatus = 'missing';
    d.run.transportPending = 1;
    d.end('normal');
    ctx.chat.push({ mes: prose });
    await new Promise(resolve => setTimeout(resolve, 350));
    assert.equal(s.majorEvent.turns, 1);
    d.receive(ctx.chat.length - 1);
    assert.equal(s.majorEvent.turns, 1);
    d.dispose();
});

test('首行只有标记没有正文时不结束，未到目标时可以自然结束', () => {
    const { d, s, start, reply } = fixture('story', 'smart');
    start(); reply(s.storyEpisode.endToken);
    assert.equal(s.storyEpisode.turns, 0);
    d.switchChat(); start(); reply(s.storyEpisode.endToken + prose);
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
test('缺少正文提取规则时，每次仍读取普通模式最近六层', async () => {
    const { d, s, ctx } = fixture('plain');
    s.contextMessages = 16;
    ctx.chat = Array.from({ length: 20 }, (_, i) => ({ mes: '正文' + i, gen_finished: 'ok', is_user: i % 2 === 1 }));
    const lengths = [];
    d.request = async (_, messages) => {
        lengths.push(JSON.parse(messages.find(x => x.role === 'user').content).recent_story.length);
        return JSON.stringify({ events: [{ title: '剧情', content: '新线索' + lengths.length }] });
    };
    for (let i = 0; i < 3; i++) assert.ok(await d.refill(true));
    assert.deepEqual(lengths, [6, 6, 6]);
});
test('已生效的剧情使用新楼层计数，缺少完成字段时等待结束通知', () => {
    const { d, ctx, s, start, reply } = fixture('story', 'smart');
    start(); reply();
    const track = s.storyEpisode;
    assert.equal(track.turns, 1);
    d.start('normal'); d.intercept('normal'); // 第二条 AI 回复沿用同一条用户消息。
    d.run.requestStatus = 'missing'; d.run.requestFinal = true;
    ctx.chat.push({ mes: prose });
    d.receive(ctx.chat.length - 1, 'normal');
    assert.equal(track.turns, 1);
    d.end('normal');
    assert.equal(track.turns, 2);
    d.receive(ctx.chat.length - 1, 'normal');
    assert.equal(track.turns, 2);
});
for (const mode of ['plain', 'major', 'story', 'chain']) test(mode + ' 应用构想先询问，保留或替换正在推进的事件', async () => {
    const { d, s, start, reply } = fixture(mode);
    const disc = new Discussion(d);
    if (mode === 'story') {
        s.storyIndex = { version: 3, storyMode: 'semi', characterMode: 'mixed', creativeMode: 'world',
            materials: [{ i: 0, c: 0, title: '地区', content: '测试城市' }] };
    } else {
        s.eventPool[0].duration = 3;
        await d.rollNow();
        if (mode === 'chain') d.confirmEvent();
    }
    start(); reply();
    if (mode === 'chain') { await d.refill(); start(); reply(); }
    const previous = d.runningEvent(s);
    assert.ok(previous?.turns);
    const calls = [];
    d.request = async (_, messages) => {
        calls.push(JSON.stringify(messages));
        return JSON.stringify({ events: [1, 2, 3].map(i => ({ title: '出发' + i, content: '清晨的码头' + i })) });
    };
    s.discussion.proposal = { id: 'p', summary: '清晨乘船去海岛' };
    d.confirmReplacement = () => false;
    assert.equal(await disc.accept('p'), null);
    assert.equal(d.runningEvent(s), previous);
    assert.equal(s.discussion.proposal.id, 'p');
    assert.equal(calls.length, 0);
    d.confirmReplacement = () => true;
    assert.ok(await disc.accept('p'), s.error);
    assert.equal(calls.length, 1);
    assert.match(calls[0], /清晨乘船去海岛/);
    assert.equal(s.pendingEvent.guideId, s.discussion.guide.id);
    assert.match(s.pendingEvent.event.title, /出发/);
    assert.equal(s.eventPool.length, 2);
    if (mode === 'chain') assert.equal(s.pendingEvent.confirmed, false);
});
test('即时模式确认讨论后立即投掷，回复成功后清除', async () => {
    const { d, s, start, reply } = fixture('plain');
    const disc = new Discussion(d);
    s.diceMode = 'instant';
    const calls = [];
    d.request = async (_, messages) => {
        calls.push(JSON.stringify(messages));
        return JSON.stringify({ events: [1, 2, 3].map(i => ({ title: '门外' + i, content: '有人敲门' + i })) });
    };
    s.discussion.proposal = { id: 'a', summary: '唯一的讨论方向' };
    assert.ok(await disc.accept('a'));
    assert.ok(s.pendingEvent?.event.instant);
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
    ctx.chat.push({mes:prose, gen_finished:'done'});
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

test('重大事件遇到只有思考和变量的回复不推进，不足 500 字的正文不计数', async () => {
    const { d, s, start, reply } = fixture('major');
    assert.ok(await d.rollNow());
    await new Promise(resolve => setImmediate(resolve));
    start();
    reply('<think>过程</think><UpdateVariable>内容</UpdateVariable>');
    assert.equal(s.majorEvent?.turns ?? 0, 0);
    start();
    reply('嗯。');
    assert.equal(s.majorEvent?.turns, 0);
});

test('普通池刷新只统计完成并有正文的楼层', () => {
    const { d, s, ctx } = fixture('major');
    s.eventPoolGenerationTurn = 2;
    ctx.chat.push({ is_user: true, mes: '开始' },
        { mes: '有效正文', gen_finished: true },
        { mes: '还没完成', gen_finished: false },
        { mes: '<think>只有思考</think>', gen_finished: true },
        { mes: '短回复。', extra: { random_event_director_v1: { confirmedFloor: true } } });
    assert.equal(d.poolExpired(ctx, s), false);
    ctx.chat.push({ mes: '到了。', gen_finished: true });
    assert.equal(d.poolExpired(ctx, s), true);
});

for (const length of [499, 500, 501]) test('推进字数边界 ' + length, () => {
    const { d, s, start, reply } = fixture('story','smart');
    start();
    reply('<think>' + prose + '</think><story>' + '文'.repeat(length) + '</story>');
    assert.equal(s.storyEpisode.turns, Number(length >= 500));
    d.dispose();
});

test('空回重生成与 Swipe 可在传输缺失时计入同一楼层一次', () => {
    for (const type of ['regenerate','swipe']) {
        const { d, s, ctx, start, reply } = fixture('story','smart');
        s.injectionMode = 'force';
        start(); reply('');
        d.start(type); d.intercept(type);
        d.run.requestStatus = 'missing'; d.run.transportFailed = true;
        ctx.chat.at(-1).mes = prose;
        d.receive(ctx.chat.length - 1, type); d.end(type);
        assert.equal(s.storyEpisode.turns, 1);
        d.receive(ctx.chat.length - 1, type);
        assert.equal(s.storyEpisode.turns, 1);
        d.dispose();
    }
});

test('持续事件在没有生成回调且夹有系统楼层时仍可计数', () => {
    const { d, s, ctx, start, reply } = fixture('story','smart');
    start(); reply();
    ctx.chat.push({ is_user: true, mes: '继续' }, { is_system: true, mes: '系统' }, { mes: prose });
    d.receive(ctx.chat.length - 1);
    assert.equal(s.storyEpisode.turns, 2);
    d.receive(ctx.chat.length - 1);
    assert.equal(s.storyEpisode.turns, 2);
    d.dispose();
});

test('补算通知之前遗漏的楼层，并保留附加标记丢失的有效楼层', () => {
    const { d, s, ctx, start, reply } = fixture('story','smart');
    start(); reply();
    ctx.chat.push({ is_user: true, mes: '继续' }, { mes: prose, gen_finished: true },
        { is_user: true, mes: '继续' }, { mes: prose, gen_finished: true });
    d.receive(5); d.receive(5);
    assert.equal(s.storyEpisode.turns, 3);
    delete ctx.chat[1].extra;
    ctx.chat.pop(); d.invalidate('delete', 5);
    assert.equal(s.storyEpisode.turns, 2);
    assert.deepEqual(s.storyEpisode.floors.map(row => row.id), [1, 3]);
    d.dispose();
});

test('缺少注入记录和消息通知时，结束信号仍处理延迟写入的正文', async () => {
    const { d, s, ctx, start, reply } = fixture('story','smart');
    start(); reply();
    ctx.chat.push({ is_user: true, mes: '继续' });
    d.start('normal'); d.end('normal');
    ctx.chat.push({ mes: prose });
    await new Promise(resolve => setTimeout(resolve, 350));
    assert.equal(s.storyEpisode.turns, 2);
    d.dispose();
});

test('超过 500 字的 HTML 网关错误页面仍不计数', () => {
    const { d, s, start, reply } = fixture('story','smart');
    start(); reply('<html><title>502 Bad Gateway</title><body>' + prose + '</body></html>');
    assert.equal(s.storyEpisode.turns, 0);
    d.dispose();
});
