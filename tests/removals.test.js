// בדיקות ל-src/removals.js. הרצה: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../src/removals.js');

const E = (t, path, to) => (to ? { t, path, to } : { t, path });

test('parseRemovals: מקבל אובייקט או מערך, ומסנן רשומות פגומות', () => {
    const good = [E(5, 'א/ב.txt', 'א/ג.txt'), E(7, 'ד/ה.txt')];
    assert.deepEqual(R.parseRemovals(JSON.stringify({ version: 1, removed: good })), good);
    assert.deepEqual(R.parseRemovals(JSON.stringify(good)), good);
    assert.deepEqual(R.parseRemovals(JSON.stringify({ removed: [{ path: 'x' }, null, { t: 1, path: '' }, E(1, 'y')] })), [E(1, 'y')]);
    assert.deepEqual(R.parseRemovals('לא json'), []);
    assert.deepEqual(R.parseRemovals('{"removed": 5}'), []);
});

test('pendingFor: האוסף של ה-to בהעברה ושל ה-path במחיקה, ורק מה שחדש מהזמן שהוחל', () => {
    const entries = [E(10, 'ישן/א.txt', 'חדש/א.txt'), E(20, 'חדש/ב.txt'), E(30, 'אחר/ג.txt')];
    assert.deepEqual(R.pendingFor(entries, 'חדש', 0).map(e => e.path), ['ישן/א.txt', 'חדש/ב.txt']);
    assert.deepEqual(R.pendingFor(entries, 'ישן', 0), []);                       // ההעברה שייכת ליעד, לא למקור
    assert.deepEqual(R.pendingFor(entries, 'חדש', 10).map(e => e.path), ['חדש/ב.txt']);
    assert.deepEqual(R.pendingFor(entries, 'חד', 0), []);                        // קידומת חלקית של שם אינה תיקייה
});

function fakeCall(files, opts = {}) {
    const calls = [];
    const fn = async (method, params) => {
        calls.push([method, params.path]);
        if (opts.unsupported) return { success: false, error: { code: 'error.unknown_method' } };
        if (opts.fail && opts.fail.has(params.path)) throw new Error('disk error');
        if (!files.has(params.path)) return { success: false, error: { code: 'error.not_found' } };
        files.delete(params.path);
        return { success: true };
    };
    fn.calls = calls;
    return fn;
}

test('applyRemovals: מוחק קיימים, מתעלם מלא-קיימים, ומקדם את הזמן', async () => {
    const dest = 'C:/ספרים';
    const files = new Set([`${dest}/ישן/א.txt`, `${dest}/חדש/ב.txt`]);
    const entries = [E(10, 'ישן/א.txt', 'חדש/א.txt'), E(20, 'חדש/ב.txt'), E(25, 'חדש/לא-קיים.txt')];
    const call = fakeCall(files);
    const r = await R.applyRemovals({ entries, nodePath: 'חדש', destFolder: dest, appliedT: 0, call });
    assert.deepEqual([r.deleted, r.missing, r.failed, r.unsupported, r.appliedT], [2, 1, 0, false, 25]);
    assert.equal(files.size, 0);
    // הרצה חוזרת: אין מה לעשות
    const again = await R.applyRemovals({ entries, nodePath: 'חדש', destFolder: dest, appliedT: r.appliedT, call: fakeCall(files) });
    assert.deepEqual([again.deleted, again.appliedT], [0, 25]);
});

test('applyRemovals: כשל במחיקה אינו מקדם את הזמן (ינסה שוב), אבל ממשיך לשאר', async () => {
    const dest = 'D:/x';
    const files = new Set([`${dest}/ת/א.txt`, `${dest}/ת/ב.txt`]);
    const entries = [E(1, 'ת/א.txt'), E(2, 'ת/ב.txt')];
    const r = await R.applyRemovals({ entries, nodePath: 'ת', destFolder: dest, appliedT: 0,
        call: fakeCall(files, { fail: new Set([`${dest}/ת/א.txt`]) }) });
    assert.deepEqual([r.deleted, r.failed, r.appliedT], [1, 1, 0]);
    assert.ok(!files.has(`${dest}/ת/ב.txt`));
});

test('applyRemovals: אוצריא ישנה (unknown_method) עוצרת, בלי להתקדם', async () => {
    const call = fakeCall(new Set(), { unsupported: true });
    const r = await R.applyRemovals({ entries: [E(1, 'ת/א.txt'), E(2, 'ת/ב.txt')], nodePath: 'ת', destFolder: 'D:/x', appliedT: 0, call });
    assert.equal(r.unsupported, true);
    assert.equal(r.appliedT, 0);
    assert.equal(call.calls.length, 1);
});

