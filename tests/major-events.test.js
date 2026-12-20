import test from 'node:test';
import assert from 'node:assert/strict';
import { Director, config, parseEvents, poolPrompt } from '../engine.js';
import { DEFAULT_PRESET, MEDIUM_PRESET, PLOT_PRESET, STORY_PRESET, PresetLibrary } from '../presets.js';

const settle = () => new Promise(resolve => setImmediate(resolve));
function fixture({ duration = 5 } = {}) {
    let id = 0, prompt = '', paused = false, fail = false;
    const calls = [], waiting = [], queued = [];
    const ctx = { chatId: 'A', characterId: 0, characters: [{ avatar: 'a.png' }], chatMetadata: {}, extensionSettings: {}, chat: [] };
    const d = new Director({ context: () => ctx, persist() {}, changed() {}, log() {}, rng: () => 0,
        makeId: () => `id-${++id}`, inject: value => { prompt = value; }, defer: fn => queued.push(fn),
        request: async (_ctx, messages, settings) => {
            const index = calls.length; calls.push({ messages, focus: settings.majorEvent?.id || '' });
            if (paused) await new Promise(resolve => waiting.push(resolve));
            if (fail) throw new Error('模拟失败');
            return JSON.stringify({ events: Array.from({ length: 10 }, (_, n) => ({ title: `候选-${index}-${n}`, content: `内容-${index}-${n}`,
                severity: settings.majorEvent ? 'major' : 'ordinary', weight: 10 })) });
        } });
    const s = d.state(); Object.assign(s, { enabled: true, injectionMode: 'system', triggerProbability: 0, majorEventTurns: duration, poolGenerated: true, poolRefreshTurns: 10 });
    const root = { id: 'major-root', title: '秘密身份暴露', content: '有人识破了角色的秘密身份。', severity: 'major', weight: 10, status: 'available' };
    s.eventPool = [root, { id: 'ordinary', title: '普通事件', content: '朋友送来点心。', weight: 10, status: 'available' }];
    function start() { ctx.chat.push({ is_user: true, mes: `行动-${ctx.chat.length}` }); d.start('normal'); d.intercept('normal'); }
    async function finish(type = 'normal', mes = '事件继续发展。') {
        d.requestChecked({ readable: true, found: true }, true);
        ctx.chat.push({ mes, gen_finished: 'done' }); d.receive(ctx.chat.length - 1, type); d.end(type);
        for (const task of queued.splice(0)) task(); await settle();
    }
    return { d, s, ctx, calls, root, start, finish, get prompt() { return prompt; }, pause() { paused = true; },
        release() { paused = false; for (const resolve of waiting.splice(0)) resolve(); }, fail() { fail = true; }, dispose() { d.dispose(); } };
}

test('中量与剧情预设可选，轻量仍为默认；旧格式不误识别为重大事件', () => {
    const library = new PresetLibrary({ storage: () => ({}) });
    assert.deepEqual(library.list().map(p => p.id), [DEFAULT_PRESET.id, MEDIUM_PRESET.id, PLOT_PRESET.id, STORY_PRESET.id]);
    assert.throws(() => library.remove(MEDIUM_PRESET.id), /内置/);
    assert.throws(() => library.remove(PLOT_PRESET.id), /内置/);
    assert.equal(config().majorEventTurns, 5);
    assert.equal(parseEvents('{"events":[{"title":"普通","content":"内容","weight":1}]}', 1, () => 'x')[0].severity, 'ordinary');
    assert.equal(parseEvents('{"events":[{"title":"重大","content":"内容","severity":"major"}]}', 1, () => 'x')[0].severity, 'major');
});

test('重大事件暂停普通池，不发起中间请求', async () => {
    const f = fixture(); try {
        assert.equal(await f.d.rollNow(), true); await settle();
        assert.equal(f.s.majorEvent.remaining, 5); assert.equal(f.s.majorEvent.started, false);
        assert.equal(f.calls.length, 0); assert.equal(f.s.eventPool.length, 0);
        assert.equal(await f.d.refill(), false); assert.equal(f.calls.length, 0);
        assert.equal(f.s.pendingEvent.event.id, f.root.id);
    } finally { f.dispose(); }
});

