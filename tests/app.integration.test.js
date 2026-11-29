'use strict';
// בדיקות אינטגרציה של src/app.js + src/dbview.js מול גשר Otzaria ו-DOM מדומים (ללא דפדפן). הן סופרות פעולות
// (בקשות, קריאות אחסון, הורדות) ואינן מודדות משאבי מחשב. ראו את מטריצת הקבלה ב-issue הביצועים.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SRC = path.join(__dirname, '..', 'src');

function makeEl(tag, id) {
    const el = {
        tag, id, children: [], style: { setProperty() {} }, dataset: {}, listeners: {}, hidden: false, disabled: false,
        textContent: '', _html: '', value: '', checked: false, parentElement: null,
        classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
        appendChild(c) {
            if (c.tag === 'frag') { c.children.forEach(k => { this.children.push(k); k.parentElement = this; }); return c; }
            this.children.push(c); c.parentElement = this; return c;
        },
        remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(x => x !== this); },
        addEventListener(t, f) { (this.listeners[t] ||= []).push(f); },
        removeEventListener() {}, setAttribute() {}, getAttribute() { return null; },
        querySelector() { return makeEl('div'); }, querySelectorAll() { return []; }, closest() { return null; }, focus() {},
        get innerHTML() { return this._html; },
        set innerHTML(v) { this._html = v; this.children = []; },
        contains() { return false; },
    };
    return el;
}

function setup({ books, delayFetch = 0 } = {}) {
    const stats = { calls: [], urls: [], downloads: [], storageSets: 0 };
    const storage = new Map();
    const els = new Map();
    const handlers = {};
    const document = {
        hidden: false,
        getElementById(id) {
            if (!els.has(id)) { const e = makeEl('div', id); e.parentElement = makeEl('div'); els.set(id, e); }
            return els.get(id);
        },
        createTextNode: t => ({ nodeType: 3, textContent: t }), createElement: makeEl, createElementNS: makeEl, createDocumentFragment: () => makeEl('frag'),
        querySelector() { return null; }, querySelectorAll() { return []; },
        addEventListener() {}, removeEventListener() {},
        documentElement: { style: { setProperty() {} } }, activeElement: null,
    };
    const bookItems = books || [
        { name: 'הלכה', path: 'הלכה', zip: 'folder_0001.zip', parent: '', depth: 0, hash: 'h1', size: '1 MB' },
        { name: 'ספר א', path: 'הלכה/ספר א', zip: 'folder_0002.zip', parent: 'הלכה', depth: 1, hash: 'h2', size: '1 MB' },
        { name: 'מדרש', path: 'מדרש', zip: 'folder_0003.zip', parent: '', depth: 0, hash: 'h3', size: '1 MB' },
    ];
    const body = url => {
        if (url.includes('books_data.js')) return 'const BOOKS_DATA = ' + JSON.stringify(bookItems) + ';';
        if (url.includes('files_data.json')) return '[]';
        if (url.includes('removed_files.json')) return '[]';
        if (url.includes('/releases')) return JSON.stringify([{ tag_name: 'db-v3', draft: false, prerelease: false, assets: [] }]);
        return '';
    };
    async function* stream(url) {
        stats.urls.push(url);
        if (delayFetch) await new Promise(r => setTimeout(r, delayFetch));
        yield { type: 'response', status: 200, ok: true, headers: {} };
        yield { type: 'data', body: body(url) };
    }
    let nextFolder = 'C:\\A';
    const Otzaria = {
        on(ev, f) { (handlers[ev] ||= []).push(f); },
        call(method, params) {
            stats.calls.push(method);
            if (method === 'network.fetchStream') return stream(params.url);
            return (async () => {
                switch (method) {
                    case 'storage.get': return { success: true, data: storage.get(params.key) };
                    case 'storage.set': stats.storageSets++; storage.set(params.key, JSON.parse(JSON.stringify(params.value))); return { success: true };
                    case 'ui.pickFolder': return { success: true, data: { path: nextFolder } };
                    case 'network.download': stats.downloads.push(params); await new Promise(r => setTimeout(r, 5)); return { success: true };
                    default: return { success: true };
                }
            })();
        },
    };
    const ctx = { document, Otzaria, console, setTimeout, clearTimeout, setInterval, clearInterval, Promise, Date, Map, Set, JSON, Math, Array, Object, String, Number, Error, Symbol, navigator: {}, confirm: () => true, localStorage: { getItem: () => null, setItem() {} } };
    ctx.window = ctx;
    vm.createContext(ctx);
    for (const f of ['removals.js', 'core.js', 'dbmodule.js', 'app.js', 'dbview.js']) {
        vm.runInContext(fs.readFileSync(path.join(SRC, f), 'utf8').replace(/^\uFEFF/, ''), ctx, { filename: f });
    }
    const ev = code => vm.runInContext(code, ctx);
    return { ctx, ev, stats, storage, handlers, setFolder(p) { nextFolder = p; }, count: m => stats.calls.filter(x => x === m).length,
        urlCount: frag => stats.urls.filter(u => u.includes(frag)).length };
}

