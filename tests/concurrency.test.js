import test from 'node:test';
import assert from 'node:assert/strict';
import { install } from '../index.js';
import { parseEvents } from '../engine.js';
import { requestGenerationType, eventGenerationType, stripOwnedInjection } from '../request-isolation.js';

const KEY = 'random_event_director_one_turn';
function fixture() {
    const handlers = new Map(), clicks = new Set();
    // These cases exercise the non-forced injection path, including on chat switches.
    const defaults = { setupVersion: 1, injectionMode: 'user' };
    const ctx = { characterId: 0, characters: [{ avatar: 'a.png' }], chatId: 'A', chatMetadata: {},
        chat: [{ is_user: true, mes: '旅馆里的一天' }], mainApi: 'openai', extensionSettings: { random_event_director_default_settings_v1: defaults }, extensionPrompts: {},
        setExtensionPrompt(key, value) { this.extensionPrompts[key] = { value }; }, saveMetadata() {},
        eventSource: { on(key, fn) { handlers.set(key, [...(handlers.get(key) || []), fn]); },
            removeListener(key, fn) { handlers.set(key, handlers.get(key).filter(x => x !== fn)); } },
        eventTypes: Object.fromEntries(['GENERATION_STARTED', 'GENERATION_ENDED', 'GENERATION_STOPPED', 'MESSAGE_RECEIVED',
            'CHAT_CHANGED', 'GENERATE_AFTER_DATA', 'CHAT_COMPLETION_SETTINGS_READY', 'TEXT_COMPLETION_SETTINGS_READY'].map(x => [x, x])) };
    const doc = { querySelector: () => null, addEventListener: (type, fn) => clicks.add(fn), removeEventListener: (type, fn) => clicks.delete(fn) };
    const instance = install({ getContext: () => ctx }, doc), d = instance.director;
    d.defer = () => {}; d.log = () => {}; d.rng = () => 0;
    const s = d.state(); s.enabled = true; s.triggerProbability = 100;
    s.eventPool = parseEvents(JSON.stringify({ events: [{ title: '敲门', content: '门外响起三声敲门声。', weight: 10 }] }), 1, () => 'event-1');
    const emit = (name, ...args) => handlers.get(name)?.forEach(fn => fn(...args));
    const intercept = (type = 'normal') => globalThis.randomEventDirectorInterceptor([], 1000, () => {}, type);
    const start = (options = {}) => { emit('GENERATION_STARTED', 'normal', options, false); intercept(); return ctx.extensionPrompts[KEY].value; };
    const reply = () => { ctx.chat.push({ is_user: false, mes: '有人来到了门外。', gen_finished: 'done' }); emit('MESSAGE_RECEIVED', ctx.chat.length - 1, 'normal'); };
    const final = (prompt, type = 'normal') => emit('CHAT_COMPLETION_SETTINGS_READY', { type, messages: [{ role: 'system', content: prompt }] });
    return { ctx, d, s, emit, intercept, start, reply, final, log: instance.diagnostics, dispose: instance.dispose,
        get prompt() { return ctx.extensionPrompts[KEY]?.value; }, clickStop: () => clicks.forEach(fn => fn({ target: { closest: () => ({}) } })) };
}
function scenario(name, fn) { test(name, () => { const f = fixture(); try { fn(f); } finally { f.dispose(); } }); }

scenario('并发：静默召回的开始、拦截、结束和停止不清空主回合', f => {
    const prompt = f.start(), run = f.d.run, diagnostic = f.d.diagnosticRun, pending = f.s.pendingEvent;
    f.emit('GENERATION_STARTED', 'quiet', {}, false); f.intercept('quiet');
    f.emit('GENERATION_ENDED', 1); f.emit('GENERATION_STOPPED');
    f.emit('GENERATION_ENDED', { type: 'quiet' }); f.emit('GENERATION_STOPPED', 'quiet');
    assert.equal(f.d.run, run); assert.equal(f.d.diagnosticRun, diagnostic);
    assert.equal(f.d.busy, true); assert.equal(run.stopped, false); assert.equal(f.prompt, prompt); assert.equal(f.s.pendingEvent, pending);
    f.final(prompt); f.reply(); f.emit('GENERATION_ENDED', 2);
    assert.equal(f.s.pendingEvent, null); assert.equal(f.s.recentEvent.id, 'event-1'); assert.equal(f.prompt, ''); assert.equal(f.d.busy, false);
});

