// ביצועים (תוכנית הקלילות): אתחול TXT עצל (ensureTxtInitialized), מנהל פעולות יחיד (coordinator), מדיניות retry לפי סוג כשל
// ושכבה אחת של ניסיונות (core.js), מצב התקנה לפי יעד (loadHashState), אינדקס לעץ (manifestIndex), חיפוש מאוחד, ו-removed_files.json
// שנטען רק בהתקנה. הלוגיקה הטהורה בקובץ core.js ובבדיקות tests/core.test.js.
// v3.3.2 — מסך ראשי חדש: הורדת המסד "מאגר ספרים לא רשמי" (dbview.js, dbmodule.js), דף עזרה, ו-TXT הפך לתצוגה
// משנית (כפתור "הורדת ספרים כקבצי TXT"). קוד התצוגה הישנה בקובץ הזה לא השתנה, מלבד חלון ההמלצה ב"הורד הכל".
// v3.3.1 — הקשחה: removals.js מסנן מ-removed_files.json כל נתיב שאינו נראה כנתיב ספר (עם .., נתיב מוחלט,
// אות כונן, backslash או תווי בקרה). אוצריא כבר חוסמת מחיקה מחוץ לתיקייה שנבחרה; זו הגנה נוספת.
// v3.3.0 — מחיקת קבצים ישנים אחרי עדכון. התוסף חילץ zip מעל התיקייה ולא מחק קבצים שהוסרו או שינו
// שם במאגר, ולכן נשארו הקבצים הישנים לצד החדשים (אותו ספר פעמיים באוצריא). המאגר מפרסם את
// removed_files.json (נבנה ב-workflow מההיסטוריה של git), ואחרי חילוץ מוצלח של אוסף נמחקים ממנו הנתיבים
// הישנים שהוחלפו. ראו removals.js ו-cleanupRemovedFiles. דורש fs.deleteFile (אוצריא 0.9.93+).
// v3.2.8 — סימון "מעודכן"/"יש עדכון" גם לשורה "סדר הדורות בלבד". דורות.csv הוא קובץ
// בודד בלי zip, ולכן ה-hash שלו מגיע מקובץ נפרד files_data.json (ולא מ-books_data.js —
// כך גרסאות ישנות של התוסף לא נשברות מרשומה בלי zip). ראו fetchFilesData ו-dorotEntry.
// v3.2.7 — בקובייה של הקישורים: תגית "יש עדכון" וכפתור "עדכן" בכותרת, והודעת
// תזכורת לייבא מחדש באוצריא אחרי כל הורדה (ההורדה לבדה לא משנה כלום באוצריא).
// v3.2.6 — "קבצי קישורים וסדר הדורות" יצאה מעץ הספרים והועברה לקובייה נפרדת
// (מסגרת משלה + בועת הסבר): ראו renderLinksCard. היא לא נספרת בסיכום, בחיפוש,
// ב"חדשים ועדכונים", ב"הורד הכל" וב"עדכן שינויים" של הספרים.
// v3.2.4 — שינוי שם/מיקום של תיקייה במאגר (PATH_RENAMES) מוזז עכשיו גם
// בפועל בדיסק של המשתמש, לא רק בסטטוס ("מעודכן"/"חדש"): ראו
// migrateRenamedFoldersOnDisk. דורש fs.moveEntry (אוצריא 0.9.98+, לא עדיין
// בגרסה יציבה) — כשל שקט אצל משתמשים ישנים יותר, אין נסיגה בפונקציונליות.
// v3.2.3 — תיקון הודעת שגיאה מטעה כשבחירת תיקייה נדחית (למשל תיקייה בתוך
// תיקיית אוצריא/מערכת): הוצגה בטעות הודעת "רשימת ההיתר לרשת" כי
// describeFetchError וקוד הדחייה של ui.pickFolder חולקים אותו קידומת
// error.forbidden. ראו describeFolderError.
// v3.2.2 — נוספה הרשאת fs.folder_access (חסרה מה-manifest; בלעדיה
// ui.pickFolder נכשל בשקט עם permission_denied וכפתורי ההורדה לא עשו דבר)
// v3.2.1 — network.fetch הוחלף ב-network.fetchStream (הוסר באוצריא 0.9.98)
// מאגר ההפצה הפעיל. Open-Otzarya-Projects הוקפא ב-29/6/2026 וחסרים בו 17
// מ-85 קבצי ה-zip, ולכן הרשימה וההורדות עברו לכאן.
//
// דורש אישור ברשימת ההיתר של אוצריא (plugin_network_allowlist) — שלוש
// הכתובות של הריפו הזה תחת api.github.com, github.com ו-raw.githubusercontent.
// עד שהאישור נכנס לתוקף, network.fetch נחסם והרשימה לא נטענת כלל.
// raw.githubusercontent נחסם לפעמים גם לאחר האישור ע"י מסנני תוכן (למשל NetFree
// מחזיר עמוד חסימה במקום התוכן) — לכן יש גיבוי דרך Contents API, ראה fetchBooksData.
const GITHUB_REPO    = 'YairDaniel11/Otzarya-Unofficial-Books';
const LATEST_DL      = `https://github.com/${GITHUB_REPO}/releases/latest/download/`;
// cache-buster: raw.githubusercontent מוגש דרך CDN שמחזיק תשובה עד 5 דקות,
// ובלעדיו רענון מיד אחרי דחיפת רשימה חדשה היה מחזיר את הגרסה הקודמת.
const BOOKS_DATA_URL = `https://raw.githubusercontent.com/${GITHUB_REPO}/main/books_data.js`;
function booksDataUrl() {
    return `${BOOKS_DATA_URL}?t=${Date.now()}`;
}
// גיבוי כש-raw.githubusercontent חסום (מסנני תוכן כמו NetFree מחזירים עמוד
// חסימה במקומו) — Contents API של גיטהאב עצמו, שאינו נחסם באותו אופן.
const CONTENTS_API_URL = `https://api.github.com/repos/${GITHUB_REPO}/contents/books_data.js?ref=main`;
const FILES_DATA_URL   = `https://raw.githubusercontent.com/${GITHUB_REPO}/main/files_data.json`;
const FILES_API_URL    = `https://api.github.com/repos/${GITHUB_REPO}/contents/files_data.json?ref=main`;
const REMOVED_URL      = `https://raw.githubusercontent.com/${GITHUB_REPO}/main/removed_files.json`;
const REMOVED_API_URL  = `https://api.github.com/repos/${GITHUB_REPO}/contents/removed_files.json?ref=main`;

let expandedPaths  = new Set();
let currentManifest = [];
let manifestIndex   = Core.buildIndex([]);   // parent->children, byPath, טווחי DFS: נבנה פעם אחת לכל טעינת מניפסט
let searchRows      = [];   // { item, hay } — שדות חיפוש מנורמלים, נבנים עם האינדקס
let currentRemovals = [];   // נתיבים שהוסרו/הועברו במאגר (removed_files.json); נטען עצלות, רק בהתקנה
let removedThisRun  = 0;    // כמה קבצים ישנים נמחקו בפעולה הנוכחית (להודעת ההצלחה)
let currentFiles    = [];   // קבצים בודדים (בלי zip) מתוך files_data.json — כרגע רק דורות.csv
let filterNewOnly  = false;

// "שס וגשל" בתוך "תלמוד בבלי" הוא ~475MB מתוך ~612MB. מי שלא מוריד אותו
// עדיין רוצה לדעת מה חדש ב"תלמוד בבלי" — לכן ההגדרה הזו מוציאה את התיקייה
// מחישובי הסטטוס וההורדה של התיקייה שמעליה.
const SHAS_PATH = 'תלמוד בבלי/שס וגשל';
let ignoreShas  = false;

// תיקיית קבצי הקישורים וסדר הדורות — לא ספרים, ולכן מוצגת בקובייה משלה.
const LINKS_PATH = 'קבצי קישורים וסדר הדורות';
const DOROT_FILE = 'דורות.csv';
const LINKS_IMPORT_HINT = 'כדי שזה ייכנס לתוקף — ייבא באוצריא: הגדרות ← ספרייה ← ייבוא דורות וקשרים';
function isLinksItem(item) {
    return item.path === LINKS_PATH || item.path.startsWith(LINKS_PATH + '/');
}
/// הפריטים של עץ הספרים — בלי קבצי הקישורים.
function booksOnly(manifest) {
    return manifest.filter(i => !isLinksItem(i));
}
let allHashes      = {};   // מצב התקנה לפי יעד: { יעד-מנורמל: { מפתח-zip: hash } }
let activeDest     = '';   // היעד שמצבו מוצג כרגע (התיקייה שנבחרה, או הרמז מההפעלה הקודמת)
let cachedHashes   = {};   // המפה של activeDest (אותו אובייקט שב-allHashes)
let dlDone = 0, dlTotal = 0;

// פעולה פעילה אחת בכל רגע, משותפת לכל ההורדות (TXT, קבוצות, קישורים, דורות, DB). ראו Core.createCoordinator.
// הביטול הוא של הפעולה עצמה (job.cancelled), ולכן פעולה חדשה אינה מאפסת ביטול של קודמת.
const coordinator = Core.createCoordinator();
window.opCoordinator = coordinator;
function isCancelled() { const j = coordinator.active; return !!(j && j.cancelled); }


// ─── אייקונים — SVG paths מ-google/material-design-icons (GitHub) ──
const MI_CHECK_CIRCLE =
    'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z' +
    'm-2 14.5l-4.5-4.5 1.41-1.41L10 13.67l7.09-7.09 1.41 1.41L10 16.5z';
const MI_SYNC =
    'M12 4V1L8 5l4 4V6c3.31 0 6 2.69 6 6 0 1.01-.25 1.97-.7 2.8l1.46 1.46' +
    'C19.54 15.03 20 13.57 20 12c0-4.42-3.58-8-8-8zm0 14c-3.31 0-6-2.69-6-6' +
    ' 0-1.01.25-1.97.7-2.8L5.24 7.74C4.46 8.97 4 10.43 4 12c0 4.42 3.58 8 8 8v3l4-4-4-4v3z';

function makeSvgIcon(d, color) {
    const ns  = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width',  '16');
    svg.setAttribute('height', '16');
    svg.classList.add('status-icon');
    svg.style.fill = color;
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
    return svg;
}

// ─── fetch ─────────────────────────────────────────────────────────

/// סיבת הכישלון האחרונה של [fetchBooksData], להצגה למשתמש. `null` = הצליח.
///
/// בעבר כל כישלון נבלע ב-`catch { return null }` והוצג כ"לא ניתן לטעון את
/// רשימת הספרים" — הודעה זהה לאין-אינטרנט, ל-404, לכתובת חסומה ול-JSON שבור.
/// אוצריא כן מחזירה סיבה מדויקת (למשל `error.forbidden` כשהכתובת אינה
/// ברשימת ההיתר), וכאן היא נשמרת במקום להיזרק.
let lastFetchError = null;

/// מחלצת טקסט קריא משגיאה שיכולה להגיע כמחרוזת, כ-Error, או כאובייקט
/// `{code, message}` מהגשר. `String(obj)` היה מחזיר "[object Object]".
function errorText(raw) {
    if (raw == null) return '';
    if (typeof raw === 'string') return raw;
    if (raw instanceof Error) return raw.message || String(raw);
    if (typeof raw === 'object') {
        const parts = [raw.code, raw.message, raw.error, raw.details]
            .filter(v => typeof v === 'string' && v);
        if (parts.length) return parts.join(': ');
        try {
            const json = JSON.stringify(raw);
            if (json && json !== '{}') return json;
        } catch { /* מבנה מעגלי */ }
        return '';
    }
    return String(raw);
}