const tick = (ms = 20) => new Promise(r => setTimeout(r, ms));

test('פתיחת מסך DB בלבד: אפס בקשות TXT, ובקשת releases אחת גם כשנקראת פעמיים', async () => {
    const t = setup();
    await Promise.all(t.handlers['plugin.boot'].map(f => f({})));
    await t.ev('DbView.loadDbInfo()');              // לחיצה בזמן/אחרי הטעינה: cache/בקשה משותפת
    await tick(50);
    assert.equal(t.urlCount('/releases'), 1);   // לפני: 4 בקשות metadata (3 מהן TXT)
    assert.equal(t.urlCount('books_data'), 0);
    assert.equal(t.urlCount('files_data'), 0);
    assert.equal(t.urlCount('removed_files'), 0);
    assert.equal(t.ev("document.getElementById('tree').children.length"), 0);   // בלי DOM של העץ
});

test('בקשות releases במקביל חולקות בקשה אחת (init + לחיצה על הורדה)', async () => {
    const t = setup({ delayFetch: 30 });
    const a = t.ev('DbView.loadDbInfo({ force: true })');
    const b = t.ev('DbView.loadDbInfo({ force: true })');
    await Promise.all([a, b]);
    assert.equal(t.urlCount('/releases'), 1);    // לפני: 2
});

test('כניסה ל-TXT: אתחול יחיד גם בכניסות חוזרות ובקריאות במקביל; removed_files אינו נטען', async () => {
    const t = setup({ delayFetch: 10 });
    await Promise.all(t.handlers['plugin.boot'].map(f => f({})));
    const ps = [t.ev('showView("txt")'), t.ev('ensureTxtInitialized()'), t.ev('ensureTxtInitialized()')];
    await tick(100);
    t.ev('showView("db")'); t.ev('showView("txt")');
    await tick(50);
    assert.equal(t.urlCount('books_data'), 1);
    assert.equal(t.urlCount('files_data'), 1);
    assert.equal(t.urlCount('removed_files'), 0);   // לפני: נטען בכל אתחול
    assert.equal(t.ev('txtState'), 'ready');
    assert.equal(t.ev('manifestIndex.roots.length'), 2);
});

test('כשל אתחול TXT אינו נועל: הכניסה הבאה מנסה שוב', async () => {
    const t = setup();
    let fail = true;
    const orig = t.ctx.Otzaria.call;
    t.ctx.Otzaria.call = (m, p) => {
        if (fail && m === 'network.fetchStream' && /books_data|contents\/books_data/.test(p.url)) {
            return (async function* () { throw new Error('SocketException'); })();
        }
        return orig(m, p);
    };
    // ללא fallback מקומי
    const ok1 = await t.ev('ensureTxtInitialized()');
    assert.equal(ok1, false);
    assert.equal(t.ev('txtState'), 'error');
    fail = false;
    const ok2 = await t.ev('ensureTxtInitialized()');
    assert.equal(ok2, true);
});

test('שתי לחיצות הורדה על אותו פריט: כתיבה אחת בלבד; מעבר בין כפתורים אינו מכפיל', async () => {
    const t = setup();
    await t.ev('ensureTxtInitialized()');
    const node = t.ev("manifestIndex.byPath.get('מדרש')");
    t.ctx.n = node;
    const btn1 = makeEl('button'), btn2 = makeEl('button');
    t.ctx.b1 = btn1; t.ctx.b2 = btn2;
    const p1 = t.ev('startDownload(n, b1)');
    const p2 = t.ev('startDownload(n, b2)');   // כפתור אחר, אותו פריט
    await Promise.all([p1, p2]);
    assert.equal(t.stats.downloads.length, 1);
    assert.equal(t.ev('coordinator.busy'), false);   // שוחרר
    await t.ev('startDownload(n, b1)');              // אחרי שחרור: מותר שוב
    assert.equal(t.stats.downloads.length, 2);
});

