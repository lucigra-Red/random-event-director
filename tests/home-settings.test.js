import test from 'node:test';
import assert from 'node:assert/strict';
import { Director, KEY, DEFAULT_SETTINGS_KEY, config } from '../engine.js';
import { builtinHeaderReference, nativeHeaderReference } from '../headers.js';
import { DEFAULT_PRESET, PresetLibrary } from '../presets.js';
import { ConnectionSettings } from '../connections.js';

function fixture() {
    const storage = {}; let saves = 0, requests = 0, injections = 0;
    let ctx = { characterId: null, chatId: null, characters: [{ avatar: 'card.png' }], chatMetadata: {}, chat: [],
        extensionSettings: storage, saveSettingsDebounced() { saves++; } };
    const home = ctx;
    const d = new Director({ context: () => ctx, request: async () => { requests++; return ''; }, inject() { injections++; },
        persist() {}, defer() {}, makeId: () => 'id',
        presets: new PresetLibrary({ storage: () => storage, persist: () => saves++, makeId: () => 'custom' }),
        connection: new ConnectionSettings({ storage: () => storage, persist: () => saves++ }) });
    return { d, storage, home, get ctx() { return ctx; }, set ctx(v) { ctx = v; },
        open(id) { ctx = { ...home, characterId: 0, chatId: id, chatMetadata: {}, chat: [{ is_user: true, mes: '你好' }] }; },
        get saves() { return saves; }, get requests() { return requests; }, get injections() { return injections; } };
}

test('首页编辑头部、导演预设和通用选项可持久化，不创建聊天状态或调用模型', async () => {
    const f = fixture(); assert.equal(f.d.state(), null);
    assert.equal(f.d.settingsState().headerPreset.builtinHeader, 'chuyue');
    f.d.applyHeader(builtinHeaderReference());
    const preset = f.d.presets.save({ ...DEFAULT_PRESET, id: 'new', name: '首页预设' }); f.d.applyPreset(preset);
    f.d.update({ enabled: true, triggerProbability: 70, contextMessages: 3, apiKey: 'NEVER_IN_DEFAULTS' });
    f.d.applyConnection({ mode: 'independent', endpoint: 'https://test.invalid/v1', model: 'test', apiKey: 'TEST_KEY' });
    assert.equal(f.storage[DEFAULT_SETTINGS_KEY].headerPreset.builtinHeader, 'chuyue');
    assert.equal(f.storage[DEFAULT_SETTINGS_KEY].directorPreset.name, '首页预设');
    assert.equal(f.storage[DEFAULT_SETTINGS_KEY].contextMessages, 3);
    assert.ok(!JSON.stringify(f.storage[DEFAULT_SETTINGS_KEY]).includes('KEY'));
    assert.ok(f.saves >= 4); assert.deepEqual(f.home.chatMetadata, {});
    assert.equal(await f.d.refill(true), false); assert.equal(await f.d.rollNow(), false);
    assert.equal(f.requests, 0); assert.equal(f.injections, 0);
});

test('新聊天继承首页默认值，已有聊天和待用事件不被默认值修改', () => {
    const f = fixture(); f.open('old'); const oldCtx = f.ctx;
    f.d.update({ triggerProbability: 15 }); f.d.applyHeader(null); const old = f.d.state();
    old.pendingEvent = { event: { id: 'pending', content: '原事件' } };
    f.ctx = f.home; f.d.update({ triggerProbability: 80, contextMessages: 6 });
    f.d.applyHeader(builtinHeaderReference()); f.d.applyPreset({ ...DEFAULT_PRESET, name: '新默认' });
    f.open('new'); const fresh = f.d.state();
    assert.equal(fresh.triggerProbability, 80); assert.equal(fresh.contextMessages, 6);
    assert.equal(fresh.headerPreset.builtinHeader, 'chuyue'); assert.equal(fresh.directorPreset.name, '新默认');
    assert.deepEqual(fresh.eventPool, []); assert.equal(fresh.pendingEvent, null);
    f.ctx = oldCtx; assert.equal(f.d.state(), old); assert.equal(old.triggerProbability, 15);
    assert.equal(old.headerPreset, null); assert.equal(old.pendingEvent.event.id, 'pending');
    f.d.update({ triggerProbability: 5 }); assert.equal(f.storage[DEFAULT_SETTINGS_KEY].triggerProbability, 80);
    assert.equal(oldCtx.chatMetadata[KEY].triggerProbability, 5);
});

test('首页三种头部默认值可切换并在重建实例后恢复', () => {
    const f = fixture(); f.d.applyHeader(nativeHeaderReference('酒馆预设'));
    assert.equal(f.d.settingsState().headerPreset.nativePresetName, '酒馆预设');
    f.d.applyHeader(null); assert.equal(f.d.settingsState().headerPreset, null);
    const disabled = new Director({ context: () => f.ctx, inject() {}, persist() {} });
    assert.equal(disabled.settingsState().headerPreset, null); disabled.dispose();
    f.d.applyHeader(builtinHeaderReference());
    const restored = new Director({ context: () => f.ctx, inject() {}, persist() {} });
    assert.equal(restored.state(), null); assert.equal(restored.settingsState().headerPreset.builtinHeader, 'chuyue');
    assert.deepEqual(f.ctx.chatMetadata, {});
});

test('注入方式：旧配置兼容，首页选择作为新聊天默认值，各聊天独立保存', () => {
    assert.equal(config({}).injectionMode, 'user');
    assert.equal(config({ injectionMode: 'unknown' }).injectionMode, 'user');
    const f = fixture(); f.d.update({ injectionMode: 'system' });
    assert.equal(f.d.settingsState().injectionMode, 'system'); assert.equal(f.injections, 0);
    f.open('A'); const firstCtx = f.ctx; assert.equal(f.d.state().injectionMode, 'system');
    f.d.update({ injectionMode: 'user' });
    f.open('B'); assert.equal(f.d.state().injectionMode, 'system');
    f.ctx = firstCtx; assert.equal(f.d.state().injectionMode, 'user');
});