/// ממפה שגיאה גולמית להודעה בעברית שאומרת למשתמש מה לעשות.
///
/// הטקסט הגולמי (`raw`) מצורף בסוגריים בכל מקרה — גם כשהוא נופל תחת אחת
/// מהקטגוריות המוכרות — כי הקטגוריות מבוססות על ניחוש דפוסים, וכשהניחוש שגוי
/// (למשל "network" מופיע גם בשגיאות שאינן קשורות לרשת בפועל) הטקסט הגולמי הוא
/// הדרך היחידה לאבחן מה קרה באמת.
function describeFetchError(raw) {
    const text = errorText(raw);
    const suffix = text ? ` (גולמי: ${text.replace(/^Exception:\s*/, '').slice(0, 200)})` : '';
    if (text.includes('error.too_large')) {
        return `התשובה מגיטאב גדולה מהמצופה ולא נטענה.${suffix}`;
    }
    if (text.includes('error.forbidden')) {
        return 'הכתובת אינה ברשימת ההיתר לגישת רשת של תוספים באוצריא. ' +
               `יש לאשר את ${GITHUB_REPO} ברשימת ההיתר.${suffix}`;
    }
    if (text.includes('error.permission_denied')) {
        return `לתוסף אין הרשאת גישה לאינטרנט. ניתן להפעיל בהגדרות → ניהול תוספים.${suffix}`;
    }
    if (/timeout|timed out/i.test(text)) return `הבקשה לגיטאב פגה בזמן.${suffix}`;
    if (/SocketException|Failed host lookup|network|ClientException/i.test(text)) {
        return `אין חיבור לאינטרנט או שגיטאב אינו נגיש.${suffix}`;
    }
    if (text) return text.replace(/^Exception:\s*/, '').slice(0, 300);
    return 'לא התקבל פירוט מאוצריא. נסה שוב, ואם זה חוזר — בדוק חיבור לאינטרנט.';
}

/// ממפה שגיאה מ-`ui.pickFolder` להודעה בעברית.
///
/// **לא** משתמשת ב-[describeFetchError]: שתי הפעולות מקודדות שגיאת דחייה
/// באותו קוד (`error.forbidden`) מסיבות שונות לגמרי — כתובת רשת לא מאושרת
/// מול תיקייה מוגנת (מערכת/אוצריא/תיקיית הבית/רשת) — ו-describeFetchError
/// הייתה מציגה בטעות את הודעת "רשימת ההיתר לרשת" גם כשהבעיה היא שהתיקייה
/// שנבחרה נמצאת בתוך תיקיית אוצריא. ה-message שאוצריא מחזירה כאן היא כבר
/// טקסט עברי קריא (למשל "תיקיות המערכת ותיקיות אוצריא אינן מותרות
/// לתוספים") — מציגים אותו כמות שהוא, בלי לנחש קטגוריה.
function describeFolderError(raw) {
    const text = errorText(raw);
    if (text.includes('error.permission_denied')) {
        return 'לתוסף אין הרשאת גישה לתיקיות. ניתן להפעיל בהגדרות → ניהול תוספים.';
    }
    if (text.includes('error.forbidden')) {
        const reason = text.replace(/^error\.forbidden:\s*/, '').trim();
        return (reason || 'התיקייה שנבחרה אינה מותרת לתוספים') +
               ' — בחר תיקייה אחרת (למשל תת-תיקייה חדשה תחת המסמכים שלך, לא בתוך תיקיית אוצריא עצמה).';
    }
    return describeFetchError(raw);
}

function parseBooksDataText(text) {
    const json = text.replace(/^\s*const BOOKS_DATA\s*=\s*/, '').replace(/\s*;\s*$/, '');
    return JSON.parse(json);
}

/// `network.fetch` הוסר באוצריא 0.9.98 (מחזיר `error.unknown_method`) — התחליף
/// הרשמי הוא `network.fetchStream`, שמחזיר AsyncIterable של chunks במקום תשובה
/// אחת. העטיפה הזו צוברת אותם בחזרה לתשובה אחת כדי שהקוד סביבה יישאר כמו שהיה.
///
/// הצבירה תחומה ב-[maxBytes] (ברירת מחדל 8M תווים): גוף עצום או עמוד חסימה אינם נצברים בלי גבול, והקריאה נעצרת.
async function fetchText(url, options, { maxBytes = 8 * 1024 * 1024 } = {}) {
    return Core.readBounded(Otzaria.call('network.fetchStream', { url, ...(options || {}) }), maxBytes);
}

async function fetchBooksData() {
    lastFetchError = null;
    if (typeof Otzaria === 'undefined') {
        lastFetchError = 'התוסף פועל רק בתוך אוצריא.';
        return null;
    }

    try {
        const res = await fetchText(booksDataUrl(), undefined, { maxBytes: 4 * 1024 * 1024 });
        if (!res.ok) throw `גיטאב החזיר שגיאה ${res.status}.`;
        return parseBooksDataText(res.body);
    } catch (rawFail) {
        // ננסה גיבוי רק כשזו כשל רשת אמיתי (למשל חסימה של raw.githubusercontent
        // ע"י מסנן תוכן) — לא כשהכתובת עצמה נדחתה (אין הרשאה), כי אז גם ה-API יידחה.
        const rawErrorText = describeFetchError(rawFail?.message ?? rawFail);
        if (rawErrorText.includes('ברשימת ההיתר') || rawErrorText.includes('הרשאת גישה')) {
            lastFetchError = rawErrorText;
            return null;
        }

        try {
            const res = await fetchText(CONTENTS_API_URL, { headers: { Accept: 'application/vnd.github.raw' } }, { maxBytes: 4 * 1024 * 1024 });
            if (!res.ok) throw `גיטאב החזיר שגיאה ${res.status}.`;
            return parseBooksDataText(res.body);
        } catch (apiFail) {
            lastFetchError = rawErrorText || describeFetchError(apiFail?.message ?? apiFail);
            return null;
        }
    }
}

/// רשימת הקבצים הבודדים (דורות.csv). נשמרת בקובץ נפרד מ-books_data.js: גרסאות ישנות
/// של התוסף מניחות שכל רשומה ב-books_data.js היא אוסף עם zip, ורשומה בלי zip הייתה
/// מציגה אצלן שורה שההורדה ממנה נכשלת. כשל בטעינה אינו שגיאה — בלי הרשימה פשוט
/// אין סימון "יש עדכון" לשורת "סדר הדורות בלבד" (וגם לפני שהקובץ נוצר במאגר).
async function fetchFilesData() {
    if (typeof Otzaria === 'undefined') return [];
    const parse = text => {
        const data = JSON.parse(text);
        return Array.isArray(data) ? data.filter(f => f && f.path && f.hash) : [];
    };
    try {
        const res = await fetchText(`${FILES_DATA_URL}?t=${Date.now()}`, undefined, { maxBytes: 1024 * 1024 });
        if (res.ok) return parse(res.body);
    } catch { /* ננסה גיבוי */ }
    try {
        const res = await fetchText(FILES_API_URL, { headers: { Accept: 'application/vnd.github.raw' } }, { maxBytes: 1024 * 1024 });
        if (res.ok) return parse(res.body);
    } catch { /* אין רשימה */ }
    return [];
}

/// removed_files.json: הנתיבים שהוסרו או הועברו במאגר. כשל בטעינה אינו שגיאה: בלי הרשימה פשוט אין ניקוי
/// של קבצים ישנים (התנהגות גרסאות קודמות).
/// מחזירה null בכשל (כדי שלא יישמר בכשל כרשימה ריקה), [] כשאין מה למחוק.
async function fetchRemovals() {
    if (typeof Otzaria === 'undefined' || typeof Removals === 'undefined') return [];
    const cap = { maxBytes: 16 * 1024 * 1024 };
    try {
        const res = await fetchText(`${REMOVED_URL}?t=${Date.now()}`, undefined, cap);
        if (res.ok) return Removals.parseRemovals(res.body);
    } catch { /* ננסה גיבוי */ }
    try {
        const res = await fetchText(REMOVED_API_URL, { headers: { Accept: 'application/vnd.github.raw' } }, cap);
        if (res.ok) return Removals.parseRemovals(res.body);
    } catch { /* אין רשימה */ }
    return null;
}

/// removed_files.json הוא רוב נפח המטא-דאטה (~1.9MB) ונחוץ רק בהתקנה, ולכן נטען רק אז, פעם אחת (בקשה משותפת).
let removalsPromise = null;
let removalsIndex = null;   // אינדקס לפי אוסף (Removals.indexRemovals), נבנה עם הטעינה
function getRemovals() {
    if (!removalsPromise) {
        removalsPromise = fetchRemovals().then(list => {
            if (list === null) { removalsPromise = null; return currentRemovals; }   // כשל: לא נשמר, ננסה שוב בהתקנה הבאה
            currentRemovals = list;
            removalsIndex = typeof Removals !== 'undefined' ? Removals.indexRemovals(list) : null;
            return list;
        });
    }
    return removalsPromise;
}

// ─── אתחול ─────────────────────────────────────────────────────────
//
// המסך הראשי הוא מסך ה-DB (dbview.js), ולכן הפלאגין לא טוען כלום מצד ה-TXT בעלייה: הנתונים, העץ, ההאזנות
// והחיפוש נבנים רק בכניסה הראשונה לתצוגת TXT (ensureTxtInitialized). מצבים: idle | loading | ready | error;
// קריאות במקביל חולקות Promise אחד, ו-error אינו נועל: הכניסה הבאה (או "נסה שוב") מנסה שוב.

let txtState   = 'idle';
let txtPromise = null;
let txtWired   = false;

let sdkBooted = false;
const bootWaiters = [];
/// ממתינה לאירוע plugin.boot (מוכנות ה-SDK), עד [ms]. תקרה כדי שלא לתקוע כשהאירוע כבר עבר לפני ההאזנה.
function waitForSdk(ms = 1500) {
    if (sdkBooted || !window.Otzaria) return Promise.resolve();
    return new Promise(resolve => {
        const t = setTimeout(resolve, ms);
        bootWaiters.push(() => { clearTimeout(t); resolve(); });
    });
}

function ensureTxtInitialized() {
    if (txtState === 'ready') return Promise.resolve(true);
    if (txtPromise) return txtPromise;
    txtState = 'loading';
    txtPromise = (async () => {
        try {
            const ok = await initTxt();
            txtState = ok ? 'ready' : 'error';
            return ok;
        } catch (e) {
            txtState = 'error';
            hideLoading();
            showError('שגיאה בטעינת רשימת הספרים: ' + errorText(e), { retry: true });
            return false;
        } finally {
            txtPromise = null;
        }
    })();
    return txtPromise;
}
window.ensureTxtInitialized = ensureTxtInitialized;

function setManifest(data) {
    currentManifest = data.map(item => ({ ...item, downloadUrl: LATEST_DL + item.zip }));
    manifestIndex = Core.buildIndex(currentManifest);
    searchRows = currentManifest.filter(i => !isLinksItem(i))
        .map(item => ({ item, hay: (item.name + '\n' + item.path).toLowerCase() }));
}

async function initTxt() {
    await waitForSdk();

    const [fetchedRaw, files] = await Promise.all([fetchBooksData(), fetchFilesData()]);
    const fetched = Core.sanitizeManifest(fetchedRaw);
    const local   = typeof BOOKS_DATA !== 'undefined' ? Core.sanitizeManifest(BOOKS_DATA) : null;
    const fetchedHasHash = fetched && fetched.some(i => i.hash);
    const localHasHash   = local  && local.some(i => i.hash);
    const data = (fetchedHasHash ? fetched : (localHasHash ? local : fetched)) || local;

    if (!data || !data.length) {
        hideLoading();
        showError(
            'לא ניתן לטעון את רשימת הספרים' +
            (lastFetchError ? ' — ' + lastFetchError : ''),
            { retry: true },
        );
        return false;
    }

    if (!fetched) {
        showError(
            'לא ניתן להתחבר לגיטאב — מוצגת הרשימה המקומית' +
            (lastFetchError ? ' (' + lastFetchError + ')' : ''),
            { retry: true },
        );
    }

    setManifest(data);
    currentFiles = files;

    await loadDestFolder();
    await loadHashState();
    await loadIgnoreShas();

    hideLoading();
    renderFullLibraryBtn();
    renderSummary();
    renderTree();
    renderLinksCard();
    if (!txtWired) { txtWired = true; initSearch(); }
    await initFilterBtn();
    if (pendingRestore) {   // שחזור אחרי פינוי/טעינה מחדש: ענפים פתוחים ושאילתה
        const r = pendingRestore; pendingRestore = null;
        expandedPaths = new Set(r.exp);
        const inp = document.getElementById('search-input');
        if (r.q && inp) { inp.value = r.q; renderSearchResults(r.q); } else renderTree();
    }
    return true;
}

