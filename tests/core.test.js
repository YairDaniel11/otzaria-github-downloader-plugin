'use strict';
// בדיקות ל-src/core.js. כל בדיקה מגנה על כלל/ממצא קונקרטי מהתוכנית (issue ביצועים), בלי DOM ובלי אוצריא.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/core.js');

const FAST = { base: 1, rand: () => 1 };

function makeEngine({ call, tree = [], fatalHooks = {} }) {
    const coord = C.createCoordinator();
    const job = coord.tryAcquire('t');
    const byParent = {};
    for (const n of tree) (byParent[n.parent] ||= []).push(n);
    const installed = [];
    const covered = [];
    const engine = C.createEngine({
        call, job, ...FAST,
        children: n => byParent[n.path] || [],
        hasIgnoredInside: () => false, isIgnored: () => false,
        hadHash: () => false, progress() {}, activity() {},
        onInstalled: async n => { installed.push(n.path); },
        onParentCovered: async n => { covered.push(n.path); },
        ...fatalHooks,
    });
    return { engine, job, installed, covered };
}
const item = (path, parent = '') => ({ name: path, path, parent, zip: path + '.zip', downloadUrl: 'u/' + path });

function counter(handler) {
    const calls = [];
    const call = async (m, p) => { calls.push(m); return handler(m, p, calls); };
    return { call, calls, count: m => calls.filter(x => x === m).length };
}

test('coordinator: פעולה אחת בכל רגע, נתפסת סינכרונית ומשתחררת', () => {
    const c = C.createCoordinator();
    const a = c.tryAcquire('a');
    assert.ok(a);
    assert.equal(c.tryAcquire('b'), null);   // שתי לחיצות -> פעולה אחת
    assert.equal(c.busy, true);
    c.release(a);
    c.release(a);                            // שחרור כפול אינו משחרר פעולה חדשה
    const b = c.tryAcquire('b');
    assert.ok(b);
    c.release(a);
    assert.equal(c.busy, true);
    c.release(b);
    assert.equal(c.busy, false);
});

test('coordinator: ביטול של פעולה אחת אינו מתאפס בפעולה חדשה, וקוטע השהיה מיד', async () => {
    const c = C.createCoordinator();
    const a = c.tryAcquire('a');
    const p = a.sleep(60000);
    a.cancel();
    assert.equal(await p, false);
    assert.equal(await a.sleep(10), false);
    c.release(a);
    const b = c.tryAcquire('b');
    assert.equal(b.cancelled, false);
    assert.equal(a.cancelled, true);
});

test('classifyFailure: סוגי הכשל המרכזיים', () => {
    assert.equal(C.classifyFailure({ code: 'error.forbidden', message: 'x' }), 'permission');
    assert.equal(C.classifyFailure('error.permission_denied'), 'permission');
    assert.equal(C.classifyFailure('FileSystemException: No space left on device'), 'disk');
    assert.equal(C.classifyFailure({ message: 'HTTP 429 too many requests' }), 'throttle');
    assert.equal(C.classifyFailure({ code: 'error.not_found' }), 'not_found');
    assert.equal(C.classifyFailure({ code: 'error.invalid_params' }), 'path');
    assert.equal(C.classifyFailure({ code: 'error.timeout' }), 'timeout');
    assert.equal(C.classifyFailure('Bad state: invalid zip archive'), 'corrupt');
    assert.equal(C.classifyFailure('SocketException: Failed host lookup'), 'network');
    assert.equal(C.classifyFailure('???'), 'unknown');
});

test('backoffMs: תחום, עם jitter ו-Retry-After', () => {
    assert.equal(C.backoffMs(1, { rand: () => 1 }), 2000);
    assert.equal(C.backoffMs(2, { rand: () => 1 }), 4000);
    assert.equal(C.backoffMs(10, { rand: () => 1 }), 15000);          // תקרה
    assert.equal(C.backoffMs(1, { rand: () => 0 }), 1000);            // jitter
    assert.equal(C.backoffMs(1, { rand: () => 0, retryAfter: 30 }), 30000);
});

