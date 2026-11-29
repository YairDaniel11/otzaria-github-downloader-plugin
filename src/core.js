// לוגיקה טהורה של התוסף, בלי DOM ובלי תלות ישירה ב-Otzaria, כדי שאפשר לבדוק אותה ב-node (tests/core.test.js):
//  - coordinator: מנעול פעולות משותף לכל ההורדות (נתפס סינכרונית), ביטול והשהיה שניתנת לביטול.
//  - classifyFailure / withRetry: מדיניות ניסיונות חוזרים לפי סוג הכשל, עם תקציב אחד.
//  - createEngine: הורדה+חילוץ של פריט (עם נפילה לילדים רק כשהסיבה מצדיקה אותה).
//  - buildIndex: אינדקסים ליניאריים לעץ (parent->children, טווחי DFS לתת-עץ).
//  - normalizeFolder / state של hashes לפי יעד, singleFlight, readBounded.
(function (root) {
    'use strict';

    // ─── מנהל פעולות ────────────────────────────────────────────────

    /// פעולה פעילה אחת בכל רגע (הורדה/חילוץ רציפים). tryAcquire נקרא סינכרונית לפני ה-await הראשון.
    function createCoordinator() {
        let active = null, seq = 0;
        return {
            tryAcquire(label) {
                if (active) return null;
                const waiters = new Set();
                const job = {
                    id: ++seq, label, cancelled: false, fatal: null,
                    cancel() {
                        job.cancelled = true;
                        for (const w of [...waiters]) w();
                    },
                    /// השהיה שנקטעת מיד בביטול. מחזירה false אם בוטלה.
                    sleep(ms) {
                        if (job.cancelled) return Promise.resolve(false);
                        return new Promise(resolve => {
                            const done = (ok) => { clearTimeout(t); waiters.delete(wake); resolve(ok); };
                            const wake = () => done(false);
                            const t = setTimeout(() => done(true), ms);
                            waiters.add(wake);
                        });
                    },
                };
                active = job;
                return job;
            },
            release(job) { if (active === job) active = null; },
            get active() { return active; },
            get busy() { return !!active; },
        };
    }

    // ─── סוגי כשל ומדיניות ניסיונות ────────────────────────────────

    function errParts(err) {
        if (err == null) return { code: '', msg: '' };
        if (typeof err === 'string') return { code: '', msg: err };
        return {
            code: typeof err.code === 'string' ? err.code : '',
            msg: typeof err.message === 'string' ? err.message : (err instanceof Error ? String(err) : ''),
        };
    }

    /// מסווגת כשל: permission | disk | path | not_found | throttle | timeout | corrupt | network | unknown
    function classifyFailure(err) {
        const { code, msg } = errParts(err);
        const t = `${code} ${msg}`.toLowerCase();
        if (/forbidden|permission_denied|permission denied|access is denied/.test(t)) return 'permission';
        if (/no space|disk full|enospc|not enough (space|storage)|storage full|insufficient (disk|storage|space)|אין מספיק מקום/.test(t)) return 'disk';
        if (/\b429\b|rate.?limit|too many requests|throttl/.test(t)) return 'throttle';
        if (/not_found|not found|\b404\b/.test(t)) return 'not_found';
        if (/invalid_params|invalid param|invalid path|illegal (path|argument)/.test(t)) return 'path';
        if (/timeout|timed out/.test(t)) return 'timeout';
        if (/corrupt|invalid zip|bad zip|not a zip|zip.*(invalid|error)|crc|checksum|end of central directory|filesystemexception.*zip|archive/.test(t)) return 'corrupt';
        if (/socketexception|failed host lookup|network|clientexception|connection (closed|reset|refused)|connection error|offline/.test(t)) return 'network';
        return 'unknown';
    }

    /// כשלים שבהם ניסיון חוזר באותה בקשה עשוי לעזור.
    const RETRYABLE = new Set(['network', 'unknown']);
    /// כשלים שבהם מותר לרדת לילדים של אב שנכשל (תוכן הילד עשוי להיות זמין גם כשהאב לא).
    const FALLBACK_KINDS = new Set(['timeout', 'not_found', 'corrupt', 'unknown']);
    /// כשלים סביבתיים: משותפים לכל הפריטים, ולכן עוצרים את שאר הפעולה במקום לחזור עליהם.
    const FATAL_KINDS = new Set(['permission', 'disk', 'throttle', 'network']);

    /// השהיה בין ניסיונות: backoff אקספוננציאלי תחום עם jitter; Retry-After (שניות) גובר כשהוא ארוך יותר.
    function backoffMs(attempt, { base = 2000, cap = 15000, retryAfter = 0, rand = Math.random } = {}) {
        const exp = Math.min(cap, base * Math.pow(2, attempt - 1));
        const jittered = Math.round(exp * (0.5 + rand() * 0.5));
        const ra = Number(retryAfter) > 0 ? Math.min(Number(retryAfter) * 1000, 60000) : 0;
        return Math.max(jittered, ra);
    }

    /// מריצה [fn] עד [attempts] פעמים, רק על כשלים שניתנים לניסיון חוזר. fn מחזירה { success, error }.
    /// מחזירה { success:true } | { success:false, cancelled } | { success:false, kind, message, attempts }.
    async function withRetry(fn, { attempts = 3, job, rand, base, retryable = RETRYABLE } = {}) {
        for (let i = 1; i <= attempts; i++) {
            if (job && job.cancelled) return { success: false, cancelled: true };
            let res;
            try { res = await fn(i); } catch (e) { res = { success: false, error: e }; }
            if (res && res.success) return { success: true };
            const err = res && res.error;
            const kind = classifyFailure(err);
            const { msg } = errParts(err);
            if (job && job.cancelled) return { success: false, cancelled: true };
            if (!retryable.has(kind) || i === attempts) {
                return { success: false, kind, message: msg || 'נכשל', attempts: i, code: errParts(err).code };
            }
            const retryAfter = err && typeof err === 'object' ? err.retryAfter : 0;
            const waited = job ? await job.sleep(backoffMs(i, { retryAfter, rand, base })) : true;
            if (!waited) return { success: false, cancelled: true };
        }
    }

    // ─── מנוע הורדה/חילוץ ─────────────────────────────────────────

    /// hooks: { call(method, params), job, children(node), hasIgnoredInside(node), isIgnored(node), hadHash(node),
    ///          progress(text), activity(bool), onInstalled(node, destFolder, hadHash), onParentCovered(node), rand, base }
    function createEngine(h) {
        const job = h.job;

        async function downloadFile(url, destPath) {
            const r = await withRetry(() => h.call('network.download', { url, destPath, resume: true }), { job, rand: h.rand, base: h.base });
            if (r.success || r.cancelled) return r;
            return { ...r, timeout: r.kind === 'timeout', message: r.kind === 'timeout' ? 'timeout' : r.message };
        }

        async function extractZip(zipPath, destFolder) {
            const r = await withRetry(() => h.call('fs.extractZip', { zipPath, destFolder }), { job, rand: h.rand, base: h.base });
            if (!r.success && !r.cancelled && r.kind === 'timeout') r.message = 'חילוץ ארך יותר מ-10 דקות';
            return r;
        }

        /// מוריד פריט אחד ומחלץ אותו. הארכיון שירד משמש את כל ניסיונות החילוץ, ונמחק רק בסיום (הצלחה/כשל סופי).
        async function downloadOneItem(node, destFolder) {
            if (job.cancelled) return { ok: false, cancelled: true };
            if (job.fatal) return { ok: false, skipped: true, kind: job.fatal.kind, msg: job.fatal.msg };

            const zipPath = destFolder + '/' + node.zip;
            const extractPath = destFolder + '/' + node.path;
            const hadHash = !!h.hadHash(node);
            // ארכיון שנשמר מריצה קודמת (חילוץ שנכשל מסיבה זמנית) ושזהותו (hash של המניפסט) עדיין תואמת — לא מורידים שוב.
            const cached = h.cache ? await h.cache.has(destFolder, node, zipPath) : false;
            if (!cached) {
                h.progress(`${h.counter ? h.counter() : ''} מוריד: ${node.name}...`);
                h.activity(true);
                const dl = await downloadFile(node.downloadUrl, zipPath);
                if (!dl.success) {
                    h.activity(false);
                    if (!dl.cancelled && FATAL_KINDS.has(dl.kind)) job.fatal = { kind: dl.kind, msg: dl.message };
                    return { ok: false, timeout: !!dl.timeout, cancelled: !!dl.cancelled, kind: dl.kind, msg: dl.message };
                }
            }

            h.progress(`${h.counter ? h.counter() : ''} מחלץ: ${node.name}...`);
            h.activity(true);
            let ext;
            try { ext = await extractZip(zipPath, extractPath); }
            finally { h.activity(false); }
            // הארכיון נמחק אחרי התקנה מוצלחת, או כשהוא פגום/התיישן. בכשל חילוץ זמני (דיסק מלא, פג-זמן, ביטול) הוא נשמר
            // (בכפוף למכסה) כדי שהניסיון הבא לא יוריד שוב.
            const keep = !ext.success && h.cache && ext.kind !== 'corrupt' && ext.kind !== 'path' && ext.kind !== 'permission';
            if (keep) {
                await Promise.resolve(h.cache.keep(destFolder, node, zipPath)).catch(() => {});
            } else {
                if (h.cache) await Promise.resolve(h.cache.drop(destFolder, node)).catch(() => {});
                await Promise.resolve(h.call('fs.deleteFile', { path: zipPath })).catch(() => {});
            }
            if (!ext.success) {
                if (!ext.cancelled && FATAL_KINDS.has(ext.kind)) job.fatal = { kind: ext.kind, msg: ext.message };
                return { ok: false, cancelled: !!ext.cancelled, kind: ext.kind, msg: ext.cancelled ? undefined : 'חילוץ נכשל — ' + ext.message };
            }
            await h.onInstalled(node, destFolder, hadHash);
            return { ok: true };
        }

        /// מוריד פריט; כשל שאינו סביבתי באב -> מוריד את הילדים בנפרד. מחזיר { succeeded, failed, cancelled, aborted }.
        async function downloadItemRecursive(node, destFolder) {
            if (job.cancelled) return { succeeded: 0, failed: [], cancelled: true };

            const eachChild = async (kids) => {
                let succeeded = 0, cancelled = false, aborted = false;
                const failed = [];
                for (const child of kids) {
                    if (job.cancelled) { cancelled = true; break; }
                    const r = await downloadItemRecursive(child, destFolder);
                    succeeded += r.succeeded;
                    failed.push(...r.failed);
                    if (r.aborted) aborted = true;
                    if (r.cancelled) { cancelled = true; break; }
                    if (job.fatal) { aborted = true; break; }
                }
                return { succeeded, failed, cancelled, aborted };
            };

            // אב של תיקייה מתעלמת: ה-zip שלו כולל אותה, אז מורידים את הילדים בנפרד ולא רושמים hash לאב.
            if (h.hasIgnoredInside(node)) {
                return eachChild(h.children(node).filter(c => !h.isIgnored(c)));
            }

            const res = await downloadOneItem(node, destFolder);
            if (res.ok) return { succeeded: 1, failed: [] };
            if (res.cancelled) return { succeeded: 0, failed: [], cancelled: true };
            if (res.skipped) return { succeeded: 0, failed: [], aborted: true };

            const failure = { name: node.name, msg: res.msg, url: node.downloadUrl, kind: res.kind };
            const kids = h.children(node);
            if (kids.length && FALLBACK_KINDS.has(res.kind)) {
                const r = await eachChild(kids);
                // האב מסומן רק כשכל הילדים הותקנו וכיסוי תוכנו מוכח (ראו onParentCovered).
                if (!r.failed.length && !r.cancelled && !r.aborted && h.onParentCovered) await h.onParentCovered(node);
                return r;
            }
            return { succeeded: 0, failed: [failure] };
        }

        return { downloadOneItem, downloadItemRecursive, downloadFile, extractZip };
    }

    // ─── אינדקס לעץ ───────────────────────────────────────────────

    /// בונה פעם אחת (O(N)): byPath, children לפי parent, roots, וסדר DFS עם טווחים לכל צומת.
    /// subtree(path) מחזיר את הצומת וצאצאיו, בסדר המקור של המניפסט. אין עותק של תת-עץ לכל אב.
    function buildIndex(manifest) {
        const byPath = new Map();
        const order = new Map();
        manifest.forEach((it, i) => { if (!byPath.has(it.path)) { byPath.set(it.path, it); order.set(it.path, i); } });
        const children = new Map();
        const roots = [], extraRoots = [];   // extraRoots: רשומות שההורה שלהן חסר — לא מוצגות בעץ, אך נכללות בתת-עץ
        for (const it of byPath.values()) {
            const p = it.parent || '';
            if (p === '') roots.push(it);
            else if (!byPath.has(p)) extraRoots.push(it);
            else {
                let arr = children.get(p);
                if (!arr) children.set(p, arr = []);
                arr.push(it);
            }
        }
        // DFS איטרטיבי (עמיד גם בקשרי parent מעגליים: visited).
        const pre = [], start = new Map(), end = new Map(), seen = new Set();
        const walk = (rootItem) => {
            const stack = [[rootItem, 0]];
            while (stack.length) {
                const top = stack[stack.length - 1];
                const [it, i] = top;
                if (i === 0) {
                    if (seen.has(it.path)) { stack.pop(); continue; }
                    seen.add(it.path);
                    start.set(it.path, pre.length);
                    pre.push(it);
                }
                const kids = children.get(it.path) || [];
                if (i < kids.length) { top[1]++; stack.push([kids[i], 0]); }
                else { end.set(it.path, pre.length); stack.pop(); }
            }
        };
        roots.forEach(walk);
        extraRoots.forEach(walk);
        return {
            byPath, children, roots, size: byPath.size,
            childrenOf(path) { return children.get(path) || []; },
            subtree(path) {
                const s = start.get(path);
                if (s === undefined) return [];
                const out = pre.slice(s, end.get(path));
                return out.sort((a, b) => order.get(a.path) - order.get(b.path));
            },
        };
    }

    /// בדיקת סכמה בסיסית למניפסט שהגיע מהרשת: מערך, פריטים תקינים, תקרת מספר פריטים.
    function sanitizeManifest(data, maxItems = 20000) {
        if (!Array.isArray(data) || data.length > maxItems) return null;
        const out = data.filter(i => i && typeof i === 'object' && typeof i.path === 'string' && i.path
            && typeof i.name === 'string' && (i.parent === undefined || typeof i.parent === 'string'));
        return out.map(i => (i.parent === undefined ? { ...i, parent: '' } : i));
    }

    // ─── יעד ו-hashes ─────────────────────────────────────────────

    /// מפתח יעד מנורמל: מפרידים, סלש סופי, ואותיות כונן של Windows.
    function normalizeFolder(p) {
        if (typeof p !== 'string' || !p.trim()) return '';
        const n = p.trim().replace(/\\/g, '/').replace(/\/+$/, '');
        return /^[A-Za-z]:/.test(n) ? n.toLowerCase() : n;
    }

    /// מצב ההתקנה לפי יעד: { [destKey]: { [zipKey]: hash } }. מיגרציה שמרנית של המצב הישן (גלובלי):
    /// מיוחס (פעם אחת בלבד) רק ליעד האחרון הידוע (רמז); בלי רמז — לא מיוחס לאף יעד (עדיף להוריד שוב מאשר לסמן תוכן שגוי כמותקן).
    function migrateLegacyHashes(v2, legacy, hintFolder) {
        const state = v2 && typeof v2 === 'object' ? { ...v2 } : {};
        const key = normalizeFolder(hintFolder);
        if (v2 == null && legacy && typeof legacy === 'object' && Object.keys(legacy).length && key) {   // רק פעם אחת: כשאין עדיין מצב לפי יעד
            state[key] = { ...legacy };
        }
        return state;
    }

    // ─── single-flight, cache, קריאה תחומה ────────────────────────

    /// בקשה משותפת: קריאות במקביל מקבלות אותו Promise. כשל אינו נשמר.
    function createSingleFlight() {
        let p = null;
        return (fn) => {
            if (p) return p;
            p = Promise.resolve().then(fn).finally(() => { p = null; });
            return p;
        };
    }

    /// cache של ערך אחד עם תפוגה. כשל אינו נשמר; תשובה ישנה (דור קודם) אינה דורסת חדשה.
    function createTtlCache(ttlMs, now = Date.now) {
        let value, at = -Infinity, gen = 0;
        return {
            get() { return now() - at < ttlMs ? value : undefined; },
            set(v) { value = v; at = now(); },
            nextGen() { return ++gen; },
            isCurrent(g) { return g === gen; },
            clear() { at = -Infinity; value = undefined; },
        };
    }

    /// צוברת תשובת fetchStream עד תקרה. מפסיקה (וזורקת error.too_large) בחריגה, גם לפי Content-Length.
    async function readBounded(iterable, maxBytes) {
        let meta = null, body = '';
        for await (const chunk of iterable) {
            if (chunk.type === 'response') {
                meta = chunk;
                const cl = Number(chunk.headers && (chunk.headers['content-length'] ?? chunk.headers['Content-Length']));
                if (Number.isFinite(cl) && cl > maxBytes) throw new Error('error.too_large: ' + cl);
            } else if (chunk.type === 'data') {
                body += chunk.body;
                if (body.length > maxBytes) throw new Error('error.too_large');   // יציאה מהלולאה סוגרת את ה-iterator
            }
        }
        if (!meta) throw new Error('no response');
        return { status: meta.status, ok: meta.ok, headers: meta.headers, body };
    }

    /// האם המניפסט מוכיח שתוכן האב מיוצג כולו בילדיו (אין קבצים ישירים באב). שדות שהיצרן יכול לפרסם:
    /// `selfFiles === 0` או `coversChildren === true`. בלי אחד מהם — אין הוכחה, ואין לסמן אב כמעודכן רק בגלל הילדים.
    function coverageProven(item) {
        return !!item && (item.selfFiles === 0 || item.coversChildren === true);
    }

    // ─── cache של ארכיוני ZIP שנשמרו (שימור בין ריצות) ─────────────

    /// רשומות { "יעד|zip": { zipPath, hash, at } }. זהות התוכן = ה-hash של הפריט במניפסט (לא שם הקובץ לבדו):
    /// שינוי hash פוסל את הרשומה ומוחק את הארכיון, כך שלא מחברים בתים משתי גרסאות.
    /// המכסה: מספר רשומות מרבי לכל יעד וגיל מרבי. (אין API לגודל קובץ בתיקיית משתמש, ולכן המכסה היא במספר ובגיל.)
    /// storage: { load(): Promise<object>, save(obj): Promise }, del(path): Promise (מחיקת קובץ).
    function createZipCache({ load, save, del, now = Date.now, maxPerDest = 3, maxAgeMs = 7 * 24 * 3600 * 1000 }) {
        let data = null;
        const keyOf = (dest, node) => normalizeFolder(dest) + '|' + (node.zip || node.path);
        async function get() {
            if (data) return data;
            let d = null;
            try { d = await load(); } catch { /* אין */ }
            data = d && typeof d === 'object' && !Array.isArray(d) ? d : {};
            return data;
        }
        const persist = async () => { try { await save(data); } catch { /* לא קריטי: במקרה הגרוע יורד שוב */ } };
        return {
            /// האם קיים ארכיון תקף. רשומה שהתיישנה/ששונה ה-hash שלה נמחקת (מהקובץ ומהרשומות).
            async has(dest, node, zipPath) {
                const d = await get();
                const k = keyOf(dest, node), e = d[k];
                if (!e) return false;
                if (e.hash === node.hash && node.hash && now() - e.at < maxAgeMs && e.zipPath === zipPath) return true;
                delete d[k];
                await Promise.resolve(del(e.zipPath)).catch(() => {});
                await persist();
                return false;
            },
            async keep(dest, node, zipPath) {
                const d = await get();
                if (!node.hash) { await Promise.resolve(del(zipPath)).catch(() => {}); return; }   // בלי זהות — לא משמרים
                d[keyOf(dest, node)] = { zipPath, hash: node.hash, at: now() };
                // מכסה ליעד הנוכחי: מוחקים את הישנים ביותר (ואת אלה שפג תוקפם).
                const dn = normalizeFolder(dest) + '|';
                const mine = Object.entries(d).filter(([k]) => k.startsWith(dn)).sort((a, b) => b[1].at - a[1].at);
                for (let i = 0; i < mine.length; i++) {
                    if (i >= maxPerDest || now() - mine[i][1].at >= maxAgeMs) {
                        delete d[mine[i][0]];
                        await Promise.resolve(del(mine[i][1].zipPath)).catch(() => {});
                    }
                }
                await persist();
            },
            async drop(dest, node) {
                const d = await get();
                const k = keyOf(dest, node);
                if (k in d) { delete d[k]; await persist(); }
            },
            size() { return data ? Object.keys(data).length : 0; },
        };
    }

    const api = {
        createZipCache, coverageProven, createCoordinator, classifyFailure, backoffMs, withRetry, createEngine,
        RETRYABLE, FALLBACK_KINDS, FATAL_KINDS,
        buildIndex, sanitizeManifest, normalizeFolder, migrateLegacyHashes,
        createSingleFlight, createTtlCache, readBounded,
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.Core = api;
})(typeof window !== 'undefined' ? window : globalThis);