// מצב שחזור קטן (view/שאילתה/ענפים פתוחים; בלי metadata או תמונות). dbview.js שומר אותו דרך plugin.setRestoreState.
let pendingRestore = null;
window.txtRestore = {
    get() {
        const q = (document.getElementById('search-input')?.value || '').trim().slice(0, 200);
        return { q, exp: [...expandedPaths].slice(0, 300) };
    },
    apply(st) {
        if (!st || typeof st !== 'object') return;
        pendingRestore = {
            q: typeof st.q === 'string' ? st.q.slice(0, 200) : '',
            exp: Array.isArray(st.exp) ? st.exp.filter(x => typeof x === 'string').slice(0, 300) : [],
        };
    },
};
// השהיה (plugin.suspended): מבטלים תזמוני ממשק ממתינים; חזרה (plugin.resumed) מציירת רק מה שנחוץ.
if (window.Otzaria) {
    Otzaria.on('plugin.suspended', () => { clearTimeout(searchTimer); });
}

if (window.Otzaria) {
    Otzaria.on('plugin.boot', p => {
        sdkBooted = true;
        bootWaiters.splice(0).forEach(f => f());
        applyTheme(p && p.theme);
    });
    Otzaria.on('theme.changed', t => applyTheme(t));
}

// ─── עץ ────────────────────────────────────────────────────────────

/// שורשי עץ הספרים (בלי קבצי הקישורים). הילדים נשלפים מהאינדקס רק כשהענף פתוח.
function renderTree() {
    const roots = manifestIndex.roots.filter(i => !isLinksItem(i));
    const container = document.getElementById('tree');
    container.innerHTML = '';
    if (!roots.length) {
        container.innerHTML = '<div class="empty">אין נתונים להצגה</div>';
        return;
    }
    const frag = document.createDocumentFragment();
    roots.forEach(node => frag.appendChild(createNode(node, 0)));
    container.appendChild(frag);
    syncBusyUi();
}

function createNode(node, depth) {
    const kids = manifestIndex.childrenOf(node.path);
    const hasChildren = kids.length > 0;

    const wrapper = document.createElement('div');
    wrapper.className = 'tree-node';

    const row = document.createElement('div');
    row.className = 'tree-row';
    row.style.paddingRight = (16 + depth * 24) + 'px';

    // ▸ / ▾ / •
    const toggle = document.createElement('span');
    toggle.className = 'toggle';
    let sub = null;
    const buildChildren = () => {
        const box = document.createElement('div');
        box.className = 'tree-children';
        kids.forEach(child => box.appendChild(createNode(child, depth + 1)));
        return box;
    };
    // פתיחה/סגירה מעדכנות רק את הענף הזה, בלי לצייר מחדש את כל העץ.
    const toggleNode = () => {
        if (expandedPaths.has(node.path)) {
            expandedPaths.delete(node.path);
            if (sub) { sub.remove(); sub = null; }
        } else {
            expandedPaths.add(node.path);
            sub = buildChildren();
            wrapper.appendChild(sub);
        }
        toggle.textContent = expandedPaths.has(node.path) ? '▾' : '▸';
        syncBusyUi();
    };
    if (hasChildren) {
        toggle.textContent = expandedPaths.has(node.path) ? '▾' : '▸';
        toggle.addEventListener('click', toggleNode);
    } else {
        toggle.textContent = '•';
        toggle.style.opacity = '0.25';
        toggle.style.cursor  = 'default';
    }
    row.appendChild(toggle);

    // אייקון סטטוס — SVG מ-google/material-design-icons
    if (node.hash && !isIgnored(node)) {
        const status = itemStatus(node);
        if (status !== 'none') {
            const isOk = status === 'ok';
            const icon = makeSvgIcon(isOk ? MI_CHECK_CIRCLE : MI_SYNC, isOk ? '#22c55e' : '#f59e0b');
            icon.title = isOk ? 'מעודכן' : 'יש עדכון זמין';
            row.appendChild(icon);
        }
    }

    // שם
    const name = document.createElement('span');
    name.className = 'node-name' + (hasChildren ? ' folder' : '');
    name.textContent = node.name;
    if (hasChildren) name.addEventListener('click', toggleNode);
    row.appendChild(name);

    // גודל
    if (node.size) {
        const size = document.createElement('span');
        size.className = 'node-size';
        size.textContent = node.size;
        row.appendChild(size);
    }

    // כפתור הורד
    const btn = document.createElement('button');
    btn.className = 'dl-btn';
    btn.textContent = 'הורד';
    btn.onclick = () => startDownload(node, btn);
    row.appendChild(btn);

    wrapper.appendChild(row);

    if (hasChildren && expandedPaths.has(node.path)) {
        sub = buildChildren();
        wrapper.appendChild(sub);
    }

    return wrapper;
}

// ─── storage ───────────────────────────────────────────────────────

// שינויי שם של תיקיות במאגר: סטטוס ההורדה נשמר לפי path, ולכן שינוי שם
// מנתק את הסטטוס והאוסף מוצג כ"חדש" גם למי שכבר הורידו. המפתח הישן מועבר
// לחדש בטעינה (ראו migrateHashPaths), והתיקייה עצמה מוזזת בדיסק בפועל
// (ראו migrateRenamedFoldersOnDisk). מפתח ישן -> מפתח חדש; חלים גם על
// תתי-נתיבים.
const PATH_RENAMES = {
    "שו''ת": 'שו״ת',
};

// דגל: בוצע כבר ניסיון הזזה בדיסק בהרצה הנוכחית של התוסף (לא לפני שיש
// destFolder מאושר — ראו migrateRenamedFoldersOnDisk).
let diskRenamesMigrated = false;

/// מזיזה בפועל בדיסק כל תיקייה שברשימת [PATH_RENAMES], בתוך destFolder —
/// כדי שהמשתמש לא ייתקע עם שתי עותקים (הישן שנשאר, החדש שיירד בנפרד) אחרי
/// שינוי שם/מיקום במאגר המרוחק. דורשת fs.moveEntry (אוצריא 0.9.98+).
///
/// לא בודקת מראש אם המקור/היעד קיימים — אין API לכך בתוך תיקיית
/// ui.pickFolder (רק fs.extractZip/fs.deleteFile/fs.moveEntry/fs.deleteFolder).
/// במקום זה, פשוט קוראת ל-fs.moveEntry ומפרשת את השגיאה: error.not_found
/// (המקור לא קיים — כבר הוזז, או שהמשתמש מעולם לא הוריד את זה) ו-
/// error.invalid_params (היעד כבר קיים) הן שתיהן מצב יציב תקין, לא כשל
/// אמיתי. error.unknown_method — אוצריא ישנה מ-0.9.98: אין ברירה אלא
/// להשאיר את התיקייה הישנה במקומה עד שהמשתמש יעדכן.
async function migrateRenamedFoldersOnDisk(destFolder) {
    if (diskRenamesMigrated || typeof Otzaria === 'undefined') return;
    diskRenamesMigrated = true;
    for (const [from, to] of Object.entries(PATH_RENAMES)) {
        try {
            await Otzaria.call('fs.moveEntry', {
                from: destFolder + '/' + from,
                to: destFolder + '/' + to,
            });
        } catch {
            // ראו תיעוד הפונקציה — כל כשל כאן שקט ולא-קריטי.
        }
    }
}

/// מחיל את [PATH_RENAMES] על מפת ה-hashes. מחזיר את המפה ודגל אם השתנתה.
function migrateHashPaths(hashes) {
    let changed = false;
    const out = {};
    for (const [path, hash] of Object.entries(hashes)) {
        let key = path;
        for (const [from, to] of Object.entries(PATH_RENAMES)) {
            if (key === from) { key = to; break; }
            if (key.startsWith(from + '/')) { key = to + key.slice(from.length); break; }
        }
        if (key !== path) changed = true;
        // אם שני המפתחות קיימים — החדש קובע, שלא נדרוס מידע עדכני בישן.
        if (!(key in out) || key === path) out[key] = hash;
    }
    return { hashes: out, changed };
}

const KEY_HASHES_V2 = 'downloaded_hashes_v2';   // מצב התקנה לפי יעד
const KEY_HASHES_LEGACY = 'downloaded_hashes';   // מצב גלובלי ישן: נקרא למיגרציה בלבד, ואינו נמחק

async function storeGet(key) {
    if (typeof Otzaria !== 'undefined') return (await Otzaria.call('storage.get', { key }))?.data;
    return JSON.parse(localStorage.getItem(key) || 'null');
}

/// מצב ההתקנה לפי יעד (תיקייה מורשית מנורמלת). מצב ישן (גלובלי) מועבר פעם אחת ליעד האחרון הידוע בלבד:
/// אין להניח שמה שהורד לתיקייה A קיים גם ב-B. נשמר פעם אחת, ונקרא מחדש רק בטעינה.
async function loadHashState() {
    let v2 = null, legacy = null;
    try { v2 = await storeGet(KEY_HASHES_V2); } catch { /* אין מצב שמור */ }
    try { legacy = await storeGet(KEY_HASHES_LEGACY); } catch { /* אין מצב ישן */ }
    if (!v2 || typeof v2 !== 'object' || Array.isArray(v2)) v2 = null;
    const state = Core.migrateLegacyHashes(v2, legacy, lastFolderHint);
    let changed = v2 === null;
    for (const dest of Object.keys(state)) {
        // שתי מיגרציות: שינויי שם תיקייה (ישן), ומעבר ממפתח-נתיב למפתח-zip.
        const m1 = migrateHashPaths(state[dest] || {});
        const m2 = migrateToStableKeys(m1.hashes);
        state[dest] = m2.hashes;
        if (m1.changed || m2.changed) changed = true;
    }
    allHashes = state;
    useDest(lastFolderHint);
    if (changed) { try { await persistAll(); } catch { /* ננסה בשמירה הבאה */ } }
}

/// מעבירה את המצב המוצג ליעד [folder] (יעד חדש = מצב ריק, בלי להניח שמשהו כבר הורד אליו).
function useDest(folder) {
    activeDest = Core.normalizeFolder(folder);
    if (activeDest) cachedHashes = allHashes[activeDest] || (allHashes[activeDest] = {});
    else cachedHashes = {};
}

/// ממיר רשומות שנשמרו לפי `path` לרשומות לפי [statusKey] (שם ה-zip).
/// רשומה שאין לה פריט מתאים במאגר נשמרת כמות שהיא — אולי המאגר עוד ייטען.
function migrateToStableKeys(hashes) {
    if (!currentManifest.length) return { hashes, changed: false };
    let changed = false;
    const out = {};
    for (const [key, hash] of Object.entries(hashes)) {
        const item = manifestIndex.byPath.get(key);
        const target = item ? statusKey(item) : key;
        if (target !== key) changed = true;
        out[target] = hash;
    }
    return { hashes: out, changed };
}

/// כמו persistAll, אך כשל אינו מפיל את ההתקנה (התוכן כבר בדיסק): מוצגת אזהרה, והסטטוס עלול להיראות ישן באתחול הבא.
async function persistAllSafe() {
    try { await persistAll(); }
    catch (e) { showError('התוכן הותקן, אך שמירת מצב ההתקנה נכשלה (' + errorText(e) + '). ייתכן שיוצג כדורש עדכון.'); }
}

/// שומרת את כל המצב. נקראת בנקודות סיום בטוחות (אחרי התקנת ארכיון), לא בכל שינוי בזיכרון.
async function persistAll() {
    if (typeof Otzaria !== 'undefined') {
        const res = await Otzaria.call('storage.set', { key: KEY_HASHES_V2, value: allHashes });
        if (res && res.success === false) throw new Error(errorText(res.error) || 'שמירת מצב ההתקנה נכשלה');
    } else {
        localStorage.setItem(KEY_HASHES_V2, JSON.stringify(allHashes));
    }
}