test('retry: שגיאת הרשאה קבועה = בקשה אחת (לפני: 6 הורדות ו-18 שניות)', async () => {
    const { call, count } = counter(() => ({ success: false, error: { code: 'error.forbidden', message: 'no' } }));
    const { engine } = makeEngine({ call, tree: [item('leaf')] });
    const r = await engine.downloadItemRecursive(item('leaf'), '/d');
    assert.equal(count('network.download'), 1);
    assert.equal(r.succeeded, 0);
    assert.equal(r.failed.length, 1);
});

test('retry: אב בעל שני עלים עם שגיאת הרשאה = בקשה אחת (לפני: 15 הורדות)', async () => {
    const parent = item('p'), a = item('p/a', 'p'), b = item('p/b', 'p');
    const { call, count } = counter(() => ({ success: false, error: { code: 'error.forbidden' } }));
    const { engine } = makeEngine({ call, tree: [parent, a, b] });
    const r = await engine.downloadItemRecursive(parent, '/d');
    assert.equal(count('network.download'), 1);
    assert.equal(r.failed.length, 1);
});

test('retry: כשל סביבתי באחד הפריטים עוצר את שאר הפעולה (בלי בקשה לכל שורש)', async () => {
    const roots = [item('a'), item('b'), item('c')];
    const { call, count } = counter(() => ({ success: false, error: { code: 'error.forbidden' } }));
    const { engine } = makeEngine({ call, tree: roots });
    const results = [];
    for (const n of roots) results.push(await engine.downloadItemRecursive(n, '/d'));
    assert.equal(count('network.download'), 1);
    assert.equal(results.filter(r => r.aborted).length, 2);
});

test('retry: כשל חילוץ של דיסק מלא = הורדה אחת, בלי חילוצים חוזרים, וה-ZIP נמחק (לפני: 2 הורדות, 6 חילוצים)', async () => {
    const { call, count } = counter(m => m === 'fs.extractZip'
        ? { success: false, error: { message: 'No space left on device' } } : { success: true });
    const { engine, installed } = makeEngine({ call, tree: [item('x')] });
    const r = await engine.downloadItemRecursive(item('x'), '/d');
    assert.equal(count('network.download'), 1);
    assert.equal(count('fs.extractZip'), 1);
    assert.equal(count('fs.deleteFile'), 1);
    assert.equal(installed.length, 0);
    assert.equal(r.failed.length, 1);
});

test('retry: חילוץ שנכשל זמנית משתמש באותו ארכיון — אין הורדה שנייה', async () => {
    let ext = 0;
    const { call, count } = counter(m => {
        if (m === 'fs.extractZip' && ++ext < 3) return { success: false, error: { message: 'unexpected hiccup' } };
        return { success: true };
    });
    const { engine, installed } = makeEngine({ call, tree: [item('x')] });
    const r = await engine.downloadItemRecursive(item('x'), '/d');
    assert.equal(count('network.download'), 1);
    assert.equal(count('fs.extractZip'), 3);
    assert.equal(count('fs.deleteFile'), 1);   // נמחק רק בסיום
    assert.deepEqual(installed, ['x']);
    assert.equal(r.succeeded, 1);
});

test('retry: כשל זמני עולה לתקציב של 3 ניסיונות בלבד (לא מוכפל בעלה)', async () => {
    const { call, count } = counter(() => ({ success: false, error: { message: 'SocketException' } }));
    const { engine } = makeEngine({ call, tree: [item('x')] });
    await engine.downloadItemRecursive(item('x'), '/d');
    assert.equal(count('network.download'), 3);
});

test('fallback לילדים: רק כשהסיבה מצדיקה, והאב מסומן רק כשכל הילדים הותקנו', async () => {
    const parent = item('p'), a = item('p/a', 'p'), b = item('p/b', 'p');
    const { call, count } = counter((m, p) => (m === 'network.download' && p.url === 'u/p')
        ? { success: false, error: { code: 'error.not_found' } } : { success: true });
    const { engine, installed, covered } = makeEngine({ call, tree: [parent, a, b] });
    const r = await engine.downloadItemRecursive(parent, '/d');
    assert.equal(r.succeeded, 2);
    assert.deepEqual(installed, ['p/a', 'p/b']);
    assert.deepEqual(covered, ['p']);
    assert.equal(count('network.download'), 3);
});

