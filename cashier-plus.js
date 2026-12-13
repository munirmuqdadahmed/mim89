/* ==========================================
   ✨ تحسينات شاشة الكاشير (MIM89 POS)
   ------------------------------------------
   ينحمّل بعد app.js بالكاشير بس، ويضيف بدون ما يغير منطق البيع:
   1) رسائل أنيقة تختفي لحالها بدل نوافذ alert اللي توقف الشغل.
   2) اختصارات كيبورد: F2 بحث، F9 حساب، Esc يمسح البحث.
   3) صور الأصناف الناقصة تصير مربع بأول حرف بدل صورة مكسورة.
   4) رقم الكمية على كارت الصنف لما يكون بالسلة.
   5) شريط صغير فوق: طلبات الشيفت، الطلبات بالشارع، ومبيعات الشيفت (للمدير).
   6) الخيارات النادرة (ربط بفاتورة سابقة، رقم فاتورة المنصة) تنطوي تحت "خيارات أكثر".
   7) المجموع يبين على زر الحساب نفسه.
   ========================================== */
(function () {
    'use strict';
    const $ = (id) => document.getElementById(id);
    const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('ar-IQ');

    /* ---------- 1) رسائل أنيقة ---------- */
    function ensureToastHost() {
        let host = $('mimToastHost');
        if (!host) {
            host = document.createElement('div');
            host.id = 'mimToastHost';
            document.body.appendChild(host);
        }
        return host;
    }
    function kindOf(msg) {
        const m = String(msg);
        if (/^\s*(⛔|❌|🔴)/.test(m) || /خطأ|فشل|تعذّر|تعذر/.test(m)) return 'err';
        if (/^\s*(⚠️|⚠)/.test(m)) return 'warn';
        if (/^\s*(✅|🎉|🟢)/.test(m)) return 'ok';
        return 'info';
    }
    function mimToast(msg, kind) {
        const text = String(msg == null ? '' : msg);
        const k = kind || kindOf(text);
        const host = ensureToastHost();
        const t = document.createElement('div');
        t.className = 'mim-toast mim-toast-' + k;
        t.setAttribute('role', k === 'err' || k === 'warn' ? 'alert' : 'status');
        t.textContent = text;
        const close = document.createElement('button');
        close.className = 'mim-toast-x';
        close.textContent = '✕';
        close.onclick = () => t.remove();
        t.appendChild(close);
        host.appendChild(t);
        // المهمة تضل أطول، والطويلة حسب طولها
        const ms = Math.min(15000, (k === 'err' || k === 'warn' ? 6000 : 3500) + text.length * 40);
        setTimeout(() => t.classList.add('mim-toast-out'), ms);
        setTimeout(() => t.remove(), ms + 400);
        while (host.children.length > 4) host.firstChild.remove();
    }
    window.mimToast = mimToast;
    const nativeAlert = window.alert.bind(window);
    window.mimNativeAlert = nativeAlert;
    window.alert = function (msg) {
        try { mimToast(msg); } catch (_) { nativeAlert(msg); }
    };

    /* ---------- 2) اختصارات الكيبورد ---------- */
    document.addEventListener('keydown', (e) => {
        const app = $('cashierMainApp');
        if (!app || app.style.display === 'none') return;
        if (e.key === 'F2') {
            e.preventDefault();
            const s = $('posSearchInput');
            if (s) { s.focus(); s.select(); }
        } else if (e.key === 'F9') {
            e.preventDefault();
            if (typeof openQuickCashModal === 'function') openQuickCashModal();
        } else if (e.key === 'Escape') {
            const s = $('posSearchInput');
            if (s && document.activeElement === s && s.value) {
                s.value = '';
                if (typeof filterPosProducts === 'function') filterPosProducts();
            }
        }
    });

    /* ---------- 3 و 4) كروت الأصناف ---------- */
    function cartQtyMap() {
        const m = {};
        try { (posCart || []).forEach((i) => { const id = String(i.id).split('__')[0]; m[id] = (m[id] || 0) + (Number(i.qty) || 0); }); } catch (_) {}
        return m;
    }
    function decorateProducts() {
        const grid = $('posProductsGrid');
        if (!grid) return;
        const qty = cartQtyMap();
        grid.querySelectorAll('.pos-product-card').forEach((card) => {
            const img = card.querySelector('img.pos-product-img');
            if (img && !card.dataset.mimImg) {
                card.dataset.mimImg = '1';
                const swap = () => {
                    if (!img.isConnected) return;
                    const name = (card.querySelector('div')?.textContent || '').trim();
                    const ph = document.createElement('div');
                    ph.className = 'pos-product-ph';
                    ph.textContent = name ? name.charAt(0) : '🍽️';
                    img.replaceWith(ph);
                };
                const src = img.getAttribute('src') || '';
                if (!src || src === window.location.href) swap();
                else img.addEventListener('error', swap, { once: true });
            }
            const m = String(card.getAttribute('onclick') || '').match(/addToPosCart\('([^']+)'/);
            const n = m ? qty[m[1]] || 0 : 0;
            let badge = card.querySelector('.pos-qty-badge');
            if (n > 0) {
                if (!badge) {
                    badge = document.createElement('span');
                    badge.className = 'pos-qty-badge';
                    card.appendChild(badge);
                }
                badge.textContent = n;
                card.classList.add('in-cart');
            } else {
                if (badge) badge.remove();
                card.classList.remove('in-cart');
            }
        });
    }

    /* ---------- 5) شريط الشيفت ---------- */
    function renderStats() {
        const header = document.querySelector('.pos-header');
        if (!header) return;
        let bar = $('mimStatsBar');
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'mimStatsBar';
            bar.className = 'mim-stats';
            const brand = header.querySelector('.brand-dropdown-container');
            if (brand && brand.nextSibling) header.insertBefore(bar, brand.nextSibling);
            else header.appendChild(bar);
        }
        let orders = [], street = [];
        try { orders = typeof getShiftOrders === 'function' ? getShiftOrders() : []; } catch (_) {}
        try {
            street = typeof getUnsettledDeliveryOrders === 'function'
                ? getUnsettledDeliveryOrders().filter((o) => !(typeof isPlatformDeliveryName === 'function' && isPlatformDeliveryName(o.driverName)))
                : [];
        } catch (_) {}
        const isAdmin = typeof activeCashierUser !== 'undefined' && activeCashierUser && activeCashierUser.role === 'admin';
        const sales = orders.reduce((s, o) => s + (Number(o.totalAmount) || 0), 0);
        bar.innerHTML =
            '<span title="طلبات الشيفت">🧾 <b>' + orders.length + '</b> طلب</span>' +
            '<span title="طلبات توصيل لسا ما تسوّت" class="' + (street.length ? 'hot' : '') + '" data-a="street">🛵 <b>' + street.length + '</b> بالشارع</span>' +
            (isAdmin ? '<span title="مبيعات الشيفت">💰 <b>' + fmt(sales) + '</b></span>' : '');
        const st = bar.querySelector('[data-a="street"]');
        if (st && typeof openPendingDeliveriesModal === 'function') st.onclick = () => openPendingDeliveriesModal();
    }

    /* ---------- 6) خيارات أكثر ---------- */
    function foldRareOptions() {
        if ($('mimMoreOptions')) return;
        const a = $('posLinkToPrevOrder')?.closest('label');
        const aBox = $('prevOrderLinkBox');
        const b = $('posHasPlatformRef')?.closest('label');
        const bBox = $('platformOrderRefBox');
        if (!a || !b || !aBox || !bBox) return;
        const det = document.createElement('details');
        det.id = 'mimMoreOptions';
        det.className = 'mim-more';
        const sum = document.createElement('summary');
        sum.textContent = '➕ خيارات أكثر';
        det.appendChild(sum);
        a.parentNode.insertBefore(det, a);
        [a, aBox, b, bBox].forEach((el) => det.appendChild(el));
        // 🎛️ الخصومات + مفتاح الحاسبة + أزرار الأدمن المخصّصة (cashier.html ← #posExtraOptions)
        const extra = $('posExtraOptions');
        if (extra) det.appendChild(extra);
        // لو انأشر شي من جوة (مثلاً اختيار منصة يأشر رقم فاتورتها) ينفتح لحاله
        const sync = () => {
            if ($('posLinkToPrevOrder')?.checked || $('posHasPlatformRef')?.checked) det.open = true;
        };
        setInterval(sync, 700);
    }

    /* ---------- 7) المجموع على زر الحساب ---------- */
    function payButtonTotal() {
        const btn = document.querySelector('button[onclick="openQuickCashModal()"]');
        const total = $('posTotalAmount');
        if (!btn || !total) return;
        let span = btn.querySelector('.mim-pay-total');
        if (!span) {
            span = document.createElement('span');
            span.className = 'mim-pay-total';
            btn.appendChild(span);
        }
        const empty = !posCart || !posCart.length;
        span.textContent = empty ? '' : ' — ' + (total.textContent || '').trim();
        btn.classList.toggle('mim-pay-ready', !empty);
    }

    /* ---------- ربط بعد كل رسم ---------- */
    function wrap(name, after) {
        const f = window[name];
        if (typeof f !== 'function') return;
        window[name] = function () {
            const r = f.apply(this, arguments);
            try { after(); } catch (e) { console.warn('cashier-plus', name, e); }
            return r;
        };
    }
    const onCart = () => { decorateProducts(); payButtonTotal(); renderStats(); };
    wrap('renderPosCart', onCart);
    wrap('loadPosDirectMenu', decorateProducts);
    wrap('filterPosProducts', decorateProducts);
    wrap('tryFinalizeAndClearOrder', renderStats);
    wrap('completeCashierLogin', () => { foldRareOptions(); onCart(); });

    function start() {
        document.body.classList.add('mim-modern');
        foldRareOptions();
        onCart();
        setInterval(renderStats, 30000);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