/// מפתח הסטטוס של פריט. שם קובץ ה-zip (`folder_0148.zip`) קבוע במאגר גם
/// כששם התיקייה משתנה, ולכן הוא עמיד בפני שינויי שם — בעוד `path` נשבר בהם
/// (למשל שו''ת -> שו״ת) וגורם להורדה מחדש של אוסף שלם.
function statusKey(item) {
    return item.zip || item.path;
}

/// כל הפריטים שבתוך [item] (כולל הוא עצמו) שיש להם zip ו-hash.
/// בזכות זה אפשר לדעת *מה* השתנה בתוך אוסף ולא רק *ש*הוא השתנה.
function subtreeOf(item, { respectIgnore = false } = {}) {
    return manifestIndex.subtree(item.path).filter(
        i => i.hash && i.zip && !(respectIgnore && isIgnored(i)),
    );
}

/// מתוך [changed] רק הפריטים שאין להם אב ברשימה (הורדת האב כוללת ממילא את הבן). הליכה על יחסי parent, לא על כל זוג.
function outermostOf(changed) {
    const set = new Set(changed.map(n => n.path));
    return changed.filter(n => {
        for (let p = n.parent; p; p = manifestIndex.byPath.get(p)?.parent) if (set.has(p)) return false;
        return true;
    });
}

/// האם [item] הוא "שס וגשל" (או בתוכו) והמשתמש ביקש להתעלם ממנו.
function isIgnored(item) {
    return ignoreShas
        && (item.path === SHAS_PATH || item.path.startsWith(SHAS_PATH + '/'));
}

/// האם [item] הוא תיקיית-אב של התיקייה המתעלמת (כלומר "תלמוד בבלי"). ה-hash
/// וה-zip שלו כוללים את השס, ולכן אי אפשר להסתמך עליהם כשמתעלמים ממנו.
function hasIgnoredInside(item) {
    return ignoreShas && SHAS_PATH.startsWith(item.path + '/');
}

/// סטטוס יעיל של פריט: 'none' (לא הורד) | 'ok' | 'update'.
/// פריט רגיל נקבע לפי ה-hash שלו; אב של תיקייה מתעלמת — לפי שאר תתי-הפריטים.
function itemStatus(item) {
    if (!hasIgnoredInside(item)) {
        const stored = storedHashFor(item);
        if (!stored) return 'none';
        return stored === item.hash ? 'ok' : 'update';
    }
    const subs = subtreeOf(item, { respectIgnore: true }).filter(n => n.path !== item.path);
    if (!subs.some(n => storedHashFor(n))) return 'none';
    return subs.every(n => storedHashFor(n) === n.hash) ? 'ok' : 'update';
}

/// הפריטים המינימליים להורדה כדי לעדכן את [item]. לפריט רגיל — הוא עצמו;
/// לאב של תיקייה מתעלמת — רק תתי-התיקיות שהשתנו (לא נוגעים בשס).
function updateTargets(item) {
    if (!hasIgnoredInside(item)) return [item];
    const { added, updated } = changesInside(item);
    return outermostOf([...added, ...updated]);
}

/// שומר את ה-hash של [item] ושל כל מה שתחתיו. אוסף מורד כיחידה אחת, ולכן
/// בסיום ההורדה גם תתי-הפריטים שלו מעודכנים בפועל — רישומם מאפשר להציג
/// בהמשך אילו ספרים בתוך האוסף השתנו.
async function saveHash(pathOrItem, hash) {
    const item = typeof pathOrItem === 'string'
        ? manifestIndex.byPath.get(pathOrItem)
        : pathOrItem;
    if (!item || !hash) return;

    for (const node of subtreeOf(item)) {
        cachedHashes[statusKey(node)] = node.hash;
    }
    cachedHashes[statusKey(item)] = hash;
    await persistAllSafe();
}

/// ה-hash השמור של [item], אם ירד. תומך גם ברשומות ישנות שנשמרו לפי path.
function storedHashFor(item) {
    return cachedHashes[statusKey(item)] ?? cachedHashes[item.path];
}

// ─── מחיקת קבצים ישנים (removed_files.json) ───────────────────────

/// מפה { נתיב-אוסף: זמן } של מה שכבר הוחל. נשמרת לפי תיקיית היעד, כי מי שמחליף תיקייה צריך ניקוי מחדש.
let removedAppliedCache = null;   // נטען פעם אחת בהפעלה, ומתעדכן בזיכרון
async function getRemovedApplied(destFolder) {
    if (removedAppliedCache) return removedAppliedCache;
    try {
        const res = await Otzaria.call('storage.get', { key: 'removed_applied' });
        const all = res?.data || {};
        removedAppliedCache = all && typeof all === 'object' ? all : {};
    } catch { return {}; }
    return removedAppliedCache;
}

async function setRemovedApplied(all) {
    removedAppliedCache = all;
    try { await Otzaria.call('storage.set', { key: 'removed_applied', value: all }); } catch { /* לא קריטי */ }
}

/// אחרי חילוץ מוצלח של [node]: מוחק מתיקיית המשתמש את הנתיבים הישנים שהאוסף הזה החליף.
/// [hadHash] = האוסף כבר ירד בעבר (ולכן יש בדיסק מה לנקות). בהורדה ראשונה רק מסמנים שהכל הוחל.
async function cleanupRemovedFiles(node, destFolder, hadHash) {
    if (typeof Removals === 'undefined' || typeof Otzaria === 'undefined') return;
    await getRemovals();   // נטען עצלות, בהתקנה הראשונה בלבד
    if (!currentRemovals.length || !removalsIndex) return;
    const all = await getRemovedApplied();
    const key = destFolder + '|' + node.path;
    if (!hadHash) {
        const t = Removals.maxTFor(removalsIndex, node.path);
        if (t > (all[key] || 0)) { all[key] = t; await setRemovedApplied(all); }
        return;
    }
    const call = (m, p) => Otzaria.call(m, p);
    const r = await Removals.applyRemovals({
        entries: removalsIndex, nodePath: node.path, destFolder,
        appliedT: all[key] || 0, call, keepFailures: true,
    });
    if (r.appliedT > (all[key] || 0)) { all[key] = r.appliedT; await setRemovedApplied(all); }
    // מחיקות שנכשלו נשמרות כרשימת המתנה (ולא גורמות להורדה חוזרת של ה-ZIP): ינוסו שוב בתחילת הפעולה הבאה ביעד.
    if (r.failedPaths.length) await addPendingRemovals(key, r.failedPaths);
    removedThisRun += r.deleted;
    if (r.deleted || r.failed) console.log(`ניקוי "${node.name}": נמחקו ${r.deleted}, לא נמצאו ${r.missing}, נכשלו ${r.failed}${r.unsupported ? ' (אוצריא ישנה מדי למחיקה)' : ''}`);
}

// ─── מחיקות ממתינות (נכשלו בעבר) ──────────────────────────────────
// { "יעד|אוסף": [נתיבים יחסיים] }. נרשם רק אחרי שהאוסף הותקן (הכלל "מוחקים רק אחרי שהחלופה הותקנה" נשמר), ולכן אפשר לנסות
// שוב בלי ZIP. תקרה לכל אוסף, כדי שהרשימה לא תצבור ללא גבול.
const PENDING_REMOVALS_MAX = 500;
let pendingRemovalsCache = null;
async function getPendingRemovals() {
    if (pendingRemovalsCache) return pendingRemovalsCache;
    try {
        const d = (await Otzaria.call('storage.get', { key: 'removed_pending' }))?.data;
        pendingRemovalsCache = d && typeof d === 'object' && !Array.isArray(d) ? d : {};
    } catch { return {}; }
    return pendingRemovalsCache;
}
async function setPendingRemovals(all) {
    pendingRemovalsCache = all;
    try { await Otzaria.call('storage.set', { key: 'removed_pending', value: all }); } catch { /* לא קריטי */ }
}
async function addPendingRemovals(key, paths) {
    const all = await getPendingRemovals();
    all[key] = [...new Set([...(all[key] || []), ...paths])].slice(0, PENDING_REMOVALS_MAX);
    await setPendingRemovals(all);
}

/// ניסיון חוזר של מחיקות שנכשלו בעבר ביעד [destFolder]. נקרא בתחילת פעולה (אחרי שהיעד אושר), גם כשאין מה להוריד.
async function retryPendingRemovals(destFolder) {
    if (typeof Removals === 'undefined' || typeof Otzaria === 'undefined') return;
    const all = await getPendingRemovals();
    const prefix = destFolder + '|';
    let changed = false;
    for (const key of Object.keys(all)) {
        if (!key.startsWith(prefix)) continue;
        const r = await Removals.retryPending({ paths: all[key], destFolder, call: (m, p) => Otzaria.call(m, p) });
        removedThisRun += r.deleted;
        if (r.unsupported) continue;
        if (r.stillFailed.length) all[key] = r.stillFailed; else delete all[key];
        changed = true;
    }
    if (changed) await setPendingRemovals(all);
}

/// תוספת להודעת הצלחה: כמה קבצים ישנים נמחקו (ומאפסת את המונה).
function removedNote() {
    if (!removedThisRun) return '';
    const n = removedThisRun;
    removedThisRun = 0;
    return ` (נמחקו ${n} קבצים ישנים שהוחלפו)`;
}

// ─── קבצים בודדים (בלי zip): דורות.csv ────────────────────────────

const DOROT_PATH = LINKS_PATH + '/' + DOROT_FILE;

/// הרשומה של דורות.csv מתוך files_data.json, או null (קובץ הרשימה עוד לא קיים/לא נטען).
function dorotEntry() {
    return currentFiles.find(f => f.path === DOROT_PATH) || null;
}

/// סטטוס של קובץ בודד: 'none' | 'ok' | 'update'. מפתח השמירה הוא ה-path (אין zip).
function fileStatus(entry) {
    if (!entry || !entry.hash) return 'none';
    const stored = cachedHashes[statusKey(entry)];
    if (!stored) return 'none';
    return stored === entry.hash ? 'ok' : 'update';
}

async function saveFileHash(entry) {
    if (!entry || !entry.hash) return;
    cachedHashes[statusKey(entry)] = entry.hash;
    await persistAllSafe();
}

/// מה השתנה בתוך [item]: פריטים חדשים ופריטים שעודכנו מאז ההורדה האחרונה.
/// מדלג על [item] עצמו — הוא הכותרת, לא פרט.
function changesInside(item) {
    const added = [], updated = [];
    for (const node of subtreeOf(item, { respectIgnore: true })) {
        if (node.path === item.path) continue;
        const stored = storedHashFor(node);
        if (!stored) added.push(node);
        else if (stored !== node.hash) updated.push(node);
    }
    return { added, updated };
}

// ─── הגדרה: התעלמות משס וגשל ──────────────────────────────────────

async function loadIgnoreShas() {
    try {
        const res = await Otzaria.call('storage.get', { key: 'ignore_shas' });
        ignoreShas = res?.data === true;
    } catch {
        try { ignoreShas = localStorage.getItem('ignore_shas') === '1'; } catch { ignoreShas = false; }
    }
    const box = document.getElementById('ignore-shas');
    if (box) box.checked = ignoreShas;
}

async function setIgnoreShas(value) {
    ignoreShas = !!value;
    try {
        if (typeof Otzaria !== 'undefined') {
            await Otzaria.call('storage.set', { key: 'ignore_shas', value: ignoreShas });
        } else {
            localStorage.setItem('ignore_shas', ignoreShas ? '1' : '0');
        }
    } catch {}
    refreshTree();
}

// ─── סיכום סטטוס + רענון עץ ──────────────────────────────────────

function renderSummary() {
    const roots = booksOnly(currentManifest).filter(i => i.depth === 0 && i.hash);
    let upToDate = 0, needsUpdate = 0, notDownloaded = 0;
    for (const item of roots) {
        const status = itemStatus(item);
        if (status === 'none') notDownloaded++;
        else if (status === 'update') needsUpdate++;
        else upToDate++;
    }

    const el = document.getElementById('summary');
    const txt = document.getElementById('summary-text');
    if (txt) txt.textContent = `${upToDate} מעודכנים · ${needsUpdate} דורשים עדכון · ${notDownloaded} לא הורדו`;
    if (el) el.style.display = roots.length > 0 ? 'block' : 'none';

    const updateBtn = document.getElementById('update-changes-btn');
    if (updateBtn) updateBtn.style.display = needsUpdate > 0 ? 'inline-flex' : 'none';

    const resetBtn = document.getElementById('reset-status-btn');
    if (resetBtn) resetBtn.style.display = Object.keys(cachedHashes).length > 0 ? 'inline' : 'none';
}

