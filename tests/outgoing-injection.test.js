import test from 'node:test';
import assert from 'node:assert/strict';
import { install } from '../index.js';
import { placeEventInMessages } from '../outgoing-injection.js';
import { glueOutgoingPrompt } from '../../.research/oracle-glue-84884.mjs';

const count = (messages, text) => messages.reduce((sum, m) => sum + (typeof m.content === 'string' ? m.content : (JSON.stringify(m.content) || '')).split(text).length - 1, 0);
function fixture({ writeFails = false } = {}) {
    const handlers = new Map();
    const names = ['GENERATION_STARTED', 'GENERATION_STOPPED', 'GENERATION_ENDED', 'MESSAGE_RECEIVED', 'CHAT_CHANGED',
        'GENERATE_AFTER_DATA', 'CHAT_COMPLETION_SETTINGS_READY', 'CHAT_COMPLETION_PROMPT_READY'];
    const bus = { on(name, fn) { handlers.set(name, [...(handlers.get(name) || []), fn]); },
        makeLast(name, fn) { handlers.set(name, [...(handlers.get(name) || []).filter(x => x !== fn), fn]); },
        removeListener(name, fn) { handlers.set(name, (handlers.get(name) || []).filter(x => x !== fn)); } };
    const ctx = { characterId: 0, characters: [{ avatar: 'a' }], chatId: 'A', chatMetadata: {},
        chat: [{ is_user: true, mes: '玩家输入' }], mainApi: 'openai', extensionSettings: {}, extensionPrompts: {},
        eventTypes: Object.fromEntries(names.map(x => [x, x])), eventSource: bus, saveMetadata() {},
        setExtensionPrompt(key, value) { if (writeFails && value) throw new Error('broken host write'); this.extensionPrompts[key] = { value }; } };
    const instance = install({ getContext: () => ctx }, { querySelector: () => null });
    const d = instance.director; d.defer = () => {}; d.log = () => {}; d.rng = () => 0;
    const s = d.state(); s.enabled = true; s.triggerProbability = 100;
    s.eventPool = [{ id: 'event-1', title: '敲门', content: '门外响起三声敲门声。', weight: 10, status: 'available' }];
    const emit = (name, ...args) => [...(handlers.get(name) || [])].forEach(fn => fn(...args));
    const start = (intercept = true) => {
        emit('GENERATION_STARTED', 'normal', {}, false);
        if (intercept) globalThis.randomEventDirectorInterceptor([], 1000, () => {}, 'normal');
        return d.run.cycleKey ? s.cycles[d.run.cycleKey]?.injection : '';
    };
    const final = payload => emit('CHAT_COMPLETION_SETTINGS_READY', payload);
    const reply = () => { ctx.chat.push({ is_user: false, mes: '回答', gen_finished: 'done' }); emit('MESSAGE_RECEIVED', ctx.chat.length - 1, 'normal'); };
    return { ctx, d, s, bus, emit, start, final, reply, log: instance.diagnostics, dispose: instance.dispose, handlers };
}
function scenario(name, fn, options) { test(name, () => { const f = fixture(options); try { fn(f); } finally { f.dispose(); } }); }

test('消息整理：只移动完整事件块，保留同一 system 中的神谕文本，输入和共享引用不改', () => {
    const input = [{ role: 'system', content: '神谕文本\n初月完整指令\n其他插件内容' }, { role: 'user', content: '玩家原文' }];
    const before = JSON.stringify(input), result = placeEventInMessages(input, '初月完整指令');
    assert.equal(result.reason, 'moved'); assert.equal(result.messages[0].content, '神谕文本\n其他插件内容');
    assert.equal(result.messages[1].content, '初月完整指令\n\n玩家原文'); assert.equal(JSON.stringify(input), before);
    const twice = placeEventInMessages(result.messages, '初月完整指令'); assert.deepEqual(twice.messages, result.messages);
    const leadingWhitespace = [{ role: 'user', content: '\n  玩家原文' }];
    const placed = placeEventInMessages(leadingWhitespace, '初月完整指令').messages;
    assert.deepEqual(placeEventInMessages(placed, '初月完整指令').messages, placed);
    assert.equal(placed[0].content, '初月完整指令\n\n\n  玩家原文');
});

