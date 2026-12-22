import { CURRENT_VERSION } from './updates.js';
import { capacityChoice, saveCapacityChoice } from './pool-capacity.js';
import { describeEvents } from './event-archive.js';
const icons={
 close:'M5 5l14 14M19 5L5 19',expand:'M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5',down:'M6 9l6 6 6-6',next:'M9 5l7 7-7 7',back:'M15 5l-7 7 7 7',out:'M6 18L18 6M7 6h11v11',send:'M3 4l18 8-18 8 3-8-3-8ZM6 12h15',
 star:'M12 1Q12 12 23 12Q12 12 12 23Q12 12 1 12Q12 12 12 1Z',spark:'M9 3Q9 13 18 13Q9 13 9 22Q9 13 1 13Q9 13 9 3ZM18 1v8m-4-4h8',
 clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 6v6l4 2',eye:'M2 12Q12-3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',book:'M12 6Q7 2 2 5v14q5-3 10 1 5-4 10-1V5q-5-3-10 1v14',
 link:'M10 14l4-4m-5 1L6 14a3 3 0 1 0 4 4l3-3m2-2 3-3a3 3 0 1 0-4-4l-3 3',prompt:'M4 4h16v13H9l-5 4zM8 9h8M8 12h5',
 tune:'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
 pen:'M3 21l4-8L18 2l4 4-11 11-8 4ZM8 12l4 4M13 21h8',stack:'M3 8l9-5 9 5-9 5-9-5ZM3 12l9 5 9-5M3 16l9 5 9-5',panel:'M3 4h18v16H3V4ZM3 9h18M9 9v11',
 export:'M12 16V2m-5 5 5-5 5 5M4 12v8h16v-8',cycle:'M20 8a9 9 0 0 0-16 1M4 4v5h5M4 16a9 9 0 0 0 16-1m0 5v-5h-5',arrows:'M7 20V4L3 8m4-4 4 4M17 4v16l-4-4m4 4 4-4',
 calm:'M3 15q3-2 6 0t6 0t6 0M6 18q3-2 6 0t6 0M8 21h8M15 3A6 6 0 1 0 20 11A6 6 0 0 1 15 3Z',change:'M2 17l5-4 3 2 5-6 7 8M5 20h14M7 3v7m-3-4h6M18 2v4m-2-2h4',plot:'M3 17L7 7l9 5 5-9m-5 9-5 8-8-3M7 4v6m-3-3h6M16 9v6m-3-3h6M3 15v4m-2-2h4M21 1v4m-2-2h4',dusk:'M2 15h20M6 18h12M9 21h6M5 15a7 7 0 1 1 14 0M12 2v3M3 6l2 2m16-2-2 2M2 11h1m18 0h1',
};
const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + icons[name] + '"/></svg>';