async function resetHashes() {
    if (coordinator.busy) { showError('אי אפשר לאפס את הסטטוס בזמן פעולה. המתן לסיומה.'); return; }
    if (!confirm('לאפס את סטטוס ההורדות של היעד הנוכחי? "הורד הכל" יוריד הכל מחדש.')) return;
    if (activeDest) delete allHashes[activeDest];
    useDest(activeDest);
    try { await persistAll(); } catch (e) { showError('שמירת האיפוס נכשלה: ' + errorText(e)); }
    refreshTree();
}

function refreshTree() {
    const q = document.getElementById('search-input')?.value?.trim();
    if (filterNewOnly) renderNewUpdatedList();
    else if (q) renderSearchResults(q);
    else renderTree();
    renderSummary();
    renderLinksCard();
    syncBusyUi();
}

// ─── פילטר חדש/עדכון ───────────────────────────────────────────────

async function initFilterBtn() {
    if (!currentManifest.some(i => i.hash)) return;
    const bar = document.getElementById('filter-bar');
    if (bar) bar.style.display = 'block';
}

async function toggleNewFilter() {
    filterNewOnly = !filterNewOnly;
    const btn = document.getElementById('filter-btn');
    const lbl = document.getElementById('filter-label');

    if (filterNewOnly) {
        btn.style.background  = 'var(--primary)';
        btn.style.color       = 'var(--on-primary)';
        btn.style.borderColor = 'var(--primary)';
        lbl.textContent = 'מציג חדשים ועדכונים ✓';
        renderNewUpdatedList();
    } else {
        btn.style.background  = 'var(--surface-container)';
        btn.style.color       = 'var(--on-surface)';
        btn.style.borderColor = 'var(--outline)';
        lbl.textContent = 'הצג חדשים ועדכונים';
        const q = document.getElementById('search-input')?.value?.trim();
        if (q) renderSearchResults(q); else renderTree();
    }
}

function renderNewUpdatedList() {
    const results = booksOnly(currentManifest).filter(item => {
        if (!item.hash || item.depth !== 0) return false;
        return itemStatus(item) !== 'ok';
    });

    const container = document.getElementById('tree');
    container.innerHTML = '';

    if (!results.length) {
        container.innerHTML = '<div class="empty">הכל מעודכן — אין ספרים חדשים או משופרים</div>';
        return;
    }

    results.forEach(item => {
        const isNew = itemStatus(item) === 'none';

        const badge = document.createElement('span');
        badge.style.cssText = `
            font-size:0.7rem;font-weight:700;padding:2px 7px;border-radius:99px;flex-shrink:0;
            background:${isNew ? 'var(--primary)' : '#f59e0b'};
            color:${isNew ? 'var(--on-primary)' : '#fff'};
        `;
        badge.textContent = isNew ? 'חדש' : 'עודכן';

        const row = document.createElement('div');
        row.className = 'tree-row';
        row.style.paddingRight = '14px';

        const name = document.createElement('span');
        name.className = 'node-name';
        name.textContent = item.name;
        row.appendChild(name);
        row.appendChild(badge);

        if (item.parent) {
            const path = document.createElement('span');
            path.className = 'search-path';
            path.textContent = item.parent;
            row.appendChild(path);
        }

        if (item.size) {
            const size = document.createElement('span');
            size.className = 'node-size';
            size.textContent = item.size;
            row.appendChild(size);
        }

        const btn = document.createElement('button');
        btn.className = 'dl-btn';
        btn.textContent = 'הורד';
        btn.onclick = () => startDownload(item, btn);
        row.appendChild(btn);

        const wrapper = document.createElement('div');
        wrapper.className = 'tree-node';
        wrapper.appendChild(row);

        // מה השתנה *בתוך* האוסף. "עודכן" על אוסף של 68 ספרים לא אומר למשתמש
        // אם נוסף ספר אחד או עשרים, והוא מוריד בעיוורון. הנתונים לרזולוציה
        // הזו קיימים ב-books_data (יש hash לכל פריט) — כאן הם מוצגים.
        if (!isNew) {
            const detail = buildChangeDetail(item);
            if (detail) wrapper.appendChild(detail);
        }

        container.appendChild(wrapper);
    });
    syncBusyUi();
}

/// שורת פירוט מתקפלת: כמה פריטים נוספו/עודכנו בתוך [item], ואילו.
/// מחזירה `null` כשאין תתי-פריטים שהשתנו (למשל אוסף בלי ילדים).
function buildChangeDetail(item) {
    const { added, updated } = changesInside(item);
    if (!added.length && !updated.length) return null;

    const parts = [];
    if (added.length) parts.push(`${added.length} חדשים`);
    if (updated.length) parts.push(`${updated.length} עודכנו`);

    const box = document.createElement('div');
    box.style.cssText =
        'padding:2px 30px 8px;font-size:0.78rem;opacity:0.85;line-height:1.7;';

    const summary = document.createElement('span');
    summary.textContent = `בתוך האוסף: ${parts.join(' · ')}`;
    summary.style.cssText = 'cursor:pointer;text-decoration:underline dotted;';

    // שורות הפירוט נוצרות רק בפתיחה הראשונה; פירוט סגור אינו מחזיק צמתי DOM.
    const list = document.createElement('div');
    list.style.cssText = 'display:none;padding-top:4px;';
    const addedSet = new Set(added.map(n => n.path));

    // רק תת-הפריטים המינימליים: אם תיקייה וגם תיקיית-האב שלה השתנו, הורדת
    // האב כוללת ממילא את הבן, והצגת שניהם הייתה גורמת להורדה כפולה.
    const changed  = [...added, ...updated];
    const outermost = outermostOf(changed);

    // "הורד רק את השינויים" — הנקודה כולה: אוסף שורש נארז כזיפ אחד ענק, אבל
    // לכל תת-תיקייה יש זיפ משלה. הורדת התת-תיקיות שהשתנו מביאה בדיוק את אותם
    // ספרים בשבריר מהנפח.
    const onlyChanged = document.createElement('button');
    onlyChanged.className = 'dl-btn';
    onlyChanged.textContent = `הורד רק את השינויים (${outermost.length})`;
    onlyChanged.style.cssText = 'margin:6px 8px 2px;';
    onlyChanged.onclick = () => startDownloadSubset(outermost, item, onlyChanged);

    const fillList = () => {
        for (const node of changed) {
            const line = document.createElement('div');
            line.style.cssText =
                'display:flex;align-items:center;gap:8px;padding-right:8px;padding-block:2px;';

            const nm = document.createElement('span');
            nm.textContent = `• ${node.name} (${addedSet.has(node.path) ? 'חדש' : 'עודכן'})`;
            nm.style.cssText = 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;';
            line.appendChild(nm);

            if (node.size) {
                const sz = document.createElement('span');
                sz.className = 'node-size';
                sz.textContent = node.size;
                line.appendChild(sz);
            }

            const btn = document.createElement('button');
            btn.className = 'dl-btn';
            btn.textContent = 'הורד';
            btn.onclick = () => startDownload(node, btn);
            line.appendChild(btn);

            list.appendChild(line);
        }
        syncBusyUi();
    };

    let filled = false;
    summary.addEventListener('click', () => {
        if (!filled) { filled = true; fillList(); }
        list.style.display = list.style.display === 'none' ? 'block' : 'none';
    });

    box.appendChild(summary);
    box.appendChild(onlyChanged);
    box.appendChild(list);
    return box;
}

/// מוריד קבוצת תת-פריטים שהשתנו בתוך [parent], במקום את האוסף כולו.
function startDownloadSubset(nodes, parent, btn) {
    return withOperation('subset', () => runDownloadSubset(nodes, parent, btn));
}

async function runDownloadSubset(nodes, parent, btn) {
    if (typeof Otzaria === 'undefined') {
        showError('התוסף פועל רק בתוך אוצריא.');
        return;
    }
    if (!nodes.length) return;

    const destFolder = await resolveDestFolder(`בחר תיקייה לעדכון "${parent.name}"`);
    if (!destFolder) return;
    await retryPendingRemovals(destFolder).catch(() => {});

    btn.disabled = true;
    const label = btn.textContent;
    btn.textContent = '...';
    dlDone = 0;
    dlTotal = nodes.length;
    
    let succeeded = 0;
    const failed = [];
    let cancelled = false;

    for (let i = 0; i < nodes.length; i++) {
        if (isCancelled()) { cancelled = true; break; }
        const node = nodes[i];
        showProgress(`מעדכן ${i + 1}/${nodes.length}: ${node.name}`,
                     Math.round(i / nodes.length * 100));
        const r = await downloadItemRecursive(node, destFolder);
        succeeded += r.succeeded;
        failed.push(...r.failed);
        if (r.cancelled) { cancelled = true; break; }
    }

    if (cancelled) {
        updateProgress(null, 'נעצר');
        showError(`העדכון נעצר — ${succeeded} פריטים הספיקו לרדת`);
    } else {
        updateProgress(100, 'הושלם');
        if (!failed.length) {
            await reconcileAncestors(nodes[0]);
            showSuccess(`"${parent.name}" עודכן — ${succeeded} פריטים, בלי להוריד את האוסף כולו`);
        } else {
            showError(succeeded > 0
                ? `${succeeded} פריטים עודכנו. נכשלו ${failed.length}`
                : `העדכון נכשל — ${failed.length} פריטים`);
            showFailedPanel(failed);
        }
    }

    btn.disabled = false;
    btn.textContent = label;
    setTimeout(hideProgress, 1500);
    refreshTree();
}

/// מסמנת אוסף-אב כמעודכן ברגע שכל מה שבתוכו מעודכן.
///
/// בלי זה, מי שהוריד רק את תת-התיקייה שהשתנתה היה ממשיך לראות את האוסף כולו
/// מסומן "דורש עדכון" — כי ה-hash השמור של השורש נשאר ישן — וההצעה להוריד
/// רק את השינויים הייתה מאבדת את טעמה.
async function reconcileAncestors(node) {
    let path = node.parent;
    while (path) {
        const anc = manifestIndex.byPath.get(path);
        if (!anc) break;
        // ה-hash של אב שמכיל תיקייה מתעלמת כולל אותה — לא רושמים אותו.
        if (hasIgnoredInside(anc)) break;
        // האב נרשם כמעודכן רק עם הוכחת כיסוי מהיצרן (ראו Core.coverageProven). היצרן אורז גם קבצים ישירים של האב, ולכן
        // "כל הילדים מעודכנים" אינו מוכיח שהאב עצמו מעודכן. בלי הוכחה — נשאר "דורש עדכון" (שמרני), ולא מסומן בטעות.
        if (!Core.coverageProven(anc)) break;
        const { added, updated } = changesInside(anc);
        if (added.length || updated.length) break;
        if (anc.hash) cachedHashes[statusKey(anc)] = anc.hash;
        path = anc.parent;
    }
    await persistAllSafe();
}

// ─── קובייה: קבצי קישורים וסדר הדורות ─────────────────────────────