test('fallback לילדים: ילד שנכשל מונע סימון האב', async () => {
    const parent = item('p'), a = item('p/a', 'p'), b = item('p/b', 'p');
    const { call } = counter((m, p) => (m === 'network.download' && p.url !== 'u/p/a')
        ? { success: false, error: { code: 'error.not_found' } } : { success: true });
    const { engine, covered } = makeEngine({ call, tree: [parent, a, b] });
    const r = await engine.downloadItemRecursive(parent, '/d');
    assert.equal(r.succeeded, 1);
    assert.equal(r.failed.length, 1);
    assert.deepEqual(covered, []);
});

test('ביטול: מפסיק המתנה בין ניסיונות ואינו מתחיל עבודה חדשה', async () => {
    const coord = C.createCoordinator();
    const job = coord.tryAcquire('t');
    const calls = [];
    const engine = C.createEngine({
        call: async (m) => { calls.push(m); return { success: false, error: { message: 'SocketException' } }; },
        job, rand: () => 1, base: 60000,
        children: () => [], hasIgnoredInside: () => false, isIgnored: () => false, hadHash: () => false,
        progress() {}, activity() {}, onInstalled: async () => {},
    });
    const p = engine.downloadItemRecursive(item('x'), '/d');
    await new Promise(r => setTimeout(r, 20));
    job.cancel();
    const t0 = Date.now();
    const r = await p;
    assert.ok(Date.now() - t0 < 1000);
    assert.equal(r.cancelled, true);
    assert.equal(calls.length, 1);
});

test('buildIndex: ליניארי, עמיד במעגלים, וסדר המקור נשמר', () => {
    const mk = (n) => {
        const out = [];
        for (let i = 0; i < n; i++) {
            const r = { name: 'r' + i, path: 'r' + i, parent: '' };
            out.push(r);
            for (let j = 0; j < 10; j++) out.push({ name: 'c' + j, path: `r${i}/c${j}`, parent: 'r' + i });
        }
        return out;
    };
    const m = mk(40);                       // 440 רשומות
    const idx = C.buildIndex(m);
    assert.equal(idx.roots.length, 40);
    assert.equal(idx.childrenOf('r3').length, 10);
    const sub = idx.subtree('r3');
    assert.equal(sub.length, 11);
    assert.equal(sub[0].path, 'r3');
    assert.deepEqual(sub.map(i => i.path), m.filter(i => i.path === 'r3' || i.path.startsWith('r3/')).map(i => i.path));
    assert.equal(sub[1], m.find(i => i.path === 'r3/c0'));   // אותה הפניה, בלי עותק
    // מעגל לא נתקע
    const cyc = C.buildIndex([{ name: 'a', path: 'a', parent: 'b' }, { name: 'b', path: 'b', parent: 'a' }]);
    assert.ok(cyc.size === 2);
});