test('真实神谕函数兼容：两种处理顺序都保留大纲、顶部和尾部协议，初月恰好一份', () => {
    const directive = '神谕指令', pulse = '落拍协议', injection = '初月完整指令';
    const original = [{ role: 'system', content: '基础规则' }, { role: 'user', content: '玩家原文' },
        { role: 'system', content: `${directive}\n${injection}` }, { role: 'system', content: pulse }];
    const oracleFirst = glueOutgoingPrompt(original, { directive, pulse }, { intensity: 'push' });
    assert.equal(oracleFirst.reason, 'ok');
    const oursLast = placeEventInMessages(oracleFirst.chat, injection).messages;
    assert.equal(count(oursLast, injection), 1); assert.equal(count(oursLast, directive), 1); assert.equal(count(oursLast, pulse), 2);
    assert.ok(oursLast[0].content.endsWith(pulse)); assert.ok(oursLast.findLast(m => m.role === 'user').content.endsWith(pulse));
    const oursFirst = placeEventInMessages(original, injection).messages;
    const oracleLast = glueOutgoingPrompt(oursFirst, { directive, pulse }, { intensity: 'push' });
    assert.equal(oracleLast.reason, 'ok'); assert.equal(count(oracleLast.chat, injection), 1);
    assert.equal(count(oracleLast.chat, directive), 1); assert.equal(count(oracleLast.chat, pulse), 2);
});

test('真实神谕普通强度与开口预填：初月不破坏它的协议计数和预设尾巴', () => {
    const original = [{ role: 'system', content: '基础规则' }, { role: 'user', content: '真实玩家输入' },
        { role: 'system', content: '神谕指令\n初月完整指令' }, { role: 'system', content: '落拍协议' },
        { role: 'user', content: 'Model:<thinking>' }];
    const moved = glueOutgoingPrompt(original, { directive: '神谕指令', pulse: '落拍协议' }, { intensity: 'normal' });
    assert.equal(moved.reason, 'ok'); const ours = placeEventInMessages(moved.chat, '初月完整指令');
    assert.equal(ours.messages.at(-1).content, moved.chat.at(-1).content);
    assert.ok(ours.messages[1].content.startsWith('初月完整指令')); assert.equal(count(ours.messages, '落拍协议'), 2);
});

test('多模态、工具结果和 assistant 预填：图片及尾部顺序保持不变', () => {
    const images = [{ type: 'image_url', image_url: { url: 'image' } }, { type: 'text', text: '看图继续' }];
    const tail = [{ role: 'assistant', tool_calls: [{ id: 'call-1' }] }, { role: 'tool', tool_call_id: 'call-1', content: '结果' }, { role: 'assistant', content: '预填' }];
    const source = [{ role: 'system', content: '初月完整指令' }, { role: 'user', content: images }, ...tail];
    const result = placeEventInMessages(source, '初月完整指令');
    assert.equal(result.messages[0].role, 'user'); assert.equal(result.messages[0].content[0].text, '初月完整指令');
    assert.deepEqual(result.messages[0].content.slice(1), images); assert.equal(images.length, 2); assert.deepEqual(result.messages.slice(1), tail);
    assert.deepEqual(placeEventInMessages(result.messages, '初月完整指令').messages, result.messages);
});

