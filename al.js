// ==========================================
// 1. الإعدادات العامة وطبقات الحماية (أوفلاين + طوابير + JSON)
// ==========================================
const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbxjO_kVK2zCchn4OypC9NksIqE1QuwiuXRiEYVT2mSNfdpRhrKzuIo4ffM209mUHk9A/exec"; //[cite: 1]
const PASSWORDS = { admin: "Ammar@444", assistant: "AL_HOUDA" }; //[cite: 1]
const PENDING_QUEUE_KEY = "smart_system_pending_queue_v1"; //[cite: 1]
const PENDING_MIRROR_KEY = "smart_system_pending_mirror_v1"; //[cite: 1]
const STUDENTS_CACHE_KEY = "smart_system_students_cache_v1"; //[cite: 1]
const STUDENTS_MIRROR_KEY = "smart_system_students_mirror_v1"; //[cite: 1]
const BACKUPS_STORAGE_KEY = "smart_system_backups_v1"; //[cite: 1]
const WA_TEMPLATES_KEY = "smart_system_wa_templates_v1"; //[cite: 1]
const WA_OUTBOX_KEY = "smart_system_wa_outbox_v1"; //[cite: 1]
const SHEET_ATTENDANCE_CACHE_KEY = "smart_system_sheet_attendance_v1"; //[cite: 1]
const MOBILE_ATTENDANCE_LOG_KEY = "smart_system_mobile_attendance_v1"; //[cite: 1]
const MAX_BACKUPS_COUNT = 8; //[cite: 1]
const DUPLICATE_SCAN_WINDOW_MS = 10000; // رفض تكرار نفس الكود خلال 10 ثوانٍ[cite: 1]
let html5QrCode = null; //[cite: 1]
let currentScanType = ""; //[cite: 1]
let currentRole = ""; //[cite: 1]
let isContinuousScan = false; //[cite: 1]
let lastScannedCode = ""; //[cite: 1]
let lastScanTimestamp = 0; //[cite: 1]
let isFlushingQueue = false; //[cite: 1]
// حالة الحضور وتأكيد الحضور[cite: 1]
let attendanceTabMode = "normal"; // 'normal' | 'repeated'[cite: 1]
let attendanceConfirmed = false; //[cite: 1]
let firstSessionPresentIds = new Set(); //[cite: 1]
let repeatedPresentIds = new Set(); //[cite: 1]
// حالة تأكيد الحسم والمكافأة بعد الضغط على "تم"[cite: 1]
let activeDeductionData = null; //[cite: 1]
let activeRewardMarks = null; //[cite: 1]
// كاش الطلاب المحلي المتزامن مع التخزين والنسخ الاحتياطية[cite: 1]
const sessionStudentsCache = loadPersistedStudentsCache(); //[cite: 1]
function createEmptySabr() {
    return {
        sabr1: "", sabr2: "", sabr3: "", sabr4: "", sabr5: "",
        sabr6: "", sabr7: "", sabr8: "", sabr9: "", sabr10: ""
    }; //[cite: 1]
}
function normalizePreferredPhoneChoice(val) {
    return val === "mother" ? "mother" : "father";
}
function normalizeStudentRecord(id, raw = {}) {
    const sabr = createEmptySabr(); //[cite: 1]
    if (raw.sabr && typeof raw.sabr === "object") { //[cite: 1]
        for (let i = 1; i <= 10; i++) { //[cite: 1]
            const key = `sabr${i}`; //[cite: 1]
            if (raw.sabr[key] !== undefined && raw.sabr[key] !== null) { //[cite: 1]
                sabr[key] = raw.sabr[key]; //[cite: 1]
            }
        }
    }
    return {
        id: String(id).trim(), //[cite: 1]
        number: raw.number ?? "", //[cite: 1]
        name: raw.name ?? "", //[cite: 1]
        circle: raw.circle ?? "", //[cite: 1]
        circleCat: raw.circleCat ?? "", //[cite: 1]
        quranDay: raw.quranDay ?? "", //[cite: 1]
        groupNum: raw.groupNum ?? "", //[cite: 1]
        grade: raw.grade ?? "", //[cite: 1]
        fatherPhone: raw.fatherPhone ?? "", //[cite: 1]
        motherPhone: raw.motherPhone ?? "", //[cite: 1]
        preferredPhone: normalizePreferredPhoneChoice(raw.preferredPhone),
        notes: raw.notes ?? "", //[cite: 1]
        points: Number(raw.points || 0), //[cite: 1]
        sabr //[cite: 1]
    };
}
function parseStudentsObject(rawObj) {
    const normalized = {}; //[cite: 1]
    if (rawObj && typeof rawObj === "object") { //[cite: 1]
        Object.keys(rawObj).forEach(id => { //[cite: 1]
            if (String(id).trim()) { //[cite: 1]
                normalized[String(id).trim()] = normalizeStudentRecord(id, rawObj[id]); //[cite: 1]
            }
        });
    }
    return normalized; //[cite: 1]
}
function loadPersistedStudentsCache() {
    try {
        const primaryRaw = localStorage.getItem(STUDENTS_CACHE_KEY); //[cite: 1]
        if (primaryRaw) { //[cite: 1]
            const parsed = JSON.parse(primaryRaw); //[cite: 1]
            const normalized = parseStudentsObject(parsed); //[cite: 1]
            if (Object.keys(normalized).length > 0) return normalized; //[cite: 1]
        }
    } catch (_) {}
    try {
        const mirrorRaw = localStorage.getItem(STUDENTS_MIRROR_KEY); //[cite: 1]
        if (mirrorRaw) { //[cite: 1]
            const parsedMirror = JSON.parse(mirrorRaw); //[cite: 1]
            return parseStudentsObject(parsedMirror); //[cite: 1]
        }
    } catch (_) {}
    return {}; //[cite: 1]
}
function persistStudentsCache() {
    try {
        const serialized = JSON.stringify(sessionStudentsCache); //[cite: 1]
        localStorage.setItem(STUDENTS_CACHE_KEY, serialized); //[cite: 1]
        localStorage.setItem(STUDENTS_MIRROR_KEY, serialized); //[cite: 1]
        updateTopStatusBar(); //[cite: 1]
    } catch (err) {
        console.error("تعذر حفظ كاش الطلاب محلياً:", err); //[cite: 1]
    }
}
function cacheStudent(studentId, studentRecord) {
    const cleanId = String(studentId || "").trim(); //[cite: 1]
    if (!cleanId || !studentRecord) return; //[cite: 1]
    sessionStudentsCache[cleanId] = normalizeStudentRecord(cleanId, studentRecord); //[cite: 1]
    persistStudentsCache(); //[cite: 1]
}
function removeCachedStudent(studentId) {
    const cleanId = String(studentId || "").trim(); //[cite: 1]
    if (!cleanId) return; //[cite: 1]
    delete sessionStudentsCache[cleanId]; //[cite: 1]
    persistStudentsCache(); //[cite: 1]
}
async function requestPersistentStorage() {
    try {
        if (navigator.storage && navigator.storage.persist) { //[cite: 1]
            await navigator.storage.persist(); //[cite: 1]
        }
    } catch (err) {
        console.log("تنبيه التخزين الدائم:", err); //[cite: 1]
    }
}
function getStoredBackups() {
    try {
        const list = JSON.parse(localStorage.getItem(BACKUPS_STORAGE_KEY) || "[]"); //[cite: 1]
        return Array.isArray(list) ? list : []; //[cite: 1]
    } catch (_) {
        return []; //[cite: 1]
    }
}
function createLocalBackup(reason = "auto") {
    try {
        const backups = getStoredBackups(); //[cite: 1]
        const snapshot = {
            id: `bk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, //[cite: 1]
            createdAt: new Date().toISOString(), //[cite: 1]
            reason, //[cite: 1]
            queue: getPendingQueue(), //[cite: 1]
            students: { ...sessionStudentsCache } //[cite: 1]
        };
        const updated = [snapshot, ...backups].slice(0, MAX_BACKUPS_COUNT); //[cite: 1]
        localStorage.setItem(BACKUPS_STORAGE_KEY, JSON.stringify(updated)); //[cite: 1]
        return snapshot; //[cite: 1]
    } catch (err) {
        console.error("تعذر إنشاء نسخة احتياطية:", err); //[cite: 1]
        return null; //[cite: 1]
    }
}
function getPendingQueue() {
    try {
        const raw = localStorage.getItem(PENDING_QUEUE_KEY); //[cite: 1]
        if (raw !== null) { //[cite: 1]
            const parsed = JSON.parse(raw); //[cite: 1]
            if (Array.isArray(parsed)) return parsed; //[cite: 1]
        }
    } catch (_) {}
    try {
        const mirrorRaw = localStorage.getItem(PENDING_MIRROR_KEY); //[cite: 1]
        if (mirrorRaw !== null) { //[cite: 1]
            const parsedMirror = JSON.parse(mirrorRaw); //[cite: 1]
            if (Array.isArray(parsedMirror)) return parsedMirror; //[cite: 1]
        }
    } catch (_) {}
    return []; //[cite: 1]
}
function savePendingQueue(queue, makeBackup = false) {
    try {
        const safeQueue = Array.isArray(queue) ? queue : []; //[cite: 1]
        const serialized = JSON.stringify(safeQueue); //[cite: 1]
        localStorage.setItem(PENDING_QUEUE_KEY, serialized); //[cite: 1]
        localStorage.setItem(PENDING_MIRROR_KEY, serialized); //[cite: 1]
        if (makeBackup && safeQueue.length > 0) { //[cite: 1]
            createLocalBackup("queue_update"); //[cite: 1]
        }
        updateTopStatusBar(); //[cite: 1]
    } catch (err) {
        console.error("تعذر حفظ طابور الانتظار:", err); //[cite: 1]
    }
}
function autoHealLocalStorage() {
    try {
        const primaryExists = localStorage.getItem(PENDING_QUEUE_KEY) !== null; //[cite: 1]
        const mirrorRaw = localStorage.getItem(PENDING_MIRROR_KEY); //[cite: 1]
        if (!primaryExists && mirrorRaw) { //[cite: 1]
            const mirrorQueue = JSON.parse(mirrorRaw); //[cite: 1]
            if (Array.isArray(mirrorQueue) && mirrorQueue.length > 0) { //[cite: 1]
                localStorage.setItem(PENDING_QUEUE_KEY, JSON.stringify(mirrorQueue)); //[cite: 1]
            }
        }
        if (Object.keys(sessionStudentsCache).length === 0) { //[cite: 1]
            const backups = getStoredBackups(); //[cite: 1]
            const latestWithStudents = backups.find(b => b.students && Object.keys(b.students).length > 0); //[cite: 1]
            if (latestWithStudents) { //[cite: 1]
                Object.keys(latestWithStudents.students).forEach(id => { //[cite: 1]
                    sessionStudentsCache[id] = normalizeStudentRecord(id, latestWithStudents.students[id]); //[cite: 1]
                });
                persistStudentsCache(); //[cite: 1]
            }
        }
    } catch (err) {
        console.error("خطأ في الفحص التلقائي للتخزين:", err); //[cite: 1]
    }
}
function enqueuePendingOperation(action, payload) {
    const queue = getPendingQueue(); //[cite: 1]
    queue.push({
        id: `op_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, //[cite: 1]
        action, //[cite: 1]
        payload, //[cite: 1]
        createdAt: Date.now() //[cite: 1]
    });
    savePendingQueue(queue, true); //[cite: 1]
}
function updateTopStatusBar() {
    const qEl = document.getElementById("top-queue-count"); //[cite: 1]
    const sEl = document.getElementById("top-students-count"); //[cite: 1]
    const cEl = document.getElementById("top-conn-status"); //[cite: 1]
    const pillEl = document.getElementById("top-conn-pill"); //[cite: 1]
    const isOnline = Boolean(navigator.onLine); //[cite: 1]
    if (qEl) qEl.innerText = String(getPendingQueue().length); //[cite: 1]
    if (sEl) sEl.innerText = String(Object.keys(sessionStudentsCache).length); //[cite: 1]
    if (cEl) { //[cite: 1]
        if (isFlushingQueue) cEl.innerText = "مزامنة..."; //[cite: 1]
        else cEl.innerText = isOnline ? "متصل" : "أوفلاين"; //[cite: 1]
        cEl.style.color = isOnline ? "#10b981" : "#ef4444"; //[cite: 1]
    }
    if (pillEl) { //[cite: 1]
        pillEl.classList.toggle("is-online", isOnline); //[cite: 1]
        pillEl.classList.toggle("is-offline", !isOnline); //[cite: 1]
    }
}
async function flushPendingQueue() {
    if (isFlushingQueue) return; //[cite: 1]
    if (!isScriptConfigured() || !navigator.onLine) { //[cite: 1]
        updateTopStatusBar(); //[cite: 1]
        return; //[cite: 1]
    }
    autoHealLocalStorage(); //[cite: 1]
    const queue = getPendingQueue(); //[cite: 1]
    if (!queue.length) { //[cite: 1]
        updateTopStatusBar(); //[cite: 1]
        return; //[cite: 1]
    }
    createLocalBackup("before_sync"); //[cite: 1]
    isFlushingQueue = true; //[cite: 1]
    updateTopStatusBar(); //[cite: 1]
    try {
        const remaining = []; //[cite: 1]
        let syncedCount = 0; //[cite: 1]
        for (let i = 0; i < queue.length; i++) { //[cite: 1]
            const item = queue[i]; //[cite: 1]
            const res = await sendToSheet(item.action, item.payload, false); //[cite: 1]
            if (res && res.ok) { //[cite: 1]
                syncedCount++; //[cite: 1]
            } else {
                remaining.push(...queue.slice(i)); //[cite: 1]
                break; //[cite: 1]
            }
        }
        savePendingQueue(remaining, false); //[cite: 1]
        if (syncedCount > 0) { //[cite: 1]
            showToast(`تمت مزامنة ${syncedCount} عملية مع الملف بنجاح`, "success"); //[cite: 1]
        }
    } finally {
        isFlushingQueue = false; //[cite: 1]
        updateTopStatusBar(); //[cite: 1]
    }
}
// ==========================================
// دوال الاتصال مع Google Apps Script (أوفلاين أولاً)
// ==========================================
function isScriptConfigured() {
    return Boolean(
        APPS_SCRIPT_URL &&
        APPS_SCRIPT_URL.startsWith("https://script.google.com/macros/s/")
    ); //[cite: 1]
}
async function sendToSheet(action, payload, allowQueue = true) {
    if (!isScriptConfigured()) { //[cite: 1]
        if (allowQueue) enqueuePendingOperation(action, payload); //[cite: 1]
        return { ok: false, skipped: true }; //[cite: 1]
    }
    if (!navigator.onLine) { //[cite: 1]
        if (allowQueue) enqueuePendingOperation(action, payload); //[cite: 1]
        return { ok: false, offline: true }; //[cite: 1]
    }
    try {
        const response = await fetch(APPS_SCRIPT_URL, {
            method: "POST",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify({ action, payload })
        }); //[cite: 1]
        const text = await response.text(); //[cite: 1]
        try {
            const json = JSON.parse(text); //[cite: 1]
            const ok = json.status !== "error"; //[cite: 1]
            if (!ok && allowQueue) enqueuePendingOperation(action, payload); //[cite: 1]
            return {
                ok,
                data: json.data,
                message: json.message
            }; //[cite: 1]
        } catch (_) {
            return { ok: true }; //[cite: 1]
        }
    } catch (err) {
        console.error("خطأ في الاتصال مع Google Sheets:", err); //[cite: 1]
        if (allowQueue) enqueuePendingOperation(action, payload); //[cite: 1]
        return { ok: false, error: err }; //[cite: 1]
    }
}
async function fetchStudentFromSheet(studentId) {
    const cleanId = String(studentId || "").trim(); //[cite: 1]
    if (!cleanId) return null; //[cite: 1]
    if (sessionStudentsCache[cleanId]) return sessionStudentsCache[cleanId]; //[cite: 1]
    if (!navigator.onLine || !isScriptConfigured()) { //[cite: 1]
        return null; //[cite: 1]
    }
    const res = await sendToSheet("get_student", { id: cleanId }, false); //[cite: 1]
    if (res && res.ok && res.data && (res.data.name || res.data.id || res.data.number !== undefined)) { //[cite: 1]
        const record = normalizeStudentRecord(cleanId, res.data); //[cite: 1]
        cacheStudent(cleanId, record); //[cite: 1]
        return record; //[cite: 1]
    }
    return null; //[cite: 1]
}
async function refreshStudentsListFromSheet() {
    if (!isScriptConfigured() || !navigator.onLine) { //[cite: 1]
        showToast("أنت في وضع الأوفلاين؛ يتم الاعتماد على الكاش وJSON", "warning"); //[cite: 1]
        return; //[cite: 1]
    }
    showToast("جاري تحديث قائمة الطلاب...", "success"); //[cite: 1]
    const res = await sendToSheet("get_all_students", {}, false); //[cite: 1]
    if (res && res.ok && res.data) { //[cite: 1]
        if (Array.isArray(res.data)) { //[cite: 1]
            res.data.forEach(st => { //[cite: 1]
                if (st && st.id) { //[cite: 1]
                    sessionStudentsCache[String(st.id).trim()] = normalizeStudentRecord(st.id, st); //[cite: 1]
                }
            });
        } else if (typeof res.data === "object") { //[cite: 1]
            const parsed = parseStudentsObject(res.data); //[cite: 1]
            Object.assign(sessionStudentsCache, parsed); //[cite: 1]
        }
        persistStudentsCache(); //[cite: 1]
        createLocalBackup("students_refresh"); //[cite: 1]
        showToast("تم تحديث قائمة الطلاب بنجاح", "success"); //[cite: 1]
    } else {
        showToast("تعذر جلب قائمة الطلاب من قاعدة البيانات", "error"); //[cite: 1]
    }
}
function exportAllDataAsJson() {
    const payload = {
        exportedAt: new Date().toISOString(), //[cite: 1]
        students: sessionStudentsCache, //[cite: 1]
        queue: getPendingQueue(), //[cite: 1]
        waTemplates: getWaTemplates(), //[cite: 1]
        waOutbox: getWaOutbox(), //[cite: 1]
        sheetAttendance: getSheetAttendanceCache(), //[cite: 1]
        mobileAttendance: getMobileAttendanceLog(), //[cite: 1]
        backups: getStoredBackups() //[cite: 1]
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }); //[cite: 1]
    const url = URL.createObjectURL(blob); //[cite: 1]
    const a = document.createElement("a"); //[cite: 1]
    a.href = url; //[cite: 1]
    a.download = `al_houda_offline_data_${getTodayDateValue()}.json`; //[cite: 1]
    a.click(); //[cite: 1]
    URL.revokeObjectURL(url); //[cite: 1]
    showToast("تم تصدير ملف JSON بنجاح", "success"); //[cite: 1]
}
function importDataFromJsonFile(file) {
    if (!file) return; //[cite: 1]
    const reader = new FileReader(); //[cite: 1]
    reader.onload = (ev) => {
        try {
            const parsed = JSON.parse(String(ev.target.result || "{}")); //[cite: 1]
            if (parsed.students && typeof parsed.students === "object") { //[cite: 1]
                const normalized = parseStudentsObject(parsed.students); //[cite: 1]
                Object.assign(sessionStudentsCache, normalized); //[cite: 1]
                persistStudentsCache(); //[cite: 1]
            }
            if (Array.isArray(parsed.queue)) { //[cite: 1]
                savePendingQueue(parsed.queue, false); //[cite: 1]
            }
            if (parsed.waTemplates && typeof parsed.waTemplates === "object") { //[cite: 1]
                saveWaTemplates(parsed.waTemplates); //[cite: 1]
            }
            if (Array.isArray(parsed.waOutbox)) { //[cite: 1]
                saveWaOutbox(parsed.waOutbox); //[cite: 1]
            }
            if (parsed.sheetAttendance && typeof parsed.sheetAttendance === "object") { //[cite: 1]
                localStorage.setItem(SHEET_ATTENDANCE_CACHE_KEY, JSON.stringify(parsed.sheetAttendance)); //[cite: 1]
            }
            if (parsed.mobileAttendance && typeof parsed.mobileAttendance === "object") { //[cite: 1]
                localStorage.setItem(MOBILE_ATTENDANCE_LOG_KEY, JSON.stringify(parsed.mobileAttendance)); //[cite: 1]
            }
            createLocalBackup("json_import"); //[cite: 1]
            updateTopStatusBar(); //[cite: 1]
            showToast("تم استيراد بيانات JSON وحفظها محلياً", "success"); //[cite: 1]
        } catch (err) {
            showToast("ملف JSON غير صالح", "error"); //[cite: 1]
        }
    };
    reader.readAsText(file); //[cite: 1]
}
// التحديث 1: فتح خانة المزامنة للمساعد والمدير[cite: 1]
function openSyncJsonModal() {
    if (currentRole !== "admin" && currentRole !== "assistant") { //[cite: 1]
        showToast("عذراً، هذا ليس من صلاحياتك!", "error"); //[cite: 1]
        return; //[cite: 1]
    }
    const overlay = document.getElementById("modal-overlay"); //[cite: 1]
    const title = document.getElementById("modal-title"); //[cite: 1]
    const body = document.getElementById("modal-body"); //[cite: 1]
    if (!overlay || !title || !body) return; //[cite: 1]
    title.innerText = "المزامنة والطوابير و JSON"; //[cite: 1]
    body.innerHTML = `
        <div style="background:rgba(15,23,42,0.7); padding:14px; border-radius:16px; border:1px solid rgba(255,255,255,0.08); margin-bottom:14px;">
            <p style="margin-bottom:6px;"><strong>في الطابور:</strong> ${getPendingQueue().length}</p>
            <p style="margin-bottom:6px;"><strong>عدد الطلاب:</strong> ${Object.keys(sessionStudentsCache).length}</p>
            <p><strong>الحالة:</strong> ${navigator.onLine ? "متصل" : "أوفلاين"}</p>
        </div>
        <div style="display:flex; flex-direction:column; gap:10px;">
            <button type="button" class="btn-primary" onclick="flushPendingQueue(); openSyncJsonModal();">
                <i class="fa-solid fa-rotate"></i> مزامنة الطابور الآن
            </button>
            <button type="button" class="btn-primary" onclick="refreshStudentsListFromSheet()">
                <i class="fa-solid fa-users-gear"></i> تحديث قائمة الطلاب
            </button>
            <button type="button" class="btn-primary" onclick="exportAllDataAsJson()">
                <i class="fa-solid fa-file-export"></i> تصدير JSON
            </button>
            <label class="btn-primary" style="cursor:pointer;">
                <i class="fa-solid fa-file-import"></i> استيراد JSON
                <input type="file" accept=".json,application/json" style="display:none;" onchange="importDataFromJsonFile(this.files[0])">
            </label>
        </div>
    `; //[cite: 1]
    overlay.classList.add("active"); //[cite: 1]
}
// ==========================================
// 2. البصمة المستقلة لكل دور (WebAuthn)
// ==========================================
function bufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer); //[cite: 1]
    let binary = ""; //[cite: 1]
    for (let i = 0; i < bytes.byteLength; i++) { //[cite: 1]
        binary += String.fromCharCode(bytes[i]); //[cite: 1]
    }
    return btoa(binary); //[cite: 1]
}
function base64ToBuffer(base64) {
    const binary = atob(base64); //[cite: 1]
    const bytes = new Uint8Array(binary.length); //[cite: 1]
    for (let i = 0; i < binary.length; i++) { //[cite: 1]
        bytes[i] = binary.charCodeAt(i); //[cite: 1]
    }
    return bytes.buffer; //[cite: 1]
}
function getBiometricKey(role) {
    return `biometric_cred_${role}`; //[cite: 1]
}
function hasBiometricForRole(role) {
    return Boolean(localStorage.getItem(getBiometricKey(role))); //[cite: 1]
}
function renderBiometricLoginButtons() {
    const loginCard = document.querySelector("#login-screen .login-card"); //[cite: 1]
    if (!loginCard) return; //[cite: 1]
    let container = document.getElementById("biometric-login-buttons"); //[cite: 1]
    if (!container) { //[cite: 1]
        container = document.createElement("div"); //[cite: 1]
        container.id = "biometric-login-buttons"; //[cite: 1]
        container.style.cssText = "display:flex; flex-direction:column; gap:10px; margin-top:12px;"; //[cite: 1]
        loginCard.appendChild(container); //[cite: 1]
    }
    container.innerHTML = ""; //[cite: 1]
    const rolesToCheck = [
        { role: "admin", label: "دخول بالبصمة (مشرف البيانات)" },
        { role: "assistant", label: "دخول بالبصمة (المشرف الإداري)" }
    ]; //[cite: 1]
    rolesToCheck.forEach(item => { //[cite: 1]
        if (hasBiometricForRole(item.role)) { //[cite: 1]
            const btn = document.createElement("button"); //[cite: 1]
            btn.type = "button"; //[cite: 1]
            btn.className = "btn-primary"; //[cite: 1]
            btn.style.background = "var(--bg-main)"; //[cite: 1]
            btn.style.color = "var(--text-main)"; //[cite: 1]
            btn.style.border = "1px solid var(--accent-border)"; //[cite: 1]
            btn.innerHTML = `<i class="fa-solid fa-fingerprint"></i> ${item.label}`; //[cite: 1]
            btn.onclick = () => loginWithBiometric(item.role); //[cite: 1]
            container.appendChild(btn); //[cite: 1]
        }
    });
}
function promptEnableBiometric(role) {
    if (hasBiometricForRole(role)) return; //[cite: 1]
    const existingPrompt = document.getElementById("enable-biometric-box"); //[cite: 1]
    if (existingPrompt) existingPrompt.remove(); //[cite: 1]
    const roleTitle = role === "admin" ? "مشرف البيانات" : "المشرف الإداري"; //[cite: 1]
    const box = document.createElement("div"); //[cite: 1]
    box.id = "enable-biometric-box"; //[cite: 1]
    box.style.cssText = "margin:0 auto 14px; max-width:568px; background:var(--bg-surface); padding:12px 16px; border-radius:16px; border:1px solid var(--accent-border); display:flex; justify-content:space-between; align-items:center; gap:12px;"; //[cite: 1]
    box.innerHTML = `
        <span style="font-size:13px; font-weight:700;">تفعيل الدخول بالبصمة لحساب (${roleTitle})؟</span>
        <button type="button" class="btn-primary" style="width:auto; padding:9px 15px; font-size:13px;" onclick="registerBiometric('${role}')">تفعيل</button>
    `; //[cite: 1]
    const dashboardScreen = document.getElementById("dashboard-screen"); //[cite: 1]
    const grid = dashboardScreen ? dashboardScreen.querySelector(".grid") : null; //[cite: 1]
    if (dashboardScreen && grid) { //[cite: 1]
        dashboardScreen.insertBefore(box, grid); //[cite: 1]
    }
}
async function registerBiometric(role) {
    if (!window.PublicKeyCredential) { //[cite: 1]
        showToast("المتصفح لا يدعم البصمة", "error"); //[cite: 1]
        return; //[cite: 1]
    }
    try {
        const challenge = new Uint8Array(32); //[cite: 1]
        window.crypto.getRandomValues(challenge); //[cite: 1]
        const credential = await navigator.credentials.create({
            publicKey: {
                challenge: challenge,
                rp: { name: "المساعد الإداري" },
                user: {
                    id: new TextEncoder().encode(role + "_" + Date.now()),
                    name: role,
                    displayName: role === "admin" ? "مشرف البيانات" : "المشرف الإداري"
                },
                pubKeyCredParams: [{ alg: -7, type: "public-key" }, { alg: -257, type: "public-key" }],
                authenticatorSelection: {
                    authenticatorAttachment: "platform",
                    userVerification: "required"
                },
                timeout: 60000
            }
        }); //[cite: 1]
        localStorage.setItem(getBiometricKey(role), bufferToBase64(credential.rawId)); //[cite: 1]
        const box = document.getElementById("enable-biometric-box"); //[cite: 1]
        if (box) box.remove(); //[cite: 1]
        renderBiometricLoginButtons(); //[cite: 1]
        showToast("تم تفعيل البصمة بنجاح!", "success"); //[cite: 1]
    } catch (err) {
        console.error(err); //[cite: 1]
        showToast("لم يتم تفعيل البصمة", "error"); //[cite: 1]
    }
}
async function loginWithBiometric(role) {
    const savedCredId = localStorage.getItem(getBiometricKey(role)); //[cite: 1]
    if (!savedCredId) { //[cite: 1]
        showToast("سجّل الدخول بكلمة المرور أولاً لتفعيل البصمة", "error"); //[cite: 1]
        return; //[cite: 1]
    }
    try {
        const challenge = new Uint8Array(32); //[cite: 1]
        window.crypto.getRandomValues(challenge); //[cite: 1]
        await navigator.credentials.get({
            publicKey: {
                challenge: challenge,
                allowCredentials: [{
                    id: base64ToBuffer(savedCredId),
                    type: "public-key"
                }],
                userVerification: "required",
                timeout: 60000
            }
        }); //[cite: 1]
        completeLogin(role, false); //[cite: 1]
    } catch (err) {
        console.error(err); //[cite: 1]
        showToast("فشل التحقق من البصمة", "error"); //[cite: 1]
    }
}
// ==========================================
// 3. نظام الواتساب (رقم الأب والأم + حالة المتابعة + زر الإرسال المباشر للحالات الأربع)
// ==========================================
const DEFAULT_WA_TEMPLATES = {
    late: "السلام عليكم ولي أمر الطالب {name}، نود إعلامكم بتأخر الطالب الساعة {time}.",
    present: "السلام عليكم ولي أمر الطالب {name}، تم تسجيل حضور الطالب بنجاح.",
    deduction: "السلام عليكم ولي أمر الطالب {name}، تم تسجيل حسم ({marks}) علامة. السبب: {reason}.",
    early_leave: "السلام عليكم ولي أمر الطالب {name}، نود إعلامكم بانصراف الطالب المبكر الساعة {time}."
}; //[cite: 1]
const WA_KIND_LABELS = {
    late: "تأخير",
    present: "حضور",
    deduction: "حسم",
    early_leave: "انصراف مبكر"
};
let waEditTemplatesMode = false;
function getWaTemplates() {
    try {
        const raw = localStorage.getItem(WA_TEMPLATES_KEY); //[cite: 1]
        if (!raw) return null; //[cite: 1]
        const parsed = JSON.parse(raw); //[cite: 1]
        if (parsed && typeof parsed === "object" && parsed.late && parsed.present && parsed.deduction && parsed.early_leave) { //[cite: 1]
            return parsed; //[cite: 1]
        }
    } catch (_) {}
    return null; //[cite: 1]
}
function saveWaTemplates(templatesObj) {
    try {
        localStorage.setItem(WA_TEMPLATES_KEY, JSON.stringify(templatesObj)); //[cite: 1]
    } catch (_) {}
}
function getWaOutbox() {
    try {
        const list = JSON.parse(localStorage.getItem(WA_OUTBOX_KEY) || "[]"); //[cite: 1]
        return Array.isArray(list) ? list : []; //[cite: 1]
    } catch (_) {
        return []; //[cite: 1]
    }
}
function saveWaOutbox(list) {
    try {
        localStorage.setItem(WA_OUTBOX_KEY, JSON.stringify(Array.isArray(list) ? list : [])); //[cite: 1]
    } catch (_) {}
}
function sanitizeWaPhone(rawPhone) {
    const digits = String(rawPhone || "").replace(/[^\d]/g, "");
    if (!digits) return "";
    if (digits.startsWith("00")) return digits.slice(2);
    return digits;
}
function getStudentPhones(student) {
    const cached = (student && student.id && sessionStudentsCache[String(student.id).trim()]) || null;
    const fatherRaw = (student && student.fatherPhone) || (cached && cached.fatherPhone) || "";
    const motherRaw = (student && student.motherPhone) || (cached && cached.motherPhone) || "";
    const preferred = normalizePreferredPhoneChoice(
        (student && student.preferredPhone) || (cached && cached.preferredPhone) || "father"
    );
    return {
        father: String(fatherRaw).trim(),
        mother: String(motherRaw).trim(),
        preferred
    };
}
function getPhoneByChoice(phones, choice) {
    const cleanChoice = normalizePreferredPhoneChoice(choice);
    if (cleanChoice === "mother") {
        return phones.mother || phones.father || "";
    }
    return phones.father || phones.mother || "";
}
function setStudentPreferredPhone(studentId, choice) {
    const cleanId = String(studentId || "").trim();
    const cleanChoice = normalizePreferredPhoneChoice(choice);
    if (!cleanId) return;
    if (sessionStudentsCache[cleanId]) {
        sessionStudentsCache[cleanId] = normalizeStudentRecord(cleanId, {
            ...sessionStudentsCache[cleanId],
            preferredPhone: cleanChoice
        });
        persistStudentsCache();
    }
    const outbox = getWaOutbox();
    let changed = false;
    const updatedOutbox = outbox.map(item => {
        if (String(item.studentId || "").trim() === cleanId && !item.sent) {
            changed = true;
            const phones = {
                father: item.fatherPhone || "",
                mother: item.motherPhone || "",
                preferred: cleanChoice
            };
            const chosenRaw = getPhoneByChoice(phones, cleanChoice);
            return {
                ...item,
                preferredPhone: cleanChoice,
                phone: sanitizeWaPhone(chosenRaw),
                phoneLabel: cleanChoice === "mother" ? "الأم" : "الأب"
            };
        }
        return item;
    });
    if (changed) {
        saveWaOutbox(updatedOutbox);
    }
    showToast(`تم اعتماد رقم ${cleanChoice === "mother" ? "الأم" : "الأب"} كرقم مفضل`, "success");
    renderWhatsAppCenterContent();
}
function switchOutboxItemPhone(msgId, choice) {
    const cleanChoice = normalizePreferredPhoneChoice(choice);
    const outbox = getWaOutbox();
    const updated = outbox.map(item => {
        if (item.id !== msgId) return item;
        const student = item.studentId ? sessionStudentsCache[String(item.studentId).trim()] : null;
        const father = item.fatherPhone || (student && student.fatherPhone) || "";
        const mother = item.motherPhone || (student && student.motherPhone) || "";
        const chosenRaw = cleanChoice === "mother" ? (mother || father) : (father || mother);
        const actualChoice = cleanChoice === "mother" && mother ? "mother" : (father ? "father" : "mother");
        return {
            ...item,
            fatherPhone: father,
            motherPhone: mother,
            preferredPhone: actualChoice,
            phone: sanitizeWaPhone(chosenRaw),
            phoneLabel: actualChoice === "mother" ? "الأم" : "الأب"
        };
    });
    saveWaOutbox(updated);
    renderWhatsAppCenterContent();
}
function toggleOutboxSentStatus(msgId, forceSent = null) {
    const outbox = getWaOutbox();
    const updated = outbox.map(item => {
        if (item.id !== msgId) return item;
        const nextSent = typeof forceSent === "boolean" ? forceSent : !Boolean(item.sent);
        return {
            ...item,
            sent: nextSent,
            sentAt: nextSent ? new Date().toISOString() : ""
        };
    });
    saveWaOutbox(updated);
    renderWhatsAppCenterContent();
}
function buildWhatsAppUrl(phoneDigits, messageText) {
    const encodedText = encodeURIComponent(String(messageText || ""));
    if (phoneDigits) {
        return `https://wa.me/${phoneDigits}?text=${encodedText}`;
    }
    return `https://wa.me/?text=${encodedText}`;
}
function sendWhatsAppMessageNow(msgId) {
    const outbox = getWaOutbox();
    const target = outbox.find(item => item.id === msgId);
    if (!target) return;
    const student = target.studentId ? sessionStudentsCache[String(target.studentId).trim()] : null;
    const phones = getStudentPhones(student || target);
    const activeChoice = normalizePreferredPhoneChoice(target.preferredPhone || phones.preferred);
    const rawPhone = getPhoneByChoice(
        { father: phones.father || target.fatherPhone, mother: phones.mother || target.motherPhone },
        activeChoice
    );
    const cleanPhone = sanitizeWaPhone(rawPhone);
    if (!cleanPhone) {
        showToast("لا يوجد رقم هاتف متاح لولي الأمر لهذا الطالب", "error");
        return;
    }
    const url = buildWhatsAppUrl(cleanPhone, target.message || "");
    const updated = outbox.map(item => {
        if (item.id !== msgId) return item;
        return {
            ...item,
            phone: cleanPhone,
            preferredPhone: activeChoice,
            phoneLabel: activeChoice === "mother" ? "الأم" : "الأب",
            sent: true,
            sentAt: new Date().toISOString()
        };
    });
    saveWaOutbox(updated);
    window.open(url, "_blank", "noopener,noreferrer");
    renderWhatsAppCenterContent();
    showToast("تم تجهيز الرسالة على واتساب وتحديث الحالة إلى مُرسلة", "success");
}
function saveInitialWaTemplatesFromForm() {
    if (currentRole !== "admin") { //[cite: 1]
        showToast("هذا متاح للأدمن فقط", "error"); //[cite: 1]
        return; //[cite: 1]
    }
    const lateVal = document.getElementById("wa-tpl-late")?.value.trim() || DEFAULT_WA_TEMPLATES.late; //[cite: 1]
    const presentVal = document.getElementById("wa-tpl-present")?.value.trim() || DEFAULT_WA_TEMPLATES.present; //[cite: 1]
    const deductionVal = document.getElementById("wa-tpl-deduction")?.value.trim() || DEFAULT_WA_TEMPLATES.deduction; //[cite: 1]
    const earlyVal = document.getElementById("wa-tpl-early")?.value.trim() || DEFAULT_WA_TEMPLATES.early_leave; //[cite: 1]
    saveWaTemplates({
        late: lateVal,
        present: presentVal,
        deduction: deductionVal,
        early_leave: earlyVal
    }); //[cite: 1]
    waEditTemplatesMode = false;
    showToast("تم حفظ صياغة رسائل الواتساب للحالات الأربع", "success"); //[cite: 1]
    renderWhatsAppCenterContent(); //[cite: 1]
}
function formatWaTemplate(kind, student, extra = {}) {
    const tpls = getWaTemplates() || DEFAULT_WA_TEMPLATES; //[cite: 1]
    const tpl = tpls[kind] || DEFAULT_WA_TEMPLATES[kind] || "{name}"; //[cite: 1]
    return tpl
        .replaceAll("{name}", student?.name || "الطالب")
        .replaceAll("{time}", extra.time || "")
        .replaceAll("{marks}", String(extra.marks ?? ""))
        .replaceAll("{reason}", extra.reason || ""); //[cite: 1]
}
function recordWhatsAppNotification(student, kind, extra = {}) {
    const allowedKinds = ["late", "present", "deduction", "early_leave"];
    if (!student || !allowedKinds.includes(kind)) return; //[cite: 1]
    const message = formatWaTemplate(kind, student, extra); //[cite: 1]
    const phones = getStudentPhones(student);
    const chosenRaw = getPhoneByChoice(phones, phones.preferred);
    const phone = sanitizeWaPhone(chosenRaw);
    const outbox = getWaOutbox(); //[cite: 1]
    outbox.unshift({
        id: `wa_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, //[cite: 1]
        studentId: student.id || "", //[cite: 1]
        studentName: student.name || "", //[cite: 1]
        fatherPhone: phones.father,
        motherPhone: phones.mother,
        preferredPhone: phones.preferred,
        phoneLabel: phones.preferred === "mother" ? "الأم" : "الأب",
        phone, //[cite: 1]
        kind, //[cite: 1]
        message, //[cite: 1]
        sent: false,
        sentAt: "",
        createdAt: new Date().toISOString() //[cite: 1]
    });
    saveWaOutbox(outbox.slice(0, 400)); //[cite: 1]
}
function escapeHtmlAttr(str) {
    return String(str || "").replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
function renderWhatsAppCenterContent() {
    const body = document.getElementById("modal-body"); //[cite: 1]
    if (!body) return; //[cite: 1]
    const existingTemplates = getWaTemplates(); //[cite: 1]
    if (currentRole === "admin" && (!existingTemplates || waEditTemplatesMode)) { //[cite: 1]
        const baseTpls = existingTemplates || DEFAULT_WA_TEMPLATES;
        body.innerHTML = `
            <p style="font-size:13px; color:var(--primary); margin-bottom:14px; font-weight:700;">
                أدخل صياغة الكلمات لكل حالة على حدة ({name} و {time} و {marks} و {reason}):
            </p>
            <div class="input-group">
                <label>صياغة حالة: تأخير</label>
                <input type="text" id="wa-tpl-late" value="${escapeHtmlAttr(baseTpls.late)}">
            </div>
            <div class="input-group">
                <label>صياغة حالة: حضور</label>
                <input type="text" id="wa-tpl-present" value="${escapeHtmlAttr(baseTpls.present)}">
            </div>
            <div class="input-group">
                <label>صياغة حالة: حسم</label>
                <input type="text" id="wa-tpl-deduction" value="${escapeHtmlAttr(baseTpls.deduction)}">
            </div>
            <div class="input-group">
                <label>صياغة حالة: انصراف مبكر</label>
                <input type="text" id="wa-tpl-early" value="${escapeHtmlAttr(baseTpls.early_leave)}">
            </div>
            <button type="button" class="btn-primary" onclick="saveInitialWaTemplatesFromForm()">
                حفظ صياغات الواتساب
            </button>
            ${existingTemplates ? `<button type="button" class="btn-primary" style="margin-top:8px; background:var(--bg-main); color:var(--text-main); border:1px solid var(--accent-border);" onclick="waEditTemplatesMode=false; renderWhatsAppCenterContent();">إلغاء</button>` : ""}
        `; //[cite: 1]
        return; //[cite: 1]
    }
    const activeTpls = existingTemplates || DEFAULT_WA_TEMPLATES; //[cite: 1]
    const outbox = getWaOutbox(); //[cite: 1]
    const unsentCount = outbox.filter(i => !i.sent).length;
    const studentsList = Object.values(sessionStudentsCache);
    const defaultPref = studentsList.length > 0 && studentsList.every(s => normalizePreferredPhoneChoice(s.preferredPhone) === "mother")
        ? "mother"
        : "father";
    body.innerHTML = `
        <div style="background:var(--bg-main); padding:12px; border-radius:14px; margin-bottom:12px; border:1px solid rgba(255,255,255,0.06);">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
                <span style="font-size:12.5px; font-weight:800; color:var(--primary);">الرقم المفضل الافتراضي للطلاب:</span>
                <div style="display:flex; gap:6px;">
                    <button type="button" class="btn-primary" style="width:auto; padding:6px 12px; font-size:12px; ${defaultPref === "father" ? "" : "background:var(--bg-surface); color:var(--text-main); border:1px solid var(--accent-border);"}" onclick="applyDefaultParentPhoneToAll('father')">رقم الأب</button>
                    <button type="button" class="btn-primary" style="width:auto; padding:6px 12px; font-size:12px; ${defaultPref === "mother" ? "" : "background:var(--bg-surface); color:var(--text-main); border:1px solid var(--accent-border);"}" onclick="applyDefaultParentPhoneToAll('mother')">رقم الأم</button>
                </div>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                <span style="font-size:12px; color:var(--text-muted);">غير مُرسلة: <strong>${unsentCount}</strong> | إجمالي السجل: <strong>${outbox.length}</strong></span>
                ${currentRole === "admin" ? `<button type="button" class="btn-primary" style="width:auto; padding:6px 12px; font-size:12px;" onclick="waEditTemplatesMode=true; renderWhatsAppCenterContent();">تعديل القوالب</button>` : ""}
            </div>
        </div>
        <div style="background:var(--bg-main); padding:12px; border-radius:14px; margin-bottom:14px; border:1px solid rgba(255,255,255,0.06); font-size:12px;">
            <p style="font-weight:800; color:var(--primary); margin-bottom:6px;">الصياغات المعتمدة (الحالات الأربع):</p>
            <p style="margin-bottom:3px;"><strong>حضور:</strong> ${activeTpls.present}</p>
            <p style="margin-bottom:3px;"><strong>تأخير:</strong> ${activeTpls.late}</p>
            <p style="margin-bottom:3px;"><strong>حسم:</strong> ${activeTpls.deduction}</p>
            <p><strong>انصراف مبكر:</strong> ${activeTpls.early_leave}</p>
        </div>
        <p style="font-size:13px; font-weight:800; margin-bottom:8px;">سجل المتابعة والإرسال (${outbox.length}):</p>
        ${outbox.length === 0
            ? `<p style="text-align:center; color:var(--text-muted); padding:12px;">لا توجد رسائل مسجلة بعد.</p>` //[cite: 1]
            : outbox.slice(0, 25).map(item => {
                const student = item.studentId ? sessionStudentsCache[String(item.studentId).trim()] : null;
                const fatherPhone = item.fatherPhone || (student && student.fatherPhone) || "";
                const motherPhone = item.motherPhone || (student && student.motherPhone) || "";
                const pref = normalizePreferredPhoneChoice(item.preferredPhone || (student && student.preferredPhone) || "father");
                const activePhoneRaw = pref === "mother" ? (motherPhone || fatherPhone) : (fatherPhone || motherPhone);
                const statusBadge = item.sent
                    ? `<span style="color:#10b981; font-weight:800;">مُرسلة</span>`
                    : `<span style="color:#f59e0b; font-weight:800;">غير مُرسلة</span>`;
                const kindLabel = WA_KIND_LABELS[item.kind] || item.kind;
                return `
                    <div style="background:var(--bg-main); padding:11px 12px; border-radius:12px; margin-bottom:9px; font-size:12.5px; border:1px solid rgba(255,255,255,0.06);">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:4px;">
                            <strong>${escapeHtmlAttr(item.studentName || "طالب")} (${escapeHtmlAttr(kindLabel)})</strong>
                            ${statusBadge}
                        </div>
                        <div style="font-size:11.5px; color:var(--text-muted); margin-bottom:6px;">
                            الرقم الحالي (${pref === "mother" ? "الأم" : "الأب"}): <span dir="ltr">${escapeHtmlAttr(activePhoneRaw || "غير متوفر")}</span>
                        </div>
                        <div style="color:#cbd5e1; margin-bottom:8px;">${escapeHtmlAttr(item.message)}</div>
                        <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
                            <button type="button" class="btn-primary" style="width:auto; padding:6px 12px; font-size:12px;" onclick="sendWhatsAppMessageNow('${item.id}')">
                                <i class="fa-brands fa-whatsapp"></i> إرسال واتساب
                            </button>
                            ${fatherPhone ? `<button type="button" class="btn-primary" style="width:auto; padding:6px 10px; font-size:11.5px; ${pref === "father" ? "" : "background:var(--bg-surface); color:var(--text-main); border:1px solid var(--accent-border);"}" onclick="switchOutboxItemPhone('${item.id}', 'father')">الأب</button>` : ""}
                            ${motherPhone ? `<button type="button" class="btn-primary" style="width:auto; padding:6px 10px; font-size:11.5px; ${pref === "mother" ? "" : "background:var(--bg-surface); color:var(--text-main); border:1px solid var(--accent-border);"}" onclick="switchOutboxItemPhone('${item.id}', 'mother')">الأم</button>` : ""}
                            <button type="button" class="btn-primary" style="width:auto; padding:6px 10px; font-size:11.5px; background:var(--bg-surface); color:var(--text-main); border:1px solid var(--accent-border);" onclick="toggleOutboxSentStatus('${item.id}')">
                                ${item.sent ? "تعيين غير مُرسلة" : "تعيين مُرسلة"}
                            </button>
                        </div>
                    </div>
                `;
            }).join("") //[cite: 1]
        }
    `; //[cite: 1]
}
function applyDefaultParentPhoneToAll(choice) {
    const cleanChoice = normalizePreferredPhoneChoice(choice);
    Object.keys(sessionStudentsCache).forEach(id => {
        sessionStudentsCache[id] = normalizeStudentRecord(id, {
            ...sessionStudentsCache[id],
            preferredPhone: cleanChoice
        });
    });
    persistStudentsCache();
    const outbox = getWaOutbox().map(item => {
        if (item.sent) return item;
        const student = item.studentId ? sessionStudentsCache[String(item.studentId).trim()] : null;
        const father = item.fatherPhone || (student && student.fatherPhone) || "";
        const mother = item.motherPhone || (student && student.motherPhone) || "";
        const chosenRaw = cleanChoice === "mother" ? (mother || father) : (father || mother);
        return {
            ...item,
            fatherPhone: father,
            motherPhone: mother,
            preferredPhone: cleanChoice,
            phone: sanitizeWaPhone(chosenRaw),
            phoneLabel: cleanChoice === "mother" ? "الأم" : "الأب"
        };
    });
    saveWaOutbox(outbox);
    showToast(`تم ضبط الرقم المفضل الافتراضي إلى رقم ${cleanChoice === "mother" ? "الأم" : "الأب"}`, "success");
    renderWhatsAppCenterContent();
}
// ==========================================
// 3.5 مركز الاطلاع والإحصائيات المحلي الذكي
// ==========================================
function renderInfoAnalyticsContent(searchQuery = "", circleFilter = "ALL") {
    const body = document.getElementById("modal-body"); //[cite: 1]
    if (!body) return; //[cite: 1]
    const studentsList = Object.values(sessionStudentsCache); //[cite: 1]
    const totalStudents = studentsList.length; //[cite: 1]
    const pendingQueueCount = getPendingQueue().length; //[cite: 1]
    const todayStr = getTodayDateValue(); //[cite: 1]
    const mobileTodayMap = getMobileAttendanceLog()[todayStr] || {}; //[cite: 1]
    const sheetTodayMap = getSheetAttendanceCache()[todayStr] || {}; //[cite: 1]
    const todayScannedCount = Math.max(Object.keys(mobileTodayMap).length, Object.keys(sheetTodayMap).length); //[cite: 1]
    const notesCount = studentsList.filter(st => st.notes && String(st.notes).trim() !== "").length; //[cite: 1]
    const totalPoints = studentsList.reduce((acc, st) => acc + Number(st.points || 0), 0); //[cite: 1]
    const avgPoints = totalStudents > 0 ? (totalPoints / totalStudents).toFixed(1) : "0.0"; //[cite: 1]
    const circles = Array.from(new Set(studentsList.map(st => String(st.circle || "").trim()).filter(Boolean))); //[cite: 1]
    const qLower = String(searchQuery || "").trim().toLowerCase(); //[cite: 1]
    const filtered = studentsList
        .filter(st => {
            const matchesCircle = circleFilter === "ALL" || String(st.circle || "").trim() === circleFilter; //[cite: 1]
            if (!matchesCircle) return false; //[cite: 1]
            if (!qLower) return true; //[cite: 1]
            const hay = `${st.name || ""} ${st.id || ""} ${st.circle || ""} ${st.notes || ""}`.toLowerCase(); //[cite: 1]
            return hay.includes(qLower); //[cite: 1]
        })
        .sort((a, b) => Number(b.points || 0) - Number(a.points || 0)); //[cite: 1]
    body.innerHTML = `
        <div class="info-kpi-grid">
            <div class="info-kpi-card">
                <span>إجمالي الطلاب المحفوظين</span>
                <strong>${totalStudents}</strong>
            </div>
            <div class="info-kpi-card">
                <span>حضور اليوم المسجل</span>
                <strong>${todayScannedCount}</strong>
            </div>
            <div class="info-kpi-card">
                <span>عمليات بانتظار المزامنة</span>
                <strong>${pendingQueueCount}</strong>
            </div>
            <div class="info-kpi-card">
                <span>متوسط النقاط / ملاحظات</span>
                <strong>${avgPoints} <span style="font-size:12px; color:var(--text-muted);">(${notesCount} ملاحظة)</span></strong>
            </div>
        </div>
        <div class="info-filter-row">
            <input
                type="text"
                id="info-search-input"
                placeholder="بحث بالاسم أو الكود أو الملاحظة..."
                value="${String(searchQuery || "").replace(/"/g, "&quot;")}"
                oninput="updateInfoFilteredList()"
            >
            <select id="info-circle-select" onchange="updateInfoFilteredList()">
                <option value="ALL" ${circleFilter === "ALL" ? "selected" : ""}>كل الحلقات</option>
                ${circles.map(c => `<option value="${c.replace(/"/g, "&quot;")}" ${circleFilter === c ? "selected" : ""}>${c}</option>`).join("")}
            </select>
        </div>
        <div id="info-filtered-results">
            ${renderInfoFilteredRows(filtered)}
        </div>
    `; //[cite: 1]
}
function renderInfoFilteredRows(list) {
    if (!Array.isArray(list) || list.length === 0) { //[cite: 1]
        return `<p style="text-align:center; color:var(--text-muted); padding:18px; font-size:13px;">لا توجد بيانات مطابقة للعرض حالياً.</p>`; //[cite: 1]
    }
    return list.slice(0, 25).map(st => { //[cite: 1]
        const noteBadge = st.notes && String(st.notes).trim() !== "" //[cite: 1]
            ? `<div style="font-size:11.5px; color:#fde047; margin-top:4px;"><i class="fa-solid fa-triangle-exclamation"></i> ${st.notes}</div>` //[cite: 1]
            : ""; //[cite: 1]
        return `
            <div class="info-student-item">
                <div>
                    <div style="font-size:13.5px; font-weight:800;">${st.name || "بدون اسم"} <span style="font-size:11px; color:var(--text-muted);">(#${st.id})</span></div>
                    <div class="info-student-meta">الحلقة: ${st.circle || "-"} | المجموعة: ${st.groupNum || "-"}</div>
                    ${noteBadge}
                </div>
                <span class="info-points-badge">${Number(st.points || 0)} نقطة</span>
            </div>
        `; //[cite: 1]
    }).join(""); //[cite: 1]
}
function updateInfoFilteredList() {
    const q = document.getElementById("info-search-input")?.value || ""; //[cite: 1]
    const circleFilter = document.getElementById("info-circle-select")?.value || "ALL"; //[cite: 1]
    const studentsList = Object.values(sessionStudentsCache); //[cite: 1]
    const qLower = String(q).trim().toLowerCase(); //[cite: 1]
    const filtered = studentsList
        .filter(st => {
            const matchesCircle = circleFilter === "ALL" || String(st.circle || "").trim() === circleFilter; //[cite: 1]
            if (!matchesCircle) return false; //[cite: 1]
            if (!qLower) return true; //[cite: 1]
            const hay = `${st.name || ""} ${st.id || ""} ${st.circle || ""} ${st.notes || ""}`.toLowerCase(); //[cite: 1]
            return hay.includes(qLower); //[cite: 1]
        })
        .sort((a, b) => Number(b.points || 0) - Number(a.points || 0)); //[cite: 1]
    const target = document.getElementById("info-filtered-results"); //[cite: 1]
    if (target) { //[cite: 1]
        target.innerHTML = renderInfoFilteredRows(filtered); //[cite: 1]
    }
}
// ==========================================
// 4. دوال الدخول والخروج
// ==========================================
function completeLogin(role, offerBiometric = false) {
    currentRole = role; //[cite: 1]
    document.getElementById("login-screen").classList.remove("active"); //[cite: 1]
    document.getElementById("dashboard-screen").classList.add("active"); //[cite: 1]
    const welcomeName = document.getElementById("welcome-name"); //[cite: 1]
    const userRole = document.getElementById("user-role"); //[cite: 1]
    if (role === "admin") { //[cite: 1]
        welcomeName.innerText = "مشرف البيانات"; //[cite: 1]
        userRole.innerText = "صلاحيات كاملة"; //[cite: 1]
    } else {
        welcomeName.innerText = "المشرف الإداري"; //[cite: 1]
        userRole.innerText = "صلاحيات محدودة"; //[cite: 1]
    }
    if (offerBiometric) { //[cite: 1]
        promptEnableBiometric(role); //[cite: 1]
    }
    updateTopStatusBar(); //[cite: 1]
    flushPendingQueue(); //[cite: 1]
}
function login() {
    const roleSelect = document.getElementById("role-select"); //[cite: 1]
    const passwordInput = document.getElementById("password-input"); //[cite: 1]
    if (!roleSelect || !passwordInput) return; //[cite: 1]
    const role = roleSelect.value; //[cite: 1]
    const pass = passwordInput.value; //[cite: 1]
    if (pass === PASSWORDS[role]) { //[cite: 1]
        completeLogin(role, true); //[cite: 1]
    } else {
        showToast("كلمة المرور غير صحيحة!", "error"); //[cite: 1]
    }
}
function logout() {
    currentRole = ""; //[cite: 1]
    document.getElementById("password-input").value = ""; //[cite: 1]
    const box = document.getElementById("enable-biometric-box"); //[cite: 1]
    if (box) box.remove(); //[cite: 1]
    document.getElementById("dashboard-screen").classList.remove("active"); //[cite: 1]
    document.getElementById("login-screen").classList.add("active"); //[cite: 1]
    renderBiometricLoginButtons(); //[cite: 1]
}
// ==========================================
// 5. إدارة النوافذ والحضور وتأكيد الحضور والمقارنة (قاعدة البيانات / الموبايل)
// ==========================================
function getTodayDateValue() {
    const today = new Date(); //[cite: 1]
    const dd = String(today.getDate()).padStart(2, "0"); //[cite: 1]
    const mm = String(today.getMonth() + 1).padStart(2, "0"); //[cite: 1]
    const yyyy = today.getFullYear(); //[cite: 1]
    return `${yyyy}-${mm}-${dd}`; //[cite: 1]
}
function getSheetAttendanceCache() {
    try {
        const raw = JSON.parse(localStorage.getItem(SHEET_ATTENDANCE_CACHE_KEY) || "{}"); //[cite: 1]
        return raw && typeof raw === "object" ? raw : {}; //[cite: 1]
    } catch (_) {
        return {}; //[cite: 1]
    }
}
function saveSheetAttendanceForDate(dateStr, recordsObj) {
    try {
        const cache = getSheetAttendanceCache(); //[cite: 1]
        cache[dateStr] = recordsObj || {}; //[cite: 1]
        localStorage.setItem(SHEET_ATTENDANCE_CACHE_KEY, JSON.stringify(cache)); //[cite: 1]
    } catch (_) {}
}
function getMobileAttendanceLog() {
    try {
        const raw = JSON.parse(localStorage.getItem(MOBILE_ATTENDANCE_LOG_KEY) || "{}"); //[cite: 1]
        return raw && typeof raw === "object" ? raw : {}; //[cite: 1]
    } catch (_) {
        return {}; //[cite: 1]
    }
}
function recordMobileAttendance(dateStr, studentId, statusText, value) {
    try {
        const log = getMobileAttendanceLog(); //[cite: 1]
        if (!log[dateStr]) log[dateStr] = {}; //[cite: 1]
        log[dateStr][String(studentId).trim()] = {
            statusText: statusText || "", //[cite: 1]
            value: value, //[cite: 1]
            scannedAt: new Date().toISOString() //[cite: 1]
        };
        localStorage.setItem(MOBILE_ATTENDANCE_LOG_KEY, JSON.stringify(log)); //[cite: 1]
    } catch (_) {}
}
function hasDateBeenScannedAnywhere(dateStr) {
    const sheetCache = getSheetAttendanceCache(); //[cite: 1]
    const mobileLog = getMobileAttendanceLog(); //[cite: 1]
    const hasInSheet = Boolean(sheetCache[dateStr] && Object.keys(sheetCache[dateStr]).length > 0); //[cite: 1]
    const hasInMobile = Boolean(mobileLog[dateStr] && Object.keys(mobileLog[dateStr]).length > 0); //[cite: 1]
    return hasInSheet || hasInMobile; //[cite: 1]
}
async function syncDateAttendanceFromSheetIfOnline(dateStr) {
    if (!navigator.onLine || !isScriptConfigured()) return; //[cite: 1]
    const res = await sendToSheet("get_attendance_by_date", { date: dateStr }, false); //[cite: 1]
    if (res && res.ok && res.data && typeof res.data === "object") { //[cite: 1]
        saveSheetAttendanceForDate(dateStr, res.data); //[cite: 1]
    }
}
// الحصول على السجل المرجعي للتاريخ (قاعدة البيانات أولاً، أو الموبايل إذا لم يُرفع بعد)[cite: 1]
function getReferenceAttendanceMapForDate(dateStr) {
    const sheetCache = getSheetAttendanceCache(); //[cite: 1]
    const mobileLog = getMobileAttendanceLog(); //[cite: 1]
    const hasSheetData = Boolean(sheetCache[dateStr] && Object.keys(sheetCache[dateStr]).length > 0); //[cite: 1]
    const hasMobileData = Boolean(mobileLog[dateStr] && Object.keys(mobileLog[dateStr]).length > 0); //[cite: 1]
    if (hasSheetData) { //[cite: 1]
        return {
            source: "نسخة قاعدة البيانات",
            records: sheetCache[dateStr]
        }; //[cite: 1]
    }
    if (hasMobileData) { //[cite: 1]
        return {
            source: "نسخة الموبايل",
            records: mobileLog[dateStr]
        }; //[cite: 1]
    }
    return { source: "none", records: {} }; //[cite: 1]
}
function compareStudentWithDateRecords(dateStr, studentId) {
    const cleanId = String(studentId || "").trim(); //[cite: 1]
    const ref = getReferenceAttendanceMapForDate(dateStr); //[cite: 1]
    if (ref.source === "none") { //[cite: 1]
        return { source: "none", found: false, record: null }; //[cite: 1]
    }
    return {
        source: ref.source,
        found: Boolean(ref.records[cleanId]),
        record: ref.records[cleanId] || null
    }; //[cite: 1]
}
function toggleAttendanceTime() {
    const statusSelect = document.getElementById("attendance-status"); //[cite: 1]
    const timeGroup = document.getElementById("attendance-time-group"); //[cite: 1]
    const timeLabel = document.getElementById("attendance-time-label"); //[cite: 1]
    if (!statusSelect || !timeGroup || !timeLabel) return; //[cite: 1]
    const selectedText = statusSelect.options[statusSelect.selectedIndex].text; //[cite: 1]
    if (selectedText === "تأخير") { //[cite: 1]
        timeGroup.style.display = "block"; //[cite: 1]
        timeLabel.innerText = "وقت التأخير"; //[cite: 1]
    } else if (selectedText === "انصراف مبكر") { //[cite: 1]
        timeGroup.style.display = "block"; //[cite: 1]
        timeLabel.innerText = "وقت الانصراف المبكر"; //[cite: 1]
    } else {
        timeGroup.style.display = "none"; //[cite: 1]
    }
}
async function stopActiveScanner() {
    isContinuousScan = false; //[cite: 1]
    if (html5QrCode) { //[cite: 1]
        const scannerInstance = html5QrCode; //[cite: 1]
        html5QrCode = null; //[cite: 1]
        try {
            await scannerInstance.stop(); //[cite: 1]
        } catch (_) {}
        try {
            scannerInstance.clear(); //[cite: 1]
        } catch (_) {}
    }
}
async function switchAttendanceMode(mode) {
    await stopActiveScanner(); //[cite: 1]
    attendanceTabMode = mode; //[cite: 1]
    if (mode === "normal") { //[cite: 1]
        attendanceConfirmed = false; //[cite: 1]
    } else if (mode === "repeated") { //[cite: 1]
        repeatedPresentIds = new Set(); //[cite: 1]
    }
    renderAttendanceModalBody(); //[cite: 1]
}
function confirmAttendanceSelection() {
    attendanceConfirmed = true; //[cite: 1]
    const box = document.getElementById("attendance-confirm-status"); //[cite: 1]
    if (box) { //[cite: 1]
        box.innerText = "تم تأكيد الحضور — جاهز للمسح"; //[cite: 1]
    }
    startScan("attendance", true); //[cite: 1]
}
async function startRepeatedScanWithCheck() {
    const repDate = document.getElementById("repeated-attendance-date")?.value || getTodayDateValue(); //[cite: 1]
    await syncDateAttendanceFromSheetIfOnline(repDate); //[cite: 1]
    if (!hasDateBeenScannedAnywhere(repDate)) { //[cite: 1]
        playBeep("error"); //[cite: 1]
        showToast("هذا التاريخ لم يتم مسح الحضور فيه من قبل", "error"); //[cite: 1]
        setTimeout(() => hideScanAlerts(), 1200); //[cite: 1]
        return; //[cite: 1]
    }
    startScan("repeated_attendance", true); //[cite: 1]
}
// التحديث 2: زر إنهاء الحضور المتكرر وإظهار تنبيه أحمر بأسماء الطلاب الذين لم يُمسحوا مرة ثانية[cite: 1]
async function finishRepeatedAttendanceCheck() {
    const repDate = document.getElementById("repeated-attendance-date")?.value || getTodayDateValue(); //[cite: 1]
    await stopActiveScanner(); //[cite: 1]
    const readerDiv = document.getElementById("reader"); //[cite: 1]
    if (readerDiv) readerDiv.style.display = "none"; //[cite: 1]
    await syncDateAttendanceFromSheetIfOnline(repDate); //[cite: 1]
    const ref = getReferenceAttendanceMapForDate(repDate); //[cite: 1]
    if (ref.source === "none") { //[cite: 1]
        playBeep("error"); //[cite: 1]
        showToast("هذا التاريخ لم يتم مسح الحضور فيه من قبل", "error"); //[cite: 1]
        setTimeout(() => hideScanAlerts(), 1500); //[cite: 1]
        return; //[cite: 1]
    }
    const previousIds = Object.keys(ref.records); //[cite: 1]
    const missingIds = previousIds.filter(id => !repeatedPresentIds.has(String(id).trim())); //[cite: 1]
    if (missingIds.length === 0) { //[cite: 1]
        playBeep("success"); //[cite: 1]
        showToast("جميع الطلاب المسجلين تم مسحهم مرة ثانية", "success"); //[cite: 1]
        setTimeout(() => hideScanAlerts(), 1800); //[cite: 1]
        return; //[cite: 1]
    }
    const missingNames = missingIds.map(id => { //[cite: 1]
        const cached = sessionStudentsCache[id]; //[cite: 1]
        const rec = ref.records[id]; //[cite: 1]
        return (cached && cached.name) || (rec && rec.name) || `#${id}`; //[cite: 1]
    });
    playBeep("error"); //[cite: 1]
    showToast(`طلاب لم يُمسحوا مرة ثانية: ${missingNames.join(" ، ")}`, "error"); //[cite: 1]
}
function renderAttendanceModalBody() {
    const body = document.getElementById("modal-body"); //[cite: 1]
    if (!body) return; //[cite: 1]
    const tabsHtml = `
        <div class="att-mode-tabs">
            <button type="button" class="att-mode-tab ${attendanceTabMode === "normal" ? "active" : ""}" onclick="switchAttendanceMode('normal')">الحضور</button>
            <button type="button" class="att-mode-tab ${attendanceTabMode === "repeated" ? "active" : ""}" onclick="switchAttendanceMode('repeated')">تأكيد الحضور</button>
        </div>
    `; //[cite: 1]
    if (attendanceTabMode === "repeated") { //[cite: 1]
        body.innerHTML = `
            ${tabsHtml}
            <div class="input-group">
                <label>تحديد التاريخ</label>
                <input type="date" id="repeated-attendance-date" lang="en" dir="ltr" style="text-align: left;" onchange="syncDateAttendanceFromSheetIfOnline(this.value)">
            </div>
            <p style="font-size:13px; color:var(--text-muted); margin-bottom:12px;">
                سيتم التحقق من مسح التاريخ مسبقاً ومقارنة الطالب مع نسخة قاعدة البيانات (<span id="repeated-scanned-count">${repeatedPresentIds.size}</span> تم مسحهم).
            </p>
            <button type="button" class="btn-primary" onclick="startRepeatedScanWithCheck()">بدء مسح تأكيد الحضور</button>
            <button type="button" class="btn-primary" style="margin-top:8px;" onclick="finishRepeatedAttendanceCheck()">إنهاء</button>
            <div id="reader" style="width:100%; margin-top:15px; border-radius:12px; overflow:hidden; display:none;"></div>
        `; //[cite: 1]
        const repDateInput = document.getElementById("repeated-attendance-date"); //[cite: 1]
        if (repDateInput) { //[cite: 1]
            repDateInput.value = getTodayDateValue(); //[cite: 1]
            syncDateAttendanceFromSheetIfOnline(repDateInput.value); //[cite: 1]
        }
        return; //[cite: 1]
    }
    body.innerHTML = `
        ${tabsHtml}
        <div class="input-group">
            <label>التاريخ</label>
            <input type="date" id="attendance-date" lang="en" dir="ltr" style="text-align: left;">
        </div>
        <div class="input-group">
            <label>الحالة</label>
            <select id="attendance-status" onchange="toggleAttendanceTime()">
                <option value="1">حضور كامل</option>
                <option value="0.5">تأخير</option>
                <option value="0.5">انصراف مبكر</option>
            </select>
        </div>
        <div class="input-group" id="attendance-time-group" style="display:none;">
            <label id="attendance-time-label">الوقت</label>
            <input type="time" id="attendance-time" lang="en" dir="ltr" style="text-align: left;">
        </div>
        <button type="button" class="btn-primary" style="margin-top:8px;" onclick="confirmAttendanceSelection()">تأكيد الحضور</button>
        <div id="attendance-confirm-status" style="margin-top:8px; font-size:13px; color:var(--primary); text-align:center; font-weight:700;"></div>
        <div id="reader" style="width:100%; margin-top:15px; border-radius:12px; overflow:hidden; display:none;"></div>
    `; //[cite: 1]
    const dateInput = document.getElementById("attendance-date"); //[cite: 1]
    if (dateInput) dateInput.value = getTodayDateValue(); //[cite: 1]
}
function confirmDeductionSetup() {
    const respInput = document.getElementById("deduction-resp"); //[cite: 1]
    const reasonInput = document.getElementById("deduction-reason"); //[cite: 1]
    const marksInput = document.getElementById("deduction-marks"); //[cite: 1]
    const marks = marksInput ? Number(marksInput.value) : 0; //[cite: 1]
    if (!marks || marks < 1) { //[cite: 1]
        showToast("أدخل عدد علامات صحيح (1 أو أكثر)", "error"); //[cite: 1]
        return; //[cite: 1]
    }
    activeDeductionData = {
        resp: respInput ? respInput.value.trim() : "", //[cite: 1]
        reason: reasonInput ? reasonInput.value.trim() : "", //[cite: 1]
        marks: marks //[cite: 1]
    };
    const statusBox = document.getElementById("deduction-ready-status"); //[cite: 1]
    if (statusBox) { //[cite: 1]
        statusBox.innerText = `جاهز للحسم (${marks} علامة) — يمكنك الآن مسح الباركود`; //[cite: 1]
    }
    startScan("deduction", true); //[cite: 1]
}
function confirmRewardSetup() {
    const marksInput = document.getElementById("reward-marks"); //[cite: 1]
    const marks = marksInput ? Number(marksInput.value) : 0; //[cite: 1]
    if (!marks || marks < 1) { //[cite: 1]
        showToast("أدخل عدد علامات صحيح (1 أو أكثر)", "error"); //[cite: 1]
        return; //[cite: 1]
    }
    activeRewardMarks = marks; //[cite: 1]
    const statusBox = document.getElementById("reward-ready-status"); //[cite: 1]
    if (statusBox) { //[cite: 1]
        statusBox.innerText = `جاهز للإضافة (+${marks} علامة) — المسح المستمر مفعّل`; //[cite: 1]
    }
    startScan("reward", true); //[cite: 1]
}
function openModal(type) {
    if (
        currentRole === "assistant" &&
        type !== "attendance" &&
        type !== "deduction" &&
        type !== "reward" &&
        type !== "student"
    ) { //[cite: 1]
        showToast("عذراً، هذا ليس من صلاحياتك!", "error"); //[cite: 1]
        return; //[cite: 1]
    }
    activeDeductionData = null; //[cite: 1]
    activeRewardMarks = null; //[cite: 1]
    waEditTemplatesMode = false;
    const overlay = document.getElementById("modal-overlay"); //[cite: 1]
    const title = document.getElementById("modal-title"); //[cite: 1]
    const body = document.getElementById("modal-body"); //[cite: 1]
    if (!overlay || !title || !body) return; //[cite: 1]
    if (type === "attendance") { //[cite: 1]
        title.innerText = "تسجيل الحضور"; //[cite: 1]
        attendanceTabMode = "normal"; //[cite: 1]
        attendanceConfirmed = false; //[cite: 1]
        renderAttendanceModalBody(); //[cite: 1]
    } else if (type === "deduction") { //[cite: 1]
        title.innerText = "تسجيل الحسم"; //[cite: 1]
        body.innerHTML = `
            <div class="input-group"><label>اسم المسؤول</label><input type="text" id="deduction-resp" placeholder="مثال: الشيخ نور الدين"></div>
            <div class="input-group"><label>السبب</label><input type="text" id="deduction-reason" placeholder="سبب الحسم..."></div>
            <div class="input-group"><label>عدد العلامات</label><input type="number" id="deduction-marks" value="1" min="1"></div>
            <button type="button" class="btn-primary" style="margin-top:10px;" onclick="confirmDeductionSetup()">تم</button>
            <div id="deduction-ready-status" style="margin-top:10px; font-size:13px; color:var(--primary); text-align:center; font-weight:700;"></div>
            <div id="reader" style="width:100%; margin-top:15px; border-radius:12px; overflow:hidden; display:none;"></div>
        `; //[cite: 1]
    } else if (type === "reward") { //[cite: 1]
        title.innerText = "إضافة بطاقة مكافأة"; //[cite: 1]
        body.innerHTML = `
            <div class="input-group">
                <label>أدخل عدد العلامات</label>
                <input type="number" id="reward-marks" value="1" min="1">
            </div>
            <button type="button" class="btn-primary" style="margin-top:10px;" onclick="confirmRewardSetup()">تم</button>
            <div id="reward-ready-status" style="margin-top:10px; font-size:13px; color:var(--primary); text-align:center; font-weight:700;"></div>
            <div id="reader" style="width:100%; margin-top:15px; border-radius:12px; overflow:hidden; display:none;"></div>
            <div id="reward-log" style="margin-top:12px; font-size:13px; color:var(--text-muted); text-align:center;"></div>
        `; //[cite: 1]
    } else if (type === "student") { //[cite: 1]
        title.innerText = "بيانات الطالب"; //[cite: 1]
        body.innerHTML = `
            <p style="text-align:center; color:var(--text-muted); margin-bottom:20px;">قم بمسح كرت الطالب لعرض بياناته</p>
            <button class="btn-primary" onclick="startScan('student', false)">بدء المسح</button>
            <div id="reader" style="width:100%; margin-top:15px; border-radius:12px; overflow:hidden; display:none;"></div>
            <div id="student-result" style="margin-top:15px;"></div>
        `; //[cite: 1]
    } else if (type === "custom") { //[cite: 1]
        title.innerText = "إضافة عمود مخصص"; //[cite: 1]
        body.innerHTML = `
            <div class="input-group"><label>اسم العمود الجديد</label><input type="text" id="custom-name" placeholder="مثال: تقييم الأسبوع"></div>
            <div class="input-group"><label>قيمة الطالب عند المسح (اختياري)</label><input type="text" id="custom-value" placeholder="مثال: ممتاز"></div>
            <button class="btn-primary" onclick="startScan('custom', true)">بدء المسح لإضافة العمود</button>
            <div id="reader" style="width:100%; margin-top:15px; border-radius:12px; overflow:hidden; display:none;"></div>
        `; //[cite: 1]
    } else if (type === "info") { //[cite: 1]
        title.innerText = "الاطلاع والإحصائيات"; //[cite: 1]
        renderInfoAnalyticsContent(); //[cite: 1]
    } else if (type === "whatsapp") { //[cite: 1]
        title.innerText = "واتساب"; //[cite: 1]
        renderWhatsAppCenterContent(); //[cite: 1]
    }
    overlay.classList.add("active"); //[cite: 1]
}
function closeModal(e) {
    if (e && e.target !== e.currentTarget) return; //[cite: 1]
    document.getElementById("modal-overlay").classList.remove("active"); //[cite: 1]
    hideScanAlerts(); //[cite: 1]
    activeDeductionData = null; //[cite: 1]
    activeRewardMarks = null; //[cite: 1]
    waEditTemplatesMode = false;
    stopActiveScanner(); //[cite: 1]
}
// ==========================================
// 6. المسح بالكاميرا وتعديل بيانات الطالب الكاملة للأدمن
// ==========================================
// التحديث 3: إتاحة الباركود/الكاميرا أوفلاين من أول فتح للتطبيق دون تعليق[cite: 1]
async function startScan(type, continuous = true) {
    if (type === "attendance" && !attendanceConfirmed) { //[cite: 1]
        showToast("اضغط على زر (تأكيد الحضور) أولاً ثم امسح", "error"); //[cite: 1]
        return; //[cite: 1]
    }
    if (type === "deduction" && !activeDeductionData) { //[cite: 1]
        showToast("اضغط على زر (تم) أولاً لتأكيد الحسم ثم امسح", "error"); //[cite: 1]
        return; //[cite: 1]
    }
    if (type === "reward" && (!activeRewardMarks || activeRewardMarks < 1)) { //[cite: 1]
        showToast("اضغط على زر (تم) أولاً لتأكيد العلامات ثم امسح", "error"); //[cite: 1]
        return; //[cite: 1]
    }
    const readerDiv = document.getElementById("reader"); //[cite: 1]
    if (!readerDiv) return; //[cite: 1]
    // إظهار حاوية الباركود فوراً وتهيئة أبعادها قبل تشغيل الكاميرا[cite: 1]
    readerDiv.style.display = "block"; //[cite: 1]
    readerDiv.style.minHeight = "260px"; //[cite: 1]
    if (typeof Html5Qrcode === "undefined") { //[cite: 1]
        showToast("مكتبة الباركود غير محمّلة محلياً في الكاش", "error"); //[cite: 1]
        return; //[cite: 1]
    }
    // إعادة تهيئة نظيفة إذا كانت هناك جلسة سابقة عالقة[cite: 1]
    if (html5QrCode) { //[cite: 1]
        await stopActiveScanner(); //[cite: 1]
        readerDiv.innerHTML = ""; //[cite: 1]
        readerDiv.style.display = "block"; //[cite: 1]
        readerDiv.style.minHeight = "260px"; //[cite: 1]
    }
    currentScanType = type; //[cite: 1]
    isContinuousScan = continuous; //[cite: 1]
    lastScannedCode = ""; //[cite: 1]
    lastScanTimestamp = 0; //[cite: 1]
    html5QrCode = new Html5Qrcode("reader", { verbose: false }); //[cite: 1]
    const config = { fps: 20, qrbox: { width: 250, height: 250 } }; //[cite: 1]
    try {
        await html5QrCode.start(
            { facingMode: "environment" },
            config,
            (decodedText) => {
                onScanSuccess(decodedText.trim(), currentScanType);
            },
            () => {}
        ); //[cite: 1]
    } catch (err) {
        // محاولة احتياطية عبر اختيار أول كاميرا متوفرة على الجهاز في حال فشل facingMode أوفلاين[cite: 1]
        try {
            const cameras = await Html5Qrcode.getCameras(); //[cite: 1]
            if (cameras && cameras.length > 0) { //[cite: 1]
                const backCam = cameras.find(c => /back|rear|environment/i.test(c.label)) || cameras[cameras.length - 1]; //[cite: 1]
                await html5QrCode.start(
                    backCam.id,
                    config,
                    (decodedText) => {
                        onScanSuccess(decodedText.trim(), currentScanType);
                    },
                    () => {}
                ); //[cite: 1]
                return; //[cite: 1]
            }
        } catch (_) {}
        html5QrCode = null; //[cite: 1]
        isContinuousScan = false; //[cite: 1]
        showToast("لم نتمكن من فتح الكاميرا. تأكد من إعطاء الصلاحيات.", "error"); //[cite: 1]
        console.error(err); //[cite: 1]
    }
}
async function saveAllStudentData(oldId) {
    if (currentRole !== "admin") { //[cite: 1]
        showToast("التعديل متاح لمشرف البيانات فقط!", "error"); //[cite: 1]
        return; //[cite: 1]
    }
    const existing = sessionStudentsCache[oldId] || normalizeStudentRecord(oldId, {}); //[cite: 1]
    const newIdInput = document.getElementById("edit-student-id"); //[cite: 1]
    const nameInput = document.getElementById("edit-student-name"); //[cite: 1]
    const numberInput = document.getElementById("edit-student-number"); //[cite: 1]
    const circleInput = document.getElementById("edit-student-circle"); //[cite: 1]
    const circleCatInput = document.getElementById("edit-student-circle-cat"); //[cite: 1]
    const quranDayInput = document.getElementById("edit-student-quran-day"); //[cite: 1]
    const groupNumInput = document.getElementById("edit-student-group-num"); //[cite: 1]
    const gradeInput = document.getElementById("edit-student-grade"); //[cite: 1]
    const fatherPhoneInput = document.getElementById("edit-student-father-phone"); //[cite: 1]
    const motherPhoneInput = document.getElementById("edit-student-mother-phone"); //[cite: 1]
    const preferredPhoneSelect = document.getElementById("edit-student-preferred-phone");
    const notesInput = document.getElementById("edit-student-notes"); //[cite: 1]
    const pointsInput = document.getElementById("edit-student-points"); //[cite: 1]
    const newId = newIdInput ? newIdInput.value.trim() : oldId; //[cite: 1]
    if (!newId) { //[cite: 1]
        showToast("رقم الباركود لا يمكن أن يكون فارغاً", "error"); //[cite: 1]
        return; //[cite: 1]
    }
    const sabrData = {}; //[cite: 1]
    for (let i = 1; i <= 10; i++) { //[cite: 1]
        const el = document.getElementById(`edit-sabr-${i}`); //[cite: 1]
        sabrData[`sabr${i}`] = el ? el.value.trim() : ""; //[cite: 1]
    }
    const updatedStudent = normalizeStudentRecord(newId, {
        name: nameInput ? nameInput.value.trim() : existing.name, //[cite: 1]
        number: numberInput ? numberInput.value.trim() : existing.number, //[cite: 1]
        circle: circleInput ? circleInput.value.trim() : existing.circle, //[cite: 1]
        circleCat: circleCatInput ? circleCatInput.value.trim() : existing.circleCat, //[cite: 1]
        quranDay: quranDayInput ? quranDayInput.value.trim() : existing.quranDay, //[cite: 1]
        groupNum: groupNumInput ? groupNumInput.value.trim() : existing.groupNum, //[cite: 1]
        grade: gradeInput ? gradeInput.value.trim() : existing.grade, //[cite: 1]
        fatherPhone: fatherPhoneInput ? fatherPhoneInput.value.trim() : existing.fatherPhone, //[cite: 1]
        motherPhone: motherPhoneInput ? motherPhoneInput.value.trim() : existing.motherPhone, //[cite: 1]
        preferredPhone: preferredPhoneSelect ? preferredPhoneSelect.value : existing.preferredPhone,
        notes: notesInput ? notesInput.value.trim() : existing.notes, //[cite: 1]
        points: pointsInput !== null ? Number(pointsInput.value || 0) : (existing.points || 0), //[cite: 1]
        sabr: sabrData //[cite: 1]
    });
    if (newId !== oldId) { //[cite: 1]
        removeCachedStudent(oldId); //[cite: 1]
    }
    cacheStudent(newId, updatedStudent); //[cite: 1]
    createLocalBackup("student_update"); //[cite: 1]
    const syncRes = await sendToSheet("update_student", {
        id: newId,
        name: updatedStudent.name,
        number: updatedStudent.number,
        circle: updatedStudent.circle,
        circleCat: updatedStudent.circleCat,
        quranDay: updatedStudent.quranDay,
        groupNum: updatedStudent.groupNum,
        grade: updatedStudent.grade,
        fatherPhone: updatedStudent.fatherPhone,
        motherPhone: updatedStudent.motherPhone,
        preferredPhone: updatedStudent.preferredPhone,
        notes: updatedStudent.notes,
        points: updatedStudent.points,
        sabr: sabrData
    }); //[cite: 1]
    if (syncRes.ok) { //[cite: 1]
        playBeep("success"); //[cite: 1]
        displayStudentData(newId, updatedStudent); //[cite: 1]
        showToast("تم حفظ جميع بيانات الطالب والسبر العشرة في الملف", "success"); //[cite: 1]
    } else {
        playBeep("success"); //[cite: 1]
        displayStudentData(newId, updatedStudent); //[cite: 1]
        showToast("تم الحفظ محلياً في الكاش والطابور بأمان", "warning"); //[cite: 1]
    }
}
function renderSabrInputs(sabrObj, editable) {
    const sabr = sabrObj || createEmptySabr(); //[cite: 1]
    const labels = [
        "السبر الأول", "السبر الثاني", "السبر الثالث", "السبر الرابع", "السبر الخامس",
        "السبر السادس", "السبر السابع", "السبر الثامن", "السبر التاسع", "السبر العاشر"
    ]; //[cite: 1]
    let html = `<div style="margin-top:12px; border-top:1px solid rgba(255,255,255,0.08); padding-top:12px;">
        <p style="font-weight:800; color:var(--primary); margin-bottom:10px;">علامات السبر (1 - 10)</p>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">`; //[cite: 1]
    for (let i = 1; i <= 10; i++) { //[cite: 1]
        const val = sabr[`sabr${i}`] !== undefined && sabr[`sabr${i}`] !== null ? sabr[`sabr${i}`] : ""; //[cite: 1]
        if (editable) { //[cite: 1]
            html += `
                <div class="input-group" style="margin-bottom:4px;">
                    <label style="font-size:12px;">${labels[i - 1]}</label>
                    <input type="text" id="edit-sabr-${i}" value="${val}">
                </div>
            `; //[cite: 1]
        } else {
            html += `
                <div style="background:var(--bg-main); padding:8px 10px; border-radius:10px; font-size:13px;">
                    <strong>${labels[i - 1]}:</strong> ${val !== "" ? val : "-"}
                </div>
            `; //[cite: 1]
        }
    }
    html += `</div></div>`; //[cite: 1]
    return html; //[cite: 1]
}
function displayStudentData(studentId, student) {
    const resultDiv = document.getElementById("student-result"); //[cite: 1]
    if (!resultDiv) return; //[cite: 1]
    const pref = normalizePreferredPhoneChoice(student.preferredPhone);
    if (currentRole === "admin") { //[cite: 1]
        resultDiv.innerHTML = `
            <div style="background:var(--bg-main); padding:16px; border-radius:16px; border:1px solid rgba(255,255,255,0.08); text-align:right;">
                <div class="input-group" style="margin-bottom:10px;"><label>ID (رقم الباركود)</label><input type="text" id="edit-student-id" value="${studentId}" dir="ltr" style="text-align:left;"></div>
                <div class="input-group" style="margin-bottom:10px;"><label>الرقم</label><input type="text" id="edit-student-number" value="${student.number || ""}"></div>
                <div class="input-group" style="margin-bottom:10px;"><label>اسم الطالب</label><input type="text" id="edit-student-name" value="${student.name || ""}"></div>
                <div class="input-group" style="margin-bottom:10px;"><label>الحلقة</label><input type="text" id="edit-student-circle" value="${student.circle || ""}"></div>
                <div class="input-group" style="margin-bottom:10px;"><label>فئة الحلقة</label><input type="text" id="edit-student-circle-cat" value="${student.circleCat || ""}"></div>
                <div class="input-group" style="margin-bottom:10px;"><label>حلقة يوم القرآن</label><input type="text" id="edit-student-quran-day" value="${student.quranDay || ""}"></div>
                <div class="input-group" style="margin-bottom:10px;"><label>رقم المجموعة</label><input type="text" id="edit-student-group-num" value="${student.groupNum || ""}"></div>
                <div class="input-group" style="margin-bottom:10px;"><label>الصف</label><input type="text" id="edit-student-grade" value="${student.grade || ""}"></div>
                <div class="input-group" style="margin-bottom:10px;"><label>رقم جوال الوالد</label><input type="text" id="edit-student-father-phone" value="${student.fatherPhone || ""}" dir="ltr" style="text-align:left;"></div>
                <div class="input-group" style="margin-bottom:10px;"><label>رقم جوال الوالدة</label><input type="text" id="edit-student-mother-phone" value="${student.motherPhone || ""}" dir="ltr" style="text-align:left;"></div>
                <div class="input-group" style="margin-bottom:10px;">
                    <label>الرقم المفضل للواتساب</label>
                    <select id="edit-student-preferred-phone">
                        <option value="father" ${pref === "father" ? "selected" : ""}>رقم الأب</option>
                        <option value="mother" ${pref === "mother" ? "selected" : ""}>رقم الأم</option>
                    </select>
                </div>
                <div class="input-group" style="margin-bottom:10px;"><label>النقاط / العلامات</label><input type="number" id="edit-student-points" value="${Number(student.points || 0)}"></div>
                <div class="input-group" style="margin-bottom:10px;"><label>ملاحظات خلال الدوام</label><input type="text" id="edit-student-notes" value="${student.notes || ""}" placeholder="أدخل ملاحظات الطالب..."></div>
                ${renderSabrInputs(student.sabr, true)}
                <button type="button" class="btn-primary" style="margin-top:14px;" onclick="saveAllStudentData('${studentId}')">حفظ جميع التعديلات</button>
            </div>
        `; //[cite: 1]
    } else {
        resultDiv.innerHTML = `
            <div style="background:var(--bg-main); padding:16px; border-radius:16px; border:1px solid rgba(255,255,255,0.08); text-align:right;">
                <p style="margin-bottom:6px;"><strong>الاسم:</strong> ${student.name || ""}</p>
                <p style="margin-bottom:6px;"><strong>ID:</strong> ${studentId}</p>
                <p style="margin-bottom:6px;"><strong>الرقم:</strong> ${student.number || "-"}</p>
                <p style="margin-bottom:6px;"><strong>الحلقة:</strong> ${student.circle || "-"}</p>
                <p style="margin-bottom:6px;"><strong>فئة الحلقة:</strong> ${student.circleCat || "-"}</p>
                <p style="margin-bottom:6px;"><strong>حلقة يوم القرآن:</strong> ${student.quranDay || "-"}</p>
                <p style="margin-bottom:6px;"><strong>رقم المجموعة:</strong> ${student.groupNum || "-"}</p>
                <p style="margin-bottom:6px;"><strong>الصف:</strong> ${student.grade || "-"}</p>
                <p style="margin-bottom:6px;"><strong>رقم جوال الوالد:</strong> ${student.fatherPhone || "-"}</p>
                <p style="margin-bottom:6px;"><strong>رقم جوال الوالدة:</strong> ${student.motherPhone || "-"}</p>
                <p style="margin-bottom:6px;"><strong>الرقم المفضل للواتساب:</strong> ${pref === "mother" ? "رقم الأم" : "رقم الأب"}</p>
                <p style="margin-bottom:6px;"><strong>النقاط:</strong> ${Number(student.points || 0)}</p>
                <p style="margin-bottom:6px;"><strong>ملاحظات خلال الدوام:</strong> ${student.notes ? student.notes : "لا يوجد"}</p>
                ${renderSabrInputs(student.sabr, false)}
            </div>
        `; //[cite: 1]
    }
}
async function onScanSuccess(decodedText, type) {
    const cleanCode = decodedText.trim(); //[cite: 1]
    if (!cleanCode) return; //[cite: 1]
    const now = Date.now(); //[cite: 1]
    // إذا تم مسح نفس الكود خلال 10 ثواني يُرفض فوراً دون إبطاء المسح لبقية الأكواد[cite: 1]
    if (cleanCode === lastScannedCode && (now - lastScanTimestamp) < DUPLICATE_SCAN_WINDOW_MS) { //[cite: 1]
        return; //[cite: 1]
    }
    lastScannedCode = cleanCode; //[cite: 1]
    lastScanTimestamp = now; //[cite: 1]
    hideScanAlerts(); //[cite: 1]
    if (type === "repeated_attendance") { //[cite: 1]
        const repDate = document.getElementById("repeated-attendance-date")?.value || getTodayDateValue(); //[cite: 1]
        await syncDateAttendanceFromSheetIfOnline(repDate); //[cite: 1]
        if (!hasDateBeenScannedAnywhere(repDate)) { //[cite: 1]
            playBeep("error"); //[cite: 1]
            showToast("هذا التاريخ لم يتم مسح الحضور فيه من قبل", "error"); //[cite: 1]
            setTimeout(() => hideScanAlerts(), 900); //[cite: 1]
            return; //[cite: 1]
        }
    }
    const student = sessionStudentsCache[cleanCode] || await fetchStudentFromSheet(cleanCode); //[cite: 1]
    if (student) { //[cite: 1]
        if (type === "repeated_attendance") { //[cite: 1]
            const repDate = document.getElementById("repeated-attendance-date")?.value || getTodayDateValue(); //[cite: 1]
            const comparison = compareStudentWithDateRecords(repDate, cleanCode); //[cite: 1]
            repeatedPresentIds.add(cleanCode); //[cite: 1]
            const countSpan = document.getElementById("repeated-scanned-count"); //[cite: 1]
            if (countSpan) countSpan.innerText = String(repeatedPresentIds.size); //[cite: 1]
            if (comparison.found) { //[cite: 1]
                playBeep("success"); //[cite: 1]
                showScanAlert("success", "✅ تأكيد الحضور ", student.name); //[cite: 1]
            } else {
                playBeep("error"); //[cite: 1]
                showScanAlert("error", "❌ خطأ", student.name); //[cite: 1]
            }
            sendToSheet("sync_repeated_attendance", {
                id: cleanCode,
                name: student.name,
                date: repDate,
                comparedSource: comparison.source,
                confirmedFromFirst: comparison.found
            }); //[cite: 1]
        } else if (type === "attendance") { //[cite: 1]
            playBeep("success"); //[cite: 1]
            firstSessionPresentIds.add(cleanCode); //[cite: 1]
            const dateVal = document.getElementById("attendance-date")?.value || getTodayDateValue(); //[cite: 1]
            const statusSelect = document.getElementById("attendance-status"); //[cite: 1]
            const statusVal = statusSelect ? statusSelect.value : "1"; //[cite: 1]
            const statusText = statusSelect ? statusSelect.options[statusSelect.selectedIndex].text : ""; //[cite: 1]
            const timeVal = (statusText === "تأخير" || statusText === "انصراف مبكر")
                ? (document.getElementById("attendance-time")?.value || "")
                : ""; //[cite: 1]
            recordMobileAttendance(dateVal, cleanCode, statusText, statusVal); //[cite: 1]
            showScanAlert("success", "✅ تم التعرف", student.name); //[cite: 1]
            sendToSheet("sync_attendance", {
                id: cleanCode,
                name: student.name,
                date: dateVal,
                value: statusVal,
                statusText: statusText,
                time: timeVal
            }); //[cite: 1]
            if (statusText === "تأخير") { //[cite: 1]
                recordWhatsAppNotification(student, "late", { time: timeVal }); //[cite: 1]
            } else if (statusText === "انصراف مبكر") { //[cite: 1]
                recordWhatsAppNotification(student, "early_leave", { time: timeVal }); //[cite: 1]
            } else {
                recordWhatsAppNotification(student, "present", {}); //[cite: 1]
            }
        } else if (type === "deduction") { //[cite: 1]
            if (!activeDeductionData) { //[cite: 1]
                playBeep("error"); //[cite: 1]
                showScanAlert("error", "❌ تنبيه", "اضغط على (تم) أولاً قبل المسح"); //[cite: 1]
                setTimeout(() => hideScanAlerts(), 700); //[cite: 1]
                return; //[cite: 1]
            }
            playBeep("success"); //[cite: 1]
            const marks = activeDeductionData.marks; //[cite: 1]
            student.points = Number(student.points || 0) - marks; //[cite: 1]
            cacheStudent(cleanCode, student); //[cite: 1]
            showScanAlert("success", "✅ تم التعرف", `${student.name} (-${marks})`); //[cite: 1]
            sendToSheet("sync_deduction", {
                id: cleanCode,
                name: student.name,
                date: getTodayDateValue(),
                marks: marks,
                reason: activeDeductionData.reason,
                responsible: activeDeductionData.resp
            }); //[cite: 1]
            recordWhatsAppNotification(student, "deduction", {
                marks: marks,
                reason: activeDeductionData.reason
            }); //[cite: 1]
        } else if (type === "reward") { //[cite: 1]
            if (!activeRewardMarks) { //[cite: 1]
                playBeep("error"); //[cite: 1]
                showScanAlert("error", "❌ تنبيه", "اضغط على (تم) أولاً قبل المسح"); //[cite: 1]
                setTimeout(() => hideScanAlerts(), 700); //[cite: 1]
                return; //[cite: 1]
            }
            playBeep("success"); //[cite: 1]
            const addedMarks = activeRewardMarks; //[cite: 1]
            student.points = Number(student.points || 0) + addedMarks; //[cite: 1]
            cacheStudent(cleanCode, student); //[cite: 1]
            showScanAlert("success", "✅ تم التعرف", `${student.name} (+${addedMarks})`); //[cite: 1]
            const logDiv = document.getElementById("reward-log"); //[cite: 1]
            if (logDiv) { //[cite: 1]
                logDiv.innerHTML = `آخر إضافة: <strong>${student.name}</strong> (+${addedMarks}) — المجموع: <strong>${student.points}</strong>`; //[cite: 1]
            }
            sendToSheet("sync_reward", {
                id: cleanCode,
                name: student.name,
                date: getTodayDateValue(),
                marks: addedMarks
            }); //[cite: 1]
        } else if (type === "custom") { //[cite: 1]
            playBeep("success"); //[cite: 1]
            const colName = document.getElementById("custom-name")?.value.trim() || ""; //[cite: 1]
            const colVal = document.getElementById("custom-value")?.value.trim() || ""; //[cite: 1]
            if (!colName) { //[cite: 1]
                showToast("أدخل اسم العمود الجديد أولاً", "error"); //[cite: 1]
            } else {
                showScanAlert("success", "✅ تم التعرف", student.name); //[cite: 1]
                sendToSheet("sync_custom", {
                    id: cleanCode,
                    name: student.name,
                    columnName: colName,
                    value: colVal
                }); //[cite: 1]
            }
        } else {
            playBeep("success"); //[cite: 1]
            showScanAlert("success", "✅ تم التعرف", student.name); //[cite: 1]
        }
        if (type === "attendance" && student.notes && student.notes.trim() !== "") { //[cite: 1]
            setTimeout(() => { //[cite: 1]
                showScanAlert("warning", "⚠️ ملاحظة هامة", student.notes); //[cite: 1]
            }, 100); //[cite: 1]
        }
        if (type === "student") { //[cite: 1]
            setTimeout(() => { //[cite: 1]
                hideScanAlerts(); //[cite: 1]
                displayStudentData(cleanCode, student); //[cite: 1]
            }, 500); //[cite: 1]
        } else {
            setTimeout(() => hideScanAlerts(), 700); //[cite: 1]
        }
    } else {
        playBeep("error"); //[cite: 1]
        showScanAlert("error", "❌ خطأ", "لم يتم العثور على الطالب في الملف"); //[cite: 1]
        setTimeout(() => hideScanAlerts(), 700); //[cite: 1]
    }
}
function showScanAlert(type, title, text) {
    let alertBox = document.getElementById("scan-alert-" + type); //[cite: 1]
    if (!alertBox) { //[cite: 1]
        alertBox = document.createElement("div"); //[cite: 1]
        alertBox.id = "scan-alert-" + type; //[cite: 1]
        alertBox.className = "scan-alert " + type; //[cite: 1]
        document.body.appendChild(alertBox); //[cite: 1]
    }
    alertBox.innerHTML = `<h2>${title}</h2><p>${text}</p>`; //[cite: 1]
    alertBox.classList.add("show"); //[cite: 1]
}
function hideScanAlerts() {
    document.querySelectorAll(".scan-alert").forEach(el => { //[cite: 1]
        el.classList.remove("show"); //[cite: 1]
        setTimeout(() => el.remove(), 180); //[cite: 1]
    });
}
function playBeep(type) {
    const AudioContext = window.AudioContext || window.webkitAudioContext; //[cite: 1]
    if (!AudioContext) return; //[cite: 1]
    const ctx = new AudioContext(); //[cite: 1]
    const osc = ctx.createOscillator(); //[cite: 1]
    const gainNode = ctx.createGain(); //[cite: 1]
    osc.connect(gainNode); //[cite: 1]
    gainNode.connect(ctx.destination); //[cite: 1]
    if (type === "success") { //[cite: 1]
        osc.type = "sine"; //[cite: 1]
        osc.frequency.setValueAtTime(800, ctx.currentTime); //[cite: 1]
        gainNode.gain.setValueAtTime(0.1, ctx.currentTime); //[cite: 1]
        osc.start(); //[cite: 1]
        osc.stop(ctx.currentTime + 0.08); //[cite: 1]
    } else {
        osc.type = "sawtooth"; //[cite: 1]
        osc.frequency.setValueAtTime(200, ctx.currentTime); //[cite: 1]
        gainNode.gain.setValueAtTime(0.1, ctx.currentTime); //[cite: 1]
        osc.start(); //[cite: 1]
        osc.stop(ctx.currentTime + 0.25); //[cite: 1]
    }
}
function showToast(message, type) {
    if (!type) type = "success"; //[cite: 1]
    const toast = document.getElementById("toast"); //[cite: 1]
    if (!toast) return; //[cite: 1]
    toast.innerText = message; //[cite: 1]
    if (type === "warning") toast.style.borderColor = "var(--warning)"; //[cite: 1]
    else if (type === "error") toast.style.borderColor = "var(--danger)"; //[cite: 1]
    else toast.style.borderColor = "var(--success)"; //[cite: 1]
    toast.className = "toast show " + type; //[cite: 1]
    setTimeout(function() {
        toast.className = "toast"; //[cite: 1]
        toast.style.borderColor = ""; //[cite: 1]
    }, 2800); //[cite: 1]
}
window.addEventListener("online", () => {
    updateTopStatusBar(); //[cite: 1]
    flushPendingQueue(); //[cite: 1]
});
window.addEventListener("offline", updateTopStatusBar); //[cite: 1]
document.addEventListener("DOMContentLoaded", () => {
    autoHealLocalStorage(); //[cite: 1]
    requestPersistentStorage(); //[cite: 1]
    renderBiometricLoginButtons(); //[cite: 1]
    updateTopStatusBar(); //[cite: 1]
    flushPendingQueue(); //[cite: 1]
    if ("serviceWorker" in navigator) { //[cite: 1]
        window.addEventListener("load", () => { //[cite: 1]
            navigator.serviceWorker.register("./sw.js").catch(err => console.log("SW error:", err)); //[cite: 1]
        });
    }
});