test('默认五个成功正文回合：概率未触发也持续引导，末轮收尾并恢复普通池', async () => {
    const f = fixture(); try {
        await f.d.rollNow(); await settle();
        for (let round = 1; round <= 5; round++) {
            f.start(); assert.ok(f.prompt.includes('秘密身份暴露'));
            assert.equal(f.prompt.includes('进入收尾阶段'), round === 5);
            if (round > 1) assert.ok(f.prompt.includes('不重复开端'));
            await f.finish();
            assert.equal(f.s.majorEvent?.remaining ?? 0, 5 - round);
        }
        assert.equal(f.s.majorEvent, null); assert.equal(f.calls.at(-1).focus, ''); assert.equal(f.s.poolFocusId, '');
        f.start(); assert.equal(f.prompt, ''); await f.finish();
    } finally { f.dispose(); }
});

test('失败不扣回合，同楼层重生成和续写不重复扣回合；刷新保存倒计时', async () => {
    const f = fixture(); try {
        await f.d.rollNow(); await settle(); f.start(); f.d.stop(true); f.d.end(); assert.equal(f.s.majorEvent.remaining, 5);
        f.d.start('regenerate'); f.d.intercept('regenerate'); await f.finish('regenerate'); assert.equal(f.s.majorEvent.remaining, 4);
        f.d.start('regenerate'); f.ctx.chat.pop(); f.d.intercept('regenerate'); await f.finish('regenerate'); assert.equal(f.s.majorEvent.remaining, 4);
        f.d.start('continue'); f.d.intercept('continue'); await f.finish('continue'); assert.equal(f.s.majorEvent.remaining, 4);
        f.ctx.chatMetadata = JSON.parse(JSON.stringify(f.ctx.chatMetadata)); f.d.switchChat(); assert.equal(f.d.state().majorEvent.remaining, 4);
    } finally { f.dispose(); }
});

test('生效前重投取消重大事件并恢复原候选，不重新调用副 AI', async () => {
    const f = fixture(); try {
        await f.d.rollNow(); await settle(); const count = f.calls.length;
        assert.equal(await f.d.reroll(), true); assert.equal(f.s.majorEvent, null); assert.equal(f.s.pendingEvent.event.id, 'ordinary');
        assert.equal(f.calls.length, count);
    } finally { f.dispose(); }
});

test('普通持续事件按阶段注入，提前结束后继续使用原池', async () => {
    const f = fixture();
    try {
        Object.assign(f.root, { severity: 'ordinary', duration: 3, core: '关键线索', development: '沿线追查', closing: '线索收束' });
        await f.d.rollNow();
        f.start(); assert.match(f.prompt, /关键线索/); assert.doesNotMatch(f.prompt, /沿线追查/);
        await f.finish();
        f.s.triggerProbability = 100;
        f.start(); assert.match(f.prompt, /沿线追查/); assert.doesNotMatch(f.prompt, /线索收束/);
        await f.finish('normal', '<!-- chuyue_plot_complete:true -->\n找到线索。');
        assert.equal(f.s.majorEvent, null);
        assert.equal(f.s.eventPool[0].id, 'ordinary');
        assert.equal(f.calls.length, 0);
    } finally { f.dispose(); }
});

test('已生效后不再抽取其他事件，手动结束清理方向并生成普通池', async () => {
    const f = fixture(); try {
        await f.d.rollNow(); await settle(); f.start(); await f.finish();
        assert.equal(await f.d.rollNow(), false); assert.equal(await f.d.reroll(), false);
        assert.equal(f.s.majorEvent.remaining, 4); assert.equal(f.calls.length, 0);
        const facts = JSON.stringify(f.ctx.chat); assert.equal(await f.d.endMajor(), true);
        assert.equal(f.s.majorEvent, null); assert.equal(f.s.pendingEvent, null); assert.equal(JSON.stringify(f.ctx.chat), facts);
        assert.equal(f.calls.at(-1).focus, '');
        f.d.start('regenerate'); f.d.intercept('regenerate'); assert.equal(f.prompt, '');
    } finally { f.dispose(); }
});