test('缺失或重复事件：补回/合并为一次；非完整块、变形和超长数据不盲目改写', () => {
    const missing = placeEventInMessages([{ role: 'user', content: '原文' }], '初月完整指令'); assert.equal(missing.reason, 'repaired');
    const duplicate = placeEventInMessages([{ role: 'system', content: '初月完整指令' }, { role: 'system', content: '初月完整指令' }, { role: 'user', content: '原文' }], '初月完整指令');
    assert.equal(count(duplicate.messages, '初月完整指令'), 1);
    assert.equal(placeEventInMessages([{ role: 'system', content: '引用“初月完整指令”' }], '初月完整指令').changed, false);
    assert.equal(placeEventInMessages([{ role: 'system', content: '初月\r\n完整指令' }], '初月\n完整指令').reason, 'reformatted');
    assert.equal(placeEventInMessages([{ role: 'user', content: 'x'.repeat(2000001) }], '初月完整指令').changed, false);
});

scenario('原生链路：后注册插件抹掉事件后，发送前补回且成功回复才消费', f => {
    f.bus.on('CHAT_COMPLETION_SETTINGS_READY', payload => { payload.messages = [{ role: 'system', content: '其他插件大纲' }, { role: 'user', content: '玩家原文' }]; });
    const injection = f.start(), pending = f.s.pendingEvent;
    const payload = { type: undefined, messages: [{ role: 'system', content: injection }] }; f.final(payload);
    const wire = JSON.parse(JSON.stringify(payload)); assert.ok(wire.messages[1].content.startsWith(injection)); assert.equal(wire.messages[0].content, '其他插件大纲');
    assert.equal(f.s.pendingEvent, pending); assert.equal(f.d.run.requestStatus, 'present');
    f.reply(); assert.equal(f.s.pendingEvent, null); assert.equal(f.s.recentEvent.id, 'event-1');
});

scenario('链路中途登记的发送前监听：组装结束后重新排尾，依旧补回事件', f => {
    f.bus.on('GENERATE_AFTER_DATA', () => f.bus.on('CHAT_COMPLETION_SETTINGS_READY', data => { data.messages = [{ role: 'user', content: '后注册插件的结果' }]; }));
    const injection = f.start(); f.emit('GENERATE_AFTER_DATA', { prompt: [{ role: 'system', content: injection }] }, false);
    const payload = { type: 'normal', messages: [] }; f.final(payload); assert.equal(payload.messages[0].content, `${injection}\n\n后注册插件的结果`);
});

scenario('未执行原生拦截器：发送前沿用原有概率选择一次，失败的提示词接口也能补救', f => {
    f.start(false); const payload = { type: 'normal', messages: [{ role: 'user', content: '玩家原文' }] };
    f.final(payload); assert.ok(f.s.pendingEvent); const injection = f.s.pendingEvent.injection;
    assert.ok(payload.messages[0].content.startsWith(injection)); assert.equal(f.d.run.injected, true);
    const cycle = f.d.run.cycleKey; f.final(payload); assert.equal(f.d.run.cycleKey, cycle); assert.equal(count(payload.messages, injection), 1);
}, { writeFails: true });

scenario('发送前未抽中：仍遵守概率，不强行使用事件池', f => {
    f.s.triggerProbability = 0; f.start(false);
    const payload = { type: 'normal', messages: [{ role: 'user', content: '玩家原文' }] }; f.final(payload);
    assert.equal(payload.messages[0].content, '玩家原文'); assert.equal(f.s.pendingEvent, null); assert.equal(f.s.eventPool.length, 1);
});

scenario('明确后台和无类型请求：不补写、不重抽；正文并发归属不明也跳过', f => {
    f.start(); const pending = f.s.pendingEvent;
    for (const type of ['quiet', 'impersonate']) { const payload = { type, messages: [{ role: 'user', content: '后台输入' }] }; f.final(payload); assert.equal(payload.messages[0].content, '后台输入'); }
    const unknown = { messages: [{ role: 'user', content: '未知来源' }] }; f.final(unknown); assert.equal(unknown.messages[0].content, '未知来源');
    f.emit('GENERATION_STARTED', 'normal', {}, false); const concurrent = { type: 'normal', messages: [{ role: 'user', content: '另一正文' }] };
    f.final(concurrent); assert.equal(concurrent.messages[0].content, '另一正文'); assert.equal(f.s.pendingEvent, pending);
});

