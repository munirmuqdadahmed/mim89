/* ==========================================
   🟢 ربط الكاشير بتطبيق طلبي (Talabi)
   ------------------------------------------
   - بقائمة "السائق / التطبيق" يطلع خيار "🟢 طلبي".
   - الأجرة يحسبها سيرفر طلبي حسب المنطقة أو موقع الزبون، وتنضاف للفاتورة.
   - أول ما تخلص الفاتورة، الطلب ينرسل لطلبي وينعرض على السواق.
   - زر "🟢 طلبي" تحت الشاشة يبين حالة كل طلب: يدور سائق، انقبل، طلع، وصل.
   - مفتاح الربط ينسوى من تطبيق طلبي بزنس (الحساب ← ربط الكاشير) وينلصق هنا مرة وحدة.
   هذا الملف ينحمّل بعد app.js ويلف على دواله بدون ما يغير بيها.
   ========================================== */
(function () {
    const API = 'https://europe-west1-talapi-88929.cloudfunctions.net/talabiPos';
    const TALABI = 'طلبي';
    const KEY_LS = 'mim89_talabi_key';
    const ORDERS_LS = 'mim89_talabi_orders';
    const QUEUE_LS = 'mim89_talabi_send_queue';
    const FINAL = ['delivered', 'cancelled', 'returned'];
    const STATUS = {
        searching: ['🔎 يدور سائق', '#fbbf24'],
        accepted: ['✅ انقبل، السائق جاي', '#10b981'],
        at_shop: ['🏪 السائق بالمطعم', '#10b981'],
        picked_up: ['🛵 طلع للزبون', '#38bdf8'],
        at_customer: ['📍 عند الزبون', '#38bdf8'],
        delivered: ['🎉 وصل', '#22c55e'],
        cancelled: ['❌ انلغى', '#ef4444'],
        returned: ['↩️ راجع للمطعم', '#ef4444'],
        no_driver: ['⚠️ ما لگينا سائق', '#ef4444'],
        sending: ['⏳ ينرسل...', '#aaa'],
        failed: ['⛔ ما انرسل', '#ef4444'],
    };

    const getKey = () => (localStorage.getItem(KEY_LS) || '').trim();
    const readLs = (k) => { try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch (_) { return []; } };
    const writeLs = (k, v) => localStorage.setItem(k, JSON.stringify(v));
    const isTalabiSelected = () =>
        selectedPosOrderType === 'delivery' && document.getElementById('posDriverSelect')?.value === TALABI;
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    async function api(method, path, body) {
        const key = getKey();
        if (!key) throw Object.assign(new Error('حط مفتاح ربط طلبي أول (زر ⚙️ بجنب طلبي)'), { code: 'no_key' });
        const r = await fetch(API + path, {
            method,
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
            body: body ? JSON.stringify(body) : undefined,
        });
        let data = {};
        try { data = await r.json(); } catch (_) {}
        if (!r.ok) throw Object.assign(new Error(data.message || ('خطأ ' + r.status)), { code: data.error, status: r.status });
        return data;
    }

    function toast(msg, color) {
        const t = document.createElement('div');
        t.style.cssText = 'position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:100000;' +
            'background:#111;color:#fff;padding:10px 16px;border-radius:10px;font-weight:800;' +
            'border:2px solid ' + (color || '#10b981') + ';box-shadow:0 4px 14px rgba(0,0,0,.5);max-width:90vw;';
        t.textContent = msg;
        document.body.appendChild(t);
        setTimeout(() => t.remove(), 5000);
    }

    /* ---------- الأجرة ---------- */
    let quote = null;      // { sig, fee, toAreaName } أو { sig, error }
    let quoteBusy = null;
    function quoteInput() {
        const areaVal = document.getElementById('posAreaSelect')?.value || '';
        return {
            areaName: areaVal && areaVal !== '__other__' ? areaVal : '',
            locationLink: (document.getElementById('posGpsLink')?.value || '').trim(),
        };
    }
    const sigOf = (q) => q.areaName + '|' + q.locationLink;

    async function refreshQuote() {
        if (!isTalabiSelected()) return null;
        const input = quoteInput();
        const sig = sigOf(input);
        if (quote && quote.sig === sig) return quote;
        if (!input.areaName && !input.locationLink) { quote = { sig, error: 'اختار المنطقة أو الصق موقع الزبون' }; return quote; }
        if (quoteBusy && quoteBusy.sig === sig) return quoteBusy.p;
        const p = api('POST', '/quote', input)
            .then((r) => (quote = { sig, fee: Number(r.fee) || 0, toAreaName: r.toAreaName }))
            .catch((e) => (quote = { sig, error: e.message }))
            .finally(() => { quoteBusy = null; showQuoteHint(); try { renderPosCart(); } catch (_) {} });
        quoteBusy = { sig, p };
        showQuoteHint();
        return p;
    }

    function showQuoteHint() {
        const box = document.getElementById('posAreaBox');
        if (!box) return;
        let el = document.getElementById('talabiQuoteHint');
        if (!isTalabiSelected()) { if (el) el.remove(); return; }
        if (!el) {
            el = document.createElement('div');
            el.id = 'talabiQuoteHint';
            el.style.cssText = 'margin-top:6px;font-size:0.75rem;font-weight:800;';
            box.appendChild(el);
        }
        const sig = sigOf(quoteInput());
        if (quoteBusy && quoteBusy.sig === sig) { el.style.color = '#aaa'; el.textContent = '🟢 طلبي: يحسب الأجرة...'; return; }
        if (!quote || quote.sig !== sig) { el.textContent = ''; return; }
        if (quote.error) { el.style.color = '#ef4444'; el.textContent = '🟢 طلبي: ' + quote.error; return; }
        el.style.color = '#10b981';
        el.textContent = '🟢 طلبي: أجرة التوصيل ' + quote.fee.toLocaleString('ar-IQ') + ' د.ع (' + (quote.toAreaName || '') + ')';
    }

    /* ---------- لف دوال الكاشير ---------- */
    const orig = {
        loadDriversAndAppDropdowns: window.loadDriversAndAppDropdowns,
        getPosDeliveryFee: window.getPosDeliveryFee,
        onPosDriverSelectChanged: window.onPosDriverSelectChanged,
        onPosAreaChanged: window.onPosAreaChanged,
        openQuickCashModal: window.openQuickCashModal,
        tryFinalizeAndClearOrder: window.tryFinalizeAndClearOrder,
        selectOrderType: window.selectOrderType,
    };
    if (Object.values(orig).some((f) => typeof f !== 'function')) {
        console.warn('talabi-link: دوال الكاشير مو موجودة، الربط متوقف');
        return;
    }

    window.loadDriversAndAppDropdowns = function () {
        orig.loadDriversAndAppDropdowns.apply(this, arguments);
        const select = document.getElementById('posDriverSelect');
        if (!select || [...select.options].some((o) => o.value === TALABI)) return;
        const opt = document.createElement('option');
        opt.value = TALABI;
        opt.textContent = '🟢 طلبي (سائق من تطبيق طلبي)';
        select.insertBefore(opt, select.options[1] || null);
    };

    window.getPosDeliveryFee = function () {
        if (!isTalabiSelected()) return orig.getPosDeliveryFee.apply(this, arguments);
        const sig = sigOf(quoteInput());
        if (quote && quote.sig === sig && !quote.error) return quote.fee;
        refreshQuote();
        return 0;
    };

    window.onPosDriverSelectChanged = function () {
        const r = orig.onPosDriverSelectChanged.apply(this, arguments);
        showQuoteHint();
        if (isTalabiSelected()) {
            if (!getKey()) askForKey();
            refreshQuote();
        }
        return r;
    };

    window.onPosAreaChanged = function () {
        const r = orig.onPosAreaChanged.apply(this, arguments);
        if (isTalabiSelected()) refreshQuote();
        return r;
    };

    window.selectOrderType = function () {
        const r = orig.selectOrderType.apply(this, arguments);
        showQuoteHint();
        return r;
    };

    // الموقع الملصوق يغير الأجرة
    document.addEventListener('input', (e) => {
        if (e.target && e.target.id === 'posGpsLink' && isTalabiSelected()) {
            clearTimeout(window.__talabiGpsT);
            window.__talabiGpsT = setTimeout(refreshQuote, 600);
        }
    });

    window.openQuickCashModal = async function () {
        if (isTalabiSelected() && posCart && posCart.length) {
            if (!getKey()) { askForKey(); return; }
            const phone = (document.getElementById('posCustPhone')?.value || '').replace(/\D/g, '');
            if (phone.length < 10) return alert('⚠️ طلبي يحتاج رقم الزبون حتى السائق يتصل بيه');
            const q = await refreshQuote();
            if (!q || q.error) return alert('⚠️ ' + ((q && q.error) || 'ما انحسبت أجرة طلبي'));
            try { renderPosCart(); } catch (_) {}
        }
        return orig.openQuickCashModal.apply(this, arguments);
    };

    window.tryFinalizeAndClearOrder = function () {
        const ord = activePendingPrintOrder;
        const isNew = ord && !ord.isReprint && ord.orderType === 'توصيل' && ord.driverName === TALABI;
        if (isNew) {
            const input = quoteInput();
            ord.talabi = true;
            ord.talabiAreaName = input.areaName;
            ord.talabiLocationLink = input.locationLink;
        }
        const r = orig.tryFinalizeAndClearOrder.apply(this, arguments);
        // الدالة الأصلية تصفّر الطلب لما ينحفظ فعلاً
        if (isNew && activePendingPrintOrder !== ord) {
            quote = null;
            enqueue(ord);
        }
        return r;
    };

    /* ---------- الإرسال (مع إعادة محاولة لو انقطع النت) ---------- */
    function payloadOf(ord) {
        const prepaid = ord.paymentMethod !== 'كاش';
        return {
            externalId: String(ord.id),
            customerName: ord.customerName && ord.customerName !== 'زبون مباشر' ? ord.customerName : '',
            customerPhone: ord.phone,
            areaName: ord.talabiAreaName || '',
            locationLink: ord.talabiLocationLink || '',
            orderAmount: Math.max(0, (Number(ord.totalAmount) || 0) - (Number(ord.deliveryFee) || 0)),
            customerPayment: prepaid ? 'prepaid' : 'on_delivery',
            feePaidBy: 'customer',
            invoiceNo: String(ord.orderNum || ''),
            notes: ord.orderNotes || '',
        };
    }

    function upsertTracked(entry) {
        const list = readLs(ORDERS_LS).filter((x) => Date.now() - (x.at || 0) < 24 * 3600 * 1000);
        const i = list.findIndex((x) => x.localId === entry.localId);
        if (i >= 0) list[i] = { ...list[i], ...entry }; else list.unshift(entry);
        writeLs(ORDERS_LS, list.slice(0, 80));
        renderButton();
        renderPanel();
    }

    function enqueue(ord) {
        const q = readLs(QUEUE_LS);
        if (!q.some((x) => x.externalId === String(ord.id))) q.push(payloadOf(ord));
        writeLs(QUEUE_LS, q);
        upsertTracked({ localId: String(ord.id), orderNum: ord.orderNum, customer: ord.customerName, at: Date.now(), status: 'sending' });
        flushQueue();
    }

    let flushing = false;
    async function flushQueue() {
        if (flushing) return;
        flushing = true;
        try {
            const q = readLs(QUEUE_LS);
            const left = [];
            for (const p of q) {
                try {
                    const o = await api('POST', '/orders', p);
                    upsertTracked({ localId: p.externalId, talabiId: o.id, status: o.status, fee: o.deliveryFee, orderNo: o.orderNo, error: '' });
                    saveTalabiIdOnInvoice(p.externalId, o);
                    toast('🟢 انرسل لطلبي: فاتورة #' + p.invoiceNo + '، الأجرة ' + Number(o.deliveryFee || 0).toLocaleString('ar-IQ') + ' د.ع');
                } catch (e) {
                    const network = !e.status || e.status >= 500 || e.status === 429;
                    if (network) left.push(p);
                    upsertTracked({ localId: p.externalId, status: network ? 'sending' : 'failed', error: e.message });
                    if (!network) alert('⛔ طلب #' + p.invoiceNo + ' ما انرسل لطلبي: ' + e.message);
                }
            }
            writeLs(QUEUE_LS, left);
        } finally { flushing = false; }
    }

    function saveTalabiIdOnInvoice(localId, o) {
        try {
            const all = getData('sys_completed_orders') || [];
            const ord = all.find((x) => String(x.id) === String(localId));
            if (ord) {
                ord.talabiOrderId = o.id;
                ord.talabiStatus = o.status;
                safeLocalSet('sys_completed_orders', JSON.stringify(all));
            }
            if (db) db.collection('completed_orders').doc(String(localId))
                .set({ talabiOrderId: o.id, talabiStatus: o.status }, { merge: true }).catch(() => {});
        } catch (_) {}
    }

    /* ---------- متابعة الحالة ---------- */
    async function poll() {
        flushQueue();
        if (!getKey()) return;
        const list = readLs(ORDERS_LS);
        for (const t of list) {
            if (!t.talabiId || FINAL.includes(t.status)) continue;
            try {
                const o = await api('GET', '/orders/' + encodeURIComponent(t.talabiId));
                if (o.status !== t.status) {
                    const s = STATUS[o.status];
                    if (s && ['accepted', 'picked_up', 'delivered', 'no_driver', 'returned'].includes(o.status)) {
                        toast('🟢 طلبي #' + t.orderNum + ': ' + s[0] + (o.driverName ? ' — ' + o.driverName : ''), s[1]);
                    }
                    saveTalabiIdOnInvoice(t.localId, o);
                }
                upsertTracked({ localId: t.localId, status: o.status, driverName: o.driverName, driverPhone: o.driverPhone, orderNo: o.orderNo, fee: o.deliveryFee });
            } catch (_) {}
        }
    }

    /* ---------- الواجهة ---------- */
    function renderButton() {
        const list = readLs(ORDERS_LS);
        let b = document.getElementById('talabiFloatBtn');
        if (!b) {
            b = document.createElement('button');
            b.id = 'talabiFloatBtn';
            b.style.cssText = 'position:fixed;left:66px;bottom:72px;z-index:99990;background:#065f46;color:#fff;' +
                'border:2px solid #10b981;border-radius:22px;padding:8px 14px;font-weight:900;cursor:pointer;' +
                'box-shadow:0 4px 12px rgba(0,0,0,.4);font-size:0.85rem;';
            b.onclick = togglePanel;
            document.body.appendChild(b);
        }
        const active = list.filter((x) => !FINAL.includes(x.status)).length;
        b.textContent = '🟢 طلبي' + (active ? ' (' + active + ')' : '');
    }

    function togglePanel() {
        const p = document.getElementById('talabiPanel');
        if (p) { p.remove(); return; }
        const el = document.createElement('div');
        el.id = 'talabiPanel';
        el.style.cssText = 'position:fixed;left:12px;bottom:124px;z-index:99991;width:min(380px,92vw);max-height:60vh;' +
            'overflow:auto;background:#0d0d11;color:#fff;border:2px solid #10b981;border-radius:12px;padding:10px;' +
            'box-shadow:0 6px 20px rgba(0,0,0,.6);direction:rtl;';
        document.body.appendChild(el);
        renderPanel();
        poll();
    }

    function renderPanel() {
        const el = document.getElementById('talabiPanel');
        if (!el) return;
        const list = readLs(ORDERS_LS);
        const head = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">' +
            '<strong>🟢 طلبات طلبي (آخر 24 ساعة)</strong>' +
            '<button data-t="key" style="background:none;border:1px solid #444;color:#ccc;border-radius:8px;padding:3px 8px;cursor:pointer;">⚙️ المفتاح</button></div>';
        const rows = list.length ? list.map((t) => {
            const s = STATUS[t.status] || [t.status, '#aaa'];
            const btns = [];
            if (t.talabiId && ['searching', 'no_driver', 'accepted', 'at_shop'].includes(t.status)) btns.push('<button data-t="cancel" data-id="' + esc(t.talabiId) + '" style="background:#3d0d0d;color:#fff;border:1px solid #ef4444;border-radius:7px;padding:3px 8px;cursor:pointer;">إلغاء</button>');
            if (t.talabiId && t.status === 'no_driver') btns.push('<button data-t="retry" data-id="' + esc(t.talabiId) + '" style="background:#064e3b;color:#fff;border:1px solid #10b981;border-radius:7px;padding:3px 8px;cursor:pointer;">دوّر مرة ثانية</button>');
            if (t.status === 'failed') btns.push('<span style="font-size:0.7rem;color:#ef4444;">' + esc(t.error) + '</span>');
            return '<div style="background:#16161d;border-radius:8px;padding:8px;margin-bottom:6px;">' +
                '<div style="display:flex;justify-content:space-between;"><strong style="color:#fbbf24;">#' + esc(t.orderNum) + '</strong>' +
                '<span style="color:' + s[1] + ';font-weight:800;">' + esc(s[0]) + '</span></div>' +
                '<div style="font-size:0.75rem;color:#ccc;margin-top:3px;">' + esc(t.customer || '') +
                (t.fee ? ' · أجرة ' + Number(t.fee).toLocaleString('ar-IQ') : '') +
                (t.orderNo ? ' · رقمه بطلبي ' + esc(t.orderNo) : '') + '</div>' +
                (t.driverName ? '<div style="font-size:0.78rem;margin-top:3px;">🛵 ' + esc(t.driverName) +
                    (t.driverPhone ? ' — <a href="tel:' + esc(t.driverPhone) + '" style="color:#38bdf8;">' + esc(t.driverPhone) + '</a>' : '') + '</div>' : '') +
                (btns.length ? '<div style="display:flex;gap:6px;margin-top:6px;align-items:center;">' + btns.join('') + '</div>' : '') +
                '</div>';
        }).join('') : '<p style="color:#888;text-align:center;">ماكو طلبات بعد</p>';
        el.innerHTML = head + rows;
        el.querySelectorAll('button[data-t]').forEach((b) => {
            b.onclick = async () => {
                const t = b.getAttribute('data-t'), id = b.getAttribute('data-id');
                if (t === 'key') return askForKey();
                if (t === 'cancel' && !confirm('تلغي الطلب من طلبي؟')) return;
                try {
                    const o = await api('POST', '/orders/' + encodeURIComponent(id) + '/' + t);
                    const tr = readLs(ORDERS_LS).find((x) => x.talabiId === id);
                    if (tr) upsertTracked({ localId: tr.localId, status: o.status });
                } catch (e) { alert('⚠️ ' + e.message); }
            };
        });
    }

    function askForKey() {
        const cur = getKey();
        const v = prompt('🟢 ربط طلبي\nافتح تطبيق طلبي بزنس ← الحساب ← ربط الكاشير، وانسخ المفتاح والصقه هنا.' +
            (cur ? '\n(المفتاح الحالي ينتهي بـ ' + cur.slice(-4) + ')' : ''), '');
        if (v == null) return;
        const k = v.trim();
        if (!k) return;
        if (!k.startsWith('tlb_')) return alert('⚠️ هذا مو مفتاح طلبي (لازم يبدي بـ tlb_)');
        localStorage.setItem(KEY_LS, k);
        quote = null;
        api('GET', '/areas')
            .then((r) => { renderButton(); toast('✅ انربط الكاشير بطلبي: ' + (r.shop || '')); })
            .catch((e) => alert('⚠️ المفتاح ما اشتغل: ' + e.message));
    }
    window.openTalabiKeySetup = askForKey;

    /* ---------- تشغيل ---------- */
    function start() {
        try { loadDriversAndAppDropdowns(); } catch (_) {}
        if (getKey() || readLs(ORDERS_LS).length) renderButton();
        poll();
        setInterval(poll, 30000);
        window.addEventListener('online', flushQueue);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