export function settingsPages(win, root, director) {
    const page = win.querySelector('[data-page="settings"]');
    const doc = page.ownerDocument, body = root.querySelector('.red-body');
    const find = selector => page.querySelector(selector);
    const group = name => find('[data-setting="' + name + '"]').closest('.red-settings-section');
    const menu = doc.createElement('div');
    menu.className = 'red-directory';
    const top = doc.createElement('div');
    top.className = 'red-directory-title';
    top.innerHTML = '<strong>导演席</strong><button type="button" data-return>' + icon('back') + '返回设置</button>';
    const guide = find('[data-tour-start]');
    top.append(guide);
    page.prepend(top);
    const plays = find('.red-plays');
    plays.after(menu);
    for (const slot of plays.querySelectorAll('[data-play]')) {
        slot.insertAdjacentHTML('afterbegin', icon(slot.dataset.play));
        slot.title = slot.innerText || slot.textContent.trim();
    }
    const display = group('hideDice');
    display.querySelector('h3').textContent = '界面偏好';
    const advanced = find('.red-advanced');
    function category(title) {
        const block = doc.createElement('details');
        block.className = 'red-category';
        block.innerHTML = '<summary>' + title + '</summary><div class="red-settings-content"></div><p role="status"></p>';
        advanced.append(block);
        return block.querySelector('div');
    }
    const plot = category('剧情参数'), compatibility = category('兼容性设置'), request = category('请求设置');
    const archives = category('事件存档');
    archives.innerHTML = `
        <label class="red-column">当前聊天的事件存档来源
            <select class="text_pole" data-archive-source>
                <option value="chat">酒馆聊天存档（默认）</option>
                <option value="file">初月独立存档</option>
                <option value="previous">上一份独立存档</option>
            </select>
        </label>
        <p class="red-generation-note">事件变化时同时保存两份。进度丢失时可切换来源查看，确认恢复或继续推进后同步。</p>
        <div data-archive-detail class="red-generation-note"></div>
        <button type="button" class="menu_button" data-archive-restore hidden>将这份进度恢复到当前聊天</button>`;
    const source = archives.querySelector('select');
    const restore = archives.querySelector('button');
    const detail = archives.querySelector('[data-archive-detail]');
    const notice = archives.nextElementSibling;
    source.onchange = () => director.archive?.select(source.value);
    restore.onclick = () => director.archive?.restore();
    function refreshArchives(s) {
        const session = director.archive?.current(director.context());
        const busy = director.busy || director.fill || director.discussion?.chatTask || session?.loading;
        source.disabled = !session || Boolean(busy);
        source.value = session?.source || 'chat';
        restore.hidden = !session?.overlay;
        restore.disabled = Boolean(busy);
        detail.textContent = session ? describeEvents(s, s.eventSavedAt) : '请先打开聊天。';
        notice.textContent = session?.loading ? '正在读取独立存档…' : session?.notice ||
            (session?.overlay && !s?.enabled ? '当前聊天尚未开启随机事件，恢复后可手动开启。' : '');
    }
    const row = key => find('[data-setting="' + key + '"]').closest('.red-setting-row,.red-setting-field');
    plot.append(find('[data-setting="worldNotes"]').closest('details'),
        row('smartExtract'), row('allowCrises'));
    const injection = find('[data-setting="injectionMode"]').closest('label');
    compatibility.append(injection, injection.nextElementSibling, row('outgoingInjection'), row('strictPool'));
    const generation = doc.createElement('section');
    generation.className = 'red-settings-section';
    generation.dataset.role = 'generation-preferences';
    generation.innerHTML = '<h3>生成偏好</h3><div class="red-settings-content"></div>';
    const isolated = find('[data-connection="isolatedEnvironment"]').closest('label');
    const isolatedRow = doc.createElement('div');
    isolatedRow.className = 'red-setting-row red-setting-wide';
    isolatedRow.append(isolated, isolated.nextElementSibling);
    generation.lastElementChild.append(row('inspirationEnabled'), row('semanticRefinement'), isolatedRow);
    group('progressionMode').after(generation);
    request.append(row('unlimitedGenerationTime'));
    const capacity = doc.createElement('label');
    capacity.className = 'red-column';
    capacity.innerHTML = '事件池超过 15 万字符时（全局）<select class="text_pole"><option value="ask">每次询问</option><option value="direct">直接生成</option><option value="batch">自动分批整理（增加 API 消耗）</option></select>';
    const choice = capacity.querySelector('select');
    choice.onchange = () => saveCapacityChoice(director.context(), choice.value);
    request.append(capacity);
    for (const key of ['nonStreaming','excludeSampling']) {
        const label = find('[data-connection="' + key + '"]').closest('label');
        request.append(label, label.nextElementSibling);
    }
    advanced.querySelector(':scope > summary').remove();
    advanced.querySelector(':scope > .red-settings-grid').remove();
    const options = doc.createElement('section');
    options.className = 'red-options';
    options.append(...advanced.children);
    advanced.replaceWith(options);
    find('[data-role="main-prompt-status"]').closest('section').hidden = true;
    const folders = [
        ['api','AI 与酒馆预设','link',[find('[data-role="connection-host"]'), find('[data-role="header-host"]')]],
        ['trigger','玩法偏好','clock',[group('progressionMode'), group('endingMode'), find('[data-role="story-settings"]'), generation]],
        ['director','导演预设管理','pen',[find('[data-role="preset-host"]')]],
        ['display','界面偏好','panel',[display, find('.red-persona-settings')]],
        ['advanced','高级设置','tune',[options]],
        ['version','版本与更新','cycle',[find('.red-update-settings')]],
    ];
    const status = new Map();
    for (const [id, name, mark, nodes] of folders) {
        const btn = doc.createElement('button');
        btn.type = 'button'; btn.dataset.folder = id;
        btn.innerHTML = icon(mark) + '<span>' + name + '</span><small></small>' + icon('next');
        menu.append(btn); status.set(id, btn.querySelector('small'));
        for (const node of nodes) node.dataset.section = id;
    }
    const back = top.querySelector('[data-return]');
    const connection = find('.red-connection');
    const title = top.querySelector('strong');
    function show(id = '') {
        const folder = folders.find(f => f[0] === id);
        page.dataset.folder = folder ? id : '';
        title.textContent = folder ? folder[1] : '导演席';
        guide.hidden = !!folder;
        back.hidden = !folder;
        for (const node of page.querySelectorAll('[data-section]')) node.classList.toggle('red-off-page', node.dataset.section !== id);
        if (id === 'api') {
            connection.open = !director.connection?.read()?.model;
            find('.red-headers').open = true;
        }

        page.scrollTop = 0;
    }
    menu.addEventListener('click', e => {
        const button = e.target.closest('button[data-folder]');
        if (button) show(button.dataset.folder);
    });
    back.addEventListener('click', () => show());
    const summary = root.querySelector(':scope > summary');
    summary.hidden = true;
    root.open = true;
    body.querySelector('[data-role="settings-scope"]').classList.add('red-scope');
    show();
    return { show, refresh(s) {
        if (!s) return;
        refreshArchives(s);
        choice.value = capacityChoice(director.context());
        const info = {
            api: !director.connection?.read()?.model ? '待配置' : s.headerPreset?.nativePresetName ? '已配置' : '请选择预设',
            trigger: s.storyMode ? (s.storyManual ? '手动投掷' : '自动接续') : s.progressionMode ? '连续推进' :
                s.fixedRoundEnabled ? '每 ' + s.fixedRoundInterval + ' 回合' : s.triggerProbability + '% 触发',
            director: s.directorPreset?.name?.split(' · ')[0] || '自定义',
            display: win.dataset.appearance === 'simple' ? '舒缓' : '经典',
            version: 'v' + CURRENT_VERSION
        };
        for (const [key, label] of status) label.textContent = info[key] || '';
    }};
}