test('buildIndex: תת-עץ מוגדל פי 10 נבנה במספר פעולות ליניארי', () => {
    const m = [];
    for (let i = 0; i < 4000; i++) m.push({ name: 'n' + i, path: i ? `x${Math.floor((i - 1) / 5)}/n${i}`.replace(/^x\d+\//, '') : 'n0', parent: '' });
    const t0 = Date.now();
    C.buildIndex(m);
    assert.ok(Date.now() - t0 < 500);   // לפני: 16,004,000 בדיקות parent
});

test('sanitizeManifest: דוחה גוף לא תקין ורשומות פגומות', () => {
    assert.equal(C.sanitizeManifest({ a: 1 }), null);
    assert.equal(C.sanitizeManifest(new Array(20001).fill({})), null);
    const out = C.sanitizeManifest([{ path: 'a', name: 'a' }, null, { path: 5 }, { path: 'b', name: 'b', parent: 'a' }]);
    assert.deepEqual(out.map(i => i.path), ['a', 'b']);
    assert.equal(out[0].parent, '');
});

test('hashes לפי יעד: נרמול נתיב ומיגרציה שמרנית של המצב הישן', () => {
    assert.equal(C.normalizeFolder('C:\\Books\\'), 'c:/books');
    assert.equal(C.normalizeFolder('c:/books'), 'c:/books');
    assert.equal(C.normalizeFolder(''), '');
    const legacy = { 'folder_1.zip': 'h' };
    const withHint = C.migrateLegacyHashes(null, legacy, 'C:\\Books');
    assert.deepEqual(withHint['c:/books'], legacy);
    assert.equal(withHint['c:/books'] === legacy, false);
    assert.deepEqual(C.migrateLegacyHashes(null, legacy, ''), {});           // בלי רמז: לא מיוחס לאף יעד
    const existing = { 'c:/books': { k: 'v' } };
    assert.deepEqual(C.migrateLegacyHashes(existing, legacy, 'c:/books')['c:/books'], { k: 'v' });   // לא דורס
    assert.equal(C.migrateLegacyHashes(withHint, legacy, 'D:\\Other')['d:/other'], undefined);       // B ריקה
});

test('singleFlight: קריאות במקביל חולקות בקשה אחת; כשל אינו נשמר', async () => {
    const sf = C.createSingleFlight();
    let n = 0;
    const slow = async () => { n++; await new Promise(r => setTimeout(r, 10)); return n; };
    const [a, b] = await Promise.all([sf(slow), sf(slow)]);
    assert.equal(a, b);
    assert.equal(n, 1);
    await assert.rejects(sf(async () => { throw new Error('x'); }));
    assert.equal(await sf(async () => 'ok'), 'ok');
});

test('ttl cache: תוקף מוגבל; דור ישן אינו נחשב עדכני', () => {
    let t = 0;
    const c = C.createTtlCache(100, () => t);
    assert.equal(c.get(), undefined);
    c.set('v');
    assert.equal(c.get(), 'v');
    t = 101;
    assert.equal(c.get(), undefined);
    const g1 = c.nextGen(), g2 = c.nextGen();
    assert.equal(c.isCurrent(g1), false);
    assert.equal(c.isCurrent(g2), true);
});

test('readBounded: גוף עצום נעצר בתקרה, Content-Length מוקדם, ותשובה תקינה עוברת', async () => {
    async function* gen(chunks) { for (const c of chunks) yield c; }
    const ok = await C.readBounded(gen([{ type: 'response', status: 200, ok: true, headers: {} }, { type: 'data', body: 'ab' }, { type: 'data', body: 'cd' }]), 10);
    assert.equal(ok.body, 'abcd');
    let pulled = 0;
    async function* huge() { yield { type: 'response', status: 200, ok: true, headers: {} }; for (let i = 0; i < 1000; i++) { pulled++; yield { type: 'data', body: 'x'.repeat(100) }; } }
    await assert.rejects(C.readBounded(huge(), 1000), /too_large/);
    assert.ok(pulled < 20);   // לא נקרא כל הזרם
    await assert.rejects(C.readBounded(gen([{ type: 'response', status: 200, ok: true, headers: { 'content-length': '999999' } }]), 1000), /too_large/);
    await assert.rejects(C.readBounded(gen([]), 10), /no response/);
});

// ─── סעיף 7: שימור ZIP בין ריצות ומכסה ───────────────────────────

function memCache(opts = {}) {
    let stored = {};
    const deleted = [];
    let t = opts.t0 || 1000;
    const cache = C.createZipCache({
        load: async () => stored, save: async v => { stored = JSON.parse(JSON.stringify(v)); },
        del: async p => { deleted.push(p); }, now: () => t, ...opts,
    });
    return { cache, deleted, advance: ms => { t += ms; }, get stored() { return stored; } };
}
const hnode = (path, hash) => ({ ...item(path), hash });

test('zipCache: זהות לפי hash; hash שהשתנה או גיל חורג פוסלים ומוחקים את הארכיון', async () => {
    const m = memCache({ maxAgeMs: 100 });
    await m.cache.keep('C:/Books/', hnode('a', 'h1'), 'C:/Books//a.zip');
    assert.equal(await m.cache.has('c:/Books', hnode('a', 'h1'), 'C:/Books//a.zip'), true);   // יעד מנורמל
    assert.equal(await m.cache.has('c:/Books', hnode('a', 'h2'), 'C:/Books//a.zip'), false);
    assert.deepEqual(m.deleted, ['C:/Books//a.zip']);
    await m.cache.keep('/d', hnode('b', 'h1'), '/d/b.zip');
    m.advance(500);
    assert.equal(await m.cache.has('/d', hnode('b', 'h1'), '/d/b.zip'), false);
    assert.ok(m.deleted.includes('/d/b.zip'));
});

test('zipCache: מכסה לכל יעד (הישנים נמחקים) ופריט בלי hash אינו נשמר', async () => {
    const m = memCache({ maxPerDest: 2 });
    for (const n of ['a', 'b', 'c']) { await m.cache.keep('/d', hnode(n, 'h'), `/d/${n}.zip`); m.advance(10); }
    assert.equal(Object.keys(m.stored).length, 2);
    assert.deepEqual(m.deleted, ['/d/a.zip']);
    await m.cache.keep('/d', { ...item('z') }, '/d/z.zip');   // בלי hash
    assert.equal(Object.keys(m.stored).length, 2);
    assert.ok(m.deleted.includes('/d/z.zip'));
});

test('engine: כשל חילוץ זמני (דיסק מלא) משאיר ארכיון, והריצה הבאה לא מורידה שוב', async () => {
    const m = memCache();
    const node = hnode('x', 'H');
    const run = async (extractOk) => {
        const c = counter((method) => {
            if (method === 'fs.extractZip') return extractOk ? { success: true } : { success: false, error: { message: 'No space left on device' } };
            return { success: true };
        });
        const { engine } = makeEngine({ call: c.call, fatalHooks: { cache: m.cache } });
        const r = await engine.downloadOneItem(node, '/d');
        return { r, c };
    };
    const first = await run(false);
    assert.equal(first.r.ok, false);
    assert.equal(first.c.count('network.download'), 1);
    assert.equal(first.c.count('fs.deleteFile'), 0);   // הארכיון נשמר
    const second = await run(true);
    assert.equal(second.r.ok, true);
    assert.equal(second.c.count('network.download'), 0);   // שימוש חוזר, בלי הורדה
    assert.equal(second.c.count('fs.deleteFile'), 1);      // ונמחק אחרי התקנה מוצלחת
    assert.equal(Object.keys(m.stored).length, 0);
});

test('engine: ארכיון פגום נמחק ואינו נשמר; הורדה מבקשת resume', async () => {
    const m = memCache();
    const c = counter((method) => (method === 'fs.extractZip' ? { success: false, error: { message: 'invalid zip: bad CRC' } } : { success: true }));
    const dl = [];
    const call = async (method, p) => { if (method === 'network.download') dl.push(p); return c.call(method, p); };
    const { engine } = makeEngine({ call, fatalHooks: { cache: m.cache } });
    const r = await engine.downloadOneItem(hnode('y', 'H'), '/d');
    assert.equal(r.ok, false);
    assert.equal(c.count('fs.deleteFile'), 1);
    assert.equal(Object.keys(m.stored).length, 0);
    assert.equal(dl[0].resume, true);
});

test('coverageProven: אב מסומן כמעודכן רק עם הוכחת כיסוי מהיצרן', () => {
    assert.equal(C.coverageProven({ path: 'a' }), false);
    assert.equal(C.coverageProven({ path: 'a', selfFiles: 3 }), false);
    assert.equal(C.coverageProven({ path: 'a', selfFiles: 0 }), true);
    assert.equal(C.coverageProven({ path: 'a', coversChildren: true }), true);
    assert.equal(C.coverageProven(null), false);
});