scenario('并发：后台发送数据只移除本插件注入，不修改主请求共享引用', f => {
    const prompt = f.start(); f.emit('GENERATION_STARTED', 'quiet', {}, false);
    const shared = [{ role: 'system', content: `其他插件的召回\n${prompt}` }, { role: 'user', content: '自己的问题' }];
    const payload = { type: 'quiet', messages: shared };
    f.emit('CHAT_COMPLETION_SETTINGS_READY', payload);
    assert.deepEqual(payload.messages, [{ role: 'system', content: '其他插件的召回\n' }, { role: 'user', content: '自己的问题' }]);
    assert.equal(shared[0].content, `其他插件的召回\n${prompt}`); assert.equal(f.prompt, prompt);
    assert.equal(f.d.run.requestStatus, 'unknown'); assert.ok(f.s.pendingEvent);
    f.final(prompt); f.reply();
    // A background payload assembled earlier can finish after the main reply as well.
    const late = { type: 'quiet', messages: shared }; f.emit('CHAT_COMPLETION_SETTINGS_READY', late);
    assert.equal(late.messages[0].content, '其他插件的召回\n'); assert.equal(f.prompt, '');
});

scenario('并发：两次召回交错，缺少请求类型的通知不冒充主请求', f => {
    const prompt = f.start();
    for (const type of ['quiet', 'impersonate']) f.emit('GENERATION_STARTED', type, {}, false);
    f.emit('GENERATE_AFTER_DATA', { prompt }, false);
    f.emit('CHAT_COMPLETION_SETTINGS_READY', { messages: [{ content: prompt }] });
    f.emit('GENERATION_STOPPED'); f.emit('GENERATION_ENDED', 1);
    assert.equal(f.d.run.requestStatus, 'unknown'); assert.equal(f.prompt, prompt);
    f.reply();
    assert.ok(f.s.pendingEvent); assert.equal(f.s.recentEvent, null); assert.equal(f.d.busy, false); assert.equal(f.prompt, '');
    assert.ok(f.log.entries.some(x => x.stage === '事件保留'));
});

scenario('并发：上一回合的延迟结束通知不能清除下一回合注入', f => {
    const first = f.start(); f.emit('GENERATION_STARTED', 'quiet', {}, false); f.final(first); f.reply();
    f.ctx.chat.push({ is_user: true, mes: '第二天' });
    f.s.eventPool = parseEvents(JSON.stringify({ events: [{ title: '访客', content: '陌生访客走进旅馆。' }] }), 1, () => 'event-2');
    const second = f.start();
    f.emit('GENERATION_ENDED', f.ctx.chat.length); f.emit('GENERATION_STOPPED');
    assert.equal(f.prompt, second); assert.equal(f.d.busy, true); assert.equal(f.d.run.stopped, false);
    f.final(second); f.reply(); assert.equal(f.s.recentEvent.id, 'event-2');
});

scenario('并发：主请求自身取消信号仍能停止，后台结束不能替代它', f => {
    const controller = new AbortController(); f.start({ signal: controller.signal });
    f.emit('GENERATION_STARTED', 'quiet', {}, false); f.emit('GENERATION_STOPPED'); assert.equal(f.d.busy, true);
    controller.abort(); assert.equal(f.d.run.stopped, true); assert.equal(f.d.busy, false); assert.equal(f.prompt, ''); assert.ok(f.s.pendingEvent);
    f.reply(); assert.equal(f.s.recentEvent, null);
});

scenario('并发：用户点击停止保持有效，停用导演也释放忙碌状态', f => {
    f.start(); f.emit('GENERATION_STARTED', 'quiet', {}, false); f.clickStop();
    assert.equal(f.d.busy, false); assert.equal(f.d.run.stopped, true); assert.ok(f.s.pendingEvent);
    f.start(); f.d.update({ enabled: false }); assert.equal(f.d.busy, false); assert.equal(f.d.run, null); assert.equal(f.prompt, '');
});