/// מציירת את הקובייה הנפרדת של קבצי הקישורים וסדר הדורות. נקראת בכל רענון
/// כדי שסימוני "מעודכן"/"יש עדכון" יתעדכנו אחרי הורדה.
function renderLinksCard() {
    const host = document.getElementById('links-card');
    if (!host) return;

    const root = manifestIndex.byPath.get(LINKS_PATH);
    if (!root) { host.style.display = 'none'; return; }   // רשימה ישנה בלי התיקייה

    // מצב הבועה נשמר בין רענונים, כדי שלא תיסגר באמצע קריאה.
    const wasOpen = host.querySelector('.links-info')?.style.display === 'block';

    host.style.display = 'block';
    host.innerHTML = '';

    const head = document.createElement('div');
    head.className = 'links-head';

    const title = document.createElement('span');
    title.className = 'links-title';
    title.textContent = 'קישורים וסדר הדורות';
    head.appendChild(title);

    const kids = manifestIndex.childrenOf(LINKS_PATH);
    const pending = linksUpdateTargets(root, kids);
    if (pending.length) {
        const badge = document.createElement('span');
        badge.className = 'links-badge';
        badge.textContent = 'יש עדכון';
        head.appendChild(badge);

        const upd = document.createElement('button');
        upd.className = 'dl-btn links-update-btn';
        upd.textContent = 'עדכן';
        upd.onclick = () => startUpdateLinks(pending, upd);
        head.appendChild(upd);
    }

    const info = document.createElement('button');
    info.className = 'info-btn';
    info.type = 'button';
    info.title = 'מה זה ואיך משתמשים?';
    info.setAttribute('aria-label', 'מה זה ואיך משתמשים?');
    info.setAttribute('aria-expanded', wasOpen ? 'true' : 'false');
    info.textContent = 'i';
    head.appendChild(info);
    host.appendChild(head);

    const bubble = document.createElement('div');
    bubble.className = 'links-info';
    bubble.style.display = wasOpen ? 'block' : 'none';
    bubble.innerHTML =
        '<p><b>מה זה?</b> קבצי עזר שאוצריא מייבאת: <b>קבצי קישורים</b> שמחברים בין ספרי המאגר ' +
        'הזה לבין המאגר הכללי של אוצריא (למשל מפרשים ומראי מקומות), וקובץ <b>סדר הדורות</b> ' +
        'שמשייך כל ספר לדור שלו.</p>' +
        '<p><b>למה כדאי?</b> בלי הקבצים האלה הספרים שהורדת מהמאגר עומדים לבדם: לא יופיעו ' +
        'קישורים בינם לבין הספרים הרגילים באוצריא, והם לא יסודרו לפי דורות.</p>' +
        '<p><b>איך משתמשים?</b></p>' +
        '<ol>' +
        '<li>לחץ "הורד" — מומלץ על השורה הראשונה, שכוללת הכל.</li>' +
        '<li>באוצריא היכנס אל <b>הגדרות ← ספרייה ← ייבוא דורות וקשרים</b>.</li>' +
        '<li>בחר שם את הקבצים שהורדת — הם נמצאים בתיקייה "' + LINKS_PATH + '" בתוך תיקיית ההורדה.</li>' +
        '</ol>' +
        '<p class="links-note">מומלץ להוריד אחרי שהורדת את הספרים עצמם. כשהמאגר מתעדכן — ' +
        'הורד שוב וייבא מחדש.</p>';
    host.appendChild(bubble);

    info.addEventListener('click', () => {
        const open = bubble.style.display !== 'block';
        bubble.style.display = open ? 'block' : 'none';
        info.setAttribute('aria-expanded', open ? 'true' : 'false');
    });

    const rows = document.createElement('div');
    rows.className = 'links-rows';
    rows.appendChild(makeLinksRow(root, 'הכל — סדר הדורות וכל הקישורים', true));
    rows.appendChild(makeDorotRow(root));
    kids.forEach(k => rows.appendChild(makeLinksRow(k, k.name, false)));
    host.appendChild(rows);
    syncBusyUi();
}

/// מה צריך להוריד כדי לעדכן את הקובייה. אם "הכל" התעדכן — מורידים אותו (הוא
/// היחיד שכולל את סדר הדורות); אחרת רק תתי-התיקיות שהשתנו.
function linksUpdateTargets(root, kids) {
    if (root.hash && itemStatus(root) === 'update') return [root];
    const targets = kids.filter(k => k.hash && itemStatus(k) === 'update');
    const dorot = dorotEntry();
    if (dorot && fileStatus(dorot) === 'update') targets.push(dorot);   // קובץ בודד — בלי zip
    return targets;
}

function startUpdateLinks(targets, btn) {
    return withOperation('links', () => runUpdateLinks(targets, btn));
}

async function runUpdateLinks(targets, btn) {
    if (typeof Otzaria === 'undefined') {
        showError('התוסף פועל רק בתוך אוצריא.');
        return;
    }
    const destFolder = await resolveDestFolder('בחר תיקייה לעדכון קבצי הקישורים');
    if (!destFolder) return;

    btn.disabled = true;
    btn.textContent = '...';
    dlDone = 0;
    dlTotal = targets.length;
    
    let succeeded = 0, cancelled = false;
    const failed = [];
    for (let i = 0; i < targets.length; i++) {
        if (isCancelled()) { cancelled = true; break; }
        showProgress(`מעדכן ${i + 1}/${targets.length}: ${targets[i].name}`,
                     Math.round(i / targets.length * 100));
        const t = targets[i];
        const r = t.file ? await downloadDorotFile(t, destFolder)
                         : await downloadItemRecursive(t, destFolder);
        succeeded += r.succeeded;
        failed.push(...r.failed);
        if (r.cancelled) { cancelled = true; break; }
    }

    if (cancelled) {
        updateProgress(null, 'נעצר');
        showError('העדכון נעצר');
    } else if (failed.length) {
        showError(`העדכון נכשל — ${failed.length} פריטים`);
        showFailedPanel(failed);
    } else {
        updateProgress(100, 'הושלם');
        await reconcileAncestors(targets[0]);
        showSuccess(`קבצי הקישורים עודכנו. ${LINKS_IMPORT_HINT}`, 20000);
    }

    btn.disabled = false;
    btn.textContent = 'עדכן';
    setTimeout(hideProgress, 1500);
    refreshTree();
}

function makeLinksRow(node, label, strong) {
    const row = document.createElement('div');
    row.className = 'tree-row';

    const status = node.hash ? itemStatus(node) : 'none';
    if (status !== 'none') {
        const ok = status === 'ok';
        const icon = makeSvgIcon(ok ? MI_CHECK_CIRCLE : MI_SYNC, ok ? '#22c55e' : '#f59e0b');
        icon.title = ok ? 'מעודכן' : 'יש עדכון זמין';
        row.appendChild(icon);
    }

    const name = document.createElement('span');
    name.className = 'node-name';
    name.style.fontWeight = strong ? '700' : '400';
    name.textContent = label;
    row.appendChild(name);

    if (node.size) {
        const size = document.createElement('span');
        size.className = 'node-size';
        size.textContent = node.size;
        row.appendChild(size);
    }

    const btn = document.createElement('button');
    btn.className = 'dl-btn';
    btn.textContent = 'הורד';
    btn.onclick = () => startDownload(node, btn);
    row.appendChild(btn);
    return row;
}

/// שורה להורדת קובץ סדר הדורות לבדו — קובץ בודד שאין לו zip משלו.
function makeDorotRow(root) {
    const row = document.createElement('div');
    row.className = 'tree-row';

    const entry = dorotEntry();
    const status = fileStatus(entry);
    if (status !== 'none') {
        const ok = status === 'ok';
        const icon = makeSvgIcon(ok ? MI_CHECK_CIRCLE : MI_SYNC, ok ? '#22c55e' : '#f59e0b');
        icon.title = ok ? 'מעודכן' : 'יש עדכון זמין';
        row.appendChild(icon);
    }

    const name = document.createElement('span');
    name.className = 'node-name';
    name.textContent = 'סדר הדורות בלבד';
    row.appendChild(name);

    if (entry && entry.size) {
        const size = document.createElement('span');
        size.className = 'node-size';
        size.textContent = entry.size;
        row.appendChild(size);
    }

    const btn = document.createElement('button');
    btn.className = 'dl-btn';
    btn.textContent = 'הורד';
    btn.onclick = () => startDownloadDorot(btn);
    row.appendChild(btn);
    return row;
}

/// מוריד את דורות.csv ישירות מהענף הראשי (הוא יושב בתוך תיקיית האוסף במאגר ואין לו
/// zip), ורושם את ה-hash שלו. מחזיר בפורמט של downloadItemRecursive.
async function downloadDorotFile(entry, destFolder) {
    if (isCancelled()) return { succeeded: 0, failed: [], cancelled: true };
    // cache-buster: ה-CDN של raw מחזיק תשובה עד 5 דקות, וה-hash שנרשם הוא של הגרסה החדשה
    const url = `https://raw.githubusercontent.com/${GITHUB_REPO}/main/` +
                encodeURI(`ספרים/${LINKS_PATH}/${DOROT_FILE}`) + `?t=${Date.now()}`;
    setActivity(true);
    const res = await currentEngine().downloadFile(url, `${destFolder}/${LINKS_PATH}/${DOROT_FILE}`);
    setActivity(false);
    if (res.success) {
        await saveFileHash(entry);
        return { succeeded: 1, failed: [] };
    }
    if (res.cancelled) return { succeeded: 0, failed: [], cancelled: true };
    return { succeeded: 0, failed: [{ name: 'סדר הדורות', msg: res.message, url }] };
}

function startDownloadDorot(btn) {
    return withOperation('dorot', () => runDownloadDorot(btn));
}

async function runDownloadDorot(btn) {
    if (typeof Otzaria === 'undefined') {
        showError('התוסף פועל רק בתוך אוצריא.');
        return;
    }
    const destFolder = await resolveDestFolder('בחר תיקייה להורדת סדר הדורות');
    if (!destFolder) return;

    const entry = dorotEntry();
    btn.disabled = true;
    btn.textContent = '...';
    dlDone = 0;
    dlTotal = 0;
        showProgress('סדר הדורות', 0);
    try {
        const r = await downloadDorotFile(entry, destFolder);
        if (r.succeeded) {
            // אם כל מה שבשורש מעודכן עכשיו — גם "הכל" מסומן מעודכן
            if (entry) await reconcileAncestors(entry);
            updateProgress(100, 'הושלם');
            showSuccess(`סדר הדורות הורד. ${LINKS_IMPORT_HINT}`, 20000);
        } else if (r.cancelled) {
            updateProgress(null, 'נעצר');
            showError('ההורדה נעצרה');
        } else {
            showError(`ההורדה נכשלה: ${r.failed[0]?.msg || 'שגיאה'}`);
            showFailedPanel(r.failed);
        }
    } catch (e) {
        setActivity(false);
        showError('שגיאה: ' + e.message);
    } finally {
        btn.disabled = false;
        btn.textContent = 'הורד';
        setTimeout(hideProgress, 1200);
        refreshTree();
    }
}

// ─── חיפוש ─────────────────────────────────────────────────────────

let searchTimer = null;

function initSearch() {
    const input = document.getElementById('search-input');
    const clear = document.getElementById('search-clear');
    if (!input) return;

    // הקלדות סמוכות מאוחדות; רק השאילתה האחרונה מוצגת.
    input.addEventListener('input', () => {
        const q = input.value.trim();
        clear.style.display = q ? 'block' : 'none';
        clearTimeout(searchTimer);
        if (window.syncRestoreState) window.syncRestoreState();
        if (!q) { renderTree(); return; }
        searchTimer = setTimeout(() => {
            if (input.value.trim() === q) renderSearchResults(q);
        }, 120);
    });

    clear.addEventListener('click', () => {
        clearTimeout(searchTimer);
        input.value = '';
        clear.style.display = 'none';
        renderTree();
        input.focus();
    });
}