scenario('停止、停用和切换聊天：不会把旧回合补进新的请求', f => {
    f.start(); f.emit('GENERATION_STOPPED'); const stopped = { type: 'normal', messages: [{ role: 'user', content: '输入' }] };
    f.final(stopped); assert.equal(stopped.messages[0].content, '输入');
    f.ctx.chatId = 'B'; f.ctx.chatMetadata = {}; f.emit('CHAT_CHANGED'); f.final(stopped); assert.equal(stopped.messages[0].content, '输入');
});

scenario('数据不可写：不误报成功，不消费事件；关闭增强则只检测不补写', f => {
    f.start(); const readonly = Object.freeze({ type: 'normal', messages: [{ role: 'user', content: '原文' }] });
    f.final(readonly); assert.equal(f.d.run.requestStatus, 'unknown'); f.reply(); assert.ok(f.s.pendingEvent); assert.equal(f.s.recentEvent, null);
    f.start(); f.s.outgoingInjection = false;
    const off = { type: 'normal', messages: [{ role: 'user', content: '原文' }] }; f.final(off);
    assert.equal(off.messages[0].content, '原文'); assert.equal(f.d.run.requestStatus, 'missing');
});

scenario('重装和卸载：顺序调整不重复注册或删除其他扩展监听', f => {
    const foreign = () => {}; f.bus.on('CHAT_COMPLETION_SETTINGS_READY', foreign);
    for (let i = 0; i < 5; i++) { f.emit('GENERATION_STARTED', 'quiet', {}, false); f.emit('GENERATE_AFTER_DATA', { prompt: [] }, false); }
    assert.equal(f.handlers.get('CHAT_COMPLETION_SETTINGS_READY').length, 2); f.dispose();
    assert.deepEqual(f.handlers.get('CHAT_COMPLETION_SETTINGS_READY'), [foreign]);
});

test('独立系统消息：移除旧用户副本并合并重复，保留图片、外部提示词和预填尾部', () => {
    const injection = '初月完整指令', images = [{ type: 'text', text: injection }, { type: 'image_url', image_url: { url: 'image' } }];
    const original = [{ role: 'system', content: `其他插件规则\n${injection}\n其他插件尾部` },
        { role: 'user', content: images }, { role: 'user', content: 'Model:<thinking>' },
        { role: 'assistant', tool_calls: [{ id: 'call' }] }, { role: 'tool', tool_call_id: 'call', content: '工具结果' },
        { role: 'assistant', content: '预填' }];
    const before = JSON.stringify(original), result = placeEventInMessages(original, injection, { mode: 'system' });
    assert.equal(count(result.messages, injection), 1);
    assert.equal(result.messages[0].content, '其他插件规则\n其他插件尾部');
    assert.deepEqual(result.messages[1], { role: 'system', content: injection });
    assert.deepEqual(result.messages[2].content, images.slice(1));
    assert.deepEqual(result.messages.slice(3), original.slice(2));
    assert.equal(JSON.stringify(original), before);
    assert.deepEqual(placeEventInMessages(result.messages, injection, { mode: 'system' }).messages, result.messages);
    const marked = placeEventInMessages([{ role: 'system', content: injection, isGaigaiData: true, yzmMemoryInjectionType: 'summary' },
        { role: 'user', content: '玩家原文' }], injection, { mode: 'system' });
    assert.deepEqual(marked.messages[0], { role: 'system', content: injection });
});

test('独立系统消息：续写、无用户消息可补回，未知引用不强行修改', () => {
    const original = [{ role: 'assistant', content: '预填内容' }];
    const result = placeEventInMessages(original, '初月完整指令', { mode: 'system', allowUser: false });
    assert.deepEqual(result.messages, [{ role: 'system', content: '初月完整指令' }, ...original]);
    assert.equal(placeEventInMessages([{ role: 'user', content: '引用“初月完整指令”' }], '初月完整指令', { mode: 'system' }).reason, 'not-owned-block');
});