scenario('并发：切换聊天后旧主请求的取消信号不影响新聊天', f => {
    const old = new AbortController(); f.start({ signal: old.signal }); const original = f.s;
    f.ctx.chatId = 'B'; f.ctx.chatMetadata = {}; f.ctx.chat = [{ is_user: true, mes: '新角色的剧情' }]; f.emit('CHAT_CHANGED');
    const next = f.d.state(); next.enabled = true;
    next.eventPool = parseEvents(JSON.stringify({ events: [{ title: '新事件', content: '新角色遇到路人。' }] }), 1, () => 'event-B'); next.triggerProbability = 100;
    const prompt = f.start(); old.abort(); assert.equal(f.prompt, prompt); assert.equal(f.d.run.stopped, false); assert.ok(original.pendingEvent);
    f.final(prompt); f.reply(); assert.equal(next.recentEvent.id, 'event-B'); assert.equal(original.recentEvent, null);
});

scenario('兼容：关闭增强时最终请求丢失注入则保留事件，重试沿用原事件', f => {
    f.s.outgoingInjection = false;
    const prompt = f.start(), pending = f.s.pendingEvent;
    f.emit('GENERATE_AFTER_DATA', { prompt }, false); f.final('只有其他插件的提示词');
    assert.equal(f.d.run.requestStatus, 'missing'); f.reply(); f.emit('GENERATION_ENDED');
    assert.equal(f.s.pendingEvent, pending); assert.equal(f.s.recentEvent, null);
    assert.equal(f.start(), prompt); f.final(prompt); f.reply(); assert.equal(f.s.pendingEvent, null);
});

scenario('并发：多个正文请求重叠时不猜归属，不给两个请求消费同一事件', f => {
    const prompt = f.start(), run = f.d.run;
    f.emit('GENERATION_STARTED', 'normal', {}, false); f.intercept(); assert.equal(f.d.run, run); assert.equal(run.ownershipUncertain, true);
    const payload = { type: 'normal', messages: [{ role: 'system', content: prompt }, { role: 'user', content: '问题' }] };
    f.emit('CHAT_COMPLETION_SETTINGS_READY', payload); assert.deepEqual(payload.messages, [{ role: 'user', content: '问题' }]);
    assert.equal(f.prompt, prompt); f.reply(); assert.ok(f.s.pendingEvent); assert.equal(f.s.recentEvent, null);
});

scenario('并发：正文在注入前重叠也被保护', f => {
    f.emit('GENERATION_STARTED', 'normal', {}, false); const run = f.d.run;
    f.emit('GENERATION_STARTED', 'normal', {}, false); f.intercept(); assert.equal(f.d.run, run);
    assert.equal(run.ownershipUncertain, true); assert.equal(f.s.eventPool.length, 1); assert.equal(f.s.pendingEvent, null);
});

scenario('兼容：原生普通请求的 undefined 类型与流式处理器正常识别', f => {
    const prompt = f.start(); const processor = { type: undefined, isStopped: false, isFinished: false, abortController: new AbortController() };
    f.ctx.streamingProcessor = processor; f.emit('GENERATION_STARTED', 'quiet', {}, false);
    f.final(prompt, undefined); // Use a payload with an explicit native undefined property.
    f.emit('CHAT_COMPLETION_SETTINGS_READY', { type: undefined, messages: [{ content: prompt }] });
    assert.equal(f.d.run.processor, processor); assert.equal(f.d.run.requestStatus, 'present');
    processor.abortController.abort(); f.emit('GENERATION_STOPPED'); assert.equal(f.d.run.stopped, true); assert.ok(f.s.pendingEvent);
});

scenario('并发：后台流式处理器取消不误停主回复', f => {
    const prompt = f.start(); f.emit('GENERATION_STARTED', 'quiet', {}, false);
    const background = new AbortController(); background.abort();
    f.ctx.streamingProcessor = { type: 'quiet', isStopped: true, isFinished: true, abortController: background };
    f.emit('GENERATION_STOPPED'); f.emit('GENERATION_ENDED'); assert.equal(f.prompt, prompt); assert.equal(f.d.run.stopped, false);
    f.final(prompt); f.reply(); assert.equal(f.s.pendingEvent, null);
});

