import test from 'node:test';
import assert from 'node:assert/strict';
import { Director, config, KEY } from '../engine.js';

function fixture() {
    let id = 0, calls = 0, prompt = '', randomCalls = 0, fail = false;
    const ctx = { chatId: 'A', characterId: 0, characters: [{ avatar: 'a.png' }], chatMetadata: {}, extensionSettings: {}, chat: [] };
    const options = { context: () => ctx, inject: value => { prompt = value; }, persist() {}, changed() {}, defer() {}, log() {},
        rng: () => { randomCalls++; return 0; }, makeId: () => String(++id), request: async () => {
            calls++; if (fail) throw new Error('模拟生成失败');
            return JSON.stringify({ events: Array.from({ length: 6 }, (_, i) => ({ title: `新池-${calls}-${i}`, content: `新情境-${calls}-${i}`, weight: 10 })) });
        } };
    let d = new Director(options); const s = d.state(); s.enabled = true; s.triggerProbability = 0;
    s.eventPool = Array.from({ length: 6 }, (_, i) => ({ id: `old-${i}`, title: `旧池-${i}`, content: `旧情境-${i}`, weight: 10, status: 'available' }));
    // Existing batch is young enough to isolate the trigger schedule from pool expiration.
    s.poolGenerated = true; s.poolRefreshTurns = 10;
    const start = () => { ctx.chat.push({ is_user: true, mes: `行动-${ctx.chat.length}` }); d.start('normal'); d.intercept('normal'); };
    const reply = (type = 'normal') => { ctx.chat.push({ mes: '完整正文', gen_finished: 'done' }); d.receive(ctx.chat.length - 1, type); d.end(type); };
    return { ctx, s, start, reply, get d() { return d; }, get prompt() { return prompt; }, get calls() { return calls; }, get randomCalls() { return randomCalls; },
        fail() { fail = true; }, restore() { d.dispose(); d = new Director(options); d.state(); }, dispose() { d.dispose(); } };
}

test('固定回合：默认关闭且间隔为 5，可设置并在首页持久化', () => {
    assert.equal(config().fixedRoundEnabled, false); assert.equal(config().fixedRoundInterval, 5);
    assert.equal(config({ fixedRoundInterval: 0 }).fixedRoundInterval, 1);
    assert.equal(config({ fixedRoundInterval: 1000 }).fixedRoundInterval, 100);
    const f = fixture(); try {
        f.ctx.chatId = null; f.d.update({ fixedRoundEnabled: true, fixedRoundInterval: 3 });
        assert.equal(f.d.settingsState().fixedRoundInterval, 3); assert.equal(f.d.settingsState().fixedRoundEnabled, true);
        f.ctx.chatId = 'B'; f.ctx.chatMetadata = {}; assert.equal(f.d.state().fixedRoundInterval, 3);
    } finally { f.dispose(); }
});

test('固定回合：忽略概率，到第 5 个新回合才抽取，刷新保留计数，下一周期重新计数', () => {
    const f = fixture(); try {
        f.d.update({ fixedRoundEnabled: true });
        for (let i = 1; i <= 4; i++) { f.start(); assert.equal(f.prompt, ''); f.reply(); assert.equal(f.s.fixedRoundProgress, i); }
        assert.equal(f.randomCalls, 0); f.restore();
        f.start(); assert.ok(f.prompt.includes('旧情境')); assert.equal(f.randomCalls, 1); f.reply(); assert.equal(f.s.fixedRoundProgress, 0);
        f.start(); assert.equal(f.prompt, ''); f.reply(); assert.equal(f.s.fixedRoundProgress, 1);
        assert.equal(f.calls, 0);
    } finally { f.dispose(); }
});

test('固定回合：静默、预览、失败不增加计数；成功重生成同回合只计一次', () => {
    const f = fixture(); try {
        f.d.update({ fixedRoundEnabled: true, fixedRoundInterval: 2 });
        f.start(); f.reply(); assert.equal(f.s.fixedRoundProgress, 1);
        f.d.start('quiet'); f.d.intercept('quiet'); f.d.start('normal', {}, true); assert.equal(f.s.fixedRoundProgress, 1);
        f.start(); const event = f.s.pendingEvent.event; f.d.stop(true); assert.equal(f.s.fixedRoundProgress, 1);
        f.d.start('regenerate'); f.d.intercept('regenerate'); assert.equal(f.s.pendingEvent.event, event);
        f.d.requestChecked({ readable: true, found: true }, true);
        f.reply('regenerate'); assert.equal(f.s.fixedRoundProgress, 0);
        f.d.start('regenerate'); f.d.intercept('regenerate'); f.reply('regenerate'); assert.equal(f.s.fixedRoundProgress, 0);
    } finally { f.dispose(); }
});

