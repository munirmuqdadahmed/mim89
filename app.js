// ==========================================
// app.js - MIM89 FAST FOOD - v32.0
// الجزء 1: الأساسيات + Firebase + الأمان + PIN
// ==========================================

// منع القائمة عند الضغط بالزر الأيمن
document.addEventListener('contextmenu', event => event.preventDefault());

// منع اختصارات أدوات المطورين
document.addEventListener('keydown', event => {
    if (
        event.key === 'F12' ||
        (event.ctrlKey && event.shiftKey && ['I','J','C'].includes(event.key.toUpperCase())) ||
        (event.ctrlKey && event.key.toUpperCase() === 'U')
    ) { event.preventDefault(); }
});

const MIM89_VERSION     = "1100";
const MIM89_APP_VERSION = '1844';

/* ==========================================
   المتغيرات العامة
   ========================================== */
let db                      = null;
let auth                    = null; // 🛠️ كان مفقوداً - سبب خطأ "Can't find variable: auth" بنظام VIP
// 🆕 القيمة الخاصة اللي تعني "الطلب متاح لأي سائق يستلمه" بدل تخصيصه
// لسائق معيّن - نظام حوض الطلبات المشترك
const OPEN_DRIVER_POOL_MARKER = 'حوض_السواق_المفتوح';
let activeCashierUser       = null;
let posCart                 = [];
let selectedPosOrderType    = 'dine_in';
let selectedPosPaymentMethod= 'cash';
let activeDiscountType      = null;
let posDiscountAmount       = 0;
let currentPercentValue     = 0;
let cart                    = [];
let activePendingPrintOrder = null;
let lastCompletedOrder      = null;
let isCustomerPrinted       = false;
let isKitchenPrinted        = false;
let currentUploadedBase64   = "";
let currentDetailItem       = null;
let currentPosCategory      = 'all';

/* ==========================================
   🔐 نظام PIN الأمان الموحد
   ========================================== */

// إنشاء لوحة PIN لمسية
function createPinOverlay(opts) {
    const {
        title      = 'تأكيد الهوية',
        subtitle   = 'أدخل رمز المرور',
        logo       = '🔐',
        pinLength  = 4,
        onSuccess,
        onCancel,
        validateFn  // دالة تتحقق من صحة الرمز
    } = opts;

    // إزالة أي لوحة سابقة
    const old = document.getElementById('_pinOverlay');
    if (old) old.remove();

    const overlay = document.createElement('div');
    overlay.id = '_pinOverlay';
    overlay.className = 'pin-overlay';

    overlay.innerHTML = `
        <div class="pin-card">
            <div class="pin-logo">${logo}</div>
            <h2>${title}</h2>
            <p>${subtitle}</p>
            <div class="pin-dots" id="_pinDots">
                ${Array(pinLength).fill('<span class="pin-dot"></span>').join('')}
            </div>
            <div class="pin-keypad">
                <button class="pin-key" data-n="3">3</button>
                <button class="pin-key" data-n="2">2</button>
                <button class="pin-key" data-n="1">1</button>
                <button class="pin-key" data-n="6">6</button>
                <button class="pin-key" data-n="5">5</button>
                <button class="pin-key" data-n="4">4</button>
                <button class="pin-key" data-n="9">9</button>
                <button class="pin-key" data-n="8">8</button>
                <button class="pin-key" data-n="7">7</button>
                <button class="pin-key pin-enter" data-n="enter">✓</button>
                <button class="pin-key" data-n="0">0</button>
                <button class="pin-key pin-clear" data-n="clear">⌫</button>
            </div>
            <div class="pin-error-msg" id="_pinError"></div>
            ${onCancel ? '<button onclick="closePinOverlay()" style="margin-top:12px; background:none; border:none; color:#666; font-size:0.8rem; cursor:pointer; font-family:Tajawal,sans-serif;">إلغاء</button>' : ''}
        </div>
    `;

    document.body.appendChild(overlay);

    let entered = '';

    function updateDots() {
        const dots = document.querySelectorAll('#_pinDots .pin-dot');
        dots.forEach((d, i) => {
            d.classList.toggle('filled', i < entered.length);
            d.classList.remove('error');
        });
        document.getElementById('_pinError').innerText = '';
    }

    function showError(msg) {
        const dots = document.querySelectorAll('#_pinDots .pin-dot');
        dots.forEach(d => {
            d.classList.remove('filled');
            d.classList.add('error');
        });
        document.getElementById('_pinError').innerText = msg;
        setTimeout(() => {
            dots.forEach(d => d.classList.remove('error'));
            entered = '';
            updateDots();
        }, 900);
    }

    function handleKey(n) {
        if (n === 'clear') {
            entered = entered.slice(0, -1);
            updateDots();
            return;
        }
        if (n === 'enter') {
            if (entered.length < 1) return;
            if (validateFn) {
                const result = validateFn(entered);
                if (result === true) {
                    closePinOverlay();
                    if (onSuccess) onSuccess();
                } else {
                    showError(result || 'رمز خاطئ!');
                }
            }
            return;
        }
        if (entered.length >= pinLength) return;
        entered += String(n);
        updateDots();

        // إذا اكتمل الرمز يُرسل تلقائياً
        if (entered.length === pinLength) {
            setTimeout(() => handleKey('enter'), 180);
        }
    }

    overlay.querySelectorAll('.pin-key').forEach(btn => {
        btn.addEventListener('click', () => {
            btn.classList.add('pressed');
            setTimeout(() => btn.classList.remove('pressed'), 150);
            handleKey(btn.dataset.n);
        });
        btn.addEventListener('touchstart', e => {
            e.preventDefault();
            btn.classList.add('pressed');
        }, { passive: false });
        btn.addEventListener('touchend', e => {
            e.preventDefault();
            btn.classList.remove('pressed');
            handleKey(btn.dataset.n);
        }, { passive: false });
    });

    // دعم لوحة المفاتيح الفعلية
    overlay._keyHandler = (e) => {
        if (e.key >= '0' && e.key <= '9') handleKey(e.key);
        else if (e.key === 'Enter')     handleKey('enter');
        else if (e.key === 'Backspace') handleKey('clear');
        else if (e.key === 'Escape' && onCancel) closePinOverlay();
    };
    document.addEventListener('keydown', overlay._keyHandler);
}

function closePinOverlay() {
    const overlay = document.getElementById('_pinOverlay');
    if (overlay) {
        document.removeEventListener('keydown', overlay._keyHandler);
        overlay.remove();
    }
}

// طلب PIN المالك قبل عملية حساسة
function requireOwnerPin(actionName, onApproved) {
    createPinOverlay({
        title:    'تأكيد المالك مطلوب',
        subtitle: 'أدخل رمز المالك للموافقة على: ' + actionName,
        logo:     '🔒',
        pinLength: 6,
        onSuccess: onApproved,
        onCancel:  true,
        validateFn: (pin) => {
            if (verifySystemPassword('costing', pin) ||
                verifySystemPassword('admin', pin)) {
                logAudit('موافقة المالك', { action: actionName });
                return true;
            }
            return 'رمز المالك غير صحيح!';
        }
    });
}

// طلب PIN الأدمن
function requireAdminPin(actionName, onApproved) {
    createPinOverlay({
        title:    'تأكيد الأدمن',
        subtitle: 'أدخل رمز الأدمن للمتابعة',
        logo:     '🛡️',
        pinLength: 4,
        onSuccess: onApproved,
        onCancel:  true,
        validateFn: (pin) => {
            if (verifySystemPassword('admin', pin)) return true;
            return 'رمز الأدمن غير صحيح!';
        }
    });
}

/* ==========================================
   🔥 Firebase والاتصال السحابي
   ========================================== */
const DEFAULT_DATA = {
    passwords: {
        admin:     "1234",
        inventory: "2345",
        costing:   "9999",
        cashier:   "1111"
    },
    printerSettings: {
        enableIpPrinting: true,
        cashierIp:  "192.168.0.218",
        kitchen1Ip: "192.168.0.200",
        kitchen2Ip: "",
        port:       "9100"
    },
    // 🧾 تصميم فاتورة الزبون - قابل للتحكم الكامل من الأدمن
    invoiceDesign: {
        restaurantName:   "MIM89 FAST FOOD",
        addressLine:      "بغداد - حي القاهرة",
        footerText:       "شكراً لزيارتكم 🍔",
        footerSize:       "normal", // "normal" أو "big" - يُفضّل normal للنصوص الطويلة
        logoDataUrl:      "",
        paperWidth:       "80",   // "58" أو "80" (مم)
        showLogo:         false,
        showAddress:      true,
        showPhone:        true,
        showCustomerName: true,
        showDriverArea:   true,
        showOrderNotes:   true,
        showItemNotes:    true,
        customExtraLine:  "", // 🆕 سطر إضافي حر (رقم هاتف المحل، رقم ضريبي...)
        customerCopy:     "all" // all | delivery | none
    },
    // 🆕 بانر إعلاني بالمينيو الإلكتروني - يتحكم فيه الأدمن بالكامل
    menuAnnouncement: {
        enabled:  false,
        title:    "لمناسبتكم... جاهزين! 🎉",
        subtitle: "نوفر لكم أفضل الأكلات للأعراس والمناسبات والتجمعات",
        phone1:   "",
        phone2:   "",
        theme:    "gold",
        fromDate: "",
        toDate:   "",
        callBtn:  false
    },
    cashiers: [
        { id: "c1", name: "الكاشير الرئيسي", pin: "1111" }
    ],
    employees: [],
    drivers:   [],
    quickKitchenNotes: [
        "بدون ثوم 🧄",
        "سبايسي 🌶️",
        "صوص زيادة 🧀",
        "بدون مخلل 🥒"
    ],
    categories: [
        { id: 1, name: "🔥 العروض المميزة" },
        { id: 2, name: "🥩 بركر لحم" },
        { id: 3, name: "🍗 بركر دجاج" },
        { id: 4, name: "🥪 قسم الساندويش" },
        { id: 5, name: "🍚 قسم الريزو" },
        { id: 6, name: "🍗 قسم الكنتاكي" },
        { id: 7, name: "🍟 قسم الفنكر" },
        { id: 8, name: "🌯 قسم الشاورما" },
        { id: 9, name: "🥣 الصوصات والمقبلات" },
        { id: 10, name: "➕ قسم الإضافات" }
    ],
    deliveryAreas: [
        { name: "القاهرة",  price: 0    },
        { name: "البنوك",   price: 2000 },
        { name: "الأعظمية",price: 3000 },
        { name: "الشعب",   price: 2500 }
    ],
    inventory: [],
    items:     []
};

// 🔥 تهيئة Firebase
let firebaseAuthReadyPromise = Promise.resolve();

// 🔒🛠️ صفحات الطاقم (أدمن/كاشير/سائق/موظف/خزينة/مخزن) تشتغل فقط بحساب إيميل
// حقيقي. سابقاً كان التطبيق يسجّل دخول "مجهول" تلقائياً بكل صفحة، فيستبدل
// جلسة الموظف ويشغّل المزامنة بتوكن مرفوض من قواعد الحماية → ما تظهر بيانات
// وما يحفظ شي (خصوصاً بعد تحديث الصفحة على الموبايل).
// ملاحظة: GitHub Pages يفتح الصفحة بدون .html أيضاً (mim89.com/admin) - فلازم الكشف
// يشتغل بالحالتين، وإلا تُعامل الصفحة كعامة وتبدأ بدخول مجهول ويفشل كل شي.
const IS_STAFF_PAGE = /\/(admin|cashier|driver|employee|costing|inventory)\d*(\.html)?\/?$/i
    .test(((typeof location !== 'undefined' && location.pathname) || ''));
const IS_DRIVER_PAGE = /\/driver\d*(\.html)?\/?$/i.test(location.pathname);

try {
    const firebaseConfig = {
        apiKey:            "AIzaSyAGpEDu0Sm2zG0AcG31XnudmC7wLsipqvI",
        authDomain:        "mim89-ff938.firebaseapp.com",
        projectId:         "mim89-ff938",
        storageBucket:     "mim89-ff938.firebasestorage.app",
        messagingSenderId: "8207632733",
        appId:             "1:8207632733:web:49cd53fe5dbf26216b80b4",
        measurementId:     "G-D9GK0G77ZD"
    };

    if (typeof firebase !== 'undefined') {
        if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
        db = firebase.firestore();

        // 🆕🛠️ إصلاح جذري جداً: الاتصال الافتراضي لفايرستور (WebChannel
        // Streaming) بعض شبكات الموبايل/الاتصال بالعراق تحجبه أو "تعلّقه"
        // بصمت تام - بدون أي خطأ صريح، الاتصال يضل معلّق للأبد وما توصل
        // ولا بيانات ولا رسالة خطأ (بالضبط الأعراض اللي شفناها: يشتغل زين
        // بالواي فاي/الحاسوب، ويعلّق للأبد على بيانات الموبايل). الحل
        // القياسي المعروف لفايرستور: نجبره يكتشف تلقائياً ويستخدم
        // "Long Polling" (طلبات HTTP عادية متكررة) بدل الاتصال المباشر
        // المستمر لما يكتشف إن الشبكة تمنع الأخير - يشتغل بكل الحالات.
        try {
            db.settings({ experimentalAutoDetectLongPolling: true, merge: true });
        } catch (e) {
            console.warn('Firestore long-polling settings error:', e);
        }

        // 🔒 إصلاح أمني مهم جداً: تسجيل دخول "مجهول" (Anonymous Auth)
        // تلقائي وشفاف تماماً - ما يحتاج الموظف يسوي أي شي إضافي، ونفس
        // شاشات PIN القديمة تضل تشتغل بالضبط زي ما هي. لكن هذا يسمح لقواعد
        // حماية Firestore تشترط "لازم تكون مسجّل دخول (ولو مجهول)" بدل ما
        // تكون مفتوحة بالكامل لأي حد بالعالم بدون أي شرط إطلاقاً.
        if (typeof firebase.auth === 'function') {
            auth = firebase.auth(); // 🛠️ كان مفقوداً - يحتاجه نظام VIP
            // 🛠️ إصلاح جذري خطير جداً: signInAnonymously() كان بدون أي
            // مهلة زمنية - لو "تعلّق" (مو فشل بصراحة، بس ضل معلّق بدون
            // رد لأي سبب شبكي، خصوصاً لو فيه حجب/بطء على نطاقات جوجل
            // تحديداً حتى لو باقي الإنترنت شغّال زين) كان كل شي بالتطبيق
            // ينتظره يضل معلّق للأبد - مهما أعاد الزبون تحميل الصفحة،
            // نفس التعليق يتكرر بلا نهاية. الحل: مهلة 8 ثواني كحد أقصى،
            // نكمل بعدها عادي بدل الانتظار الأبدي.
            if (IS_STAFF_PAGE) {
                // صفحة طاقم: ننتظر مستخدم حقيقي (غير مجهول) - بدون أي دخول مجهول
                firebaseAuthReadyPromise = new Promise(resolve => {
                    const unsub = firebase.auth().onAuthStateChanged(u => {
                        if (u && !u.isAnonymous) { try { unsub(); } catch (_) {} resolve(u); }
                    });
                });
            } else {
                const authTimeout = new Promise(resolve =>
                    setTimeout(() => resolve('timeout'), 8000)
                );
                firebaseAuthReadyPromise = Promise.race([
                    firebase.auth().signInAnonymously().catch(err => {
                        console.warn('⚠️ تعذّر تسجيل الدخول المجهول بفايربيس:', err);
                    }),
                    authTimeout
                ]);
            }
        }

        if (localStorage.getItem('mim89_disable_persistence') !== '1') {
            db.enablePersistence({ synchronizeTabs: true }).catch(err => {
                console.log("Persistence:", err.code);
            });
        }
    }
} catch (e) {
    console.warn("Firebase init error:", e);
}


/* ==========================================
   📱 صفحات الطاقم على شبكات الموبايل: قراءة/كتابة بـ REST مباشر
   ------------------------------------------
   قناة مكتبة فايرستور (SDK) تتعلق بصمت على بعض شبكات الموبايل (iPhone /
   شبكات العراق)، فتبقى الأصناف 0 ولا تنحفظ التعديلات. هنا نسحب البيانات
   الأساسية بـ fetch عادي بعد تسجيل دخول الموظف، ونكرر أي كتابة تتأخر
   بنفس الطريقة (idempotent: نفس البيانات لو وصلت الكتابتين).
   ========================================== */
const STAFF_REST_SYNC_KEYS = [
    'sys_categories', 'sys_working_hours', 'sys_areas', 'sys_out_of_stock',
    'sys_coupons', 'sys_cashiers', 'sys_drivers', 'sys_quick_kitchen_notes',
    'sys_invoice_design', 'sys_menu_announcement', 'sys_menu_price_display', 'sys_employees', 'sys_attendance',
    'sys_combo_deals', 'sys_delivery_platforms', 'sys_customers', 'sys_loyalty_settings',
    'sys_fixed_expenses', 'sys_printer_settings', 'sys_employee_requests',
    'sys_employee_settings', 'sys_employee_deductions', 'sys_wa_templates'
];

async function restListCollectionAll(collection) {
    if (!auth || !auth.currentUser) throw new Error('لا يوجد مستخدم مسجّل');
    const token = await auth.currentUser.getIdToken();
    let out = [], pageToken = '';
    do {
        const url = 'https://firestore.googleapis.com/v1/projects/' + MIM89_FIRESTORE_PROJECT_ID +
            '/databases/(default)/documents/' + collection + '?pageSize=300' +
            (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : '');
        const res = await fetch(url, { headers: { 'Authorization': 'Bearer ' + token } });
        if (!res.ok) throw new Error('HTTP ' + res.status + ' (' + collection + ')');
        const data = await res.json();
        (data.documents || []).forEach(doc => {
            const docId = doc.name.split('/').pop();
            out.push({ docId, fields: firestoreRestFieldsToJs(doc.fields) });
        });
        pageToken = data.nextPageToken || '';
    } while (pageToken);
    return out;
}

let staffRestPullBusy = false;
async function staffRestPull() {
    if (!IS_STAFF_PAGE || staffRestPullBusy) return false;
    staffRestPullBusy = true;
    let changed = false;
    try {
        // الأصناف
        try {
            const docs = await restListCollectionAll('menu_items');
            if (docs.length > 0) {
                const items = docs.map(d => ({
                    ...d.fields, docId: d.docId, id: d.fields.id || d.docId,
                    categoryId: cleanPrice(d.fields.categoryId || d.fields.catId || d.fields.category || 1)
                }));
                const txt = JSON.stringify(items);
                window.mim89Mem = window.mim89Mem || {};
                let stored = false;
                try { localStorage.setItem('sys_items', txt); stored = true; } catch (_) {}
                if (stored) { delete window.mim89Mem['sys_items']; }
                else { window.mim89Mem['sys_items'] = txt; }   // الذاكرة ممتلئة: نعتمد المؤقتة
                changed = true;
                window.mim89StaffSyncInfo = 'REST أصناف ' + items.length +
                    (stored ? ' ✓' : ' (ذاكرة الجهاز ممتلئة - مؤقت)');
            } else {
                window.mim89StaffSyncInfo = 'REST: ماكو أصناف';
            }
        } catch (e) {
            console.warn('REST menu_items:', e);
            window.mim89StaffSyncInfo = 'REST ✗ ' + (e && e.message ? e.message : e);
        }

        // الإعدادات المشتركة (system_store)
        try {
            const docs = await restListCollectionAll('system_store');
            docs.forEach(d => {
                const content = d.fields && d.fields.content;
                if (!content) return;
                if (d.docId === 'sys_passwords') {
                    const cloudTs = cleanPrice(d.fields.updatedAt);
                    const localTs = cleanPrice(localStorage.getItem('sys_passwords_ts'));
                    if (cloudTs > localTs) {
                        localStorage.setItem('sys_passwords', content);
                        localStorage.setItem('sys_passwords_ts', String(cloudTs));
                    }
                    return;
                }
                if (STAFF_REST_SYNC_KEYS.indexOf(d.docId) === -1) return;
                if (localStorage.getItem(d.docId) !== content) {
                    try { localStorage.setItem(d.docId, content); changed = true; } catch (_) {}
                }
            });
        } catch (e) { console.warn('REST system_store:', e); }

        localStorage.setItem('mim89_last_pull', String(Date.now()));
        if (typeof renderStatusBadge === 'function') renderStatusBadge();
        if (changed && typeof refreshActiveUI === 'function') {
            try { refreshActiveUI(true); } catch (_) {}
        }
    } finally {
        staffRestPullBusy = false;
    }
    return changed;
}

// عند الرجوع للتبويب (مثلاً تطبيق ثاني ثم رجعت) نحدّث - بحد أدنى دقيقتين
(function () {
    if (!IS_STAFF_PAGE || typeof document === 'undefined') return;
    let lastRun = 0;
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) return;
        if (!auth || !auth.currentUser || auth.currentUser.isAnonymous) return;
        if (Date.now() - lastRun < 120000) return;
        lastRun = Date.now();
        staffRestPull().catch(() => {});
    });
})();

// كتابات SDK اللي تتأخر أكثر من 6 ثواني تتكرر عبر REST (set / delete)
(function installStaffRestWriteFallback() {
    if (!IS_STAFF_PAGE) return;
    try {
        if (typeof firebase === 'undefined' || !firebase.firestore ||
            !firebase.firestore.DocumentReference) return;
        const DR = firebase.firestore.DocumentReference.prototype;
        if (DR.__mim89Patched) return;
        DR.__mim89Patched = true;

        const origSet = DR.set, origDelete = DR.delete;

        DR.set = function (data, options) {
            const p = origSet.call(this, data, options);
            const parts = String(this.path || '').split('/');
            if (parts.length === 2) {
                let settled = false;
                p.then(() => { settled = true; }, () => { settled = true; });
                setTimeout(() => {
                    if (settled) return;
                    restSetDocument(parts[0], parts[1], data, !!(options && options.merge))
                        .then(() => console.log('✅ كتابة REST بديلة:', this.path))
                        .catch(e => console.warn('REST write fallback failed:', this.path, e));
                }, 6000);
            }
            return p;
        };

        DR.delete = function () {
            const p = origDelete.call(this);
            const parts = String(this.path || '').split('/');
            if (parts.length === 2) {
                let settled = false;
                p.then(() => { settled = true; }, () => { settled = true; });
                setTimeout(async () => {
                    if (settled) return;
                    try {
                        const token = await auth.currentUser.getIdToken();
                        await fetch('https://firestore.googleapis.com/v1/projects/' +
                            MIM89_FIRESTORE_PROJECT_ID + '/databases/(default)/documents/' +
                            parts[0] + '/' + encodeURIComponent(parts[1]),
                            { method: 'DELETE', headers: { 'Authorization': 'Bearer ' + token } });
                    } catch (e) { console.warn('REST delete fallback failed:', e); }
                }, 6000);
            }
            return p;
        };
    } catch (e) { console.warn('install REST write fallback:', e); }
})();

/* ==========================================
   🧮 دوال المساعدة
   ========================================== */

// 🛠️ إصلاح: cleanPrice تحافظ على الكسور العشرية
function cleanPrice(val) {
    if (val === null || val === undefined) return 0;
    if (typeof val === 'number') return isNaN(val) ? 0 : val;
    // تحويل الأرقام العربية
    let str = String(val)
        .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
        .replace(/[^0-9.]/g, '');
    // نحتفظ بأول نقطة عشرية فقط
    const parts = str.split('.');
    if (parts.length > 2) str = parts[0] + '.' + parts.slice(1).join('');
    const num = parseFloat(str);
    return isNaN(num) ? 0 : num;
}

// 🆕 استخراج {lat, lng} من رابط خرائط جوجل ملصق (يدعم أشكال الروابط
// الشائعة: ?q=lat,lng أو destination=lat,lng أو حتى أرقام مباشرة)
function parseGpsLinkToLatLng(text) {
    if (!text || !text.trim()) return null;
    // 🛠️ نجرب عدة صيغ شائعة لروابط جوجل مابس (مو بس صيغة وحدة)
    const patterns = [
        /@(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)/,           // .../@25.276,55.296,17z
        /q=(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)/,           // ?q=25.276,55.296
        /ll=(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)/,          // ?ll=25.276,55.296
        /(-?\d{1,3}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/        // أي رقمين مفصولين بفاصلة
    ];
    for (const pattern of patterns) {
        const match = String(text).match(pattern);
        if (match) {
            const lat = parseFloat(match[1]);
            const lng = parseFloat(match[2]);
            if (!isNaN(lat) && !isNaN(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
                return { lat, lng };
            }
        }
    }
    return null;
}

// 🆕 يتعرف على الروابط المختصرة (maps.app.goo.gl، goo.gl/maps) اللي ما
// تحتوي إحداثيات بالرابط نفسه إطلاقاً - تحتاج فتحها بالمتصفح للحصول
// على الرابط الكامل، ما يكدر يقرأها أي كود مباشرة بدون فتحها فعلياً
function isShortenedMapsLink(text) {
    return /maps\.app\.goo\.gl|goo\.gl\/maps/i.test(String(text || ''));
}

// قراءة قسم الصنف
function getItemCategory(item) {
    if (!item) return 0;
    const raw = item.categoryId !== undefined ? item.categoryId
              : item.catId      !== undefined ? item.catId
              : item.category;
    return cleanPrice(raw);
}

// تطبيع الأسماء العربية للبحث
function normalizeArabicArea(str) {
    if (!str) return '';
    return str.toString()
        .replace(/[أإآ]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/^ال/, '')
        .trim()
        .toLowerCase();
}

// تحديد اليوم الحقيقي للعمل (الشيفت الليلي)
const BUSINESS_DAY_CUTOFF_HOUR = 6;

function getBusinessDayString(dateObj) {
    // 🛠️ إصلاح: نستخدم توقيت بغداد (UTC+3) وليس UTC
    const d = dateObj ? new Date(dateObj) : new Date();
    const baghdadOffset = 3 * 60;
    const localOffset   = d.getTimezoneOffset();
    const baghdadTime   = new Date(d.getTime() + (baghdadOffset + localOffset) * 60000);

    if (baghdadTime.getHours() < BUSINESS_DAY_CUTOFF_HOUR) {
        baghdadTime.setDate(baghdadTime.getDate() - 1);
    }
    const y  = baghdadTime.getFullYear();
    const m  = String(baghdadTime.getMonth() + 1).padStart(2, '0');
    const dd = String(baghdadTime.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + dd;
}

function getTodayString() {
    return getBusinessDayString();
}

/* ==========================================
   💾 قراءة وكتابة البيانات المحلية
   ========================================== */
// 🔒 أمان: الطلبات والزبائن ممكن تجي من المينيو الإلكتروني العام (أي واحد
// بالإنترنت، أو برنامج آلي، يگدر يكتب اسم أو ملاحظة). كانت تنعرض بالشاشة كـ
// HTML مباشرة، فاسم مثل <img onerror=...> يشغّل كود بجهاز الكاشير أو الأدمن
// وهو مسجّل دخول. هسه نشيل رموز الـ HTML من كل نص جاي من برّا قبل ما ينعرض.
const MIM89_EXTERNAL_KEYS = ['sys_completed_orders', 'sys_live_orders', 'sys_customers', 'sys_vip_members',
                             'sys_employee_requests', 'sys_attendance'];
function mim89SafeText(v) {
    return String(v).replace(/[<>`\\]/g, '').replace(/"/g, '״').replace(/'/g, '’');
}
function mim89Sanitize(v, depth) {
    depth = depth || 0;
    if (depth > 6 || v === null || v === undefined) return v;
    if (typeof v === 'string') return /[<>"'`\\]/.test(v) ? mim89SafeText(v) : v;
    if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) v[i] = mim89Sanitize(v[i], depth + 1); return v; }
    if (typeof v === 'object') { for (const k in v) v[k] = mim89Sanitize(v[k], depth + 1); return v; }
    return v;
}
window.mim89Sanitize = mim89Sanitize;

// 🔗 فواتير "المينيو الإلكتروني التلقائية" التي دُمجت مع فاتورة الكاشير (منع التكرار):
// تبقى بالسحابة موسومة mergedInto (لا تُحذف - يمكن التراجع) لكنها لا تُحسب ولا تُعرض
function mim89MergedIds() {
    try { return JSON.parse(localStorage.getItem('mim89_merged_ids') || '[]') || []; } catch (_) { return []; }
}
function mim89DropMergedOrders(list) {
    const ids = mim89MergedIds();
    return list.filter(o => o && !o.mergedInto && !(ids.length && ids.indexOf(String(o.id)) >= 0));
}

function getData(key) {
    try {
        let out;
        // نسخة بالذاكرة المؤقتة (لما localStorage يمتلئ، مثل iPhone مع صور الأصناف)
        if (window.mim89Mem && window.mim89Mem[key] !== undefined)
            out = JSON.parse(window.mim89Mem[key]);
        else {
            const data = localStorage.getItem(key);
            out = data ? JSON.parse(data) : [];
        }
        if (key === 'sys_completed_orders' && Array.isArray(out)) out = mim89DropMergedOrders(out);
        return MIM89_EXTERNAL_KEYS.indexOf(key) >= 0 ? mim89Sanitize(out) : out;
    } catch (e) {
        return [];
    }
}

// 📛 المفاتيح التي لا تُرفع كمستند واحد (كبيرة الحجم)
const NEVER_PUSH_WHOLE = [
    'sys_completed_orders',
    'sys_live_orders',
    'sys_items'
];

// 🛟 حفظ آمن مع معالجة امتلاء الذاكرة
function safeLocalSet(key, jsonText) {
    try {
        localStorage.setItem(key, jsonText);
        return { ok: true };
    } catch (e) {
        const isQuota = e && (
            e.name === 'QuotaExceededError' ||
            e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
            String(e).includes('quota')
        );
        if (!isQuota) return { ok: false, error: e, quota: false };

        console.warn('⚠️ ذاكرة ممتلئة — جاري تحرير مساحة...');

        // تقليص الفواتير - 🛠️ نحذف المؤكدة الرفع للسحابة أولاً، ونحمي
        // غير المزامنة قدر الإمكان حتى بحالة الطوارئ هذي
        try {
            const orders = JSON.parse(localStorage.getItem('sys_completed_orders') || '[]');
            if (Array.isArray(orders) && orders.length > 150) {
                const synced   = orders.filter(o => o._cloudSynced);
                const unsynced = orders.filter(o => !o._cloudSynced);
                const kept = unsynced.concat(synced).slice(0, Math.max(150, unsynced.length));
                localStorage.setItem('sys_completed_orders', JSON.stringify(kept));
            }
        } catch (_) {}

        // تقليص الشيفتات
        try {
            const arch = JSON.parse(localStorage.getItem('sys_shift_archive') || '[]');
            if (Array.isArray(arch) && arch.length > 30) {
                localStorage.setItem('sys_shift_archive', JSON.stringify(arch.slice(0, 30)));
            }
        } catch (_) {}

        try { localStorage.removeItem('sys_live_orders'); } catch (_) {}

        // محاولة ثانية
        try {
            localStorage.setItem(key, jsonText);
            return { ok: true, freed: true };
        } catch (_) {
            // حذف صور base64 المحلية (تبقى بالسحابة)
            try {
                const items = JSON.parse(localStorage.getItem('sys_items') || '[]');
                const light = items.map(it => {
                    const c = { ...it };
                    // 🛡️ لا نحذف الصورة إلا إذا تأكدنا أنها مرفوعة للسحابة
                    if (typeof c.image === 'string' &&
                        c.image.startsWith('data:') &&
                        c._imageUploaded) {
                        c.image = '';
                    }
                    return c;
                });
                localStorage.setItem('sys_items', JSON.stringify(light));
                localStorage.setItem(key, jsonText);
                return { ok: true, freed: true, droppedImages: true };
            } catch (e4) {
                return { ok: false, error: e4, quota: true };
            }
        }
    }
}

function setData(key, val) {
    const res = safeLocalSet(key, JSON.stringify(val));
    if (!res.ok && res.quota) {
        alert('⚠️ ذاكرة المتصفح ممتلئة!\nافتح الأدمن ← النسخ الاحتياطي ← تنظيف الذاكرة.');
    }
    if (db && NEVER_PUSH_WHOLE.indexOf(key) === -1) {
        try {
            db.collection("system_store").doc(key)
                .set({ content: JSON.stringify(val), updatedAt: Date.now() })
                .catch(err => {
                    console.error("Cloud setData error [" + key + "]:", err);
                    if (typeof showCloudErrorBanner === 'function')
                        showCloudErrorBanner(translateFirestoreError(err, 'system_store/' + key));
                });
        } catch (_) {}
    }
}

/* ==========================================
   🔑 كلمات المرور والتحقق
   ========================================== */
function getSystemPassword(type) {
    const sysPasses = getData('sys_passwords') || {};
    return sysPasses[type] || DEFAULT_DATA.passwords[type] || '1234';
}

function verifySystemPassword(type, input) {
    const entered = String(input || '').trim();
    if (!entered) return false;

    const all      = getData('sys_passwords') || {};
    const saved    = all[type];
    const fallback = (DEFAULT_DATA.passwords || {})[type];

    if (saved    && entered === String(saved))    return true;
    if (all.admin && entered === String(all.admin)) return true;

    // مفتاح طوارئ: 🔒 كان يشتغل دائماً بأي جهاز ما تأشر بيه "تعطيل"، يعني الرمز
    // الافتراضي (1234...) يفتح صلاحيات المدير حتى بعد ما غيّرت الرمز. هسه يشتغل
    // بس إذا ماكو رمز محفوظ أصلاً لهذا النوع ولا رمز مدير.
    const hasCustom = !!(saved || all.admin);
    if (!hasCustom && localStorage.getItem('mim89_disable_recovery') !== '1') {
        if (fallback && entered === String(fallback)) return true;
    }
    return false;
}

async function updateAllSystemPasswords() {
    const adminPass   = document.getElementById('newAdminPass')?.value.trim();
    const costingPass = document.getElementById('newCostingPass')?.value.trim();
    const invPass     = document.getElementById('newInvPass')?.value.trim();
    const cashierPass = document.getElementById('newCashierPass')?.value.trim();

    if (!adminPass && !costingPass && !invPass && !cashierPass)
        return alert("⚠️ لم تُدخل أي رمز جديد.");

    const weak = ['0000','1111','1234','4321','0000','9999'];
    for (const p of [adminPass,costingPass,invPass,cashierPass].filter(Boolean)) {
        if (p.length < 4) return alert('⚠️ الرمز يجب أن يكون 4 أرقام على الأقل.');
        if (weak.includes(p)) return alert('⚠️ الرمز "' + p + '" ضعيف جداً. اختر رمزاً أصعب.');
    }

    let passes = getData('sys_passwords') || {};
    if (adminPass)   passes.admin     = adminPass;
    if (costingPass) passes.costing   = costingPass;
    if (invPass)     passes.inventory = invPass;
    if (cashierPass) passes.cashier   = cashierPass;

    const savedTs = Date.now();
    localStorage.setItem('sys_passwords', JSON.stringify(passes));
    localStorage.setItem('sys_passwords_ts', String(savedTs));

    let cloudOk = false;
    if (db) {
        try {
            await db.collection("system_store").doc('sys_passwords')
                .set({ content: JSON.stringify(passes), updatedAt: savedTs });
            cloudOk = true;
        } catch (e) { console.error(e); }
    }

    logAudit('تغيير كلمات المرور', { note: 'تم التغيير' });

    ['newAdminPass','newCostingPass','newInvPass','newCashierPass'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });

    alert(cloudOk
        ? '🔒 تم تحديث الرموز وحفظها على السحابة.'
        : '⚠️ حُفظت على هذا الجهاز فقط — تحقق من الإنترنت.');
}

/* ==========================================
   ☁️ المزامنة السحابية - مُصلحة
   ========================================== */

// 🛠️ إصلاح: نتحقق من fromCache قبل الكتابة
function setupCloudRealtimeSync() {
    if (!db) return;

    db.collection("menu_items").onSnapshot(
        { includeMetadataChanges: true },
        snapshot => {
            // تجاهل اللقطات الفارغة أو القادمة من الكاش
            if (snapshot.empty) return;
            if (snapshot.metadata && snapshot.metadata.fromCache) return;

            const cloudItems = [];
            snapshot.forEach(doc => {
                const data = doc.data();
                cloudItems.push({
                    ...data,
                    docId:      doc.id,
                    id:         data.id || doc.id,
                    categoryId: cleanPrice(data.categoryId || data.catId || data.category || 1)
                });
            });

            if (cloudItems.length > 0) {
                localStorage.setItem('sys_items', JSON.stringify(cloudItems));
                if (!isCashierBusy() && typeof refreshActiveUI === 'function')
                    refreshActiveUI();
            }
        },
        err => {
            console.error("خطأ مزامنة:", err);
            if (typeof showCloudErrorBanner === 'function')
                showCloudErrorBanner(translateFirestoreError(err, 'قراءة menu_items'));
        }
    );
}

function setupCategoriesRealtimeSync() {
    if (!db) return;
    db.collection("system_store").doc("sys_categories").onSnapshot(
        { includeMetadataChanges: true },
        docSnap => {
            if (!docSnap.exists) return;
            if (docSnap.metadata && docSnap.metadata.fromCache) return;
            try {
                const cats = JSON.parse(docSnap.data().content);
                if (Array.isArray(cats) && cats.length > 0) {
                    localStorage.setItem('sys_categories', JSON.stringify(cats));
                    if (!isCashierBusy() && typeof refreshActiveUI === 'function')
                        refreshActiveUI();
                }
            } catch (_) {}
        },
        err => console.log("خطأ مزامنة أقسام:", err)
    );
}

// 🆕🛠️ إصلاح جذري خطير جداً لاستهلاك حصة فايرستور اليومية: صفحة المينيو
// العام (index.html) كانت تشغّل initData()/pullLatestFromCloud() الكاملة
// بالضبط متلها متل شاشة الكاشير/الأدمن - يعني كل زبون يفتح المينيو
// (حتى لو بس يتصفح) كان يقرأ: كل الأصناف + آخر 400 فاتورة + 300 صرفية +
// 300 راتب + كلمات المرور + 18 مستند إعدادات داخلية (كاشيرية، سائقين،
// موظفين...) - أكثر من 1000 قراءة بأول فتح للصفحة بس، وتتكرر بالكامل كل
// 90 ثانية طول ما التبويب مفتوح بجوال الزبون. زبون وحد يسيب الصفحة مفتوحة
// شوي = مئات آلاف القراءات بمفرده، وهذا سبب انفجار الحصة المجانية اليومية
// حتى بدون أي "حمل قوي" حقيقي. الحل: مزامنة لحظية خفيفة جداً (Listeners)
// بس للإعدادات القليلة اللي المينيو العام فعلاً يحتاجها - بلا فواتير،
// بلا صرفيات، بلا رواتب، بلا كلمات مرور، بلا بيانات موظفين/سائقين إطلاقاً
// (هذا كمان يسكر ثغرة كانت تسرّب بيانات داخلية حساسة لمتصفح كل زبون).
const PUBLIC_MENU_SETTINGS_KEYS = [
    'sys_working_hours', 'sys_areas', 'sys_out_of_stock',
    'sys_coupons', 'sys_menu_announcement', 'sys_menu_price_display'
];
function setupPublicSettingsRealtimeSync() {
    if (!db) return;
    PUBLIC_MENU_SETTINGS_KEYS.forEach(key => {
        db.collection("system_store").doc(key).onSnapshot(
            { includeMetadataChanges: true },
            docSnap => {
                if (!docSnap.exists) return;
                if (docSnap.metadata && docSnap.metadata.fromCache) return;
                const data = docSnap.data();
                if (data && data.content) {
                    const before = localStorage.getItem(key);
                    if (before !== data.content) {
                        try { localStorage.setItem(key, data.content); } catch (_) {}
                        if (!isCashierBusy() && typeof refreshActiveUI === 'function')
                            refreshActiveUI();
                    }
                }
            },
            err => console.log("خطأ مزامنة إعدادات المينيو العام (" + key + "):", err)
        );
    });
}

// 🧾 مزامنة لحظية لتصميم الفاتورة (شعار / نصوص / إظهار-إخفاء)
// أي تعديل من الأدمن ينعكس فوراً على كل أجهزة الكاشير المتصلة
function setupInvoiceDesignRealtimeSync() {
    if (!db) return;
    db.collection("system_store").doc("sys_invoice_design").onSnapshot(
        { includeMetadataChanges: true },
        docSnap => {
            if (!docSnap.exists) return;
            if (docSnap.metadata && docSnap.metadata.fromCache) return;
            try {
                const design = JSON.parse(docSnap.data().content);
                if (design && typeof design === 'object') {
                    localStorage.setItem('sys_invoice_design', JSON.stringify(design));
                    if (typeof loadInvoiceDesignForm === 'function' &&
                        document.getElementById('tabInvoiceDesignControl'))
                        loadInvoiceDesignForm();
                }
            } catch (_) {}
        },
        err => console.log("خطأ مزامنة تصميم الفاتورة:", err)
    );
}

// قراءة إعدادات تصميم الفاتورة مع دمجها مع الافتراضي (احتياطاً لأي حقل ناقص)
function getInvoiceDesign() {
    const saved = getData('sys_invoice_design') || {};
    return Object.assign({}, DEFAULT_DATA.invoiceDesign, saved);
}

// 🛠️ محاذاة سطر نصي بعمودين (يسار/يمين) بعرض ثابت — لطباعة حرارية أحادية الخط
// هذا التنسيق (text عادي) هو الوحيد المضمون دعمه من جسر الطباعة
function padReceiptLine(leftText, rightText, width) {
    leftText  = String(leftText  === null || leftText  === undefined ? '' : leftText);
    rightText = String(rightText === null || rightText === undefined ? '' : rightText);
    width = width || 32;
    let left = leftText;
    const maxLeft = Math.max(1, width - rightText.length - 1);
    if (left.length > maxLeft) left = left.slice(0, Math.max(0, maxLeft - 1)) + '…';
    const gap = Math.max(1, width - left.length - rightText.length);
    return left + ' '.repeat(gap) + rightText;
}

// 🛠️ إصلاح: pullLatestFromCloud لا تكتب فوق تعديل محلي أحدث
async function pullLatestFromCloud() {
    if (!db) return { ok: false };
    let changed = false;

    // 🆕🛠️ إصلاح جذري خطير جداً إضافي لاستهلاك الحصة اليومية: الأصناف
    // والأقسام كانت تُقرأ هنا بالكامل (كل الأصناف + مستند الأقسام) من
    // جديد كل 90 ثانية، **بالإضافة** لمستمعين لحظيين (setupCloudRealtimeSync
    // و setupCategoriesRealtimeSync) شغالين بنفس الوقت على نفس البيانات
    // بالضبط - قراءة مكررة تماماً بلا أي داعي، من كل جهاز كاشير/أدمن/مخزن
    // مفتوح طول اليوم. المستمعين اللحظيين أصلاً يوفّرون البيانات فور
    // اتصالهم (onSnapshot يرجّع اللقطة الكاملة فوراً عند أول ربط) ويحدّثونها
    // تلقائياً بأي تغيير حقيقي بعدها - فحذف هذا الاستعلام المكرر هنا يوقف
    // هدر آلاف القراءات يومياً من كل جهاز موظف بدون أي خسارة وظيفية إطلاقاً.

    // الفواتير
    // 🛠️ إصلاح جذري خطير جداً لاستهلاك الحصة اليومية بفايرستور: كنا نعيد
    // جلب آخر 200-500 سجل (طلبات/صرفيات/رواتب) **كل دقيقة، للأبد**، من
    // كل جهاز مفتوح - هذا يستهلك عشرات آلاف القراءات يومياً من جهاز
    // واحد بس (كاشير مفتوح 12 ساعة = مئات آلاف القراءات)، ويفرغ الحصة
    // المجانية بسرعة. الحل: نفلتر بتاريخ حديث بس (آخر 3 أيام، يغطي
    // اليوم + هامش أمان لعبور منتصف الليل)، بدل جلب مئات السجلات
    // القديمة بلا داعي كل دورة تحديث.
    const recentCutoff = new Date();
    recentCutoff.setDate(recentCutoff.getDate() - 3);
    const recentCutoffStr = recentCutoff.toISOString().split('T')[0];

    try {
        let ordSnap;
        let cloudOrders = [];
        try {
            ordSnap = await Promise.race([
                db.collection("completed_orders")
                    .where("dateDate", ">=", recentCutoffStr).limit(400).get({ source: 'server' }),
                new Promise((_, reject) => setTimeout(() => reject(new Error('sdk-timeout')), 8000))
            ]);
            ordSnap.forEach(d => cloudOrders.push(d.data()));
        } catch (whereErr) {
            // 🆕🛠️ إصلاح جذري خطير: استعلام SDK ممكن "يتعلّق" بصمت للأبد
            // بدون خطأ ولا رد (نفس المشكلة اللي أثّرت على المينيو العام) -
            // خصوصاً لو الأدمن يُفتح من موبايل بشبكة بيانات بدل واي فاي
            // المحل. بعد 8 ثواني، نستخدم fetch() مباشر (REST) كبديل مضمون
            // بدل ما نضل عالقين أو نستسلم بصمت وتطلع المبيعات صفر بالغلط.
            console.warn("⚠️ فشل/تعلّق استعلام SDK، نجرب REST المباشر:", whereErr);
            try {
                cloudOrders = await window.restQueryByField(
                    'completed_orders', 'dateDate', recentCutoffStr, 400, 'GREATER_THAN_OR_EQUAL');
            } catch (restErr) {
                console.warn("⚠️ فشل استعلام REST البديل أيضاً:", restErr);
            }
        }
        if (cloudOrders.length > 0) {
            const localOrders = getData('sys_completed_orders') || [];
            const byKey = {};
            cloudOrders.concat(localOrders).forEach(o => {
                const key = String(o.id || (o.orderNum + '_' + o.createdTimestamp));
                const stamp = cleanPrice(o.lastModified) || cleanPrice(o.createdTimestamp);
                const prev  = byKey[key];
                if (!prev) { byKey[key] = o; return; }
                const prevStamp = cleanPrice(prev.lastModified) || cleanPrice(prev.createdTimestamp);
                if (stamp > prevStamp) byKey[key] = o;
                else if (stamp === prevStamp && o.isSettled && !prev.isSettled) byKey[key] = o;
            });
            const merged  = Object.values(byKey).sort((a,b) =>
                cleanPrice(b.createdTimestamp) - cleanPrice(a.createdTimestamp)
            ).slice(0, (/\/admin\d*(\.html)?\/?$/i.test(location.pathname) ? 1200 : 300));
            const after = JSON.stringify(merged);
            if (after !== JSON.stringify(localOrders)) {
                safeLocalSet('sys_completed_orders', after);
                changed = true;
            }
        }
    } catch (e) { console.warn("تعذّر سحب الفواتير:", e); }

    // 🛠️ إصلاح جذري خطير: الصرفيات والرواتب كانت بدون أي مزامنة سحابية
    // إطلاقاً - هذا كان يخلي حسابات "الراتب المستحق" و"السلف" بالموظفين
    // تطلع غلط لو تحقق منها من جهاز غير اللي سجّلها. نفس منطق دمج
    // الفواتير بالضبط (اتحاد بين المحلي والسحابي، بدون فقدان أي سجل)
    try {
        const expSnap = await db.collection("expenses")
            .where("dateDate", ">=", recentCutoffStr).limit(300).get({ source: 'server' });
        if (!expSnap.empty) {
            const cloudExpenses = [];
            expSnap.forEach(d => cloudExpenses.push(d.data()));
            const localExpenses = getData('sys_expenses') || [];
            const byId = {};
            cloudExpenses.concat(localExpenses).forEach(e => { byId[String(e.id)] = e; });
            const merged = Object.values(byId).sort((a,b) =>
                cleanPrice(b.createdTimestamp) - cleanPrice(a.createdTimestamp)
            );
            const after = JSON.stringify(merged);
            if (after !== JSON.stringify(localExpenses)) {
                safeLocalSet('sys_expenses', after);
                changed = true;
            }
        }
    } catch (e) { console.warn("تعذّر سحب الصرفيات:", e); }

    try {
        const salSnap = await db.collection("salaries")
            .where("dateDate", ">=", recentCutoffStr).limit(300).get({ source: 'server' });
        if (!salSnap.empty) {
            const cloudSalaries = [];
            salSnap.forEach(d => cloudSalaries.push(d.data()));
            const localSalaries = getData('sys_salaries') || [];
            const byId = {};
            cloudSalaries.concat(localSalaries).forEach(s => { byId[String(s.id)] = s; });
            const merged = Object.values(byId).sort((a,b) =>
                cleanPrice(b.createdTimestamp) - cleanPrice(a.createdTimestamp)
            );
            const after = JSON.stringify(merged);
            if (after !== JSON.stringify(localSalaries)) {
                safeLocalSet('sys_salaries', after);
                changed = true;
            }
        }
    } catch (e) { console.warn("تعذّر سحب الرواتب:", e); }

    // الإعدادات المشتركة
    const SHARED_KEYS = [
        'sys_working_hours', 'sys_areas', 'sys_out_of_stock',
        'sys_coupons', 'sys_cashiers', 'sys_drivers', 'sys_quick_kitchen_notes',
        'sys_invoice_design', 'sys_menu_announcement', 'sys_menu_price_display', 'sys_employees', 'sys_attendance',
        // 🛠️ إصلاح جذري خطير: هذولة كانوا مفقودين تماماً من المزامنة -
        // أي تعديل عليهم بجهاز (إضافة/تعديل بوكس، تغيير عمولة منصة) كان
        // يضل حبيس هذاك الجهاز بس، وما يوصل لأي جهاز ثاني (الموبايل مثلاً)
        'sys_combo_deals', 'sys_delivery_platforms',
        // 🆕 فحص شامل كشف هذولة أيضاً مفقودين - إعدادات يحررها إداري
        // واحد بالعادة، فمخاطرة التعارض منخفضة، بعكس البيانات المعاملاتية
        // (الصرفيات/الرواتب) اللي لها آلية دمج خاصة أدق بالأعلى
        'sys_customers', 'sys_loyalty_settings', 'sys_fixed_expenses', 'sys_printer_settings',
        // 🆕 بوابة الموظفين - طلبات السلف والإجازات لازم تتزامن فوراً
        // بين جهاز الموظف والأدمن حتى يقدر المالك يوافق/يرفض بسرعة
        'sys_employee_requests', 'sys_employee_settings', 'sys_employee_deductions',
        'sys_wa_templates'
    ];
    try {
        const pDoc = await db.collection("system_store").doc('sys_passwords')
            .get({ source: 'server' });
        if (pDoc.exists && pDoc.data() && pDoc.data().content) {
            const cloudTs = cleanPrice(pDoc.data().updatedAt);
            const localTs = cleanPrice(localStorage.getItem('sys_passwords_ts'));
            if (cloudTs > localTs) {
                localStorage.setItem('sys_passwords', pDoc.data().content);
                localStorage.setItem('sys_passwords_ts', String(cloudTs));
            }
        }
    } catch (_) {}

    for (const key of SHARED_KEYS) {
        try {
            const d = await db.collection("system_store").doc(key).get({ source: 'server' });
            if (d.exists && d.data() && d.data().content) {
                const before = localStorage.getItem(key);
                if (before !== d.data().content) {
                    localStorage.setItem(key, d.data().content);
                    changed = true;
                }
            }
        } catch (_) {}
    }

    localStorage.setItem('mim89_last_pull', String(Date.now()));
    if (typeof renderStatusBadge === 'function') renderStatusBadge();
    if (changed && !isCashierBusy() && typeof refreshActiveUI === 'function')
        refreshActiveUI();

    return { ok: true, changed };
}

/* ==========================================
   🔄 تهيئة البيانات
   ========================================== */
async function initData() {
    // 🔒 ننتظر اكتمال تسجيل الدخول المجهول أولاً - قواعد الحماية الجديدة
    // تشترط وجود مستخدم مسجّل دخول (ولو مجهول) لأي قراءة/كتابة بالسحابة
    if (!IS_STAFF_PAGE) { try { await firebaseAuthReadyPromise; } catch (_) {} }

    // 🛠️ إصلاح: لا نكتب الأقسام الافتراضية إذا كانت السحابة تحتوي بيانات
    // نضع علامة انتظار مؤقتة فقط
    if (!localStorage.getItem('sys_inventory'))
        localStorage.setItem('sys_inventory', JSON.stringify(DEFAULT_DATA.inventory));
    if (!localStorage.getItem('sys_passwords'))
        localStorage.setItem('sys_passwords', JSON.stringify(DEFAULT_DATA.passwords));
    if (!localStorage.getItem('sys_printer_settings'))
        localStorage.setItem('sys_printer_settings', JSON.stringify(DEFAULT_DATA.printerSettings));
    if (!localStorage.getItem('sys_invoice_design'))
        localStorage.setItem('sys_invoice_design', JSON.stringify(DEFAULT_DATA.invoiceDesign));
    if (!localStorage.getItem('sys_menu_announcement'))
        localStorage.setItem('sys_menu_announcement', JSON.stringify(DEFAULT_DATA.menuAnnouncement));
    if (!localStorage.getItem('sys_cashiers') ||
        JSON.parse(localStorage.getItem('sys_cashiers')).length === 0)
        localStorage.setItem('sys_cashiers', JSON.stringify(DEFAULT_DATA.cashiers));
    if (!localStorage.getItem('sys_employees'))
        localStorage.setItem('sys_employees', JSON.stringify(DEFAULT_DATA.employees));
    if (!localStorage.getItem('sys_attendance'))
        localStorage.setItem('sys_attendance', JSON.stringify([]));
    if (!localStorage.getItem('sys_drivers'))
        localStorage.setItem('sys_drivers', JSON.stringify(DEFAULT_DATA.drivers));
    if (!localStorage.getItem('sys_areas'))
        localStorage.setItem('sys_areas', JSON.stringify(DEFAULT_DATA.deliveryAreas));
    if (!localStorage.getItem('sys_quick_kitchen_notes'))
        localStorage.setItem('sys_quick_kitchen_notes', JSON.stringify(DEFAULT_DATA.quickKitchenNotes));
    if (!localStorage.getItem('sys_expenses'))
        localStorage.setItem('sys_expenses', JSON.stringify([]));
    if (!localStorage.getItem('sys_salaries'))
        localStorage.setItem('sys_salaries', JSON.stringify([]));
    if (!localStorage.getItem('sys_completed_orders'))
        localStorage.setItem('sys_completed_orders', JSON.stringify([]));
    if (!localStorage.getItem('sys_customers'))
        localStorage.setItem('sys_customers', JSON.stringify([]));
    if (!localStorage.getItem('sys_working_hours'))
        localStorage.setItem('sys_working_hours', JSON.stringify({ open:"10:00", close:"23:59", enabled:false }));
    if (!localStorage.getItem('sys_out_of_stock'))
        localStorage.setItem('sys_out_of_stock', JSON.stringify([]));
    if (!localStorage.getItem('sys_coupons'))
        localStorage.setItem('sys_coupons', JSON.stringify([]));
    if (!localStorage.getItem('sys_items'))
        localStorage.setItem('sys_items', JSON.stringify([]));

    // الأقسام: لا نكتب الافتراضية إلا إذا كانت السحابة فارغة فعلاً
    if (!localStorage.getItem('sys_categories')) {
        // ضع placeholder مؤقت ريثما نسحب من السحابة
        localStorage.setItem('sys_categories', JSON.stringify(DEFAULT_DATA.categories));
    }

    refreshActiveUI();

    // 🛵 صفحة السائق: حسابه محدود الصلاحيات (طلباته فقط) - قواعد الحماية تمنعه من
    // بقية بيانات النظام، فما نحاول نسحبها. الصفحة تجلب طلباتها بنفسها.
    if (IS_DRIVER_PAGE) {
        if (typeof renderStatusBadge === 'function') renderStatusBadge();
        return;
    }

    // سحب من السحابة يتفوق على المحلي
    // 🛠️ إصلاح جذري خطير آخر: نفس فئة مشكلة "التعليق الأبدي" اللي
    // صلحناها بالمصادقة، بس هذي المرة بجلب البيانات نفسه (menu_items
    // وغيرها) - كانت بدون أي مهلة زمنية. لو استعلام Firestore واحد
    // "تعلّق" (مو فشل بصراحة، بس ضل منتظر رد بدون جواب لأي سبب شبكي)،
    // كل التطبيق يضل معلّق للأبد حتى لو المصادقة نفسها اشتغلت صح 100%.
    // مهلة 10 ثواني كحد أقصى، نكمل بعدها عادي (مع نظام إعادة المحاولة
    // اللي يشتغل بالخلفية أصلاً كشبكة أمان إضافية).
    // صفحات الطاقم: ننتظر تسجيل الدخول الحقيقي ثم نشغّل المزامنة بتوكن الموظف
    if (IS_STAFF_PAGE) {
        try { await firebaseAuthReadyPromise; } catch (_) {}
        // سحب بديل بـ REST (يشتغل على شبكات الموبايل اللي تعلّق قناة المكتبة)
        try {
            await Promise.race([
                staffRestPull(),
                new Promise(resolve => setTimeout(resolve, 15000))
            ]);
        } catch (_) {}
    }
    await Promise.race([
        pullLatestFromCloud(),
        new Promise(resolve => setTimeout(resolve, 10000))
    ]);

    // 🛠️ إصلاح جذري: هذا هو سبب "المينيو يطلع فاضي عند بعض الزبائن" -
    // كنا نرسم الواجهة مرة وحدة بس (بالسطر فوق)، قبل ما تكتمل عملية سحب
    // بيانات السحابة. الزبون اللي يفتح الرابط لأول مرة بجهازه (ما عنده أي
    // بيانات محلية سابقة بمتصفحه) كان يشوف مينيو فاضي تماماً، لأن أول رسم
    // صار وقت لسا "sys_items" فاضية (قبل وصول البيانات الحقيقية)، وما كنا
    // نعيد الرسم بعدها إطلاقاً حتى لو البيانات الحقيقية وصلت فعلاً - فيضل
    // شايف الفراغ لين يحدّث الصفحة يدوياً بنفسه (وهذا سبب ليش عند صاحب
    // المحل يطلع طبيعي دائماً: جهازه عنده بيانات محلية محفوظة من زيارات
    // سابقة، فما يمر بهذي الحالة الفارغة أصلاً). ونمرر force=true حتى لا
    // يمنعها فحص "انشغال الكاشير" لمجرد وجود مؤشر بخانة نصية فاضية.
    refreshActiveUI(true);

    setupCloudRealtimeSync();
    setupCategoriesRealtimeSync();
    setupInvoiceDesignRealtimeSync();
    setTimeout(() => runSilentStorageMaintenance(), 3000);
    startPeriodicCloudPull();
    updateSyncIndicator(false);
    if (typeof renderStatusBadge === 'function') renderStatusBadge();
}

// صيانة صامتة للذاكرة
function runSilentStorageMaintenance() {
    try {
        const usage = getStorageUsage();
        if (usage.totalBytes > 4 * 1024 * 1024) { // أكثر من 4MB
            const orders = getData('sys_completed_orders') || [];
            if (orders.length > 200) {
                // 🛠️ إصلاح جذري خطير جداً: كنا نحذف أقدم الفواتير بالعدد بس،
                // بدون أي فحص إذا وصلت السحابة فعلاً أو لا - هذا كان يضيع
                // فواتير قديمة نهائياً (لا بالجهاز المحلي ولا بالسحابة) لو
                // فشل رفعها لأي سبب. الحل: لا نحذف أي فاتورة غير مؤكدة
                // الرفع (_cloudSynced) إطلاقاً، بغض النظر عن العدد - نقبل
                // نمو الذاكرة كخيار أهون بكثير من ضياع بيانات مالية نهائياً.
                const synced   = orders.filter(o => o._cloudSynced);
                const unsynced = orders.filter(o => !o._cloudSynced);
                if (synced.length > 200) {
                    const trimmedSynced = synced.slice(0, 200);
                    safeLocalSet('sys_completed_orders',
                        JSON.stringify(unsynced.concat(trimmedSynced)));
                }
                // لو كل الفواتير غير مؤكدة (unsynced.length كبير)، ما نحذف
                // شي - هذا مؤشر خطير يحتاج تدخل يدوي (زر "مزامنة" بالكاشير)
            }
        }
    } catch (_) {}
}

// 🆕 نبضة حياة من الكاشير - يحل مشكلة "ما أقدر أتأكد من بعد إذا جهاز
// الكاشير بالمحل شغّال ومتصل أو لا". كل دقيقة، لو هذي الصفحة هي صفحة
// الكاشير فعلياً (مسجّل دخول)، نكتب بالسحابة "أنا شغال الحين" + كم فاتورة
// معلّقة بطابور المزامنة. من أي جهاز ثاني (موبايلك)، تقدر تشوف "آخر
// نبضة" وتعرف فوراً هل الكاشير حي أو ميت بدون ما تحتاج تكون بالمحل.
async function sendCashierHeartbeat() {
    try {
        const isCashierPage = !!document.getElementById('cashierMainApp');
        const isLoggedIn    = !!sessionStorage.getItem('active_cashier');
        if (!isCashierPage || !isLoggedIn || !db) return;

        const pendingQueue = JSON.parse(localStorage.getItem(ORDER_SYNC_QUEUE_KEY) || '[]');
        await db.collection('system_store').doc('cashier_heartbeat').set({
            lastSeenAt: Date.now(),
            cashierName: activeCashierUser ? activeCashierUser.name : 'غير معروف',
            appVersion: MIM89_APP_VERSION,
            pendingSyncCount: pendingQueue.length,
            online: navigator.onLine
        });
    } catch (_) {} // فشل الإرسال بحد ذاته دليل غير مباشر على مشكلة اتصال - نتجاهله بصمت
}

// 🆕 قراءة حالة آخر نبضة من أي جهاز (يُستخدم بالأدمن/التشخيص)
async function getCashierHeartbeatStatus() {
    try {
        if (!db) return null;
        const doc = await db.collection('system_store').doc('cashier_heartbeat').get({ source: 'server' });
        if (!doc.exists) return null;
        return doc.data();
    } catch (_) {
        return null;
    }
}

// 🔁 سحب دوري كل 60 ثانية
let cloudPullTimer = null;
function startPeriodicCloudPull() {
    if (cloudPullTimer) clearInterval(cloudPullTimer);
    if (typeof sendCashierHeartbeat === 'function') sendCashierHeartbeat(); // نبضة فورية عند البداية
    cloudPullTimer = setInterval(() => {
        if (!isCashierBusy() && navigator.onLine) {
            pullLatestFromCloud().then(r => {
                updateSyncIndicator(!!(r && r.changed));
                // 🛠️ إصلاح: كنا نحدّث البيانات المحلية بصمت بس، بدون إعادة
                // رسم شبكة الأصناف - فيضل الكاشير شايف سعر/صورة قديمة لحد ما
                // يحدّث الصفحة يدوياً بنفسه، حتى لو البيانات الصحيحة وصلت
                // فعلاً بالخلفية من ساعات. الآن نعيد الرسم فوراً لو تغيّر شي.
                if (r && r.changed) refreshActiveUI(true);
            });
        }
        if (typeof sendCashierHeartbeat === 'function') sendCashierHeartbeat();
    }, 90000); // 🛠️ من 60 لـ90 ثانية - توفير إضافي بالحصة اليومية، بدون تأثير محسوس (التحديثات الفورية تغطيها المستمعين اللحظيين أصلاً)

    window.addEventListener('online', () =>
        pullLatestFromCloud().then(r => {
            updateSyncIndicator(true);
            if (r && r.changed) refreshActiveUI(true);
        }));

    // 🛠️ إصلاح جذري مهم جداً لمشكلة "الصفحة تتجمد بالموبايل بعد الرجوع
    // من الخلفية" (مثلاً تسكر الشاشة أو تفتح تطبيق ثاني وترجع): متصفحات
    // الموبايل (خصوصاً سفاري) توقف تنفيذ الجافاسكربت وتقطع اتصالات
    // الشبكة المستمرة (المستمعين اللحظيين لفايرستور) وقت التعليق بالخلفية،
    // وما تضمن استئنافها صح 100% لما ترجع الصفحة للواجهة. لو ضلت الصفحة
    // مخفية فترة طويلة، أضمن حل هو تحديث الصفحة كاملة بدل ما نعتمد على
    // استئناف اتصالات قديمة ممكن تكون انقطعت بصمت.
    // 🆕 إصلاح إضافي: هذا كان يزعج الزبون بالمينيو العام - يبدّل تطبيق
    // (واتساب مثلاً) لأكثر من 3 دقائق وهو شي عادي جداً بالموبايل، ويرجع
    // يلقى الصفحة تحدّثت وضاع مكانه/سلته. الحين نتأكد سلة الزبون فاضية
    // كمان (مو بس الكاشير)، ورفعنا المهلة لـ10 دقائق بدل 3 لتقليل الإزعاج.
    let hiddenSinceTs = null;
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            hiddenSinceTs = Date.now();
            return;
        }
        const hiddenDurationMs = hiddenSinceTs ? (Date.now() - hiddenSinceTs) : 0;
        hiddenSinceTs = null;

        if (hiddenDurationMs > 10 * 60 * 1000) {
            // تعليق طويل - تحديث كامل أضمن من محاولة إصلاح اتصالات قديمة
            const publicCartHasItems = typeof cart !== 'undefined' && Array.isArray(cart) && cart.length > 0;
            if (!isCashierBusy() && !publicCartHasItems) location.reload();
            return;
        }

        // تعليق قصير - يكفي سحب سريع وإعادة رسم
        pullLatestFromCloud().then(r => {
            updateSyncIndicator(false);
            if (r && r.changed) refreshActiveUI(true);
        });
    });
}

/* ==========================================
   🕐 نظام الشيفت
   ========================================== */
function getLastShiftCloseTs() {
    try {
        const arch = getData('sys_shift_archive');
        if (Array.isArray(arch) && arch.length > 0)
            return cleanPrice(arch[0].closedTs) || 0;
    } catch (_) {}
    return 0;
}

// 🛠️ إصلاح: getShiftStartTs لا تغير الوقت تلقائياً
function getShiftStartTs() {
    const stored    = cleanPrice(localStorage.getItem('sys_shift_start_ts'));
    const lastClose = getLastShiftCloseTs();
    const explicit  = localStorage.getItem('sys_shift_explicit') === '1';

    // إذا كان الوقت المحفوظ صريحاً (بعد تقفيل) نحترمه
    if (stored > 0 && explicit) return stored;

    // إذا كان بعد آخر تقفيل نستخدمه
    if (stored > 0 && stored > lastClose) return stored;

    // وقت افتراضي: بداية يوم العمل الحالي
    const d = new Date();
    const baghdadOffset = 3 * 60;
    const localOffset   = d.getTimezoneOffset();
    const baghdadTime   = new Date(d.getTime() + (baghdadOffset + localOffset) * 60000);
    if (baghdadTime.getHours() < BUSINESS_DAY_CUTOFF_HOUR)
        baghdadTime.setDate(baghdadTime.getDate() - 1);
    baghdadTime.setHours(BUSINESS_DAY_CUTOFF_HOUR, 0, 0, 0);
    const fallback = baghdadTime.getTime();

    localStorage.setItem('sys_shift_start_ts', String(fallback));
    return fallback;
}

function getShiftStartLabel() {
    const meta = getData('sys_shift_meta');
    if (meta && meta.startedAt) return meta.startedAt;
    return new Date(getShiftStartTs()).toLocaleString('ar-IQ');
}

function startNewShift() {
    const now = Date.now();
    localStorage.setItem('sys_shift_start_ts', String(now));
    localStorage.setItem('sys_shift_explicit', '1');
    setData('sys_shift_meta', {
        startTs:   now,
        startedAt: new Date().toLocaleString('ar-IQ'),
        cashier:   activeCashierUser ? activeCashierUser.name : 'الرئيسي'
    });
}

function getShiftOrders() {
    const startTs = getShiftStartTs();
    const all     = getData('sys_completed_orders') || [];
    return all.filter(o => {
        const ts = cleanPrice(o.createdTimestamp);
        if (!ts) return o.dateDate >= getBusinessDayString(new Date(startTs));
        return ts >= startTs;
    });
}

function getShiftExpenses() {
    const startTs = getShiftStartTs();
    const all     = (getData('sys_expenses') || []).filter(e => !e.isEmployeeInvoice);
    return all.filter(e => {
        const ts = cleanPrice(e.createdTimestamp);
        if (!ts) return e.dateDate >= getBusinessDayString(new Date(startTs));
        return ts >= startTs;
    });
}

// 🆕 صرفيات الرواتب منفصلة
function getShiftSalaries() {
    const startTs = getShiftStartTs();
    const all     = (getData('sys_salaries') || []).filter(s => !s.external);   // دفعات الأدمن خارج الدرج
    return all.filter(s => {
        const ts = cleanPrice(s.createdTimestamp);
        if (!ts) return s.dateDate >= getBusinessDayString(new Date(startTs));
        return ts >= startTs;
    });
}

/* ==========================================
   📊 قياس الذاكرة
   ========================================== */
function getStorageUsage() {
    let total = 0;
    const breakdown = {};
    try {
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            const v = localStorage.getItem(k) || '';
            const size = (k.length + v.length) * 2;
            total += size;
            breakdown[k] = size;
        }
    } catch (_) {}
    return {
        totalBytes: total,
        totalMB:    (total / 1048576).toFixed(2),
        breakdown
    };
}

/* ==========================================
   🟢 مؤشرات الحالة
   ========================================== */
function renderStatusBadge() {
    if (document.body && document.body.classList.contains('public-menu-body')) return;
    let el = document.getElementById('mim89StatusBadge');
    if (!el) {
        el = document.createElement('div');
        el.id = 'mim89StatusBadge';
        el.style.cssText =
            'position:fixed;bottom:6px;left:6px;z-index:99998;' +
            'background:rgba(16,185,129,0.9);color:#fff;' +
            'font-family:Tajawal,sans-serif;font-size:0.66rem;' +
            'font-weight:800;padding:3px 9px;border-radius:7px;' +
            'cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,0.6);';
        el.title = 'اضغط لتحديث من السحابة';
        el.onclick = () => {
            el.innerHTML = '⏳';
            pullLatestFromCloud().then(() => renderStatusBadge());
        };
        document.body.appendChild(el);
    }
    const items = (getData('sys_items') || []).length;
    const cats  = (getData('sys_categories') || []).length;
    const last  = cleanPrice(localStorage.getItem('mim89_last_pull'));
    const t     = last ? new Date(last).toLocaleTimeString('ar-IQ',
        { hour:'2-digit', minute:'2-digit' }) : '--:--';
    el.innerHTML = 'v' + MIM89_APP_VERSION +
        ' • 🍔 ' + items + ' • 🗂️ ' + cats + ' • ☁️ ' + t +
        (IS_STAFF_PAGE && window.mim89StaffSyncInfo ? ' • ' + window.mim89StaffSyncInfo : '');
}

function updateSyncIndicator(highlight) {
    const el = document.getElementById('cloudSyncIndicator');
    if (!el) return;
    const t = new Date().toLocaleTimeString('ar-IQ',
        { hour:'2-digit', minute:'2-digit' });
    el.innerHTML = '<i class="fa-solid fa-cloud" style="color:#10b981;"></i> ' + t;
    if (highlight) {
        el.style.background = 'rgba(16,185,129,0.3)';
        setTimeout(() => el.style.background = 'transparent', 1500);
    }
}

/* ==========================================
   🚦 هل الكاشير مشغول؟
   ========================================== */
function isCashierBusy() {
    try {
        if (typeof posCart !== 'undefined' && posCart && posCart.length > 0) return true;
        if (typeof activePendingPrintOrder !== 'undefined' && activePendingPrintOrder) return true;
        const ae = document.activeElement;
        if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA')) return true;
        const modals = document.querySelectorAll('.modal-overlay');
        for (let i = 0; i < modals.length; i++) {
            const s = modals[i].style.display;
            if (s === 'flex' || s === 'block') return true;
        }
        const pinOverlay = document.getElementById('_pinOverlay');
        if (pinOverlay) return true;
    } catch (_) {}
    return false;
}

/* ==========================================
   🔄 تحديث الواجهة
   ========================================== */
function refreshActiveUI(force) {
    if (document.body.classList.contains('public-menu-body')) {
        if (typeof renderPublicMenuUI === 'function') renderPublicMenuUI();
    } else if (document.getElementById('posProductsGrid')) {
        // 🛠️ إصلاح: كان فحص "الانشغال" يمنع تحديث شبكة الأصناف حتى لو
        // السلة فاضية تماماً - يكفي إنه المؤشر واقف بخانة نصية فاضية (متل
        // "اسم الزبون") عشان isCashierBusy() ترجع true وتمنع التحديث!
        // هذا كان يخلي الكاشير عالق بأسعار/بيانات قديمة (مثلاً 0 د.ع بدون
        // صورة) لحد ما يحدّث الصفحة يدوياً، رغم إن البيانات الصحيحة وصلت
        // فعلاً من السحابة. الآن نسمح بتجاوز هذا الفحص (force=true) عند
        // إعادة الرسم فور اكتمال سحب بيانات السحابة تحديداً - تحديث شبكة
        // الأصناف نفسها لا يمسح السلة ولا الحقول المكتوبة إطلاقاً (عناصر
        // DOM منفصلة تماماً)، فما فيه أي خطورة حقيقية بهذا التجاوز.
        if (force || !isCashierBusy()) {
            if (typeof loadPosDirectMenu === 'function')
                loadPosDirectMenu(currentPosCategory);
        }
        if (typeof listenForIncomingOrders === 'function') listenForIncomingOrders();
    } else if (document.getElementById('adminItemsTable')) {
        if (typeof renderAdminCategories === 'function') renderAdminCategories();
        if (typeof renderAdminItems      === 'function') renderAdminItems();
        if (typeof renderCategoriesManagementList === 'function') renderCategoriesManagementList();
        // 🆕🛠️ إصلاح جذري: صندوقي "تسجيلات حضور مشبوهة" و"حالة جهاز
        // الكاشير" بالصفحة الرئيسية للأدمن كانا يترسمان مرة وحدة بس عند
        // تسجيل الدخول (loadAdminTabsData) - أي بيانات جديدة توصل بعدها
        // بالخلفية (كل 90 ثانية عبر pullLatestFromCloud) تتحدث فعلياً
        // بالذاكرة المحلية، لكن هذولة الصندوقين ما يعرفون إنهم لازم
        // يعيدون الرسم، فيضل الأدمن شايف "صورة" قديمة من لحظة الدخول
        // طول ما الجلسة مفتوحة - حتى لو موظف سجّل حضور مشبوه بعدها بساعات.
        if (typeof renderOutsideLocationAlert === 'function' &&
            document.getElementById('outsideLocationAlertBox'))
            renderOutsideLocationAlert();
        if (typeof renderCashierHeartbeatStatus === 'function' &&
            document.getElementById('cashierHeartbeatBox'))
            renderCashierHeartbeatStatus();
    } else if (document.getElementById('inventoryTableBody')) {
        if (typeof renderInventoryTable === 'function') renderInventoryTable();
    } else if (document.getElementById('driverOrdersList')) {
        if (typeof renderDriverOrders === 'function' && typeof activeDriverName !== 'undefined' && activeDriverName)
            renderDriverOrders();
    }
}

/* ==========================================
   📋 سجل التدقيق (الأمان)
   ========================================== */
function logAudit(action, details) {
    const entry = {
        action,
        details: details || {},
        cashier:  (activeCashierUser) ? activeCashierUser.name : 'غير محدد',
        at:       Date.now(),
        atText:   new Date().toLocaleString('ar-IQ'),
        dateDate: getTodayString(),
        device:   navigator.userAgent.includes('Windows') ? 'كمبيوتر' :
                  (navigator.userAgent.includes('iPhone') ||
                   navigator.userAgent.includes('iPad')) ? 'آيفون/آيباد' : 'جهاز آخر'
    };

    try {
        let local = getData('sys_audit_log');
        if (!Array.isArray(local)) local = [];
        local.unshift(entry);
        safeLocalSet('sys_audit_log', JSON.stringify(local.slice(0, 300)));
    } catch (_) {}

    if (db) {
        db.collection("audit_log").add(entry)
            .catch(err => console.error('تعذّر التدقيق:', err));
    }
}

/* ==========================================
   🔗 قناة المزامنة بين التبويبات
   ========================================== */
const posSyncChannel = typeof BroadcastChannel !== 'undefined'
    ? new BroadcastChannel('mim89_menu_sync') : null;

if (posSyncChannel) {
    posSyncChannel.onmessage = (event) => {
        if (event.data === 'menu_updated' && !isCashierBusy()) {
            if (typeof refreshActiveUI === 'function') refreshActiveUI();
        }
    };
}

function notifyMenuUpdated() {
    localStorage.setItem('mim89_last_menu_update', Date.now());
    if (posSyncChannel) posSyncChannel.postMessage('menu_updated');
    if (!isCashierBusy() && typeof refreshActiveUI === 'function')
        refreshActiveUI();
}

/* ==========================================
   🌐 أخطاء Firebase - ترجمة عربية
   ========================================== */
function translateFirestoreError(err, where) {
    const code = (err && err.code) ? String(err.code) : '';
    if (code.includes('permission-denied')) {
        let who = 'غير معروف';
        try {
            const u = (typeof auth !== 'undefined' && auth) ? auth.currentUser : null;
            who = !u ? 'غير مسجّل دخول' : (u.isAnonymous ? 'مجهول (anonymous)' : (u.email || 'مسجّل'));
        } catch (_) {}
        return "🚫 قواعد الأمان ترفض العملية." +
            (where ? "\nالمكان: " + where : "") +
            "\nالحساب الحالي: " + who +
            "\nالحل: سجّل خروج ثم دخول من جديد؛ وإن بقي، راجع Firebase Console → Firestore → Rules";
    }
    if (code.includes('deadline-exceeded'))
        return "⏱️ الخادم لم يرد — تحقق من قواعد الأمان (Rules).";
    if (code.includes('unavailable'))
        return "📡 لا يوجد اتصال بـ Firebase.";
    if (code.includes('unauthenticated'))
        return "🔑 القواعد تشترط تسجيل دخول.";
    return "⚠️ خطأ: " + code + " — " + ((err && err.message) ? err.message : 'غير معروف');
}

function showCloudErrorBanner(message) {
    let banner = document.getElementById('mim89CloudErrorBanner');
    if (!banner) {
        banner = document.createElement('div');
        banner.id = 'mim89CloudErrorBanner';
        banner.style.cssText =
            'position:fixed;bottom:0;left:0;right:0;background:#7f1d1d;color:#fff;' +
            'padding:10px 16px;font-family:Tajawal,sans-serif;font-size:0.82rem;' +
            'font-weight:bold;z-index:99999;box-shadow:0 -4px 20px rgba(0,0,0,0.6);' +
            'direction:rtl;text-align:right;white-space:pre-line;line-height:1.6;';
        document.body.appendChild(banner);
    }
    banner.innerHTML =
        '<span style="float:left;cursor:pointer;font-size:1.1rem;padding:0 8px;" ' +
        'onclick="this.parentElement.remove()">✕</span>' +
        '⚠️ <strong>لم يُرفع للسحابة!</strong> (محفوظ محلياً فقط)\n' + message;
}

// ==========================================
// نهاية الجزء 1 - app.js
// ==========================================

// ==========================================
// app.js - الجزء 2: الكاشير + السلة + الطباعة
// ==========================================

/* ==========================================
   🔢 رقم الطلب
   ========================================== */
// 🛠️ إصلاح جذري لتخطي أرقام الفواتير (150 ← 153): كان النظام يحجز رقم مسبقاً
// من السحابة (Prefetch) ثم يستدعي السحابة مرة ثانية لحظة إتمام الطلب
// "للمزامنة" ويرمي نتيجتها - فكل طلب يحرق رقمين. الحين الرقم يُحجز مرة
// وحدة فقط، لحظة إتمام الطلب فعلياً، فلا يوجد تخطي. الدوال القديمة صارت
// فارغة (تبقى فقط حتى لا ينكسر أي استدعاء قديم لها بالكود).
function prefetchOrderNumber() { /* لم يعد يحجز أي رقم مسبقاً */ }
function consumePrefetchedOrderNumber() { return null; }

// أكبر رقم طلب اليوم موجود محلياً (يمنع تكرار الرقم لو الجهاز كان أوفلاين)
function getLocalMaxOrderNumberToday() {
    const completed = getData('sys_completed_orders') || [];
    const todayStr  = getTodayString();
    let maxNum = 0;
    completed.forEach(o => {
        if (o.dateDate !== todayStr) return;
        const num = cleanPrice(o.orderNum || o.orderNumber);
        if (num > maxNum) maxNum = num;
    });
    return maxNum;
}

// 🛠️ إصلاح: رقم محلي فوري + مزامنة السحابة في الخلفية
// 🆕🎯 دقة: الرقم المحلي (لما السحابة بطيئة) كان يعتمد بس على فواتير هذا
// الجهاز، فلو جهاز ثاني طلّع أرقام أعلى، يتكرر نفس الرقم بجهازين. الحين
// ناخذ الأعلى من: فواتير الجهاز، آخر رقم شفناه بالسحابة (نتابعه لحظياً)،
// وآخر رقم طلّعه هذا الجهاز (حتى لو فاتورته لسا ما انحفظت).
let mim89CloudCounterSeen = { date: null, n: 0 };
let mim89CounterWatchOn   = false;
function watchDailyOrderCounter() {
    if (!db || mim89CounterWatchOn) return;
    mim89CounterWatchOn = true;
    try {
        db.collection("system_counters").doc("daily_order_counter").onSnapshot(
            snap => {
                const d = snap.exists ? snap.data() : {};
                mim89CloudCounterSeen = { date: d.date || null, n: cleanPrice(d.lastNumber) };
            },
            () => { mim89CounterWatchOn = false; }
        );
    } catch (_) { mim89CounterWatchOn = false; }
}
function rememberIssuedOrderNumber(n) {
    try { localStorage.setItem('mim89_last_issued_' + getTodayString(), String(n)); } catch (_) {}
}
function getLastIssuedOrderNumberToday() {
    return cleanPrice(localStorage.getItem('mim89_last_issued_' + getTodayString()));
}
function getOrderSequenceLocal() {
    const todayStr = getTodayString();
    const cloudSeen = mim89CloudCounterSeen.date === todayStr ? mim89CloudCounterSeen.n : 0;
    const maxNum = Math.max(getLocalMaxOrderNumberToday(), cloudSeen, getLastIssuedOrderNumberToday());
    return maxNum > 0 ? maxNum + 1 : 101;
}

async function getNextOrderNumberFromCloud(localFloor) {
    const today = getTodayString();
    if (!db) return getOrderSequenceLocal();

    const counterRef = db.collection("system_counters").doc("daily_order_counter");
    try {
        const newNumber = await db.runTransaction(async (transaction) => {
            const counterDoc = await transaction.get(counterRef);
            let currentDate  = today;
            let currentValue = 100;
            if (counterDoc.exists) {
                const data = counterDoc.data();
                if (data.date === today) {
                    currentDate  = data.date;
                    currentValue = cleanPrice(data.lastNumber) || 100;
                } else {
                    currentDate  = today;
                    currentValue = 100;
                }
            }
            // لو الجهاز عنده رقم أعلى (كان أوفلاين)، نبني عليه حتى ما يتكرر رقم
            const nextValue = Math.max(currentValue, cleanPrice(localFloor) || 0) + 1;
            transaction.set(counterRef, {
                date:       currentDate,
                lastNumber: nextValue,
                updatedAt:  Date.now()
            });
            return nextValue;
        });
        return newNumber;
    } catch (err) {
        console.error("فشل رقم الطلب من السحابة:", err);
        return getOrderSequenceLocal();
    }
}

// 🔢 حجز رقم الطلب: مرة وحدة فقط لحظة الإتمام، بمهلة 4 ثواني ثم رقم محلي
async function allocateOrderNumber() {
    watchDailyOrderCounter();
    const localFloor = Math.max(getLocalMaxOrderNumberToday(), getLastIssuedOrderNumberToday());
    let n;
    if (!db) n = getOrderSequenceLocal();
    else {
        try {
            n = await Promise.race([
                getNextOrderNumberFromCloud(localFloor),
                new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 4000))
            ]);
        } catch (e) {
            console.warn('تعذّر حجز رقم من السحابة، استخدام رقم محلي:', e);
            n = getOrderSequenceLocal();
        }
    }
    rememberIssuedOrderNumber(n);
    return n;
}

/* ==========================================
   🧾 الكاشير - تسجيل الدخول
   ========================================== */
function initCashierPage() {
    initData();
    sessionStorage.removeItem('active_cashier');
    showCashierLoginPin();
}

// 🛠️ إصلاح: PIN لمسي للكاشير
function showCashierLoginPin() {
    const overlay = document.getElementById('authOverlay');
    if (overlay) overlay.style.display = 'flex';
    const app = document.getElementById('cashierMainApp');
    if (app) app.style.display = 'none';
}

// 🆕🛠️ إصلاح أمني جذري: فصلنا "شنو يصير بعد ما نعرف هوية الكاشير" (هذي
// الدالة) عن "كيف نتحقق من هويته" - القديم كان يتحقق برمز PIN بالمتصفح
// نفسه (يمكن تجاوزه بسهولة من أدوات المطوّر). الحين التحقق الحقيقي يصير
// بتسجيل دخول فعلي (إيميل+باسوورد) تتحقق منه قواعد الحماية بالخادم نفسه.
function completeCashierLogin(user) {
    activeCashierUser = user;
    sessionStorage.setItem('active_cashier', JSON.stringify(activeCashierUser));
    sessionStorage.setItem('shift_start_time', new Date().toLocaleString('ar-IQ'));
    sessionStorage.setItem('shift_start_timestamp', Date.now());

    logAudit('تسجيل دخول', {
        cashier: user.name,
        device:  navigator.userAgent.slice(0, 60)
    });

    const overlay = document.getElementById('authOverlay');
    if (overlay) overlay.style.display = 'none';
    const app = document.getElementById('cashierMainApp');
    if (app) app.style.display = 'flex';

    const nameEl = document.getElementById('activeCashierName');
    if (nameEl) nameEl.innerText = "الكاشير: " + user.name;

    const errEl = document.getElementById('authError');
    if (errEl) errEl.innerText = '';

    loadPosDirectMenu('all');
    loadDriversAndAppDropdowns();
    loadPosDeliveryAreas();
    listenForIncomingOrders();
    prefetchOrderNumber();

    // 🆕 تطبيق رقم المتصل التلقائي (ماكرو دروب) - يجيب الرقم من
    // رابط الصفحة نفسه (ثابت 100%، ما ينكسر أبداً مهما تغيّرت
    // الواجهة مستقبلاً)، بدل الاعتماد على "كتابة" بمكان معيّن بالشاشة
    applyIncomingCallerPhone();
}

// 🆕 تطبيق رقم المتصل التلقائي على خانة الهاتف بالكاشير - يعبّي الرقم
// ويختار "توصيل" تلقائياً (الأغلب يتصلون لطلب توصيل)، مع تنبيه واضح
function applyIncomingCallerPhone() {
    const phone = window.pendingCallerPhone;
    if (!phone) return;
    window.pendingCallerPhone = null;

    setTimeout(() => {
        const phoneInput = document.getElementById('posCustPhone');
        if (phoneInput) {
            phoneInput.value = phone;
            phoneInput.style.background = '#0d3d1a';
            phoneInput.style.borderColor = '#10b981';
        }

        // 🛠️ اختيار "توصيل" عن طريق نفس آلية أزرار نوع الخدمة الحقيقية
        // (مو قائمة منسدلة - نظام أزرار toggle بالكاشير)
        if (typeof selectedPosOrderType !== 'undefined' && selectedPosOrderType !== 'delivery') {
            const deliveryBtn = document.querySelector('#posOrderTypeGroup .toggle-btn[data-value="delivery"]');
            if (deliveryBtn) selectOrderType(deliveryBtn);
        }

        // تنبيه بصري واضح - يعرف الكاشير إن الرقم جا تلقائياً من المكالمة
        const notice = document.createElement('div');
        notice.style.cssText = 'position:fixed;top:70px;left:50%;transform:translateX(-50%);' +
            'background:#10b981;color:#000;padding:10px 18px;border-radius:8px;' +
            'font-weight:900;z-index:99999;box-shadow:0 4px 12px rgba(0,0,0,0.4);';
        notice.innerText = '📞 تم تعبئة رقم المتصل تلقائياً: ' + phone;
        document.body.appendChild(notice);
        setTimeout(() => notice.remove(), 4000);

        // ننظّف رابط الصفحة من المعامل حتى ما يعاود يتطبّق لو الصفحة انحدّثت
        if (window.history && window.history.replaceState) {
            window.history.replaceState({}, '', location.pathname);
        }
    }, 500);
}

function logoutCashier() {
    logAudit('تسجيل خروج', { cashier: activeCashierUser ? activeCashierUser.name : '-' });
    sessionStorage.removeItem('active_cashier');
    location.reload();
}

/* ==========================================
   🛒 السلة
   ========================================== */
function switchCashierTab(tabId, btn) {
    document.querySelectorAll('.tab-content').forEach(t => t.style.display = 'none');
    document.querySelectorAll('.pos-sidebar .toggle-btn').forEach(b => b.classList.remove('active'));
    const target = document.getElementById(tabId);
    if (target) target.style.display = 'flex';
    if (btn) btn.classList.add('active');
}

// 🆕 إظهار/إخفاء خانة "رقم الفاتورة الأصلية" عند تفعيل خيار الإضافة
function togglePrevOrderLinkBox() {
    const box = document.getElementById('prevOrderLinkBox');
    const checked = document.getElementById('posLinkToPrevOrder')?.checked;
    if (box) box.style.display = checked ? 'block' : 'none';
    if (!checked) {
        const input = document.getElementById('posLinkedOrderNum');
        if (input) input.value = '';
    }
}

function selectOrderType(btnElement) {
    document.querySelectorAll('#posOrderTypeGroup .toggle-btn')
        .forEach(b => b.classList.remove('active'));
    btnElement.classList.add('active');
    selectedPosOrderType = btnElement.getAttribute('data-value');

    const driverBox = document.getElementById('driverSelectBox');
    if (driverBox) driverBox.style.display =
        selectedPosOrderType === 'delivery' ? 'block' : 'none';

    const areaBox = document.getElementById('posAreaBox');
    if (areaBox) {
        areaBox.style.display =
            selectedPosOrderType === 'delivery' ? 'block' : 'none';
        if (selectedPosOrderType === 'delivery') loadPosDeliveryAreas();
    }

    // 🆕🛠️ إصلاح: صندوق "رقم فاتورة المنصة" كان يضل ظاهر حتى لو بدّلت
    // نوع الطلب من توصيل لصالة/سفري. الحين ينحجب فوراً مع أي نوع غير
    // التوصيل، ويلغي تأشير التشيك بوكس معه (نفس نمط "إضافة على فاتورة سابقة").
    if (selectedPosOrderType !== 'delivery') {
        const refCheckbox = document.getElementById('posHasPlatformRef');
        if (refCheckbox) refCheckbox.checked = false;
        const refBox = document.getElementById('platformOrderRefBox');
        if (refBox) {
            refBox.style.display = 'none';
            const refInput = document.getElementById('posPlatformOrderRef');
            if (refInput) refInput.value = '';
        }
    }

    renderPosCart();
}

function selectPaymentMethod(btnElement) {
    document.querySelectorAll('#posPaymentGroup .toggle-btn')
        .forEach(b => b.classList.remove('active'));
    btnElement.classList.add('active');
    selectedPosPaymentMethod = btnElement.getAttribute('data-value');
    syncEmployeeAccountSelect();
}

// 👤 فاتورة على حساب موظف: قائمة الموظفين تظهر فقط لما يختار هذي الطريقة
function syncEmployeeAccountSelect() {
    const sel = document.getElementById('posEmployeeAccountSelect');
    if (!sel) return;
    if (selectedPosPaymentMethod === 'employee') {
        const cur = sel.value;
        sel.innerHTML = '<option value="">-- اختر الموظف --</option>' +
            (getData('sys_employees') || []).map(e => '<option value="' + e.name + '">' + e.name + '</option>').join('');
        if (cur) sel.value = cur;
        sel.style.display = 'block';
    } else {
        sel.style.display = 'none';
    }
}

function getPosCustomerInfo() {
    const name  = (document.getElementById('posCustName')?.value  || '').trim();
    const phone = (document.getElementById('posCustPhone')?.value || '').trim();
    return {
        name:    name  || 'زبون مباشر',
        phone:   phone || '-',
        display: name ? (phone ? name + ' | هاتف: ' + phone : name)
                      : (phone ? 'هاتف: ' + phone : 'زبون مباشر')
    };
}

// 🗺️ أجور التوصيل حسب المنطقة
function getPosDeliveryFee() {
    if (selectedPosOrderType !== 'delivery') return 0;

    // 🆕🛠️ توصيل عن طريق منصة (بلي/طلبات...) = خارج حساب المطعم تماماً،
    // لا نحتسب أي أجرة منطقة داخلية له (التوصيل عليهم مالي دخل بالمطعم)
    const driverName = document.getElementById('posDriverSelect')?.value;
    if (driverName && isPlatformDeliveryName(driverName)) return 0;

    const areaSelect  = document.getElementById('posAreaSelect');
    const selectedArea = areaSelect ? areaSelect.value : '';
    const areas        = getData('sys_areas') || [];

    if (selectedArea && selectedArea !== '__other__') {
        const found = areas.find(a => String(a.name) === String(selectedArea));
        if (found) return cleanPrice(found.price);
    }

    const custInput = document.getElementById('posCustName')?.value || '';
    if (custInput) {
        const norm    = normalizeArabicArea(custInput);
        const matched = areas.find(a => {
            const an = normalizeArabicArea(a.name);
            return an && norm && (norm === an || norm.includes(an));
        });
        if (matched) return cleanPrice(matched.price);
    }
    return 2500;
}

function loadPosDeliveryAreas() {
    const select = document.getElementById('posAreaSelect');
    if (!select) return;
    const areas    = getData('sys_areas') || [];
    const previous = select.value;
    let html = '';
    areas.forEach(a => {
        const price = cleanPrice(a.price);
        const label = price === 0 ? 'مجاني 🎉' : price.toLocaleString('ar-IQ') + ' د.ع';
        html += '<option value="' + a.name + '">📍 ' + a.name + ' — ' + label + '</option>';
    });
    html += '<option value="__other__">✏️ منطقة أخرى (2,500 د.ع)</option>';
    select.innerHTML = html;
    if (previous) select.value = previous;
}

function onPosAreaChanged() { renderPosCart(); }

let custLookupTimer = null;
function lookupCustomerByPhone(phone) {
    const hint  = document.getElementById('custLookupHint');
    const nameEl = document.getElementById('posCustName');
    if (!hint) return;
    phone = String(phone || '').trim();
    if (custLookupTimer) clearTimeout(custLookupTimer);
    if (phone.length < 7) { hint.innerHTML = ''; return; }

    custLookupTimer = setTimeout(() => {
        const customers = getData('sys_customers') || [];
        const found = customers.find(c =>
            String(c.phone || '').replace(/\D/g,'') === phone.replace(/\D/g,'')
        );
        if (found) {
            if (nameEl && !nameEl.value.trim()) nameEl.value = found.name || '';
            const areaSel = document.getElementById('posAreaSelect');
            if (areaSel && found.area) {
                for (let i = 0; i < areaSel.options.length; i++) {
                    if (areaSel.options[i].value === found.area) {
                        areaSel.selectedIndex = i; break;
                    }
                }
                renderPosCart();
            }
            hint.innerHTML =
                '<span style="color:#10b981;">✅ زبون معروف: ' + (found.name || '') +
                (found.area ? ' — ' + found.area : '') + '</span>';
        } else {
            hint.innerHTML =
                '<span style="color:#888;">زبون جديد — سيُحفظ تلقائياً</span>';
        }
    }, 350);
}

// إضافة صنف للسلة
function addToPosCart(itemId, forcedSizeIndex) {
    const items = getData('sys_items');
    const item  = items.find(i =>
        String(i.id) === String(itemId) || cleanPrice(i.id) === cleanPrice(itemId)
    );
    if (!item) return;

    // 🆕 لو الصنف عنده أحجام محددة (نفس نظام "الأحجام الذكية" اللي تضبطه
    // بالأدمن للمينيو الذكي المطبوع)، نفتح نافذة اختيار سريعة بدل الإضافة
    // المباشرة - يضمن نفس السعر المتفق عليه بالمينيو الإلكتروني ينحسب هنا
    // بالضبط، بدل ما الكاشير يعدّل السعر يدوياً بتخمين.
    if (forcedSizeIndex === undefined && item.sizes && Array.isArray(item.sizes) && item.sizes.length >= 2) {
        openCashierSizePickerModal(item);
        return;
    }

    let cartItem = { ...item, price: cleanPrice(item.price), qty: 1, itemNotes: [] };
    if (forcedSizeIndex !== undefined && item.sizes && item.sizes[forcedSizeIndex]) {
        const size = item.sizes[forcedSizeIndex];
        cartItem.price = cleanPrice(size.price);
        cartItem.name  = item.name + ' (' + size.label + ')';
        cartItem.selectedSizeLabel = size.label;
    }

    const exist = posCart.find(c =>
        (String(c.id) === String(itemId) || cleanPrice(c.id) === cleanPrice(itemId)) &&
        c.selectedSizeLabel === cartItem.selectedSizeLabel
    );

    if (exist) {
        exist.qty += 1;
    } else {
        posCart.push(cartItem);
    }

    recalculateActiveDiscount();
    renderPosCart();
    prefetchOrderNumber();
}

// 🆕 نافذة اختيار الحجم السريعة بالكاشير - نفس أحجام المينيو الذكي بالضبط
function openCashierSizePickerModal(item) {
    const modal = document.getElementById('cashierSizePickerModal');
    const body  = document.getElementById('cashierSizePickerBody');
    if (!modal || !body) return;

    document.getElementById('cashierSizePickerTitle').innerText = '📏 اختر حجم: ' + item.name;
    body.innerHTML = item.sizes.map((s, idx) =>
        '<button onclick="addToPosCart(\'' + item.id + '\', ' + idx + '); closeModal(\'cashierSizePickerModal\');" ' +
        'class="gold-btn btn-block" style="margin-bottom:8px;background:#1e1e28;' +
        'color:#fbbf24;border:1px solid #fbbf24;display:flex;justify-content:space-between;' +
        'padding:12px 16px;font-weight:900;">' +
        '<span>' + s.label + '</span><span>' + cleanPrice(s.price).toLocaleString('ar-IQ') + ' د.ع</span>' +
        '</button>'
    ).join('');

    openModal('cashierSizePickerModal');
}

function changePosCartQty(id, change) {
    const item = posCart.find(c =>
        String(c.id) === String(id) || cleanPrice(c.id) === cleanPrice(id)
    );
    if (item) {
        item.qty += change;
        if (item.qty <= 0)
            posCart = posCart.filter(c =>
                String(c.id) !== String(id) && cleanPrice(c.id) !== cleanPrice(id)
            );
    }
    recalculateActiveDiscount();
    renderPosCart();
}

function clearPosCart() {
    posCart = [];
    clearAllDiscounts();
    renderPosCart();

    // 🆕 نصفّر خيار "إضافة على فاتورة سابقة" مع كل سلة جديدة - يمنع
    // بقاءه مفعّل بالغلط للطلب الجاي
    const linkChk = document.getElementById('posLinkToPrevOrder');
    if (linkChk) { linkChk.checked = false; togglePrevOrderLinkBox(); }
}

function addNoteToCartItem(cartIndex, noteText) {
    if (!posCart[cartIndex]) return;
    if (!posCart[cartIndex].itemNotes) posCart[cartIndex].itemNotes = [];
    if (!posCart[cartIndex].itemNotes.includes(noteText)) {
        posCart[cartIndex].itemNotes.push(noteText);
        renderPosCart();
    }
}

function removeNoteFromCartItem(cartIndex, noteIdx) {
    if (posCart[cartIndex] && posCart[cartIndex].itemNotes) {
        posCart[cartIndex].itemNotes.splice(noteIdx, 1);
        renderPosCart();
    }
}

function addCustomItemNotePrompt(cartIndex) {
    const text = prompt("أدخل ملاحظة مخصصة:");
    if (text && text.trim()) addNoteToCartItem(cartIndex, text.trim());
}

/* ==========================================
   🏷️ الخصومات - مع تأكيد المالك
   ========================================== */
function toggleFreeDiscount() {
    const subtotal = posCart.reduce((s,i) => s + cleanPrice(i.price)*cleanPrice(i.qty), 0);
    if (subtotal === 0) return alert("السلة فارغة!");

    if (activeDiscountType === 'free') {
        clearAllDiscounts();
        return;
    }

    // 🔐 يحتاج موافقة المالك
    requireOwnerPin('خصم مجاني (100%)', () => {
        activeDiscountType = 'free';
        posDiscountAmount  = subtotal;
        logAudit('خصم مجاني', {
            amount:     subtotal,
            cashier:    activeCashierUser ? activeCashierUser.name : '-',
            itemsCount: posCart.length
        });
        updateDiscountUIState('free', '🎉 مجاني (100%)');
        renderPosCart();
    });
}

function togglePercentDiscount() {
    const subtotal = posCart.reduce((s,i) => s + cleanPrice(i.price)*cleanPrice(i.qty), 0);
    if (subtotal === 0) return alert("السلة فارغة!");

    if (activeDiscountType === 'percent') {
        clearAllDiscounts();
        return;
    }

    const inputPercent = prompt("أدخل نسبة الخصم (1-100):", currentPercentValue || "10");
    if (!inputPercent) return;
    const pVal = Math.min(100, Math.max(1, cleanPrice(inputPercent) || 0));

    // 🔐 أكثر من 20% يحتاج موافقة المالك
    const doApply = () => {
        currentPercentValue = pVal;
        activeDiscountType  = 'percent';
        posDiscountAmount   = Math.round((subtotal * pVal) / 100);
        logAudit('خصم نسبة', {
            pct:    pVal,
            amount: posDiscountAmount,
            cashier: activeCashierUser ? activeCashierUser.name : '-'
        });
        updateDiscountUIState('percent', '🏷️ خصم ' + pVal + '%');
        renderPosCart();
    };

    if (pVal > 20) {
        requireOwnerPin('خصم ' + pVal + '%', doApply);
    } else {
        doApply();
    }
}

function promptAmountDiscount() {
    const subtotal = posCart.reduce((s,i) => s + cleanPrice(i.price)*cleanPrice(i.qty), 0);
    if (subtotal === 0) return alert("السلة فارغة!");

    if (activeDiscountType === 'amount') {
        clearAllDiscounts();
        return;
    }

    const inputAmt = prompt("أدخل قيمة الخصم (د.ع):", posDiscountAmount || "1000");
    if (!inputAmt) return;
    const amt = Math.max(0, cleanPrice(inputAmt) || 0);

    const doApply = () => {
        activeDiscountType = 'amount';
        posDiscountAmount  = amt;
        logAudit('خصم مبلغ', {
            amount:  amt,
            cashier: activeCashierUser ? activeCashierUser.name : '-'
        });
        updateDiscountUIState('amount', '💵 خصم ' + amt.toLocaleString('ar-IQ') + ' د.ع');
        renderPosCart();
    };

    // خصم أكثر من 5000 يحتاج موافقة
    if (amt > 5000) {
        requireOwnerPin('خصم مبلغ ' + amt.toLocaleString('ar-IQ') + ' د.ع', doApply);
    } else {
        doApply();
    }
}

function clearAllDiscounts() {
    activeDiscountType  = null;
    posDiscountAmount   = 0;
    mim89CouponPercent  = 0;
    currentPercentValue = 0;
    updateDiscountUIState(null, '');
    const clearBtn = document.getElementById('btnClearDiscountX');
    if (clearBtn) clearBtn.style.display = 'none';
    renderPosCart();
}

function recalculateActiveDiscount() {
    const subtotal = posCart.reduce((s,i) => s + cleanPrice(i.price)*cleanPrice(i.qty), 0);
    if (subtotal === 0) { clearAllDiscounts(); return; }
    if (activeDiscountType === 'free')    posDiscountAmount = subtotal;
    if (activeDiscountType === 'percent') posDiscountAmount = Math.round((subtotal * currentPercentValue) / 100);
    if (activeDiscountType === 'coupon' && mim89CouponPercent > 0)
        posDiscountAmount = Math.round((subtotal * mim89CouponPercent) / 100);
    // الخصم ما يصير أكبر من السلة
    if (posDiscountAmount > subtotal) posDiscountAmount = subtotal;
}
let mim89CouponPercent = 0;

function updateDiscountUIState(type, badgeText) {
    const badge    = document.getElementById('discountStatusBadge');
    const clearBtn = document.getElementById('btnClearDiscountX');
    if (badge) {
        badge.innerText      = badgeText || '';
        badge.style.display  = badgeText ? 'inline-block' : 'none';
    }
    if (clearBtn) clearBtn.style.display = type ? 'inline-flex' : 'none';
}

function applyCouponAtCashier() {
    const subtotal = posCart.reduce((s,i) => s + cleanPrice(i.price)*cleanPrice(i.qty), 0);
    if (subtotal === 0) return alert("السلة فارغة!");
    if (activeDiscountType === 'coupon') { clearAllDiscounts(); return; }

    const codeRaw = prompt("أدخل كود الكوبون:");
    if (!codeRaw) return;
    const code    = codeRaw.trim().toUpperCase();
    const coupons = getData('sys_coupons') || [];
    const found   = coupons.find(c => c.code === code && c.active !== false);

    if (!found) return alert("⚠️ الكود غير صحيح أو غير مفعّل!");

    activeDiscountType = 'coupon';
    // 🎯 دقة: كوبون النسبة يتحدث لما تتغير السلة (كان يضل على مبلغ السلة القديم)
    mim89CouponPercent = found.type === 'percent' ? cleanPrice(found.value) : 0;
    posDiscountAmount  = found.type === 'percent'
        ? Math.round((subtotal * cleanPrice(found.value)) / 100)
        : Math.min(cleanPrice(found.value), subtotal);
    logAudit('كوبون خصم', { code, amount: posDiscountAmount });
    updateDiscountUIState('coupon', '🏷️ كوبون ' + found.code);
    renderPosCart();
}

/* ==========================================
   🛒 عرض السلة
   ========================================== */
// 🆕 تفصيل الحساب فوق المجموع: الأصناف، الخصم، التوصيل - حتى الكاشير يشوف
// بالضبط شلون طلع المبلغ قبل ما يطبع
function renderPosTotalsBreakdown(subtotal, discount, deliveryFee) {
    const totalEl = document.getElementById('posTotalAmount');
    if (!totalEl) return;
    let box = document.getElementById('posTotalsBreakdown');
    if (!box) {
        box = document.createElement('div');
        box.id = 'posTotalsBreakdown';
        box.className = 'pos-breakdown';
        const row = totalEl.closest('div');
        if (row && row.parentNode) row.parentNode.insertBefore(box, row);
    }
    const fmt = n => Math.round(n).toLocaleString('ar-IQ') + ' د.ع';
    const items = posCart.reduce((s,i) => s + cleanPrice(i.qty), 0);
    if (!subtotal) { box.innerHTML = ''; return; }
    box.innerHTML =
        '<div><span>الأصناف (' + items + ')</span><span>' + fmt(subtotal) + '</span></div>' +
        (discount > 0 ? '<div class="neg"><span>الخصم</span><span>− ' + fmt(discount) + '</span></div>' : '') +
        (deliveryFee > 0 ? '<div><span>التوصيل</span><span>+ ' + fmt(deliveryFee) + '</span></div>' : '');
}

function renderPosCart() {
    const list    = document.getElementById('posCartList');
    const totalEl = document.getElementById('posTotalAmount');
    if (!list) return;

    if (posCart.length === 0) {
        list.innerHTML =
            '<p style="text-align:center;color:#555;font-size:0.8rem;padding:14px;">' +
            'اختر الوجبات للإضافة</p>';
        if (totalEl) totalEl.innerText = "0 د.ع";
        renderPosTotalsBreakdown(0, 0, 0);
        return;
    }

    const quickNotes = getData('sys_quick_kitchen_notes') ||
        ["بدون ثوم 🧄","سبايسي 🌶️","صوص زيادة 🧀","بدون مخلل 🥒"];
    let subtotal = 0;

    let html = posCart.map((item, index) => {
        const itemTotal = cleanPrice(item.price) * cleanPrice(item.qty);
        subtotal += itemTotal;

        const notesTags = (item.itemNotes && item.itemNotes.length > 0)
            ? '<div style="display:flex;gap:3px;flex-wrap:wrap;margin-top:3px;">' +
              item.itemNotes.map((n,nIdx) =>
                '<span style="background:#1e1e28;color:#fbbf24;font-size:0.68rem;' +
                'padding:1px 6px;border-radius:4px;border:1px solid #333;">' + n +
                ' <b onclick="removeNoteFromCartItem(' + index + ',' + nIdx + ')" ' +
                'style="cursor:pointer;color:#ef4444;">×</b></span>'
              ).join('') + '</div>'
            : '';

        const quickBtns =
            '<div style="display:flex;gap:3px;flex-wrap:wrap;margin-top:4px;">' +
            quickNotes.map(qn =>
                '<button onclick="addNoteToCartItem(' + index + ',\'' +
                qn.replace(/'/g,"\\'") + '\')" ' +
                'style="font-size:0.62rem;background:#111116;color:#aaa;' +
                'border:1px solid #2a2a36;padding:2px 5px;border-radius:3px;cursor:pointer;">' +
                qn + '</button>'
            ).join('') +
            '<button onclick="addCustomItemNotePrompt(' + index + ')" ' +
            'style="font-size:0.62rem;background:#1e1e28;color:#fbbf24;' +
            'border:1px solid #333;padding:2px 5px;border-radius:3px;cursor:pointer;">' +
            '✏️</button></div>';

        return '<div style="background:#111116;padding:7px;border-radius:7px;' +
            'margin-bottom:5px;border:1px solid #1e1e28;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;">' +
            '<strong style="color:#fff;font-size:0.82rem;">' + item.name + '</strong>' +
            '<div style="display:flex;gap:4px;align-items:center;">' +
            '<button onclick="changePosCartQty(\'' + item.id + '\',-1)" ' +
            'style="width:26px;height:26px;background:#1e1e28;color:#fff;' +
            'border:1px solid #333;border-radius:5px;cursor:pointer;font-size:1rem;">−</button>' +
            '<span style="color:#fbbf24;font-weight:900;font-size:0.9rem;">' + item.qty + '</span>' +
            '<button onclick="changePosCartQty(\'' + item.id + '\',1)" ' +
            'style="width:26px;height:26px;background:#1e1e28;color:#fff;' +
            'border:1px solid #333;border-radius:5px;cursor:pointer;font-size:1rem;">+</button>' +
            '</div></div>' +
            '<div style="display:flex;justify-content:space-between;color:#888;' +
            'font-size:0.72rem;margin-top:2px;">' +
            '<span>' + cleanPrice(item.price).toLocaleString('ar-IQ') +
            ' × ' + item.qty + '</span>' +
            '<strong style="color:#fbbf24;">' +
            itemTotal.toLocaleString('ar-IQ') + ' د.ع</strong>' +
            '</div>' + notesTags + quickBtns + '</div>';
    }).join('');

    // 🎯 الملاحظات كانت تنمسح كل ما تضيف صنف (الحقل ينبني من جديد) - نحتفظ بيها
    const prevNotes = document.getElementById('posOrderNotesInput')?.value || '';

    // حقل الملاحظات العامة
    html += '<div style="margin-top:6px;border-top:1px dashed #222;padding-top:5px;">' +
        '<input type="text" id="posOrderNotesInput" placeholder="ملاحظات الطلب..." ' +
        'style="width:100%;padding:6px;background:#0d0d11;border:1px solid #2a2a36;' +
        'border-radius:5px;color:#fff;font-size:0.78rem;box-sizing:border-box;"></div>';

    list.innerHTML = html;
    if (prevNotes) {
        const notesEl = document.getElementById('posOrderNotesInput');
        if (notesEl) notesEl.value = prevNotes;
    }

    const deliveryFee = getPosDeliveryFee();
    const finalTotal  = Math.max(0, subtotal - posDiscountAmount) + deliveryFee;
    renderPosTotalsBreakdown(subtotal, posDiscountAmount, deliveryFee);

    if (totalEl) {
        if (posDiscountAmount > 0) {
            totalEl.innerHTML =
                '<span style="text-decoration:line-through;color:#555;font-size:0.82rem;' +
                'margin-left:5px;">' +
                (subtotal + deliveryFee).toLocaleString('ar-IQ') + '</span> ' +
                (finalTotal === 0
                    ? '<span style="color:#10b981;">مجاني 🎉</span>'
                    : finalTotal.toLocaleString('ar-IQ') + ' د.ع');
        } else {
            totalEl.innerText = finalTotal.toLocaleString('ar-IQ') + ' د.ع';
        }
    }
}

/* ==========================================
   🖥️ شبكة المنتجات بالكاشير
   ========================================== */
function renderPosCategoriesBar() {
    const catBar = document.getElementById('posCategoriesBar');
    if (!catBar) return;
    const categories = getData('sys_categories') || [];
    const cur = String(currentPosCategory);

    let html = '<button class="category-tab' + (cur==='all'?' active':'') +
        '" onclick="loadPosDirectMenu(\'all\',this)">الكل 🍔</button>';
    categories.forEach(c => {
        const isActive = String(c.id) === cur;
        html += '<button class="category-tab' + (isActive?' active':'') +
            '" onclick="loadPosDirectMenu(\'' + c.id + '\',this)">' +
            c.name + '</button>';
    });
    catBar.innerHTML = html;
}

function loadPosDirectMenu(catId = 'all', btnElement = null) {
    currentPosCategory = catId;
    if (btnElement) {
        document.querySelectorAll('#posCategoriesBar .category-tab')
            .forEach(b => b.classList.remove('active'));
        btnElement.classList.add('active');
    } else {
        renderPosCategoriesBar();
    }

    const items = getData('sys_items') || [];
    const grid  = document.getElementById('posProductsGrid');
    if (!grid) return;

    const active   = items.filter(i => !i.isPaused);
    let   filtered = catId === 'all' ? active
        : active.filter(i => String(getItemCategory(i)) === String(catId));
    filtered.sort((a,b) => cleanPrice(a.price) - cleanPrice(b.price));

    if (filtered.length === 0) {
        grid.innerHTML =
            '<p style="color:#555;grid-column:1/-1;text-align:center;padding:20px;">' +
            'لا توجد وجبات في هذا القسم</p>';
        return;
    }

    grid.innerHTML = filtered.map(item => {
        const isOut = isItemOutOfStock(item.id);
        return '<div class="pos-product-card"' +
            (isOut ? ' style="opacity:0.45;"' : '') +
            (isOut ? '' : ' onclick="addToPosCart(\'' + item.id + '\')"') + '>' +
            (isOut ? '<span style="position:absolute;top:4px;left:4px;background:#ef4444;' +
                'color:#fff;font-size:0.6rem;font-weight:900;padding:2px 6px;' +
                'border-radius:4px;">نافذ</span>' : '') +
            '<img src="' + (item.image || item.img || '') +
            '" class="pos-product-img" onerror="this.src=\'\';">' +
            '<div style="font-size:0.78rem;color:#fff;margin:4px 0 2px;' +
            'font-weight:700;line-height:1.25;">' + item.name + '</div>' +
            '<span style="font-size:0.8rem;color:#fbbf24;font-weight:900;">' +
            cleanPrice(item.price).toLocaleString('ar-IQ') + ' د.ع</span>' +
            '</div>';
    }).join('');
}

function filterPosProducts() {
    const query  = document.getElementById('posSearchInput')?.value.toLowerCase() || '';
    const items  = getData('sys_items');
    const grid   = document.getElementById('posProductsGrid');
    if (!grid) return;
    let filtered = items.filter(i => i.name.toLowerCase().includes(query));
    filtered.sort((a,b) => cleanPrice(a.price) - cleanPrice(b.price));
    grid.innerHTML = filtered.map(item => {
        const isOut = isItemOutOfStock(item.id);
        return '<div class="pos-product-card"' +
            (isOut ? ' style="opacity:0.45;"' : '') +
            (isOut ? '' : ' onclick="addToPosCart(\'' + item.id + '\')"') + '>' +
            '<img src="' + (item.image || item.img || '') +
            '" class="pos-product-img" onerror="this.src=\'\';">' +
            '<div style="font-size:0.78rem;color:#fff;margin:4px 0 2px;font-weight:700;">' +
            item.name + '</div>' +
            '<span style="font-size:0.8rem;color:#fbbf24;font-weight:900;">' +
            cleanPrice(item.price).toLocaleString('ar-IQ') + ' د.ع</span>' +
            '</div>';
    }).join('');
}

function loadDriversAndAppDropdowns() {
    const drivers   = getData('sys_drivers') || [];
    // 🛠️ إصلاح جذري مهم جداً: كانت هذي القائمة تحتوي أسماء تطبيقات وهمية
    // مكتوبة يدوياً بالكود ("تطبيق طلباتي"، "تطبيق توترز"، "تطبيق بلي")،
    // منفصلة تماماً عن المنصات الحقيقية المسجّلة فعلياً بـ"شركات التوصيل
    // الخارجية" (الخزينة). فلو سجّلت منصة باسم مختلف (مثلاً "طلبات" بدون
    // "تطبيق")، الطلب يتحفظ باسم غير مطابق، وما يظهر أبداً بـ"ذمة تطبيقات
    // التوصيل" لأن المطابقة تكون بالاسم بالضبط. الحين تُسحب القائمة مباشرة
    // من المنصات المسجّلة فعلياً - أي منصة تضيفها تطلع هنا تلقائياً.
    const platforms = getData('sys_delivery_platforms') || [];
    const select    = document.getElementById('posDriverSelect');
    if (!select) return;

    select.innerHTML =
        '<option value="">-- اختر سائق / تطبيق --</option>' +
        // 🆕 حوض السواق المفتوح - الطلب يصير متاح لكل السواق المسجّلين
        // بنفس اللحظة، وأول وحد يضغط "استلام" بصفحته ياخذه (نفس مبدأ
        // تطبيقات التوصيل الكبيرة) - مفيد جداً لما يصير عندك أكثر من سائق
        '<option value="' + OPEN_DRIVER_POOL_MARKER + '">🔓 حوض السواق المفتوح (لأي سائق متاح)</option>' +
        '<optgroup label="🛵 سائقو المطعم">' +
        drivers.map(d =>
            '<option value="' + d.name + '">' + d.name +
            ' (' + (d.phone || 'مطعم') + ')</option>'
        ).join('') +
        '</optgroup>' +
        (platforms.length > 0
            ? '<optgroup label="📱 منصات التوصيل المسجّلة">' +
              platforms.map(p =>
                  '<option value="' + p.name + '">📱 ' + p.name + '</option>'
              ).join('') +
              '</optgroup>'
            : '');
}

/* ==========================================
   💰 حاسبة النقد
   ========================================== */
function openQuickCashModal() {
    if (!posCart || posCart.length === 0)
        return alert("⚠️ السلة فارغة!");

    if (selectedPosOrderType === 'delivery') {
        const driver = document.getElementById('posDriverSelect')?.value;
        if (!driver) return alert("⚠️ اختر سائق التوصيل أولاً!");
    }

    const subtotal    = posCart.reduce((s,i) => s + cleanPrice(i.price)*cleanPrice(i.qty), 0);
    const deliveryFee = getPosDeliveryFee();
    const netTotal    = Math.max(0, subtotal - posDiscountAmount) + deliveryFee;

    const reqEl = document.getElementById('modalCashTotalReq');
    if (reqEl) reqEl.innerText = netTotal.toLocaleString('ar-IQ') + " د.ع";

    const cashInput = document.getElementById('cashGivenInput');
    if (cashInput) cashInput.value = netTotal;

    calculateCashChange();
    openModal('quickCashModal');
}

function setCashGiven(amount) {
    const cashInput = document.getElementById('cashGivenInput');
    if (cashInput) { cashInput.value = amount; calculateCashChange(); }
}

function calculateCashChange() {
    const subtotal    = posCart.reduce((s,i) => s + cleanPrice(i.price)*cleanPrice(i.qty), 0);
    const deliveryFee = getPosDeliveryFee();
    const netTotal    = Math.max(0, subtotal - posDiscountAmount) + deliveryFee;
    const cashGiven   = cleanPrice(document.getElementById('cashGivenInput')?.value || 0);
    const change      = cashGiven - netTotal;

    const changeEl = document.getElementById('cashChangeResult');
    if (changeEl) {
        if (change < 0) {
            changeEl.innerText    = 'ناقص ' + Math.abs(change).toLocaleString('ar-IQ') + ' د.ع';
            changeEl.style.color  = '#ef4444';
        } else {
            changeEl.innerText    = change.toLocaleString('ar-IQ') + ' د.ع';
            changeEl.style.color  = '#10b981';
        }
    }
}

/* ==========================================
   🖨️ الطباعة - مُصلحة (خطوتان فقط)
   ========================================== */

// 🛠️ إصلاح كبير: رقم الطلب يُحضَّر محلياً فوراً
// ثم يُزامن مع السحابة في الخلفية
let isProceedingToPrint = false;
async function proceedToPrintAfterCash() {
    if (isProceedingToPrint) return; // يمنع الضغط المزدوج (كل ضغطة تحجز رقم)
    isProceedingToPrint = true;
    try { await proceedToPrintAfterCashInner(); } finally { isProceedingToPrint = false; }
}
async function proceedToPrintAfterCashInner() {
    const subtotal    = posCart.reduce((s,i) => s + cleanPrice(i.price)*cleanPrice(i.qty), 0);
    const deliveryFee = getPosDeliveryFee();
    const netTotal    = Math.max(0, subtotal - posDiscountAmount) + deliveryFee;
    const cashGiven   = cleanPrice(document.getElementById('cashGivenInput')?.value || 0);

    if (cashGiven < netTotal && selectedPosPaymentMethod === 'cash') {
        return alert("⚠️ المبلغ المستلم أقل من المطلوب!");
    }

    const isEmpAccount = selectedPosPaymentMethod === 'employee';
    const empAccountName = isEmpAccount ? (document.getElementById('posEmployeeAccountSelect')?.value || '') : '';
    if (isEmpAccount && !empAccountName) return alert('⚠️ اختر الموظف اللي راح تنسجل عليه الفاتورة!');

    const custInfo   = getPosCustomerInfo();
    const driverName = selectedPosOrderType === 'delivery'
        ? (document.getElementById('posDriverSelect')?.value || 'غير محدد') : '-';
    // 🆕🛠️ توصيل عن طريق منصة = لا منطقة إله أي معنى (لا بالكاشير ولا
    // بتذكرة المطبخ ولا بفاتورة الزبون) - المنصة توصّل بطريقتها الخاصة
    const isPlatformOrder = selectedPosOrderType === 'delivery' &&
        driverName && driverName !== 'غير محدد' && isPlatformDeliveryName(driverName);
    const areaVal    = document.getElementById('posAreaSelect')?.value || '';
    const area       = isPlatformOrder ? ''
        : areaVal === '__other__' ? 'منطقة أخرى'
        : (areaVal || (selectedPosOrderType === 'delivery' ? 'توصيل' : 'داخل المطعم'));

    // ✅ رقم الطلب يُحجز مرة وحدة فقط هنا (بدون حجز مسبق وبدون استدعاء ثاني)
    const orderNumSeq = await allocateOrderNumber();

    activePendingPrintOrder = {
        id:            "ORD_" + Date.now(),
        orderNum:      orderNumSeq,
        customerName:  custInfo.name,
        phone:         custInfo.phone,
        orderType:     selectedPosOrderType === 'delivery' ? 'توصيل'
                     : selectedPosOrderType === 'takeaway' ? 'سفري' : 'صالة',
        area:          area,
        paymentMethod: isEmpAccount ? 'حساب موظف' : (selectedPosPaymentMethod === 'cash' ? 'كاش' : 'فيزا'),
        employeeAccount: isEmpAccount ? empAccountName : null,
        driverName:    driverName,
        // 🆕 لو هذي إضافة على فاتورة سابقة (زبون طلب شي زيادة بعد ما
        // طبعنا فاتورته الأولى) - نحفظ رقم الفاتورة الأصلية حتى تذكرة
        // المطبخ توضحه صراحة، بدل رقم جديد يلخبط المطبخ
        linkedToOrderNum: document.getElementById('posLinkToPrevOrder')?.checked
            ? cleanPrice(document.getElementById('posLinkedOrderNum')?.value) || null
            : null,
        // 🆕 رقم فاتورة المنصة الخارجي (بلي/طلبات...) - يربط رقم فاتورتك
        // الداخلي برقم فاتورتهم، يسهّل المطابقة عند التسوية الشهرية
        platformOrderRef: (driverName && isPlatformDeliveryName(driverName))
            ? (document.getElementById('posPlatformOrderRef')?.value || '').trim() || null
            : null,
        // 🆕 موقع GPS - يُستخرج من رابط خرائط جوجل الملصق (لو موجود)، وينحفظ
        // بالطلب حتى يوصل للسائق مباشرة بدون ما يحتاج يسأل الزبون العنوان
        gpsLocation:   parseGpsLinkToLatLng(document.getElementById('posGpsLink')?.value),
        items: posCart.map(i => ({
    id:          i.id,
    name:        String(i.name || ''),
    qty:         parseInt(i.qty) || 1,
    price:       parseInt(cleanPrice(i.price)) || 0,
    itemNotes:   Array.isArray(i.itemNotes) ? i.itemNotes : [],
    // 🆕 نحافظ على هذي الحقول لو الصنف بوكس/عرض مجمّع - عشان تذكرة المطبخ
    // تقدر تطبع تفكيك مكوناته (شنو بالضبط لازم يجهزون)، مو بس اسم البوكس
    isCombo:     !!i.isCombo,
    ingredients: i.isCombo ? String(i.ingredients || '') : undefined
})),
        subtotal:      subtotal,
        discount:      posDiscountAmount,
        deliveryFee:   deliveryFee,
        totalAmount:   netTotal,
        cashGiven:     isEmpAccount ? 0 : cashGiven,
        cashChange:    isEmpAccount ? 0 : Math.max(0, cashGiven - netTotal),
        dateDate:      getTodayString(),
        timestamp:     new Date().toLocaleTimeString('ar-IQ',
            { hour:'2-digit', minute:'2-digit' }),
        createdTimestamp: Date.now(),
        cashierName:   activeCashierUser ? activeCashierUser.name : 'الرئيسي',
        isSettled:     false,
        webOrderDocId: window.mim89LinkedWebDocId || null,
        orderNotes:    document.getElementById('posOrderNotesInput')?.value.trim() || ''
    };
    window.mim89LinkedWebDocId = null;

    // حفظ بيانات الزبون
    if (custInfo.phone !== '-') {
        saveCustomerRecord(custInfo.name, custInfo.phone, area, '');
    }

    isCustomerPrinted = false;
    isKitchenPrinted  = false;
    updatePrintStatusBadges();
    closeModal('quickCashModal');

    // 🚀 طباعة مباشرة فوراً عبر الجسر
    await printBothViaBridge(null);
}

function updatePrintStatusBadges() {
    const custBadge = document.getElementById('custPrintBadge');
    const kitBadge  = document.getElementById('kitchenPrintBadge');
    if (custBadge) {
        custBadge.innerText    = isCustomerPrinted ? "✅ تمت" : "(لم تُطبع)";
        custBadge.style.color  = isCustomerPrinted ? "#10b981" : "#888";
    }
    if (kitBadge) {
        kitBadge.innerText    = isKitchenPrinted ? "✅ تمت" : "(لم تُطبع)";
        kitBadge.style.color  = isKitchenPrinted ? "#10b981" : "#888";
    }
}

/* ==========================================
   🔴 طابور إعادة المحاولة لطباعة المطبخ - يحل مشكلة انقطاع الكهرباء
   ========================================== */
const KITCHEN_QUEUE_KEY = 'sys_kitchen_print_queue';
let kitchenRetryTimer = null;

// إضافة طلب لطابور إعادة المحاولة (فشلت طباعة مطبخه لأي سبب)
function addToKitchenRetryQueue(ord) {
    let queue = JSON.parse(localStorage.getItem(KITCHEN_QUEUE_KEY) || '[]');
    if (queue.some(q => String(q.orderId) === String(ord.id))) return; // موجود أصلاً بالطابور
    queue.push({ orderId: ord.id, orderNum: ord.orderNum, addedAt: Date.now() });
    localStorage.setItem(KITCHEN_QUEUE_KEY, JSON.stringify(queue));
    updateKitchenQueueBanner();
    startKitchenRetryLoop();
}

// تنبيه ثابت بأسفل الشاشة - يضل ظاهر لين تنطبع كل التذاكر المعلّقة، ما
// يعتمد على تذكّر الكاشير أبداً
function updateKitchenQueueBanner() {
    const queue = JSON.parse(localStorage.getItem(KITCHEN_QUEUE_KEY) || '[]');
    let banner = document.getElementById('kitchenQueueBanner');

    if (queue.length === 0) {
        if (banner) banner.remove();
        return;
    }

    if (!banner) {
        banner = document.createElement('div');
        banner.id = 'kitchenQueueBanner';
        banner.style.cssText =
            'position:fixed;bottom:0;right:0;left:0;z-index:99998;' +
            'background:#3d0d0d;color:#fff;text-align:center;padding:10px 14px;' +
            'font-weight:900;font-size:0.85rem;cursor:pointer;' +
            'border-top:2px solid #ef4444;box-shadow:0 -4px 12px rgba(0,0,0,0.4);';
        banner.onclick = () => retryKitchenQueueNow();
        document.body.appendChild(banner);
    }
    banner.innerHTML = '🔴 ' + queue.length + ' تذكرة مطبخ بانتظار الطباعة (يحاول تلقائياً) — ' +
        'أرقام: ' + queue.map(q => '#' + q.orderNum).join('، ') +
        ' <span style="text-decoration:underline;">— اضغط للمحاولة الآن</span>';
}

// يبدأ حلقة إعادة المحاولة الدورية (كل 20 ثانية) - تتوقف لحالها لما
// يفضى الطابور كامل
function startKitchenRetryLoop() {
    if (kitchenRetryTimer) return; // شغّالة أصلاً
    kitchenRetryTimer = setInterval(retryKitchenQueueNow, 20000);
}

// تنفيذ محاولة إعادة طباعة فعلية - بالتسلسل وحدة وحدة (مو دفعة وحدة)
// حتى ما تتزاحم كل التذاكر المتراكمة على الطابعة دفعة وحدة لما ترجع
// الكهرباء فجأة، ويضمن ترتيب صحيح حسب وقت الطلب
async function retryKitchenQueueNow() {
    let queue = JSON.parse(localStorage.getItem(KITCHEN_QUEUE_KEY) || '[]');
    if (queue.length === 0) {
        if (kitchenRetryTimer) { clearInterval(kitchenRetryTimer); kitchenRetryTimer = null; }
        updateKitchenQueueBanner();
        return;
    }

    queue.sort((a,b) => a.addedAt - b.addedAt); // الأقدم أولاً - نفس ترتيب وصول الطلبات
    const allOrders = getData('sys_completed_orders') || [];
    const stillPending = [];
    let succeededCount = 0;

    for (const q of queue) {
        const ord = allOrders.find(o => String(o.id) === String(q.orderId));
        if (!ord) continue; // الطلب انحذف لأي سبب نادر - نتجاهله ونشيله من الطابور

        try {
            const resp = await fetch(getPrintBridgeUrl(), {
                method:  'POST',
                headers: { 'Content-Type': 'application/json' },
                body:    JSON.stringify({
                    paperWidth: getInvoiceDesign().paperWidth,
fontScale: getInvoiceDesign().fontScale || '1.0',
                    jobs: [{ printer: 'kitchen', lines: buildKitchenTicketLines(ord), openDrawer: false }]
                })
            });
            const r = await resp.json();
            if (r.success) succeededCount++;
            else stillPending.push(q);
        } catch (_) {
            stillPending.push(q); // الجسر أو الطابعة لسا مو راجعة - نحاول بالدورة الجاية
        }

        // 🆕 فاصل 2.5 ثانية بين كل طباعة والثانية - أغلب الطابعات
        // الحرارية الرخيصة عندها ذاكرة داخلية محدودة، ولو وصلها طلب
        // طباعة ثاني بسرعة قبل ما تخلص الأول (خصوصاً بعد رجوع الكهرباء
        // وفيه طابور متراكم)، ممكن تتجاهل الطلب الأول وتطبع بس الأخير
        if (queue.indexOf(q) < queue.length - 1) {
            await new Promise(resolve => setTimeout(resolve, 2500));
        }
    }

    localStorage.setItem(KITCHEN_QUEUE_KEY, JSON.stringify(stillPending));
    updateKitchenQueueBanner();

    // 🆕 تنبيه مرئي بنتيجة المحاولة - يخلي الكاشير يشوف بعينه شنو صار
    // بالضبط، بدل سجل صامت بالكونسول محد يشوفه
    if (succeededCount > 0 || stillPending.length > 0) {
        const notice = document.createElement('div');
        notice.style.cssText = 'position:fixed;bottom:60px;left:50%;transform:translateX(-50%);' +
            'background:#1e1e28;color:#fff;padding:10px 18px;border-radius:8px;' +
            'font-weight:700;font-size:0.8rem;z-index:99999;box-shadow:0 4px 12px rgba(0,0,0,0.4);' +
            'border:1px solid ' + (stillPending.length > 0 ? '#f59e0b' : '#10b981') + ';';
        notice.innerText = (succeededCount > 0 ? '✅ طُبعت ' + succeededCount + ' تذكرة. ' : '') +
            (stillPending.length > 0 ? '⏳ لسا ' + stillPending.length + ' بالانتظار.' : '🎉 كلها انطبعت!');
        document.body.appendChild(notice);
        setTimeout(() => notice.remove(), 4000);
    }

    if (succeededCount > 0) {
        console.log('✅ طُبعت ' + succeededCount + ' تذكرة مطبخ كانت متراكمة بالطابور.');
    }
}

// إعادة محاولة فورية يدوية (لما الكاشير يضغط التنبيه بنفسه، بدون انتظار
// الـ 20 ثانية التلقائية)
function manualRetryKitchenQueue() { retryKitchenQueueNow(); }

/* ==========================================
   ☁️ طابور إعادة محاولة رفع الفواتير للسحابة - يحل مشكلة الفواتير
   اللي تضل بجهاز الكاشير المحلي وحده وما توصل لأي جهاز ثاني
   ========================================== */
// 🆕 دالة مشتركة: تعليم فاتورة كـ"مؤكدة الرفع للسحابة" - أساس ضروري
// يحمي أي فاتورة لسا ما توصلت السحابة من الحذف التلقائي وقت صيانة الذاكرة
/* ==========================================
   👤 بوابة الموظفين - دوال مشتركة (تُستخدم من employee.html و admin.html)
   ========================================== */

// تسجيل حضور (بداية الدوام) - وقت حقيقي بالمللي ثانية
async function employeeClockIn(employeeId) {
    const today = getTodayString();
    let attendance = getData('sys_attendance') || [];
    const existing = attendance.find(a => a.employeeId === employeeId && a.dateDate === today);

    if (existing && existing.clockInTime && !existing.clockOutTime) {
        return { ok: false, msg: 'مسجّل حضور أصلاً اليوم.' };
    }

    // 🆕 التقاط الموقع صامتاً بالخلفية - ما يظهر أي شي للموظف، ولا
    // ينتظره (لو تأخر الجهاز بإعطاء الموقع، التسجيل يكمل عادي بدونه)
    const locationData = await silentlyCaptureClockInLocation();

    if (existing) {
        existing.clockInTime = Date.now();
        existing.clockOutTime = null;
        existing.status = 'present';
        existing.clockInLocation = locationData;
    } else {
        attendance.push({
            employeeId, dateDate: today, status: 'present',
            clockInTime: Date.now(), clockOutTime: null, timestamp: Date.now(),
            clockInLocation: locationData
        });
    }
    setData('sys_attendance', attendance);
    return { ok: true };
}

// تسجيل انصراف (نهاية الدوام) - يحسب الساعات المنجزة تلقائياً
function employeeClockOut(employeeId) {
    const today = getTodayString();
    let attendance = getData('sys_attendance') || [];
    const existing = attendance.find(a => a.employeeId === employeeId && a.dateDate === today);

    if (!existing || !existing.clockInTime) return { ok: false, msg: 'ما سجّلت حضور اليوم أصلاً.' };
    if (existing.clockOutTime)          return { ok: false, msg: 'مسجّل انصراف أصلاً.' };

    existing.clockOutTime  = Date.now();
    existing.hoursWorked   = +((existing.clockOutTime - existing.clockInTime) / 3600000).toFixed(2);
    setData('sys_attendance', attendance);
    return { ok: true, hours: existing.hoursWorked };
}

// حالة حضور الموظف اليوم بالضبط (مسجّل دخول؟ خرج؟ لا شي؟)
function getEmployeeTodayAttendance(employeeId) {
    const today = getTodayString();
    const attendance = getData('sys_attendance') || [];
    return attendance.find(a => a.employeeId === employeeId && a.dateDate === today) || null;
}

// ملخص هذا الشهر: أيام حضور + إجمالي الساعات
function getEmployeeMonthSummary(employeeId) {
    const thisMonth = getTodayString().slice(0, 7);
    const attendance = getData('sys_attendance') || [];
    const monthRecords = attendance.filter(a =>
        a.employeeId === employeeId && a.status === 'present' &&
        String(a.dateDate).slice(0, 7) === thisMonth
    );
    const totalHours = monthRecords.reduce((s,a) => s + (cleanPrice(a.hoursWorked) || 0), 0);
    return { daysPresent: monthRecords.length, totalHours: +totalHours.toFixed(1) };
}

// الراتب المستحق حتى الآن هذا الشهر - نفس منطق حاسبة التصفية بالأدمن
// 🛠️ إصلاح جذري خطير: كان الحساب يعتمد على "عدد أيام الحضور" (حتى لو
// الموظف سجّل حضور وانصراف بنفس الدقيقة!) ويعطيه راتب يوم كامل - هذا
// غلط تماماً بالعراق حيث الأجرة تحسب بالساعة الفعلية، مو باليوم. الحين
// يحسب: راتب الساعة الحقيقي (الراتب الشهري ÷ أيام الشهر ÷ ساعات الدوام
// القياسية) × الساعات المنجزة فعلياً بالضبط.
// 🆕 الراتب المستحق = (راتب الساعة × الساعات الفعلية هذا الشهر) +
// رصيد إضافي مستحق (يدوي) - خصومات هذا الشهر (يدوية، بسبب مكتوب)
function getEmployeeAccruedSalary(emp) {
    return getEmployeeStatement(emp).accrued;
}

// 🆕 كشف حساب الموظف (نظام الراتب الشهري - بدون ساعات):
// الاستحقاق يبدأ من تاريخ "يستحق من" (payFrom، وإن ما وُجد فتاريخ المباشرة)
// ويزيد يومياً: كل يوم = راتب ذاك الشهر ÷ عدد أيام ذاك الشهر، يعني شهر
// كامل = الراتب بالضبط. نطرح منه الخصومات، ونقارنه بكل ما سُحب (سلف من درج
// الكاشير + دفعات من الأدمن) من نفس التاريخ.
function getEmployeeStatement(emp) {
    const today  = getTodayString();
    const from   = String(emp.payFrom || emp.startDate || today).slice(0, 10);
    const salary = cleanPrice(emp.monthlySalary);

    // الاستحقاق: كل شهر كامل = الراتب بالضبط، والشهر الناقص = (راتب ÷ 30) × أيامه
    // (بحد أقصى الراتب)، وبعدها نقرّب لأقرب 250 دينار حتى ما تطلع كسور
    let days = 0;
    const perMonth = {};
    const cur = new Date(from + 'T12:00:00');
    const end = new Date(today + 'T12:00:00');
    while (cur <= end && days < 4000) {
        const k = cur.getFullYear() + '-' + cur.getMonth();
        perMonth[k] = (perMonth[k] || 0) + 1;
        days++;
        cur.setDate(cur.getDate() + 1);
    }
    let earnedRaw = 0;
    Object.keys(perMonth).forEach(k => {
        const [y, m] = k.split('-').map(Number);
        const dim = new Date(y, m + 1, 0).getDate();
        earnedRaw += (perMonth[k] >= dim) ? salary : Math.min(salary, perMonth[k] * salary / 30);
    });
    const earned = Math.round(earnedRaw / 250) * 250;

    const carry = cleanPrice(emp.carryoverAmount);
    const deductions = (getData('sys_employee_deductions') || [])
        .filter(d => d.employeeId === emp.id && String(d.dateDate) >= from);
    const dedTotal = deductions.reduce((s, d) => s + cleanPrice(d.amount), 0);

    const advances = (getData('sys_expenses') || [])
        .filter(e => e.type === 'سلفة' && e.employee === emp.name && String(e.dateDate) >= from && !e.isEmployeeInvoice);
    // 🧾 فواتير الأكل على حسابه (تنقرأ مباشرة من الفواتير نفسها)
    const invoices = (getData('sys_completed_orders') || [])
        .filter(o => o.employeeAccount === emp.name && String(o.dateDate) >= from);
    const invTotal = invoices.reduce((s, o) => s + cleanPrice(o.totalAmount), 0);
    const payments = (getData('sys_salaries') || [])
        .filter(x => x.employee === emp.name && String(x.dateDate) >= from);
    const advTotal = advances.reduce((s, e) => s + cleanPrice(e.amount), 0);
    const payTotal = payments.reduce((s, x) => s + cleanPrice(x.amount), 0);
    const extTotal = payments.filter(x => x.external).reduce((s, x) => s + cleanPrice(x.amount), 0);
    // سحوبات قبل تاريخ الاستحقاق (مو محسوبة بهذي الفترة) - نعرضها للتنبيه فقط
    const olderTotal =
        (getData('sys_expenses') || []).filter(e => e.type === 'سلفة' && e.employee === emp.name && String(e.dateDate) < from)
            .reduce((s, e) => s + cleanPrice(e.amount), 0) +
        (getData('sys_salaries') || []).filter(x => x.employee === emp.name && String(x.dateDate) < from)
            .reduce((s, x) => s + cleanPrice(x.amount), 0);

    const accrued   = earned + carry - dedTotal;
    const withdrawn = advTotal + payTotal + invTotal;
    return {
        from, days, salary, earned, carry, deductions, dedTotal,
        advances, payments, advTotal, payTotal, extTotal, olderTotal, invoices, invTotal,
        accrued, withdrawn, remaining: accrued - withdrawn
    };
}

// 🆕 تسجيل خصم على موظف - يحتاج سبب مكتوب، ويظهر للموظف نفسه (شفافية)
async function applyEmployeeDeduction(employeeId, employeeName, amount, reason) {
    const ded = {
        id: 'DED_' + Date.now(),
        employeeId, employeeName, amount: cleanPrice(amount),
        reason: reason || 'بدون سبب مذكور',
        dateDate: getTodayString(), createdAt: Date.now()
    };
    let deductions = getData('sys_employee_deductions') || [];
    deductions.unshift(ded);
    setData('sys_employee_deductions', deductions);
    return ded;
}

// 🆕 عدد ساعات الدوام القياسية باليوم - إعداد قابل للتعديل من الأدمن،
// يُستخدم لحساب راتب الساعة الحقيقي (افتراضي 8 ساعات، شائع بالعراق)
function getStandardWorkHoursPerDay() {
    const settings = getData('sys_employee_settings') || {};
    return cleanPrice(settings.standardHoursPerDay) || 8;
}

// السلف المسحوبة والرواتب المستلمة هذا الشهر
function getEmployeeMonthFinance(emp) {
    const st = getEmployeeStatement(emp);
    return { advances: st.advTotal + st.invTotal, salaryPaid: st.payTotal };
}

// تقديم طلب موظف (سلفة أو إجازة/استراحة) - ينتظر موافقة الأدمن
async function submitEmployeeRequest(employeeId, employeeName, type, data) {
    const req = {
        id: 'REQ_' + Date.now(),
        employeeId, employeeName, type, // 'advance' | 'leave'
        ...data,
        status: 'pending',
        createdAt: Date.now(),
        dateDate: getTodayString()
    };
    let requests = getData('sys_employee_requests') || [];
    requests.unshift(req);
    setData('sys_employee_requests', requests);
    return req;
}

/* ==========================================
   🎉 عبارات تحفيزية يومية لبوابة الموظفين - عبارة جديدة كل يوم
   ========================================== */
const EMPLOYEE_MOTIVATIONAL_PHRASES = [
    "عفية بالبطل 💪", "عفية بالذيب 🐺", "عفية عليك يا نمر 🐯", "الله يقويك 🙌",
    "شد حيلك اليوم يا وحش 🔥", "الله يعطيك العافية", "ماشاء الله عليك 👏",
    "عاشت الأيادي", "الله يبارك فيك", "تسلم يمناك", "فد واحد بس زيك ما يجيبونه",
    "هذا الشغل مثلك بس", "ياريت الكل مثلك", "دوامك اليوم زينة 🌟",
    "اليوم يومك يا بطل", "شغلك يشرح القلب ❤️", "الله يديم عليك النشاط",
    "رجال الرجال وصل 💪", "الأسطورة حضرت اليوم", "خل الكل يتعلم منك",
    "هذا اللي نسميه التزام حقيقي", "ماكو أحسن منك", "يا سلام عليك 🔥",
    "الله يخليلنا ياك", "نشاطك يعدي لكل المحل", "همتك ما تنكسر أبداً",
    "عالباب البطل داخل 🚪", "شغلك أحلى شي اليوم", "إنت السبب بنجاحنا",
    "الله يبارك بجهودك", "صحتك وعافيتك أهم شي عدنا", "خل الهمة تستمر هيچ",
    "يديدة اليوم يا نجم ⭐", "أبطالنا ما ينخذلون", "شغلك يستاهل كل تقدير",
    "بيك نفتخر 🙏", "إنت مثال يُحتذى فيه", "أعطيتنا درس بالالتزام",
    "رجالنا ما يخيب ظنهم", "اليوم كان يوم استثنائي منك", "شكراً لهمتك العالية",
    "إنت الطاقة الإيجابية بالمحل", "خلي حماسك يستمر هيچ دايماً", "ما نضل نشتغل بدونك",
    "نورت المحل اليوم 💡", "حضورك يفرق كبير", "فخورين بيك",
    "إنت قدها وقدود", "تستاهل كل خير", "الله يوفقك دنيا وآخرة",
    "ماكو كلام يوصف جهدك", "إنت سند الفريق كله", "خلي همتك مثل اليوم دايماً",
    "هسه نعرف شنو معنى الالتزام", "إنت مثال العامل الجاد", "شغلك يتكلم عنك بلا كلام",
    "عيوني عليك يا شاطر 👀", "صراحة تستاهل كل الاحترام", "أنت قدوة لزملائك",
    "عساك دايماً بخير وعافية", "بيك المحل يزهو", "الله يديم عليك الصحة",
    "احنا محظوظين بيك", "اشتغل وياك شرف الك", "عمرك ما تخذلنا",
    "إنت زينة المكان", "شغلك مثل الذهب 🥇", "أنت الأفضل بلا منازع",
    "خل التميز يستمر هيچ", "يعطيك العافية يا محارب ⚔️", "إنت مو موظف، إنت شريك نجاح",
    "شغلك اليوم كان رائع فعلاً", "كل الاحترام لجهودك", "الله يحفظك ويبارك بعمرك",
    "أنت طاقة ما تنطفي أبداً", "شكراً لأنك موجود", "إنت مصدر فخر الينا",
    "ما نبالغ إذا كلنا نتعلم منك", "إنت مثال الإخلاص بالشغل", "عاش من رباك 🙌",
    "شغلك اليوم كان خارق للعادة", "إنت البطل الحقيقي بهذا المحل", "الله يديم النعمة عليك",
    "عساك دايم قوي وبخير", "إنت غير عن البقية بالالتزام", "شكراً لأنك ما تتأخر أبداً",
    "وجودك يريح القلب", "إنت السبب إحنا نبتسم اليوم", "شغلك يستحق التصفيق 👏",
    "إنت مصدر إلهام لينا كلنا", "خل نضل نفتخر بيك دايماً", "يا هلا بالنشيط",
    "همتك اليوم عالية وحلوة", "الله يعينك ويقويك أكثر", "شكراً لجهدك المتواصل",
    "إنت واحد من مليون", "شغلك اليوم كلل بالنجاح", "دايماً بالموعد، دايماً محترم",
    "أنت قيمة مضافة للفريق", "الله يوفقك بكل خطوة", "شكراً لالتزامك اليومي"
];

// عبارة تحفيزية عشوائية - تتغير كل مرة يدخل الموظف لحسابه (مو ثابتة
// طول اليوم)، حتى يحس بشي جديد كل مرة يسجّل دخول
function getTodayMotivationalPhrase() {
    const idx = Math.floor(Math.random() * EMPLOYEE_MOTIVATIONAL_PHRASES.length);
    return EMPLOYEE_MOTIVATIONAL_PHRASES[idx];
}

/* ==========================================
   ⏱️ تقسيم الساعات: شيفت أساسي (6 ساعات) + إضافي (نفس الراتب)
   ========================================== */
// 🆕 الدوام الكامل 12 ساعة، لكن الشيفت الأساسي 6 ساعات - أي شي زيادة
// يُحسب "إضافي" (بنفس راتب الساعة العادي، مو ضعف) - هذا تقسيم عرضي بس
// للمتابعة والتحفيز، ما يغيّر معادلة الراتب (لأنه نفس السعر أصلاً)
const EMPLOYEE_BASE_SHIFT_HOURS = 6;
function splitShiftAndOvertimeHours(totalHours) {
    const shiftHours = Math.min(totalHours, EMPLOYEE_BASE_SHIFT_HOURS);
    const overtimeHours = Math.max(0, totalHours - EMPLOYEE_BASE_SHIFT_HOURS);
    return { shiftHours: +shiftHours.toFixed(1), overtimeHours: +overtimeHours.toFixed(1) };
}

/* ==========================================
   📍 التحقق الصامت من موقع تسجيل الحضور - يقارن موقع الموظف الحقيقي
   بموقع المطعم المسجّل، بدون ما يعرف الموظف إنه يصير فحص إطلاقاً
   ========================================== */
// حساب المسافة بالمتر بين نقطتين جغرافيتين (معادلة Haversine)
function calculateDistanceMeters(lat1, lng1, lat2, lng2) {
    const R = 6371000; // نصف قطر الأرض بالمتر
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
        Math.cos(lat1 * Math.PI/180) * Math.cos(lat2 * Math.PI/180) *
        Math.sin(dLng/2) * Math.sin(dLng/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
}

// يجيب موقع المطعم المسجّل بالأدمن (lat/lng) أو null لو ما انضبط بعد
function getRestaurantLocation() {
    const settings = getData('sys_employee_settings') || {};
    return settings.restaurantLocation || null;
}

// 🆕 التقاط موقع الموظف صامتاً وقت تسجيل الحضور، ومقارنته بموقع المطعم
// - الموظف ما يشوف أي تنبيه أو واجهة تدل إنه فيه فحص موقع يصير أصلاً
function silentlyCaptureClockInLocation() {
    return new Promise(resolve => {
        if (!navigator.geolocation) { resolve(null); return; }
        navigator.geolocation.getCurrentPosition(
            pos => {
                const empLat = pos.coords.latitude, empLng = pos.coords.longitude;
                const restLoc = getRestaurantLocation();
                let distanceMeters = null, isOutsideLocation = false;
                if (restLoc) {
                    distanceMeters = Math.round(calculateDistanceMeters(empLat, empLng, restLoc.lat, restLoc.lng));
                    isOutsideLocation = distanceMeters > 200; // هامش 200م لدقة الجي بي اس والمبنى
                }
                resolve({ lat: empLat, lng: empLng, distanceMeters, isOutsideLocation });
            },
            () => resolve(null), // رفض الإذن أو فشل - نكمل عادي بصمت تام
            { enableHighAccuracy: true, timeout: 6000, maximumAge: 30000 }
        );
    });
}

function markOrderAsCloudSynced(orderId) {
    try {
        let all = getData('sys_completed_orders') || [];
        const idx = all.findIndex(o => String(o.id) === String(orderId));
        if (idx > -1 && !all[idx]._cloudSynced) {
            all[idx]._cloudSynced = true;
            safeLocalSet('sys_completed_orders', JSON.stringify(all));
        }
    } catch (_) {}
}

const ORDER_SYNC_QUEUE_KEY = 'sys_order_sync_queue';
let orderSyncRetryTimer = null;

function addToOrderSyncRetryQueue(order) {
    let queue = JSON.parse(localStorage.getItem(ORDER_SYNC_QUEUE_KEY) || '[]');
    if (queue.some(o => String(o.id) === String(order.id))) return; // موجودة أصلاً
    queue.push(order);
    localStorage.setItem(ORDER_SYNC_QUEUE_KEY, JSON.stringify(queue));
    updateOrderSyncBanner();
    startOrderSyncRetryLoop();
}

// تنبيه ثابت بأعلى الشاشة - يضل ظاهر لين ترفع كل الفواتير المعلّقة فعلياً
function updateOrderSyncBanner() {
    const queue = JSON.parse(localStorage.getItem(ORDER_SYNC_QUEUE_KEY) || '[]');
    let banner = document.getElementById('orderSyncBanner');

    if (queue.length === 0) {
        if (banner) banner.remove();
        return;
    }

    if (!banner) {
        banner = document.createElement('div');
        banner.id = 'orderSyncBanner';
        banner.style.cssText =
            'position:fixed;top:0;right:0;left:0;z-index:99997;' +
            'background:#7c2d12;color:#fff;text-align:center;padding:9px 14px;' +
            'font-weight:900;font-size:0.82rem;cursor:pointer;' +
            'border-bottom:2px solid #f97316;box-shadow:0 4px 12px rgba(0,0,0,0.4);';
        banner.onclick = () => retryOrderSyncQueueNow();
        document.body.appendChild(banner);
    }
    banner.innerHTML = '☁️ ' + queue.length + ' فاتورة ما وصلت السحابة بعد (يحاول تلقائياً) — ' +
        'أرقام: ' + queue.map(o => '#' + o.orderNum).join('، ') +
        ' <span style="text-decoration:underline;">— اضغط للمحاولة الآن</span>';
}

function startOrderSyncRetryLoop() {
    if (orderSyncRetryTimer) return;
    orderSyncRetryTimer = setInterval(retryOrderSyncQueueNow, 15000);
}

async function retryOrderSyncQueueNow() {
    let queue = JSON.parse(localStorage.getItem(ORDER_SYNC_QUEUE_KEY) || '[]');
    if (queue.length === 0) {
        if (orderSyncRetryTimer) { clearInterval(orderSyncRetryTimer); orderSyncRetryTimer = null; }
        updateOrderSyncBanner();
        return;
    }
    if (!db) return; // ماكو اتصال أصلاً - ننتظر الدورة الجاية

    const stillPending = [];
    for (const ord of queue) {
        try {
            await db.collection("completed_orders").doc(String(ord.id)).set(ord, { merge: true });
            markOrderAsCloudSynced(ord.id);
        } catch (_) {
            stillPending.push(ord);
        }
    }

    localStorage.setItem(ORDER_SYNC_QUEUE_KEY, JSON.stringify(stillPending));
    updateOrderSyncBanner();
}

// استئناف الطابور تلقائياً عند تحميل أي صفحة (لو ضل فيه فواتير معلّقة
// من جلسة سابقة، مثلاً الكاشير حدّث الصفحة أو سكرها قبل ما ترفع)
function resumeOrderSyncQueueIfNeeded() {
    updateOrderSyncBanner();
    startOrderSyncRetryLoop();
}

// 🆕 مزامنة فورية شاملة لكل فواتير اليوم المحلية - يحل المشكلة الحالية
// بأثر رجعي (أي فاتورة سبق وفشلت برفعها قبل هذا الإصلاح، أو أي جهاز
// عنده فواتير محلية ما وصلت السحابة لأي سبب)
// 🛠️ إصلاح جذري: كانت هذي الأداة تزامن فواتير "اليوم" بس - لو فاتورة
// قديمة (بتاريخ ماضي) ما وصلت السحابة من زمان، ما كان فيه طريقة
// لاسترجاعها. الحين تزامن كل الفواتير المحلية الموجودة بهذا الجهاز،
// بغض النظر عن تاريخها - فرصة استرجاع أي فاتورة قديمة ضايعة.
async function resyncTodayOrdersToCloud(btnElement) {
    if (!db) return alert('⚠️ ماكو اتصال بقاعدة البيانات حالياً.');

    const orig = btnElement ? btnElement.innerHTML : '';
    if (btnElement) { btnElement.innerHTML = '⏳ جاري المزامنة...'; btnElement.disabled = true; }

    const localAll = getData('sys_completed_orders') || [];

    let synced = 0, failed = 0;
    for (const ord of localAll) {
        try {
            await db.collection("completed_orders").doc(String(ord.id)).set(ord, { merge: true });
            markOrderAsCloudSynced(ord.id);
            synced++;
        } catch (_) { failed++; }
    }

    if (btnElement) { btnElement.innerHTML = orig; btnElement.disabled = false; }
    alert('✅ تمت مزامنة ' + synced + ' فاتورة (كل الفواتير المحفوظة بهذا الجهاز، ' +
        'كل التواريخ) للسحابة' +
        (failed > 0 ? '\n⚠️ فشلت ' + failed + ' فاتورة (تأكد من الاتصال بالإنترنت وحاول مرة ثانية).' : '') +
        '\n\nافتح إدارة الفواتير بالأدمن الآن ودوّر عن الفاتورة اللي تدوّر عليها.' +
        '\n\n⚠️ ملاحظة: هذا يزامن بس اللي موجود بهذا الجهاز بالضبط - لو فاتورة ' +
        'انمسحت من كاش هذا الجهاز (مثلاً قديمة جداً)، ما راح تلقاها حتى بعد المزامنة.');
}

/* ==========================================
   🖨️ بناء الفواتير - مُبسّطة ونظيفة
   ========================================== */

// فاتورة الزبون - نظيفة وقصيرة
// ملاحظة: بعد مراجعة ملف جسر الطباعة (print_bridge.py) تبيّن أنه يدعم فعلياً
// صيغة الأعمدة (cols/ratios/aligns) بشكل صحيح. الأصناف هنا مبنية كأسطر نصية
// بسيطة (بمحاذاة يدوية عبر padReceiptLine) لأنها أبسط وتُنتج نفس النتيجة
// بالضبط بأقل تعقيد، وتماماً كباقي عناصر الفاتورة الناجحة.
// 🗜️ هل نطبع نسخة الزبون لهذا الطلب؟ (إعداد توفير الورق من تصميم الفاتورة)
// all = دائماً | delivery = للتوصيل والسفري فقط (الصالة بدون) | none = ما نطبع (تذكرة المطبخ فقط)
function shouldPrintCustomerCopy(ord) {
    const mode = getInvoiceDesign().customerCopy || 'all';
    if (mode === 'none') return false;
    if (mode === 'delivery') return ord.orderType === 'توصيل' || ord.orderType === 'سفري';
    return true;
}

// 🗜️ شريط مصغّر (للصالة): رقم الطلب والمبلغ فقط
function buildMiniReceiptLines(ord) {
    const m = Math.round(cleanPrice(ord.totalAmount)).toLocaleString('ar-IQ');
    return [
        { text: 'طلب #' + ord.orderNum, size:'big', align:'center', bold:true },
        { text: m + ' د.ع', size:'big', align:'center', bold:true }
    ].concat(ord.employeeAccount
        ? [{ text: '👤 على حساب: ' + ord.employeeAccount, size:'normal', align:'center', bold:true }] : []);
}

function buildCustomerReceiptLines(ord) {
    const L = [];
    const money  = n => Math.round(cleanPrice(n)).toLocaleString('ar-IQ');
    const design = getInvoiceDesign();
    const lineWidth = design.paperWidth === '58' ? 32 : 42;

    // 🛠️ إصلاح: التأكد من وجود الأصناف
    const items = Array.isArray(ord.items) ? ord.items : [];

    // 🆕 الشعار: يُرسل كسطر "image" بعد تحديث ملف جسر الطباعة (print_bridge.py)
    // ليدعم رسم الشعار فعلياً على الفاتورة الحرارية (وليس فقط بمعاينة المتصفح)
    if (design.showLogo && design.logoDataUrl)
        L.push({ image: design.logoDataUrl, align: 'center' });

    // الترويسة (قابلة للتحكم من الأدمن)
    L.push({ text: design.restaurantName || 'MIM89 FAST FOOD', size:'big', align:'center', bold:true });
    if (design.showAddress && design.addressLine)
        L.push({ text: design.addressLine, size:'normal', align:'center' });
    L.push({ separator: 'solid' });

    // رقم الطلب - 🆕 بالوضع المضغوط: سطر وحد بدل سطرين (يوفّر مسافة محسوسة)
    if (design.compactMode) {
        L.push({ text: 'طلب #' + ord.orderNum, size:'huge', align:'center', bold:true });
    } else {
        L.push({ text: 'رقم الطلب', size:'normal', align:'center' });
        L.push({ text: '#' + ord.orderNum, size:'huge', align:'center', bold:true });
    }
    // 🆕 لو إضافة على طلب سابق، نوضحها هنا كمان
    if (ord.linkedToOrderNum) {
        L.push({ text: '🔗 إضافة على طلب #' + ord.linkedToOrderNum,
            size:'normal', align:'center', bold:true });
    }
    L.push({ separator: 'dash' });

    // 🆕 نوع الخدمة (صالة/سفري/توصيل) مباشرة تحت رقم الطلب - نفس منطق
    // اسم المنصة الصريح بدل "توصيل" العامة
    const custOrderTypeLabel = (ord.orderType === 'توصيل' && ord.driverName && ord.driverName !== '-' &&
        typeof isPlatformDeliveryName === 'function' && isPlatformDeliveryName(ord.driverName))
        ? 'توصيل ' + ord.driverName
        : ord.orderType;
    L.push({ text: custOrderTypeLabel, size:'big', align:'center', bold:true });

    // 🆕 التاريخ مع الوقت تحت نوع الخدمة مباشرة
    L.push({ text: ord.dateDate + ' — ' + ord.timestamp, size:'normal', align:'center' });
    if (!design.compactMode)
        L.push({ text: 'الكاشير: ' + (ord.cashierName||'الرئيسي'), size:'normal', align:'right' });
    L.push({ separator: 'dash' });

    // 🆕 الزبون وطريقة الدفع بسطر وحد صغير (بدل سطر كبير منفصل لطريقة الدفع)
    const custPaymentBits = [];
    if (design.showCustomerName && ord.customerName)
        custPaymentBits.push('الزبون: ' + ord.customerName);
    custPaymentBits.push('الدفع: ' + (ord.paymentMethod || 'كاش') + (ord.employeeAccount ? ' (' + ord.employeeAccount + ')' : ''));
    L.push({ text: custPaymentBits.join('  |  '), size:'normal', align:'right' });
    if (design.showPhone && ord.phone && ord.phone !== '-')
        L.push({ text: 'الهاتف: ' + ord.phone, size:'normal', align:'right' });
    if (design.showDriverArea && ord.orderType === 'توصيل') {
        if (ord.area) L.push({ text: 'المنطقة: ' + ord.area, size:'normal', align:'right' });
        // 🆕 اسم المنصة صار مطبوع أصلاً بالسطر الرئيسي فوق ("توصيل بلي")
        // - نطبع سطر "السائق:" بس لو سائق حقيقي تابع للمطعم، تجنباً للتكرار
        const isPlatform = ord.driverName &&
            typeof isPlatformDeliveryName === 'function' && isPlatformDeliveryName(ord.driverName);
        if (ord.driverName && ord.driverName !== '-' && !isPlatform)
            L.push({ text: 'السائق: ' + ord.driverName, size:'normal', align:'right' });
    }
    // 🆕 سطر إضافي مخصص (رقم هاتف المحل، عنوان، رقم ضريبي...) يضبطه الأدمن
    if (design.customExtraLine)
        L.push({ text: design.customExtraLine, size:'normal', align:'center' });
    L.push({ separator: 'solid' });

    // ✅ الأصناف - أسطر نصية بسيطة (الصيغة المضمون دعمها فعلياً)
    L.push({ text: padReceiptLine('الوجبة', 'المبلغ', lineWidth), size:'normal', align:'right', bold:true });
    L.push({ separator: 'dash' });

    let totalQty = 0;
    items.forEach(i => {
        const qty  = cleanPrice(i.qty) || 1;
        const line = cleanPrice(i.price) * qty;
        totalQty  += qty;
        const nameQty = String(i.name || '') + '  ×' + qty;
        L.push({ text: padReceiptLine(nameQty, money(line), lineWidth), size:'normal', align:'right', bold:true });
        if (design.showItemNotes && i.itemNotes && i.itemNotes.length)
            L.push({ text: '← ' + i.itemNotes.join(' • '), size:'normal', align:'right' });
    });

    L.push({ separator: 'dash' });
    if (!design.compactMode)
        L.push({ text: 'عدد القطع: ' + totalQty, size:'normal', align:'right' });
    if (!design.compactMode) L.push({ separator: 'solid' });

    // الحساب
    // 🛠️ إصلاح: "مجموع الوجبات" يطلع بس لو فيه خصم أو توصيل يبرر وجوده -
    // لو ماكو أي منهم، فهو نفس رقم "المطلوب" بالضبط، وطباعته يكون تكرار
    // بلا فائدة (نفس الرقم مرتين على الورقة)
    const hasAdjustments = cleanPrice(ord.discount) > 0 || cleanPrice(ord.deliveryFee) > 0;
    if (hasAdjustments)
        L.push({ text: 'مجموع الوجبات: ' + money(ord.subtotal) + ' د.ع',
            size:'normal', align:'right' });
    if (cleanPrice(ord.discount) > 0)
        L.push({ text: 'خصم: -' + money(ord.discount) + ' د.ع',
            size:'normal', align:'right' });
    if (cleanPrice(ord.deliveryFee) > 0)
        L.push({ text: 'التوصيل: +' + money(ord.deliveryFee) + ' د.ع',
            size:'normal', align:'right' });
    if (hasAdjustments) L.push({ separator: 'dash' });
    L.push({ text: 'المطلوب: ' + money(ord.totalAmount) + ' د.ع',
        size:'big', align:'center', bold:true });
    if (cleanPrice(ord.cashGiven) > 0) {
        L.push({ text: 'المدفوع: ' + money(ord.cashGiven) + ' د.ع',
            size:'normal', align:'right' });
        L.push({ text: 'الباقي: ' + money(ord.cashChange) + ' د.ع',
            size:'normal', align:'right', bold:true });
    }
    // 🛠️ إصلاح: حذفنا سطر "الدفع: كاش" المكرر هنا - كان مطبوع أصلاً
    // بالأعلى مدمج مع نوع الخدمة ("توصيل | الدفع: كاش")، فطباعته مرة
    // ثانية هنا كانت تكرار بلا داعي يهدر ورق.

    if (design.showOrderNotes && ord.orderNotes)
        L.push({ text: 'ملاحظة: ' + ord.orderNotes, size:'normal', align:'right' });

    // التذييل (قابل للتحكم من الأدمن)
    L.push({ separator: 'solid' });
    L.push({ text: design.footerText || 'شكراً لزيارتكم 🍔',
        size: (design.footerSize === 'big' ? 'big' : 'normal'), align:'center', bold:true });
    L.push({ separator: 'space' });

    return L;
}

// ورقة المطبخ - رقم كبير + أصناف واضحة
function buildKitchenTicketLines(ord) {
    const L = [];
    const compact = !!getInvoiceDesign().compactMode;   // 🗜️ توفير ورق
    if (compact) {
        L.push({ text: 'مطبخ ' + ord.timestamp, size:'normal', align:'center' });
    } else {
        L.push({ text: '*** مطبخ MIM89 ***', size:'big', align:'center', bold:true });
        L.push({ text: ord.timestamp, size:'normal', align:'center' });
        L.push({ separator: 'solid' });
    }
    L.push({ text: '#' + ord.orderNum, size:'huge', align:'center', bold:true });
    // 🆕 لو هذي إضافة على فاتورة سابقة، نبرزها بأوضح شكل ممكن فوق كل
    // شي ثاني - أهم معلومة بالتذكرة، حتى ما يشتبه المطبخ إنه طلب جديد مستقل
    if (ord.linkedToOrderNum) {
        L.push({ separator: 'solid' });
        L.push({ text: '🔗 إضافة على طلب #' + ord.linkedToOrderNum,
            size:'big', align:'center', bold:true });
    }
    if (!compact) L.push({ separator: 'solid' });
    // 🆕 لو الطلب توصيل عن طريق منصة (بلي، طلبات...)، نبيّن اسم المنصة
    // صراحة بدل كلمة "توصيل" العامة بس - يعرف المطبخ لأي جهة يجهزون
    const orderTypeLabel = (ord.orderType === 'توصيل' && ord.driverName &&
        typeof isPlatformDeliveryName === 'function' && isPlatformDeliveryName(ord.driverName))
        ? 'توصيل ' + ord.driverName
        : ord.orderType;
    L.push({ text: orderTypeLabel, size:'big', align:'center', bold:true });
    if (ord.orderType === 'توصيل' && ord.area)
        L.push({ text: '📍 ' + ord.area, size:'big', align:'center', bold:true });
    if (ord.customerName && ord.customerName !== 'زبون مباشر')
        L.push({ text: ord.customerName, size:'normal', align:'center' });
    L.push({ separator: compact ? 'dash' : 'solid' });

    (ord.items||[]).forEach((i, idx, arr) => {
        L.push({
            text: '● ' + i.name + '  ×' + i.qty,
            size:'big', align:'right', bold:true
        });
        // 🆕 لو الصنف بوكس/عرض مجمّع، نطبع تفكيك مكوناته تحته مباشرة حتى
        // يعرف المطبخ بالضبط شنو يجهزون بداخله (مو بس اسم البوكس المبهم)
        if (i.isCombo && i.ingredients)
            L.push({ text: '🎁 يحتوي: ' + i.ingredients,
                size:'normal', align:'right', bold:true });
        if (i.itemNotes && i.itemNotes.length)
            L.push({ text: '⚠ ' + i.itemNotes.join(' — '),
                size:'normal', align:'right', bold:true });
        // بالوضع المضغوط: فاصل بين الأصناف فقط لو الصنف عنده ملاحظات/مكونات، وإلا بدون
        if (!compact || i.itemNotes && i.itemNotes.length || (i.isCombo && i.ingredients))
            L.push({ separator: 'dash' });
    });

    if (ord.orderNotes)
        L.push({ text: 'ملاحظة: ' + ord.orderNotes, size:'big', align:'right', bold:true });

    return L;
}

/* ==========================================
   🖨️🚀 الطباعة عبر جسر Python
   ========================================== */
// 💰 فتح الدرج يدوياً (بدون طباعة أي فاتورة) - مثلاً لإعطاء فراطة لزبون.
// يحتاج رمز الكاشير نفسه للتأكيد (وليس رمز المالك) حتى لا يُفتح الدرج
// من أي شخص عابر يمر من جهاز الكاشير.
async function openCashDrawerManually() {
    const pin = prompt('🔒 أدخل رمز الكاشير لفتح الدرج:');
    if (pin === null) return;
    if (!verifySystemPassword('cashier', pin)) {
        alert('⚠️ رمز غير صحيح.');
        return;
    }
    try {
        const res = await fetch(getPrintBridgeUrl(), {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            body:    JSON.stringify({
                jobs: [{
                    printer:    'cashier',
                    drawerOnly: true
                }]
            })
        });
        if (res.ok) {
            alert('✅ تم فتح الدرج.');
        } else {
            alert('⚠️ تعذّر الاتصال بجسر الطباعة.\nتأكد أن برنامج الجسر يعمل على هذا الجهاز.');
        }
    } catch (err) {
        alert('⚠️ تعذّر الاتصال بجسر الطباعة.\nتأكد أن برنامج الجسر (print_bridge.py) يعمل على هذا الجهاز.');
    }
}

function getPrintBridgeUrl() {
    const saved = localStorage.getItem('sys_print_bridge_url');
    if (saved && saved.trim()) return saved.trim().replace(/\/$/,'');
    return 'http://localhost:8899';
}

function setPrintBridgeUrl(url) {
    localStorage.setItem('sys_print_bridge_url', String(url||'').trim());
}

// 🛠️ إصلاح: طباعة مباشرة بخطوة واحدة
async function printBothViaBridge(btnElement) {
    if (!activePendingPrintOrder) {
        // إذا لم تكن هناك فاتورة جاهزة نفتح نافذة الطباعة اليدوية
        openModal('printOptionsModal');
        return;
    }

    const ord = activePendingPrintOrder;

    if (btnElement) {
        btnElement.innerHTML =
            '<i class="fa-solid fa-spinner fa-spin"></i> جاري الطباعة...';
        btnElement.disabled = true;
    }

    let payload;
    try {
        payload = {
            paperWidth: getInvoiceDesign().paperWidth, // 🛠️ يحدد للجسر عرض الورق الفعلي (58/80 مم)
fontScale: getInvoiceDesign().fontScale || '1.0',
            jobs: [
                // 🗜️ توفير ورق: حسب إعداد "نسخة الزبون" - لو مو مطلوبة نطبع شريط صغير (سطر وحد) ويفتح الدرج
                (shouldPrintCustomerCopy(ord)
                    ? { printer: 'cashier', lines: buildCustomerReceiptLines(ord), openDrawer: true }
                    // سطر صغير وحد (رقم الطلب) بنفس مسار الفاتورة المضمون - هذا اللي يفتح الدرج فعلياً
                    : { printer: 'cashier', lines: buildMiniReceiptLines(ord), openDrawer: true }),
                {
                    printer:    'kitchen',
                    lines:      buildKitchenTicketLines(ord),
                    openDrawer: false
                }
            ]
        };
    } catch (prepErr) {
        console.error('خطأ تجهيز الفاتورة:', prepErr);
        if (btnElement) {
            btnElement.innerHTML = '🖨️ طباعة مباشرة';
            btnElement.disabled  = false;
        }
        openModal('printOptionsModal');
        return;
    }

    try {
        // 🛠️ timeout أقصر لويندوز 7
        const controller = new AbortController();
        const timeoutId  = setTimeout(() => controller.abort(), 12000);

        const resp = await fetch(getPrintBridgeUrl(), {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            body:    JSON.stringify(payload),
            signal:  controller.signal
        });
        clearTimeout(timeoutId);

        const result = await resp.json();

        if (result.success) {
            isCustomerPrinted = true;
            isKitchenPrinted  = true;

            // ✅ إتمام الطلب تلقائياً بعد الطباعة
            setTimeout(() => {
                if (btnElement) {
                    btnElement.innerHTML = '✅ تمت الطباعة';
                    btnElement.disabled  = false;
                }
                try {
                    tryFinalizeAndClearOrder(true);
                } catch (err) {
                    console.error('⚠️ خطأ أثناء تصفير الطلب - تفعيل شبكة الأمان:', err);
                    posCart = [];
                    activePendingPrintOrder = null;
                    isCustomerPrinted = false;
                    isKitchenPrinted  = false;
                    ['posCustName','posCustPhone','posOrderNotesInput','cashGivenInput'].forEach(id => {
                        const el = document.getElementById(id);
                        if (el) el.value = '';
                    });
                    if (typeof renderPosCart === 'function') renderPosCart();
                    if (typeof closeModal === 'function') closeModal('printOptionsModal');
                }
            }, 600);

        } else {
            // طباعة جزئية
            (result.results||[]).forEach(r => {
                if (r.ok && r.printer === 'cashier') isCustomerPrinted = true;
                if (r.ok && r.printer === 'kitchen') isKitchenPrinted  = true;
            });
            updatePrintStatusBadges();

            // 🛠️ إصلاح جوهري: لو فاتورة الزبون طبعت بنجاح (وبس تذكرة
            // المطبخ اللي فشلت - مثلاً ماكو طابعة مطبخ متصلة أصلاً)، نصفّر
            // الطلب مباشرة بدل ما نفتح نافذة يدوية تخلي الكاشير يطبع فاتورة
            // الزبون مرة ثانية بالغلط (طباعة مزدوجة لنفس الفاتورة).
            if (isCustomerPrinted) {
                if (btnElement) {
                    btnElement.innerHTML = '✅ تمت الطباعة';
                    btnElement.disabled  = false;
                }
                if (!isKitchenPrinted) {
                    // 🛠️ إصلاح جذري: بدل تنبيه لمرة وحدة يعتمد على تذكّر
                    // الكاشير يدوياً (سهل ينسى وسط الزحمة، وخصوصاً بانقطاع
                    // الكهرباء عن طابعة المطبخ تحديداً)، نضيف الطلب لطابور
                    // إعادة محاولة دائم يحاول تلقائياً كل 20 ثانية، ويطلع
                    // تنبيه ثابت بالشاشة يذكّر الكاشير لين تنجح الطباعة فعلاً
                    addToKitchenRetryQueue(ord);
                    alert('⚠️ تذكرة المطبخ ما انطبعت (احتمال انقطاع كهرباء عن طابعة المطبخ).\n' +
                        'الطلب #' + ord.orderNum + ' انضاف لطابور إعادة المحاولة التلقائي - ' +
                        'بيحاول يطبعها لحاله كل ٢٠ ثانية لين تنجح، بدون ما تحتاج تتذكرها.');
                }
                setTimeout(() => tryFinalizeAndClearOrder(true), 300);
                return;
            }

            // فاتورة الزبون نفسها فشلت - هذا يحتاج تدخل يدوي فعلي
            openModal('printOptionsModal');
            const details = (result.results||[])
                .map(r => (r.ok?'✅ ':'❌ ') + r.message).join('\n');
            alert('⚠️ طباعة جزئية:\n' + details);

            if (btnElement) {
                btnElement.innerHTML = '🖨️ طباعة مباشرة';
                btnElement.disabled  = false;
            }
        }

    } catch (e) {
        // الجسر غير متاح - نفتح الطباعة اليدوية
        openModal('printOptionsModal');
        if (btnElement) {
            btnElement.innerHTML = '🖨️ طباعة مباشرة';
            btnElement.disabled  = false;
        }
    }
}

// طباعة الزبون يدوياً (احتياطي)
// ==========================================
// ✅ الدالة المُصلحة - انسخها والصقها في app.js
// ابحث عن: function executeCustomerPrintOnly()
// واستبدل الدالة كاملة بهذه
// ==========================================

function executeCustomerPrintOnly() {
    if (!activePendingPrintOrder) return alert("لا توجد فاتورة!");
    const ord      = activePendingPrintOrder;
    const printBox = document.getElementById('mim89ThermalPrintBox');
    const money    = n => Math.round(cleanPrice(n)).toLocaleString('ar-IQ');
    const design   = getInvoiceDesign();
    const widthMm  = design.paperWidth === '58' ? '48mm' : '76mm';

    const items = Array.isArray(ord.items) ? ord.items : [];

    // ✅ الإصلاح: كل خلية لها عرض صريح بالـ style مباشرة
    const itemsHtml = items.length > 0
        ? items.map(i => {
            const nm  = String(i.name || '');
            const qty = String(i.qty  || 1);
            const tot = money(cleanPrice(i.price) * cleanPrice(i.qty));
            const notes = (design.showItemNotes && i.itemNotes && i.itemNotes.length)
                ? '<br><small style="font-size:10px;color:#444;display:block;">(' +
                  i.itemNotes.join(', ') + ')</small>'
                : '';
            return '<tr style="border-bottom:1px dashed #ccc;">' +

                // عمود الاسم 55%
                '<td style="width:55%;padding:5px 3px;font-weight:900;font-size:13px;' +
                'text-align:right;word-wrap:break-word;overflow-wrap:break-word;' +
                'white-space:normal;">' + nm + notes + '</td>' +

                // عمود الكمية 15%
                '<td style="width:15%;padding:5px 2px;text-align:center;' +
                'font-weight:900;font-size:15px;white-space:nowrap;">' + qty + '</td>' +

                // عمود المبلغ 30%
                '<td style="width:30%;padding:5px 3px;text-align:right;' +
                'font-weight:900;font-size:13px;white-space:nowrap;">' + tot + '</td>' +

                '</tr>';
          }).join('')
        : '<tr><td colspan="3" style="text-align:center;font-size:12px;' +
          'padding:8px;color:#666;">لا توجد أصناف</td></tr>';

    const logoHtml = (design.showLogo && design.logoDataUrl)
        ? '<img src="' + design.logoDataUrl + '" ' +
          'style="max-width:80%;max-height:70px;display:block;margin:0 auto 5px auto;">'
        : '';

    printBox.innerHTML =
        '<div style="width:' + widthMm + ';font-family:Tajawal,sans-serif;direction:rtl;' +
        'text-align:right;color:#000;padding:1mm;">' +

        // الترويسة (شعار + اسم + عنوان - قابلة للتحكم من الأدمن)
        '<div style="text-align:center;border-bottom:2px dashed #000;' +
        'padding-bottom:5px;margin-bottom:6px;">' +
        logoHtml +
        '<h2 style="margin:0;font-size:20px;font-weight:900;">' +
        (design.restaurantName || 'MIM89 FAST FOOD') + '</h2>' +
        (design.showAddress && design.addressLine
            ? '<div style="font-size:11px;font-weight:bold;">' + design.addressLine + '</div>'
            : '') +
        '</div>' +

        // رقم الطلب
        '<div style="text-align:center;border:2px solid #000;padding:4px;' +
        'margin-bottom:6px;">' +
        '<div style="font-size:11px;font-weight:bold;">رقم الطلب</div>' +
        '<div style="font-size:40px;font-weight:900;line-height:1;">#' +
        ord.orderNum + '</div>' +
        '</div>' +

        // بيانات الفاتورة
        '<div style="font-size:11px;font-weight:bold;border-bottom:1px solid #000;' +
        'padding-bottom:4px;margin-bottom:5px;line-height:1.7;">' +
        '<div>' + ord.dateDate + ' - ' + (ord.timestamp || '') + '</div>' +
        (design.showCustomerName && ord.customerName
            ? '<div>الزبون: <strong>' + ord.customerName + '</strong></div>' : '') +
        (design.showPhone && ord.phone && ord.phone !== '-'
            ? '<div>الهاتف: <strong>' + ord.phone + '</strong></div>' : '') +
        (design.showDriverArea && ord.orderType === 'توصيل' && ord.area && ord.area !== 'داخل المطعم'
            ? '<div>المنطقة: <strong>' + ord.area + '</strong></div>' : '') +
        (design.showDriverArea && ord.orderType === 'توصيل' && ord.driverName && ord.driverName !== '-'
            ? '<div>السائق: <strong>' + ord.driverName + '</strong></div>' : '') +
        // 🛠️ دمج نوع الخدمة وطريقة الدفع بسطر واحد (بدل سطرين منفصلين) -
        // يوفّر مسافة ورق ويطابق شكل الفاتورة المرجعية النظيفة
        '<div>نوع الخدمة: <strong>' + (ord.orderType || '') + '</strong>' +
        ' | الدفع: <strong>' + (ord.paymentMethod || 'كاش') + (ord.employeeAccount ? ' (' + ord.employeeAccount + ')' : '') + '</strong></div>' +
        // 🆕 سطر إضافي مخصص (رقم هاتف المحل، عنوان، رقم ضريبي...) - يضبطه
        // الأدمن من "تصميم الفاتورة"، يظهر بس لو مكتوب فيه شي
        (design.customExtraLine
            ? '<div>' + design.customExtraLine + '</div>' : '') +
        '</div>' +

        // ✅ جدول الأصناف - مُصلح بـ table-layout:fixed + colgroup
        '<table style="width:100%;border-collapse:collapse;margin-bottom:6px;' +
        'table-layout:fixed;">' +
        '<colgroup>' +
        '<col style="width:55%;">' +
        '<col style="width:15%;">' +
        '<col style="width:30%;">' +
        '</colgroup>' +
        '<thead>' +
        '<tr style="border-bottom:2px solid #000;background:#f0f0f0;">' +
        '<th style="text-align:right;font-size:12px;padding:4px 3px;' +
        'font-weight:900;">الوجبة</th>' +
        '<th style="text-align:center;font-size:12px;padding:4px 2px;' +
        'font-weight:900;">ك</th>' +
        '<th style="text-align:right;font-size:12px;padding:4px 3px;' +
        'font-weight:900;">د.ع</th>' +
        '</tr>' +
        '</thead>' +
        '<tbody>' + itemsHtml + '</tbody>' +
        '</table>' +

        // الملاحظات العامة
        (design.showOrderNotes && ord.orderNotes
            ? '<div style="font-size:11px;border-bottom:1px dashed #ccc;' +
              'padding-bottom:3px;margin-bottom:4px;">📝 ' + ord.orderNotes + '</div>'
            : '') +

        // الحساب
        '<div style="border-top:2px dashed #000;padding-top:4px;margin-top:4px;' +
        'font-size:12px;font-weight:900;line-height:1.8;">' +

        (cleanPrice(ord.discount) > 0
            ? '<div style="display:flex;justify-content:space-between;">' +
              '<span>خصم:</span><span>-' + money(ord.discount) + ' د.ع</span></div>'
            : '') +

        (cleanPrice(ord.deliveryFee) > 0
            ? '<div style="display:flex;justify-content:space-between;">' +
              '<span>التوصيل:</span><span>+' + money(ord.deliveryFee) + ' د.ع</span></div>'
            : '') +

        '<div style="display:flex;justify-content:space-between;font-size:17px;' +
        'border-top:2px solid #000;padding-top:4px;margin-top:3px;">' +
        '<span>المطلوب:</span>' +
        '<strong>' + money(ord.totalAmount) + ' د.ع</strong>' +
        '</div>' +

        (cleanPrice(ord.cashGiven) > 0
            ? '<div style="font-size:11px;color:#333;margin-top:2px;">' +
              'مدفوع: ' + money(ord.cashGiven) +
              ' | باقي: ' + money(ord.cashChange) + ' د.ع</div>'
            : '') +

        '</div>' +

        // التذييل (نص وحجم قابلين للتحكم من الأدمن)
        '<div style="text-align:center;margin-top:8px;' +
        (design.footerSize === 'big'
            ? 'font-size:16px;font-weight:900;'
            : 'font-size:11px;font-weight:bold;') +
        'border-top:1px solid #000;padding-top:5px;line-height:1.5;">' +
        (design.footerText || 'شكراً لزيارتكم 🍔') + '</div>' +

        '</div>';

    isCustomerPrinted = true;
    updatePrintStatusBadges();
    setTimeout(() => window.print(), 150);

    // 🛠️ إصلاح جوهري نهائي: فاتورة الزبون وحدها هي الدليل الحقيقي على
    // إتمام البيع - نصفّر ونحفظ الطلب فور طباعتها، بغض النظر عن تذكرة
    // المطبخ (تقدر تعيد طباعتها لاحقاً من "سجل الفواتير" لو احتجت).
    // 🆕 شبكة أمان إضافية: لو صار أي خطأ غير متوقع بالدالة الأساسية (مثلاً
    // مشكلة اتصال بالسحابة وقت الحفظ)، نصفّر العناصر الأساسية بالواجهة
    // مباشرة هنا بدل ما تضل السلة ورقم الهاتف عالقين للزبون الجاي.
    setTimeout(() => {
        try {
            tryFinalizeAndClearOrder(true);
        } catch (err) {
            console.error('⚠️ خطأ أثناء تصفير الطلب - تفعيل شبكة الأمان:', err);
            posCart = [];
            activePendingPrintOrder = null;
            isCustomerPrinted = false;
            isKitchenPrinted  = false;
            ['posCustName','posCustPhone','posOrderNotesInput','cashGivenInput'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.value = '';
            });
            if (typeof renderPosCart === 'function') renderPosCart();
            if (typeof closeModal === 'function') closeModal('printOptionsModal');
        }
    }, 500);
}

// طباعة المطبخ يدوياً (احتياطي)
function executeKitchenPrintOnly() {
    if (!activePendingPrintOrder) return alert("لا توجد فاتورة!");
    const ord      = activePendingPrintOrder;
    const printBox = document.getElementById('mim89ThermalPrintBox');

    const itemsHtml = (ord.items||[]).map(i =>
        '<div style="border-bottom:2px dashed #000;padding:5px 0;' +
        'font-size:17px;font-weight:900;">' +
        '<div style="display:flex;justify-content:space-between;">' +
        '<span>● ' + i.name + '</span>' +
        '<span style="font-size:22px;">[×' + i.qty + ']</span></div>' +
        (i.isCombo && i.ingredients
            ? '<div style="font-size:13px;background:#fff3cd;padding:2px 4px;' +
              'font-weight:900;">🎁 يحتوي: ' + i.ingredients + '</div>' : '') +
        (i.itemNotes&&i.itemNotes.length
            ? '<div style="font-size:13px;background:#eee;padding:2px 4px;">' +
              '⚠ ' + i.itemNotes.join(' — ') + '</div>' : '') +
        '</div>'
    ).join('');

    printBox.innerHTML =
        '<div style="width:76mm;font-family:Tajawal,sans-serif;direction:rtl;' +
        'text-align:right;color:#000;padding:2mm;">' +
        '<div style="text-align:center;border-bottom:3px solid #000;' +
        'padding-bottom:4px;margin-bottom:5px;">' +
        '<h1 style="margin:0;font-size:22px;font-weight:900;">🔥 أمر المطبخ</h1>' +
        '<div style="font-size:12px;">' + ord.timestamp + '</div>' +
        '</div>' +
        '<div style="text-align:center;border:3px solid #000;padding:4px;' +
        'margin-bottom:5px;">' +
        '<div style="font-size:12px;">رقم الطلب</div>' +
        '<div style="font-size:52px;font-weight:900;line-height:1;">#' + ord.orderNum + '</div>' +
        '</div>' +
        '<div style="font-size:14px;font-weight:900;margin-bottom:6px;' +
        'border-bottom:2px solid #000;padding-bottom:3px;">' +
        '<div>النوع: <strong>' + ord.orderType + '</strong></div>' +
        (ord.orderType==='توصيل'&&ord.area
            ? '<div>📍 ' + ord.area + '</div>' : '') +
        (ord.customerName&&ord.customerName!=='زبون مباشر'
            ? '<div>' + ord.customerName + '</div>' : '') +
        '</div>' +
        itemsHtml +
        (ord.orderNotes
            ? '<div style="margin-top:6px;font-size:14px;font-weight:900;' +
              'border:2px solid #000;padding:4px;">' +
              '⚠ ملاحظة: ' + ord.orderNotes + '</div>' : '') +
        '</div>';

    isKitchenPrinted = true;
    updatePrintStatusBadges();
    setTimeout(() => window.print(), 120);

    // 🛠️ تذكرة المطبخ وحدها ما تصفّر الطلب - لازم فاتورة الزبون تكون
    // انطبعت هي الدليل الحقيقي على البيع. لو طبعت المطبخ قبل الزبون (نادر)،
    // هذا الشرط ما ينفّذ، وينتظر فاتورة الزبون. لو انطبعت بعدها (الأغلب)،
    // يكون تصفير الطلب صار أصلاً من executeCustomerPrintOnly، وهذا يتجاهله
    // بأمان (activePendingPrintOrder صارت null فتتوقف tryFinalizeAndClearOrder
    // بأول سطر فيها).
    if (isCustomerPrinted) {
        setTimeout(() => tryFinalizeAndClearOrder(true), 500);
    }
}

/* ==========================================
   ✅ إتمام الطلب
   ========================================== */
// 🔗 منع تكرار فاتورة الطلب الأونلاين: المينيو الإلكتروني (توصيل) يسجّل فاتورة تلقائية
// (ORD_ONLINE_*) لحظة الطلب، ولما الكاشير "ينقل للكاشير" ويطبع تنولد فاتورة ثانية لنفس
// الطلب فيتضاعف المبلغ وينقص التقفيل. هنا نربط الفاتورة التلقائية بفاتورة الكاشير
// ونوسمها mergedInto (ما تنحذف - يمكن التراجع) فتختفي من الحسابات والتقفيل والسائقين.
function mim89MergeAutoOnlineOrder(newOrd) {
    try {
        if (!newOrd || !newOrd.webOrderDocId || newOrd.isOnlineAutoOrder) return;
        const norm = p => String(p || '').replace(/\D/g, '').slice(-10);
        const ph = norm(newOrd.phone || newOrd.customerPhone);
        if (ph.length < 9) return;
        const now = Date.now();
        const all = getData('sys_completed_orders') || [];
        const total = cleanPrice(newOrd.totalAmount);
        const cands = all.filter(o => o && o.isOnlineAutoOrder && !o.isSettled && !o.mergedInto &&
            String(o.id) !== String(newOrd.id) && norm(o.phone) === ph &&
            (now - cleanPrice(o.createdTimestamp)) < 8 * 3600 * 1000);
        if (!cands.length) return;
        cands.sort((a, b) =>
            Math.abs(cleanPrice(a.totalAmount) - total) - Math.abs(cleanPrice(b.totalAmount) - total) ||
            cleanPrice(b.createdTimestamp) - cleanPrice(a.createdTimestamp));
        const auto = cands[0];
        const ids = mim89MergedIds();
        ids.push(String(auto.id));
        try { localStorage.setItem('mim89_merged_ids', JSON.stringify(ids.slice(-300))); } catch (_) {}
        const patch = { mergedInto: String(newOrd.id), mergedAt: Date.now() };
        // لو السائق استلمها من الحوض وهو نفس سائق فاتورة الكاشير ننقل حالتها
        const carry = {};
        if (auto.driverName && auto.driverName === newOrd.driverName) {
            ['driverPickedUp', 'driverPickedUpTs', 'driverDelivered', 'driverDeliveredTs', 'claimedAt']
                .forEach(k => { if (auto[k] !== undefined) carry[k] = auto[k]; });
        }
        if (db) {
            db.collection('completed_orders').doc(String(auto.id)).set(patch, { merge: true })
                .catch(err => console.warn('تعذّر وسم الفاتورة التلقائية بالسحابة:', err));
            if (Object.keys(carry).length)
                db.collection('completed_orders').doc(String(newOrd.id)).set(carry, { merge: true }).catch(() => {});
        }
        if (Object.keys(carry).length) {
            const local = getData('sys_completed_orders') || [];
            const me = local.find(o => String(o.id) === String(newOrd.id));
            if (me) { Object.assign(me, carry); safeLocalSet('sys_completed_orders', JSON.stringify(local)); }
        }
        try { logAudit('دمج فاتورة أونلاين تلقائية', { auto: auto.id, into: newOrd.id }); } catch (_) {}
        const t = document.createElement('div');
        t.style.cssText = 'position:fixed;bottom:60px;left:50%;transform:translateX(-50%);z-index:99999;' +
            'background:#0d1a2a;color:#fff;border:1px solid #38bdf8;border-radius:10px;padding:9px 16px;' +
            'font-weight:800;font-size:0.8rem;';
        t.textContent = '🔗 دُمج الطلب الأونلاين #' + (auto.orderNum || '') + ' مع هذه الفاتورة - بدون تكرار';
        document.body.appendChild(t);
        setTimeout(() => t.remove(), 5000);
    } catch (e) { console.warn('mim89MergeAutoOnlineOrder', e); }
}

function tryFinalizeAndClearOrder(silentMode) {
    if (!activePendingPrintOrder) return;

    if (activePendingPrintOrder.isReprint) {
        activePendingPrintOrder = null;
        isCustomerPrinted = false;
        isKitchenPrinted  = false;
        closeModal('printOptionsModal');
        return;
    }

    // 🛠️ الإصلاح الجذري الحقيقي لمشكلة "السلة ما تصفّر": كان الكود يطلع
    // نافذة confirm() هنا بكل مرة، حتى لما نستدعي الدالة تلقائياً بعد
    // الطباعة بـ silentMode=true - لأن هذا المعامل ما كان يُستخدم إطلاقاً!
    // ونوافذ confirm() المُفعّلة من كود تلقائي (مو من ضغطة مستخدم مباشرة)
    // كثير من متصفحات الموبايل تتجاهلها أو ترجعها "إلغاء" تلقائياً بصمت -
    // فتوقف الدالة بالسطر "return" وتضل السلة معبّية، بكل مرة وبدون استثناء.
    if (!silentMode && (!isCustomerPrinted || !isKitchenPrinted)) {
        if (!confirm("⚠️ لم تكتمل الطباعة! هل تريد إنهاء الطلب؟")) return;
    }

    const orderToSave = activePendingPrintOrder;
    let   completed   = getData('sys_completed_orders') || [];
    completed.unshift(orderToSave);
    safeLocalSet('sys_completed_orders', JSON.stringify(completed));

    // رفع الفاتورة للسحابة
    if (db) {
        db.collection("completed_orders")
            .doc(String(orderToSave.id))
            .set({
                ...orderToSave,
                // 🆕 طابع زمني حقيقي من سيرفر جوجل نفسه - مستقل 100% عن
                // ساعة أي جهاز (كاشير أو موبايل). يخلينا نتأكد بدليل قاطع
                // لاحقاً هل ساعة جهاز معيّن غلط، بمقارنته بهذا الرقم
                serverReceivedAt: firebase.firestore.FieldValue.serverTimestamp()
            }, { merge: true })
            .then(() => {
                try {
                    const cnt = cleanPrice(localStorage.getItem('mim89_save_counter')) + 1;
                    localStorage.setItem('mim89_save_counter', String(cnt));
                    if (cnt % 10 === 0) setTimeout(runSilentStorageMaintenance, 2000);
                } catch (_) {}
                // 🆕 نعلّم الفاتورة "مؤكدة الرفع للسحابة" - أساس ضروري
                // يمنع صيانة الذاكرة من حذفها لاحقاً وهي لسا ما وصلت
                // السحابة فعلياً (كان هذا سبب ضياع فواتير قديمة نهائياً)
                markOrderAsCloudSynced(orderToSave.id);
                // 🌟 منح نقاط MIM89 VIP تلقائياً لو رقم هاتف الزبون مسجّل بالنادي
                if (typeof awardLoyaltyPoints === 'function') awardLoyaltyPoints(orderToSave);
            })
            .catch(err => {
                // 🛠️ إصلاح جذري خطير جداً: كان هذا الخطأ يُسجَّل بصمت
                // بالكونسول بس (ما يشوفه أي حد أبداً) والفاتورة تضل بجهاز
                // الكاشير المحلي وحده - ما توصل لأي جهاز ثاني (الأدمن،
                // الموبايل...)، وممكن تضيع نهائياً لو انسكرت الصفحة قبل
                // ما تنرفع. الحل: نفس نظام طابور طباعة المطبخ بالضبط -
                // إعادة محاولة تلقائية دائمة + تنبيه ثابت بالشاشة.
                console.error('تعذّر رفع الفاتورة:', err);
                addToOrderSyncRetryQueue(orderToSave);
            });
    } else {
        addToOrderSyncRetryQueue(orderToSave);
    }

    // 🔗 دمج الفاتورة الأونلاين التلقائية (منع تكرار المبلغ)
    mim89MergeAutoOnlineOrder(orderToSave);

    // 👤 فاتورة على حساب موظف: تنسجل عليه كسلفة (تنخصم من الدرج حتى ما يطلع نقص)
    if (orderToSave.employeeAccount) {
        try { recordEmployeeInvoiceAsAdvance(orderToSave); } catch (e) { console.error('تعذّر تسجيل فاتورة الموظف:', e); alert('⚠️ تعذّر تسجيل فاتورة الموظف بحسابه: ' + (e && e.message)); }
    }

    // خصم المواد من المخزن
    if (typeof deductInventoryFromRecipe === 'function') {
        try { deductInventoryFromRecipe(orderToSave.items); } catch (_) {}
    }

    // رجّع طريقة الدفع كاش للطلب الجاي
    selectedPosPaymentMethod = 'cash';
    document.querySelectorAll('#posPaymentGroup .toggle-btn').forEach(b =>
        b.classList.toggle('active', b.getAttribute('data-value') === 'cash'));
    syncEmployeeAccountSelect();

    // تفريغ السلة
    posCart             = [];
    activeDiscountType  = null;
    posDiscountAmount   = 0;
    currentPercentValue = 0;
    activePendingPrintOrder = null;
    isCustomerPrinted   = false;
    isKitchenPrinted    = false;

    const fields = ['posCustName','posCustPhone','posOrderNotesInput','cashGivenInput'];
    fields.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });

    clearAllDiscounts();
    renderPosCart();
    closeModal('printOptionsModal');
    if (typeof renderDrawerDriverSettlement === 'function')
        renderDrawerDriverSettlement();

    prefetchOrderNumber(); // جهّز رقم الطلب القادم مسبقاً
}

/* ==========================================
   🖨️ إعادة طباعة من السجل
   ========================================== */
/* ==========================================
   🌟 MIM89 VIP - نظام ولاء الزبائن
   ==========================================
   🛠️ إصلاح مهم: التسجيل الأول كان بإيميل + كلمة مرور (Firebase Auth
   حقيقي) - لكن هذا غير عملي بالعراق لأن أغلب الزبائن ما يستخدمون إيميل.
   الحل: التسجيل الحين برقم الهاتف + رمز شخصي (PIN) يختاره الزبون بنفسه،
   بنفس منطق أرقام الكاشير/السائقين بالنظام - بدون أي تحقق SMS أو واتساب
   (هذا يحتاج خدمة مدفوعة). نعتمد على تسجيل الدخول المجهول (Anonymous)
   الموجود أصلاً بكل صفحات الموقع للوصول الآمن لقاعدة البيانات، ونحفظ كل
   عضو بمستند مفتاحه رقم هاتفه نفسه (بدل uid حساب حقيقي).
*/
function getLoyaltySettings() {
    const defaults = {
        pointsPerThousand: 1,     // نقطة وحدة لكل 1000 د.ع بالفاتورة
        redeemThreshold:   50,    // النقاط المطلوبة لوجبة مجانية
        redeemRewardText:  'وجبة مجانية (حتى 10,000 د.ع)',
        referralBonusReferrer: 20, // 🆕 نقاط تُمنح لصاحب الدعوة
        referralBonusNewbie:   10  // 🆕 نقاط ترحيبية للصديق الجديد
    };
    // 🛠️ getData يرجّع [] لو ماكو إعدادات محفوظة بهذا الجهاز (مثل جهاز الزبون)،
    // فكانت بطاقة VIP تطلع NaN/undefined. ندمج المحفوظ فوق القيم الافتراضية.
    const saved = getData('sys_loyalty_settings');
    return (saved && typeof saved === 'object' && !Array.isArray(saved))
        ? Object.assign({}, defaults, saved) : defaults;
}

function saveLoyaltySettings(settings) {
    setData('sys_loyalty_settings', settings);
}

// 🔒 عضوية VIP صارت من السيرفر: الرمز ما يوصل للمتصفح أبداً. الدخول يرجّع
// "جلسة" (token) تنحفظ بهذا الجهاز، والبطاقة تنقرا بيها بس. بدون جلسة = مو مسجّل.
function getCurrentVipPhone() {
    if (!localStorage.getItem('mim89_vip_token')) return null;
    return localStorage.getItem('mim89_vip_phone') || null;
}
function setCurrentVipPhone(phone, token) {
    localStorage.setItem('mim89_vip_phone', phone);
    if (token) localStorage.setItem('mim89_vip_token', token);
}
function clearCurrentVipPhone() {
    localStorage.removeItem('mim89_vip_phone');
    localStorage.removeItem('mim89_vip_token');
}

const MIM89_VIP_API = 'https://europe-west1-mim89-ff938.cloudfunctions.net/';
// استدعاء دالة سيرفر (callable) عبر fetch مباشر، بمهلة 15 ثانية
async function mim89VipCall(name, data) {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 15000) : null;
    let res, body;
    try {
        res = await fetch(MIM89_VIP_API + name, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ data: data || {} }),
            signal: ctrl ? ctrl.signal : undefined
        });
        body = await res.json().catch(() => ({}));
    } catch (e) {
        throw { code: 'vip/network', message: 'تعذّر الاتصال، تأكد من الإنترنت وحاول مرة ثانية' };
    } finally {
        if (timer) clearTimeout(timer);
    }
    if (body && body.error) {
        throw { code: 'vip/' + String(body.error.status || 'error').toLowerCase(),
                message: body.error.message || 'صار خطأ، حاول مرة ثانية.' };
    }
    if (!res.ok) throw { code: 'vip/http', message: 'صار خطأ، حاول مرة ثانية.' };
    return body ? body.result : null;
}

// 📝 تسجيل عضو جديد بـ MIM89 VIP - برقم الهاتف ورمز شخصي بس
// 🆕 يدعم "رمز دعوة" اختياري (رقم هاتف صديق مسجّل أصلاً) - لو صحيح، يمنح
// نقاط ترحيبية للعضو الجديد + نقاط مكافأة لصاحب الدعوة تلقائياً
// 🆕🛠️ إصلاح جذري: تحوّل لاستخدام REST المباشر (fetch) بدل قناة المكتبة
// الداخلية - أثبتنا إن الأخيرة تتعلّق للأبد بصمت على بعض شبكات الموبايل
// حتى بعمليات القراءة/الكتابة الفردية، بينما fetch() المباشر يشتغل دائماً.
async function signUpLoyaltyMember(name, phone, birthdate, gender, pin, referredByPhone) {
    const cleanPhone = String(phone).replace(/[^0-9]/g,'');
    if (!cleanPhone) throw { code: 'vip/invalid-phone', message: 'رقم الهاتف غير صحيح' };
    if (!pin || !/^[0-9]{4,8}$/.test(String(pin)))
        throw { code: 'vip/weak-pin', message: 'الرمز لازم يكون من 4 إلى 8 أرقام' };

    // 🔒 التسجيل من السيرفر: يتأكد من الرقم ورمز الدعوة، ويحفظ الرمز مشفّر
    const r = await mim89VipCall('vipSignup', {
        name: String(name || ''), phone: cleanPhone,
        birthdate: String(birthdate || ''), gender: String(gender || ''),
        pin: String(pin), referredBy: referredByPhone ? String(referredByPhone) : ''
    });
    setCurrentVipPhone(r.phone, r.token);
    return { phone: r.phone, welcomeBonus: 0, pendingReferralBonus: !!r.pendingReferralBonus };
}

async function logInLoyaltyMember(phone, pin) {
    const cleanPhone = String(phone).replace(/[^0-9]/g,'');
    // 🔒 التحقق من الرمز بالسيرفر (مع قفل مؤقت بعد محاولات غلط كثيرة)
    const r = await mim89VipCall('vipLogin', { phone: cleanPhone, pin: String(pin || '') });
    setCurrentVipPhone(r.phone, r.token);
    return { phone: r.phone };
}

function logOutLoyaltyMember() {
    const token = localStorage.getItem('mim89_vip_token');
    if (token) mim89VipCall('vipLogout', { token }).catch(() => {});
    clearCurrentVipPhone();
}

// تسجيل دخول مجهول (يُعاد استخدامه لو ما كان مفعّل أصلاً بهذي اللحظة)
async function ensureAnonymousSignedIn() {
    // صفحات الطاقم: لا دخول مجهول أبداً - لازم حساب إيميل حقيقي
    if (IS_STAFF_PAGE) {
        if (auth && auth.currentUser) return auth.currentUser;
        throw new Error('يجب تسجيل الدخول أولاً');
    }
    // ننتظر أول محاولة تسجيل دخول مجهول صارت أصلاً عند تحميل الصفحة
    try { await firebaseAuthReadyPromise; } catch (_) {}
    if (auth.currentUser) return auth.currentUser;
    const cred = await auth.signInAnonymously();
    return cred.user;
}

// 🎫 بطاقة العضو الحالي (بالجلسة المحفوظة بهذا الجهاز)
async function getLoyaltyMemberInfo(phone) {
    if (!phone) return null;
    const token = localStorage.getItem('mim89_vip_token');
    if (!token) return null;
    try {
        const card = await mim89VipCall('vipCard', { token });
        return card ? { id: card.phone, ...card } : null;
    } catch (err) {
        // جلسة منتهية/ملغاة: نطلّعه حتى يسجّل دخول من جديد
        if (err && (err.code === 'vip/unauthenticated' || err.code === 'vip/not_found' || err.code === 'vip/not-found')) {
            clearCurrentVipPhone();
            return null;
        }
        throw err;
    }
}

// 🔍 البحث عن عضو بواسطة رقم الهاتف (يُستخدم وقت منح النقاط تلقائياً)
// 🛠️ بما إن معرّف المستند هو رقم الهاتف نفسه، هذا صار جلب مباشر بدل استعلام
async function getLoyaltyMemberByPhone(phone) {
    const cleanPhone = String(phone || '').replace(/[^0-9]/g,'');
    if (!cleanPhone || !db) return null;
    try {
        const doc = await db.collection('loyalty_members').doc(cleanPhone).get();
        return doc.exists ? { id: doc.id, ...doc.data() } : null;
    } catch (err) {
        console.warn('تعذّر البحث عن عضو VIP:', err);
        return null;
    }
}

// 🌟 منح نقاط تلقائياً بعد اكتمال أي طلب - لو رقم هاتف الزبون مسجّل بالنادي
async function awardLoyaltyPoints(order) {
    if (!order.phone || order.phone === '-') return;
    const member = await getLoyaltyMemberByPhone(order.phone);
    if (!member) return; // مو عضو VIP - عادي، ما نسوي شي

    const settings   = getLoyaltySettings();
    const earned     = Math.floor(cleanPrice(order.totalAmount) / 1000) * settings.pointsPerThousand;

    // 🔒 سجل آخر الطلبات يُحفظ ببطاقة العضو (الزبون ما عاد يكدر يقرأ الفواتير)
    const entry = {
        orderNum: order.orderNum || '', timestamp: order.timestamp || '',
        createdTimestamp: order.createdTimestamp || Date.now(),
        totalAmount: cleanPrice(order.totalAmount)
    };
    const prevRecent = Array.isArray(member.recentOrders) ? member.recentOrders : [];
    const recent = [entry].concat(prevRecent.filter(r => String(r.orderNum) !== String(entry.orderNum))).slice(0, 15);

    let bonus = 0;
    const patch = { lastOrderDate: Date.now(), recentOrders: recent };
    // 🎁 مكافأة الدعوة: تنضاف مرة وحدة عند أول طلب للعضو المدعو (من الكاشير فقط)
    if (member.referredBy && !member.referralPaid) {
        bonus = cleanPrice(settings.referralBonusNewbie);
        patch.referralPaid = true;
        try {
            const refDoc = await db.collection('loyalty_members').doc(String(member.referredBy)).get();
            if (refDoc.exists) {
                const r = refDoc.data();
                await db.collection('loyalty_members').doc(String(member.referredBy)).set({
                    points: cleanPrice(r.points) + cleanPrice(settings.referralBonusReferrer),
                    referralsCount: cleanPrice(r.referralsCount) + 1
                }, { merge: true });
            }
        } catch (err) { console.warn('تعذّر منح مكافأة الدعوة:', err); }
    }

    patch.points = cleanPrice(member.points) + Math.max(0, earned) + bonus;
    try {
        await db.collection('loyalty_members').doc(member.id).set(patch, { merge: true });
    } catch (err) {
        console.warn('تعذّر منح نقاط VIP:', err);
    }
}

// 🎁 استبدال النقاط بمكافأة (يُستخدم من الكاشير/الأدمن وقت استلام الزبون لمكافأته)
async function redeemLoyaltyPoints(memberId) {
    const settings = getLoyaltySettings();
    const doc = await db.collection('loyalty_members').doc(memberId).get();
    if (!doc.exists) return { ok: false, error: 'العضو غير موجود' };

    const member = doc.data();
    if (cleanPrice(member.points) < settings.redeemThreshold)
        return { ok: false, error: 'النقاط غير كافية' };

    const newPoints = cleanPrice(member.points) - settings.redeemThreshold;
    await db.collection('loyalty_members').doc(memberId).set({ points: newPoints }, { merge: true });
    return { ok: true, remainingPoints: newPoints };
}

// 📋 كل الأعضاء (للوحة الأدمن)
async function getAllLoyaltyMembers() {
    if (!db) return [];
    const snap = await db.collection('loyalty_members').get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

// 🎂 فحص إذا كان الشهر الحالي هو شهر ميلاد العضو - لعرض مكافأة خاصة ببطاقته
function isLoyaltyMemberBirthdayMonth(birthdate) {
    if (!birthdate) return false;
    try {
        const bMonth = new Date(birthdate).getMonth();
        return bMonth === new Date().getMonth();
    } catch (_) { return false; }
}

function reprintCompletedOrder(orderId) {
    const completed = getData('sys_completed_orders') || [];
    const ord = completed.find(o => o.id === orderId);
    if (ord) {
        activePendingPrintOrder = { ...ord, isReprint: true };
        isCustomerPrinted = true;
        isKitchenPrinted  = true;
        updatePrintStatusBadges();
        closeModal('completedOrdersModal');
        openModal('printOptionsModal');
    }
}

/* ==========================================
   📋 جرد المخزون الكامل - قابل للطباعة من الكاشير والأدمن
   ========================================== */
function printStockReport() {
    const inventory = getData('sys_inventory') || [];
    if (inventory.length === 0) return alert('⚠️ لا توجد مواد مسجّلة بالمخزون!');

    const now = new Date();
    const dateStr = now.toLocaleDateString('ar-IQ') + ' - ' +
        now.toLocaleTimeString('ar-IQ', { hour:'2-digit', minute:'2-digit' });

    let lowCount = 0;
    const rows = inventory.map(inv => {
        const qty = cleanPrice(inv.quantity);
        const minLimit = cleanPrice(inv.minLimit);
        const isLow = minLimit > 0 && qty <= minLimit;
        if (isLow) lowCount++;
        return '<tr class="' + (isLow ? 'low-row' : '') + '">' +
            '<td class="item-name">' + (inv.name || '') + (isLow ? ' ⚠️' : '') + '</td>' +
            '<td class="qty-cell">' + qty + '</td>' +
            '<td>' + (inv.unit || '-') + '</td>' +
            '<td>' + cleanPrice(inv.costPerUnit).toLocaleString('ar-IQ') + ' د.ع</td>' +
            '</tr>';
    }).join('');

    const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<title>MIM89 - جرد المخزون</title>
<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@500;700;900&display=swap" rel="stylesheet">
<style>
@page { size: A4; margin: 10mm; }
body { font-family:'Tajawal',sans-serif; direction:rtl; background:#fff; color:#000; margin:0; padding:10px; }
.hdr { text-align:center; border-bottom:3px double #000; padding-bottom:10px; margin-bottom:16px; }
.hdr h1 { margin:0; font-size:24px; font-weight:900; }
.summary { text-align:center; font-size:13px; font-weight:bold; margin-bottom:14px; }
table { width:100%; border-collapse:collapse; font-size:13px; }
th,td { padding:8px 6px; text-align:right; }
th { background:#222; color:#ffd700; }
tr { border-bottom:1px dashed #ccc; }
.low-row { background:#ffecec; }
.low-row .item-name { color:#c0392b; font-weight:900; }
.qty-cell { font-weight:900; }
.footer-note { text-align:center; margin-top:20px; border-top:1px solid #000; padding-top:8px; font-size:11px; }
</style>
</head>
<body>
<div class="hdr">
<h1>MIM89 FAST FOOD</h1>
<p style="margin:4px 0 0 0;font-size:13px;font-weight:bold;">جرد المخزون الكامل</p>
</div>
<div class="summary">
تاريخ الجرد: ${dateStr} &nbsp;|&nbsp; عدد المواد: ${inventory.length}
${lowCount > 0 ? ' &nbsp;|&nbsp; <span style="color:#c0392b;">⚠️ ' + lowCount + ' مادة منخفضة</span>' : ''}
</div>
<table>
<thead><tr><th>اسم المادة</th><th>الكمية المتبقية</th><th>الوحدة</th><th>تكلفة الوحدة</th></tr></thead>
<tbody>${rows}</tbody>
</table>
<div class="footer-note">MIM89 FAST FOOD - جرد مخزون داخلي</div>
</body></html>`;

    let iframe = document.getElementById('printIframeHidden');
    if (!iframe) {
        iframe = document.createElement('iframe');
        iframe.id = 'printIframeHidden';
        iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
        document.body.appendChild(iframe);
    }
    const doc = iframe.contentWindow.document;
    doc.open(); doc.write(html); doc.close();
    setTimeout(() => { iframe.contentWindow.focus(); iframe.contentWindow.print(); }, 300);
}

async function reprintKitchenOnly(orderId, btnElement) {
    const ord = (getData('sys_completed_orders')||[])
        .find(o => String(o.id) === String(orderId));
    if (!ord) return alert("لم يُعثر على الفاتورة!");

    let orig = '';
    if (btnElement) { orig = btnElement.innerHTML; btnElement.innerHTML='⏳'; btnElement.disabled=true; }

    try {
        const resp = await fetch(getPrintBridgeUrl(), {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            body:    JSON.stringify({
                paperWidth: getInvoiceDesign().paperWidth,
fontScale: getInvoiceDesign().fontScale || '1.0',
                jobs:[{
                printer:    'kitchen',
                lines:      buildKitchenTicketLines(ord),
                openDrawer: false
            }]})
        });
        const r = await resp.json();
        alert(r.success
            ? "✅ أُعيدت طباعة المطبخ للطلب #" + ord.orderNum
            : "⚠️ فشلت: " + (r.results||[]).map(x=>x.message).join('\n'));
    } catch (_) {
        activePendingPrintOrder = { ...ord, isReprint: true };
        executeKitchenPrintOnly();
    } finally {
        if (btnElement) { btnElement.innerHTML=orig; btnElement.disabled=false; }
    }
}

async function reprintCustomerOnly(orderId, btnElement) {
    const ord = (getData('sys_completed_orders')||[])
        .find(o => String(o.id) === String(orderId));
    if (!ord) return alert("لم يُعثر على الفاتورة!");

    let orig = '';
    if (btnElement) { orig = btnElement.innerHTML; btnElement.innerHTML='⏳'; btnElement.disabled=true; }

    try {
        const resp = await fetch(getPrintBridgeUrl(), {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            body:    JSON.stringify({
                paperWidth: getInvoiceDesign().paperWidth,
fontScale: getInvoiceDesign().fontScale || '1.0',
                jobs:[{
                printer:    'cashier',
                lines:      buildCustomerReceiptLines(ord),
                openDrawer: false
            }]})
        });
        const r = await resp.json();
        alert(r.success
            ? "✅ أُعيدت طباعة فاتورة الزبون #" + ord.orderNum
            : "⚠️ فشلت: " + (r.results||[]).map(x=>x.message).join('\n'));
    } catch (_) {
        activePendingPrintOrder = { ...ord, isReprint: true };
        executeCustomerPrintOnly();
    } finally {
        if (btnElement) { btnElement.innerHTML=orig; btnElement.disabled=false; }
    }
}

// نهاية الجزء 2

// ==========================================
// app.js - الجزء 3: التقفيل + الرواتب + التقارير + الدليفري
// ==========================================

/* ==========================================
   💰 الصندوق والمدوّر
   ========================================== */
function getDrawerOpeningFloat(dateStr) {
    const target  = dateStr || getTodayString();
    const all     = getData('sys_drawer_float') || {};
    const explicitVal = all[target];
    if (explicitVal !== undefined && explicitVal !== null) return cleanPrice(explicitVal) || 0;

    // 🛠️ إصلاح جذري: المدوّر ما كان ينتقل تلقائياً من تقفيل شيفت للي
    // بعده - يبقى صفر لين حد يكتبه يدوياً بـ"تسجيل مدوّر". الحين، إذا
    // ماكو قيمة محفوظة صراحة "لليوم الحالي"، نرجع آخر مبلغ فعلي عدّه
    // آخر كاشير قفل شفته (نفس الفلوس اللي فعلياً ضلت بالصندوق) بدل
    // الصفر - هذا اللي يفسر ليش الصندوق "يضيع" رقمه من شفت للثاني.
    if (target === getTodayString()) {
        const archive = getData('sys_shift_archive') || [];
        if (archive.length > 0 && archive[0].actualCash)
            return cleanPrice(archive[0].actualCash);
    }
    return 0;
}

function setDrawerOpeningFloat(amount, dateStr) {
    const target = dateStr || getTodayString();
    let all = getData('sys_drawer_float');
    if (!all || Array.isArray(all)) all = {};
    all[target] = cleanPrice(amount);
    setData('sys_drawer_float', all);
}

function promptDrawerFloat() {
    const current = getDrawerOpeningFloat();
    const input   = prompt("💰 أدخل المدوّر (المبلغ الموجود بالصندوق قبل البيع):", current || "0");
    if (input === null) return;
    const amount = cleanPrice(input);
    setDrawerOpeningFloat(amount);
    logAudit('تسجيل مدوّر', { amount, cashier: activeCashierUser ? activeCashierUser.name : '-' });
    alert("✅ تم حفظ المدوّر: " + amount.toLocaleString('ar-IQ') + " د.ع");
}

/* ==========================================
   💸 الصرفيات
   ========================================== */
function openExpenseManagerModal() {
    renderExpensesList();
    loadExpenseDropdowns();
    openModal('expenseManagerModal');
}

function loadExpenseDropdowns() {
    const typeSelect = document.getElementById('expenseTypeSelect');
    if (!typeSelect) return;
    typeSelect.innerHTML =
        '<option value="عامة">صرفيات نثرية عامة</option>' +
        '<option value="مشتريات">مشتريات طارئة</option>' +
        '<option value="سلفة">سلفة موظف</option>';

    const empSelect  = document.getElementById('expenseEmployeeSelect');
    const employees  = getData('sys_employees') || [];
    if (empSelect) {
        empSelect.innerHTML = employees.map(e =>
            '<option value="' + e.name + '">' + e.name + '</option>'
        ).join('');
    }
}

function toggleExpenseTypeFields() {
    const type      = document.getElementById('expenseTypeSelect')?.value;
    const empSelect = document.getElementById('expenseEmployeeSelect');
    if (empSelect) empSelect.style.display = (type === 'سلفة') ? 'block' : 'none';
}

// 👤 تسجيل فاتورة موظف كسلفة بحسابه: المبيعات تنحسب كاش بالدرج، والسلفة تنخصم
// بنفس المبلغ من الدرج، فيتعادل الدرج بدون نقص، والمبلغ ينخصم من راتب الموظف.
function recordEmployeeInvoiceAsAdvance(ord) {
    // الفاتورة نفسها هي السجل (فيها employeeAccount)، وكشف الموظف يقراها منها مباشرة،
    // والدرج ما يحسبها كاش - فما نحتاج سجل صرفية منفصل (كان يعتمد على مزامنة إضافية).
    const rec = { amount: cleanPrice(ord.totalAmount) };
    try { logAudit('فاتورة على حساب موظف', { employee: ord.employeeAccount, amount: rec.amount, orderNum: ord.orderNum }); } catch (_) {}
    // تأكيد ظاهر للكاشير
    try {
        const t = document.createElement('div');
        t.textContent = '✅ انسجلت فاتورة #' + ord.orderNum + ' (' + Math.round(rec.amount).toLocaleString('ar-IQ') + ' د.ع) على حساب ' + ord.employeeAccount;
        t.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483600;background:#0d3d1a;color:#10b981;border:2px solid #10b981;padding:12px 18px;border-radius:12px;font-weight:900;font-size:1rem;box-shadow:0 6px 20px rgba(0,0,0,.6);';
        document.body.appendChild(t); setTimeout(() => t.remove(), 6000);
    } catch (_) {}
}

function addNewExpenseRecord() {
    const type    = document.getElementById('expenseTypeSelect')?.value || 'عامة';
    const amount  = cleanPrice(document.getElementById('expenseAmountInput')?.value);
    const note    = document.getElementById('expenseNoteInput')?.value.trim() || 'بدون تفاصيل';
    const empName = (type === 'سلفة')
        ? document.getElementById('expenseEmployeeSelect')?.value : '';

    if (amount <= 0) return alert("يرجى إدخال مبلغ الصرفية!");

    const expData = {
        id:               "EXP_" + Date.now(),
        type,
        amount,
        note:             (type === 'سلفة' ? 'سلفة: ' + empName + ' | ' : '') + note,
        employee:         empName || '',
        dateDate:         getTodayString(),
        createdTimestamp: Date.now(),
        cashierName:      activeCashierUser ? activeCashierUser.name : 'الرئيسي'
    };

    let expenses = getData('sys_expenses') || [];
    expenses.unshift(expData);
    setData('sys_expenses', expenses);

    // 🛠️ إصلاح جذري خطير: كانت الصرفيات تنحفظ محلياً بس بدون أي رفع
    // للسحابة إطلاقاً - أي جهاز ثاني (الأدمن، الخزينة) ما يشوفها أبداً.
    // هذا كان يخلي حسابات "الراتب المستحق" بالموظفين تطلع غلط لو تحقق
    // منها من جهاز غير اللي سجّل فيه الصرفية.
    if (typeof db !== 'undefined' && db) {
        db.collection('expenses').doc(expData.id).set(expData)
            .catch(err => console.warn('تعذّر رفع الصرفية للسحابة:', err));
    }

    logAudit('صرفية', {
        amount,
        type,
        note:    expData.note,
        cashier: activeCashierUser ? activeCashierUser.name : '-'
    });

    document.getElementById('expenseAmountInput').value = '';
    document.getElementById('expenseNoteInput').value   = '';

    renderExpensesList();
    alert("✅ تم تسجيل الصرفية!");
}

function renderExpensesList() {
    const container = document.getElementById('expensesListTable');
    if (!container) return;

    const today    = getTodayString();
    const expenses = (getData('sys_expenses') || []).filter(e => e.dateDate === today && !e.isEmployeeInvoice);

    if (expenses.length === 0) {
        container.innerHTML =
            '<p style="text-align:center;color:#666;padding:10px;">لا توجد صرفيات اليوم</p>';
        return;
    }

    container.innerHTML = expenses.map(exp =>
        '<div style="display:flex;justify-content:space-between;align-items:center;' +
        'background:#111116;padding:6px 10px;border-radius:7px;margin-bottom:4px;">' +
        '<div>' +
        '<strong style="color:#ef4444;font-size:0.85rem;">' +
        exp.amount.toLocaleString('ar-IQ') + ' د.ع</strong>' +
        '<div style="font-size:0.74rem;color:#888;">' + exp.type + ' — ' + exp.note + '</div>' +
        '</div>' +
        '<button onclick="deleteExpenseRecord(\'' + exp.id + '\')" ' +
        'style="background:none;border:none;color:#ef4444;cursor:pointer;font-size:1rem;">✕</button>' +
        '</div>'
    ).join('');
}

function deleteExpenseRecord(id) {
    if (!confirm("حذف هذه الصرفية؟")) return;
    let expenses = getData('sys_expenses') || [];
    expenses     = expenses.filter(e => e.id !== id);
    setData('sys_expenses', expenses);
    renderExpensesList();
}

/* ==========================================
   👥 نظام الرواتب - جديد ومنفصل
   ========================================== */
function openSalaryManagerModal() {
    renderSalaryForm();
    renderSalariesList();
    openModal('salaryManagerModal');
}

function renderSalaryForm() {
    const employees = getData('sys_employees') || [];
    const empSel    = document.getElementById('salaryEmployeeSelect');
    if (empSel) {
        empSel.innerHTML =
            '<option value="">-- اختر الموظف --</option>' +
            employees.map(e =>
                '<option value="' + e.name + '">' + e.name + '</option>'
            ).join('');
    }
}

function addSalaryRecord() {
    const employee = document.getElementById('salaryEmployeeSelect')?.value;
    const amount   = cleanPrice(document.getElementById('salaryAmountInput')?.value);
    const type     = document.getElementById('salaryTypeSelect')?.value || 'راتب';
    const note     = document.getElementById('salaryNoteInput')?.value.trim() || '';

    if (!employee) return alert("⚠️ اختر الموظف أولاً!");
    if (amount <= 0) return alert("⚠️ أدخل المبلغ!");

    // 🔐 الرواتب تحتاج موافقة المالك
    requireOwnerPin('صرف ' + type + ' للموظف ' + employee, () => {
        const salaryData = {
            id:               "SAL_" + Date.now(),
            employee,
            amount,
            type,
            note,
            dateDate:         getTodayString(),
            createdTimestamp: Date.now(),
            cashierName:      activeCashierUser ? activeCashierUser.name : 'الرئيسي'
        };

        let salaries = getData('sys_salaries') || [];
        salaries.unshift(salaryData);
        setData('sys_salaries', salaries);

        // 🛠️ إصلاح جذري خطير: نفس مشكلة الصرفيات - الراتب كان ينحفظ
        // محلياً بس، ما يوصل لأي جهاز ثاني
        if (typeof db !== 'undefined' && db) {
            db.collection('salaries').doc(salaryData.id).set(salaryData)
                .catch(err => console.warn('تعذّر رفع الراتب للسحابة:', err));
        }

        // 🔐 تسجيل في سجل التدقيق
        logAudit('راتب / صرفية موظف', {
            employee,
            amount,
            type,
            approvedBy: 'المالك'
        });

        document.getElementById('salaryAmountInput').value = '';
        document.getElementById('salaryNoteInput').value   = '';

        renderSalariesList();
        alert("✅ تم صرف " + type + " لـ " + employee +
            ": " + amount.toLocaleString('ar-IQ') + " د.ع");
    });
}

function renderSalariesList() {
    const container = document.getElementById('salariesListTable');
    if (!container) return;

    const today    = getTodayString();
    const salaries = (getData('sys_salaries') || []).filter(s => s.dateDate === today);

    const total = salaries.reduce((s, x) => s + cleanPrice(x.amount), 0);

    if (salaries.length === 0) {
        container.innerHTML =
            '<p style="text-align:center;color:#666;padding:10px;">لا توجد رواتب صُرفت اليوم</p>';
        return;
    }

    container.innerHTML =
        '<div style="background:#0d1a14;border:1px solid #10b981;border-radius:8px;' +
        'padding:8px 12px;margin-bottom:10px;display:flex;justify-content:space-between;">' +
        '<span style="color:#888;font-size:0.8rem;">إجمالي الرواتب اليوم:</span>' +
        '<strong style="color:#10b981;">' + total.toLocaleString('ar-IQ') + ' د.ع</strong>' +
        '</div>' +
        salaries.map(s =>
            '<div style="display:flex;justify-content:space-between;align-items:center;' +
            'background:#111116;padding:8px 11px;border-radius:7px;margin-bottom:5px;' +
            'border-right:3px solid #10b981;">' +
            '<div>' +
            '<strong style="color:#fff;font-size:0.85rem;">👤 ' + s.employee + '</strong>' +
            '<div style="font-size:0.73rem;color:#888;">' + s.type +
            (s.note ? ' — ' + s.note : '') + '</div>' +
            '</div>' +
            '<strong style="color:#10b981;">' +
            cleanPrice(s.amount).toLocaleString('ar-IQ') + ' د.ع</strong>' +
            '</div>'
        ).join('');
}

/* ==========================================
   📊 ملخص مبيعات الشيفت
   ========================================== */
// 🛠️ إصلاح: هذه الدالة تبقى خاصة بحساب "تقفيل الشيفت" فقط - يجب أن تبقى
// محصورة بالشيفت الحالي (getShiftOrders) حتى تكون تسوية النقد بالصندوق صحيحة
// عند إغلاق كل شيفت على حدة. لا تُستخدم لعرض "الوارد الفعلي" العام بالأدمن.
function computeTodaySalesSummary() {
    const orders   = getShiftOrders();
    const expenses = getShiftExpenses();
    const salaries = getShiftSalaries();

    let totalSales = 0, totalCash = 0, totalVisa = 0, totalPlatformPending = 0,
        totalDelivery = 0, totalExp = 0, totalSal = 0, platformOrdersCount = 0;

    orders.forEach(o => {
        const amt = cleanPrice(o.totalAmount);
        totalSales    += amt;
        totalDelivery += cleanPrice(o.deliveryFee);
        // 🛠️ إصلاح جوهري: طلبات منصات التوصيل (طلبات/طلباتي...) تُدفع
        // بحوالة بنكية شهرية - ما نحتسبها كاش ولا فيزا إطلاقاً، حتى لو
        // انسوّت "تسوية" لها، لأن التسوية هنا معناها فقط "استلمنا الحوالة
        // بالبنك"، مو "توفر كاش بالدرج".
        if (o.employeeAccount) {
            // 👤 فاتورة على حساب موظف: مبيعات، بس مو كاش بالدرج (تنخصم من راتبه)
        } else if (isPlatformDeliveryName(o.driverName)) {
            totalPlatformPending += amt;
            platformOrdersCount++;
        } else if (o.paymentMethod && String(o.paymentMethod).includes('فيزا')) {
            totalVisa += amt;
        } else {
            totalCash += amt;
        }
    });

    expenses.forEach(e => totalExp += cleanPrice(e.amount));
    salaries.forEach(s => totalSal += cleanPrice(s.amount));

    const float = getDrawerOpeningFloat(getTodayString());

    return {
        ordersCount:   orders.length,
        platformOrdersCount, // 🆕 عدد فواتير المنصات بهذا الشيفت
        totalSales,
        totalCash,
        totalVisa,
        totalPlatformPending, // 🆕 مبالغ طلبات المنصات - ذمة، مو كاش
        totalDelivery,
        totalExpenses: totalExp,
        totalSalaries: totalSal,
        openingFloat:  float,
        netInDrawer:   Math.max(0, float + totalCash - totalExp - totalSal)
    };
}

// 🆕 إصلاح مهم: "الوارد الفعلي" بلوحة الأدمن يجب أن يشمل *كامل اليوم التجاري*
// (الشيفت الأول + الثاني، مثلاً من 11 صباحاً إلى 3 فجراً) وليس الشيفت الحالي
// فقط - لأن ذاك يتصفّر مع كل "تقفيل شيفت" ويعطي رقم ناقص لصاحب المحل.
// هذه الدالة تعتمد على "اليوم التجاري" (dateDate) وليس وقت بدء الشيفت، فلا
// تتأثر إطلاقاً بعمليات تقفيل الشيفت المتكررة خلال نفس اليوم.
// ملاحظة محاسبية مهمة: المدوّر (float) غير مضاف هنا لإجمالي المبيعات - هو
// فقط جزء من "الكاش المتوقع بالدرج" (netInDrawer)، وليس جزءاً من الدخل الفعلي.
// وأموال منصات التوصيل (طلبات/طلباتي) مستبعدة من الكاش أيضاً لنفس السبب.
function computeTodayBusinessDaySummary() {
    const today    = getTodayString();
    const orders   = (getData('sys_completed_orders') || []).filter(o => o.dateDate === today);
    const expenses = (getData('sys_expenses')         || []).filter(e => e.dateDate === today && !e.isEmployeeInvoice);
    const salaries = (getData('sys_salaries')         || []).filter(s => s.dateDate === today && !s.external);

    let totalSales = 0, totalCash = 0, totalVisa = 0, totalPlatformPending = 0,
        totalDelivery = 0, totalExp = 0, totalSal = 0;

    orders.forEach(o => {
        const amt = cleanPrice(o.totalAmount);
        totalSales    += amt;
        totalDelivery += cleanPrice(o.deliveryFee);
        if (o.employeeAccount) {
            // 👤 على حساب موظف: مو كاش بالدرج
        } else if (isPlatformDeliveryName(o.driverName)) {
            totalPlatformPending += amt;
        } else if (o.paymentMethod && String(o.paymentMethod).includes('فيزا')) {
            totalVisa += amt;
        } else {
            totalCash += amt;
        }
    });

    expenses.forEach(e => totalExp += cleanPrice(e.amount));
    salaries.forEach(s => totalSal += cleanPrice(s.amount));

    const float = getDrawerOpeningFloat(today);

    return {
        ordersCount:   orders.length,
        totalSales,               // ← إجمالي المبيعات الفعلي (بدون المدوّر إطلاقاً)
        totalCash,
        totalVisa,
        totalPlatformPending, // 🆕 مبالغ طلبات المنصات - ذمة، مو كاش
        totalDelivery,
        totalExpenses: totalExp,
        totalSalaries: totalSal,
        openingFloat:  float,
        // 🔒 هذا الرقم فقط هو اللي يشمل المدوّر - لأنه تسوية كاش بالدرج، مو دخل
        netInDrawer:   Math.max(0, float + totalCash - totalExp - totalSal)
    };
}


// 🛠️ إصلاح: هذه الشارة (بلوحة الأدمن فقط) تعرض الآن *مبيعات اليوم التجاري
// كاملاً* (كل الشفتات معاً)، ولا تتصفّر بعد أي "تقفيل شيفت" خلال نفس اليوم.
function updateLiveShiftSalesBadge() {
    const badge = document.getElementById('liveShiftSalesBadge');
    if (!badge) return;
    const s = computeTodayBusinessDaySummary();
    badge.innerHTML =
        s.totalSales.toLocaleString('ar-IQ') + ' د.ع' +
        ' <span style="font-size:0.72rem;color:#aaa;font-weight:normal;">(' +
        s.ordersCount + ' فاتورة اليوم)</span>';
}

let liveSalesBadgeTimer = null;
function startLiveSalesBadgeUpdater() {
    if (!document.getElementById('liveShiftSalesBadge')) return;
    updateLiveShiftSalesBadge();
    if (liveSalesBadgeTimer) clearInterval(liveSalesBadgeTimer);
    liveSalesBadgeTimer = setInterval(updateLiveShiftSalesBadge, 20000);
}

/* ==========================================
   🔒 تقفيل الشيفت - مُصلح
   ========================================== */
function openShiftReportModal() {
    renderShiftClosingReport();
    openModal('shiftReportModal');
}

function renderShiftClosingReport() {
    const container = document.getElementById('shiftReportBody');
    if (!container) return;

    const orders   = getShiftOrders();
    const expenses = getShiftExpenses();
    const salaries = getShiftSalaries();
    const float    = getDrawerOpeningFloat(getTodayString());

    let totalSales = 0, cash = 0, visa = 0, platformPending = 0,
        deliveryFees = 0, discounts = 0;
    let dineIn = 0, takeaway = 0, delivery = 0;
    const empInvoices = orders.filter(o => o.employeeAccount);

    orders.forEach(o => {
        const amt = cleanPrice(o.totalAmount);
        totalSales    += amt;
        deliveryFees  += cleanPrice(o.deliveryFee);
        discounts     += cleanPrice(o.discount);
        // 🛠️ إصلاح جوهري: طلبات منصات التوصيل (طلبات/طلباتي...) تُدفع
        // بحوالة بنكية شهرية - نستبعدها من الكاش والفيزا كلياً، ونحطها
        // بذمة منفصلة، حتى لو "تسوّت" لاحقاً (التسوية = وصول حوالة بنكية
        // مو كاش بالدرج).
        if (o.employeeAccount) {
            // 👤 على حساب موظف: مو كاش بالدرج
        } else if (isPlatformDeliveryName(o.driverName)) {
            platformPending += amt;
        } else if (o.paymentMethod && String(o.paymentMethod).includes('فيزا')) {
            visa += amt;
        } else {
            cash += amt;
        }
        if (o.orderType === 'توصيل')  delivery++;
        else if (o.orderType === 'سفري') takeaway++;
        else dineIn++;
    });

    const totalExp = expenses.reduce((s,e) => s + cleanPrice(e.amount), 0);
    const totalSal = salaries.reduce((s,x) => s + cleanPrice(x.amount), 0);

    // 🛠️ إصلاح: "الطلبات المعلقة مع السائقين" هنا تخص السائقين الحقيقيين
    // بس (توصيل كاش يدوي) - طلبات منصات التوصيل مستبعدة أصلاً من الكاش
    // بالأعلى، فلا يصح نطرحها هنا مرة ثانية (يصير طرح مزدوج للمبلغ نفسه).
    const pendingAll = getUnsettledDeliveryOrders();
    const pending     = pendingAll.filter(o => !isPlatformDeliveryName(o.driverName));
    // (platformUnsettled محذوف - عرضه انتقل حصراً لتبويب الأدمن)
    const pendingCash = pending
        .filter(o => !(o.paymentMethod && String(o.paymentMethod).includes('فيزا')))
        .reduce((s,o) => s + cleanPrice(o.totalAmount), 0);

    const expectedCash = float + cash - totalExp - totalSal - pendingCash;

    const row = (label, value, color, bold) =>
        '<div style="display:flex;justify-content:space-between;padding:4px 0;' +
        'border-bottom:1px solid #1a1a22;' + (bold ? 'font-weight:900;' : '') + '">' +
        '<span style="color:#bbb;">' + label + '</span>' +
        '<strong style="color:' + (color || '#fff') + ';">' + value + '</strong></div>';

    const money = n => cleanPrice(Math.round(n)).toLocaleString('ar-IQ') + ' د.ع';

    let html = '';

    // بيانات الشيفت
    html += '<div style="background:#111116;padding:10px;border-radius:9px;margin-bottom:10px;">';
    html += '<div style="color:#fbbf24;font-weight:900;margin-bottom:6px;text-align:center;">🕐 الشيفت</div>';
    html += row('الكاشير:', activeCashierUser ? activeCashierUser.name : 'الرئيسي');
    html += row('بدأ في:', getShiftStartLabel(), '#aaa');
    // 🔒 حُذف عرض "عدد الفواتير" هنا بطلب الإدارة
    html += '</div>';

    // المبيعات
    html += '<div style="background:#111116;padding:10px;border-radius:9px;margin-bottom:10px;">';
    html += '<div style="color:#fbbf24;font-weight:900;margin-bottom:6px;text-align:center;">💰 المبيعات</div>';
    // 🔒 حُذف من هنا: عدد الطلبات لكل نوع (صالة/سفري/توصيل) وإجمالي المبيعات
    // الكلي (يشمل الفيزا) بطلب الإدارة - يبقى فقط ما يلزم لتسوية نقد الصندوق
    html += row('كاش:', money(cash), '#10b981');
    html += row('فيزا:', money(visa), '#38bdf8');
    // 🧾 فواتير الموظفين: مبيعات، بس مو كاش بالدرج (تنخصم من رواتبهم)
    if (empInvoices.length) {
        html += '<div style="margin:6px 0;padding:6px;border:1px dashed #f59e0b;border-radius:8px;">';
        html += '<div style="color:#f59e0b;font-weight:900;font-size:0.8rem;margin-bottom:4px;">🧾 على حساب موظفين (مو كاش بالدرج)</div>';
        empInvoices.forEach(o => html += row('👤 ' + o.employeeAccount + ' — #' + o.orderNum, money(o.totalAmount), '#f59e0b'));
        html += row('المجموع:', money(empInvoices.reduce((a, o) => a + cleanPrice(o.totalAmount), 0)), '#f59e0b', true);
        html += '</div>';
    }
    // 🛠️ إصلاح بطلب المالك: ذمة المنصات ما تظهر للكاشير إطلاقاً هنا،
    // تضل معلومة حصرية بالأدمن بس (حتى لو موجودة بالحساب الداخلي)
    if (discounts > 0)
        html += row('⚠️ الخصومات:', '−' + money(discounts), '#ef4444');
    html += row('أجور التوصيل:', money(deliveryFees), '#aaa');
    html += '</div>';

    // الصرفيات
    html += '<div style="background:#111116;padding:10px;border-radius:9px;margin-bottom:10px;">';
    html += '<div style="color:#ef4444;font-weight:900;margin-bottom:6px;text-align:center;">💸 الصرفيات</div>';
    if (expenses.length === 0) {
        html += '<p style="color:#666;text-align:center;font-size:0.8rem;">لا توجد صرفيات</p>';
    } else {
        expenses.slice(0, 8).forEach(e =>
            html += row(e.type + ' — ' + e.note,
                '−' + cleanPrice(e.amount).toLocaleString('ar-IQ'), '#ef4444')
        );
        if (expenses.length > 8)
            html += '<p style="font-size:0.72rem;color:#666;text-align:center;">+' +
                (expenses.length - 8) + ' صرفية أخرى</p>';
    }
    html += row('إجمالي الصرفيات:', '−' + money(totalExp), '#ef4444', true);
    html += '</div>';

    // الرواتب منفصلة
    html += '<div style="background:#0d1a14;padding:10px;border-radius:9px;' +
        'margin-bottom:10px;border:1px solid rgba(16,185,129,0.3);">';
    html += '<div style="color:#10b981;font-weight:900;margin-bottom:6px;text-align:center;">👥 الرواتب والسُلف</div>';
    if (salaries.length === 0) {
        html += '<p style="color:#666;text-align:center;font-size:0.8rem;">لا توجد رواتب صُرفت</p>';
    } else {
        salaries.forEach(s =>
            html += row('👤 ' + s.employee + ' — ' + s.type,
                '−' + cleanPrice(s.amount).toLocaleString('ar-IQ'), '#10b981')
        );
    }
    html += row('إجمالي الرواتب:', '−' + money(totalSal), '#10b981', true);
    html += '</div>';

    // الدليفري المعلق (السائقين الحقيقيين فقط - كاش يدوي)
    if (pending.length > 0) {
        html += '<div style="background:#1a0d0d;padding:10px;border-radius:9px;' +
            'margin-bottom:10px;border:1px solid rgba(239,68,68,0.4);">';
        html += '<div style="color:#ef4444;font-weight:900;margin-bottom:6px;text-align:center;">' +
            '🛵 طلبات بذمة السائقين</div>';
        pending.forEach(o =>
            html += row('#' + o.orderNum + ' — ' + (o.driverName||''),
                money(o.totalAmount), '#fbbf24')
        );
        html += row('مبالغ لم تصل الصندوق:', '−' + money(pendingCash), '#ef4444', true);
        html += '</div>';
    }

    // 🛠️ إصلاح جذري: حذفنا قسم "طلبات منصات توصيل" من هذا التقرير نهائياً.
    // الكاشير ما يحتاج يعرف عن هذي الطلبات أي شي (لا عددها ولا مبلغها) -
    // هذي البيانات صارت حصراً بتبويب "ذمة تطبيقات التوصيل" بالأدمن فقط.
    // (كانت موجودة هنا كـ"تذكير معلوماتي" بس هذا يكشف مبالغ مالية للكاشير
    // ما يصح يشوفها).

    // تسوية الصندوق
    html += '<div style="background:#1a1608;padding:12px;border-radius:9px;' +
        'border:2px solid #f59e0b;">';
    html += '<div style="color:#fbbf24;font-weight:900;margin-bottom:8px;text-align:center;">🧮 تسوية الصندوق</div>';
    html += row('المدوّر:', '+' + money(float), '#10b981');
    html += row('مبيعات كاش:', '+' + money(cash), '#10b981');
    html += row('الصرفيات:', '−' + money(totalExp), '#ef4444');
    html += row('الرواتب:', '−' + money(totalSal), '#10b981');
    if (pendingCash > 0)
        html += row('مع السائقين:', '−' + money(pendingCash), '#ef4444');
    html += '<div style="display:flex;justify-content:space-between;padding:10px 0 4px;' +
        'border-top:2px solid #f59e0b;margin-top:4px;font-size:1rem;font-weight:900;">' +
        '<span>💵 المتوقع بالدرج:</span>' +
        '<strong style="color:#fbbf24;">' + money(expectedCash) + '</strong></div>';

    html += '<label style="font-size:0.78rem;color:#aaa;display:block;margin-top:10px;margin-bottom:4px;">✋ النقد المعدود فعلياً:</label>';
    html += '<input type="number" id="actualCashInput" ' +
        'style="width:100%;padding:9px;background:#0d0d11;border:1px solid #333;' +
        'border-radius:7px;color:#fff;font-size:1rem;text-align:center;box-sizing:border-box;" ' +
        'placeholder="اعدد النقد واكتب..." ' +
        'oninput="calculateCashDifference(' + expectedCash + ')">';
    html += '<div id="cashDifferenceResult" style="margin-top:8px;text-align:center;' +
        'font-size:0.95rem;font-weight:900;min-height:24px;"></div>';
    html += '</div>';

    container.innerHTML = html;
}


function calculateCashDifference(expected) {
    const el    = document.getElementById('cashDifferenceResult');
    const input = document.getElementById('actualCashInput');
    if (!el || !input || !input.value) { if (el) el.innerHTML = ''; return; }

    const actual = cleanPrice(input.value);
    const diff   = actual - cleanPrice(expected);

    if (diff === 0)
        el.innerHTML = '<span style="color:#10b981;">✅ الصندوق مطابق تماماً</span>';
    else if (diff > 0)
        el.innerHTML = '<span style="color:#f59e0b;">⬆️ زيادة: ' +
            diff.toLocaleString('ar-IQ') + ' د.ع</span>';
    else
        el.innerHTML = '<span style="color:#ef4444;">⬇️ عجز: ' +
            Math.abs(diff).toLocaleString('ar-IQ') + ' د.ع</span>';
}

// 🔐 التقفيل يحتاج PIN المالك
function confirmCloseShiftAndLogout() {
    // 🛠️ إصلاح جذري: استبعاد طلبات منصات التوصيل من هذا التنبيه - الكاشير
    // ما يحتاج يعرف عنها أبداً، وذمة السواق الحقيقيين بس اللي تهمّه هنا
    const pending = getUnsettledDeliveryOrders().filter(o => !isPlatformDeliveryName(o.driverName));
    if (pending.length > 0) {
        if (!confirm('⚠️ يوجد ' + pending.length +
            ' طلب بذمة السائقين!\nهل تريد التقفيل رغم ذلك؟')) return;
    }

    requireOwnerPin('تقفيل الشيفت والصندوق', () => {
        const actualEl   = document.getElementById('actualCashInput');
        const actualCash = actualEl ? cleanPrice(actualEl.value) : 0;

        if (!actualCash) {
            if (!confirm('لم تُدخل النقد المعدود.\nهل تريد المتابعة؟')) return;
        }

        const s          = computeTodaySalesSummary();
        // 🛠️ إصلاح جذري مهم جداً بالحسابات المالية: هذا المبلغ يُطرح من
        // "الكاش المتوقع بالصندوق" وقت التقفيل. لو ضل شامل مبالغ منصات
        // التوصيل (اللي أصلاً ما ينوصلها كاش للكاشير أبداً، تتسدد بحوالة
        // بنكية شهرية للأدمن)، الحساب يطلع غلط ويبيّن "عجز" وهمي بالصندوق
        // مقابل فلوس مو مفروض تكون بيد الكاشير من الأساس.
        const pendingCash = getUnsettledDeliveryOrders()
            .filter(o => !isPlatformDeliveryName(o.driverName))
            .filter(o => !(o.paymentMethod && String(o.paymentMethod).includes('فيزا')))
            .reduce((sum,o) => sum + cleanPrice(o.totalAmount), 0);

        const expected = s.openingFloat + s.totalCash -
            s.totalExpenses - s.totalSalaries - pendingCash;

        // أرشفة الشيفت
        let archive = getData('sys_shift_archive');
        if (!Array.isArray(archive)) archive = [];
        archive.unshift({
            id:                   'SHIFT_' + Date.now(),
            cashier:              activeCashierUser ? activeCashierUser.name : 'الرئيسي',
            startedAt:            getShiftStartLabel(),
            closedAt:             new Date().toLocaleString('ar-IQ'),
            closedTs:             Date.now(),
            dateDate:             getTodayString(),
            ordersCount:          s.ordersCount,
            platformOrdersCount:  s.platformOrdersCount || 0,
            totalPlatformPending: s.totalPlatformPending || 0,
            totalSales:           s.totalSales,
            totalCash:            s.totalCash,
            totalVisa:            s.totalVisa,
            totalExpenses:        s.totalExpenses,
            totalSalaries:        s.totalSalaries,
            openingFloat:         s.openingFloat,
            pendingDelivery:      pendingCash,
            expectedCash:         expected,
            actualCash:           actualCash,
            difference:           actualCash ? (actualCash - expected) : null
        });
        if (archive.length > 200) archive = archive.slice(0, 200);
        setData('sys_shift_archive', archive);

        // 🛠️ إصلاح جذري: نسجّل المبلغ الفعلي اللي عدّه الكاشير كـ"مدوّر"
        // صراحة لهذا اليوم التجاري - هذا هو المبلغ اللي فعلياً ضل
        // بالصندوق، ولازم يكون نقطة انطلاق الشفت الجاي (بدل ما يضيع
        // ويرجع الحساب يبدأ من صفر أو من رقم قديم غلط)
        setDrawerOpeningFloat(actualCash || expected, getTodayString());

        logAudit('تقفيل شيفت', {
            amount:    s.totalSales,
            expected:  expected,
            actual:    actualCash,
            diff:      actualCash ? (actualCash - expected) : 'لم يُدخل',
            approvedBy:'المالك'
        });

        startNewShift();
        sessionStorage.clear();
        alert('✅ تم تقفيل الشيفت.\nالفواتير محفوظة بالسجل.');
        location.reload();
    });
}

/* ==========================================
   🛵 الدليفري وحسابات السائقين
   ========================================== */
// 🆕 تمييز مهم: هل هذا الاسم بخانة "سائق/تطبيق" هو منصة توصيل خارجية
// (تدفع بحوالة بنكية شهرية، مثل طلبات وطلباتي) أم سائق حقيقي يوصل بنفسه
// ويسلّم كاش باليد؟ هذا يحدد هل نحتسب المبلغ ضمن "الكاش بالدرج" أو لا -
// أموال المنصات لا تُحتسب كاش أبداً حتى بعد "التسوية" لأنها حوالة بنكية.
function isPlatformDeliveryName(driverName) {
    if (!driverName) return false;
    const platforms = getData('sys_delivery_platforms') || [];
    return platforms.some(p => p.name === driverName);
}

// 🆕 عند اختيار منصة توصيل (بلي، طلبات...) بالكاشير، نفحص إذا عندها
// أسعار خاصة محفوظة لأصناف السلة الحالية، ونطبّقها تلقائياً - يحل مشكلة
// اختلاف السعر بين ما يقرأه الكاشير وما تعرضه المنصة للزبون
function onPosDriverSelectChanged() {
    const selectedName = document.getElementById('posDriverSelect')?.value;

    // 🆕🛠️ صندوق رقم فاتورة المنصة صار تشيك بوكس (نفس نمط "إضافة على
    // فاتورة سابقة") - نأشره تلقائياً ✓ ونظهر الخانة لما تختار منصة،
    // ونلغيه تلقائياً لو رجعت لسائق حقيقي - يضل قابل للتحكم اليدوي كمان.
    const refCheckbox = document.getElementById('posHasPlatformRef');
    const refBox = document.getElementById('platformOrderRefBox');
    const isPlatform = selectedName && isPlatformDeliveryName(selectedName);
    if (refCheckbox) refCheckbox.checked = isPlatform;
    if (refBox) {
        refBox.style.display = isPlatform ? 'block' : 'none';
        if (!isPlatform) {
            const refInput = document.getElementById('posPlatformOrderRef');
            if (refInput) refInput.value = '';
        }
    }

    // 🆕🛠️ التوصيل عن طريق منصة (بلي/طلبات...) خارج عن سيطرة المطعم تماماً
    // - لا سعر منطقة ولا اسم منطقة إله أي معنى هنا (المنصة توصّل بطريقتها
    // الخاصة). فقرة "المنطقة" تظهر فقط لما يكون التوصيل بسائق المطعم نفسه.
    const areaBox = document.getElementById('posAreaBox');
    if (areaBox && selectedPosOrderType === 'delivery') {
        if (isPlatform) {
            areaBox.style.display = 'none';
            const areaSel = document.getElementById('posAreaSelect');
            if (areaSel) areaSel.value = '';
        } else {
            areaBox.style.display = 'block';
            loadPosDeliveryAreas();
        }
    }

    if (!selectedName || !isPlatformDeliveryName(selectedName)) return;
    if (!posCart || posCart.length === 0) return;

    const platforms = getData('sys_delivery_platforms') || [];
    const platform = platforms.find(p => p.name === selectedName);
    if (!platform) return;

    const allItems = getData('sys_items') || [];
    let changedCount = 0;

    // 🆕 خصم مؤقت لفترة محددة - نتأكد هل مفعّل اليوم بالضبط
    const today = getTodayString();
    const promo = platform.tempPromo;
    const promoActive = promo && today >= promo.fromDate && today <= promo.toDate;

    posCart.forEach(cartItem => {
        const baseItem = allItems.find(i =>
            String(i.id) === String(cartItem.id) || cleanPrice(i.id) === cleanPrice(cartItem.id)
        );
        if (!baseItem) return;
        const platPrice = baseItem.platformPrices ? baseItem.platformPrices[selectedName] : undefined;
        const hasPlatPrice = !(platPrice === undefined || platPrice === null || platPrice === '');
        // بدون سعر خاص: الخصم المؤقت ينطبق على السعر العادي، وبدون خصم ما نغيّر شي
        if (!hasPlatPrice && !promoActive) return;

        let newPrice = cleanPrice(hasPlatPrice ? platPrice : baseItem.price);
        // 🆕 نطبّق نسبة الخصم المؤقت فوق سعر المنصة، لو العرض مفعّل اليوم
        if (promoActive) newPrice = Math.round(newPrice * (1 - promo.pct / 100));

        if (newPrice > 0 && newPrice !== cleanPrice(cartItem.price)) {
            cartItem.price = newPrice;
            changedCount++;
        }
    });

    if (changedCount > 0) {
        recalculateActiveDiscount();
        renderPosCart();
        // تنبيه هادئ (مو alert يوقف الشغل) يخلي الكاشير يعرف شنو صار
        const notice = document.createElement('div');
        notice.style.cssText = 'position:fixed;top:70px;left:50%;transform:translateX(-50%);' +
            'background:#f59e0b;color:#000;padding:10px 18px;border-radius:8px;' +
            'font-weight:900;z-index:99999;box-shadow:0 4px 12px rgba(0,0,0,0.4);';
        notice.innerText = '💰 تحدّثت أسعار ' + changedCount + ' صنف لأسعار "' + selectedName + '" الخاصة';
        document.body.appendChild(notice);
        setTimeout(() => notice.remove(), 3500);
    }
}

// 🛠️ إصلاح مهم: ذمة السائقين يجب ألا ترتبط بحدود الشيفت الحالي - إذا انقفل
// الشيفت وسائق لسا ما سلّم فلوس فاتورة توصيل، يجب أن تبقى هذي الفاتورة ظاهرة
// بذمته حتى تُسوّى يدوياً (كل فاتورة تُتابع بشكل مستقل تماماً عن الأخرى)،
// بغض النظر عن كم شيفت انقفل بينها. لذلك نفحص كامل سجل الفواتير وليس شيفت واحد.
function getUnsettledDeliveryOrders() {
    const all = getData('sys_completed_orders') || [];
    return all.filter(o =>
        o.orderType === 'توصيل' &&
        o.driverName && o.driverName !== '-' &&
        o.driverName !== OPEN_DRIVER_POOL_MARKER && // 🆕 لسا ما استلمها سائق حقيقي
        !o.isSettled
    );
}

/* ==========================================
   🛵 خروج الطلب تلقائياً: بعد 15 دقيقة من إنشاء الطلب (20 دقيقة إذا فيه كنتاكي)
   يتحول من «لسا بالمحل» إلى «طلع مع السائق» بدون ما أحد يضغط.
   ========================================== */
const AUTO_PICKUP_MIN = 15, AUTO_PICKUP_KFC_MIN = 20;
function mim89AutoPickupMinutes(o) {
    const items = Array.isArray(o && o.items) ? o.items : [];
    const kfc = items.some(i => /كنتاكي|كنتاكى|kfc|kentucky/i.test(String((i && (i.name || i.itemName)) || '')));
    return kfc ? AUTO_PICKUP_KFC_MIN : AUTO_PICKUP_MIN;
}
function mim89AutoPickupSweep() {
    try {
        if (!document.getElementById('pendingDeliveriesList')) return; // يشتغل بصفحة الكاشير فقط
        const all = getData('sys_completed_orders') || [];
        const now = Date.now(), due = [];
        getUnsettledDeliveryOrders().forEach(o => {
            if (o.driverPickedUp || o.driverDelivered || o.mergedInto) return;
            const created = cleanPrice(o.createdTimestamp);
            if (!created) return;
            if (now - created >= mim89AutoPickupMinutes(o) * 60000) due.push(String(o.id));
        });
        if (!due.length) return;
        due.forEach(id => {
            const o = all.find(x => String(x.id) === id); if (!o) return;
            o.driverPickedUp = true; o.driverPickedUpTs = now; o.autoPickedUp = true;
            if (db) db.collection('completed_orders').doc(id)
                .set({ driverPickedUp: true, driverPickedUpTs: now, autoPickedUp: true }, { merge: true })
                .catch(err => console.warn('تعذّر رفع الخروج التلقائي:', err));
        });
        try { localStorage.setItem('sys_completed_orders', JSON.stringify(all)); } catch (_) {}
        const modal = document.getElementById('pendingDeliveriesModal');
        if (modal && modal.style.display !== 'none' && typeof renderPendingDeliveriesList === 'function') renderPendingDeliveriesList();
    } catch (e) { console.warn('auto pickup sweep:', e); }
}
setInterval(mim89AutoPickupSweep, 30000);
setTimeout(mim89AutoPickupSweep, 4000);

/* ==========================================
   📱 ذمة تطبيقات التوصيل (منفصلة عن ذمة السائقين)
   ========================================== */
// طلبات منصات التوصيل غير المسواة بس (تُدفع بحوالة بنكية شهرية)
function getUnsettledPlatformOrders() {
    return getUnsettledDeliveryOrders().filter(o => isPlatformDeliveryName(o.driverName));
}

// تجميع حسب المنصة ثم الشهر (مثلاً "2026-09") لعرض ذمة كل شهر لحاله
function getPlatformSettlementGroups() {
    const orders = getUnsettledPlatformOrders();
    const groups = {}; // key: "اسم المنصة|2026-09"

    orders.forEach(o => {
        const yearMonth = String(o.dateDate || '').slice(0, 7); // "YYYY-MM"
        const key = o.driverName + '|' + yearMonth;
        if (!groups[key]) {
            groups[key] = {
                platform: o.driverName, yearMonth,
                orders: [], total: 0
            };
        }
        // 🆕 لو الأدمن عدّل المبلغ ليطابق رقم التطبيق الفعلي
        // (platformAdjustedAmount)، نحسبه هو بدل مبلغ الفاتورة الأصلي
        const amt = o.platformAdjustedAmount !== undefined && o.platformAdjustedAmount !== null
            ? cleanPrice(o.platformAdjustedAmount) : cleanPrice(o.totalAmount);
        groups[key].orders.push(o);
        groups[key].total += amt;
    });

    return Object.values(groups).sort((a,b) => a.yearMonth < b.yearMonth ? 1 : -1);
}

// 🛠️ ملاحظة: renderPlatformSettlementList القديمة انحذفت - استُبدلت
// بنظام البطاقات المستقلة لكل منصة (renderAdminPlatformsList بملف admin.html)

// إظهار/إخفاء كشف حساب منصة معيّنة
function toggleElementDisplay(id) {
    const el = document.getElementById(id);
    if (el) el.style.display = el.style.display === 'none' ? 'block' : 'none';
}

// 🆕 تعديل المبلغ النهائي لطلب معيّن ليطابق رقم التطبيق الفعلي (مثلاً
// فاتورتك 15,000 لكن التطبيق سجّلها 15,750) - يؤثر على حساب التسوية فقط،
// ما يغيّر مبلغ الفاتورة الأصلي المسجّل بالكاشير
function adjustPlatformOrderAmount(orderId, newValue) {
    const newAmt = cleanPrice(newValue);
    if (isNaN(newAmt) || newAmt < 0) return alert('⚠️ أدخل مبلغ صحيح.');

    let all = getData('sys_completed_orders') || [];
    const order = all.find(o => String(o.id) === String(orderId));
    if (!order) return alert('⚠️ تعذّر إيجاد الطلب.');

    order.platformAdjustedAmount = newAmt;
    order.lastModified = Date.now();
    localStorage.setItem('sys_completed_orders', JSON.stringify(all));

    if (db) {
        db.collection('completed_orders').doc(String(order.id))
            .set({ platformAdjustedAmount: newAmt, lastModified: order.lastModified },
                { merge: true }).catch(err => console.warn('تعذّر حفظ التعديل بالسحابة:', err));
    }

    renderPlatformSettlementList();
}

// تسوية شهر كامل لمنصة معيّنة دفعة وحدة - يُستخدم لما توصل الحوالة البنكية فعلياً
function settlePlatformMonth(platformName, yearMonth) {
    if (!confirm('تأكيد استلام حوالة بنكية من "' + platformName +
        '" عن شهر ' + yearMonth + '؟\nهذا يصفّر الذمة لهذا الشهر فقط.')) return;

    let completed = getData('sys_completed_orders') || [];
    const nowTs = Date.now();
    const changed = [];

    completed.forEach(o => {
        if (o.orderType === 'توصيل' && o.driverName === platformName && !o.isSettled &&
            String(o.dateDate || '').slice(0,7) === yearMonth) {
            o.isSettled = true;
            o.settledTimestamp = nowTs;
            o.lastModified = nowTs;
            changed.push(o);
        }
    });

    setData('sys_completed_orders', completed);
    logAudit('تسوية منصة توصيل', { platform: platformName, month: yearMonth, orders: changed.length });

    if (db) {
        changed.forEach(o => {
            db.collection("completed_orders").doc(String(o.id))
                .set({ isSettled:true, settledTimestamp:nowTs, lastModified:nowTs },
                    { merge:true }).catch(() => {});
        });
    }

    renderPlatformSettlementList();
    alert('✅ تمت تسوية شهر ' + yearMonth + ' لمنصة ' + platformName);
}

function markDeliveryOrderSettled(orderId) {
    let all = getData('sys_completed_orders') || [];
    const ord = all.find(o => String(o.id) === String(orderId));
    if (!ord) return;

    if (!confirm('تأكيد استلام مبلغ #' + ord.orderNum +
        ' (' + cleanPrice(ord.totalAmount).toLocaleString('ar-IQ') +
        ' د.ع) من السائق ' + ord.driverName + '؟')) return;

    ord.isSettled        = true;
    ord.settledTimestamp = Date.now();
    ord.settledBy        = activeCashierUser ? activeCashierUser.name : 'الرئيسي';
    ord.lastModified     = Date.now();
    setData('sys_completed_orders', all);

    logAudit('تصفية دليفري', {
        orderNum: ord.orderNum,
        amount:   cleanPrice(ord.totalAmount),
        driver:   ord.driverName
    });

    if (db) {
        db.collection("completed_orders").doc(String(ord.id))
            .set({
                isSettled:        true,
                settledTimestamp: ord.settledTimestamp,
                settledBy:        ord.settledBy,
                lastModified:     ord.lastModified
            }, { merge: true })
            .catch(err => showCloudErrorBanner(translateFirestoreError(err, 'completed_orders (تصفية دليفري)')));
    }

    renderPendingDeliveriesList();
    renderDrawerDriverSettlement();
    alert('✅ تم تسجيل استلام المبلغ — الطلب #' + ord.orderNum);
}

function openPendingDeliveriesModal() {
    renderPendingDeliveriesList();
    openModal('pendingDeliveriesModal');
}

function renderPendingDeliveriesList() {
    if (typeof mim89AutoPickupSweep === 'function') mim89AutoPickupSweep();
    const container  = document.getElementById('pendingDeliveriesList');
    const summaryEl  = document.getElementById('pendingDeliveriesSummary');
    if (!container) return;

    // 🛠️ إصلاح جذري مهم جداً: هذي النافذة يشوفها الكاشير - لازم تعرض بس
    // ذمة السواق الحقيقيين (توصيل كاش يدوي، يتسوى يومياً). طلبات منصات
    // التوصيل (طلبات/طلباتي...) تتسدد بحوالة بنكية شهرية، ومبالغها المالية
    // خاصة بالأدمن فقط - ما يصح الكاشير يشوف مجموعها هنا أبداً، حتى لو
    // قدرته يختار المنصة وقت إنشاء الطلب تبقى موجودة عادي.
    const pending = getUnsettledDeliveryOrders().filter(o => !isPlatformDeliveryName(o.driverName));

    if (summaryEl) {
        const total = pending.reduce((s,o) => s + cleanPrice(o.totalAmount), 0);
        const fees  = pending.reduce((s,o) => s + cleanPrice(o.deliveryFee),  0);
        summaryEl.innerHTML =
            '<div style="display:flex;justify-content:space-around;text-align:center;' +
            'flex-wrap:wrap;gap:8px;">' +
            '<div><div style="font-size:0.7rem;color:#aaa;">طلبات بالشارع</div>' +
            '<strong style="color:#ef4444;font-size:1.1rem;">' + pending.length + '</strong></div>' +
            '<div><div style="font-size:0.7rem;color:#aaa;">مبالغ لم تُستلم</div>' +
            '<strong style="color:#fbbf24;font-size:1.1rem;">' +
            total.toLocaleString('ar-IQ') + '</strong></div>' +
            '<div><div style="font-size:0.7rem;color:#aaa;">أجور توصيل</div>' +
            '<strong style="color:#aaa;font-size:1.1rem;">' +
            fees.toLocaleString('ar-IQ') + '</strong></div>' +
            '</div>';
    }

    if (pending.length === 0) {
        container.innerHTML =
            '<p style="text-align:center;color:#10b981;padding:18px;font-weight:bold;">' +
            '✅ لا توجد طلبات معلقة</p>';
        return;
    }

    // تجميع حسب السائق
    const byDriver = {};
    pending.forEach(o => {
        const d = o.driverName || 'غير محدد';
        if (!byDriver[d]) byDriver[d] = [];
        byDriver[d].push(o);
    });

    container.innerHTML = Object.keys(byDriver).map(driver => {
        const dOrders = byDriver[driver];
        const dTotal  = dOrders.reduce((s,o) => s + cleanPrice(o.totalAmount), 0);
        const dFees   = dOrders.reduce((s,o) => s + cleanPrice(o.deliveryFee),  0);

        const rows = dOrders.map(o => {
            const mins = Math.floor((Date.now() - cleanPrice(o.createdTimestamp)) / 60000);
            const tColor = mins > 45 ? '#ef4444' : (mins > 25 ? '#f59e0b' : '#888');
            return '<div style="display:flex;justify-content:space-between;align-items:center;' +
                'background:#0d0d11;padding:8px 10px;border-radius:7px;margin-bottom:4px;">' +
                '<div>' +
                '<strong style="color:#fbbf24;font-size:0.85rem;">#' + o.orderNum + '</strong>' +
                '<span style="font-size:0.75rem;color:#ccc;"> — ' + (o.customerName||'') + '</span>' +
                // 🆕 يبيّن إذا السائق أكّد استلامه من صفحته (driver.html) أو
                // إذا لسا بالمحل ما طلع بعد - يجاوب "شنو طلع وشنو لسا هنا"
                (o.driverPickedUp
                    ? '<span style="font-size:0.68rem;color:#10b981;font-weight:bold;"> — 🛵 خرج الطلب' + (o.autoPickedUp ? ' (تلقائي)' : '') + '</span>'
                    : '<span style="font-size:0.68rem;color:#f59e0b;font-weight:bold;"> — 🏪 لسا بالمحل</span>') +
                '<div style="font-size:0.72rem;color:' + tColor + ';">⏱ ' + mins + ' دقيقة</div>' +
                '<div style="font-size:0.8rem;color:#10b981;font-weight:bold;">' +
                cleanPrice(o.totalAmount).toLocaleString('ar-IQ') + ' د.ع</div>' +
                '</div>' +
                '<button onclick="markDeliveryOrderSettled(\'' + o.id + '\')" ' +
                'class="gold-btn btn-sm" ' +
                'style="background:#10b981;color:#fff;border:none;padding:7px 10px;' +
                'font-size:0.72rem;font-weight:900;white-space:nowrap;">✅ تسليم</button>' +
                '</div>';
        }).join('');

        return '<div style="background:#111116;border:1px solid #f59e0b;' +
            'border-radius:9px;padding:10px;margin-bottom:10px;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;' +
            'margin-bottom:7px;border-bottom:1px dashed #333;padding-bottom:5px;">' +
            '<strong style="color:#fff;">🛵 ' + driver + '</strong>' +
            '<span style="background:#ef4444;color:#fff;padding:2px 8px;border-radius:4px;' +
            'font-size:0.72rem;font-weight:bold;">' + dOrders.length + ' طلب</span>' +
            '</div>' + rows +
            '<div style="border-top:1px dashed #333;padding-top:7px;margin-top:5px;' +
            'display:flex;justify-content:space-between;align-items:center;">' +
            '<div style="font-size:0.75rem;color:#aaa;">' +
            'المقبوض: <strong style="color:#fff;">' +
            dTotal.toLocaleString('ar-IQ') + '</strong> — ' +
            'توصيل: <strong style="color:#fff;">' +
            dFees.toLocaleString('ar-IQ') + '</strong><br>' +
            '<span style="color:#10b981;font-weight:bold;">الصافي: ' +
            (dTotal - dFees).toLocaleString('ar-IQ') + ' د.ع</span></div>' +
            '<button onclick="settleDriverAccount(\'' + driver + '\')" ' +
            'class="gold-btn btn-sm" ' +
            'style="background:#f59e0b;color:#000;border:none;padding:8px 10px;' +
            'font-weight:900;font-size:0.72rem;white-space:nowrap;">تصفية الكل</button>' +
            '</div></div>';
    }).join('');
}

function settleDriverAccount(driverName) {
    const rep = getDriverDailySettlementReport(driverName);
    if (rep.ordersCount === 0)
        return alert("لا توجد طلبات معلقة لهذا السائق!");

    if (!confirm('تأكيد استلام ' + rep.netToPayToRestaurant.toLocaleString('ar-IQ') +
        ' د.ع من السائق ' + driverName + '؟')) return;

    let completed = getData('sys_completed_orders') || [];
    const nowTs   = Date.now();
    const changed = [];

    completed.forEach(o => {
        if (o.orderType === 'توصيل' && o.driverName === driverName && !o.isSettled) {
            o.isSettled        = true;
            o.settledTimestamp = nowTs;
            o.lastModified     = nowTs;
            changed.push(o);
        }
    });

    setData('sys_completed_orders', completed);
    logAudit('تصفية سائق', {
        driver: driverName,
        amount: rep.netToPayToRestaurant,
        orders: rep.ordersCount
    });

    if (db) {
        changed.forEach(o => {
            db.collection("completed_orders").doc(String(o.id))
                .set({ isSettled:true, settledTimestamp:nowTs, lastModified:nowTs },
                    { merge:true })
                .catch(() => {});
        });
    }

    renderPendingDeliveriesList();
    renderDrawerDriverSettlement();
    alert('✅ تمت تصفية حساب السائق ' + driverName);
}

function getDriverDailySettlementReport(driverName) {
    const orders = getShiftOrders().filter(o =>
        o.orderType === 'توصيل' && o.driverName === driverName && !o.isSettled
    );
    const totalCollected = orders.reduce((s,o) => s + cleanPrice(o.totalAmount), 0);
    const totalFees      = orders.reduce((s,o) => s + cleanPrice(o.deliveryFee),  0);

    return {
        driverName,
        ordersCount:            orders.length,
        ordersList:             orders,
        totalAmountCollected:   totalCollected,
        totalDeliveryFees:      totalFees,
        netToPayToRestaurant:   totalCollected - totalFees
    };
}

function renderDrawerDriverSettlement() {
    const container = document.getElementById('drawerDeliverySettlementBox');
    if (!container) return;

    const drivers   = getData('sys_drivers') || [];
    const today     = getTodayString();
    const completed = getData('sys_completed_orders') || [];

    let html     = '<h4 style="color:#f59e0b;font-size:0.88rem;margin-bottom:8px;' +
        'border-bottom:1px solid #222;padding-bottom:4px;">🛵 حسابات السائقين:</h4>';
    let hasOrders = false;

    drivers.forEach(drv => {
        const driverOrders = completed.filter(o =>
            o.dateDate === today && o.orderType === 'توصيل' &&
            o.driverName === drv.name && !o.isSettled
        );

        if (driverOrders.length > 0) {
            hasOrders = true;
            const totalCollected = driverOrders.reduce((s,o) => s + cleanPrice(o.totalAmount), 0);
            const totalDelivery  = driverOrders.reduce((s,o) => s + cleanPrice(o.deliveryFee),  0);
            const netBox         = totalCollected - totalDelivery;

            html +=
                '<div style="background:#111116;border:1px solid #333;border-radius:7px;' +
                'padding:7px;margin-bottom:6px;">' +
                '<div style="display:flex;justify-content:space-between;font-size:0.8rem;color:#fff;">' +
                '<strong>👤 ' + drv.name + '</strong>' +
                '<span style="background:#ef4444;color:#fff;padding:1px 5px;border-radius:3px;' +
                'font-size:0.7rem;">' + driverOrders.length + ' طلب</span></div>' +
                '<div style="font-size:0.74rem;color:#888;margin:4px 0;">' +
                'مقبوض: ' + totalCollected.toLocaleString('ar-IQ') +
                ' | توصيل: ' + totalDelivery.toLocaleString('ar-IQ') + '</div>' +
                '<div style="display:flex;justify-content:space-between;align-items:center;' +
                'border-top:1px dashed #333;padding-top:4px;">' +
                '<strong style="color:#10b981;font-size:0.8rem;">' +
                'صافي: ' + netBox.toLocaleString('ar-IQ') + ' د.ع</strong>' +
                '<button onclick="confirmDriverSettlement(\'' + drv.name + '\')" ' +
                'style="background:#10b981;color:#fff;border:none;padding:3px 8px;' +
                'border-radius:5px;font-size:0.72rem;cursor:pointer;font-weight:bold;">' +
                '✅ تصفية</button></div></div>';
        }
    });

    if (!hasOrders) {
        html += '<p style="color:#555;font-size:0.75rem;text-align:center;margin:0;">' +
            'لا توجد حسابات معلقة</p>';
    }

    container.innerHTML = html;
}

function confirmDriverSettlement(driverName) {
    if (confirm('تأكيد تصفية ذمة السائق (' + driverName + ')؟')) {
        settleDriverAccount(driverName);
    }
}

/* ==========================================
   📊 التقارير
   ========================================== */
function openCompletedOrdersModal() {
    const dateInput = document.getElementById('ordersLogDateInput');
    if (dateInput && !dateInput.value) dateInput.value = getTodayString();
    renderCompletedOrdersLog();
    openModal('completedOrdersModal');
}

function renderCompletedOrdersLog() {
    const container  = document.getElementById('completedOrdersList');
    if (!container) return;

    // 🔒 بطلب الإدارة: السجل يعرض فواتير الشيفت الحالي فقط، ويُصفَّر تلقائياً
    // بعد كل "تقفيل شيفت" (لأن getShiftOrders تعتمد على وقت بدء الشيفت الحالي)
    // - الكاشير التالي لا يرى أي فاتورة من شيفت سابق.
    const searchRaw  = (document.getElementById('ordersLogSearchInput')?.value || '').toLowerCase();
    let   list       = getShiftOrders();

    if (searchRaw) {
        list = list.filter(o =>
            String(o.orderNum  || '').includes(searchRaw) ||
            String(o.customerName || '').toLowerCase().includes(searchRaw) ||
            String(o.phone || '').includes(searchRaw)
        );
    }

    const summaryEl = document.getElementById('ordersLogSummary');
    if (summaryEl) {
        const total = list.reduce((s,o) => s + cleanPrice(o.totalAmount), 0);
        summaryEl.innerHTML =
            'الفواتير: <strong style="color:#fbbf24;">' + list.length + '</strong>' +
            ' &nbsp;|&nbsp; الإجمالي: <strong style="color:#10b981;">' +
            total.toLocaleString('ar-IQ') + ' د.ع</strong>';
    }

    if (list.length === 0) {
        container.innerHTML =
            '<p style="text-align:center;color:#666;padding:14px;">لا توجد فواتير</p>';
        return;
    }

    container.innerHTML = list.map(o => {
        const typeIcon = o.orderType==='توصيل' ? '🛵' :
                         o.orderType==='سفري'  ? '🛍️' : '🍽️';
        return '<div style="background:#111116;border:1px solid #1e1e28;padding:9px;' +
            'border-radius:9px;margin-bottom:6px;display:flex;justify-content:space-between;' +
            'align-items:center;gap:8px;">' +
            '<div style="min-width:0;">' +
            '<strong style="color:#fbbf24;font-size:0.88rem;">#' + o.orderNum +
            ' ' + typeIcon + ' ' + o.orderType + '</strong>' +
            (o.isOnlineAutoOrder
                ? ' <span style="background:#0d1a2a;color:#38bdf8;font-size:0.62rem;' +
                  'padding:2px 6px;border-radius:8px;font-weight:900;">🌐 أونلاين تلقائي</span>'
                : '') +
            '<div style="font-size:0.73rem;color:#bbb;margin-top:2px;">' +
            (o.timestamp||'') + ' • ' + (o.customerName||'زبون') +
            (o.driverName && o.driverName!=='-'
                ? ' • 🛵 ' + (o.driverName === OPEN_DRIVER_POOL_MARKER ? '🔓 بانتظار سائق' : o.driverName)
                : '') +
            '</div></div>' +
            '<div style="display:flex;flex-direction:column;gap:4px;">' +
            '<button onclick="reprintCustomerOnly(\'' + o.id + '\',this)" ' +
            'class="gold-btn btn-sm" ' +
            'style="background:#1e1e28;color:#fbbf24;border:1px solid #333;' +
            'font-size:0.7rem;padding:5px 8px;white-space:nowrap;">🧾 فاتورة</button>' +
            '<button onclick="reprintKitchenOnly(\'' + o.id + '\',this)" ' +
            'class="gold-btn btn-sm" ' +
            'style="background:#3d0000;color:#ff9b9b;border:none;' +
            'font-size:0.7rem;padding:5px 8px;white-space:nowrap;">🔥 مطبخ</button>' +
            '<button onclick="previewCompletedOrder(\'' + o.id + '\')" ' +
            'class="gold-btn btn-sm" ' +
            'style="background:#0d1a2a;color:#38bdf8;border:1px solid #38bdf8;' +
            'font-size:0.7rem;padding:5px 8px;white-space:nowrap;">👁️ معاينة</button>' +
            '<button onclick="openChangeServiceTypeModal(\'' + o.id + '\')" ' +
            'class="gold-btn btn-sm" ' +
            'style="background:#1a0d1a;color:#c084fc;border:1px solid #c084fc;' +
            'font-size:0.7rem;padding:5px 8px;white-space:nowrap;">🔄 نوع الخدمة</button>' +
            (!o.employeeAccount && !(o.paymentMethod && String(o.paymentMethod).includes('فيزا')) && !isPlatformDeliveryName(o.driverName)
                ? '<button onclick="openAssignEmployeeInvoice(\'' + o.id + '\')" class="gold-btn btn-sm" ' +
                  'style="background:#0d3d1a;color:#10b981;border:1px solid #10b981;font-size:0.7rem;padding:5px 8px;white-space:nowrap;">' +
                  '👤 على حساب موظف</button>'
                : '') +
            (o.employeeAccount
                ? '<button onclick="convertEmployeeInvoiceToCash(\'' + o.id + '\')" class="gold-btn btn-sm" ' +
                  'style="background:#3d2a0d;color:#f59e0b;border:1px solid #f59e0b;font-size:0.7rem;padding:5px 8px;white-space:nowrap;">' +
                  '↩️ حوّلها كاش (من ' + String(o.employeeAccount).slice(0, 12) + ')</button>'
                : '') +
            '</div></div>';
    }).join('');
}

// 👁️ معاينة الفاتورة بدون طباعة - يبني نفس محتوى الفاتورة ويعرضه بنافذة
function previewCompletedOrder(orderId) {
    const ord = (getData('sys_completed_orders')||[])
        .find(o => String(o.id) === String(orderId));
    if (!ord) return alert("لم يُعثر على الفاتورة!");

    const lines = buildCustomerReceiptLines(ord);
    let html = '<div style="background:#fff;color:#000;padding:14px;' +
        'border-radius:8px;font-family:Tajawal,sans-serif;direction:rtl;' +
        'max-width:300px;margin:0 auto;">';

    lines.forEach(ln => {
        if (ln.separator) {
            html += '<hr style="border:none;border-top:' +
                (ln.separator === 'solid' ? '2px solid #000' : '1px dashed #999') +
                ';margin:6px 0;">';
        } else if (ln.text !== undefined) {
            const size  = ln.size === 'huge' ? '22px' : (ln.size === 'big' ? '17px' : '13px');
            const align = ln.align === 'center' ? 'center' : (ln.align === 'left' ? 'left' : 'right');
            html += '<div style="font-size:' + size + ';font-weight:' +
                (ln.bold ? '900' : 'normal') + ';text-align:' + align +
                ';white-space:pre-wrap;">' + ln.text + '</div>';
        }
    });
    html += '</div>';

    document.getElementById('invoicePreviewContent').innerHTML = html;
    openModal('invoicePreviewModal');
}

// ↩️ فاتورة انسجلت على حساب موظف بالغلط: نحولها لبيع كاش عادي (المبلغ يرجع لحساب الدرج
// وينشال من حساب الموظف)
function convertEmployeeInvoiceToCash(orderId) {
    const all = getData('sys_completed_orders') || [];
    const order = all.find(o => String(o.id) === String(orderId));
    if (!order) return alert('⚠️ تعذّر إيجاد الفاتورة.');
    if (!order.employeeAccount) return alert('هذي الفاتورة مو على حساب موظف.');
    const emp = order.employeeAccount;
    if (!confirm('تحويل الفاتورة #' + order.orderNum + ' من حساب "' + emp + '" إلى بيع كاش عادي؟\n' +
        'المبلغ ' + Math.round(cleanPrice(order.totalAmount)).toLocaleString('ar-IQ') +
        ' د.ع ينشال من حساب الموظف ويدخل بنقد الدرج.')) return;

    order.wasEmployeeAccount = emp;
    order.employeeAccount = null;
    order.paymentMethod = 'كاش';
    order.cashGiven = cleanPrice(order.totalAmount);
    order.cashChange = 0;
    order.lastModified = Date.now();
    safeLocalSet('sys_completed_orders', JSON.stringify(all));
    if (db) {
        db.collection('completed_orders').doc(String(order.id)).set({
            employeeAccount: null, wasEmployeeAccount: emp, paymentMethod: 'كاش',
            cashGiven: order.cashGiven, cashChange: 0, lastModified: order.lastModified
        }, { merge: true }).catch(err => console.warn('تعذّر تحديث الفاتورة بالسحابة:', err));
    }
    try { logAudit('تحويل فاتورة موظف إلى كاش', { orderNum: order.orderNum, employee: emp, amount: cleanPrice(order.totalAmount) }); } catch (_) {}
    ['renderCompletedOrdersLog','renderInvoiceManagerList','renderEmployeesTab','renderDrawerDriverSettlement'].forEach(fn => {
        try { if (typeof window[fn] === 'function') window[fn](); } catch (_) {}
    });
    alert('✅ تم: الفاتورة #' + order.orderNum + ' صارت بيع كاش، وانشالت من حساب ' + emp + '.');
}

// 👤 تحويل فاتورة كاش عادية إلى حساب موظف (أو إرجاعها لموظف بعد ما انحولت بالغلط)
function openAssignEmployeeInvoice(orderId) {
    const all = getData('sys_completed_orders') || [];
    const order = all.find(o => String(o.id) === String(orderId));
    if (!order) return alert('⚠️ تعذّر إيجاد الفاتورة.');
    const emps = getData('sys_employees') || [];
    if (emps.length === 0) return alert('⚠️ ماكو موظفين مسجلين.');
    const old = document.getElementById('assignEmpInvOverlay'); if (old) old.remove();
    const ov = document.createElement('div');
    ov.id = 'assignEmpInvOverlay';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.75);z-index:2147482000;display:flex;align-items:center;justify-content:center;padding:16px;';
    ov.innerHTML =
        '<div style="background:#14141b;border:2px solid #10b981;border-radius:14px;padding:16px;width:100%;max-width:360px;direction:rtl;color:#fff;">' +
        '<h4 style="color:#10b981;margin-bottom:8px;">👤 فاتورة #' + order.orderNum + ' على حساب موظف</h4>' +
        '<p style="font-size:0.8rem;color:#aaa;margin-bottom:10px;">المبلغ ' + Math.round(cleanPrice(order.totalAmount)).toLocaleString('ar-IQ') +
        ' د.ع ينشال من نقد الدرج وينسجل على الموظف.</p>' +
        '<select id="assignEmpInvSelect" class="gold-input-inline" style="margin-bottom:12px;">' +
        emps.map(e => '<option value="' + String(e.name).replace(/"/g, '&quot;') + '"' +
            (e.name === order.wasEmployeeAccount ? ' selected' : '') + '>' + e.name + '</option>').join('') +
        '</select>' +
        '<div style="display:flex;gap:8px;">' +
        '<button id="assignEmpInvOk" class="gold-btn btn-block" style="background:#10b981;color:#000;font-weight:900;">تأكيد</button>' +
        '<button id="assignEmpInvCancel" class="gold-btn btn-block">إلغاء</button></div></div>';
    document.body.appendChild(ov);
    document.getElementById('assignEmpInvCancel').onclick = () => ov.remove();
    document.getElementById('assignEmpInvOk').onclick = () => {
        const name = document.getElementById('assignEmpInvSelect').value;
        if (!name) return;
        const list = getData('sys_completed_orders') || [];
        const o = list.find(x => String(x.id) === String(orderId));
        if (!o) { ov.remove(); return; }
        o.employeeAccount = name;
        o.paymentMethod = 'حساب موظف';
        o.cashGiven = 0; o.cashChange = 0;
        o.lastModified = Date.now();
        safeLocalSet('sys_completed_orders', JSON.stringify(list));
        if (db) {
            db.collection('completed_orders').doc(String(o.id)).set({
                employeeAccount: name, paymentMethod: 'حساب موظف', cashGiven: 0, cashChange: 0, lastModified: o.lastModified
            }, { merge: true }).catch(err => console.warn('تعذّر تحديث الفاتورة بالسحابة:', err));
        }
        try { logAudit('فاتورة على حساب موظف', { employee: name, amount: cleanPrice(o.totalAmount), orderNum: o.orderNum }); } catch (_) {}
        ov.remove();
        ['renderCompletedOrdersLog','renderInvoiceManagerList','renderEmployeesTab','renderDrawerDriverSettlement'].forEach(fn => {
            try { if (typeof window[fn] === 'function') window[fn](); } catch (_) {}
        });
        alert('✅ الفاتورة #' + o.orderNum + ' صارت على حساب ' + name + '.');
    };
}

// 🔄 تغيير نوع الخدمة لفاتورة مكتملة فعلاً (تصحيح خطأ صالة/سفري بدل توصيل)
let changeServiceTypeOrderId = null;

function openChangeServiceTypeModal(orderId) {
    const ord = (getData('sys_completed_orders')||[])
        .find(o => String(o.id) === String(orderId));
    if (!ord) return alert("لم يُعثر على الفاتورة!");
    changeServiceTypeOrderId = orderId;

    document.getElementById('changeServiceOrderLabel').innerText =
        '#' + ord.orderNum + ' — ' + (ord.customerName || 'زبون');
    document.getElementById('changeServiceTypeSelect').value = ord.orderType || 'صالة';

    const drivers   = getData('sys_drivers') || [];
    const platforms = getData('sys_delivery_platforms') || [];
    const driverSel = document.getElementById('changeServiceDriverSelect');
    driverSel.innerHTML = '<option value="">-- اختر سائق / تطبيق --</option>' +
        '<optgroup label="🛵 سائقو المطعم">' +
        drivers.map(d => '<option value="' + d.name + '"' +
            (d.name === ord.driverName ? ' selected' : '') + '>' + d.name + '</option>').join('') +
        '</optgroup>' +
        (platforms.length > 0
            ? '<optgroup label="📱 منصات التوصيل">' +
              platforms.map(p => '<option value="' + p.name + '"' +
                  (p.name === ord.driverName ? ' selected' : '') + '>📱 ' + p.name + '</option>').join('') +
              '</optgroup>'
            : '');

    const areas = getData('sys_areas') || [];
    const areaSel = document.getElementById('changeServiceAreaSelect');
    areaSel.innerHTML = '<option value="">-- اختر منطقة --</option>' +
        areas.map(a => '<option value="' + a.name + '"' +
            (a.name === ord.area ? ' selected' : '') + '>' + a.name + '</option>').join('');

    toggleChangeServiceFields();
    openModal('changeServiceTypeModal');
}

function toggleChangeServiceFields() {
    const type = document.getElementById('changeServiceTypeSelect').value;
    const box  = document.getElementById('changeServiceDeliveryFields');
    if (box) box.style.display = (type === 'توصيل') ? 'block' : 'none';
}

function saveChangedServiceType() {
    const newType    = document.getElementById('changeServiceTypeSelect').value;
    const driverName = document.getElementById('changeServiceDriverSelect').value;
    const area       = document.getElementById('changeServiceAreaSelect').value;

    if (newType === 'توصيل' && !driverName)
        return alert('⚠️ اختر اسم السائق لطلبات التوصيل.');

    let all = getData('sys_completed_orders') || [];
    const order = all.find(o => String(o.id) === String(changeServiceTypeOrderId));
    if (!order) return alert('⚠️ تعذّر إيجاد الفاتورة.');

    order.orderType = newType;
    if (newType === 'توصيل') {
        order.driverName = driverName;
        order.area       = area;
        // 🆕 أهم نقطة: تحويلها لتوصيل يحطها فوراً بذمة السائق (غير مسواة)
        // حتى تظهر بقائمة "ذمة السائقين" وتُحتسب بحسابه
        order.isSettled  = false;
    } else {
        order.driverName = '-';
        order.area       = '';
    }
    order.lastModified = Date.now();

    localStorage.setItem('sys_completed_orders', JSON.stringify(all));
    if (db) {
        db.collection('completed_orders').doc(String(order.id)).set({
            orderType: newType, driverName: order.driverName, area: order.area,
            isSettled: order.isSettled, lastModified: order.lastModified
        }, { merge: true }).catch(err => console.warn('تعذّر تحديث نوع الخدمة بالسحابة:', err));
    }

    closeModal('changeServiceTypeModal');
    renderCompletedOrdersLog();
    if (typeof renderDrawerDriverSettlement === 'function') renderDrawerDriverSettlement();

    alert('✅ تم تحديث نوع الخدمة!' +
        (newType === 'توصيل' ? '\nالفاتورة الآن بذمة السائق: ' + driverName : ''));
}

// 🔒 هذا التقرير أصبح متاحاً فقط من لوحة الأدمن (محمي أصلاً برمز دخول الأدمن
// نفسه)، ولم يعد له أي زر بواجهة الكاشير.
// 📊 مصدر الفواتير للتقارير: يدمج ما في ذاكرة الجهاز مع نسخة مؤقتة (بالذاكرة العاملة فقط) تُسحب من السحابة
// السبب: موبايل/جهاز ذاكرته ممتلئة لا يقدر يخزّن الفواتير محلياً فتطلع التقارير صفر. الحاسبة تخزّنها فتشتغل.
window.mim89OrdersOverlay = window.mim89OrdersOverlay || { rows: [], from: '9999-99-99', ts: 0, busy: null, failed: false };
function mim89ReportOrders() {
    const ov = window.mim89OrdersOverlay;
    const local = getData('sys_completed_orders') || [];
    if (!ov.rows.length) return local;
    const stamp = o => cleanPrice(o.lastModified) || cleanPrice(o.createdTimestamp);
    const byKey = {};
    ov.rows.concat(local).forEach(o => {
        if (!o) return;
        const k = String(o.id || (o.orderNum + '_' + o.createdTimestamp));
        const prev = byKey[k];
        if (!prev || stamp(o) > stamp(prev) || (stamp(o) === stamp(prev) && o.isSettled && !prev.isSettled)) byKey[k] = o;
    });
    return mim89DropMergedOrders(Object.values(byKey));
}
// يسحب فواتير من التاريخ المحدد فصاعداً من السحابة (بالذاكرة العاملة). يرجع true لو نجح.
async function mim89HydrateOrders(fromStr) {
    const ov = window.mim89OrdersOverlay;
    if (typeof db === 'undefined' || !db) return false;
    if (ov.busy) { try { await ov.busy; } catch (_) {} }
    if (ov.ts && Date.now() - ov.ts < 120000 && fromStr >= ov.from) return true;
    ov.busy = (async () => {
        let rows = [];
        try {
            const snap = await Promise.race([
                db.collection('completed_orders').where('dateDate', '>=', fromStr).limit(3000).get({ source: 'server' }),
                new Promise((_, rej) => setTimeout(() => rej(new Error('sdk-timeout')), 10000))
            ]);
            snap.forEach(d => rows.push(d.data()));
        } catch (e) {
            rows = await window.restQueryByField('completed_orders', 'dateDate', fromStr, 3000, 'GREATER_THAN_OR_EQUAL');
        }
        ov.rows = rows.filter(r => r && !r.mergedInto);
        ov.from = fromStr < ov.from ? fromStr : ov.from;
        ov.ts = Date.now();
        ov.failed = false;
        return true;
    })();
    try { return await ov.busy; }
    catch (e) { console.warn('تعذّر سحب فواتير التقارير من السحابة:', e); ov.failed = true; return false; }
    finally { ov.busy = null; }
}
// يضمن وجود بيانات اليوم المطلوب (وآخر 8 أيام) ثم يعيد الرسم
function mim89EnsureReportData(targetDate, rerender) {
    const back = new Date(); back.setDate(back.getDate() - 8);
    const d8 = back.toISOString().split('T')[0];
    const from = (targetDate && targetDate < d8) ? targetDate : d8;
    const ov = window.mim89OrdersOverlay;
    if (ov.ts && Date.now() - ov.ts < 120000 && from >= ov.from) return;
    mim89HydrateOrders(from).then(ok => { if (ok && typeof rerender === 'function') rerender(); });
}

function openDailyReportModal() {
    const dateInput = document.getElementById('reportDateInput');
    if (dateInput) {
        dateInput.value = getTodayString();
        renderDailyReport(getTodayString());
    }
    openModal('dailyReportModal');
}

function renderDailyReport(targetDate) {
    mim89EnsureReportData(targetDate, () => renderDailyReport(targetDate));
    const completed = mim89ReportOrders()
        .filter(o => o.dateDate === targetDate);
    const expenses  = (getData('sys_expenses')||[])
        .filter(e => e.dateDate === targetDate);
    const salaries  = (getData('sys_salaries')||[])
        .filter(s => s.dateDate === targetDate && !s.external);

    let totalSales=0, totalCash=0, totalVisa=0, totalPlatformOwed=0,
        totalDelivery=0, netFood=0, totalExp=0, totalSal=0;

    completed.forEach(o => {
        const amt = cleanPrice(o.totalAmount);
        totalSales    += amt;
        totalDelivery += cleanPrice(o.deliveryFee);
        netFood       += cleanPrice(o.subtotal);

        if (o.employeeAccount) {
            // 👤 على حساب موظف: مو كاش بالدرج
        } else if (o.paymentMethod && o.paymentMethod.includes('فيزا')) {
            totalVisa += amt;
        } else if (isPlatformDeliveryName(o.driverName)) {
            // 🛠️ إصلاح جذري خطير: طلبات المنصات (بلي، طلبات...) فلوسها
            // مو نقد بالصندوق فعلياً - تنوصل بحوالة بنكية لاحقاً وتتحاسب
            // ضمن "ذمة تطبيقات التوصيل" المنفصلة. كانت تنحسب "كاش" هنا
            // بالغلط، وهذا يضخّم "الصافي بالصندوق" بمبلغ وهمي كبير جداً.
            totalPlatformOwed += amt;
        } else {
            totalCash += amt;
        }
    });

    expenses.forEach(e => totalExp += cleanPrice(e.amount));
    salaries.forEach(s => totalSal += cleanPrice(s.amount));

    const setTxt = (id, txt) => {
        const el = document.getElementById(id);
        if (el) el.innerText = txt;
    };

    setTxt('reportDateText',    'تاريخ: ' + targetDate);
    setTxt('repTotalSales',     totalSales.toLocaleString('ar-IQ'));
    setTxt('repOrdersCount',    completed.length);
    setTxt('repTotalCash',      totalCash.toLocaleString('ar-IQ'));
    setTxt('repTotalVisa',      totalVisa.toLocaleString('ar-IQ'));
    setTxt('repPlatformOwed',   totalPlatformOwed.toLocaleString('ar-IQ'));
    setTxt('repTotalDelivery',  totalDelivery.toLocaleString('ar-IQ'));
    setTxt('repNetFood',        netFood.toLocaleString('ar-IQ'));
    setTxt('repTotalExpenses',  totalExp.toLocaleString('ar-IQ'));
    setTxt('repTotalSalaries',  totalSal.toLocaleString('ar-IQ'));

    // 🛠️ إصلاح جذري مهم جداً: totalCash فوق يحسب كل مبيعات الكاش كأنها
    // وصلت الصندوق فعلياً - لكن كاش طلبات التوصيل اللي "لسا بذمة السائق"
    // (ما تسوّت بعد) أصلاً مو موجود بالصندوق حالياً، السائق لسا ماخذه
    // بجيبه. لازم نطرحه، وإلا الصندوق الصافي يطلع منتفخ وهمياً.
    const pendingCashOut = getUnsettledDeliveryOrders()
        .filter(o => o.dateDate === targetDate)
        .filter(o => !isPlatformDeliveryName(o.driverName)) // ذمة التطبيقات مالية منفصلة أصلاً
        .filter(o => !(o.paymentMethod && String(o.paymentMethod).includes('فيزا')))
        .reduce((sum,o) => sum + cleanPrice(o.totalAmount), 0);
    setTxt('repPendingDriverCash', pendingCashOut.toLocaleString('ar-IQ'));

    const openFloat = getDrawerOpeningFloat(targetDate);
    setTxt('repOpeningFloat',   openFloat.toLocaleString('ar-IQ'));
    setTxt('repNetCashBox',
        Math.max(0, openFloat + totalCash - pendingCashOut - totalExp - totalSal).toLocaleString('ar-IQ'));

    openDriverSettlementModal();
}

// 🔒 نفس الأمر: هذا التقرير أصبح حصرياً بلوحة الأدمن
function openItemsReportModal() {
    const dateInput = document.getElementById('itemsReportDateInput');

    // 🆕 تعبئة قائمة الأقسام للفلترة
    const catSelect = document.getElementById('itemsReportCategoryFilter');
    if (catSelect) {
        const categories = getData('sys_categories') || [];
        catSelect.innerHTML = '<option value="">📋 كل الأقسام</option>' +
            categories.map(c => '<option value="' + c.id + '">' + c.name + '</option>').join('');
    }

    if (dateInput) {
        dateInput.value = getTodayString();
        renderItemsReport(getTodayString());
    }
    openModal('itemsReportModal');
}

// يحدد قسم صنف معيّن بالاسم (للربط بين اسم الصنف بالفاتورة والقسم الحالي له)
function getItemCategoryIdByName(itemName) {
    const items = getData('sys_items') || [];
    const item = items.find(i => i.name === itemName);
    if (!item) return null;
    return item.categoryId !== undefined ? item.categoryId
        : (item.catId !== undefined ? item.catId : item.category);
}

function renderItemsReport(targetDate) {
    mim89EnsureReportData(targetDate, () => renderItemsReport(targetDate));
    const shiftOnly   = document.getElementById('itemsReportShiftOnly')?.checked;
    const categoryId  = document.getElementById('itemsReportCategoryFilter')?.value || '';
    let completed;
    let labelPrefix;

    if (shiftOnly) {
        const startTs = getShiftStartTs();
        completed = mim89ReportOrders().filter(o => {
            const ts = cleanPrice(o.createdTimestamp);
            if (!ts) return o.dateDate >= getBusinessDayString(new Date(startTs));
            return ts >= startTs;
        });
        labelPrefix = '🕐 هذا الشيفت الحالي';
    } else {
        completed = mim89ReportOrders().filter(o => o.dateDate === targetDate);
        labelPrefix = 'جرد يوم: ' + targetDate;
    }

    const itemsMap = buildItemsSalesMap(completed, categoryId);
    const grandQty = Object.values(itemsMap).reduce((s,v) => s + v.qty, 0);

    const setTxt = (id,txt) => { const el=document.getElementById(id); if(el) el.innerText=txt; };
    setTxt('itemsReportDateText', labelPrefix);
    setTxt('repTotalItemsQty',    grandQty + ' قطعة');

    // 🆕 ترتيب من الأكثر مبيعاً للأقل (بدل ترتيب عشوائي مربك)
    const sortedNames = Object.keys(itemsMap).sort((a,b) => itemsMap[b].qty - itemsMap[a].qty);

    // 🆕 بانر الأكثر مبيعاً بارز فوق
    const topBanner = document.getElementById('topSellerBanner');
    if (sortedNames.length > 0 && topBanner) {
        topBanner.style.display = 'block';
        document.getElementById('topSellerName').innerText = '🍔 ' + sortedNames[0];
        document.getElementById('topSellerQty').innerText =
            itemsMap[sortedNames[0]].qty + ' قطعة — ' +
            itemsMap[sortedNames[0]].total.toLocaleString('ar-IQ') + ' د.ع';
    } else if (topBanner) {
        topBanner.style.display = 'none';
    }

    const container = document.getElementById('repItemsSoldListDetail');
    if (container) {
        if (sortedNames.length === 0) {
            container.innerHTML = '<p style="text-align:center;color:#666;padding:14px;">لا توجد مبيعات</p>';
        } else {
            container.innerHTML = sortedNames.map((name, idx) =>
                '<div style="display:flex;justify-content:space-between;align-items:center;' +
                'background:#111116;padding:7px 10px;border-radius:7px;margin-bottom:4px;' +
                (idx === 0 ? 'border:1px solid #ffd700;' : '') + '">' +
                '<strong style="color:#fff;">' + (idx === 0 ? '🥇' : '●') + ' ' + name + '</strong>' +
                '<div>' +
                '<span style="color:#fbbf24;font-weight:bold;">' + itemsMap[name].qty + ' قطعة</span>' +
                '<span style="color:#888;font-size:0.74rem;"> (' +
                itemsMap[name].total.toLocaleString('ar-IQ') + ' د.ع)</span>' +
                '</div></div>'
            ).join('');
        }
    }

    render7DaysComparison(categoryId);
}

// يبني خريطة {اسم الصنف: {qty, total}} من قائمة طلبات، مفلترة بقسم معيّن لو محدد
function buildItemsSalesMap(orders, categoryId) {
    const itemsMap = {};
    orders.forEach(o => {
        (o.items||[]).forEach(i => {
            if (categoryId) {
                const itemCat = getItemCategoryIdByName(i.name);
                if (String(itemCat) !== String(categoryId)) return;
            }
            const qty = cleanPrice(i.qty);
            if (!itemsMap[i.name]) itemsMap[i.name] = { qty:0, total:0 };
            itemsMap[i.name].qty   += qty;
            itemsMap[i.name].total += cleanPrice(i.price) * qty;
        });
    });
    return itemsMap;
}

// 🆕 مقارنة واضحة لآخر 7 أيام - مرتبة من أعلى مبيعات لأقلها، مع تمييز
// أفضل يوم بالذهبي، حتى تعرف "أي يوم كان أكثر" بنظرة وحدة
function render7DaysComparison(categoryId) {
    const box = document.getElementById('last7DaysComparison');
    if (!box) return;

    const allOrders = mim89ReportOrders();
    const days = [];
    for (let i = 0; i < 7; i++) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const dateStr = d.toISOString().split('T')[0];
        const dayOrders = allOrders.filter(o => o.dateDate === dateStr);
        const itemsMap = buildItemsSalesMap(dayOrders, categoryId);
        const qty = Object.values(itemsMap).reduce((s,v) => s + v.qty, 0);
        days.push({
            dateStr,
            label: d.toLocaleDateString('ar-IQ', { weekday: 'long', day:'numeric', month:'numeric' }),
            qty
        });
    }

    const maxQty = Math.max(...days.map(d => d.qty), 1);
    days.sort((a,b) => b.qty - a.qty);

    box.innerHTML = days.map((d, idx) => {
        const barPct = Math.round((d.qty / maxQty) * 100);
        return '<div style="margin-bottom:6px;">' +
            '<div style="display:flex;justify-content:space-between;font-size:0.76rem;margin-bottom:2px;">' +
            '<span style="color:' + (idx===0 ? '#ffd700':'#ccc') + ';font-weight:' + (idx===0?'900':'normal') + ';">' +
            (idx===0 ? '🏆 ' : '') + d.label + '</span>' +
            '<span style="color:#10b981;font-weight:bold;">' + d.qty + ' قطعة</span>' +
            '</div>' +
            '<div style="background:#1e1e28;border-radius:4px;height:6px;overflow:hidden;">' +
            '<div style="background:' + (idx===0?'#ffd700':'#f59e0b') + ';height:100%;width:' + barPct + '%;"></div>' +
            '</div></div>';
    }).join('');
}

function exportItemsReportPDFAndWhatsApp() {
    const targetDate = document.getElementById('itemsReportDateInput')?.value || getTodayString();
    const completed  = mim89ReportOrders().filter(o => o.dateDate === targetDate);
    const itemsMap   = {};
    let   grandQty   = 0;

    completed.forEach(o => {
        (o.items||[]).forEach(i => {
            const qty = cleanPrice(i.qty);
            if (!itemsMap[i.name]) itemsMap[i.name] = { qty:0, total:0 };
            itemsMap[i.name].qty   += qty;
            itemsMap[i.name].total += cleanPrice(i.price) * qty;
            grandQty += qty;
        });
    });

    let msg = '📦 *جرد الوجبات — MIM89*\n';
    msg += '📅 ' + targetDate + '\n';
    msg += '📊 إجمالي: ' + grandQty + ' قطعة\n';
    msg += '——————————————\n';
    Object.keys(itemsMap).forEach(name => {
        msg += '• *' + name + ':* ' + itemsMap[name].qty + ' قطعة (' +
            itemsMap[name].total.toLocaleString('ar-IQ') + ' د.ع)\n';
    });

    window.open('https://api.whatsapp.com/send?phone=9647750008630&text=' +
        encodeURIComponent(msg), '_blank');
}

function openDriverSettlementModal() {
    const drivers      = getData('sys_drivers') || [];
    const repContainer = document.getElementById('repDriversList');
    if (!repContainer) return;

    let html = '<div style="background:#111116;padding:10px;border-radius:9px;margin-top:10px;">' +
        '<h4 style="color:#f59e0b;margin-bottom:8px;font-size:0.9rem;">' +
        '🛵 تصفية السائقين:</h4>';

    drivers.forEach(drv => {
        const rep = getDriverDailySettlementReport(drv.name);
        html +=
            '<div style="background:#0d0d11;border:1px solid #1e1e28;padding:8px;' +
            'border-radius:8px;margin-bottom:8px;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;">' +
            '<strong style="color:#fff;font-size:0.88rem;">👤 ' + drv.name + '</strong>' +
            '<span style="background:#333;color:#fbbf24;padding:1px 7px;border-radius:4px;' +
            'font-size:0.74rem;font-weight:bold;">' + rep.ordersCount + ' طلبات</span>' +
            '</div>' +
            '<div style="font-size:0.77rem;color:#aaa;margin:5px 0;">' +
            'مقبوض: ' + rep.totalAmountCollected.toLocaleString('ar-IQ') +
            ' | توصيل: ' + rep.totalDeliveryFees.toLocaleString('ar-IQ') +
            '</div>' +
            '<div style="display:flex;justify-content:space-between;align-items:center;' +
            'border-top:1px dashed #333;padding-top:5px;">' +
            '<strong style="color:#10b981;font-size:0.88rem;">' +
            'الصافي: ' + rep.netToPayToRestaurant.toLocaleString('ar-IQ') + ' د.ع</strong>' +
            (rep.ordersCount > 0
                ? '<button class="gold-btn btn-sm" ' +
                  'onclick="settleDriverAccount(\'' + drv.name + '\')" ' +
                  'style="background:#10b981;color:#fff;border:none;padding:5px 10px;' +
                  'font-size:0.74rem;">✅ استلام وتصفية</button>'
                : '') +
            '</div></div>';
    });

    html += '</div>';
    repContainer.innerHTML = html;
}

/* ==========================================
   🔔 التنبيهات الصوتية
   ========================================== */
let knownOrderIds      = new Set();
let continuousAlertTimer = null;
let globalAudioCtx     = null;

function unlockIpadAudio() {
    if (!mim89SoundOn()) { toggleAlertSound(); return; }   // مكتوم → الزر يشغّله
    try {
        if (!globalAudioCtx)
            globalAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (globalAudioCtx.state === 'suspended') globalAudioCtx.resume();
        const osc  = globalAudioCtx.createOscillator();
        const gain = globalAudioCtx.createGain();
        gain.gain.value = 0.01;
        osc.connect(gain);
        gain.connect(globalAudioCtx.destination);
        osc.start(0);
        osc.stop(0.1);
        alert("🔔 تم تفعيل التنبيه الصوتي!");
    } catch (e) { console.log("Audio unlock:", e); }
}

document.addEventListener('touchstart', () => {
    if (globalAudioCtx && globalAudioCtx.state === 'suspended') globalAudioCtx.resume();
}, { once: true });

// 🔕 كتم الصوت لكل جهاز (الـ POS اللي بدون سماعة): يُحفظ بالجهاز ويبقى بعد إعادة التحميل
function mim89SoundOn() { try { return localStorage.getItem('mim89_sound_off') !== '1'; } catch (_) { return true; } }
function toggleAlertSound() {
    const on = !mim89SoundOn();
    try { localStorage.setItem('mim89_sound_off', on ? '0' : '1'); } catch (_) {}
    if (!on) stopContinuousAlert();
    else { try { playSingleBeep(); } catch (_) {} }
    try { if (window.UIC) UIC.applyAll(); } catch (_) {}
    alert(on ? '🔔 تم تشغيل صوت التنبيه على هذا الجهاز.' : '🔕 تم كتم صوت التنبيه على هذا الجهاز.');
}

function startContinuousAlert() {
    if (continuousAlertTimer || !mim89SoundOn()) return;
    playSingleBeep();
    // 🛠️ كان يصفّر بلا توقف حتى يختفي كل طلب جديد - صار 6 نغمات فقط ثم يهدأ (البانر يبقى ظاهر)
    let n = 1;
    continuousAlertTimer = setInterval(() => {
        if (++n > 6) { stopContinuousAlert(); return; }
        playSingleBeep();
    }, 1500);
}

function stopContinuousAlert() {
    if (continuousAlertTimer) { clearInterval(continuousAlertTimer); continuousAlertTimer = null; }
}

/* ==========================================
   🌐 تنبيه الطلبات الأونلاين الجديدة - مستقل تماماً عن الواتساب/الشريحة
   ========================================== */
// 🆕 يحل مشكلة الاعتماد على الواتساب لمعرفة وصول طلب جديد من المينيو
// الإلكتروني - لو الواتساب أو الشريحة تعطلت، الطلب نفسه أصلاً محفوظ
// بالسحابة أوتوماتيكياً (بغض النظر عن الواتساب)، وهذا النظام يراقب
// وصوله مباشرة من قاعدة البيانات نفسها، ويطلع تنبيه صوتي + بصري بشاشة
// الكاشير فوراً - صفر اعتماد على أي تطبيق خارجي
let onlineOrderAlertUnsub = null;
let seenOnlineOrderIds = null;

function startOnlineOrderWatcher() {
    if (onlineOrderAlertUnsub || !db) return;

    onlineOrderAlertUnsub = db.collection('completed_orders')
        .where('isOnlineAutoOrder', '==', true)
        .orderBy('createdTimestamp', 'desc')
        .limit(15)
        .onSnapshot(snap => {
            const currentIds = new Set(snap.docs.map(d => d.id));

            // أول مرة نحمّل فيها الصفحة - نسجّل الموجود بصمت بدون تنبيه
            if (seenOnlineOrderIds === null) {
                seenOnlineOrderIds = currentIds;
                return;
            }

            let newOrder = null;
            snap.docs.forEach(d => {
                if (!seenOnlineOrderIds.has(d.id)) newOrder = mim89Sanitize(d.data());
            });
            seenOnlineOrderIds = currentIds;

            if (newOrder) {
                startContinuousAlert();
                showOnlineOrderBanner(newOrder);
            }
        }, err => console.warn('⚠️ تعذّر تفعيل مراقبة الطلبات الأونلاين:', err));
}

function showOnlineOrderBanner(ord) {
    let banner = document.getElementById('onlineOrderAlertBanner');
    if (!banner) {
        banner = document.createElement('div');
        banner.id = 'onlineOrderAlertBanner';
        banner.style.cssText =
            'position:fixed;top:0;right:0;left:0;z-index:99999;' +
            'background:#0d3d1a;color:#fff;text-align:center;padding:12px 16px;' +
            'font-weight:900;font-size:0.9rem;cursor:pointer;' +
            'border-bottom:3px solid #10b981;box-shadow:0 4px 14px rgba(0,0,0,0.5);';
        banner.onclick = () => acknowledgeOnlineOrderAlert();
        document.body.appendChild(banner);
    }
    banner.innerHTML = '🌐🔔 طلب أونلاين جديد وصل! #' + (ord.orderNum || '؟') +
        ' — ' + (ord.customerName || 'زبون') +
        ' — ' + cleanPrice(ord.totalAmount).toLocaleString('ar-IQ') + ' د.ع' +
        ' <span style="text-decoration:underline;">— اضغط للتأكيد</span>';
}

function acknowledgeOnlineOrderAlert() {
    stopContinuousAlert();
    const banner = document.getElementById('onlineOrderAlertBanner');
    if (banner) banner.remove();
}

function playSingleBeep() {
    if (!mim89SoundOn()) return;
    try {
        if (!globalAudioCtx)
            globalAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (globalAudioCtx.state === 'suspended') globalAudioCtx.resume();
        const osc  = globalAudioCtx.createOscillator();
        const gain = globalAudioCtx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(880, globalAudioCtx.currentTime);
        gain.gain.setValueAtTime(0.35, globalAudioCtx.currentTime);
        osc.connect(gain);
        gain.connect(globalAudioCtx.destination);
        osc.start();
        osc.stop(globalAudioCtx.currentTime + 0.25);
    } catch (_) {}
}

// نهاية الجزء 3

// ==========================================
// app.js - الجزء 4: الأدمن + المينيو + الأقسام + الزبائن
// ==========================================

/* ==========================================
   📱 الطلبات الواردة والمينيو الإلكتروني
   ========================================== */
// 📞 فك هوية المتصل القادم من ماكرودرويد (واتساب): العنوان يكون رقماً (غير محفوظ)
// أو اسماً (محفوظ بجهات اتصال الموبايل - واتساب لا يمرر الرقم أبداً بهالحالة).
// لو رقم: نبحث عن اسمه بقاعدة الزبائن. لو اسم: نبحث عن رقمه بقاعدة الزبائن
// (مطابقة تامة أولاً ثم احتواء، بشرط نتيجة وحيدة حتى ما نختار رقم غلط).
function resolveIncomingCaller(rawTitle) {
    const raw = String(rawTitle || '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();
    const customers = getData('sys_customers') || [];
    const digits = raw.replace(/[^0-9]/g, '');
    const looksLikePhone = digits.length >= 9 && digits.length >= raw.replace(/\s/g,'').length - 3;
    const normPhone = (p) => {
        let d = String(p || '').replace(/[^0-9]/g, '');
        if (d.startsWith('00964')) d = d.slice(5);
        else if (d.startsWith('964')) d = d.slice(3);
        if (d && !d.startsWith('0')) d = '0' + d;
        return d;
    };
    if (looksLikePhone) {
        const ph = normPhone(raw);
        const c = customers.find(x => x && normPhone(x.phone) === ph);
        return { name: c && c.name && c.name !== 'زبون هاتف' ? c.name : 'مكالمة واردة', phone: ph };
    }
    if (!raw) return { name: 'مكالمة واردة', phone: '' };
    const n = raw.toLowerCase();
    let matches = customers.filter(x => x && x.name && String(x.name).trim().toLowerCase() === n);
    if (matches.length === 0)
        matches = customers.filter(x => x && x.name &&
            (String(x.name).toLowerCase().includes(n) || n.includes(String(x.name).trim().toLowerCase())));
    const uniq = {};
    matches.forEach(m => { uniq[normPhone(m.phone)] = m; });
    const keys = Object.keys(uniq).filter(Boolean);
    return { name: raw, phone: keys.length === 1 ? keys[0] : '' };
}

// 🧹 أدوات منع تكرار إشعارات الواتساب (إشعار واحد لكل زبون + فترة هدوء بعد التعامل)
const CALL_COOLDOWN_MS = 30 * 60 * 1000;

function callPingKey(ord) {
    const ph = String((ord && (ord.phone || ord.customerPhone)) || '').replace(/[^0-9]/g, '');
    if (ph.length >= 9) return 'p' + ph.slice(-10);
    return 'n' + String((ord && ord.customerName) || '').trim().toLowerCase();
}

function getCallCooldowns() {
    try { return JSON.parse(localStorage.getItem('mim89_call_cd') || '{}') || {}; }
    catch (e) { return window.mim89CdMem || {}; }
}

function markCallHandled(key) {
    const m = getCallCooldowns();
    const now = Date.now();
    m[key] = now;
    Object.keys(m).forEach(k => { if (now - m[k] > 24 * 3600 * 1000) delete m[k]; });
    window.mim89CdMem = m;
    try { localStorage.setItem('mim89_call_cd', JSON.stringify(m)); } catch (e) {}
}

function isCallInCooldown(key) {
    const t = getCallCooldowns()[key];
    return !!t && (Date.now() - t) < CALL_COOLDOWN_MS;
}

function deleteCallPingDoc(docId) {
    if (!db || !docId || String(docId).startsWith('temp_')) return;
    window.mim89PingDeleting = window.mim89PingDeleting || new Set();
    if (window.mim89PingDeleting.has(docId)) return;
    window.mim89PingDeleting.add(docId);
    try { db.collection('orders').doc(docId).delete().catch(() => {}); } catch (e) {}
}

function listenForIncomingOrders() {
    const container = document.getElementById('liveOrdersContainer');
    try { ensureWaTemplateEditor(); } catch (e) {}

    const processOrdersList = (ordersList) => {
        let unhandledCount = 0;
        let newCount = 0;          // طلبات جديدة لم تُنقل للكاشير بعد (هي فقط تستدعي التنبيه)
        let html = '';
        let lastIncomingOrder = null;

        const seenPingKeys = {};
        ordersList.forEach(ord => {
            // 📞 مكالمة واردة من الماكرو: نحوّل العنوان لاسم + رقم (من قاعدة الزبائن)
            if (ord && ord.customerName === 'مكالمة واردة' && !ord._callResolved) {
                const who = resolveIncomingCaller(ord.phone);
                ord.customerName = who.name;
                ord.phone = who.phone || '-';
                ord._callResolved = true;
                ord._isPing = true;
                const pKey = callPingKey(ord);
                const pSt  = ord.status || '';
                const pDocId = String(ord.docId || '');
                // 🧹 تنظيف تلقائي: لا نعرض/نخزن إلا إشعار واحد لكل زبون
                //  - إشعار بدون اسم/رقم (فاضي)
                //  - إشعار انتقل للكاشير مسبقاً
                //  - إشعار مكرر لنفس الزبون (يبقى الأول فقط)
                //  - إشعار من زبون تعاملنا وياه قبل أقل من 30 دقيقة
                const emptyPing = (ord.customerName === 'مكالمة واردة' && ord.phone === '-');
                const handledBefore = (pSt && pSt !== 'جديد' && pSt !== 'new');
                if (emptyPing || handledBefore || seenPingKeys[pKey] || isCallInCooldown(pKey)) {
                    deleteCallPingDoc(pDocId);
                    return;
                }
                seenPingKeys[pKey] = true;
                (window.mim89PingDocs = window.mim89PingDocs || new Set()).add(pDocId);
            }
            const st = ord.status || '';
            const isUnhandled = !st || st === 'جديد' || st === 'new' ||
                st === 'مقبول وكاشير' || st === 'قيد التحضير' ||
                st === 'خرج للتوصيل';

            if (isUnhandled) {
                (window.mim89IncomingCache = window.mim89IncomingCache || {})[String(ord.docId || ord.id)] = ord;
                unhandledCount++;
                const orderKey = ord.docId || ord.id || ('temp_' + Math.random());
                knownOrderIds.add(orderKey);
                html += generateOrderCardHTML(ord, orderKey);
                if (!st || st === 'جديد' || st === 'new') {
                    newCount++;
                    lastIncomingOrder = ord;
                }
            }
        });

        if (container) {
            container.innerHTML = html ||
                '<p style="color:#555;text-align:center;padding:18px;font-size:0.82rem;">' +
                'لا توجد طلبات واردة حالياً</p>';
        }

        const badge       = document.getElementById('liveOrdersBadge');
        const alertBanner = document.getElementById('pendingOrdersAlertBanner');

        if (unhandledCount > 0) {
            if (badge) { badge.innerText = unhandledCount; badge.style.display = 'inline-block'; }
        } else if (badge) { badge.style.display = 'none'; }

        if (newCount > 0) {
            if (alertBanner && lastIncomingOrder) {
                const phone   = String(lastIncomingOrder.phone ||
                    lastIncomingOrder.customerPhone || '-');
                const name    = String(lastIncomingOrder.customerName || 'طلب جديد');
                const docId   = String(lastIncomingOrder.docId || lastIncomingOrder.id || '');
                const items   = Array.isArray(lastIncomingOrder.items)
                    ? lastIncomingOrder.items
                    : (Array.isArray(lastIncomingOrder.cart) ? lastIncomingOrder.cart : []);
                const encoded = encodeURIComponent(JSON.stringify(items));
                const area    = String(lastIncomingOrder.area || '').replace(/'/g, "\\'");
                const addr    = String(lastIncomingOrder.address || '').replace(/'/g, "\\'");
                // 🛠️ إصلاح: نقل orderType للكاشير
                const oType   = String(lastIncomingOrder.orderType || 'delivery');
                const dFee    = cleanPrice(lastIncomingOrder.deliveryFee || 0);
                const safeName = name.replace(/'/g, "\\'");

                alertBanner.innerHTML =
                    '<div style="display:flex;justify-content:space-between;' +
                    'align-items:center;padding:4px 10px;gap:8px;">' +
                    '<span>' + (items.length > 0 ? '🌐' : '📞') +
                    ' <strong>' + name + '</strong> (' + phone + ')' +
                    (items.length > 0 ? ' — ' + items.length + ' وجبات' : '') +
                    (mim89ArrivalText(lastIncomingOrder, docId)
                        ? ' <small style="opacity:.9;font-weight:bold;">— وصل: <span dir="ltr" style="unicode-bidi:isolate;">' + mim89ArrivalText(lastIncomingOrder, docId) + '</span></small>' : '') + '</span>' +
                    '<button class="gold-btn btn-sm" style="background:#333;color:#fff;font-size:0.75rem;white-space:nowrap;" ' +
                    'onclick="event.stopPropagation();stopContinuousAlert();">🔕 كتم</button>' +
                    '<button class="gold-btn btn-sm" ' +
                    'style="background:#000;color:#fff;font-size:0.75rem;white-space:nowrap;" ' +
                    'onclick="loadIncomingCallToPos(\'' + docId + '\',\'' +
                    (lastIncomingOrder.id||'') + '\',\'' + phone + '\',\'' +
                    safeName + '\',\'' + area + '\',\'' + addr + '\',\'' +
                    encoded + '\',\'' + oType + '\',' + dFee + ')">' +
                    '📥 نقل للكاشير</button></div>';
                alertBanner.style.display = 'block';
            }
            startContinuousAlert();
        } else {
            if (alertBanner) alertBanner.style.display = 'none';
            stopContinuousAlert();
        }
    };

    if (db) {
        db.collection("orders").onSnapshot(snapshot => {
            const list = [];
            snapshot.forEach(doc =>
                list.push(mim89Sanitize({ ...doc.data(), docId: doc.id, id: doc.data().id || doc.id }))
            );
            processOrdersList(list);
        }, () => processOrdersList(getData('sys_live_orders')));
    } else {
        setInterval(() => processOrdersList(getData('sys_live_orders')), 2000);
    }
}

// 🛠️ إصلاح كبير: نقل كل بيانات الطلب للكاشير بما فيها orderType وdeliveryFee
function loadIncomingCallToPos(docId, orderId, phone, name,
                                area, address, itemsEncodedStr,
                                orderType, deliveryFee) {
    // 🛡️ منع تكرار الفاتورة: لو هذا الطلب نُقل للكاشير أو صدرت له فاتورة قبل، نسأل أول
    try {
        const cached = (window.mim89IncomingCache || {})[String(docId)] || {};
        const cst = cached.status || '';
        const alreadyMoved = cst === 'مقبول وكاشير' || cst === 'قيد التحضير' || cst === 'خرج للتوصيل';
        const hasInvoice = (getData('sys_completed_orders') || [])
            .some(o => o.webOrderDocId && String(o.webOrderDocId) === String(docId));
        if ((alreadyMoved || hasInvoice) &&
            !confirm('⚠️ هذا الطلب نُقل للكاشير' + (hasInvoice ? ' وصدرت له فاتورة' : '') +
                     ' من قبل.\nإذا تنقله مرة ثانية راح تتكرر الفاتورة والطباعة.\n\nمتأكد تريد نقله مرة ثانية؟'))
            return;
    } catch (_) {}
    // الانتقال لتبويب البيع المباشر
    const btnDirect = document.querySelector(".pos-sidebar .toggle-btn");
    switchCashierTab('tabPosDirect', btnDirect);

    // تعبئة بيانات الزبون
    const custName  = document.getElementById('posCustName');
    const custPhone = document.getElementById('posCustPhone');
    if (custName)  custName.value  = name  || '';
    if (custPhone) custPhone.value = (phone && phone !== '-') ? phone : '';

    // 🛠️ تحديد نوع الطلب تلقائياً
    const oType = orderType || 'delivery';
    const typeMap = {
        'delivery': 'توصيل',
        'توصيل':   'توصيل',
        'takeaway': 'سفري',
        'سفري':    'سفري',
        'dine_in':  'صالة',
        'صالة':    'صالة'
    };
    const mappedType = typeMap[oType] || 'توصيل';

    // ضبط زر نوع الطلب
    document.querySelectorAll('#posOrderTypeGroup .toggle-btn').forEach(btn => {
        btn.classList.remove('active');
        const val = btn.getAttribute('data-value');
        if (
            (val === 'delivery' && mappedType === 'توصيل') ||
            (val === 'takeaway' && mappedType === 'سفري')  ||
            (val === 'dine_in'  && mappedType === 'صالة')
        ) {
            btn.classList.add('active');
            selectedPosOrderType = val;
        }
    });

    // إظهار/إخفاء حقول الدليفري
    const driverBox = document.getElementById('driverSelectBox');
    const areaBox   = document.getElementById('posAreaBox');
    if (driverBox) driverBox.style.display = (mappedType === 'توصيل') ? 'block' : 'none';
    if (areaBox)   areaBox.style.display   = (mappedType === 'توصيل') ? 'block' : 'none';

    // ضبط المنطقة
    if (area && mappedType === 'توصيل') {
        loadPosDeliveryAreas();
        const areaSel = document.getElementById('posAreaSelect');
        if (areaSel) {
            let found = false;
            for (let i = 0; i < areaSel.options.length; i++) {
                if (areaSel.options[i].value === area) {
                    areaSel.selectedIndex = i;
                    found = true;
                    break;
                }
            }
            if (!found) areaSel.value = '__other__';
        }
    }

    // تحميل الوجبات في السلة
    posCart = [];
    if (itemsEncodedStr && itemsEncodedStr !== '') {
        try {
            const decoded = JSON.parse(decodeURIComponent(itemsEncodedStr));
            if (Array.isArray(decoded)) {
                decoded.forEach(i => {
                    posCart.push({
                        id:        i.id || Date.now() + Math.random(),
                        name:      i.name,
                        price:     cleanPrice(i.price),
                        qty:       cleanPrice(i.qty) || 1,
                        itemNotes: i.customNotes
                            ? [i.customNotes] : (i.itemNotes || [])
                    });
                });
            }
        } catch (e) { console.error("خطأ تحميل الوجبات:", e); }
    }

    renderPosCart();

    if (posCart.length === 0 && itemsEncodedStr && itemsEncodedStr !== '') {
        alert("⚠️ تم نقل بيانات الزبون لكن لم تُقرأ الوجبات!\nأضفها يدوياً.");
    }

    // تحديث حالة الطلب بالسحابة
    const isPingDoc = !!(window.mim89PingDocs && window.mim89PingDocs.has(docId));
    // 🔗 نربط فاتورة الكاشير بطلب المينيو حتى الدلفري لما يسلّم يحدّث حالة الطلب للزبون
    window.mim89LinkedWebDocId = (!isPingDoc && docId && !String(docId).startsWith('temp_')) ? String(docId) : null;
    if (isPingDoc) {
        // إشعار واتساب/مكالمة: نحذفه من الواردة نهائياً ونسجّل الزبون بفترة هدوء
        markCallHandled(callPingKey({ phone: phone, customerName: name }));
        deleteCallPingDoc(docId);
    } else if (db && docId && !docId.startsWith('temp_')) {
        db.collection("orders").doc(docId)
            .update({ status: 'مقبول وكاشير' })
            .catch(() => {});
    }

    // حذف من الطلبات المحلية
    let liveOrders = getData('sys_live_orders') || [];
    liveOrders = liveOrders.filter(o =>
        String(o.docId || o.id) !== String(docId) &&
        String(o.id) !== String(orderId)
    );
    setData('sys_live_orders', liveOrders);

    if (phone && phone !== '-')
        saveCustomerRecord(name, phone, area, address);

    alert('✅ تم نقل طلب ' + name + ' للكاشير!');
}

// 🕒 وقت وصول الإشعار/الطلب: من الطلب نفسه إن وُجد، وإلا أول مرة شافه الكاشير
function mim89OrderArrivalMs(ord, key) {
    const num = v => { const n = Number(v); return isFinite(n) && n > 1e11 ? n : 0; };
    let ms = num(ord.createdTimestamp) || num(ord.createdAt) || num(ord.timestampMs) || num(ord.timestamp);
    if (!ms && ord.serverReceivedAt && typeof ord.serverReceivedAt === 'object') {
        const sec = ord.serverReceivedAt.seconds || ord.serverReceivedAt._seconds;
        if (sec) ms = sec * 1000;
    }
    if (ms) return ms;
    try {
        const k = String(key || ord.docId || ord.id || '');
        if (!k) return 0;
        const m = JSON.parse(localStorage.getItem('mim89_ping_seen') || '{}') || {};
        const now = Date.now();
        if (!m[k]) m[k] = now;
        Object.keys(m).forEach(x => { if (now - m[x] > 3 * 86400000) delete m[x]; });
        localStorage.setItem('mim89_ping_seen', JSON.stringify(m));
        return m[k];
    } catch (_) { return 0; }
}
function mim89ArrivalText(ord, key) {
    const ms = mim89OrderArrivalMs(ord, key);
    if (!ms) return '';
    const d = new Date(ms), p2 = n => String(n).padStart(2, '0');
    let h = d.getHours(); const ap = h >= 12 ? 'م' : 'ص'; h = h % 12 || 12;
    // صيغة ثابتة لا تعتمد على لغة الجهاز: 2026/12/15  9:41 م
    return d.getFullYear() + '/' + p2(d.getMonth() + 1) + '/' + p2(d.getDate()) + '  ' + h + ':' + p2(d.getMinutes()) + ' ' + ap;
}

function generateOrderCardHTML(ord, docId) {
    const itemsList = Array.isArray(ord.items) ? ord.items
        : (Array.isArray(ord.cart) ? ord.cart : []);
    const total     = cleanPrice(ord.totalAmount || 0).toLocaleString('ar-IQ');
    const rawPhone  = String(ord.phone || ord.customerPhone || '-');
    const rawName   = String(ord.customerName || 'طلب جديد');
    const oType     = String(ord.orderType || 'delivery');
    const area      = String(ord.area    || '').replace(/'/g, "\\'");
    const addr      = String(ord.address || '').replace(/'/g, "\\'");
    const dFee      = cleanPrice(ord.deliveryFee || 0);
    const encoded   = encodeURIComponent(JSON.stringify(itemsList));
    const safeName  = rawName.replace(/'/g, "\\'");
    const safeDocId = String(docId || '');
    const safeOrdId = String(ord.id || docId || '');

    const isWebOrder = itemsList.length > 0;
    const srcBadge   = isWebOrder
        ? '<span style="background:#10b981;color:#fff;font-size:0.7rem;font-weight:bold;' +
          'padding:2px 8px;border-radius:4px;display:inline-block;margin-bottom:4px;">' +
          '🌐 مينيو إلكتروني</span>'
        : '<span style="background:#f59e0b;color:#000;font-size:0.7rem;font-weight:bold;' +
          'padding:2px 8px;border-radius:4px;display:inline-block;margin-bottom:4px;">' +
          '📞 مكالمة هاتفية</span>';

    const statusMap = {
        'جديد':           { t:'🆕 جديد',        c:'#f59e0b' },
        'مقبول وكاشير':  { t:'📥 بالكاشير',     c:'#38bdf8' },
        'قيد التحضير':   { t:'🍳 بالتحضير',     c:'#f59e0b' },
        'خرج للتوصيل':   { t:'🛵 بالطريق',      c:'#38bdf8' }
    };
    const stInfo = statusMap[ord.status||''] || { t: ord.status||'جديد', c:'#888' };
    const isMoved = !!ord.status && ord.status !== 'جديد' && ord.status !== 'new';

    return '<div id="order_card_' + safeDocId + '" ' +
        'style="background:#111116;border:1px solid ' +
        (isWebOrder ? '#10b981' : '#f59e0b') +
        ';padding:10px;margin-bottom:8px;border-radius:9px;">' +
        srcBadge +
        '<span style="background:' + stInfo.c + '22;border:1px solid ' + stInfo.c +
        ';color:' + stInfo.c + ';font-size:0.7rem;font-weight:900;padding:2px 8px;' +
        'border-radius:5px;margin-right:5px;">' + stInfo.t + '</span>' +
        '<div style="margin-top:5px;">' +
        '<strong style="color:#fbbf24;font-size:0.85rem;">👤 ' + rawName +
        ' (' + rawPhone + ')</strong>' +
        (mim89ArrivalText(ord, docId)
            ? '<div style="font-size:0.82rem;color:#fbbf24;font-weight:bold;margin-top:2px;">وصل الإشعار: <span dir="ltr" style="unicode-bidi:isolate;">' + mim89ArrivalText(ord, docId) + '</span></div>' : '') +
        (area ? '<div style="font-size:0.78rem;color:#bbb;">📍 ' + area + '</div>' : '') +
        '</div>' +
        '<ul style="padding-right:14px;font-size:0.8rem;color:#fff;margin:6px 0;">' +
        (itemsList.length > 0
            ? itemsList.map(i =>
                '<li>' + i.name + ' × ' + (i.qty||1) +
                (i.customNotes ? ' <small style="color:#fbbf24;">(' + i.customNotes + ')</small>' : '') +
                '</li>'
              ).join('')
            : '<li style="color:#666;">(مكالمة — أضف الوجبات يدوياً)</li>') +
        '</ul>' +
        '<div style="display:flex;justify-content:space-between;align-items:center;' +
        'margin-bottom:8px;">' +
        '<strong style="color:#fbbf24;">' + total + ' د.ع</strong>' +
        '</div>' +
        '<div style="display:flex;gap:5px;margin-bottom:6px;">' +
        '<button class="gold-btn btn-sm" ' +
        'style="flex:1;' + (isMoved ? 'background:#2a2a33;color:#9ca3af;border:1px dashed #555;' : 'background:#10b981;color:#fff;border:none;') + '" ' +
        'onclick="loadIncomingCallToPos(\'' + safeDocId + '\',\'' + safeOrdId +
        '\',\'' + rawPhone + '\',\'' + safeName + '\',\'' + area + '\',\'' +
        addr + '\',\'' + encoded + '\',\'' + oType + '\',' + dFee + ')">' +
        (isMoved ? '✅ منقول (نقل مرة ثانية؟)' : '📥 نقل للكاشير') + '</button>' +
        '<button class="gold-btn btn-sm" ' +
        'style="flex:1;background:#ef4444;color:#fff;border:none;" ' +
        'onclick="cancelIncomingOrder(\'' + safeDocId + '\',\'' + safeOrdId + '\')">' +
        '❌ إلغاء</button>' +
        '</div>' +
        '<div style="border-top:1px dashed #222;padding-top:6px;">' +
        '<div style="font-size:0.68rem;color:#666;margin-bottom:4px;">📲 تحديث الحالة:</div>' +
        '<div style="display:flex;gap:4px;">' +
        '<button class="gold-btn btn-sm" ' +
        'style="flex:1;background:#f59e0b;color:#000;border:none;font-size:0.66rem;" ' +
        'onclick="markOrderPreparing(\'' + safeDocId + '\',\'' + safeOrdId + '\')">🍳 تحضير</button>' +
        '<button class="gold-btn btn-sm" ' +
        'style="flex:1;background:#38bdf8;color:#000;border:none;font-size:0.66rem;" ' +
        'onclick="markOrderOut(\'' + safeDocId + '\',\'' + safeOrdId + '\')">🛵 خرج</button>' +
        '</div>' +
        '<div style="font-size:0.64rem;color:#666;margin-top:4px;">✅ التسليم يتم من صفحة الدلفري</div>' +
        '</div></div>';
}

function updateOrderStatus(docId, orderId, newStatus, prepMinutes) {
    if (!db) { alert("⚠️ لا يوجد اتصال."); return; }
    const payload = {
        status:          newStatus,
        statusUpdatedAt: Date.now(),
        statusBy:        activeCashierUser ? activeCashierUser.name : 'الكاشير'
    };
    if (prepMinutes) {
        payload.prepMinutes = cleanPrice(prepMinutes);
        payload.readyAt     = Date.now() + (cleanPrice(prepMinutes) * 60000);
    }
    db.collection("orders").doc(String(docId)).set(payload, { merge: true })
        .then(() => listenForIncomingOrders())
        .catch(err => alert('⚠️ تعذّر: ' + (err.message || err)));
}

/* ==========================================
   💬 رسائل واتساب للزبون عند التحضير / الخروج
   (تفتح واتساب برسالة جاهزة من رقم المطعم، والكاشير يضغط إرسال)
   ========================================== */
const WA_DEFAULT_TEMPLATES = {
    prep: 'أهلاً {name} 🌹\nطلبك رقم {order} صار قيد التحضير ⏱\nالمدة المتوقعة: {minutes} دقيقة.\nشكراً لاختيارك MIM89 🍔',
    out:  'أهلاً {name} 🛵\nطلبك رقم {order} خرج للتوصيل، يرجى أن تكونوا مستعدين لاستلامه.\nشكراً لاختيارك MIM89 🍔'
};

function getWaTemplates() {
    const t = getData('sys_wa_templates');
    return {
        prep: (t && t.prep) ? t.prep : WA_DEFAULT_TEMPLATES.prep,
        out:  (t && t.out)  ? t.out  : WA_DEFAULT_TEMPLATES.out
    };
}

function normalizeWaPhone(p) {
    let d = String(p || '').replace(/[^0-9]/g, '');
    if (!d) return '';
    if (d.startsWith('00')) d = d.slice(2);
    if (d.startsWith('964')) return d;
    if (d.startsWith('0')) return '964' + d.slice(1);
    return '964' + d;
}

function openWaStatusMessage(kind, docId, minutes) {
    try {
        const ord = (window.mim89IncomingCache || {})[docId];
        if (!ord) return;
        const phone = normalizeWaPhone(ord.phone || ord.customerPhone);
        if (phone.length < 11) {
            alert('⚠️ ما كدرت أرسل واتساب: ماكو رقم هاتف صحيح لهذا الزبون.');
            return;
        }
        let msg = getWaTemplates()[kind] || '';
        const nm = (ord.customerName && ord.customerName !== 'مكالمة واردة') ? ord.customerName : '';
        const ordRef = String(ord.orderId || ord.orderNum || '');
        if (!ordRef) msg = msg.replace(/\s*رقم\s*\{order\}/g, '').replace(/\{order\}/g, '');
        msg = msg.replace(/\{name\}/g, nm || 'عزيزي الزبون')
                 .replace(/\{minutes\}/g, String(minutes || ''))
                 .replace(/\{order\}/g, String(ord.orderId || ord.orderNum || ''))
                 .replace(/\{total\}/g, cleanPrice(ord.totalAmount || 0).toLocaleString('ar-IQ'));
        msg = msg.replace(/[ \t]+\n/g, '\n').replace(/  +/g, ' ').trim();
        window.open('https://wa.me/' + phone + '?text=' + encodeURIComponent(msg), '_blank');
    } catch (e) { console.warn('wa message error', e); }
}

function markOrderPreparing(docId, orderId) {
    const m = prompt("كم دقيقة للتجهيز؟", "20");
    if (m === null) return;
    const mins = cleanPrice(m) || 20;
    openWaStatusMessage('prep', docId, mins);   // قبل أي await حتى ما يحجبه المتصفح
    updateOrderStatus(docId, orderId, 'قيد التحضير', mins);
}

function markOrderOut(docId, orderId) {
    openWaStatusMessage('out', docId, '');
    updateOrderStatus(docId, orderId, 'خرج للتوصيل');
}

// ⚙️ فقرة تعديل نص الرسائل (فوق قائمة الواردة)
function ensureWaTemplateEditor() {
    const container = document.getElementById('liveOrdersContainer');
    if (!container || !container.parentNode || document.getElementById('waTplBox')) return;
    const t = getWaTemplates();
    const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const box = document.createElement('details');
    box.id = 'waTplBox';
    box.style.cssText = 'background:#111116;border:1px solid #25d366;border-radius:9px;padding:8px 10px;margin-bottom:8px;';
    box.innerHTML =
        '<summary style="cursor:pointer;color:#25d366;font-weight:900;font-size:0.82rem;">💬 نص رسائل الواتساب للزبون (اضغط للتعديل)</summary>' +
        '<div style="font-size:0.7rem;color:#999;margin:6px 0;">يمكنك استخدام: {name} اسم الزبون — {minutes} مدة التحضير — {order} رقم الطلب — {total} المبلغ</div>' +
        '<label style="font-size:0.75rem;color:#fbbf24;">🍳 رسالة التحضير:</label>' +
        '<textarea id="waTplPrep" rows="4" style="width:100%;background:#0d0d11;color:#fff;border:1px solid #333;border-radius:6px;padding:6px;margin-bottom:6px;">' + esc(t.prep) + '</textarea>' +
        '<label style="font-size:0.75rem;color:#38bdf8;">🛵 رسالة الخروج للتوصيل:</label>' +
        '<textarea id="waTplOut" rows="4" style="width:100%;background:#0d0d11;color:#fff;border:1px solid #333;border-radius:6px;padding:6px;margin-bottom:6px;">' + esc(t.out) + '</textarea>' +
        '<div style="display:flex;gap:6px;">' +
        '<button class="gold-btn btn-sm" style="flex:1;" onclick="saveWaTemplates()">💾 حفظ النص</button>' +
        '<button class="gold-btn btn-sm" style="flex:1;background:#444;color:#fff;" onclick="resetWaTemplates()">↩️ الافتراضي</button>' +
        '</div>';
    container.parentNode.insertBefore(box, container);
}

function saveWaTemplates() {
    const prep = (document.getElementById('waTplPrep') || {}).value || '';
    const out  = (document.getElementById('waTplOut')  || {}).value || '';
    setData('sys_wa_templates', { prep: prep.trim(), out: out.trim() });
    alert('✅ تم حفظ نص الرسائل.');
}

function resetWaTemplates() {
    if (!confirm('الرجوع للنص الافتراضي؟')) return;
    setData('sys_wa_templates', { prep: WA_DEFAULT_TEMPLATES.prep, out: WA_DEFAULT_TEMPLATES.out });
    const p = document.getElementById('waTplPrep'), o = document.getElementById('waTplOut');
    if (p) p.value = WA_DEFAULT_TEMPLATES.prep;
    if (o) o.value = WA_DEFAULT_TEMPLATES.out;
}

function cancelIncomingOrder(docId, orderId) {
    if (!confirm("حذف هذا الطلب؟")) return;
    try {
        // إذا إشعار واتساب: نسجّل فترة هدوء حتى ما يرجع نفس الزبون بكل رسالة
        if (window.mim89PingDocs && window.mim89PingDocs.has(docId)) {
            const card = document.getElementById('order_card_' + docId);
            const txt = card ? card.textContent : '';
            const m = txt.match(/👤\s*(.+?)\s*\(([^)]*)\)/);
            if (m) markCallHandled(callPingKey({ phone: m[2], customerName: m[1] }));
        }
    } catch (e) {}
    if (db) db.collection("orders").doc(docId).delete().catch(() => {});
    let orders = getData('sys_live_orders');
    orders = orders.filter(o =>
        String(o.id) !== String(orderId) && String(o.docId) !== String(docId)
    );
    setData('sys_live_orders', orders);
    listenForIncomingOrders();
}

/* ==========================================
   👥 دليل الزبائن CRM
   ========================================== */
// 🆕 حفظ سريع لاسم المتصل مباشرة من واجهة الكاشير - يُستخدم لما حد يخابر
// (سواء انطلب طلب أو لا) عشان يُحفظ اسمه بدليل الزبائن، وبالمرة الجاية لما
// يخابر بنفس الرقم يطلع اسمه تلقائياً بحقل الزبون (عبر lookupCustomerByPhone).
function quickSaveCallerAsCustomer() {
    const phoneEl = document.getElementById('posCustPhone');
    const nameEl  = document.getElementById('posCustName');
    const phone   = phoneEl ? phoneEl.value.trim() : '';
    let   name    = nameEl ? nameEl.value.trim() : '';

    const cleanPhone = phone.replace(/[^0-9]/g, '');
    if (cleanPhone.length < 7) {
        alert('⚠️ أدخل رقم هاتف صحيح أولاً.');
        return;
    }

    if (!name) {
        name = (prompt('👤 اسم الزبون:') || '').trim();
        if (!name) return;
        if (nameEl) nameEl.value = name;
    }

    const areaSel = document.getElementById('posAreaSelect');
    const area    = areaSel ? areaSel.value : '';

    saveCustomerRecord(name, cleanPhone, area, '');

    const hint = document.getElementById('custLookupHint');
    if (hint) {
        hint.innerHTML = '<span style="color:#10b981;">✅ تم حفظ: ' + name + '</span>';
    }
}

function saveCustomerRecord(name, phone, area, address) {
    if (!phone || phone === '-' || phone === 'بدون رقم') return;
    const cleanPhone = String(phone).replace(/[^0-9]/g, '');
    if (cleanPhone.length < 5) return;

    let customers    = getData('sys_customers') || [];
    let existingIdx  = customers.findIndex(c =>
        c && c.phone && String(c.phone).replace(/[^0-9]/g,'') === cleanPhone
    );

    const cData = {
        id:            existingIdx !== -1 ? customers[existingIdx].id : 'CUST_' + Date.now(),
        name:          (name && name !== 'زبون مباشر') ? name
                     : (existingIdx !== -1 ? customers[existingIdx].name : 'زبون هاتف'),
        phone:         cleanPhone,
        area:          area    || (existingIdx !== -1 ? customers[existingIdx].area    : ''),
        address:       address || (existingIdx !== -1 ? customers[existingIdx].address : ''),
        lastOrderDate: getTodayString(),
        updatedAt:     Date.now()
    };

    if (existingIdx !== -1) customers[existingIdx] = { ...customers[existingIdx], ...cData };
    else customers.unshift(cData);

    setData('sys_customers', customers);

    if (db) {
        db.collection("customers").doc(cleanPhone)
            .set(cData, { merge: true })
            .catch(() => {});
    }
}

function autoSearchCustomerByPhone(phoneInput) {
    const cleanPhone = String(phoneInput || '').replace(/[^0-9]/g, '');
    const resultsBox = document.getElementById('phoneSearchResults');
    if (!resultsBox) return;

    if (cleanPhone.length < 3) { resultsBox.style.display = 'none'; return; }

    const customers = getData('sys_customers') || [];
    const completed = getData('sys_completed_orders') || [];
    let   matches   = customers.filter(c => c.phone.includes(cleanPhone));

    if (matches.length === 0) {
        completed.forEach(o => {
            if (o.phone && String(o.phone).includes(cleanPhone)) {
                if (!matches.some(m => m.phone === o.phone)) {
                    matches.push({
                        name:    o.customerName || 'زبون سابق',
                        phone:   o.phone,
                        area:    o.area    || '',
                        address: o.address || ''
                    });
                }
            }
        });
    }

    if (matches.length === 0) {
        resultsBox.innerHTML =
            '<div style="padding:8px;color:#888;font-size:0.8rem;text-align:center;">' +
            '🆕 زبون جديد</div>';
        resultsBox.style.display = 'block';
        return;
    }

    resultsBox.innerHTML = matches.slice(0, 4).map(cust =>
        '<div onclick="fillCustomerData(\'' +
        (cust.name||'').replace(/'/g,"\\'") + '\',\'' + cust.phone + '\',\'' +
        (cust.area||'').replace(/'/g,"\\'") + '\',\'' +
        (cust.address||'').replace(/'/g,"\\'") + '\')" ' +
        'style="padding:8px 12px;background:#111116;border-bottom:1px solid #1e1e28;' +
        'cursor:pointer;border-radius:6px;margin-bottom:3px;">' +
        '<strong style="color:#fbbf24;font-size:0.84rem;">👤 ' + cust.name + '</strong>' +
        '<small style="color:#888;"> (' + cust.phone + ')</small><br>' +
        '<span style="font-size:0.74rem;color:#ccc;">📍 ' +
        (cust.area || 'بدون منطقة') + '</span>' +
        '</div>'
    ).join('');
    resultsBox.style.display = 'block';
}

function fillCustomerData(name, phone, area, address) {
    const nameEl  = document.getElementById('posCustName');
    const phoneEl = document.getElementById('posCustPhone');
    if (nameEl)  nameEl.value  = name  || '';
    if (phoneEl) phoneEl.value = phone || '';

    if (area) {
        const areaSel = document.getElementById('posAreaSelect');
        if (areaSel) {
            for (let i = 0; i < areaSel.options.length; i++) {
                if (areaSel.options[i].value === area) {
                    areaSel.selectedIndex = i; break;
                }
            }
        }
    }

    const resultsBox = document.getElementById('phoneSearchResults');
    if (resultsBox) resultsBox.style.display = 'none';
    renderPosCart();
}

// 🆕 إضافة زبون يدوياً من لوحة الأدمن (نفس فكرة الحفظ السريع بالكاشير)
function addCustomerManually() {
    const name  = (document.getElementById('manualCustName')?.value  || '').trim();
    const phone = (document.getElementById('manualCustPhone')?.value || '').trim();
    const area  = (document.getElementById('manualCustArea')?.value  || '').trim();

    const cleanPhone = phone.replace(/[^0-9]/g, '');
    if (!name)                     return alert('⚠️ أدخل اسم الزبون.');
    if (cleanPhone.length < 7)     return alert('⚠️ أدخل رقم هاتف صحيح.');

    saveCustomerRecord(name, cleanPhone, area, '');

    ['manualCustName','manualCustPhone','manualCustArea'].forEach(id => {
        const el = document.getElementById(id); if (el) el.value = '';
    });
    renderAdminCustomers();
    alert('✅ تم حفظ الزبون: ' + name);
}

function renderAdminCustomers() {
    const tbody    = document.getElementById('adminCustomersTableBody');
    if (!tbody) return;
    const customers = getData('sys_customers') || [];
    const searchVal = document.getElementById('adminCustomerSearchInput')?.value.toLowerCase() || '';
    const filtered  = customers.filter(c =>
        (c.name  && c.name.toLowerCase().includes(searchVal))  ||
        (c.phone && c.phone.includes(searchVal)) ||
        (c.area  && c.area.toLowerCase().includes(searchVal))
    );

    if (filtered.length === 0) {
        tbody.innerHTML =
            '<tr><td colspan="6" style="text-align:center;color:#666;padding:14px;">' +
            'لا يوجد زبائن</td></tr>';
        return;
    }

    tbody.innerHTML = filtered.map((c, idx) =>
        '<tr>' +
        '<td>' + (idx+1) + '</td>' +
        '<td><strong>👤 ' + c.name + '</strong></td>' +
        '<td><strong style="color:#fbbf24;">' + c.phone + '</strong></td>' +
        '<td>' + (c.area    || '-') + '</td>' +
        '<td>' + (c.address || '-') + '</td>' +
        '<td><button class="gold-btn btn-danger btn-sm" ' +
        'onclick="deleteCustomerRecord(\'' + c.id + '\')">حذف</button></td>' +
        '</tr>'
    ).join('');
}

function deleteCustomerRecord(id) {
    if (!confirm("حذف هذا الزبون؟")) return;
    let customers   = getData('sys_customers') || [];
    const target    = customers.find(c => c.id === id);
    customers       = customers.filter(c => c.id !== id);
    setData('sys_customers', customers);
    if (target && db)
        db.collection("customers").doc(target.phone).delete().catch(() => {});
    renderAdminCustomers();
}

/* ==========================================
   🗂️ إدارة الأقسام
   ========================================== */
// 🛠️ إصلاح جذري مهم جداً: هذا كان سبب "الأقسام ترجع لحالة قديمة" رغم
// إنها تصير بكل الأجهزة دفعة وحدة! السبب: الأقسام تُخزَّن كمستند واحد
// (مصفوفة كاملة) بالسحابة، والدوال تحت كانت تقرأ من الكاش المحلي
// (localStorage) اللي ممكن يكون قديم شوي (لو انسوّى تعديل من جهاز ثاني
// أو جلسة سابقة ما وصلت لحظياً)، تعدّل عليه شغلة وحدة بس، وتكتب **كامل
// المصفوفة القديمة** فوق السحابة - فتلغي أي تعديلات ثانية صارت بالفعل!
// الحل: نجيب أحدث نسخة من السحابة مباشرة (تجاوز الكاش) قبل أي تعديل.
async function fetchFreshCategoriesFromCloud() {
    if (!db) return getData('sys_categories') || [];
    try {
        const doc = await db.collection("system_store").doc("sys_categories")
            .get({ source: 'server' });
        if (doc.exists) {
            const cats = JSON.parse(doc.data().content);
            if (Array.isArray(cats)) return cats;
        }
    } catch (e) {
        console.warn('تعذّر جلب أحدث نسخة من الأقسام، استخدام النسخة المحلية:', e);
    }
    return getData('sys_categories') || [];
}

async function saveCategoriesToCloud(categories) {
    localStorage.setItem('sys_categories', JSON.stringify(categories));
    if (typeof renderAdminCategories        === 'function') renderAdminCategories();
    if (typeof renderCategoriesManagementList === 'function') renderCategoriesManagementList();
    if (typeof renderPosCategoriesBar       === 'function') renderPosCategoriesBar();
    refreshActiveUI();

    if (!db) return { ok: false, error: 'لا اتصال' };

    try {
        await db.collection("system_store").doc("sys_categories")
            .set({ content: JSON.stringify(categories), updatedAt: Date.now() });
        return { ok: true };
    } catch (e) {
        showCloudErrorBanner(translateFirestoreError(e, 'system_store/sys_categories'));
        return { ok: false, error: e.message || String(e) };
    }
}

async function addNewMenuCategory() {
    const input = document.getElementById('newCategoryNameInput');
    const name  = input ? input.value.trim() : '';
    if (!name) return alert("⚠️ أدخل اسم القسم!");

    let categories = await fetchFreshCategoriesFromCloud();
    if (categories.some(c => String(c.name).trim() === name))
        return alert("⚠️ يوجد قسم بنفس الاسم!");

    // 🆕 قسم خاص بالكاشير فقط - إذا فعّلت التشيك بوكس، القسم ينحفظ
    // مُستبعد من المينيو الإلكتروني من أول لحظة، بدون داعي تروح بعدها
    // تخفيه يدوياً من جدول الأقسام
    const hideChk = document.getElementById('newCategoryHiddenFromMenu');
    const hidden  = !!(hideChk && hideChk.checked);

    const newId = categories.length > 0
        ? Math.max(...categories.map(c => cleanPrice(c.id))) + 1 : 1;
    categories.push({ id: newId, name, hiddenFromPublicMenu: hidden });

    const res = await saveCategoriesToCloud(categories);
    if (input) input.value = '';
    if (hideChk) hideChk.checked = false;
    alert(res.ok
        ? "✅ تم إضافة القسم على السحابة."
        : "⚠️ حُفظ محلياً فقط! " + (res.error || ''));
}

async function addNewMenuCategoryFromAdminTab() {
    await addNewMenuCategory();
    renderCategoriesManagementList();
}

async function renameMenuCategory(catId) {
    let categories = await fetchFreshCategoriesFromCloud();
    const cat = categories.find(c => cleanPrice(c.id) === cleanPrice(catId));
    if (!cat) return;
    const newName = prompt("الاسم الجديد:", cat.name);
    if (!newName || !newName.trim()) return;
    cat.name = newName.trim();
    const res = await saveCategoriesToCloud(categories);
    alert(res.ok ? "✅ تم التعديل." : "⚠️ حُفظ محلياً فقط!");
}

function deleteMenuCategory(catId) {
    const items   = getData('sys_items') || [];
    const hasItems = items.some(i => getItemCategory(i) === cleanPrice(catId));
    if (hasItems)
        return alert("⚠️ لا يمكن حذف قسم مرتبط بأصناف!");

    if (confirm("حذف هذا القسم؟")) {
        fetchFreshCategoriesFromCloud().then(categories => {
            categories = categories.filter(c => cleanPrice(c.id) !== cleanPrice(catId));
            saveCategoriesToCloud(categories).then(res => {
                alert(res.ok ? "✅ تم الحذف." : "⚠️ حُفظ محلياً فقط!");
            });
        });
    }
}

async function toggleCategoryPublicVisibility(catId) {
    let categories = await fetchFreshCategoriesFromCloud();
    const cat = categories.find(c => cleanPrice(c.id) === cleanPrice(catId));
    if (!cat) return;
    cat.hiddenFromPublicMenu = !cat.hiddenFromPublicMenu;
    const res = await saveCategoriesToCloud(categories);
    if (!res.ok) alert("⚠️ حُفظ محلياً فقط! " + (res.error || ''));
    renderCategoriesManagementList();
}

function renderCategoriesManagementList() {
    const tbody = document.getElementById('categoriesManagementTable');
    if (!tbody) return;
    const categories = getData('sys_categories') || [];
    const items      = getData('sys_items')      || [];

    if (categories.length === 0) {
        tbody.innerHTML =
            '<tr><td colspan="5" style="text-align:center;color:#666;padding:14px;">' +
            'لا توجد أقسام</td></tr>';
        return;
    }

    tbody.innerHTML = categories.map((cat, idx) => {
        const count  = items.filter(i => getItemCategory(i) === cleanPrice(cat.id)).length;
        const hidden = !!cat.hiddenFromPublicMenu;
        return '<tr>' +
            '<td>' + (idx+1) + '</td>' +
            '<td><strong>' + cat.name + '</strong></td>' +
            '<td><span style="color:#888;font-size:0.8rem;">' + count + ' صنف</span></td>' +
            '<td>' +
            '<button class="gold-btn btn-sm" ' +
            'onclick="toggleCategoryPublicVisibility(\'' + cat.id + '\')" ' +
            'style="padding:4px 8px;font-size:0.72rem;' +
            (hidden
                ? 'background:#3d0d0d;color:#ef4444;border:1px solid #ef4444;'
                : 'background:#0d1a14;color:#10b981;border:1px solid #10b981;') + '">' +
            (hidden ? '🚫 كاشير فقط' : '🌐 بالمينيو') +
            '</button>' +
            '</td>' +
            '<td>' +
            '<button class="gold-btn btn-sm" ' +
            'onclick="renameMenuCategory(\'' + cat.id + '\')" ' +
            'style="padding:4px 8px;font-size:0.74rem;">✏️ تعديل</button> ' +
            '<button class="gold-btn btn-danger btn-sm" ' +
            'onclick="deleteMenuCategory(\'' + cat.id + '\')" ' +
            'style="padding:4px 8px;font-size:0.74rem;">حذف</button>' +
            '</td></tr>';
    }).join('');
}

/* ==========================================
   🍔 إدارة الأصناف (الأدمن)
   ========================================== */
function renderAdminCategories() {
    const selectEl = document.getElementById('itemCategory');
    if (!selectEl) return;
    const categories = getData('sys_categories') || [];
    selectEl.innerHTML = categories.map(c =>
        '<option value="' + c.id + '">' + c.name + '</option>'
    ).join('');
}

/* 🔎 فلتر سريع للأصناف بالأدمن: بحث + أزرار الأقسام (+ تعديل سعر القسم دفعة وحدة) */
window.adminItemsCat = window.adminItemsCat || 'all';
window.adminItemsQ   = window.adminItemsQ   || '';
function adminItemsSetCat(c) { window.adminItemsCat = String(c); renderAdminItems(); }
function adminItemsSetQ(v)   { window.adminItemsQ = String(v || ''); renderAdminItems(true); }
function adminItemsBulkPrice() {
    const cat = window.adminItemsCat;
    if (cat === 'all') return alert('اختر قسماً أولاً.');
    const v = prompt('اكتب المبلغ اللي يُضاف على كل أصناف هذا القسم (مثال: 500)\nولإنقاص السعر اكتب رقماً سالباً (مثال: -250):', '0');
    if (v === null) return;
    const d = parseInt(String(v).replace(/[^\d-]/g, ''), 10);
    if (!d) return alert('المبلغ غير صحيح.');
    const list = (getData('sys_items') || []).filter(i => String(getItemCategory(i)) === String(cat));
    if (!list.length) return;
    if (!confirm('سيتغير سعر ' + list.length + ' صنف بمقدار ' + d.toLocaleString('en-US') + ' د.ع. تأكيد؟')) return;
    list.forEach(i => { const np = Math.max(0, cleanPrice(i.price) + d); updateItemInline(i.id, 'price', np); });
    renderAdminItems();
}
function adminItemsFilterBar(items, categories) {
    const table = document.getElementById('adminItemsTable');
    if (!table) return;
    const host = table.closest('.card'); if (!host) return;
    let bar = document.getElementById('adminItemsFilter');
    if (!bar) {
        bar = document.createElement('div'); bar.id = 'adminItemsFilter';
        const wrap = table.closest('div[style*="overflow-x"]') || table.parentElement;
        wrap.parentElement.insertBefore(bar, wrap);
    }
    const cnt = {}; items.forEach(i => { const k = String(getItemCategory(i)); cnt[k] = (cnt[k] || 0) + 1; });
    const chip = (id, label, n) => '<button type="button" onclick="adminItemsSetCat(\'' + id + '\')" style="flex:none;border:1px solid ' +
        (String(window.adminItemsCat) === String(id) ? '#fbbf24;background:#fbbf24;color:#000' : '#2a2a38;background:#14141b;color:#ddd') +
        ';border-radius:999px;padding:6px 12px;font-family:inherit;font-weight:800;font-size:.78rem;cursor:pointer;">' + label + ' <span style="opacity:.7">' + n + '</span></button>';
    const q = document.getElementById('adminItemsQ');
    const keep = q && document.activeElement === q;
    bar.innerHTML =
        '<input id="adminItemsQ" type="search" placeholder="🔎 ابحث عن صنف..." value="' + String(window.adminItemsQ).replace(/"/g, '&quot;').replace(/</g, '&lt;') + '" oninput="adminItemsSetQ(this.value)" ' +
        'style="width:100%;box-sizing:border-box;background:#0d0d11;border:1px solid #2a2a38;border-radius:10px;color:#fff;padding:9px 12px;font-family:inherit;margin-bottom:8px;">' +
        '<div style="display:flex;gap:6px;overflow-x:auto;padding-bottom:6px;">' + chip('all', 'الكل', items.length) +
        categories.map(c => chip(c.id, String(c.name).replace(/</g, '&lt;'), cnt[String(cleanPrice(c.id))] || 0)).join('') + '</div>' +
        (window.adminItemsCat !== 'all' ? '<button type="button" onclick="adminItemsBulkPrice()" style="margin:4px 0 8px;background:#1d1d27;color:#fbbf24;border:1px dashed #fbbf24;border-radius:10px;padding:7px 12px;font-family:inherit;font-weight:800;font-size:.76rem;cursor:pointer;">⚡ تعديل سعر القسم كله دفعة وحدة</button>' : '');
    if (keep) { const n = document.getElementById('adminItemsQ'); if (n) { n.focus(); try { n.setSelectionRange(n.value.length, n.value.length); } catch (_) {} } }
}

function renderAdminItems(keepBar) {
    const allItems   = getData('sys_items')      || [];
    const categories = getData('sys_categories') || [];
    const tbody      = document.getElementById('adminItemsTable');
    if (!tbody) return;
    if (keepBar !== true) adminItemsFilterBar(allItems, categories);
    const qn = String(window.adminItemsQ || '').trim().toLowerCase();
    const items = allItems.filter(i =>
        (window.adminItemsCat === 'all' || String(getItemCategory(i)) === String(window.adminItemsCat)) &&
        (!qn || String(i.name || '').toLowerCase().includes(qn)));

    if (items.length === 0) {
        tbody.innerHTML =
            '<tr><td colspan="5" style="text-align:center;color:#666;padding:16px;">' +
            'لا توجد أصناف</td></tr>';
        return;
    }

    tbody.innerHTML = items.map(item => {
        const cat = categories.find(c => cleanPrice(c.id) === getItemCategory(item));
        return '<tr style="' + (item.isPaused ? 'opacity:0.5;' : '') + '">' +
            '<td style="text-align:center;position:relative;">' +
            (item.isPaused
                ? '<div style="position:absolute;top:0;right:0;background:#f59e0b;' +
                  'color:#000;font-size:0.58rem;font-weight:900;padding:1px 5px;' +
                  'border-radius:0 0 0 5px;">موقوف</div>' : '') +
            '<img src="' + (item.image || item.img || '') +
            '" width="44" height="44" style="object-fit:cover;border-radius:7px;' +
            'cursor:pointer;background:#0d0d11;" ' +
            'onclick="triggerInlineImageUpload(\'' + item.id + '\')" ' +
            'onerror="this.style.display=\'none\'">' +
            '</td>' +
            '<td><input type="text" value="' + (item.name||'') +
            '" class="gold-input-inline" style="font-weight:bold;" ' +
            'onchange="updateItemInline(\'' + item.id + '\',\'name\',this.value)"></td>' +
            '<td><span style="font-size:0.78rem;color:#888;">' +
            (cat ? cat.name : '-') + '</span></td>' +
            '<td><div style="display:flex;align-items:center;gap:4px;">' +
            '<input type="number" value="' + cleanPrice(item.price) +
            '" class="gold-input-inline" ' +
            'style="color:#fbbf24;font-weight:bold;width:95px;" ' +
            'onchange="updateItemInline(\'' + item.id + '\',\'price\',this.value)"> د.ع' +
            '</div></td>' +
            '<td>' +
            '<button onclick="toggleItemPublish(\'' + item.id + '\')" ' +
            'class="gold-btn btn-sm" ' +
            'style="background:' + (item.isPaused ? '#10b981' : '#f59e0b') +
            ';color:' + (item.isPaused ? '#fff' : '#000') +
            ';border:none;margin-left:4px;">' +
            (item.isPaused ? '▶️' : '⏸️') + '</button>' +
            '<button onclick="editItem(\'' + item.id + '\')" ' +
            'class="gold-btn btn-sm" style="margin-left:4px;">تعديل</button>' +
            '<button onclick="deleteItem(\'' + item.id + '\')" ' +
            'class="gold-btn btn-danger btn-sm">حذف</button>' +
            '</td></tr>';
    }).join('');
}

function triggerInlineImageUpload(itemId) {
    const input    = document.createElement('input');
    input.type     = 'file';
    input.accept   = 'image/*';
    input.onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = evt => {
            const img       = new Image();
            img.onload      = () => {
                const MAX   = 420;
                const ratio = Math.min(MAX/img.width, MAX/img.height, 1);
                const w     = Math.round(img.width  * ratio);
                const h     = Math.round(img.height * ratio);
                const canvas = document.createElement('canvas');
                canvas.width = w; canvas.height = h;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, w, h);
                ctx.drawImage(img, 0, 0, w, h);
                let quality = 0.75;
                let out     = canvas.toDataURL('image/jpeg', quality);
                while (out.length > 60*1024*1.37 && quality > 0.35) {
                    quality -= 0.1;
                    out = canvas.toDataURL('image/jpeg', quality);
                }
                updateItemInline(itemId, 'image', out);
            };
            img.src = evt.target.result;
        };
        reader.readAsDataURL(file);
    };
    input.click();
}

function updateItemInline(id, field, value) {
    let items = getData('sys_items') || [];
    let item  = items.find(i =>
        String(i.id) === String(id) || String(i.docId) === String(id)
    );
    if (!item) return;

    if (field === 'price') {
        const oldPrice = cleanPrice(item.price);
        const newPrice = cleanPrice(value) || 0;
        if (oldPrice !== newPrice)
            logAudit('تعديل سعر', { itemName: item.name, oldPrice, newPrice });
        item.price = newPrice;
    } else if (field === 'categoryId') {
        item.categoryId = cleanPrice(value);
        item.catId      = cleanPrice(value);
        item.category   = cleanPrice(value);
    } else {
        item[field] = typeof value === 'string' ? value.trim() : value;
        if (field === 'image') item._imageUploaded = true;
    }

    item.updatedAt = Date.now();
    localStorage.setItem('sys_items', JSON.stringify(items));

    if (db) {
        db.collection("menu_items").doc(String(id))
            .set(item, { merge: true })
            .catch(err => showCloudErrorBanner(translateFirestoreError(err)));
    }
    notifyMenuUpdated();
}

function toggleItemPublish(id) {
    const items = getData('sys_items') || [];
    const item  = items.find(i =>
        String(i.id) === String(id) || String(i.docId) === String(id)
    );
    if (!item) return;

    const nowPaused = !item.isPaused;
    if (!confirm((nowPaused ? 'إيقاف' : 'إعادة نشر') + ' «' + item.name + '»؟')) return;

    item.isPaused  = nowPaused;
    item.updatedAt = Date.now();
    localStorage.setItem('sys_items', JSON.stringify(items));

    if (db) {
        db.collection("menu_items").doc(String(item.id))
            .set({ isPaused: nowPaused, updatedAt: item.updatedAt }, { merge: true })
            .catch(() => {});
    }

    logAudit(nowPaused ? 'إيقاف صنف' : 'إعادة نشر', { itemName: item.name });
    refreshActiveUI();
    renderAdminItems();
}

async function saveItem() {
    const editId     = document.getElementById('editItemId')?.value;
    const id         = editId ? String(editId) : 'item_' + Date.now();
    const name       = document.getElementById('itemName')?.value.trim();
    const price      = cleanPrice(document.getElementById('itemPrice')?.value);
    const categoryId = cleanPrice(document.getElementById('itemCategory')?.value || 1);

    const urlField   = (document.getElementById('itemImage')?.value || '').trim();
    const previewSrc = document.getElementById('imgPreview')?.src || '';
    let   image;
    if (urlField && /^https?:\/\//i.test(urlField)) image = urlField;
    else if (previewSrc.startsWith('data:'))         image = previewSrc;
    else if (previewSrc && !previewSrc.includes('placeholder')) image = previewSrc;
    else image = '';

    const ingredients = document.getElementById('itemIngredients')?.value.trim() || '';

    // 🆕 جمع بيانات الأحجام الذكية إذا مفعّلة
    let sizes = null;
    if (document.getElementById('itemHasSizes')?.checked) {
        const rawSizes = [
            { label: document.getElementById('sizeSmallLabel')?.value.trim(),
              price: cleanPrice(document.getElementById('sizeSmallPrice')?.value) },
            { label: document.getElementById('sizeMediumLabel')?.value.trim(),
              price: cleanPrice(document.getElementById('sizeMediumPrice')?.value) },
            { label: document.getElementById('sizeLargeLabel')?.value.trim(),
              price: cleanPrice(document.getElementById('sizeLargePrice')?.value) }
        ].filter(s => s.label && s.price > 0);
        if (rawSizes.length >= 2) sizes = rawSizes; // لازم حجمين ع الأقل يستاهل العرض
    }

    if (!name || !price)
        return alert("⚠️ أدخل اسم الصنف والسعر!");

    const itemData = {
        id, docId: id, name, price, categoryId,
        catId:       categoryId,
        category:    categoryId,
        image,
        ingredients,
        sizes, // 🆕 null لو ما فيه أحجام، أو مصفوفة [{label,price}, ...]
        updatedAt:   Date.now(),
        _imageUploaded: !!image
    };

    let items = getData('sys_items') || [];
    const idx = items.findIndex(i =>
        String(i.id) === String(id) || String(i.docId) === String(id)
    );
    if (idx !== -1) items[idx] = itemData;
    else items.unshift(itemData);
    localStorage.setItem('sys_items', JSON.stringify(items));

    if (db) {
        const itemRef   = db.collection("menu_items").doc(String(id));
        let   ackDone   = false;

        const ackTimer  = setTimeout(() => {
            if (!ackDone) {
                ackDone = true;
                showCloudErrorBanner("لم يصل تأكيد من Firebase خلال 12 ثانية.");
            }
        }, 12000);

        const unsubAck  = itemRef.onSnapshot(
            { includeMetadataChanges: true },
            snap => {
                if (!ackDone && snap.metadata && !snap.metadata.hasPendingWrites) {
                    ackDone = true;
                    clearTimeout(ackTimer);
                    unsubAck();
                    refreshActiveUI();
                    resetItemForm();
                    alert("🎉 تم حفظ الصنف ورفعه للسحابة!");
                }
            },
            err => {
                if (!ackDone) {
                    ackDone = true;
                    clearTimeout(ackTimer);
                    showCloudErrorBanner(translateFirestoreError(err));
                }
            }
        );

        itemRef.set(itemData, { merge: true }).catch(e => {
            if (!ackDone) {
                ackDone = true;
                clearTimeout(ackTimer);
                showCloudErrorBanner(translateFirestoreError(e));
            }
        });
    } else {
        refreshActiveUI();
        resetItemForm();
        alert("تم الحفظ محلياً.");
    }
}

function editItem(id) {
    const items = getData('sys_items') || [];
    const item  = items.find(i =>
        String(i.id) === String(id) || String(i.docId) === String(id)
    );
    if (!item) return;

    renderAdminCategories();
    document.getElementById('editItemId').value     = item.id;
    document.getElementById('itemName').value       = item.name;
    document.getElementById('itemPrice').value      = item.price;
    document.getElementById('itemCategory').value   = getItemCategory(item);
    document.getElementById('itemImage').value      = item.image || '';
    document.getElementById('imgPreview').src       = item.image ||
        'https://via.placeholder.com/150';
    document.getElementById('itemIngredients').value = item.ingredients || '';
    document.getElementById('itemFormTitle').innerText = "تعديل: " + item.name;

    // 🆕 تحميل بيانات الأحجام الذكية إذا موجودة
    const hasSizesChk = document.getElementById('itemHasSizes');
    if (item.sizes && Array.isArray(item.sizes) && item.sizes.length >= 2) {
        hasSizesChk.checked = true;
        toggleSizesFields();
        const [s1, s2, s3] = item.sizes;
        if (s1) { document.getElementById('sizeSmallLabel').value  = s1.label; document.getElementById('sizeSmallPrice').value  = s1.price; }
        if (s2) { document.getElementById('sizeMediumLabel').value = s2.label; document.getElementById('sizeMediumPrice').value = s2.price; }
        if (s3) { document.getElementById('sizeLargeLabel').value  = s3.label; document.getElementById('sizeLargePrice').value  = s3.price; }
    } else {
        hasSizesChk.checked = false;
        toggleSizesFields();
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// إظهار/إخفاء حقول الأحجام الذكية
function toggleSizesFields() {
    const box = document.getElementById('sizesFieldsBox');
    if (box) box.style.display = document.getElementById('itemHasSizes')?.checked ? 'block' : 'none';
}

function resetItemForm() {
    ['editItemId','itemName','itemPrice','itemImage','itemIngredients',
     'sizeSmallLabel','sizeSmallPrice','sizeMediumLabel','sizeMediumPrice',
     'sizeLargeLabel','sizeLargePrice'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    const hasSizesChk = document.getElementById('itemHasSizes');
    if (hasSizesChk) hasSizesChk.checked = false;
    toggleSizesFields();
    currentUploadedBase64 = '';
    const preview = document.getElementById('imgPreview');
    if (preview) preview.src = 'https://via.placeholder.com/150?text=معاينة';
    const title = document.getElementById('itemFormTitle');
    if (title) title.innerText = 'إضافة / تعديل صنف';
}

function deleteItem(id) {
    // 🔐 حذف الصنف يحتاج تأكيد الأدمن
    requireAdminPin('حذف صنف من المينيو', () => {
        const gone = (getData('sys_items')||[]).find(i =>
            String(i.id) === String(id) || String(i.docId) === String(id)
        );
        if (gone) logAudit('حذف صنف', { itemName: gone.name, price: cleanPrice(gone.price) });

        let items = (getData('sys_items')||[]).filter(i =>
            String(i.id) !== String(id) && String(i.docId) !== String(id)
        );
        localStorage.setItem('sys_items', JSON.stringify(items));
        if (db) db.collection("menu_items").doc(String(id)).delete().catch(() => {});
        renderAdminItems();
        notifyMenuUpdated();
    });
}

function handleImageUpload(event) {
    const file = event.target.files[0];
    if (!file) return;
    if (!String(file.type).startsWith('image/')) return alert('⚠️ اختر صورة.');

    const preview = document.getElementById('imgPreview');
    const infoEl  = document.getElementById('imgCompressInfo');
    if (infoEl) infoEl.innerHTML = '<span style="color:#f59e0b;">⏳ جاري الضغط...</span>';

    const reader = new FileReader();
    reader.onload = evt => {
        const img = new Image();
        img.onload = () => {
            const MAX   = 420;
            const ratio = Math.min(MAX/img.width, MAX/img.height, 1);
            const w     = Math.round(img.width  * ratio);
            const h     = Math.round(img.height * ratio);
            const canvas = document.createElement('canvas');
            canvas.width = w; canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w, h);
            ctx.imageSmoothingEnabled = true;
            ctx.drawImage(img, 0, 0, w, h);
            let quality = 0.75;
            let out     = canvas.toDataURL('image/jpeg', quality);
            while (out.length > 60*1024*1.37 && quality > 0.35) {
                quality -= 0.1;
                out = canvas.toDataURL('image/jpeg', quality);
            }
            if (preview) preview.src = out;
            const itemImgInput = document.getElementById('itemImage');
            if (itemImgInput) itemImgInput.value = out;
            const kb      = Math.round(out.length * 0.75 / 1024);
            const origKB  = Math.round(file.size / 1024);
            const saved   = origKB > 0 ? Math.round((1 - kb/origKB)*100) : 0;
            if (infoEl) infoEl.innerHTML =
                '<span style="color:#10b981;">✅ ' + origKB + 'KB → ' +
                kb + 'KB (توفير ' + saved + '%)</span>';
        };
        img.src = evt.target.result;
    };
    reader.readAsDataURL(file);
}

let imgUrlCheckTimer = null;
function onImageUrlChanged(url) {
    const statusEl = document.getElementById('imgUrlStatus');
    const preview  = document.getElementById('imgPreview');
    const infoEl   = document.getElementById('imgCompressInfo');
    if (infoEl) infoEl.innerHTML = '';
    url = String(url || '').trim();
    if (imgUrlCheckTimer) clearTimeout(imgUrlCheckTimer);
    if (!url) { if (statusEl) statusEl.innerHTML = ''; return; }
    if (!/^https?:\/\//i.test(url)) {
        if (statusEl) statusEl.innerHTML =
            '<span style="color:#ef4444;">⚠️ الرابط يجب أن يبدأ بـ https://</span>';
        return;
    }
    if (statusEl) statusEl.innerHTML =
        '<span style="color:#f59e0b;">⏳ جاري التحقق...</span>';
    imgUrlCheckTimer = setTimeout(() => {
        const t = new Image();
        let done = false;
        const to = setTimeout(() => {
            if (done) return; done = true;
            if (statusEl) statusEl.innerHTML =
                '<span style="color:#ef4444;">❌ لا يستجيب</span>';
        }, 9000);
        t.onload = () => {
            if (done) return; done = true; clearTimeout(to);
            if (preview) preview.src = url;
            if (statusEl) statusEl.innerHTML =
                '<span style="color:#10b981;">✅ تعمل (' +
                t.naturalWidth + '×' + t.naturalHeight + ')</span>';
        };
        t.onerror = () => {
            if (done) return; done = true; clearTimeout(to);
            if (statusEl) statusEl.innerHTML =
                '<span style="color:#ef4444;">❌ لا تعرض صورة</span>';
        };
        t.src = url;
    }, 400);
}

/* ==========================================
   🏷️ النفاد والكوبونات وأوقات العمل
   ========================================== */
function isItemOutOfStock(itemId) {
    const outIds = getData('sys_out_of_stock') || [];
    return outIds.some(id => String(id) === String(itemId));
}

function openOutofStockModal() {
    renderOutOfStockList();
    openModal('outOfStockModal');
}

function renderOutOfStockList() {
    const container = document.getElementById('outOfStockListContainer');
    if (!container) return;
    const items  = getData('sys_items')        || [];
    const outIds = getData('sys_out_of_stock') || [];

    container.innerHTML = items.map(item => {
        const isOut = outIds.some(id => String(id) === String(item.id));
        return '<div style="display:flex;justify-content:space-between;align-items:center;' +
            'background:#111116;padding:6px 10px;border-radius:7px;margin-bottom:4px;">' +
            '<span style="color:#fff;font-size:0.82rem;">' + item.name + '</span>' +
            '<button onclick="toggleItemStockStatus(\'' + item.id + '\')" ' +
            'class="gold-btn btn-sm" ' +
            'style="background:' + (isOut ? '#10b981' : '#ef4444') +
            ';color:#fff;border:none;padding:4px 10px;">' +
            (isOut ? '✅ متوفر' : '🚫 نافذ') +
            '</button></div>';
    }).join('');
}

function toggleItemStockStatus(itemId) {
    let outIds = getData('sys_out_of_stock') || [];
    const idx  = outIds.findIndex(id => String(id) === String(itemId));
    if (idx !== -1) outIds.splice(idx, 1);
    else            outIds.push(itemId);
    setData('sys_out_of_stock', outIds);
    renderOutOfStockList();
    notifyMenuUpdated();
}

function openCouponsManagerModal() {
    renderCouponsList();
    openModal('couponsManagerModal');
}

function renderCouponsList() {
    const container = document.getElementById('couponsListContainer');
    if (!container) return;
    const coupons = getData('sys_coupons') || [];
    if (coupons.length === 0) {
        container.innerHTML =
            '<p style="text-align:center;color:#666;padding:10px;">لا توجد كوبونات</p>';
        return;
    }
    container.innerHTML = coupons.map(c =>
        '<div style="display:flex;justify-content:space-between;align-items:center;' +
        'background:#111116;padding:6px 10px;border-radius:7px;margin-bottom:4px;">' +
        '<div>' +
        '<strong style="color:#fbbf24;">' + c.code + '</strong>' +
        '<span style="font-size:0.74rem;color:#888;"> — ' +
        (c.type === 'percent'
            ? cleanPrice(c.value) + '%'
            : cleanPrice(c.value).toLocaleString('ar-IQ') + ' د.ع') +
        '</span></div>' +
        '<button onclick="deleteCouponItem(\'' + c.code + '\')" ' +
        'style="background:none;border:none;color:#ef4444;cursor:pointer;">✕</button>' +
        '</div>'
    ).join('');
}

function addNewCoupon() {
    const code  = document.getElementById('newCouponCodeInput')?.value.trim().toUpperCase();
    const type  = document.getElementById('newCouponTypeSelect')?.value || 'percent';
    const value = cleanPrice(document.getElementById('newCouponValueInput')?.value);

    if (!code)     return alert("⚠️ أدخل كود الكوبون!");
    if (value <= 0) return alert("⚠️ أدخل قيمة الخصم!");

    let coupons = getData('sys_coupons') || [];
    if (coupons.some(c => c.code === code))
        return alert("⚠️ الكود مستخدم مسبقاً!");

    coupons.push({ code, type, value, active: true });
    setData('sys_coupons', coupons);
    if (document.getElementById('newCouponCodeInput'))
        document.getElementById('newCouponCodeInput').value = '';
    if (document.getElementById('newCouponValueInput'))
        document.getElementById('newCouponValueInput').value = '';
    renderCouponsList();
}

function deleteCouponItem(code) {
    if (!confirm("حذف هذا الكوبون؟")) return;
    let coupons = (getData('sys_coupons')||[]).filter(c => c.code !== code);
    setData('sys_coupons', coupons);
    renderCouponsList();
}

function openWorkingHoursModal() {
    const settings = getData('sys_working_hours') ||
        { open:"10:00", close:"23:59", enabled:false };
    const openEl   = document.getElementById('workHoursOpenInput');
    const closeEl  = document.getElementById('workHoursCloseInput');
    const enableEl = document.getElementById('workHoursEnabledCheckbox');
    if (openEl)   openEl.value    = settings.open;
    if (closeEl)  closeEl.value   = settings.close;
    if (enableEl) enableEl.checked = !!settings.enabled;
    openModal('workingHoursModal');
}

function saveWorkingHours() {
    const open    = document.getElementById('workHoursOpenInput')?.value  || "10:00";
    const close   = document.getElementById('workHoursCloseInput')?.value || "23:59";
    const enabled = document.getElementById('workHoursEnabledCheckbox')?.checked || false;
    setData('sys_working_hours', { open, close, enabled });
    alert("✅ تم حفظ أوقات الدوام.");
    closeModal('workingHoursModal');
}

function isRestaurantCurrentlyOpen() {
    const settings = getData('sys_working_hours') ||
        { open:"10:00", close:"23:59", enabled:false };
    if (!settings.enabled) return true;

    const now = new Date();
    const [oh, om] = String(settings.open).split(':').map(Number);
    const [ch, cm] = String(settings.close).split(':').map(Number);
    const openM  = (oh||0)*60 + (om||0);
    const closeM = (ch||0)*60 + (cm||0);
    const nowM   = now.getHours()*60 + now.getMinutes();

    if (closeM > openM) return nowM >= openM && nowM < closeM;
    return nowM >= openM || nowM < closeM;
}

function openKitchenNotesManagerModal() {
    renderKitchenNotesList();
    openModal('kitchenNotesManagerModal');
}

function renderKitchenNotesList() {
    const container = document.getElementById('kitchenNotesListTable');
    if (!container) return;
    const notes = getData('sys_quick_kitchen_notes') || [];

    container.innerHTML = notes.length === 0
        ? '<p style="text-align:center;color:#666;padding:10px;">لا توجد ملاحظات</p>'
        : notes.map((n, idx) =>
            '<div style="display:flex;justify-content:space-between;align-items:center;' +
            'background:#111116;padding:6px 10px;border-radius:7px;margin-bottom:4px;">' +
            '<span style="color:#fff;font-size:0.83rem;">' + n + '</span>' +
            '<button onclick="deleteKitchenNoteItem(' + idx + ')" ' +
            'style="background:none;border:none;color:#ef4444;cursor:pointer;">✕</button>' +
            '</div>'
          ).join('');
}

function addKitchenNoteItem() {
    const input = document.getElementById('newKitchenNoteInput');
    const text  = input ? input.value.trim() : '';
    if (!text) return alert("⚠️ اكتب الملاحظة أولاً!");
    let notes = getData('sys_quick_kitchen_notes') || [];
    notes.push(text);
    setData('sys_quick_kitchen_notes', notes);
    if (input) input.value = '';
    renderKitchenNotesList();
}

function deleteKitchenNoteItem(index) {
    let notes = getData('sys_quick_kitchen_notes') || [];
    notes.splice(index, 1);
    setData('sys_quick_kitchen_notes', notes);
    renderKitchenNotesList();
}

/* ==========================================
   🔧 إعدادات الطابعات والأدمن
   ========================================== */
function initAdminPage() { initData(); }

// 🆕 عرض عدد زوار المينيو الإلكتروني بلوحة الأدمن - إجمالي كلي + اليوم،
// يوضح للمالك هل المينيو الإلكتروني فعلاً مستخدم من الزبائن أو لا
async function renderMenuVisitsStatBox() {
    const box = document.getElementById('menuVisitsStatBox');
    if (!box) return;
    box.innerHTML = '<div class="card" style="text-align:center;color:#888;padding:10px;">' +
        '⏳ جاري جلب عدد الزوار...</div>';
    try {
        const today = getTodayString();
        const data  = await restGetDocument('system_counters', 'menu_visits');
        const total = data ? cleanPrice(data.total) : 0;
        const byDate = (data && data.byDate) || {};
        const todayCount = cleanPrice(byDate[today]);

        box.innerHTML =
            '<div class="card" style="border-color:#38bdf8;max-width:600px;margin:0 auto;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;">' +
            '<h4 style="color:#38bdf8;margin:0;"><i class="fa-solid fa-eye"></i> زوار المينيو الإلكتروني</h4>' +
            '<button onclick="renderMenuVisitsStatBox()" class="gold-btn btn-sm" ' +
            'style="width:auto;padding:4px 10px;">🔄</button></div>' +
            '<div style="display:flex;gap:14px;margin-top:10px;justify-content:center;">' +
            '<div style="text-align:center;">' +
            '<div style="font-size:1.5rem;font-weight:900;color:#fbbf24;">' + todayCount + '</div>' +
            '<div style="font-size:0.72rem;color:#999;">زيارة اليوم</div></div>' +
            '<div style="text-align:center;">' +
            '<div style="font-size:1.5rem;font-weight:900;color:#10b981;">' + total + '</div>' +
            '<div style="font-size:0.72rem;color:#999;">إجمالي كلي</div></div>' +
            '</div></div>';
    } catch (e) {
        box.innerHTML = '<div class="card" style="text-align:center;color:#ef4444;padding:10px;">' +
            '⚠️ تعذّر جلب عدد الزوار</div>';
    }
}

function loadAdminTabsData() {
    renderAdminCategories();
    renderAdminItems();
    renderAdminDrivers();
    renderAdminCashiers();
    renderAdminAreas();
    renderAdminCustomers();
    loadPrinterSettings();
    loadInvoiceDesignForm();
    if (typeof startLiveSalesBadgeUpdater === 'function')
        startLiveSalesBadgeUpdater();
    // 🆕 فحص فوري لأي تسجيل حضور مشبوه (من خارج موقع المطعم) لآخر 7 أيام
    if (typeof renderOutsideLocationAlert === 'function')
        renderOutsideLocationAlert();
    // 🆕 فحص فوري لحالة جهاز الكاشير الحية (شغّال ومتصل أو لا)
    if (typeof renderCashierHeartbeatStatus === 'function')
        renderCashierHeartbeatStatus();
    // 🆕 عدد زوار المينيو الإلكتروني (إجمالي + اليوم)
    if (typeof renderMenuVisitsStatBox === 'function')
        renderMenuVisitsStatBox();
}

function loadPrinterSettings() {
    const s = getData('sys_printer_settings');
    if (!s) return;
    const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.value = val;
    };
    setVal('cashierPrinterIp',  s.cashierIp  || '192.168.0.218');
    setVal('kitchenPrinter1Ip', s.kitchen1Ip || '192.168.0.200');
    setVal('kitchenPrinter2Ip', s.kitchen2Ip || '');
}

function savePrinterSettings() {
    const cashierIp  = document.getElementById('cashierPrinterIp')?.value.trim();
    const kitchen1Ip = document.getElementById('kitchenPrinter1Ip')?.value.trim();
    const kitchen2Ip = document.getElementById('kitchenPrinter2Ip')?.value.trim();
    const settings   = { cashierIp, kitchen1Ip, kitchen2Ip, port: '9100' };
    setData('sys_printer_settings', settings);
    alert("✅ تم حفظ إعدادات الطابعات!");
}

function savePrintBridgeSettings() {
    const el  = document.getElementById('printBridgeUrlInput');
    const val = el ? el.value.trim() : '';
    setPrintBridgeUrl(val || 'http://localhost:8899');
    // حفظ بالسحابة لمزامنة الأجهزة
    setData('sys_print_bridge_url_shared', val || 'http://localhost:8899');
    alert("✅ تم حفظ عنوان جسر الطباعة!");
}

/* ==========================================
   🧾 تصميم الفاتورة من الأدمن (شعار / نصوص / إظهار-إخفاء)
   ========================================== */

// تحميل القيم الحالية داخل نموذج الأدمن
function loadInvoiceDesignForm() {
    const d = getInvoiceDesign();
    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
    const setChk = (id, val) => { const el = document.getElementById(id); if (el) el.checked = !!val; };

    setVal('invoiceRestaurantName', d.restaurantName || '');
    setVal('invoiceAddressLine',    d.addressLine    || '');
    setVal('invoiceFooterText',     d.footerText     || '');
    setVal('invoiceFooterSize',     d.footerSize     || 'normal');
    setVal('invoicePaperWidth',     d.paperWidth     || '80');
    setVal('invoiceLogoDataUrl',    d.logoDataUrl    || '');
    setVal('invoiceCustomExtraLine', d.customExtraLine || '');
    setVal('invoiceFontScale',      d.fontScale       || '1.0');

    setChk('invoiceShowLogo',         d.showLogo);
    setChk('invoiceShowAddress',      d.showAddress);
    setChk('invoiceShowPhone',        d.showPhone);
    setChk('invoiceShowCustomerName', d.showCustomerName);
    setChk('invoiceShowDriverArea',   d.showDriverArea);
    setChk('invoiceShowOrderNotes',   d.showOrderNotes);
    setChk('invoiceShowItemNotes',    d.showItemNotes);
    setChk('invoiceCompactMode',      d.compactMode);
    setVal('invoiceCustomerCopy',     d.customerCopy || 'all');

    const preview = document.getElementById('invoiceLogoPreview');
    if (preview) {
        if (d.logoDataUrl) { preview.src = d.logoDataUrl; preview.style.display = 'inline-block'; }
        else               { preview.src = '';            preview.style.display = 'none'; }
    }

    renderInvoiceDesignPreview();
    loadMenuAnnouncementForm();
}

// 🆕 تحميل/حفظ بانر إعلان المينيو الإلكتروني
function loadMenuAnnouncementForm() {
    const ann = getData('sys_menu_announcement') || DEFAULT_DATA.menuAnnouncement;
    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
    const setChk = (id, val) => { const el = document.getElementById(id); if (el) el.checked = !!val; };

    setChk('announcementEnabled',  ann.enabled);
    setVal('announcementTitle',    ann.title    || '');
    setVal('announcementSubtitle', ann.subtitle || '');
    setVal('announcementPhone1',   ann.phone1   || '');
    setVal('announcementPhone2',   ann.phone2   || '');
    setVal('announcementFrom',     ann.fromDate || '');
    setVal('announcementTo',       ann.toDate   || '');
    setVal('announcementTheme',    ann.theme    || 'gold');
    setChk('announcementCallBtn',  ann.callBtn);
    previewMenuAnnouncement();
}

function readMenuAnnouncementForm() {
    const v = id => (document.getElementById(id)?.value || '').trim();
    return {
        enabled:  document.getElementById('announcementEnabled')?.checked || false,
        title:    v('announcementTitle'),
        subtitle: v('announcementSubtitle'),
        phone1:   v('announcementPhone1'),
        phone2:   v('announcementPhone2'),
        theme:    v('announcementTheme') || 'gold',
        fromDate: v('announcementFrom'),
        toDate:   v('announcementTo'),
        callBtn:  document.getElementById('announcementCallBtn')?.checked || false
    };
}

function previewMenuAnnouncement() {
    const box = document.getElementById('announcementPreviewBox');
    if (!box) return;
    const ann = readMenuAnnouncementForm();
    box.innerHTML = ann.title
        ? buildMenuAnnouncementHtml(ann)
        : '<p style="color:#666;font-size:0.8rem;text-align:center;">اكتب عنواناً لتظهر المعاينة</p>';
}

function saveMenuAnnouncement() {
    const ann = readMenuAnnouncementForm();
    if (ann.enabled && !ann.title)
        return alert('⚠️ أدخل عنوان الإعلان قبل التفعيل.');
    if (ann.fromDate && ann.toDate && ann.toDate < ann.fromDate)
        return alert('⚠️ تاريخ النهاية قبل تاريخ البداية.');

    setData('sys_menu_announcement', ann);
    alert(ann.enabled
        ? '✅ تم حفظ وتفعيل الإعلان! يطلع الآن بالمينيو الإلكتروني.'
        : '✅ تم الحفظ (الإعلان غير مفعّل حالياً).');
}

function clearMenuAnnouncement() {
    if (!confirm('إيقاف الإعلان ومسح محتواه؟')) return;
    setData('sys_menu_announcement', { ...DEFAULT_DATA.menuAnnouncement, enabled: false, title: '', subtitle: '' });
    loadMenuAnnouncementForm();
}

// رفع شعار (لوكو) وتصغيره تلقائياً قبل الحفظ
function handleInvoiceLogoUpload(inputEl) {
    const file = inputEl && inputEl.files ? inputEl.files[0] : null;
    if (!file) return;

    const reader = new FileReader();
    reader.onload = evt => {
        const img = new Image();
        img.onload = () => {
            const MAX   = 320;
            const ratio = Math.min(MAX / img.width, MAX / img.height, 1);
            const w     = Math.max(1, Math.round(img.width  * ratio));
            const h     = Math.max(1, Math.round(img.height * ratio));
            const canvas = document.createElement('canvas');
            canvas.width = w; canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);

            let out = canvas.toDataURL('image/png');
            // إذا كانت الصورة كبيرة نحولها لـ jpeg مضغوط
            if (out.length > 120 * 1024 * 1.37) {
                out = canvas.toDataURL('image/jpeg', 0.82);
            }

            const hidden  = document.getElementById('invoiceLogoDataUrl');
            const preview = document.getElementById('invoiceLogoPreview');
            if (hidden)  hidden.value = out;
            if (preview) { preview.src = out; preview.style.display = 'inline-block'; }
            renderInvoiceDesignPreview();
        };
        img.onerror = () => alert('⚠️ تعذّر قراءة الصورة، جرّب صورة أخرى.');
        img.src = evt.target.result;
    };
    reader.readAsDataURL(file);
}

// إزالة الشعار الحالي
function removeInvoiceLogo() {
    const hidden  = document.getElementById('invoiceLogoDataUrl');
    const preview = document.getElementById('invoiceLogoPreview');
    const fileEl  = document.getElementById('invoiceLogoFileInput');
    if (hidden)  hidden.value = '';
    if (preview) { preview.src = ''; preview.style.display = 'none'; }
    if (fileEl)  fileEl.value = '';
    renderInvoiceDesignPreview();
}

// حفظ تصميم الفاتورة (محلياً + سحابياً، ينعكس فوراً على كل الأجهزة)
function saveInvoiceDesign() {
    const getVal = id => (document.getElementById(id)?.value || '').trim();
    const getChk = id => !!document.getElementById(id)?.checked;

    const design = {
        restaurantName:   getVal('invoiceRestaurantName') || 'MIM89 FAST FOOD',
        addressLine:      getVal('invoiceAddressLine'),
        footerText:       getVal('invoiceFooterText') || 'شكراً لزيارتكم 🍔',
        footerSize:       getVal('invoiceFooterSize') || 'normal',
        paperWidth:       getVal('invoicePaperWidth') || '80',
        logoDataUrl:      getVal('invoiceLogoDataUrl'),
        customExtraLine:  getVal('invoiceCustomExtraLine'),
        showLogo:         getChk('invoiceShowLogo'),
        showAddress:      getChk('invoiceShowAddress'),
        showPhone:        getChk('invoiceShowPhone'),
        showCustomerName: getChk('invoiceShowCustomerName'),
        showDriverArea:   getChk('invoiceShowDriverArea'),
        showOrderNotes:   getChk('invoiceShowOrderNotes'),
        showItemNotes:    getChk('invoiceShowItemNotes'),
        compactMode:      getChk('invoiceCompactMode'),
        customerCopy:     getVal('invoiceCustomerCopy') || 'all',
        fontScale:        getVal('invoiceFontScale') || '1.0'
    };

    setData('sys_invoice_design', design);
    if (typeof logAudit === 'function') logAudit('تعديل تصميم الفاتورة', {});
    renderInvoiceDesignPreview();
    alert('✅ تم حفظ تصميم الفاتورة!\nسينعكس تلقائياً على كل أجهزة الكاشير المتصلة بالإنترنت.');
}

// استعادة التصميم الافتراضي
function resetInvoiceDesignToDefault() {
    if (!confirm('استعادة تصميم الفاتورة الافتراضي؟ سيُلغى الشعار والنصوص المخصصة.')) return;
    setData('sys_invoice_design', DEFAULT_DATA.invoiceDesign);
    loadInvoiceDesignForm();
    alert('✅ تمت الاستعادة للتصميم الافتراضي.');
}

// معاينة حيّة لشكل الفاتورة أثناء التعديل (قبل الحفظ)
function renderInvoiceDesignPreview() {
    const box = document.getElementById('invoiceDesignPreviewBox');
    if (!box) return;

    const getVal = id => (document.getElementById(id)?.value || '').trim();
    const getChk = id => !!document.getElementById(id)?.checked;

    const name    = getVal('invoiceRestaurantName') || 'MIM89 FAST FOOD';
    const addr    = getVal('invoiceAddressLine');
    const footer  = getVal('invoiceFooterText') || 'شكراً لزيارتكم 🍔';
    const footerSize = getVal('invoiceFooterSize') || 'normal';
    const logo    = getVal('invoiceLogoDataUrl');
    const paperW  = getVal('invoicePaperWidth') || '80';
    const customLine = getVal('invoiceCustomExtraLine');

    const showLogo         = getChk('invoiceShowLogo');
    const showAddress      = getChk('invoiceShowAddress');
    const showPhone        = getChk('invoiceShowPhone');
    const showCustomerName = getChk('invoiceShowCustomerName');
    const showDriverArea   = getChk('invoiceShowDriverArea');
    const showOrderNotes   = getChk('invoiceShowOrderNotes');

    // ✅ إصلاح: عرض المعاينة الآن يتغيّر فعلياً حسب اختيار عرض الورق
    const boxWidth = paperW === '58' ? 190 : 260;
    const footerHtml = footerSize === 'big'
        ? '<div style="font-size:16px;font-weight:900;margin-top:8px;' +
          'border-top:1px solid #000;padding-top:5px;">' + footer + '</div>'
        : '<div style="font-size:10px;font-weight:bold;margin-top:8px;' +
          'border-top:1px solid #000;padding-top:5px;">' + footer + '</div>';

    box.innerHTML =
        '<div style="text-align:center;color:#888;font-size:0.7rem;margin-bottom:6px;">' +
        '📄 عرض الورق: ' + (paperW === '58' ? '58 مم' : '80 مم') + '</div>' +
        '<div style="width:' + boxWidth + 'px;margin:0 auto;background:#fff;color:#000;' +
        'font-family:Tajawal,sans-serif;direction:rtl;text-align:right;' +
        'padding:10px;border-radius:6px;box-shadow:0 0 14px rgba(0,0,0,0.45);' +
        'transition:width 0.2s ease;">' +

        (showLogo && logo
            ? '<img src="' + logo + '" style="max-width:80%;max-height:60px;' +
              'display:block;margin:0 auto 6px auto;">'
            : '') +

        '<div style="text-align:center;border-bottom:2px dashed #000;' +
        'padding-bottom:5px;margin-bottom:6px;">' +
        '<div style="font-size:15px;font-weight:900;">' + name + '</div>' +
        (showAddress && addr
            ? '<div style="font-size:10px;font-weight:bold;">' + addr + '</div>' : '') +
        '</div>' +

        '<div style="text-align:center;border:2px solid #000;padding:4px;margin-bottom:6px;">' +
        '<div style="font-size:10px;font-weight:bold;">رقم الطلب</div>' +
        '<div style="font-size:24px;font-weight:900;">#1024</div>' +
        '</div>' +

        '<div style="font-size:10px;font-weight:bold;line-height:1.6;' +
        'border-bottom:1px solid #000;padding-bottom:4px;margin-bottom:5px;">' +
        (showCustomerName ? '<div>الزبون: أحمد</div>' : '') +
        (showPhone        ? '<div>الهاتف: 07701234567</div>' : '') +
        (showDriverArea   ? '<div>المنطقة: القاهرة</div>' : '') +
        (customLine       ? '<div style="text-align:center;">' + customLine + '</div>' : '') +
        '</div>' +

        '<table style="width:100%;font-size:11px;border-collapse:collapse;margin-bottom:6px;">' +
        '<tr style="border-bottom:1px dashed #ccc;">' +
        '<td style="text-align:right;font-weight:900;padding:2px 0;">شاورما لحم ×2</td>' +
        '<td style="text-align:left;font-weight:900;padding:2px 0;">6,000</td></tr>' +
        '<tr style="border-bottom:1px dashed #ccc;">' +
        '<td style="text-align:right;font-weight:900;padding:2px 0;">بيبسي ×1</td>' +
        '<td style="text-align:left;font-weight:900;padding:2px 0;">1,000</td></tr>' +
        '</table>' +

        (showOrderNotes
            ? '<div style="font-size:10px;border-bottom:1px dashed #ccc;' +
              'padding-bottom:3px;margin-bottom:4px;">📝 بدون بصل</div>'
            : '') +

        '<div style="border-top:2px dashed #000;padding-top:4px;text-align:center;' +
        'font-size:13px;font-weight:900;">المطلوب: 7,000 د.ع</div>' +

        footerHtml +

        '</div>';
}

function renderAdminAreas() {
    const areas = getData('sys_areas') || [];
    const tbody = document.getElementById('adminAreasTable');
    if (!tbody) return;
    tbody.innerHTML = areas.map((a, idx) =>
        '<tr>' +
        '<td>' + (idx+1) + '</td>' +
        '<td><strong>' + a.name + '</strong></td>' +
        '<td>' + (cleanPrice(a.price) === 0 ? 'مجاني 🎉'
            : cleanPrice(a.price).toLocaleString('ar-IQ') + ' د.ع') + '</td>' +
        '<td><button class="gold-btn btn-danger btn-sm" ' +
        'onclick="deleteArea(\'' + a.name + '\')">حذف</button></td>' +
        '</tr>'
    ).join('');
}

function saveDeliveryArea() {
    const name  = document.getElementById('areaNameInput')?.value.trim();
    const price = cleanPrice(document.getElementById('areaPriceInput')?.value);
    if (!name) return alert("أدخل اسم المنطقة");
    let areas = getData('sys_areas') || [];
    areas.push({ name, price });
    setData('sys_areas', areas);
    if (document.getElementById('areaNameInput'))
        document.getElementById('areaNameInput').value = '';
    if (document.getElementById('areaPriceInput'))
        document.getElementById('areaPriceInput').value = '';
    renderAdminAreas();
}

function deleteArea(name) {
    let areas = (getData('sys_areas')||[]).filter(a => a.name !== name);
    setData('sys_areas', areas);
    renderAdminAreas();
}

function renderAdminDrivers() {
    const drivers = getData('sys_drivers') || [];
    const tbody   = document.getElementById('adminDriversTable');
    if (!tbody) return;
    tbody.innerHTML = drivers.length === 0
        ? '<tr><td colspan="5" style="text-align:center;color:#666;padding:14px;">لا يوجد سائقون</td></tr>'
        : drivers.map((d, idx) =>
            '<tr>' +
            '<td>' + (idx+1) + '</td>' +
            '<td><strong>🛵 ' + d.name + '</strong></td>' +
            '<td>' + (d.phone || '-') + '</td>' +
            '<td>' + (d.pin
                ? '<span style="color:#10b981;">🔒 مضبوط</span>'
                : '<span style="color:#ef4444;">⚠️ غير مضبوط</span>') +
            ' <button onclick="setDriverPin(\'' + d.id + '\')" ' +
            'class="gold-btn btn-sm" style="width:auto;padding:2px 8px;">تعديل</button></td>' +
            '<td><button onclick="deleteDriver(\'' + d.id + '\')" ' +
            'class="gold-btn btn-danger btn-sm">حذف</button></td>' +
            '</tr>'
          ).join('');
}

// تعيين/تعديل رمز دخول سائق موجود مسبقاً
function setDriverPin(driverId) {
    const drivers = getData('sys_drivers') || [];
    const driver  = drivers.find(d => String(d.id) === String(driverId));
    if (!driver) return;
    const newPin = prompt('🔒 رمز دخول جديد لـ "' + driver.name + '":', driver.pin || '');
    if (newPin === null) return;
    if (!newPin.trim()) return alert('⚠️ الرمز ما يصير فاضي.');
    driver.pin = newPin.trim();
    setData('sys_drivers', drivers);
    renderAdminDrivers();
    alert('✅ تم تحديث رمز ' + driver.name);
}

function saveDeliveryDriver() {
    const name  = document.getElementById('driverNameInput')?.value.trim();
    const phone = document.getElementById('driverPhoneInput')?.value.trim();
    const pin   = document.getElementById('driverPinInput')?.value.trim();
    if (!name) return alert("⚠️ أدخل اسم السائق!");
    const drivers = getData('sys_drivers') || [];
    drivers.push({ id: 'drv_' + Date.now(), name, phone: phone || '', pin });
    setData('sys_drivers', drivers);
    if (document.getElementById('driverPinInput'))
        document.getElementById('driverPinInput').value = '';
    if (document.getElementById('driverNameInput'))
        document.getElementById('driverNameInput').value = '';
    if (document.getElementById('driverPhoneInput'))
        document.getElementById('driverPhoneInput').value = '';
    renderAdminDrivers();
    alert("✅ تم إضافة السائق!");
}

function deleteDriver(id) {
    if (!confirm("حذف هذا السائق؟")) return;
    let drivers = (getData('sys_drivers')||[]).filter(d => String(d.id) !== String(id));
    setData('sys_drivers', drivers);
    renderAdminDrivers();
}

function renderAdminCashiers() {
    const cashiers = getData('sys_cashiers') || [];
    const tbody    = document.getElementById('adminCashiersTable');
    if (!tbody) return;
    tbody.innerHTML = cashiers.map((c, i) =>
        '<tr>' +
        '<td>' + (i+1) + '</td>' +
        '<td>' + c.name + '</td>' +
        '<td>' + '••••' + '</td>' +
        '<td><button onclick="deleteCashier(\'' + c.id + '\')" ' +
        'class="gold-btn btn-danger btn-sm">حذف</button></td>' +
        '</tr>'
    ).join('');
}

function saveCashier() {
    const name = document.getElementById('cashierNameInput')?.value.trim();
    const pin  = document.getElementById('cashierPassNew')?.value.trim();
    if (!name || !pin) return alert("أدخل الاسم والرمز");
    if (pin.length < 4) return alert("الرمز يجب أن يكون 4 أرقام على الأقل");

    const cashiers = getData('sys_cashiers') || [];
    cashiers.push({ id: 'c_' + Date.now(), name, pin, password: pin });
    setData('sys_cashiers', cashiers);
    if (document.getElementById('cashierNameInput'))
        document.getElementById('cashierNameInput').value = '';
    if (document.getElementById('cashierPassNew'))
        document.getElementById('cashierPassNew').value = '';
    renderAdminCashiers();
}

function deleteCashier(id) {
    if (!confirm("حذف الكاشير؟")) return;
    let cashiers = (getData('sys_cashiers')||[]).filter(c => String(c.id) !== String(id));
    setData('sys_cashiers', cashiers);
    renderAdminCashiers();
}

/* ==========================================
   🛡️ سجل التدقيق
   ========================================== */
async function renderAuditLog() {
    const box = document.getElementById('auditLogBox');
    if (!box) return;
    box.innerHTML = '<p style="color:#666;text-align:center;padding:14px;">⏳ جاري...</p>';

    const from       = document.getElementById('auditFrom')?.value || '';
    const to         = document.getElementById('auditTo')?.value   || '';
    const typeFilter = document.getElementById('auditType')?.value || 'all';

    let entries = [];
    if (db) {
        try {
            const snap = await db.collection("audit_log")
                .orderBy("at","desc").limit(400).get();
            snap.forEach(d => entries.push(d.data()));
        } catch (_) {
            entries = getData('sys_audit_log') || [];
        }
    } else {
        entries = getData('sys_audit_log') || [];
    }

    if (from) entries = entries.filter(e => (e.dateDate||'') >= from);
    if (to)   entries = entries.filter(e => (e.dateDate||'') <= to);
    if (typeFilter !== 'all') entries = entries.filter(e => e.action === typeFilter);

    const freeCount  = entries.filter(e => e.action === 'خصم مجاني').length;
    const freeVal    = entries.filter(e => e.action === 'خصم مجاني')
        .reduce((s,e) => s + cleanPrice(e.details && e.details.amount), 0);
    const expCount   = entries.filter(e => e.action === 'صرفية').length;
    const salCount   = entries.filter(e => e.action === 'راتب / صرفية موظف').length;

    const sumEl = document.getElementById('auditSummary');
    if (sumEl) {
        sumEl.innerHTML =
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));' +
            'gap:10px;text-align:center;">' +
            '<div><div style="font-size:0.7rem;color:#888;">خصومات مجانية</div>' +
            '<strong style="color:' + (freeCount > 0 ? '#ef4444' : '#10b981') +
            ';font-size:1.1rem;">' + freeCount + '</strong>' +
            '<div style="font-size:0.7rem;color:#888;">' +
            freeVal.toLocaleString('ar-IQ') + '</div></div>' +
            '<div><div style="font-size:0.7rem;color:#888;">صرفيات</div>' +
            '<strong style="color:#f59e0b;font-size:1.1rem;">' + expCount + '</strong></div>' +
            '<div><div style="font-size:0.7rem;color:#888;">رواتب</div>' +
            '<strong style="color:#10b981;font-size:1.1rem;">' + salCount + '</strong></div>' +
            '<div><div style="font-size:0.7rem;color:#888;">إجمالي</div>' +
            '<strong style="color:#fff;font-size:1.1rem;">' + entries.length + '</strong></div>' +
            '</div>';
    }

    const colorOf = a =>
        a === 'خصم مجاني'           ? '#ef4444' :
        a === 'تعديل سعر'           ? '#f59e0b' :
        a === 'صرفية'               ? '#f59e0b' :
        a === 'راتب / صرفية موظف'  ? '#10b981' :
        a === 'حذف صنف'             ? '#ef4444' :
        a === 'تقفيل شيفت'          ? '#38bdf8' :
        a === 'تسجيل دخول'          ? '#888'    : '#10b981';

    const entryHtml = e => {
        const d = e.details || {};
        let detail = '';
        if (d.itemName) detail += d.itemName;
        if (d.amount)   detail += (detail ? ' — ' : '') + cleanPrice(d.amount).toLocaleString('ar-IQ') + ' د.ع';
        if (d.oldPrice !== undefined && d.newPrice !== undefined)
            detail += ' (' + cleanPrice(d.oldPrice).toLocaleString('ar-IQ') +
                ' ← ' + cleanPrice(d.newPrice).toLocaleString('ar-IQ') + ')';
        if (d.note)     detail += (detail ? ' — ' : '') + d.note;
        if (d.employee) detail += ' — ' + d.employee;
        // 🛠️ إصلاح: تقفيل الشيفت كان يسجّل "المتوقع/الفعلي/الفرق" فعلياً
        // بقاعدة البيانات، بس ما كان يظهر إطلاقاً هنا بلوحة التدقيق - يعني
        // المالك ما يقدر يشوف شكد الكاشير سلّم فعلياً ولا الفرق عن المتوقع
        if (e.action === 'تقفيل شيفت') {
            const parts = [];
            if (d.expected !== undefined) parts.push('المتوقع: ' + cleanPrice(d.expected).toLocaleString('ar-IQ'));
            if (d.actual   !== undefined) parts.push('الفعلي: ' +
                (d.actual ? cleanPrice(d.actual).toLocaleString('ar-IQ') : 'لم يُدخل'));
            if (d.diff !== undefined && d.diff !== 'لم يُدخل') {
                const diffNum = cleanPrice(d.diff);
                parts.push((diffNum >= 0 ? 'زيادة: ' : 'نقص: ') + Math.abs(diffNum).toLocaleString('ar-IQ'));
            }
            if (parts.length) detail += (detail ? ' — ' : '') + parts.join(' | ');
        }

        return '<div style="display:flex;justify-content:space-between;align-items:flex-start;' +
            'gap:8px;background:#0d0d11;padding:8px 10px;border-radius:7px;margin-bottom:4px;' +
            'border-right:3px solid ' + colorOf(e.action) + ';">' +
            '<div>' +
            '<strong style="color:' + colorOf(e.action) + ';font-size:0.82rem;">' +
            e.action + '</strong>' +
            (detail ? '<div style="font-size:0.75rem;color:#ccc;margin-top:2px;">' + detail + '</div>' : '') +
            '<div style="font-size:0.7rem;color:#666;margin-top:2px;">' +
            '👤 ' + (e.cashier||'-') + ' • ' + (e.device||'') + '</div>' +
            '</div>' +
            '<div style="font-size:0.7rem;color:#666;white-space:nowrap;">' +
            (e.atText||'') + '</div>' +
            '</div>';
    };

    const esc = t => String(t === undefined || t === null ? '' : t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    const fmt = n => Math.round(cleanPrice(n)).toLocaleString('ar-IQ');

    // ملخص كل يوم: العمليات + الصرفيات الفعلية (من سجل الصرفيات نفسه)
    const allExp = (getData('sys_expenses') || []);
    const allSal = (getData('sys_salaries') || []);
    const inRange = d => d && (!from || d >= from) && (!to || d <= to);
    const dayMap = {};
    const dayOf = d => dayMap[d] || (dayMap[d] = { entries: [], exp: [], adv: [], sal: [] });
    entries.forEach(e => { if (e.dateDate) dayOf(e.dateDate).entries.push(e); });
    if (typeFilter === 'all' || typeFilter === 'صرفية' || typeFilter === 'راتب / صرفية موظف') {
        allExp.forEach(x => { if (inRange(x.dateDate)) (x.type === 'سلفة' ? dayOf(x.dateDate).adv : dayOf(x.dateDate).exp).push(x); });
        allSal.forEach(x => { if (inRange(x.dateDate)) dayOf(x.dateDate).sal.push(x); });
    }
    let days = Object.keys(dayMap).sort().reverse();
    if (!from && !to) days = days.slice(0, 31);

    if (days.length === 0) {
        box.innerHTML = '<p style="color:#666;text-align:center;padding:16px;">لا توجد عمليات</p>';
        return;
    }

    const sum = arr => arr.reduce((s, x) => s + cleanPrice(x.amount), 0);
    box.innerHTML = days.map(day => {
        const d = dayMap[day];
        const ops = d.entries.filter(e => typeFilter !== 'all' || e.action !== 'تسجيل دخول');
        const expTotal = sum(d.exp), advTotal = sum(d.adv), salTotal = sum(d.sal);
        const free = ops.filter(e => e.action === 'خصم مجاني').length;
        const line = (x, extra) => '<div style="display:flex;justify-content:space-between;gap:8px;padding:5px 8px;' +
            'background:#0d0d11;border-radius:6px;margin-bottom:3px;font-size:0.8rem;">' +
            '<span>' + esc(extra) + ' ' + esc(x.note || x.employee || '') + '</span>' +
            '<strong style="color:#f59e0b;white-space:nowrap;">' + fmt(x.amount) + ' د.ع</strong></div>';
        const expRows = d.exp.map(x => line(x, x.type || 'صرفية')).join('') +
            d.adv.map(x => line(x, '💵 سلفة')).join('') +
            d.sal.map(x => line(x, '👤 راتب')).join('');
        return '<details style="background:#101018;border:1px solid #1e1e28;border-radius:10px;margin-bottom:8px;">' +
            '<summary style="cursor:pointer;padding:10px 12px;list-style:none;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
            '<strong style="color:#fbbf24;">📅 ' + esc(day) + '</strong>' +
            '<span style="font-size:0.78rem;color:#ccc;">' +
            '💸 صرفيات: <strong style="color:#f59e0b;">' + fmt(expTotal) + '</strong>' +
            (advTotal ? ' • سلف: <strong>' + fmt(advTotal) + '</strong>' : '') +
            (salTotal ? ' • رواتب: <strong>' + fmt(salTotal) + '</strong>' : '') +
            (free ? ' • <span style="color:#ef4444;">🔴 ' + free + ' خصم مجاني</span>' : '') +
            ' • ' + ops.length + ' عملية</span></div></summary>' +
            '<div style="padding:4px 12px 12px;">' +
            (expRows ? '<div style="color:#888;font-size:0.75rem;margin:6px 0 4px;">صرفيات اليوم</div>' + expRows : '') +
            (ops.length ? '<div style="color:#888;font-size:0.75rem;margin:10px 0 4px;">العمليات</div>' +
                ops.slice(0, 80).map(entryHtml).join('') : '') +
            '</div></details>';
    }).join('');
}

/* ==========================================
   🌐 تشخيص الاتصال السحابي
   ========================================== */
async function runCloudDiagnostics(btnElement) {
    const lines = [];
    let orig = '';
    if (btnElement) {
        orig = btnElement.innerHTML;
        btnElement.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> فحص...';
        btnElement.disabled  = true;
    }

    // 🆕 معلومات خام عن ساعة وتاريخ هذا الجهاز تحديداً - نوريها أول شي
    // قبل أي فحص ثاني، حتى لو ساعة النظام تبين صحيحة بالعين، ممكن يكون
    // فيه خلل بإعداد "المنطقة الزمنية" (timezone) تحديداً يأثر على حساب
    // "اليوم التجاري" بدون ما يبين بالساعة العادية أبداً
    try {
        const now = new Date();
        const tzOffsetMin = now.getTimezoneOffset(); // بالدقائق
        const tzOffsetHrs = -(tzOffsetMin / 60); // نقلبها لصيغة UTC+X مفهومة
        lines.push("🕐 وقت هذا الجهاز الخام: " + now.toString());
        lines.push("🌍 إزاحة المنطقة الزمنية بهذا الجهاز: UTC" +
            (tzOffsetHrs >= 0 ? "+" : "") + tzOffsetHrs);
        if (tzOffsetHrs !== 3) {
            lines.push("⚠️ المفروض تكون UTC+3 (بغداد) بالضبط. لو مكتوب رقم " +
                "ثاني، معناته إعداد 'Time Zone' بالجهاز مو مضبوط على بغداد " +
                "(حتى لو الساعة المعروضة تبين صحيحة بالعين المجردة).");
        } else {
            lines.push("✅ المنطقة الزمنية مضبوطة صح على بغداد.");
        }
        lines.push("📅 اليوم التجاري المحسوب من هذا الجهاز: " + getTodayString());
        lines.push("");
    } catch (_) {}

    if (typeof firebase === 'undefined') {
        lines.push("❌ مكتبة Firebase غير محمّلة.");
        finishDiagnostics(lines, btnElement, orig);
        return;
    }
    lines.push("✅ Firebase محمّلة.");
    if (!db) { lines.push("❌ لم تتم تهيئة قاعدة البيانات."); finishDiagnostics(lines,btnElement,orig); return; }
    lines.push("✅ قاعدة البيانات جاهزة.");
    lines.push(navigator.onLine ? "✅ الإنترنت متصل." : "❌ لا يوجد إنترنت!");

    try {
        const snap = await db.collection("menu_items").limit(1).get({ source:'server' });
        lines.push("✅ القراءة من السحابة تعمل (" + (snap.empty ? "0" : "1+") + " أصناف).");
    } catch (err) {
        lines.push("❌ القراءة فشلت:\n" + translateFirestoreError(err));
        finishDiagnostics(lines,btnElement,orig); return;
    }

    // 🆕 فحص محدد لاستعلام الفواتير (نفس الاستعلام الحقيقي المسؤول عن
    // "مبيعات اليوم" بالأدمن) - يكشف لو فيه مشكلة بترتيب النتائج
    // (orderBy) تمنع وصول البيانات لأي جهاز جديد ما عنده كاش محلي
    try {
        const ordSnap = await db.collection("completed_orders")
            .orderBy("createdTimestamp", "desc").limit(5).get({ source: 'server' });
        lines.push("✅ قراءة الفواتير (مرتبة) تعمل (" + ordSnap.size + " نتيجة).");

        // 🆕 فحص دقيق: نبيّن تاريخ "اليوم" المحسوب بهذا الجهاز تحديداً،
        // وآخر تاريخ فعلي موجود بأحدث فاتورة بالسحابة - لو مختلفين، هذا
        // سبب ظهور "0 مبيعات" بجهاز معيّن رغم إن البيانات موجودة فعلاً
        const todayHere = getTodayString();
        lines.push("📅 تاريخ اليوم المحسوب بهذا الجهاز: " + todayHere);
        if (!ordSnap.empty) {
            const latestData = ordSnap.docs[0].data();
            const latestOrderDate = latestData.dateDate;
            lines.push("📅 تاريخ آخر فاتورة (حسب ساعة الكاشير وقت الحفظ): " + (latestOrderDate || "غير محدد"));

            // 🆕 الدليل القاطع: نقارن هذا التاريخ (اللي حسبته ساعة جهاز
            // الكاشير بنفسه) مع الوقت الحقيقي اللي وصلت فيه هذي الفاتورة
            // فعلياً لسيرفر جوجل (مستقل 100% عن أي جهاز) - لو مختلفين،
            // هذا دليل قاطع إن ساعة جهاز الكاشير غلط، مو مشكلة تانية
            if (latestData.serverReceivedAt) {
                const serverDate = latestData.serverReceivedAt.toDate();
                const serverDateStr = getBusinessDayString(serverDate);
                lines.push("🌍 نفس الفاتورة حسب ساعة سيرفر جوجل الحقيقية (مستقلة عن أي جهاز): " + serverDateStr);
                if (latestOrderDate && serverDateStr !== latestOrderDate) {
                    lines.push("🔴 دليل قاطع: ساعة/تاريخ جهاز الكاشير غلط بمقدار " +
                        "يوم على الأقل! السيرفر يقول الفاتورة وصلت بتاريخ " +
                        serverDateStr + "، بس جهاز الكاشير سجّلها بتاريخ " +
                        latestOrderDate + ". لازم تصحيح تاريخ/ساعة جهاز " +
                        "الكاشير نفسه (مو الموبايل).");
                } else {
                    lines.push("✅ تاريخ جهاز الكاشير مطابق تماماً لسيرفر جوجل - ساعته سليمة.");
                }
            }

            if (latestOrderDate && latestOrderDate !== todayHere) {
                lines.push("⚠️ التاريخين مختلفين! هذا سبب ظهور صفر مبيعات " +
                    "بهذا الجهاز - تأكد من ضبط التاريخ/التوقيت بجهازك صحيح.");
            }
        }

        // كم طلب موجود بالكاش المحلي حالياً، وكم منهم يطابق تاريخ اليوم
        const localAll = getData('sys_completed_orders') || [];
        const localToday = localAll.filter(o => o.dateDate === todayHere);
        lines.push("💾 إجمالي الفواتير بالكاش المحلي بهذا الجهاز: " + localAll.length);
        lines.push("💾 منها بتاريخ اليوم (" + todayHere + "): " + localToday.length);
    } catch (err) {
        lines.push("❌ قراءة الفواتير المرتبة فشلت (هذا سبب عدم ظهور " +
            "مبيعات اليوم بجهاز جديد):\n" + translateFirestoreError(err));
    }

    // 🛠️ إصلاح جذري: اختبار الكتابة كان يستخدم طلب REST خام بمفتاح API
    // بس، بدون رمز تسجيل الدخول المجهول - هذا يفشل دائماً بـ403 (قواعد
    // الحماية تشترط request.auth != null) حتى لو كتابة التطبيق الحقيقي
    // (عبر SDK المصادق) تعمل تماماً بشكل طبيعي. هذا كان يعطي "إنذار كاذب"
    // مربك وغير مرتبط فعلياً بمشكلة "مبيعات اليوم". الحل: نختبر الكتابة
    // بنفس الطريقة اللي يستخدمها التطبيق الحقيقي (SDK مع مصادقة صحيحة).
    let writeOk = false;
    try {
        await db.collection('system_store').doc('_diag').set(
            { content: 'diag', ts: Date.now() }, { merge: true }
        );
        writeOk = true;
        lines.push("✅ الكتابة تعمل!");
    } catch (err) {
        lines.push("❌ الكتابة مرفوضة:\n" + translateFirestoreError(err));
    }

    lines.push("\n═══ الخلاصة ═══");
    lines.push(writeOk ? "🎉 كل شيء سليم!" : "⚠️ توجد مشكلة في الكتابة — راجع Firestore Rules.");
    finishDiagnostics(lines, btnElement, orig);
}

async function repairCloudSync(btnElement) {
    if (!confirm("سيُعاد ضبط المزامنة وتحديث الصفحة. هل تريد المتابعة؟")) return;
    let orig = '';
    if (btnElement) {
        orig = btnElement.innerHTML;
        btnElement.innerHTML = '⏳ إصلاح...';
        btnElement.disabled  = true;
    }
    localStorage.setItem('mim89_disable_persistence', '1');
    if (db) {
        try { await db.disableNetwork(); } catch (_) {}
        try { await db.enableNetwork();  } catch (_) {}
    }
    alert("✅ تم — سيُعاد تحميل الصفحة.");
    location.reload();
}

function finishDiagnostics(lines, btnElement, originalText) {
    if (btnElement) { btnElement.innerHTML = originalText; btnElement.disabled = false; }
    alert("🩺 نتيجة الفحص:\n\n" + lines.join("\n"));
}

async function testPrintBridge(btnElement) {
    let orig = '';
    if (btnElement) {
        orig = btnElement.innerHTML;
        btnElement.innerHTML = '⏳ فحص...';
        btnElement.disabled  = true;
    }
    try {
        const controller = new AbortController();
        const to = setTimeout(() => controller.abort(), 4000);
        const resp = await fetch(getPrintBridgeUrl(), { signal: controller.signal });
        clearTimeout(to);
        if (resp.ok) {
            const data = await resp.json();
            alert('✅ الجسر يعمل!\n\nطابعة الكاشير: ' +
                (data.printers && data.printers.cashier ? data.printers.cashier : '-') +
                '\nطابعة المطبخ: ' +
                (data.printers && data.printers.kitchen ? data.printers.kitchen : '-'));
        } else {
            alert('⚠️ الجسر رد برمز ' + resp.status);
        }
    } catch (_) {
        alert('❌ الجسر غير متاح من هذا الجهاز.\n\n' +
            '• الجسر يشتغل فقط على كمبيوتر المطعم، فالفحص من الموبايل أو من جهاز ثاني ما ينفع.\n' +
            '• تأكد أن برنامج الجسر مشغّل.\n' +
            '• العنوان الحالي: ' + getPrintBridgeUrl());
    } finally {
        if (btnElement) { btnElement.innerHTML = orig; btnElement.disabled = false; }
    }
}

async function runTestPrint(btnElement) {
    let orig = '';
    if (btnElement) {
        orig = btnElement.innerHTML;
        btnElement.innerHTML = '⏳ طباعة اختبار...';
        btnElement.disabled  = true;
    }
    const testLines = [
        { text: 'MIM89 FAST FOOD',     size:'big',    align:'center', bold:true },
        { separator: 'dash' },
        { text: 'صفحة اختبار الطباعة', size:'normal', align:'center' },
        { text: '#TEST',               size:'huge',   align:'center', bold:true },
        { separator: 'solid' },
        { text: 'شاورما صاج  × 2',    size:'normal', align:'right', bold:true },
        { text: 'وجبة بركر  × 1',     size:'normal', align:'right', bold:true },
        { separator: 'dash' },
        { text: 'المجموع: 12,000 د.ع', size:'big',   align:'right', bold:true },
        { separator: 'dash' },
        { text: 'الطباعة تعمل ✓',     size:'normal', align:'center', bold:true }
    ];
    const payload = {
        jobs: [
            { printer:'cashier', lines:testLines, openDrawer:false },
            { printer:'kitchen', lines:testLines, openDrawer:false }
        ]
    };
    try {
        const resp   = await fetch(getPrintBridgeUrl(), {
            method:  'POST',
            headers: { 'Content-Type':'application/json' },
            body:    JSON.stringify(payload)
        });
        const result = await resp.json();
        const details = (result.results||[]).map(r => (r.ok?'✅ ':'❌ ') + r.message).join('\n');
        alert(result.success
            ? '✅ نجحت الطباعة!\n\n' + details
            : '⚠️ نتيجة الاختبار:\n\n' + details);
    } catch (_) {
        alert('❌ تعذّر الوصول للجسر.\nتأكد أنه مشغّل.');
    } finally {
        if (btnElement) { btnElement.innerHTML = orig; btnElement.disabled = false; }
    }
}

/* ==========================================
   💾 النسخ الاحتياطي
   ========================================== */
function exportFullSystemBackup() {
    try {
        const backup = {
            version:         "v32.0-MIM89",
            backupDate:      new Date().toLocaleString('ar-IQ'),
            timestamp:       Date.now(),
            categories:      getData('sys_categories'),
            items:           getData('sys_items'),
            inventory:       getData('sys_inventory'),
            customers:       getData('sys_customers'),
            drivers:         getData('sys_drivers'),
            cashiers:        getData('sys_cashiers'),
            expenses:        getData('sys_expenses'),
            salaries:        getData('sys_salaries'),
            completedOrders: getData('sys_completed_orders'),
            passwords:       getData('sys_passwords')
        };

        const jsonText = JSON.stringify(backup, null, 2);
        const blob     = new Blob([jsonText], { type:'application/json;charset=utf-8' });
        const url      = URL.createObjectURL(blob);
        const a        = document.createElement('a');
        a.href         = url;
        a.download     = 'MIM89_BACKUP_' + getTodayString() + '.json';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 1500);

        alert("✅ تم تنزيل النسخة الاحتياطية!\n\n" +
            "🍔 الأصناف: " + backup.items.length + "\n" +
            "🧾 الفواتير: " + backup.completedOrders.length);
    } catch (err) {
        alert("⚠️ خطأ: " + err.message);
    }
}

function importFullSystemBackup(fileInput) {
    const file = fileInput.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = e => {
        try {
            const backup = JSON.parse(e.target.result);
            if (backup.items && backup.customers) {
                if (confirm('استرجاع النسخة من ' + (backup.backupDate||'سابق') + '؟')) {
                    if (backup.categories)      setData('sys_categories',      backup.categories);
                    if (backup.items)           localStorage.setItem('sys_items', JSON.stringify(backup.items));
                    if (backup.inventory)       setData('sys_inventory',       backup.inventory);
                    if (backup.customers)       setData('sys_customers',       backup.customers);
                    if (backup.drivers)         setData('sys_drivers',         backup.drivers);
                    if (backup.cashiers)        setData('sys_cashiers',        backup.cashiers);
                    if (backup.expenses)        setData('sys_expenses',        backup.expenses);
                    if (backup.salaries)        setData('sys_salaries',        backup.salaries);
                    if (backup.completedOrders) setData('sys_completed_orders', backup.completedOrders);
                    if (backup.passwords)       setData('sys_passwords',       backup.passwords);
                    refreshActiveUI();
                    alert("🎉 تم الاسترجاع بنجاح!");
                }
            } else {
                alert("❌ الملف غير صالح!");
            }
        } catch (_) {
            alert("❌ خطأ في قراءة الملف!");
        }
    };
    reader.readAsText(file);
}

function renderStorageDiagnostics() {
    const box = document.getElementById('storageDiagBox');
    if (!box) return;
    const u   = getStorageUsage();
    const pct = Math.min(100, Math.round((u.totalBytes / 5242880) * 100));
    const col = pct > 85 ? '#ef4444' : (pct > 60 ? '#f59e0b' : '#10b981');
    const orders = (getData('sys_completed_orders')||[]).length;

    box.innerHTML =
        '<div style="font-weight:900;color:' + col + ';margin-bottom:6px;">' +
        'المساحة: ' + u.totalMB + ' MB (' + pct + '%)</div>' +
        '<div style="background:#0d0d12;border-radius:5px;height:12px;overflow:hidden;margin-bottom:8px;">' +
        '<div style="width:' + pct + '%;height:100%;background:' + col + ';"></div></div>' +
        '<div style="font-size:0.8rem;color:#ccc;">🧾 فواتير محفوظة: <strong>' + orders + '</strong></div>' +
        (pct > 80
            ? '<p style="font-size:0.78rem;color:#ef4444;margin-top:6px;">' +
              '⚠️ الذاكرة شبه ممتلئة — اضغط تنظيف</p>' : '');
}

async function migrateOrdersToCloud(btnElement) {
    if (!db) return alert("⚠️ لا اتصال بالسحابة.");
    const orders = getData('sys_completed_orders') || [];
    if (orders.length === 0) return alert("لا توجد فواتير.");

    if (!confirm("رفع " + orders.length + " فاتورة للسحابة؟")) return;

    let orig = '';
    if (btnElement) { orig = btnElement.innerHTML; btnElement.disabled = true; }

    let done = 0, failed = 0;
    for (let i = 0; i < orders.length; i++) {
        const o  = orders[i];
        const id = String(o.id || ('ORD_' + o.orderNum + '_' + o.createdTimestamp));
        try {
            await db.collection("completed_orders").doc(id).set(o, { merge:true });
            done++;
        } catch (_) { failed++; }
        if (btnElement && i % 5 === 0)
            btnElement.innerHTML = '⏳ ' + (i+1) + ' / ' + orders.length;
    }

    if (btnElement) { btnElement.innerHTML = orig; btnElement.disabled = false; }
    alert(failed === 0
        ? "✅ تم رفع كل الفواتير (" + done + ")."
        : "⚠️ رُفعت " + done + " وفشلت " + failed + ".");
}

function cleanupStorage() {
    const orders   = getData('sys_completed_orders') || [];
    const synced   = orders.filter(o => o._cloudSynced);
    const unsynced = orders.filter(o => !o._cloudSynced);

    if (synced.length <= 150) {
        if (unsynced.length > 0) {
            alert('⚠️ عندك ' + unsynced.length + ' فاتورة لسا ما توصلت السحابة - ' +
                'استخدم "مزامنة فواتير اليوم" بالكاشير أول قبل أي تنظيف.');
        } else {
            alert('✅ ماكو داعي للتنظيف حالياً.');
        }
        return;
    }

    if (!confirm(
        'سيُحذف ' + (synced.length - 150) + ' فاتورة قديمة **مؤكدة الوجود بالسحابة** محلياً.\n' +
        (unsynced.length > 0 ? '🛡️ ' + unsynced.length + ' فاتورة غير مزامنة راح تبقى محفوظة، ما راح تُحذف.\n\n' : '\n') +
        'هل تريد المتابعة؟'
    )) return;

    try {
        const trimmedSynced = synced.slice(0, 150);
        localStorage.setItem('sys_completed_orders', JSON.stringify(unsynced.concat(trimmedSynced)));

        const items = getData('sys_items') || [];
        const light = items.map(it => {
            const c = { ...it };
            if (typeof c.image === 'string' && c.image.startsWith('data:') && c._imageUploaded)
                c.image = '';
            return c;
        });
        localStorage.setItem('sys_items', JSON.stringify(light));
        try { localStorage.removeItem('sys_live_orders'); } catch (_) {}
    } catch (_) {}

    renderStorageDiagnostics();
    alert("✅ تم تنظيف الذاكرة.");
    refreshActiveUI();
}

/* ==========================================
   🌐 المينيو الإلكتروني للزبائن
   ========================================== */
// 🆕🛠️ إصلاح جذري نهائي: أثبت الفحص إن طلبات HTTP العادية (REST) توصل
// بنجاح لخوادم فايرستور حتى على الشبكات اللي تعلّق فيها onSnapshot
// (الاتصال المباشر المستمر) للأبد بدون أي رد - يعني بعض شبكات الموبايل
// تحجب/تعلّق نوع الاتصال المستمر (Streaming) تحديداً، بينما الطلبات
// العادية (طلب - رد - تسكر) تعدّي بدون مشكلة. الحل: بدل الاعتماد على
// اتصال لحظي دائم (onSnapshot)، نستخدم طلب عادي (.get()) نكرره كل مدة
// قصيرة - نفس فكرة تحديث الصفحة يدوياً، بس تلقائي وبالخلفية. هذا يعطي
// تحديثات شبه لحظية (كل 20 ثانية) بدون الاعتماد على اتصال قد يُحجب.
// 🆕🛠️ إصلاح جذري نهائي جداً: تبيّن إن حتى db.collection().get() العادي
// يستخدم نفس القناة الداخلية لمكتبة فايرستور (مو طلب HTTP عادي حقيقي)،
// فيعلّق بنفس طريقة onSnapshot على هذي الشبكة بالذات. الفحص المباشر
// أثبت إن طلب fetch() المتصفحي الصريح لعنوان فايرستور (REST API) هو
// اللي يوصل فعلاً. الحل: نستخدم fetch() مباشرة (بدون المرور بمكتبة
// فايرستور إطلاقاً لجلب البيانات نفسها) مع رمز الدخول المجهول، ونحوّل
// الرد (بصيغة فايرستور الخاصة) لكائنات جافاسكريبت عادية يدوياً.
function firestoreRestValueToJs(value) {
    if (!value || typeof value !== 'object') return null;
    if ('stringValue' in value)  return value.stringValue;
    if ('integerValue' in value) return parseInt(value.integerValue, 10);
    if ('doubleValue' in value)  return value.doubleValue;
    if ('booleanValue' in value) return value.booleanValue;
    if ('nullValue' in value)    return null;
    if ('timestampValue' in value) return value.timestampValue;
    if ('mapValue' in value)    return firestoreRestFieldsToJs((value.mapValue && value.mapValue.fields) || {});
    if ('arrayValue' in value)  return ((value.arrayValue && value.arrayValue.values) || []).map(firestoreRestValueToJs);
    return null;
}
function firestoreRestFieldsToJs(fields) {
    const obj = {};
    Object.keys(fields || {}).forEach(k => { obj[k] = firestoreRestValueToJs(fields[k]); });
    return obj;
}

// 🆕 الاتجاه العكسي: تحويل قيم جافاسكريبت العادية لصيغة فايرستور REST
// الخاصة، حتى نقدر نكتب مستندات (تسجيل عضو VIP مثلاً) بنفس طريقة
// fetch() المباشرة المضمونة، بدل الاعتماد على قناة المكتبة الداخلية
// اللي أثبتنا إنها تتعلق على بعض شبكات الموبايل.
function jsValueToFirestoreRest(value) {
    if (value === null || value === undefined) return { nullValue: null };
    if (typeof value === 'string')  return { stringValue: value };
    if (typeof value === 'boolean') return { booleanValue: value };
    if (typeof value === 'number') {
        return Number.isInteger(value)
            ? { integerValue: String(value) }
            : { doubleValue: value };
    }
    if (Array.isArray(value)) {
        return { arrayValue: { values: value.map(jsValueToFirestoreRest) } };
    }
    if (typeof value === 'object') {
        return { mapValue: { fields: jsObjectToFirestoreRestFields(value) } };
    }
    return { stringValue: String(value) };
}
function jsObjectToFirestoreRestFields(obj) {
    const fields = {};
    Object.keys(obj || {}).forEach(k => { fields[k] = jsValueToFirestoreRest(obj[k]); });
    return fields;
}

const MIM89_FIRESTORE_PROJECT_ID = 'mim89-ff938';

// 🔒 قراءة صلاحية الموظف (staff/{uid}) عبر REST أولاً (يشتغل على شبكات
// الموبايل اللي تعلّق قناة المكتبة)، وبديل SDK لو فشل. يرجّع شكل مشابه لـ DocumentSnapshot.
window.getStaffDocSafe = async function(uid) {
    try {
        const d = await restGetDocument('staff', uid);
        return { exists: !!d, data: () => d || {} };
    } catch (e) {
        console.warn('REST staff lookup failed, trying SDK:', e);
        const snap = await Promise.race([
            db.collection('staff').doc(uid).get(),
            new Promise((_, rej) => setTimeout(() => rej(new Error('انتهت مهلة الاتصال')), 12000))
        ]);
        return snap;
    }
};

// 🆕 قراءة مستند وحيد مباشرة عبر REST (بدون قناة المكتبة الداخلية).
// يرجّع null لو المستند غير موجود (404)، أو يرمي خطأ لأي مشكلة ثانية.
async function restGetDocument(collection, docId) {
    if (!auth.currentUser) await ensureAnonymousSignedIn();
    const token = await auth.currentUser.getIdToken();
    const url = 'https://firestore.googleapis.com/v1/projects/' + MIM89_FIRESTORE_PROJECT_ID +
        '/databases/(default)/documents/' + collection + '/' + encodeURIComponent(docId);
    const res = await fetch(url, { headers: { 'Authorization': 'Bearer ' + token } });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    return firestoreRestFieldsToJs(data.fields);
}

// 🆕 كتابة/تحديث مستند وحيد مباشرة عبر REST. merge=true يحدّث الحقول
// المذكورة بس (زي set(...,{merge:true})), merge=false يستبدل المستند
// بالكامل (زي set() العادي).
async function restSetDocument(collection, docId, data, merge) {
    if (!auth.currentUser) await ensureAnonymousSignedIn();
    const token = await auth.currentUser.getIdToken();
    let url = 'https://firestore.googleapis.com/v1/projects/' + MIM89_FIRESTORE_PROJECT_ID +
        '/databases/(default)/documents/' + collection + '/' + encodeURIComponent(docId);
    if (merge) {
        const maskParams = Object.keys(data)
            .map(k => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&');
        url += '?' + maskParams;
    }
    const res = await fetch(url, {
        method: 'PATCH',
        headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: jsObjectToFirestoreRestFields(data) })
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return true;
}

// 🆕 استعلام بسيط (حقل = قيمة) مباشرة عبر REST - بديل عن
// db.collection().where().get() اللي يعلّق على نفس الشبكات المتأثرة
window.restQueryByField = async function(collection, field, value, limitCount, op) {
    if (!auth.currentUser) await ensureAnonymousSignedIn();
    const token = await auth.currentUser.getIdToken();
    const url = 'https://firestore.googleapis.com/v1/projects/' + MIM89_FIRESTORE_PROJECT_ID +
        '/databases/(default)/documents:runQuery';
    const body = {
        structuredQuery: {
            from:  [{ collectionId: collection }],
            where: {
                fieldFilter: {
                    field: { fieldPath: field },
                    op: op || 'EQUAL',
                    value: jsValueToFirestoreRest(value)
                }
            },
            limit: limitCount || 100
        }
    };
    const res = await fetch(url, {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const rows = await res.json();
    return (rows || [])
        .filter(r => r.document)
        .map(r => {
            const docId = r.document.name.split('/').pop();
            return { id: docId, ...firestoreRestFieldsToJs(r.document.fields) };
        });
};

// 🆕 زيادة حقل رقمي بمستند بمقدار ثابت، بشكل ذرّي (بدون قراءة القيمة
// الحالية أولاً) - يمنع فقدان زيارات لو زبونين فتحوا المينيو بنفس اللحظة
// بالضبط. يدعم حقل متداخل بصيغة "map.subfield" (مثلاً لعدّاد يومي).
window.restIncrementField = async function(collection, docId, fieldPath, amount) {
    if (!auth.currentUser) await ensureAnonymousSignedIn();
    const token = await auth.currentUser.getIdToken();
    const url = 'https://firestore.googleapis.com/v1/projects/' + MIM89_FIRESTORE_PROJECT_ID +
        '/databases/(default)/documents:commit';
    const docPath = 'projects/' + MIM89_FIRESTORE_PROJECT_ID +
        '/databases/(default)/documents/' + collection + '/' + docId;
    const body = {
        writes: [{
            transform: {
                document: docPath,
                fieldTransforms: [{
                    fieldPath: fieldPath,
                    incrementValue: { integerValue: String(amount || 1) }
                }]
            }
        }]
    };
    const res = await fetch(url, {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return true;
};

// 🆕 عدّاد زوار المينيو الإلكتروني - يزيد بمجرد ما أي زبون يفتح الصفحة،
// إجمالي كلي + عدّاد يومي منفصل (يبان بلوحة الأدمن). لا يحسب أي زيارة من
// أجهزة الكاشير/الأدمن نفسها (بس صفحة المينيو العامة).
async function incrementMenuVisitCounter() {
    const today = getTodayString();
    try {
        await restIncrementField('system_counters', 'menu_visits', 'total', 1);
        await restIncrementField('system_counters', 'menu_visits', 'byDate.' + today, 1);
    } catch (e) {
        // 🆕🛠️ إصلاح خطأ صامت خطير: زيادة حقل بطريقة "transform" تتطلب
        // إن المستند يكون موجود مسبقاً بفايرستور - وهذا المستند
        // (system_counters/menu_visits) ما انسوى أبداً، فكل محاولة زيادة
        // كانت تفشل بصمت من أول يوم (نفس سبب "العداد يضل صفر رغم زيارات
        // حقيقية"). الحين، أول فشل يُنشئ المستند بقيمه الابتدائية، وبعدها
        // الزيادة العادية تشتغل طبيعي بكل زيارة لاحقة.
        console.warn('⚠️ فشلت الزيادة المباشرة، جاري إنشاء المستند:', e);
        try {
            const existing = await restGetDocument('system_counters', 'menu_visits');
            const newTotal = (existing ? cleanPrice(existing.total) : 0) + 1;
            const byDate   = (existing && existing.byDate) || {};
            byDate[today]  = cleanPrice(byDate[today]) + 1;
            await restSetDocument('system_counters', 'menu_visits',
                { total: newTotal, byDate: byDate }, false);
        } catch (e2) {
            console.warn('⚠️ فشل إنشاء/تحديث عدّاد الزيارات نهائياً:', e2);
        }
    }
}

async function fetchPublicMenuItemsOnce() {
    window.mim89FetchAttempts = (window.mim89FetchAttempts || 0) + 1;
    if (!auth) return false;
    try {
        // ننتظر لين يصير عندنا مستخدم مسجّل دخول مجهول (لازم للحصول على
        // رمز دخول Bearer يقبله فايرستور حسب قواعد الحماية الحالية)
        if (!auth.currentUser) {
            try { await firebaseAuthReadyPromise; } catch (_) {}
        }
        if (!auth.currentUser) return false;

        const token = await auth.currentUser.getIdToken();
        let allDocs = [];
        let pageToken = '';
        do {
            const url = 'https://firestore.googleapis.com/v1/projects/' + MIM89_FIRESTORE_PROJECT_ID +
                '/databases/(default)/documents/menu_items?pageSize=300' +
                (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : '');
            const res = await fetch(url, { headers: { 'Authorization': 'Bearer ' + token } });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const data = await res.json();
            (data.documents || []).forEach(doc => {
                const docId  = doc.name.split('/').pop();
                const fields = firestoreRestFieldsToJs(doc.fields);
                allDocs.push({ ...fields, docId, id: fields.id || docId });
            });
            pageToken = data.nextPageToken || '';
        } while (pageToken);

        if (allDocs.length === 0) return false;

        window.lastMenuLoadError = null;
        // 🆕🛠️ نحفظ بالذاكرة المؤقتة أولاً (ما تمتلئ أبداً بنفس طريقة
        // localStorage) - هذا يضمن عرض المينيو فوراً حتى لو فشل الحفظ
        // الدائم بالأسفل لأي سبب
        window.mim89PublicMenuItemsCache = allDocs;
        try {
            localStorage.setItem('sys_items', JSON.stringify(allDocs));
        } catch (storageErr) {
            // 🆕 غالباً "QuotaExceededError" - ذاكرة المتصفح الدائمة ممتلئة
            // بهذا الجهاز. نحاول نفضي مساحة بمسح أثقل بيانات غير ضرورية
            // للمينيو العام (فواتير، صور قديمة مرفوعة) ونعيد المحاولة مرة
            // وحدة - وإذا فشلت برضو، نكمل ونعرض المينيو من الذاكرة المؤقتة
            // بدون ما نوقف شي، لأن العرض لا يعتمد على نجاح هذا الحفظ إطلاقاً
            console.warn('⚠️ فشل حفظ المينيو بذاكرة الجهاز (على الأغلب ممتلئة):', storageErr);
            try {
                localStorage.removeItem('sys_completed_orders');
                localStorage.removeItem('sys_expenses');
                localStorage.removeItem('sys_salaries');
                localStorage.removeItem('sys_attendance');
                localStorage.removeItem('sys_audit_log');
                localStorage.setItem('sys_items', JSON.stringify(allDocs));
            } catch (_) {
                // فشلت حتى بعد التنظيف - نتجاهل ونكمل بالعرض من الذاكرة المؤقتة فقط
            }
        }
        renderPublicMenuUI();
        return true;
    } catch (err) {
        console.warn('⚠️ فشل جلب المينيو العام:', err);
        window.lastMenuLoadError = (err && err.message) ? err.message : String(err);
        renderPublicMenuUI();
        return false;
    }
}

function setupPublicMenuRealtimeListener() {
    if (!db) {
        // 🆕🛠️ إصلاح جذري خطير جداً: لو مكتبة فايربيس نفسها ما تحمّلت
        // (db = null - يصير مثلاً لو خوادم gstatic.com محجوبة أو بطيئة
        // جداً بشبكة الزبون تحديداً)، كان الكود يرسم "جاري التحميل" مرة
        // وحدة بس ويسكت للأبد - صفر رسالة خطأ، صفر إعادة محاولة.
        window.lastMenuLoadError = 'no-firebase: مكتبة الاتصال بالسحابة ' +
            '(Firebase) ما تحمّلت بهذا الجهاز/الشبكة.';
        renderPublicMenuUI();
        setTimeout(setupPublicMenuRealtimeListener, 8000);
        return;
    }

    // أول جلب فوري، وبعدها تكرار كل 20 ثانية طول ما الصفحة مفتوحة -
    // طلبات قصيرة منفصلة (مو اتصال مستمر) فتشتغل حتى على الشبكات اللي
    // تحجب الاتصال المباشر الدائم
    fetchPublicMenuItemsOnce();
    if (window.mim89MenuPollInterval) clearInterval(window.mim89MenuPollInterval);
    window.mim89MenuPollInterval = setInterval(fetchPublicMenuItemsOnce, 20000);

    // تحديث فوري إضافي فور ما الزبون يرجع يفتح التبويب (بعد ما كان بتطبيق ثاني مثلاً)
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) fetchPublicMenuItemsOnce();
    });
}

// 🆕 شريط تشخيص مخفي تماماً بشكل افتراضي - ما يشوفه أي زبون عادي إطلاقاً.
// يظهر بس لو ضغط أحد بإصبعه بثبات على الشاشة لمدة 3 ثواني كاملة (اختبار
// فني مقصود، ما يصير بالصدفة أبداً بالاستخدام العادي)
function startHiddenDiagnosticBar() {
    try {
        const bar = document.createElement('div');
        bar.id = 'mim89DiagBar';
        bar.style.cssText =
            'position:fixed;top:2px;left:2px;right:2px;z-index:999999;font-size:10px;' +
            'color:#0f0;font-family:monospace;direction:ltr;background:rgba(0,0,0,0.85);' +
            'padding:5px 8px;border-radius:5px;pointer-events:none;display:none;' +
            'white-space:pre-wrap;line-height:1.6;text-align:center;';
        document.body.appendChild(bar);

        const startTs = Date.now();
        setInterval(() => {
            const secs = Math.floor((Date.now() - startTs) / 1000);
            let itemsCount = 'err';
            try { itemsCount = (JSON.parse(localStorage.getItem('sys_items') || '[]')).length; }
            catch (_) {}
            bar.innerText =
                't=' + secs + 's fb=' + (typeof firebase !== 'undefined' ? '1' : '0') +
                ' db=' + (typeof db !== 'undefined' && db ? '1' : '0') +
                ' auth=' + (typeof auth !== 'undefined' && auth ? '1' : '0') +
                ' cache=' + (window.mim89PublicMenuItemsCache ? window.mim89PublicMenuItemsCache.length : 0) +
                ' authUser=' + ((typeof auth !== 'undefined' && auth && auth.currentUser) ? '1' : '0') +
                ' restTest=' + (window.mim89RestTestResult || 'pending') +
                ' fetchAttempts=' + (window.mim89FetchAttempts || 0) +
                ' items=' + itemsCount +
                ' err=' + (window.lastMenuLoadError || '-');
        }, 1000);

        let pressTimer = null;
        // لا يعمل إلا إذا فُتح الرابط بـ ?diag=1 (للفحص الفني فقط) - الزبائن والكاشير لا يرونه أبداً
        const diagOn = /[?&]diag=1(&|$)/.test(location.search);
        const startPress = () => {
            if (!diagOn) return;
            pressTimer = setTimeout(() => {
                bar.style.display = (bar.style.display === 'none') ? 'block' : 'none';
            }, 3000);
        };
        const cancelPress = () => { if (pressTimer) clearTimeout(pressTimer); };
        document.addEventListener('touchstart', startPress, { passive: true });
        document.addEventListener('touchend', cancelPress);
        document.addEventListener('touchmove', cancelPress);
        document.addEventListener('mousedown', startPress);
        document.addEventListener('mouseup', cancelPress);
    } catch (_) {}
}

async function loadPublicMenu() {
    startHiddenDiagnosticBar();

    // 🆕 عدّاد زوار المينيو - مرة وحدة بس لكل جلسة تبويب (حتى لو الصفحة
    // أعادت تشغيل بعض الأكواد لأي سبب، ما يتكرر العدّ)
    if (!sessionStorage.getItem('mim89_visit_counted')) {
        sessionStorage.setItem('mim89_visit_counted', '1');
        incrementMenuVisitCounter();
    }

    // 🆕 اختبار مستقل تماماً عن مكتبة فايربيس: طلب HTTP عادي مباشر لعنوان
    // فايرستور (REST API) - يوضح هل الشبكة تحجب نطاق فايرستور بالكامل، أو
    // بس البروتوكول الخاص اللي تستخدمه المكتبة (WebChannel/Streaming)
    (async () => {
        try {
            const ctrl = new AbortController();
            const to = setTimeout(() => ctrl.abort(), 8000);
            await fetch(
                'https://firestore.googleapis.com/v1/projects/mim89-ff938/databases/(default)/documents/menu_items',
                { mode: 'cors', signal: ctrl.signal }
            );
            clearTimeout(to);
            window.mim89RestTestResult = 'reached';
        } catch (e) {
            window.mim89RestTestResult = (e && e.name === 'AbortError') ? 'blocked/timeout' : ('error:' + e.message);
        }
    })();

    // 🆕 قيم افتراضية محلية بس للحقول اللي المينيو العام فعلاً يحتاجها -
    // ريثما توصل بيانات السحابة الحقيقية عبر المستمعين اللحظيين تحت.
    // (لا سحب فواتير، لا صرفيات، لا رواتب، لا كلمات مرور - المينيو العام
    // ما إله أي داعي يشوف أو يخزّن أي من هذي البيانات بمتصفح الزبون)
    if (!localStorage.getItem('sys_items'))
        localStorage.setItem('sys_items', JSON.stringify([]));
    if (!localStorage.getItem('sys_categories'))
        localStorage.setItem('sys_categories', JSON.stringify(DEFAULT_DATA.categories));
    if (!localStorage.getItem('sys_working_hours'))
        localStorage.setItem('sys_working_hours', JSON.stringify({ open:"10:00", close:"23:59", enabled:false }));
    if (!localStorage.getItem('sys_areas'))
        localStorage.setItem('sys_areas', JSON.stringify(DEFAULT_DATA.deliveryAreas));
    if (!localStorage.getItem('sys_out_of_stock'))
        localStorage.setItem('sys_out_of_stock', JSON.stringify([]));
    if (!localStorage.getItem('sys_coupons'))
        localStorage.setItem('sys_coupons', JSON.stringify([]));
    if (!localStorage.getItem('sys_menu_announcement'))
        localStorage.setItem('sys_menu_announcement', JSON.stringify(DEFAULT_DATA.menuAnnouncement));

    // 🛠️ إصلاح جذري مهم جداً: كان هذا يفعّل مستمع المينيو فوراً بدون ما
    // ينتظر اكتمال تسجيل الدخول المجهول. لو الشبكة بطيئة شوي (خصوصاً أول
    // زيارة على جهاز ما سجّل دخول مجهول فيه قبل)، أول محاولة قراءة تنرفض
    // بصمت من قواعد الحماية، والمستمع "يموت" ولا يعيد المحاولة تلقائياً -
    // فيضل الزبون عالق على "جاري تحميل المينيو" للأبد. الحين ننتظر اكتمال
    // تسجيل الدخول أولاً قبل ما نحاول نقرا أي شي من قاعدة البيانات.
    try { await firebaseAuthReadyPromise; } catch (_) {}

    setupPublicMenuRealtimeListener();     // مينيو (لحظي وخفيف)
    setupCategoriesRealtimeSync();         // أقسام (لحظي وخفيف)
    setupPublicSettingsRealtimeSync();     // إعدادات عامة خفيفة (لحظي، بلا استعلامات دورية)

    if (typeof renderStatusBadge === 'function') renderStatusBadge();
}

// 🆕 بانر إعلاني بالمينيو الإلكتروني - يتحكم فيه الأدمن بالكامل (نص، عرض/إخفاء)
function buildMenuAnnouncementHtml(ann) {
    const esc = t => String(t === undefined || t === null ? '' : t)
        .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    const themes = {
        gold:  { bg: 'linear-gradient(135deg,#1a1a08,#0d0d11)', border: '#ffd700', title: '#ffd700', accent: '#fbbf24' },
        red:   { bg: 'linear-gradient(135deg,#2a0a0a,#0d0d11)', border: '#ef4444', title: '#ff6b6b', accent: '#fca5a5' },
        green: { bg: 'linear-gradient(135deg,#08200f,#0d0d11)', border: '#10b981', title: '#34d399', accent: '#6ee7b7' },
        blue:  { bg: 'linear-gradient(135deg,#08162a,#0d0d11)', border: '#38bdf8', title: '#7dd3fc', accent: '#bae6fd' }
    };
    const t = themes[ann.theme] || themes.gold;
    const phones = [ann.phone1, ann.phone2].filter(Boolean);
    const telHref = ann.phone1 ? 'tel:' + String(ann.phone1).replace(/[^0-9+]/g, '') : '';
    return '<div style="background:' + t.bg + ';border:2px solid ' + t.border + ';border-radius:14px;' +
        'margin:10px 12px;padding:16px 14px;text-align:center;">' +
        '<div style="font-size:1.15rem;font-weight:900;color:' + t.title + ';margin-bottom:4px;">' + esc(ann.title) + '</div>' +
        (ann.subtitle ? '<div style="font-size:0.82rem;color:#ddd;margin-bottom:8px;line-height:1.6;">' + esc(ann.subtitle) + '</div>' : '') +
        (phones.length ? '<div style="font-size:0.8rem;color:' + t.accent + ';font-weight:900;">📞 للحجز والاستفسار: ' +
            phones.map(esc).join(' — ') + '</div>' : '') +
        ((ann.callBtn && telHref) ? '<a href="' + telHref + '" style="display:inline-block;margin-top:10px;padding:8px 22px;' +
            'background:' + t.border + ';color:#000;font-weight:900;border-radius:20px;text-decoration:none;">📞 اتصل الآن</a>' : '') +
        '</div>';
}

// 🆕 بانر إعلاني بالمينيو الإلكتروني - يتحكم فيه الأدمن بالكامل (نص، لون، فترة، عرض/إخفاء)
function renderMenuAnnouncementBanner() {
    const banner = document.getElementById('menuAnnouncementBanner');
    if (!banner) return;

    const ann = getData('sys_menu_announcement') || DEFAULT_DATA.menuAnnouncement;
    const today = (typeof getTodayString === 'function') ? getTodayString() : '';
    const outOfRange = (ann.fromDate && today && today < ann.fromDate) ||
                       (ann.toDate   && today && today > ann.toDate);
    if (!ann.enabled || !ann.title || outOfRange) {
        banner.style.display = 'none';
        banner.innerHTML = '';
        return;
    }

    banner.style.display = 'block';
    banner.innerHTML = buildMenuAnnouncementHtml(ann);
}

function renderPublicMenuUI() {
    const categories     = getData('sys_categories');
    // 🆕🛠️ إصلاح جذري جداً: كنا نعتمد فقط على localStorage كمصدر للأصناف -
    // لو ذاكرة المتصفح الدائمة (localStorage) ممتلئة بهذا الجهاز (يصير
    // بعد استخدام طويل أو كثرة صور محفوظة)، محاولة الحفظ ترمي خطأ
    // "QuotaExceededError" ويتوقف كل شي قبل حتى ما نعرض المينيو - رغم إن
    // البيانات فعلاً وصلت من السحابة بنجاح! الحين نحتفظ بنسخة إضافية
    // بالذاكرة المؤقتة (متغيّر جافاسكريبت عادي، ما يمتلئ زي localStorage)
    // ونعتمد عليها أولاً للعرض، بغض النظر هل نجح الحفظ الدائم أو لا.
    const items = (window.mim89PublicMenuItemsCache || getData('sys_items') || [])
        .filter(i => !i.hiddenFromPublicMenu);
    const navContainer   = document.getElementById('categoriesNav');
    const sectionsContainer = document.getElementById('menuSections');
    if (!navContainer || !sectionsContainer) return;

    renderMenuAnnouncementBanner();

    navContainer.innerHTML    = '';
    sectionsContainer.innerHTML = '';

    // 🆕 بطلب صريح ونهائي: لا رسائل تحذيرية، لا زر "إعادة تحميل"، ولا أي
    // تفاصيل تقنية تظهر للزبون إطلاقاً مهما كان السبب - بس مؤشر هادئ بسيط
    // ريثما توصل البيانات. المستمع اللحظي (مع إعادة المحاولة اللا نهائية
    // الصامتة بالخلفية أعلاه) يعيد رسم الصفحة تلقائياً فور وصول البيانات
    // بدون أي تدخل من الزبون. أي رسالة تشخيصية (window.lastMenuLoadError)
    // تبقى محفوظة بالخلفية فقط للمطوّر - ما تُعرض بالواجهة أبداً.
    if (!items || items.length === 0) {
        sectionsContainer.innerHTML =
            '<div style="text-align:center;padding:70px 20px;color:#999;">' +
            '<div style="font-size:2.2rem;margin-bottom:10px;">⏳</div>' +
            '<div style="font-weight:900;">جاري تحضير المينيو...</div>' +
            '</div>';
        return;
    }

    const allBtn = document.createElement('button');
    allBtn.className = 'category-tab active';
    allBtn.innerText  = 'الكل 🍔';
    allBtn.onclick    = () => filterCategory('all', allBtn);
    navContainer.appendChild(allBtn);

    categories.forEach(cat => {
        // 🆕 قسم مخصص للكاشير فقط (hiddenFromPublicMenu على القسم نفسه)
        // - يضل شغّال عادي بالكاشير، بس ما يظهر إطلاقاً بالمينيو الإلكتروني
        if (cat.hiddenFromPublicMenu) return;
        const btn      = document.createElement('button');
        btn.className  = 'category-tab';
        btn.innerText  = cat.name;
        btn.onclick    = () => filterCategory(cat.id, btn);
        navContainer.appendChild(btn);

        const catItems = items.filter(i =>
            getItemCategory(i) === cleanPrice(cat.id) && !i.isPaused
        );
        catItems.sort((a,b) => cleanPrice(a.price) - cleanPrice(b.price));

        if (catItems.length > 0) {
            const sec = document.createElement('div');
            sec.className = 'menu-section';
            sec.id = 'cat_' + cat.id;
            sec.setAttribute('data-category', cat.id);

            sec.innerHTML =
                '<h2 class="section-title">' + cat.name + '</h2>' +
                '<div class="items-grid">' +
                catItems.map(item => {
                    const isOut = isItemOutOfStock(item.id);
                    return '<div class="item-card' + (isOut ? ' sold-out' : '') + '">' +
                        (isOut ? '<span class="sold-out-badge">نافذ 🚫</span>' : '') +
                        '<img src="' + (item.image||item.img||'') +
                        '" alt="' + item.name + '" class="item-img" ' +
                        (isOut ? '' : 'onclick="openItemCustomizationModal(\'' + item.id + '\')"') +
                        ' onerror="this.style.display=\'none\'">' +
                        '<div class="item-details">' +
                        '<h3 class="item-name" ' +
                        (isOut ? '' : 'onclick="openItemCustomizationModal(\'' + item.id + '\')"') + '>' +
                        item.name + '</h3>' +
                        '<p class="item-desc">' + (item.ingredients||item.desc||'') + '</p>' +
                        '<div class="item-footer">' +
                        '<span class="item-price">' +
                        (isMenuPriceHiddenFor(item) ? '' : cleanPrice(item.price).toLocaleString('ar-IQ') + ' د.ع') + '</span>' +
                        (isOut ? ''
                            : '<button class="add-cart-btn" ' +
                              'onclick="openItemCustomizationModal(\'' + item.id + '\')">+</button>') +
                        '</div></div></div>';
                }).join('') +
                '</div>';
            sectionsContainer.appendChild(sec);
        }
    });
}

function filterCategory(catId, btnElement) {
    document.querySelectorAll('.category-tab').forEach(b => b.classList.remove('active'));
    if (btnElement) btnElement.classList.add('active');
    document.querySelectorAll('.menu-section').forEach(sec => {
        sec.style.display = (catId === 'all' ||
            sec.getAttribute('data-category') == catId) ? 'block' : 'none';
    });
}

// 💲 إخفاء أسعار الأصناف العادية على مينيو الزبائن (تبقى أسعار العروض/البوكسات ظاهرة)
// أقسام العروض: اللي يحددها الأدمن، وإن ما حدد شي نكتشفها من اسم القسم (عرض / عروض / بوكس)
function getDefaultOfferCatIds() {
    return (getData('sys_categories') || [])
        .filter(c => /عرض|عروض|بوكس|بوكسات|كومبو/.test(String(c.name || '')))
        .map(c => String(c.id));
}
function isItemInOfferCategory(item, cfg) {
    const ids = (cfg && Array.isArray(cfg.offerCats)) ? cfg.offerCats.map(String) : getDefaultOfferCatIds();
    return ids.indexOf(String(item.categoryId)) !== -1;
}

function isMenuPriceHiddenFor(item) {
    const cfg = getData('sys_menu_price_display');
    if (!cfg || Array.isArray(cfg) || !item) return false;
    // توافق مع النسخة القديمة (hideRegular فقط)
    const mode = cfg.mode || (cfg.hideRegular ? 'regular' : 'all');
    const isOffer = !!(item.isCombo || item.comboRefId) || isItemInOfferCategory(item, cfg);
    if (mode === 'everything') return true;                       // كل الأسعار مخفية (حتى العروض)
    if (mode === 'regular')    return !isOffer;                   // العادية مخفية، العروض ظاهرة
    if (mode === 'categories') {                                  // أقسام محددة مخفية
        const ids = (cfg.hiddenCats || []).map(String);
        return ids.indexOf(String(item.categoryId)) !== -1;
    }
    return false;                                                 // all = كل الأسعار ظاهرة
}

window.openItemCustomizationModal = function(itemId) {
    const items = (window.mim89PublicMenuItemsCache && window.mim89PublicMenuItemsCache.length > 0)
        ? window.mim89PublicMenuItemsCache
        : (getData('sys_items') || []);
    let item  = items.find(i =>
        String(i.id) === String(itemId) || cleanPrice(i.id) === cleanPrice(itemId) ||
        String(i.docId) === String(itemId)
    );
    if (!item) {
        console.warn('⚠️ لم يُعثر على الصنف لفتح نافذة التفاصيل. itemId=', itemId);
        return;
    }
    currentDetailItem = item;

    const titleEl = document.getElementById('detailTitle');
    const ingEl   = document.getElementById('detailIngredients');
    const imgEl   = document.getElementById('detailImg');
    if (titleEl) titleEl.innerText = item.name;
    if (ingEl)   ingEl.innerText   = item.ingredients || item.desc || 'وجبة طازجة.';
    if (imgEl) {
        // 🆕🛠️ إصلاح: لو صنف سابق ما كان له صورة، onerror يخفي هذا العنصر
        // نهائياً (display:none) - وبما إن كل الأصناف تستخدم نفس عنصر
        // الصورة بالنافذة، تضل مخفية للأبد حتى لو الصنف الجديد له صورة
        // فعلية. نرجّع إظهارها من جديد قبل ما نحمّل صورة الصنف الحالي.
        imgEl.style.display = '';
        imgEl.src = item.image || item.img || '';
    }

    const normalRadio = document.querySelector('input[name="mealSizeRadio"][value="عادي"]');
    if (normalRadio) normalRadio.checked = true;
    document.querySelectorAll('.extra-item-cb').forEach(cb => cb.checked = false);
    const notesInput = document.getElementById('detailSpecialNotes');
    if (notesInput) notesInput.value = '';

    recalculateItemDetailTotal();
    openModal('itemDetailModal');
};

window.recalculateItemDetailTotal = function() {
    if (!currentDetailItem) return 0;
    let total = cleanPrice(currentDetailItem.price) || 0;
    const selectedSize = document.querySelector('input[name="mealSizeRadio"]:checked');
    if (selectedSize) total += cleanPrice(selectedSize.getAttribute('data-extra-price')) || 0;
    document.querySelectorAll('.extra-item-cb:checked').forEach(cb => {
        total += cleanPrice(cb.getAttribute('data-price')) || 0;
    });
    const priceDisplay = document.getElementById('detailCalculatedPrice');
    if (priceDisplay) priceDisplay.innerText = isMenuPriceHiddenFor(currentDetailItem) ? '' : total.toLocaleString('ar-IQ') + ' د.ع';
    return total;
};

window.addCustomizedItemToCart = function() {
    if (!currentDetailItem) return;
    const finalPrice = recalculateItemDetailTotal();
    const notesArr   = [];
    const selectedSize = document.querySelector('input[name="mealSizeRadio"]:checked')?.value;
    if (selectedSize && selectedSize !== 'عادي') notesArr.push('حجم: ' + selectedSize);
    document.querySelectorAll('.extra-item-cb:checked').forEach(cb =>
        notesArr.push('+ ' + cb.value)
    );
    const customNotes = document.getElementById('detailSpecialNotes')?.value.trim();
    if (customNotes) notesArr.push('ملاحظة: ' + customNotes);

    cart.push({
        id:          currentDetailItem.id,
        name:        currentDetailItem.name,
        price:       cleanPrice(finalPrice),
        qty:         1,
        hidePrice:   isMenuPriceHiddenFor(currentDetailItem),
        customNotes: notesArr.join(' | ')
    });

    updateCartBadge();
    closeModal('itemDetailModal');
};

function updateCartBadge() {
    const count        = cart.reduce((s,i) => s + cleanPrice(i.qty), 0);
    const total        = cart.reduce((s,i) => s + cleanPrice(i.price)*cleanPrice(i.qty), 0);
    const badge        = document.getElementById('cartBadgeCount');
    const floatingTotal = document.getElementById('floatingCartTotal');
    if (badge)        badge.innerText        = count;
    if (floatingTotal) floatingTotal.innerText = cart.some(i => i.hidePrice) ? '' : total.toLocaleString('ar-IQ') + ' د.ع';
}

function openCartModal() {
    renderCartModalItems();
    calculateDeliveryCostPublic();
    if (typeof updateVipNudgeVisibility === 'function') updateVipNudgeVisibility();
    autofillCustomerInfoFromVip();
    openModal('cartModal');
}

// 🆕 تعبئة اسم ورقم الزبون تلقائياً من حساب VIP (لو مسجّل دخول) - بس
// تبقى الحقول قابلة للتعديل الكامل، لأنه ممكن يطلب لشخص ثاني بالبيت
// (يغيّر الاسم أو يحط رقم هاتف مختلف) - ما نقفلها أبداً
function autofillCustomerInfoFromVip() {
    const nameInput  = document.getElementById('custName');
    const phoneInput = document.getElementById('custPhone');
    const hint       = document.getElementById('vipAutofillHint');
    if (!nameInput || !phoneInput) return;

    // لا نعبّي فوق شي كتبه الزبون بنفسه أصلاً بهالجلسة
    if (nameInput.value.trim() || phoneInput.value.trim()) return;

    try {
        const phone = typeof getCurrentVipPhone === 'function' ? getCurrentVipPhone() : null;
        if (!phone) return;

        getLoyaltyMemberInfo(phone).then(member => {
            if (!member) return;
            nameInput.value  = member.name  || '';
            phoneInput.value = member.phone || '';
            if (hint) hint.style.display = 'block';
        }).catch(() => {});
    } catch (_) {}
}

function renderCartModalItems() {
    const container = document.getElementById('cartItemsContainer');
    if (!container) return;
    if (!cart || cart.length === 0) {
        container.innerHTML =
            '<p style="text-align:center;color:#888;padding:18px;">السلة فارغة</p>';
        return;
    }
    container.innerHTML = cart.map((item, idx) =>
        '<div style="display:flex;justify-content:space-between;align-items:center;' +
        'margin-bottom:7px;background:#0d0d11;padding:9px 11px;border-radius:9px;">' +
        '<div>' +
        '<strong style="color:#fff;font-size:0.88rem;">' + item.name + '</strong>' +
        (item.customNotes ? '<div style="font-size:0.72rem;color:#fbbf24;margin-top:2px;">🔹 ' +
            item.customNotes + '</div>' : '') +
        '<small style="color:#fbbf24;display:block;margin-top:2px;">' +
        (item.hidePrice ? '' : (cleanPrice(item.price)*cleanPrice(item.qty)).toLocaleString('ar-IQ') + ' د.ع') + '</small>' +
        '</div>' +
        '<div style="display:flex;gap:8px;align-items:center;">' +
        '<button onclick="changeCartIndexQty(' + idx + ',-1)" ' +
        'style="background:#1e1e28;color:#fbbf24;border:1px solid #333;' +
        'width:28px;height:28px;border-radius:6px;cursor:pointer;font-weight:bold;">−</button>' +
        '<span style="color:#fff;font-weight:bold;">' + item.qty + '</span>' +
        '<button onclick="changeCartIndexQty(' + idx + ',1)" ' +
        'style="background:#f59e0b;color:#000;border:none;' +
        'width:28px;height:28px;border-radius:6px;cursor:pointer;font-weight:bold;">+</button>' +
        '</div></div>'
    ).join('');
}

function changeCartIndexQty(index, change) {
    if (cart[index]) {
        cart[index].qty += change;
        if (cart[index].qty <= 0) cart.splice(index, 1);
    }
    updateCartBadge();
    renderCartModalItems();
    calculateDeliveryCostPublic();
}

function calculateDeliveryCostPublic() {
    const subtotal  = cart.reduce((s,i) => s + cleanPrice(i.price)*cleanPrice(i.qty), 0);
    const orderType = document.getElementById('orderTypeSelect')?.value || 'delivery';
    const selectArea = document.getElementById('custAreaSelect')?.value || '';

    let fee = 0;
    if (orderType === 'delivery') {
        let areas = [];
        try { areas = getData('sys_areas') || []; } catch (_) {}
        const found = areas.find(a => String(a.name) === String(selectArea));
        fee = found ? cleanPrice(found.price) : 2500;
    }

    const subtotalEl  = document.getElementById('subtotalPrice');
    const feeEl       = document.getElementById('deliveryFeePrice');
    const totalEl     = document.getElementById('finalTotalPrice');
    const hasHidden = cart.some(i => i.hidePrice);
    const HIDDEN_TXT = 'يُحدَّد عند التأكيد';
    if (subtotalEl) subtotalEl.innerText = hasHidden ? HIDDEN_TXT : subtotal.toLocaleString('ar-IQ') + ' د.ع';
    if (feeEl)      feeEl.innerText      = (orderType==='delivery' && fee===0)
        ? 'مجاني 🎉' : fee.toLocaleString('ar-IQ') + ' د.ع';
    if (totalEl)    totalEl.innerText    = hasHidden ? HIDDEN_TXT : (subtotal + fee).toLocaleString('ar-IQ') + ' د.ع';
}

function saveOrderLocally(orderData) {
    const orders = getData('sys_live_orders');
    orders.push(orderData);
    setData('sys_live_orders', orders);
}

/* ==========================================
   🔧 دوال مساعدة عامة
   ========================================== */
function openModal(id) {
    const modal = document.getElementById(id);
    if (modal) modal.style.display = 'flex';
}

function closeModal(id) {
    const modal = document.getElementById(id);
    if (modal) modal.style.display = 'none';
}

function showVersionBadge() {
    let el = document.getElementById('mim89StatusBadge');
    if (el) { el.innerText = 'v' + MIM89_APP_VERSION; return; }
    el = document.createElement('div');
    el.id = 'mim89StatusBadge';
    el.style.cssText =
        'position:fixed;bottom:6px;left:6px;z-index:99998;' +
        'background:rgba(16,185,129,0.9);color:#fff;' +
        'font-size:0.66rem;font-weight:800;padding:3px 9px;' +
        'border-radius:7px;pointer-events:none;';
    el.innerText = 'v' + MIM89_APP_VERSION;
    document.body.appendChild(el);
}

function getCustomerHistoryByPhone(phone) {
    if (!phone || phone === '-') return null;
    const cleanPhone = String(phone).replace(/[^0-9]/g,'');
    if (cleanPhone.length < 5) return null;
    const customers = getData('sys_customers') || [];
    return customers.find(c =>
        String(c.phone||'').replace(/\D/g,'') === cleanPhone
    ) || null;
}

function getSystemPassword(type) {
    const sysPasses = getData('sys_passwords') || {};
    return sysPasses[type] || DEFAULT_DATA.passwords[type] || '1234';
}

function calculateItemCost(item) {
    const inventory = getData('sys_inventory');
    if (!item || !Array.isArray(item.recipe)) return 0;
    let totalCost = 0;
    item.recipe.forEach(ingredient => {
        const stockItem = inventory.find(inv =>
            cleanPrice(inv.id) === cleanPrice(ingredient.invId)
        );
        if (stockItem) {
            const q = cleanPrice(stockItem.quantity);
            const uc = cleanPrice(stockItem.costPerUnit) ||
                (q > 0 ? cleanPrice(stockItem.totalPrice)/q : 0);
            totalCost += uc * (parseFloat(ingredient.qty) || 0);
        }
    });
    return totalCost;
}

function deductInventoryFromRecipe(items) {
    if (!Array.isArray(items) || items.length === 0) return;
    let inventory     = getData('sys_inventory') || [];
    const allMenuItems = getData('sys_items')    || [];
    if (inventory.length === 0) return;

    let anyDeducted = false;
    const lowAlerts = [];

    items.forEach(cartItem => {
        let menuItem = allMenuItems.find(m => String(m.id) === String(cartItem.id));
        if (!menuItem)
            menuItem = allMenuItems.find(m =>
                String(m.name).trim() === String(cartItem.name).trim()
            );
        if (!menuItem || !Array.isArray(menuItem.recipe)) return;

        const soldQty = parseFloat(cartItem.qty) || 1;
        menuItem.recipe.forEach(ing => {
            const stockItem = inventory.find(inv =>
                cleanPrice(inv.id) === cleanPrice(ing.invId)
            );
            if (!stockItem) return;
            const perUnit = parseFloat(ing.qty) || 0;
            if (perUnit <= 0) return;
            const deduct  = perUnit * soldQty;
            const before  = parseFloat(stockItem.quantity) || 0;
            const after   = Math.max(0, before - deduct);
            stockItem.quantity   = Math.round(after * 1000) / 1000;
            const q = parseFloat(stockItem.quantity) || 0;
            const uc = cleanPrice(stockItem.costPerUnit) ||
                (before > 0 ? cleanPrice(stockItem.totalPrice)/before : 0);
            stockItem.totalPrice = uc * q;
            anyDeducted = true;

            const minLimit = parseFloat(stockItem.minLimit) || 0;
            if (minLimit > 0 && before > minLimit && stockItem.quantity <= minLimit)
                lowAlerts.push(stockItem.name);
        });
    });

    if (anyDeducted) setData('sys_inventory', inventory);
    if (lowAlerts.length > 0) {
        setTimeout(() => alert(
            '📦 تنبيه المخزن:\n\n• ' + lowAlerts.join('\n• ') +
            '\n\nوصلت للحد الأدنى — أعد التجهيز.'
        ), 1000);
    }
}

// تحديث مؤشر الدليفري المعلق
function refreshPendingDeliveryBadge() {
    const badge = document.getElementById('pendingDeliveryBadge');
    if (!badge) return;
    try {
        // 🛠️ إصلاح: استبعاد طلبات منصات التوصيل - هذي الشارة للكاشير بس،
        // وتخص ذمة السواق الحقيقيين (توصيل كاش يدوي) لا غير
        const n = getUnsettledDeliveryOrders()
            .filter(o => !isPlatformDeliveryName(o.driverName)).length;
        badge.innerText      = n;
        badge.style.display  = n > 0 ? 'inline-block' : 'none';
    } catch (_) {}
}

// تهيئة الكاشير عند تحميل الصفحة
function initCashierPage() {
    initData();

    // 🆕 رقم المتصل التلقائي (ماكرو دروب) - يوصل كرابط ?callerPhone=07xxxxxxxxx
    // لو الكاشير مسجّل دخول أصلاً بنفس الجلسة، ما نفرض تسجيل دخول جديد
    // (كان هذا يكسر تجربة "الرقم يتعبّى تلقائياً وقت المكالمة" تماماً) -
    // نطبّق الرقم مباشرة على الجلسة المفتوحة ونكمل عادي بدون أي مقاطعة
    const urlParams   = new URLSearchParams(location.search);
    const callerPhone = urlParams.get('callerPhone');
    const alreadyLoggedIn = sessionStorage.getItem('active_cashier');

    if (callerPhone && alreadyLoggedIn) {
        window.pendingCallerPhone = callerPhone;
        // نعيد تفعيل بيانات الكاشير المفتوحة من قبل بدون تسجيل دخول جديد
        try { activeCashierUser = JSON.parse(alreadyLoggedIn); } catch (_) {}
        const overlay = document.getElementById('authOverlay');
        if (overlay) overlay.style.display = 'none';
        const app = document.getElementById('cashierMainApp');
        if (app) app.style.display = 'flex';
        loadPosDirectMenu('all');
        loadDriversAndAppDropdowns();
        loadPosDeliveryAreas();
        listenForIncomingOrders();
        prefetchOrderNumber();
        applyIncomingCallerPhone();
    } else {
        // تسجيل دخول عادي - لو فيه رقم متصل وصل بس الجلسة مو مفتوحة،
        // نخزّنه مؤقتاً حتى يتعبّى تلقائياً أول ما يدخل الكاشير رمزه
        if (callerPhone) window.pendingCallerPhone = callerPhone;
        sessionStorage.removeItem('active_cashier');
    }

    // 🆕 استئناف طابور إعادة محاولة طباعة المطبخ لو ضل فيه تذاكر معلّقة
    // من قبل (مثلاً الكاشير حدّث الصفحة أثناء انقطاع الكهرباء)
    setTimeout(() => {
        if (typeof updateKitchenQueueBanner === 'function') updateKitchenQueueBanner();
        if (typeof startKitchenRetryLoop === 'function') startKitchenRetryLoop();
        if (typeof resumeOrderSyncQueueIfNeeded === 'function') resumeOrderSyncQueueIfNeeded();
        // 🆕 مراقبة الطلبات الأونلاين الجديدة - مستقل تماماً عن الواتساب/الشريحة
        if (typeof startOnlineOrderWatcher === 'function') startOnlineOrderWatcher();
    }, 1500);
}

// تهيئة الأدمن
function initAdminPage() {
    initData();
}

// تهيئة المخزن
function initInventoryPage() {
    initData();
}

// 🔁 مزامنة بين التبويبات
window.addEventListener('storage', (event) => {
    if (event.key === 'sys_items' ||
        event.key === 'sys_categories' ||
        event.key === 'mim89_last_menu_update') {
        if (!isCashierBusy()) refreshActiveUI();
    }
});

// تهيئة عند تحميل الصفحة
// 🆕🛠️ إصلاح جذري خطير جداً لاستهلاك حصة فايرستور: initData() الكاملة
// (فواتير + صرفيات + رواتب + كلمات مرور + 18 مستند إعدادات داخلية) كانت
// تشتغل لكل صفحة بلا استثناء - حتى صفحة المينيو العام اللي يفتحها آلاف
// الزباين. الحين: المينيو العام ياخذ مسار خفيف مخصص (loadPublicMenu)،
// وصفحات الطاقم فقط (كاشير/أدمن/مخزن) تستخدم initData() الكاملة.
document.addEventListener('DOMContentLoaded', () => {
    if (typeof showVersionBadge === 'function') showVersionBadge();
    if (document.body.classList.contains('public-menu-body')) {
        loadPublicMenu();
    } else {
        initData();
    }
});

/* ==========================================
   ⌨️ كيبورد على الشاشة (لشاشات اللمس بدون كيبورد)
   - زر ⌨️ صغير بزاوية الشاشة يشغّل/يطفّي الميزة (ينحفظ بالجهاز)
   - لما تلمس أي خانة: أرقام ← لوحة أرقام، نص ← كيبورد عربي/إنجليزي
   - الخانات اللي تنكتب فيها أرقام/إيميل/باسورد/إنجليزي تطلع بالإنجليزي تلقائياً
   ========================================== */
(function initOnScreenKeyboard() {
    if (typeof IS_STAFF_PAGE === 'undefined' || !IS_STAFF_PAGE || IS_DRIVER_PAGE) return;

    const KEY = 'mim89_osk_on';
    const SKIP = ['checkbox','radio','button','submit','reset','file','color','range','date','time','datetime-local','month','week','hidden','image'];
    const AR = [
        ['ض','ص','ث','ق','ف','غ','ع','ه','خ','ح','ج','د'],
        ['ش','س','ي','ب','ل','ا','ت','ن','م','ك','ط'],
        ['ئ','ء','ؤ','ر','لا','ى','ة','و','ز','ظ'],
    ];
    const EN = [
        ['q','w','e','r','t','y','u','i','o','p'],
        ['a','s','d','f','g','h','j','k','l'],
        ['z','x','c','v','b','n','m','@','.','-','_'],
    ];
    let enabled = false, lang = 'ar', shift = false, cur = null, mode = 'text';
    try { enabled = localStorage.getItem(KEY) === '1'; } catch (_) {}

    const css = document.createElement('style');
    css.textContent =
        '#oskToggle{position:fixed;left:8px;bottom:70px;z-index:2147483000;width:44px;height:44px;border-radius:50%;' +
        'background:#1e1e28;border:2px solid #555;color:#fff;font-size:1.3rem;cursor:pointer;opacity:.85;}' +
        '#oskToggle.on{background:#fbbf24;border-color:#fbbf24;color:#000;opacity:1;}' +
        '#oskBox{position:fixed;left:0;right:0;bottom:0;z-index:2147483001;background:#14141b;border-top:2px solid #fbbf24;' +
        'padding:8px;display:none;direction:ltr;user-select:none;-webkit-user-select:none;box-shadow:0 -6px 20px rgba(0,0,0,.6);}' +
        '#oskBox .r{display:flex;gap:5px;justify-content:center;margin-bottom:5px;}' +
        '#oskBox button{flex:1;max-width:64px;min-height:46px;border-radius:8px;border:1px solid #333;background:#23232e;color:#fff;' +
        'font-size:1.15rem;font-weight:bold;cursor:pointer;font-family:inherit;touch-action:manipulation;}' +
        '#oskBox button:active{background:#fbbf24;color:#000;}' +
        '#oskBox button.w{max-width:140px;flex:2;}' +
        '#oskBox button.sp{max-width:340px;flex:6;}' +
        '#oskBox button.fn{background:#2d2d3c;color:#fbbf24;}' +
        '#oskBox button.ok{background:#0d3d1a;color:#10b981;border-color:#10b981;}' +
        '#oskBox.num{max-width:340px;left:auto;right:auto;margin:0 auto;border-radius:12px 12px 0 0;}' +
        '#oskBox.num button{max-width:none;min-height:54px;font-size:1.4rem;}';
    document.head.appendChild(css);

    const toggle = document.createElement('button');
    toggle.id = 'oskToggle'; toggle.type = 'button'; toggle.textContent = '⌨️'; toggle.title = 'كيبورد على الشاشة';
    const box = document.createElement('div'); box.id = 'oskBox';
    const attach = () => { document.body.appendChild(toggle); document.body.appendChild(box); refreshToggle(); };
    if (document.body) attach(); else document.addEventListener('DOMContentLoaded', attach);

    function refreshToggle() { toggle.classList.toggle('on', enabled); }
    toggle.addEventListener('click', () => {
        enabled = !enabled;
        try { localStorage.setItem(KEY, enabled ? '1' : '0'); } catch (_) {}
        refreshToggle();
        if (!enabled) hide();
        else if (document.activeElement && isTarget(document.activeElement)) show(document.activeElement);
    });

    // لا نسرق التركيز من الخانة عند لمس الكيبورد
    ['mousedown','touchstart','pointerdown'].forEach(ev =>
        box.addEventListener(ev, e => { if (e.target.tagName === 'BUTTON' || e.target === box) e.preventDefault(); }, { passive: false }));
    toggle.addEventListener('mousedown', e => e.preventDefault());

    function isTarget(el) {
        if (!el || el.readOnly || el.disabled) return false;
        if (el.tagName === 'TEXTAREA') return true;
        if (el.tagName !== 'INPUT') return false;
        return SKIP.indexOf((el.type || 'text').toLowerCase()) === -1;
    }

    function pickMode(el) {
        const t = (el.type || 'text').toLowerCase();
        const im = (el.getAttribute('inputmode') || el.dataset.oskIm || '').toLowerCase();
        if (t === 'number' || t === 'tel' || im === 'numeric' || im === 'decimal' || im === 'tel') return 'num';
        return 'text';
    }

    function show(el) {
        cur = el;
        if (!el.dataset.oskIm) el.dataset.oskIm = el.getAttribute('inputmode') || '';
        el.setAttribute('inputmode', 'none');            // يمنع كيبورد الجهاز
        mode = pickMode(el);
        const t = (el.type || '').toLowerCase();
        if (mode === 'text') {
            if (t === 'email' || t === 'password' || t === 'url' || el.dir === 'ltr' ||
                (el.style && el.style.direction === 'ltr')) lang = 'en';
            else if (!box.dataset.userLang) lang = 'ar';
        }
        render();
        box.style.display = 'block';
        document.body.style.paddingBottom = box.offsetHeight + 'px';
        setTimeout(() => { try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (_) {} }, 50);
    }
    function hide() {
        box.style.display = 'none';
        document.body.style.paddingBottom = '';
        cur = null;
    }

    function fire(el, type, init) { try { el.dispatchEvent(new Event(type, Object.assign({ bubbles: true }, init || {}))); } catch (_) {} }
    function key(el, type, k) {
        try { el.dispatchEvent(new KeyboardEvent(type, { key: k, code: k === 'Enter' ? 'Enter' : '', keyCode: k === 'Enter' ? 13 : 0, which: k === 'Enter' ? 13 : 0, bubbles: true })); } catch (_) {}
    }

    function typeChar(ch) {
        const el = cur; if (!el) return;
        const isNum = (el.type || '').toLowerCase() === 'number';
        if (isNum) {
            if (!/^[0-9.\-]$/.test(ch) && ch !== '00') return;
            const next = String(el.value || '') + ch;
            const prev = el.value;
            el.value = next;
            if (el.value !== next && !(ch === '.' )) { el.value = prev; return; }   // الجهاز رفضها
            if (ch === '.' && el.value === '') el.value = prev;
        } else {
            const s = el.selectionStart, e = el.selectionEnd;
            if (typeof s === 'number') {
                el.setRangeText(ch, s, e, 'end');
            } else { el.value += ch; }
        }
        fire(el, 'input');
    }
    function backspace() {
        const el = cur; if (!el) return;
        const isNum = (el.type || '').toLowerCase() === 'number';
        if (isNum || typeof el.selectionStart !== 'number') {
            el.value = String(el.value || '').slice(0, -1);
        } else {
            let s = el.selectionStart, e = el.selectionEnd;
            if (s === e && s > 0) { el.setRangeText('', s - 1, e, 'end'); }
            else if (s !== e) { el.setRangeText('', s, e, 'end'); }
        }
        fire(el, 'input');
    }
    function enter() {
        const el = cur; if (!el) return;
        if (el.tagName === 'TEXTAREA') { typeChar('\n'); return; }
        key(el, 'keydown', 'Enter'); key(el, 'keypress', 'Enter'); key(el, 'keyup', 'Enter');
        fire(el, 'change');
    }

    function btn(label, cls, fn) {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
        if (cls) b.className = cls;
        b.addEventListener('click', fn);
        return b;
    }
    function row(items) { const d = document.createElement('div'); d.className = 'r'; items.forEach(i => d.appendChild(i)); return d; }

    function render() {
        box.innerHTML = '';
        box.classList.toggle('num', mode === 'num');
        const ch = c => btn(c, '', () => { typeChar(c); });
        if (mode === 'num') {
            [['7','8','9'],['4','5','6'],['1','2','3']].forEach(r => box.appendChild(row(r.map(ch))));
            box.appendChild(row([ch('0'), ch('00'), ch('.'), btn('⌫', 'fn', backspace)]));
            box.appendChild(row([btn('إخفاء', 'fn', hide), btn('تم ✓', 'ok w', () => { enter(); hide(); })]));
            return;
        }
        const layout = lang === 'ar' ? AR : EN;
        const fmt = c => (lang === 'en' && shift) ? c.toUpperCase() : c;
        box.appendChild(row(['1','2','3','4','5','6','7','8','9','0'].map(ch)));
        layout.forEach(r => box.appendChild(row(r.map(c => btn(fmt(c), '', () => { typeChar(fmt(c)); })))));
        box.appendChild(row([
            btn('إخفاء', 'fn', hide),
            btn(lang === 'ar' ? 'EN' : 'ع', 'fn', () => { lang = lang === 'ar' ? 'en' : 'ar'; box.dataset.userLang = '1'; render(); }),
            lang === 'en' ? btn('⇧', 'fn' + (shift ? ' ok' : ''), () => { shift = !shift; render(); }) : btn('،', '', () => typeChar('،')),
            btn('مسافة', 'sp', () => typeChar(' ')),
            btn('⌫', 'fn', backspace),
            btn('↵', 'ok', () => { enter(); }),
        ]));
    }

    document.addEventListener('focusin', e => { if (enabled && isTarget(e.target)) show(e.target); });
    // (الأزرار تنعاد رسمها أثناء الضغط، فنعلّم الضغطة من الكيبورد بدل الاعتماد على contains)
    let inBox = false;
    box.addEventListener('click', () => { inBox = true; }, true);
    document.addEventListener('click', e => {
        if (inBox) { inBox = false; return; }
        if (!enabled || !cur) return;
        if (box.contains(e.target) || e.target === toggle) return;
        if (isTarget(e.target)) return;
        hide();
    });
})();

// ==========================================
// نهاية الجزء 4 - نهاية app.js الكامل
// ==========================================