scenario('独立系统链路：用户原文保持原样，成功回复后事件与临时槽位一起清空', f => {
    f.s.injectionMode = 'system'; const injection = f.start();
    const payload = { type: 'normal', messages: [{ role: 'system', content: '其他插件\n' + injection }, { role: 'user', content: '玩家原文' }] };
    f.final(payload);
    assert.equal(count(payload.messages, injection), 1);
    assert.ok(payload.messages.some(m => m.role === 'system' && m.content === injection));
    assert.equal(payload.messages.at(-1).content, '玩家原文'); assert.equal(f.ctx.chat[0].mes, '玩家输入');
    assert.equal(f.d.run.requestStatus, 'present');
    assert.equal(f.log.entries.findLast(e=>e.stage === '出站事件整理').details.injectionMode, 'system');
    f.reply(); assert.equal(f.s.pendingEvent, null); assert.equal(f.s.recentEvent.id, 'event-1');
    assert.equal(f.ctx.extensionPrompts.random_event_director_one_turn.value, '');
});

scenario('独立系统链路：后台请求、停止、切换聊天不带走或消费事件', f => {
    f.s.injectionMode = 'system'; const injection = f.start(), pending = f.s.pendingEvent;
    const background = { type: 'quiet', messages: [{ role: 'system', content: '后台规则\n' + injection }, { role: 'user', content: '后台问题' }] };
    f.final(background); assert.equal(count(background.messages, injection), 0); assert.equal(background.messages[0].content, '后台规则\n');
    f.emit('GENERATION_STOPPED', 'normal'); assert.equal(f.s.pendingEvent, pending);
    assert.equal(f.ctx.extensionPrompts.random_event_director_one_turn.value, '');
    f.ctx.chatId = 'B'; f.ctx.chatMetadata = {}; f.emit('CHAT_CHANGED');
    const other = { type: 'normal', messages: [{ role: 'user', content: '新聊天' }] }; f.final(other);
    assert.equal(count(other.messages, injection), 0); assert.equal(f.s.pendingEvent, pending);
});

scenario('注入方式切换：保留取消后的同一事件，不在生成途中切换，下一轮仅有一份', f => {
    f.d.refill = async () => false;
    const injection = f.start(), pending = f.s.pendingEvent;
    assert.throws(() => f.d.update({ injectionMode: 'system' }), /等待当前生成/);
    assert.equal(f.s.injectionMode, 'user');
    f.emit('GENERATION_STOPPED', 'normal'); f.d.update({ injectionMode: 'system' });
    assert.equal(f.s.pendingEvent, pending); assert.equal(f.ctx.extensionPrompts.random_event_director_one_turn.value, '');
    assert.equal(f.start(), injection);
    const system = { type: 'normal', messages: [{ role: 'user', content: injection + '\n\n玩家原文' }] }; f.final(system);
    assert.equal(count(system.messages, injection), 1); assert.equal(system.messages[0].role, 'system');
    f.emit('GENERATION_STOPPED', 'normal'); f.d.update({ injectionMode: 'user' });
    assert.equal(f.start(), injection); f.final(system);
    assert.equal(count(system.messages, injection), 1); assert.ok(system.messages.at(-1).content.startsWith(injection));
});

scenario('独立系统链路：最终数据不可写时保留事件，关闭增强不强行补写', f => {
    f.s.injectionMode = 'system'; f.start();
    f.final(Object.freeze({ type: 'normal', messages: [{ role: 'user', content: '原文' }] }));
    assert.equal(f.d.run.requestStatus, 'unknown'); f.reply(); assert.ok(f.s.pendingEvent);
    f.start(); f.s.outgoingInjection = false;
    const off = { type: 'normal', messages: [{ role: 'user', content: '原文' }] }; f.final(off);
    assert.deepEqual(off.messages, [{ role: 'user', content: '原文' }]);
    f.reply(); assert.ok(f.s.pendingEvent);
});