test('切换聊天隔离重大事件，设置时长仅影响之后抽中的事件', async () => {
    const f = fixture(); try {
        await f.d.rollNow(); await settle(); f.d.update({ majorEventTurns: 2 }); assert.equal(f.s.majorEvent.duration, 5);
        const metadata = f.ctx.chatMetadata;
        f.ctx.chatId = 'B'; f.ctx.chatMetadata = {}; f.d.switchChat(); assert.equal(f.d.state().majorEvent, null);
        f.ctx.chatId = 'A'; f.ctx.chatMetadata = metadata; f.d.switchChat(); assert.equal(f.d.state().majorEvent.remaining, 5);
    } finally { f.dispose(); }
});

test('重大事件不提前补池，结束后的新池失败则暂停', async () => {
    const f = fixture(); try {
        f.fail(); await f.d.rollNow(); await settle(); assert.equal(f.s.refillStopped, false);
        f.start(); assert.ok(f.prompt.includes('秘密身份暴露')); await f.finish(); assert.equal(f.s.majorEvent.remaining, 4);
        assert.equal(f.calls.length, 0); await f.d.endMajor(); assert.equal(f.s.refillStopped, true);
        assert.equal(f.calls.length, 1);
    } finally { f.dispose(); }
});

test('强制方式在无待用小事件时也提供当前重大事件，等待完整传输才扣回合', async () => {
    const f = fixture(); try {
        f.s.injectionMode = 'force'; f.s.forceInjection = true;
        await f.d.rollNow(); await settle(); f.start();
        const target = f.d.forcedEvent(), details = { requestRole: 'foreground', eventPresent: true };
        f.d.transport(target, 'start', details);
        f.ctx.chat.push({ mes: '完整正文', gen_finished: 'done' }); f.d.receive(f.ctx.chat.length - 1, 'normal');
        assert.equal(f.s.majorEvent.remaining, 5);
        f.d.transport(target, 'complete', details); f.d.end('normal'); assert.equal(f.s.majorEvent.remaining, 4);
        assert.equal(f.s.pendingEvent, null); assert.ok(f.d.forcedEvent().injection.includes('秘密身份暴露'));
    } finally { f.dispose(); }
});

test('刷新后保留方向候选的重大类型，结束重大事件会清除相关方向候选', async () => {
    const f = fixture(); try {
        await f.d.rollNow(); await settle();
        f.s.discussion.guide = { id: 'guide', summary: '希望获得援助', majorId: f.root.id,
            pool: [{ ...f.root, id: 'guided', severity: 'ordinary' }] };
        f.ctx.chatMetadata = JSON.parse(JSON.stringify(f.ctx.chatMetadata)); f.d.switchChat();
        const restored = f.d.state();
        assert.equal(restored.discussion.guide.majorId, f.root.id);
        await f.d.endMajor(); assert.deepEqual(restored.discussion.guide.pool, []);
    } finally { f.dispose(); }
});

test('刷新不会把讨论方向中的重大事件降为普通事件', () => {
    const f = fixture(); try {
        f.s.discussion.guide = { id: 'guide', summary: '一次重大转折', pool: [{ ...f.root }] };
        f.ctx.chatMetadata = JSON.parse(JSON.stringify(f.ctx.chatMetadata)); f.d.switchChat();
        assert.equal(f.d.state().discussion.guide.pool[0].severity, 'major');
    } finally { f.dispose(); }
});

test('后续回合停止后重投遇到空池，重试仍携带重大事件方向', async () => {
    const f = fixture(); try {
        await f.d.rollNow(); await settle(); f.start(); await f.finish();
        await f.d.rollNow(); f.start(); f.d.stop(true);
        f.s.eventPool = []; assert.equal(await f.d.reroll(), false);
        f.d.start('normal'); f.d.intercept('normal');
        assert.ok(f.prompt.includes('秘密身份暴露'));
        assert.ok(f.prompt.includes('不重复开端'));
        await f.finish(); assert.equal(f.s.majorEvent.remaining, 3);
    } finally { f.dispose(); }
});