test('固定回合：修改间隔或关闭重置计数；关闭后恢复原概率', () => {
    const f = fixture(); try {
        f.d.update({ fixedRoundEnabled: true, fixedRoundInterval: 2 }); f.start(); f.reply();
        f.d.update({ fixedRoundInterval: 1 }); assert.equal(f.s.fixedRoundProgress, 0);
        f.start(); assert.ok(f.prompt); f.reply();
        f.d.update({ fixedRoundEnabled: false }); f.start(); assert.equal(f.prompt, ''); assert.equal(f.randomCalls, 2);
    } finally { f.dispose(); }
});

test('固定回合：切换角色的计数独立，池子用完也不提前生成', () => {
    const f = fixture(); try {
        f.d.update({ fixedRoundEnabled: true, fixedRoundInterval: 2 }); f.start(); f.reply(); const originalMetadata = f.ctx.chatMetadata;
        f.ctx.chatId = 'B'; f.ctx.chatMetadata = {}; f.d.switchChat(); assert.equal(f.d.state().fixedRoundProgress, 0);
        f.ctx.chatId = 'A'; f.ctx.chatMetadata = originalMetadata; f.d.switchChat(); assert.equal(f.d.state().fixedRoundProgress, 1);
        f.s.eventPool = []; f.start(); assert.equal(f.prompt, ''); f.reply(); assert.equal(f.s.fixedRoundProgress, 0); assert.equal(f.calls, 0);
    } finally { f.dispose(); }
});

test('重投：丢弃当前事件，从剩余候选抽取，始终不调用副 AI；空池不恢复旧事件', async () => {
    const f = fixture(); try {
        await f.d.rollNow(); const first = f.s.pendingEvent.event;
        assert.equal(await f.d.reroll(), true); assert.notEqual(f.s.pendingEvent.event.id, first.id);
        assert.equal(first.status, 'discarded'); assert.equal(f.s.eventPool.length, 4); assert.equal(f.calls, 0);
        f.s.eventPool = []; assert.equal(await f.d.reroll(), false); assert.equal(f.s.pendingEvent, null); assert.equal(f.calls, 0);
    } finally { f.dispose(); }
});

test('重投：失败回合已绑定的事件可替换，后续重生成只使用新事件', async () => {
    const f = fixture(); try {
        await f.d.rollNow(); f.start(); const old = f.s.pendingEvent.event, key = f.s.pendingEvent.cycleKey;
        assert.equal(await f.d.reroll(), false); assert.equal(f.s.pendingEvent.event, old); // Busy generation is protected.
        f.d.stop(true); assert.equal(await f.d.reroll(), true); const next = f.s.pendingEvent.event;
        assert.notEqual(next.id, old.id); assert.equal(f.s.pendingEvent.cycleKey, key); assert.equal(f.s.cycles[key].event, next);
        f.d.start('regenerate'); f.d.intercept('regenerate'); assert.ok(f.prompt.includes(next.content)); assert.ok(!f.prompt.includes(old.content));
    } finally { f.dispose(); }
});

test('重投：方向候选同样废弃旧事件，候选用完不自动重新生成方向', async () => {
    const f = fixture(); try {
        f.s.discussion.guide = { id: 'guide', summary: '方向', pool: f.s.eventPool.slice(0, 2) };
        await f.d.rollNow(); const old = f.s.pendingEvent.event;
        assert.equal(await f.d.reroll(), true); assert.notEqual(f.s.pendingEvent.event.id, old.id);
        assert.equal(await f.d.reroll(), false); assert.equal(f.s.pendingEvent, null); assert.equal(f.calls, 0);
    } finally { f.dispose(); }
});

test('重新生成：立即废弃旧候选，保留已抽取事件；失败后旧池也不会复活', async () => {
    const f = fixture(); try {
        await f.d.rollNow(); const pending = f.s.pendingEvent;
        assert.equal(await f.d.regeneratePool(), true); assert.equal(f.calls, 1);
        assert.equal(f.s.pendingEvent, pending); assert.ok(f.s.eventPool.every(event => event.title.startsWith('新池')));
        f.fail(); assert.equal(await f.d.regeneratePool(), false); assert.equal(f.calls, 2);
        assert.equal(f.s.eventPool.length, 0); assert.equal(f.s.pendingEvent, pending); assert.equal(f.s.refillStopped, true);
        assert.equal(await f.d.refill(), false); assert.equal(f.calls, 2);
    } finally { f.dispose(); }
});