test('מצב התקנה לפי יעד: A->B ריקה אינה מדלגת, וחזרה ל-A משתמשת במצב שלה', async () => {
    const t = setup();
    await t.ev('ensureTxtInitialized()');
    t.ctx.n = t.ev("manifestIndex.byPath.get('מדרש')");
    t.ctx.b = makeEl('button');
    await t.ev('startDownload(n, b)');
    assert.equal(t.ev('itemStatus(n)'), 'ok');
    t.setFolder('D:\\B');
    await t.ev("resolveDestFolder('x', { force: true })");
    assert.equal(t.ev('itemStatus(n)'), 'none');    // B ריקה: לא מדלגים
    t.setFolder('C:\\A');
    await t.ev("resolveDestFolder('x', { force: true })");
    assert.equal(t.ev('itemStatus(n)'), 'ok');
    const saved = t.storage.get('downloaded_hashes_v2');
    assert.deepEqual(Object.keys(saved), ['c:/a']);
});

test('מיגרציה: מצב גלובלי ישן מיוחס רק ליעד האחרון הידוע, ואינו מחליף בחירת תיקייה', async () => {
    const t = setup();
    t.storage.set('downloaded_hashes', { 'folder_0003.zip': 'h3' });
    t.storage.set('download_folder', 'C:\\Old');
    await t.ev('ensureTxtInitialized()');
    const n = t.ev("manifestIndex.byPath.get('מדרש')");
    t.ctx.n = n;
    assert.equal(t.ev('itemStatus(n)'), 'ok');   // רמז לתצוגה
    t.setFolder('E:\\New');
    await t.ev("resolveDestFolder('x', { force: true })");
    assert.equal(t.ev('itemStatus(n)'), 'none');
    assert.ok(t.storage.get('downloaded_hashes'));   // המצב הישן לא נמחק
});

test('הורדה שנכשלה בהרשאה: בקשה אחת, מצב סופי נכון ושחרור המנעול', async () => {
    const t = setup();
    await t.ev('ensureTxtInitialized()');
    const orig = t.ctx.Otzaria.call;
    t.ctx.Otzaria.call = (m, p) => (m === 'network.download'
        ? (t.stats.downloads.push(p), Promise.resolve({ success: false, error: { code: 'error.forbidden', message: 'x' } }))
        : orig(m, p));
    t.ctx.n = t.ev("manifestIndex.byPath.get('הלכה')");
    t.ctx.b = makeEl('button');
    await t.ev('startDownload(n, b)');
    assert.equal(t.stats.downloads.length, 1);   // לפני: 15 עבור אב בעל שני עלים
    assert.equal(t.ev('coordinator.busy'), false);
    assert.equal(t.ev("itemStatus(manifestIndex.byPath.get('הלכה'))"), 'none');   // לא מסומן כמותקן
});

test('כשל שמירת מצב אינו מפיל את ההתקנה', async () => {
    const t = setup();
    await t.ev('ensureTxtInitialized()');
    const orig = t.ctx.Otzaria.call;
    t.ctx.Otzaria.call = (m, p) => (m === 'storage.set' ? Promise.resolve({ success: false, error: 'disk' }) : orig(m, p));
    t.ctx.n = t.ev("manifestIndex.byPath.get('מדרש')");
    t.ctx.b = makeEl('button');
    await t.ev('startDownload(n, b)');
    assert.equal(t.ev('coordinator.busy'), false);
});

test('הורדת DB נחסמת כשפעולת TXT פעילה (מנעול משותף)', async () => {
    const t = setup();
    const job = t.ev("coordinator.tryAcquire('x')");
    assert.ok(job);
    assert.equal(t.ev('opCoordinator.tryAcquire("db")'), null);
});

test('עץ, חיפוש ופירוט: רינדור לפי צורך מול האינדקס', async () => {
    const t = setup();
    await t.ev('ensureTxtInitialized()');
    const tree = () => t.ev("document.getElementById('tree')");
    assert.equal(tree().children.length, 2);                       // שני שורשים; ילדים לא מצוירים כשהענף סגור
    assert.equal(tree().children[0].children.length, 1);           // רק השורה
    t.ev("expandedPaths.add('הלכה'); renderTree();");
    assert.equal(tree().children[0].children.length, 2);           // שורה + ענף ילדים
    t.ev("renderSearchResults('ספר')");
    assert.equal(tree().children.length, 1);
    t.ev("renderSearchResults('<b>')");                            // שאילתה אינה מפורשת כ-HTML
    assert.equal(tree().children[0].textContent.includes('<b>'), true);
    assert.equal(t.ev("subtreeOf(manifestIndex.byPath.get('הלכה')).length"), 2);
});