const RESULTS_PAGE = 150;   // שורות לעמוד בתוצאות חיפוש
function renderSearchResults(query) {
    const q = query.trim().toLowerCase();
    const matches = searchRows.filter(r => r.hay.includes(q)).map(r => r.item);

    const container = document.getElementById('tree');
    container.innerHTML = '';

    if (!matches.length) {
        const empty = document.createElement('div');
        empty.className = 'empty';
        empty.textContent = 'לא נמצאו תוצאות עבור "' + query + '"';
        container.appendChild(empty);
        return;
    }

    // הצגה מדורגת: מציירים עמוד אחד, והשאר נטענים בלחיצה (בלי להסתיר תוצאות לצמיתות ובלי DOM של אלפי שורות).
    let shown = 0;
    const more = document.createElement('button');
    more.className = 'dl-btn';
    more.style.cssText = 'margin:10px auto;display:block;';
    const renderMore = () => {
    const frag = document.createDocumentFragment();
    matches.slice(shown, shown + RESULTS_PAGE).forEach(item => {
        const row = document.createElement('div');
        row.className = 'tree-row';
        row.style.paddingRight = '14px';

        const name = document.createElement('span');
        name.className = 'node-name';
        name.textContent = item.name;
        row.appendChild(name);

        if (item.parent) {
            const path = document.createElement('span');
            path.className = 'search-path';
            path.textContent = item.parent;
            row.appendChild(path);
        }

        if (item.size) {
            const size = document.createElement('span');
            size.className = 'node-size';
            size.textContent = item.size;
            row.appendChild(size);
        }

        const btn = document.createElement('button');
        btn.className = 'dl-btn';
        btn.textContent = 'הורד';
        btn.onclick = () => startDownload(item, btn);
        row.appendChild(btn);

        const wrapper = document.createElement('div');
        wrapper.className = 'tree-node';
        wrapper.appendChild(row);
        frag.appendChild(wrapper);
    });
    shown += RESULTS_PAGE;
    if (more.parentNode) more.remove();
    container.appendChild(frag);
    if (shown < matches.length) { more.textContent = `הצג עוד (${matches.length - shown})`; container.appendChild(more); }
    syncBusyUi();
    };
    more.onclick = renderMore;
    renderMore();
}

// ─── תיקיית ההורדה ────────────────────────────────────────────────

/// התיקייה שנבחרה בריצה הנוכחית, ומשמשת לכל ההורדות שאחריה.
///
/// **מדוע רק לריצה הנוכחית:** אוצריא מתירה כתיבה, חילוץ ומחיקה בדיסק אך ורק
/// בתוך תיקייה שהמשתמש בחר דרך `ui.pickFolder`, והרשימה הזו מתאפסת בכל טעינה
/// מחדש של התוסף. נתיב ששוחזר מהאחסון אינו מאושר, וההורדה אליו הייתה נדחית.
/// לכן בכל הפעלה נדרשת בחירה אחת — ומשם ואילך אין יותר דיאלוגים.
let destFolderMemo = null;

/// התיקייה מההפעלה הקודמת. לתצוגה בלבד: היא מוצגת למשתמש כדי שידע לאן בחר
/// בפעם הקודמת, ואינה משמשת לכתיבה.
let lastFolderHint = null;

async function loadDestFolder() {
    try {
        const res = await Otzaria.call('storage.get', { key: 'download_folder' });
        const p = res?.data;
        lastFolderHint = (typeof p === 'string' && p) ? p : null;
    } catch { lastFolderHint = null; }
    renderFolderBar();
}

async function persistDestFolder(path) {
    destFolderMemo = path || null;
    lastFolderHint = path || lastFolderHint;
    try {
        await Otzaria.call('storage.set', { key: 'download_folder', value: path || '' });
    } catch { /* לתצוגה בלבד — כשל כאן אינו משפיע על ההורדה */ }
    renderFolderBar();
}

/// מחזירה את תיקיית היעד להורדה, או `null` אם המשתמש ביטל.
///
/// [force] — לפתוח את בורר התיקיות גם כשכבר נבחרה תיקייה (כפתור "שנה").
async function resolveDestFolder(title, { force = false } = {}) {
    if (destFolderMemo && !force) {
        await migrateRenamedFoldersOnDisk(destFolderMemo);
        return destFolderMemo;
    }

    // הצגת התיקייה הקודמת בכותרת הדיאלוג — אין API להעביר תיקייה התחלתית
    // לבורר, ולכן זו הדרך היחידה לכוון את המשתמש חזרה לאותו מקום.
    const full = lastFolderHint && !force
        ? `${title} (בפעם הקודמת: ${lastFolderHint})`
        : title;

    let folderRes;
    try {
        folderRes = await Otzaria.call('ui.pickFolder', { title: full });
    } catch {
        showError('בחירת תיקייה אינה נתמכת בגרסה זו של אוצריא');
        return null;
    }
    // כשל עם קוד שגיאה (למשל permission_denied) מוצג למשתמש — אחרת הכפתור
    // "לא עושה כלום" בלי שום רמז למה. ביטול משתמש (אין error) נשאר שקט.
    if (folderRes?.error) {
        showError(describeFolderError(folderRes.error));
        return null;
    }
    if (!folderRes?.success || !folderRes?.data?.path) return null;

    await persistDestFolder(folderRes.data.path);
    // מצב ההתקנה שייך ליעד: מעבר A->B ריקה אינו מדלג על ספרים, וחזרה ל-A משתמשת במצב שלה.
    useDest(folderRes.data.path);
    refreshTree();
    await migrateRenamedFoldersOnDisk(folderRes.data.path);
    return folderRes.data.path;
}

/// מציגה את התיקייה הזכורה ולצידה כפתור להחלפתה. בלי זה המשתמש לא יודע
/// לאן ההורדה הולכת, שכן שוב לא נפתח בורר תיקיות.
function renderFolderBar() {
    const bar = document.getElementById('folder-bar');
    if (!bar) return;
    if (!destFolderMemo) { bar.style.display = 'none'; return; }

    bar.style.display = 'flex';
    bar.innerHTML = '';

    const label = document.createElement('span');
    label.textContent = 'תיקיית ההורדה:';
    label.style.cssText = 'opacity:0.6;flex-shrink:0;';
    bar.appendChild(label);

    const path = document.createElement('span');
    path.textContent = destFolderMemo;
    path.title = destFolderMemo;
    path.style.cssText =
        'direction:ltr;text-align:left;overflow:hidden;text-overflow:ellipsis;' +
        'white-space:nowrap;flex:1;min-width:0;font-weight:600;';
    bar.appendChild(path);

    const change = document.createElement('button');
    change.textContent = 'שנה';
    change.style.cssText =
        'background:none;border:1px solid var(--outline);border-radius:20px;' +
        'padding:3px 12px;color:var(--primary);font-weight:600;cursor:pointer;' +
        'font-family:inherit;font-size:0.8rem;flex-shrink:0;';
    change.onclick = () => {
        if (coordinator.busy) { showError('אי אפשר להחליף תיקייה בזמן פעולה. המתן לסיומה או עצור אותה.'); return; }
        resolveDestFolder('בחר תיקייה להורדת ספרים', { force: true });
    };
    bar.appendChild(change);
}

// ─── הורדה ─────────────────────────────────────────────────────────

function requestCancel() {
    const job = coordinator.active;
    if (!job || job.cancelled) return;
    job.cancel();   // קוטע גם המתנה בין ניסיונות ומונע תזמון עבודות חדשות
    const stopBtn = document.querySelector('.progress-stop-btn');
    if (stopBtn) stopBtn.disabled = true;
    updateProgress(null, 'עוצר לאחר סיום הפריט הנוכחי...');
}

// מסמן אנימציית "עדיין עובד" על הפס — בזמן הורדה/חילוץ של קובץ בודד אין אחוז אמיתי
// (אין API לכך ב-network.download), אז לפחות מוצג שמשהו קורה במקום פס קפוא
function setActivity(active) {
    const fill = document.querySelector('.progress-fill');
    if (fill) fill.classList.toggle('active', active);
}

/// נועלת פעולה (סינכרונית, לפני ה-await הראשון). null = פעולה אחרת פעילה.
function beginOperation(label) {
    const job = coordinator.tryAcquire(label);
    if (!job) {
        showError('פעולה אחרת מתבצעת כרגע (הורדה או עדכון). המתן לסיומה או עצור אותה.');
        return null;
    }
    syncBusyUi();
    return job;
}

function endOperation(job) {
    coordinator.release(job);
    syncBusyUi();
}

/// מריצה [fn] תחת המנעול המשותף; משחררת תמיד (גם בכשל).
async function withOperation(label, fn) {
    const job = beginOperation(label);
    if (!job) return;
    try { return await fn(job); }
    finally { endOperation(job); }
}

/// כפתורי ההורדה מנוטרלים בזמן פעולה (גם כפתורים שנוצרו מחדש בעקבות רינדור).
function syncBusyUi() {
    const busy = coordinator.busy;
    if (typeof window.syncRestoreState === 'function') window.syncRestoreState();
    document.querySelectorAll('#view-txt .dl-btn, #full-library-btn, #update-changes-btn')
        .forEach(b => { b.disabled = busy; });
}

/// מנוע הורדה/חילוץ של הפעולה הפעילה: מדיניות retry לפי סוג כשל, ארכיון אחד לכל הניסיונות, ו-fallback לילדים רק כשמוצדק.
const zipCache = Core.createZipCache({
    load: async () => (typeof Otzaria !== 'undefined' ? (await Otzaria.call('storage.get', { key: 'zip_cache' }))?.data : null),
    save: async (v) => { if (typeof Otzaria !== 'undefined') await Otzaria.call('storage.set', { key: 'zip_cache', value: v }); },
    del: (path) => Otzaria.call('fs.deleteFile', { path }),
});

function currentEngine() {
    const job = coordinator.active;
    return Core.createEngine({
        job,
        cache: zipCache,
        call: (m, p) => Otzaria.call(m, p),
        children: n => manifestIndex.childrenOf(n.path),
        hasIgnoredInside, isIgnored,
        hadHash: n => !!storedHashFor(n),   // האוסף כבר ירד בעבר: יש מה לנקות אחרי העדכון
        counter: () => (dlTotal > 0 ? ` [${dlDone + 1}/${dlTotal}]` : ''),
        progress: text => updateProgress(null, text),
        activity: setActivity,
        onInstalled: async (node, destFolder, hadHash) => {
            await cleanupRemovedFiles(node, destFolder, hadHash).catch(() => {});
            dlDone++;
            await saveHash(node.path, node.hash);
            // ה-zip של "הכל" כולל גם את דורות.csv, ולכן הוא עצמו מעודכן עכשיו
            if (node.path === LINKS_PATH) await saveFileHash(dorotEntry());
        },
        // אב שהורדתו נכשלה והילדים ירדו: לא מסמנים את האב כמעודכן — אין הוכחה שהילדים מכסים את כל תוכנו.
    });
}

function downloadItemRecursive(node, destFolder) {
    return currentEngine().downloadItemRecursive(node, destFolder);
}

// הורדת פריט בודד
function startDownload(node, btn) {
    return withOperation('download', () => runDownload(node, btn));
}

async function runDownload(node, btn) {
    if (typeof Otzaria === 'undefined') {
        showError('התוסף פועל רק בתוך אוצריא.');
        return;
    }

    const destFolder = await resolveDestFolder(`בחר תיקייה להורדת "${node.name}"`);
    if (!destFolder) return;
    await retryPendingRemovals(destFolder).catch(() => {});

    btn.disabled = true;
    btn.textContent = '...';
    dlDone = 0;
    dlTotal = 1;
        showProgress(node.name, 0);

    try {
        const { succeeded, failed, cancelled } = await downloadItemRecursive(node, destFolder);
        if (cancelled) {
            updateProgress(null, 'נעצר');
            showError(succeeded > 0 ? `ההורדה נעצרה — ${succeeded} פריטים כבר הורדו` : 'ההורדה נעצרה');
        } else {
            updateProgress(100, 'הושלם');
            if (!failed.length) {
                await reconcileAncestors(node);
                if (isLinksItem(node)) showSuccess(`"${node.name}" הורד. ${LINKS_IMPORT_HINT}`, 20000);
                else showSuccess(`"${node.name}" הורד וחולץ בהצלחה`);
            } else if (succeeded > 0) {
                showError(`חלק הורד (${succeeded} פריטים). נכשלו: ${failed.map(f => f.name).join(', ')}`);
            } else {
                showError(`ההורדה נכשלה: ${failed[0]?.msg || 'שגיאה'}`);
                showFailedPanel(failed);
            }
        }
    } catch (e) {
        showError('שגיאה: ' + e.message);
    } finally {
        resetBtn(btn);
        setTimeout(hideProgress, 1200);
        refreshTree();
    }
}

function resetBtn(btn) {
    btn.disabled = false;
    btn.textContent = 'הורד';
}

// ─── כפתורי המאגר המלא / עדכון שינויים ────────────────────────────