scenario('并发：主流式请求报错的结束通知释放等待，部分文本不消费', f => {
    const prompt = f.start(); const controller = new AbortController();
    f.ctx.streamingProcessor = { type: 'normal', isFinished: false, isStopped: false, abortController: controller };
    f.final(prompt); f.emit('GENERATION_STARTED', 'quiet', {}, false); controller.abort();
    f.emit('GENERATION_ENDED', 1); assert.equal(f.d.busy, false); assert.equal(f.prompt, '');
    f.reply(); assert.ok(f.s.pendingEvent); assert.equal(f.s.recentEvent, null);
});

scenario('并发：缺少开始通知的不同类型拦截和回复不冒充当前主回合', f => {
    const prompt = f.start(); f.intercept('regenerate'); assert.equal(f.prompt, prompt);
    const payload = { type: 'regenerate', prompt: `另一个请求\n${prompt}` };
    f.emit('TEXT_COMPLETION_SETTINGS_READY', payload); assert.equal(payload.prompt, '另一个请求\n');
    f.ctx.chat.push({ is_user: false, mes: '其他正文', gen_finished: 'done' }); f.emit('MESSAGE_RECEIVED', 1, 'regenerate');
    assert.equal(f.d.run.completed, false); assert.ok(f.s.pendingEvent); assert.equal(f.prompt, prompt);
    f.final(prompt); f.reply(); assert.equal(f.s.pendingEvent, null);
});

scenario('兼容：最终请求缺失结论不被迟到的组装通知覆盖', f => {
    f.s.outgoingInjection = false;
    const prompt = f.start(); f.final('丢失注入的最终请求');
    f.emit('GENERATE_AFTER_DATA', { prompt }, false); assert.equal(f.d.run.requestStatus, 'missing');
    f.reply(); assert.ok(f.s.pendingEvent); assert.equal(f.s.recentEvent, null);
});

scenario('并发：最终请求不可读时不能沿用早期组装成功的结论', f => {
    const prompt = f.start(); f.emit('GENERATE_AFTER_DATA', { prompt }, false);
    assert.equal(f.d.run.requestStatus, 'present'); f.emit('GENERATION_STARTED', 'quiet', {}, false);
    f.emit('CHAT_COMPLETION_SETTINGS_READY', { type: 'normal' });
    assert.equal(f.d.run.requestStatus, 'unknown'); f.reply(); assert.ok(f.s.pendingEvent);
});

scenario('兼容：发送前数据不可读时不清除主注入或凭空确认消费', f => {
    const prompt = f.start(); f.emit('GENERATION_STARTED', 'quiet', {}, false);
    f.emit('CHAT_COMPLETION_SETTINGS_READY', { type: 'quiet', get messages() { throw new Error('opaque'); } });
    assert.equal(f.prompt, prompt); assert.equal(f.d.run.requestStatus, 'unknown');
    f.reply(); assert.ok(f.s.pendingEvent); assert.equal(f.s.recentEvent, null);
});

test('请求识别：无类型、未知类型和数字结束通知不猜测归属', () => {
    assert.equal(requestGenerationType({}), null); assert.equal(requestGenerationType({ type: 'plugin-custom' }), null);
    assert.equal(requestGenerationType({ type: undefined }), 'normal'); assert.equal(requestGenerationType({ type: 'quiet' }), 'quiet');
    assert.equal(eventGenerationType([3]), undefined); assert.equal(eventGenerationType([{ type: 'quiet' }]), 'quiet');
});

test('隔离：多模态保留图片和其他扩展内容，仅匹配完整冻结注入', () => {
    const source = [{ content: [{ type: 'text', text: 'OUR_INJECTION' }, { type: 'image_url', image_url: { url: 'image' } }, { type: 'text', text: '别的插件' }] }];
    const payload = { messages: source, prompt: '别的提示词OUR_INJECTION' };
    assert.equal(stripOwnedInjection(payload, 'OUR_INJECTION'), true);
    assert.deepEqual(payload.messages[0].content, source[0].content.slice(1)); assert.equal(source[0].content.length, 3);
    assert.equal(payload.prompt, '别的提示词'); assert.equal(stripOwnedInjection(Object.freeze({ prompt: 'OUR_PARTIAL' }), 'OUR_INJECTION'), false);
});