test('isSafePath: דוחה נתיבים שאינם נראים כנתיב ספר', () => {
    const bad = ['../x.txt', 'א/../../ב.txt', '/etc/passwd', 'C:/Windows/x', 'c:x', 'א\\ב.txt', 'א//ב.txt', './א.txt',
        'א/./ב.txt', 'א/ב.txt\n', ' א/ב.txt', 'א /ב.txt', '', 'א/', 'א\u0000.txt', 'א\u001f.txt'];
    for (const p of bad) assert.equal(R.isSafePath(p), false, JSON.stringify(p));
    const ok = ['א/ב.txt', 'תלמוד בבלי/מחברי זמננו/שיעורי הגר״י שרייבר - בבא קמא - איזהו נשך.txt',
        "תנ״ך/ראשונים/ר' יוסף כספי/איוב - רש״י.txt", 'a.txt'];
    for (const p of ok) assert.equal(R.isSafePath(p), true, p);
    assert.equal(R.isSafePath(5), false);
    assert.equal(R.isSafePath(undefined), false);
});

test('parseRemovals: רשומה עם נתיב לא בטוח (path או to) נזרקת', () => {
    const list = [E(1, 'א/ב.txt'), E(2, '../ג.txt'), E(3, 'ד/ה.txt', '/abs/x.txt'), E(4, 'ו/ז.txt', 'ו/ח.txt')];
    assert.deepEqual(R.parseRemovals(JSON.stringify({ removed: list })).map(e => e.t), [1, 4]);
});

test('maxTFor: הזמן המרבי של האוסף (להורדה ראשונה)', () => {
    const entries = [E(10, 'א/ב.txt'), E(40, 'ג/ד.txt', 'א/ה.txt'), E(99, 'ו/ז.txt')];
    assert.equal(R.maxTFor(entries, 'א'), 40);
    assert.equal(R.maxTFor(entries, 'ח'), 0);
});

test('indexRemovals: אותן תוצאות כמו סריקה, מיון יציב לפי t, ובלי סריקת כל הרשומות', () => {
    const entries = [E(5, 'A/x/1.txt'), E(5, 'A/x/2.txt'), E(3, 'A/y.txt', 'B/y.txt'), E(9, 'C/z.txt')];
    const idx = R.indexRemovals(entries);
    for (const node of ['A', 'A/x', 'B', 'C', 'D']) {
        for (const t of [0, 3, 5]) {
            assert.deepEqual(R.pendingFor(idx, node, t), R.pendingFor(entries, node, t), node + ':' + t);
        }
        assert.equal(R.maxTFor(idx, node), R.maxTFor(entries, node));
    }
    // רשומות עם t זהה נשמרות בסדר המקור
    assert.deepEqual(R.pendingFor(idx, 'A/x', 0).map(e => e.path), ['A/x/1.txt', 'A/x/2.txt']);
});

test('applyRemovals keepFailures: הזמן מתקדם, הכשלים מוחזרים, וניסיון חוזר מוחק רק אותם', async () => {
    const entries = [E(1, 'S/a.txt'), E(2, 'S/b.txt'), E(3, 'S/c.txt')];
    const deleted = [];
    let failB = true;
    const call = async (m, p) => {
        if (p.path.endsWith('b.txt') && failB) return { success: false, error: 'io error' };
        deleted.push(p.path);
        return { success: true };
    };
    const r = await R.applyRemovals({ entries: R.indexRemovals(entries), nodePath: 'S', destFolder: '/d', appliedT: 0, call, keepFailures: true });
    assert.equal(r.appliedT, 3);
    assert.deepEqual(r.failedPaths, ['S/b.txt']);
    assert.equal(r.deleted, 2);
    failB = false;
    deleted.length = 0;
    const again = await R.retryPending({ paths: r.failedPaths.concat(['../evil', '/abs']), destFolder: '/d', call });
    assert.deepEqual(deleted, ['/d/S/b.txt']);   // רק מה שנכשל; נתיבים לא בטוחים נזרקים
    assert.deepEqual(again.stillFailed, []);
});

test('applyRemovals keepFailures: אוצריא ישנה (unsupported) אינה מתקדמת ואינה יוצרת רשימת המתנה', async () => {
    const r = await R.applyRemovals({ entries: [E(1, 'S/a.txt')], nodePath: 'S', destFolder: '/d', appliedT: 0, keepFailures: true,
        call: async () => { throw new Error('unknown_method'); } });
    assert.equal(r.appliedT, 0);
    assert.deepEqual(r.failedPaths, []);
});