function renderFullLibraryBtn() {
    const btn = document.getElementById('full-library-btn');
    if (!btn) return;
    // v3.3.2: לפני "הורד הכל" מוצג חלון שממליץ על המסד (dbview.js). בלי dbview.js — ממשיך ישר.
    btn.onclick = () => {
        if (typeof confirmFullDownload === 'function') confirmFullDownload(() => startDownloadAll(btn));
        else startDownloadAll(btn);
    };
    btn.style.display = 'inline-flex';
}

function startDownloadAll(btn) {
    return withOperation('all', () => runDownloadAll(btn));
}

async function runDownloadAll(btn) {
    if (typeof Otzaria === 'undefined') {
        showError('הורדת המאגר המלא זמינה רק באוצריא');
        return;
    }

    // היעד נבחר לפני חישוב התוכנית: מצב ההתקנה שייך ליעד, ואין להניח שמה שהורד לתיקייה אחרת קיים כאן.
    const destFolder = await resolveDestFolder('בחר תיקייה להורדת המאגר המלא');
    if (!destFolder) return;
    await retryPendingRemovals(destFolder).catch(() => {});

    const rootItems = booksOnly(currentManifest).filter(item => item.depth === 0);
    if (!rootItems.length) return;

    // דלג על מה שכבר מעודכן
    const pending = rootItems.flatMap(n => {
        const status = itemStatus(n);
        if (status === 'ok') return [];
        return status === 'none' ? [n] : updateTargets(n);
    });

    if (!pending.length) {
        showSuccess('כל הפריטים כבר מעודכנים!');
        return;
    }

    btn.disabled = true;
    btn.textContent = '...';
    dlDone = 0;
    dlTotal = pending.length;
    
    let totalSucceeded = 0;
    const allFailed = [];
    let wasCancelled = false;

    for (let i = 0; i < pending.length; i++) {
        if (isCancelled()) { wasCancelled = true; break; }
        const node = pending[i];
        showProgress(`מוריד ${i + 1}/${pending.length}: ${node.name}`, Math.round(i / pending.length * 100));

        const { succeeded, failed, cancelled } = await downloadItemRecursive(node, destFolder);
        totalSucceeded += succeeded;
        allFailed.push(...failed);
        if (cancelled) { wasCancelled = true; break; }
    }

    if (wasCancelled) {
        updateProgress(null, 'נעצר');
        showError(`ההורדה נעצרה — ${totalSucceeded} פריטים הספיקו להירד`);
    } else {
        updateProgress(100, 'הושלם');
        if (!allFailed.length) {
            showSuccess(`המאגר המלא הורד בהצלחה — ${totalSucceeded} פריטים`);
        } else {
            showError(totalSucceeded > 0
                ? `${totalSucceeded} פריטים הורדו. נכשלו ${allFailed.length} (ראה רשימה למטה)`
                : `ההורדה נכשלה — ${allFailed.length} פריטים`);
            showFailedPanel(allFailed);
        }
    }

    btn.disabled = false;
    btn.textContent = 'הורד הכל';
    setTimeout(hideProgress, 1500);
    refreshTree();
}

function startDownloadUpdates(btn) {
    return withOperation('updates', () => runDownloadUpdates(btn));
}

async function runDownloadUpdates(btn) {
    if (typeof Otzaria === 'undefined') {
        showError('עדכון שינויים זמין רק באוצריא');
        return;
    }

    const destFolder = await resolveDestFolder('בחר תיקייה לעדכון הספרים');
    if (!destFolder) return;
    await retryPendingRemovals(destFolder).catch(() => {});

    // רק פריטים שהורדו כבר (ביעד הזה) אבל ה-hash השתנה
    const toUpdate = booksOnly(currentManifest)
        .filter(item => item.depth === 0 && item.hash && itemStatus(item) === 'update')
        .flatMap(updateTargets);

    if (!toUpdate.length) {
        showSuccess('אין עדכונים להורדה');
        return;
    }

    btn.disabled = true;
    btn.textContent = '...';
    dlDone = 0;
    dlTotal = toUpdate.length;
    
    let totalSucceeded = 0;
    const allFailed = [];
    let wasCancelled = false;

    for (let i = 0; i < toUpdate.length; i++) {
        if (isCancelled()) { wasCancelled = true; break; }
        const node = toUpdate[i];
        showProgress(`מעדכן ${i + 1}/${toUpdate.length}: ${node.name}`, Math.round(i / toUpdate.length * 100));

        const { succeeded, failed, cancelled } = await downloadItemRecursive(node, destFolder);
        totalSucceeded += succeeded;
        allFailed.push(...failed);
        if (cancelled) { wasCancelled = true; break; }
    }

    if (wasCancelled) {
        updateProgress(null, 'נעצר');
        showError(`העדכון נעצר — ${totalSucceeded} פריטים הספיקו להתעדכן`);
    } else {
        updateProgress(100, 'הושלם');
        if (!allFailed.length) {
            showSuccess(`${toUpdate.length} קטגוריות עודכנו בהצלחה`);
        } else {
            showError(totalSucceeded > 0
                ? `${totalSucceeded} פריטים עודכנו. נכשלו ${allFailed.length}`
                : `העדכון נכשל — ${allFailed.length} פריטים`);
            showFailedPanel(allFailed);
        }
    }

    btn.disabled = false;
    btn.textContent = 'עדכן שינויים';
    setTimeout(hideProgress, 1500);
    refreshTree();
}

// ─── UI: progress ──────────────────────────────────────────────────

function showProgress(name, pct) {
    const el = document.getElementById('progress-bar');
    if (!el) return;
    el.style.display = 'block';
    el.querySelector('.progress-name').textContent  = name;
    el.querySelector('.progress-fill').style.width  = pct + '%';
    el.querySelector('.progress-fill').classList.remove('active');
    el.querySelector('.progress-label').textContent = pct + '%';
    const stopBtn = el.querySelector('.progress-stop-btn');
    if (stopBtn) { stopBtn.style.display = 'inline-flex'; stopBtn.disabled = false; }
}

function updateProgress(pct, label) {
    const el = document.getElementById('progress-bar');
    if (!el) return;
    if (pct !== null) el.querySelector('.progress-fill').style.width = pct + '%';
    el.querySelector('.progress-label').textContent = label || (pct + '%');
}

function hideProgress() {
    const el = document.getElementById('progress-bar');
    if (!el) return;
    el.style.display = 'none';
    el.querySelector('.progress-fill').classList.remove('active');
    const stopBtn = el.querySelector('.progress-stop-btn');
    if (stopBtn) { stopBtn.style.display = 'none'; stopBtn.disabled = false; }
}

let successTimer = null;
function showSuccess(msg, ms = 7000) {
    const el = document.getElementById('success-msg');
    if (!el) return;
    el.textContent = '✓ ' + msg + removedNote();
    el.style.display = 'block';
    clearTimeout(successTimer);
    successTimer = setTimeout(() => { el.style.display = 'none'; }, ms);
}

function showFailedPanel(failed) {
    const el = document.getElementById('failed-panel');
    if (!el) return;
    el.innerHTML = '';
    failed.forEach(f => {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:flex-start;gap:8px;padding:8px 0;border-bottom:1px solid rgba(0,0,0,.07);';

        const info = document.createElement('div');
        info.style.flex = '1';

        const name = document.createElement('div');
        name.style.cssText = 'font-size:0.85rem;font-weight:600;';
        name.textContent = f.name;
        info.appendChild(name);

        if (f.msg) {
            const err = document.createElement('div');
            err.style.cssText = 'font-size:0.72rem;opacity:0.5;margin-top:2px;direction:ltr;text-align:right;';
            err.textContent = f.msg;
            info.appendChild(err);
        }

        row.appendChild(info);

        if (f.url) {
            const btn = document.createElement('button');
            btn.textContent = 'הורד ידנית';
            btn.style.cssText = 'background:none;border:1px solid var(--outline);border-radius:12px;padding:3px 10px;color:var(--primary);font-weight:600;white-space:nowrap;font-size:0.82rem;flex-shrink:0;margin-top:2px;cursor:pointer;font-family:inherit;';
            btn.onclick = () => showFallback(f.url, f.name);
            row.appendChild(btn);
        }

        el.appendChild(row);
    });
    el.parentElement.style.display = 'block';
}

function showFallback(url, name) {
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).catch(() => {});
    const el = document.getElementById('copy-toast');
    if (!el) return;
    el.querySelector('.copy-name').textContent = name;
    el.querySelector('.copy-url').textContent  = url;
    el.style.display = 'block';
    setTimeout(() => { el.style.display = 'none'; }, 10000);
}

// ─── UI: loading / error ───────────────────────────────────────────

function hideLoading() {
    const el = document.getElementById('loading');
    if (el) el.style.display = 'none';
}

/// מציגה שגיאה, ולצידה כפתור "נסה שוב" כשהתקלה ניתנת לריענון.
///
/// עד כה תקלת רשת חייבה סגירה והפעלה מחדש של אוצריא כדי לנסות שוב, כי
/// [boot] נחסם ע"י הדגל `booted` שלא התאפס אף פעם.
function showError(msg, { retry = false } = {}) {
    const el = document.getElementById('error-msg');
    if (!el) return;
    el.textContent = '';
    el.style.display = 'block';

    const text = document.createElement('span');
    text.textContent = 'שגיאה: ' + msg;
    el.appendChild(text);

    if (!retry) return;

    const btn = document.createElement('button');
    btn.textContent = 'נסה שוב';
    btn.style.cssText =
        'margin-inline-start:10px;padding:3px 12px;border-radius:99px;cursor:pointer;' +
        'font:inherit;font-size:0.8rem;border:1px solid currentColor;' +
        'background:transparent;color:inherit;';
    btn.onclick = () => reloadBooksList(btn);
    el.appendChild(btn);
}

/// טוענת מחדש את רשימת הספרים בלי לסגור את אוצריא.
///
/// מאפסת את מצב האתחול ומריצה את [boot] שוב. הסטטוס השמור (`cachedHashes`)
/// נטען מחדש מהאחסון, ולכן אין אובדן מידע.
async function reloadBooksList(btn) {
    if (btn) { btn.disabled = true; btn.textContent = 'טוען...'; }
    const err = document.getElementById('error-msg');
    if (err) err.style.display = 'none';
    const loading = document.getElementById('loading');
    if (loading) loading.style.display = 'block';

    const tree = document.getElementById('tree');
    if (tree && loading && !tree.contains(loading)) tree.innerHTML = '';

    expandedPaths = new Set();
    filterNewOnly = false;
    removalsPromise = null;
    txtState = 'idle';
    await ensureTxtInitialized();
}

// ─── ערכת נושא ─────────────────────────────────────────────────────

function applyTheme(theme) {
    if (!theme?.colorScheme) return;
    const cs = theme.colorScheme, r = document.documentElement.style;
    if (cs.primary)    r.setProperty('--primary',           cs.primary);
    if (cs.onPrimary)  r.setProperty('--on-primary',        cs.onPrimary);
    if (cs.surface)    r.setProperty('--surface',           cs.surface);
    if (cs.onSurface)  r.setProperty('--on-surface',        cs.onSurface);
    if (cs.surfaceContainerHighest || cs.surfaceContainer)
                       r.setProperty('--surface-container', cs.surfaceContainerHighest || cs.surfaceContainer);
    if (cs.outline)    r.setProperty('--outline',           cs.outline);
    // רקע פס הכותרת — surfaceContainerHigh, כמו הסרגל העליון של מסכי הספרים
    if (cs.surfaceContainerHigh)
                       r.setProperty('--topbar',            cs.surfaceContainerHigh);
    if (cs.onSurfaceVariant)
                       r.setProperty('--on-surface-variant', cs.onSurfaceVariant);
    if (theme.typography) {
        const t = theme.typography;
        // הפונט קבוע (כמו בתוסף 'מעצב חוברות'): לא נדרס ע"י הפונט של ערכת הנושא
        if (t.fontSize)   r.setProperty('--font-size',   t.fontSize + 'px');
        if (t.lineHeight) r.setProperty('--line-height', t.lineHeight);
    }
}
