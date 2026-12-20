import test from 'node:test';
import assert from 'node:assert/strict';
import { fitPosition, visibleViewport, makeDraggable } from '../window-placement.js';

test('orientation change keeps a previously desktop-positioned widget reachable', () => {
    assert.deepEqual(fitPosition({ left: 1000, top: 700, width: 304, height: 400 },
        { left: 0, top: 0, width: 320, height: 600 }), { left: 8, top: 192 });
});
test('keyboard and zoom use the visible viewport offset, rather than the layout viewport', () => {
    const v = visibleViewport({ visualViewport: { offsetLeft: 30, offsetTop: 200, width: 320, height: 280 } });
    assert.deepEqual(fitPosition({ left: -50, top: 600, width: 304, height: 264 }, v), { left: 38, top: 208 });
});

function fixture() {
    const handle = new EventTarget(), rect = { left: 30, top: 40, width: 72, height: 90 };
    handle.closest = () => null;
    const element = { hidden: false, ownerDocument: { defaultView: { document: { documentElement: { clientWidth: 390, clientHeight: 700 } } } },
        style: { setProperty() {} }, getBoundingClientRect: () => rect };
    const dispose = makeDraggable(element, handle, { ignoreButtons: false });
    const pointer = (type, x, y) => {
        const event = new Event(type);
        Object.assign(event, { pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, clientX: x, clientY: y });
        handle.dispatchEvent(event);
    };
    const click = (detail = 1) => { const event = new Event('click', { cancelable: true }); event.detail = detail; handle.dispatchEvent(event); return event.defaultPrevented; };
    return { element, handle, pointer, click, dispose };
}
test('a touch tap still clicks; a drag moves and suppresses only the resulting click', () => {
    const f = fixture();
    f.pointer('pointerdown', 40, 50); f.pointer('pointermove', 42, 52); f.pointer('pointerup', 42, 52);
    assert.equal(f.click(), false); assert.equal(f.element.style.left, undefined);
    f.pointer('pointerdown', 40, 50); f.pointer('pointermove', 140, 150); f.pointer('pointerup', 140, 150);
    assert.equal(f.element.style.left, '130px'); assert.equal(f.element.style.top, '140px');
    assert.equal(f.click(), true);
    f.pointer('pointerdown', 140, 150); f.pointer('pointerup', 140, 150);
    assert.equal(f.click(), false);
    f.dispose();
});
test('cancelled touch drag does not swallow a later tap or keyboard activation', () => {
    const f = fixture();
    f.pointer('pointerdown', 40, 50); f.pointer('pointermove', 100, 100); f.pointer('pointercancel', 100, 100);
    assert.equal(f.click(0), false);
    f.pointer('pointerdown', 40, 50); f.pointer('pointerup', 40, 50);
    assert.equal(f.click(), false);
    f.dispose();
});
