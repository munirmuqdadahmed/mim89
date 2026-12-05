/* =====================================================================
   MIM89 — مينيو الزبون بشكل جديد (menu-plus.js)
   يشتغل فوق app.js بدون ما يغيّر بياناته: نفس الأصناف، نفس السلة، نفس
   نافذة التخصيص، ونفس إرسال الطلب. بس العرض صار أشهى وأسهل:
   - ترحيب بأعلى الصفحة + معلومات سريعة
   - شريط «🔥 عروض اليوم» أفقي بصور كبيرة
   - أقسام بقائمة واضحة (صورة كبيرة + وصف + سعر + زر إضافة)
   - شريط الأقسام يمرّر للقسم ويتلوّن حسب مكانك بالصفحة
   - السلة تطلع بس لما تضيف شي، مع تنبيه «انضاف للسلة»
   ===================================================================== */
(function () {
    'use strict';

    function esc(t) {
        return String(t === undefined || t === null ? '' : t)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function money(n) {
        return (typeof cleanPrice === 'function' ? cleanPrice(n) : Number(n) || 0).toLocaleString('ar-IQ') + ' د.ع';
    }
    function firstEmoji(s) {
        const m = String(s || '').match(/\p{Extended_Pictographic}/u);
        return m ? m[0] : '🍽️';
    }
    function stripEmoji(s) {
        return String(s || '').replace(/[\p{Extended_Pictographic}️‍]/gu, '').trim();
    }
    function idArg(id) {
        return esc(String(id).replace(/[^A-Za-z0-9_\-]/g, ''));
    }
    function greeting() {
        const h = new Date().getHours();
        if (h < 5)  return 'سهرانين؟ 🌙';
        if (h < 12) return 'صباح الخير ☀️';
        if (h < 17) return 'وقت الغدا 😋';
        return 'مساء الخير 🌙';
    }

    let inited = false;
    function init() {
        if (inited) return;
        inited = true;
        document.body.classList.add('mm-v2');
        injectHero();
        wrapCart();
        if (typeof renderPublicMenuUI === 'function') {
            try { renderPublicMenuUI(); } catch (e) { console.warn(e); }
        }
    }

    // ------------------------------------------------------------------
    // 🔝 الترحيب
    function injectHero() {
        if (document.getElementById('mmHero')) return;
        const nav = document.getElementById('categoriesNav');
        if (!nav) return;
        const hero = document.createElement('section');
        hero.id = 'mmHero';
        hero.className = 'mm-hero';
        hero.innerHTML =
            '<div class="mm-hero-glow"></div>' +
            '<div class="mm-hero-text">' +
                '<div class="mm-hello">' + greeting() + '</div>' +
                '<h2 class="mm-hero-title">جوعان؟ <span>اطلب هسه</span><br>وخلّي الباقي علينا 🔥</h2>' +
                '<p class="mm-hero-sub">أكل طازج ينطبخ لك هسه، ويوصلك حار لباب البيت.</p>' +
            '</div>' +
            '<div class="mm-perks">' +
                '<span>🛵 توصيل سريع</span>' +
                '<span>🔥 طازج يومياً</span>' +
                '<a href="vip-card.html">⭐ اجمع نقاط VIP</a>' +
            '</div>';
        nav.parentNode.insertBefore(hero, nav);

        const offers = document.createElement('section');
        offers.id = 'mmOffers';
        offers.className = 'mm-offers';
        offers.style.display = 'none';
        nav.parentNode.insertBefore(offers, nav);
    }

    // ------------------------------------------------------------------
    // 🍔 رسم المينيو
    // إيموجي يناسب الوجبة نفسها (لو ماكو صورة)
    const EMOJI_BY_NAME = [
        [/بوكس|كومبو|عائلي|لمة|شلة|عرض/, '🍱'], [/شاورما|تويستر|راب|لفة/, '🌯'],
        [/بركر|برگر|برجر/, '🍔'], [/زنجر|دجاج|كنتاكي|ستريبس|كرسبي/, '🍗'],
        [/فنكر|بطاطا|بطاطس|حلقات/, '🍟'], [/هوت ?دوغ/, '🌭'], [/ريزو|رز/, '🍚'],
        [/بيبسي|سفن|ميرندا|ديو|شاني|عصير|ماء|مشروب|كولا/, '🥤'], [/صوص|ثومية|مايونيز/, '🥣'],
        [/سوشي/, '🍣'], [/سيزر|سلطة/, '🥗'], [/ساندويش|سندويش|صمون/, '🥪']
    ];
    function emojiFor(item, cat) {
        const n = String(item && item.name || '');
        for (const [re, e] of EMOJI_BY_NAME) if (re.test(n)) return e;
        return firstEmoji(cat && cat.name);
    }
    // صور "placeholder" الرمادية تنعامل كأنه ماكو صورة
    function realImage(item) {
        const src = String(item.image || item.img || '');
        if (!src || /placeholder\.com|placehold\.co|dummyimage\.com/i.test(src)) return '';
        return src;
    }
    function isSoon(cat) { return /قريب/.test(String(cat && cat.name || '')); }

    function itemImage(item, cat) {
        const src = realImage(item);
        const ph = '<div class="mm-ph">' + emojiFor(item, cat) + '</div>';
        if (!src) return ph;
        return ph + '<img src="' + esc(src) + '" alt="' + esc(item.name) + '" loading="lazy" ' +
               'onload="this.classList.add(\'ok\')" onerror="this.remove()">';
    }
    function priceHtml(item) {
        return (typeof isMenuPriceHiddenFor === 'function' && isMenuPriceHiddenFor(item))
            ? '<span class="mm-price mm-price-hidden">السعر عند الطلب</span>'
            : '<span class="mm-price">' + money(item.price) + '</span>';
    }
    function isOut(item) {
        return typeof isItemOutOfStock === 'function' && isItemOutOfStock(item.id);
    }
    function isOffer(item) {
        if (item.isCombo || item.comboRefId) return true;
        if (typeof isItemInOfferCategory === 'function') {
            const cfg = (typeof getData === 'function') ? getData('sys_menu_price_display') : null;
            return isItemInOfferCategory(item, (cfg && !Array.isArray(cfg)) ? cfg : null);
        }
        return false;
    }

    function offerCard(item, cat) {
        const out = isOut(item);
        const open = out ? '' : ' onclick="openItemCustomizationModal(\'' + idArg(item.id) + '\')"';
        return '<article class="mm-offer' + (out ? ' out' : '') + '"' + open + '>' +
            '<div class="mm-offer-img">' + itemImage(item, cat) +
                '<span class="mm-ribbon">' + (out ? 'نافذ' : 'عرض 🔥') + '</span></div>' +
            '<div class="mm-offer-body">' +
                '<h3>' + esc(item.name) + '</h3>' +
                '<p>' + esc(item.ingredients || item.desc || '') + '</p>' +
                '<div class="mm-row">' + priceHtml(item) +
                    (out ? '' : '<button type="button" class="mm-add" aria-label="أضف">+</button>') +
                '</div>' +
            '</div></article>';
    }

    function itemRow(item, cat) {
        if (isSoon(cat)) {
            const d = item.ingredients || item.desc || '';
            return '<article class="mm-item soon">' +
                '<div class="mm-item-body"><h3>' + esc(item.name) + '</h3>' +
                (d ? '<p>' + esc(d) + '</p>' : '') +
                '<div class="mm-row"><span class="mm-soon">⏳ قريباً</span></div></div>' +
                '<div class="mm-item-img">' + itemImage(item, cat) + '</div></article>';
        }
        const out = isOut(item);
        const open = out ? '' : ' onclick="openItemCustomizationModal(\'' + idArg(item.id) + '\')"';
        const desc = item.ingredients || item.desc || '';
        return '<article class="mm-item' + (out ? ' out' : '') + '"' + open + '>' +
            '<div class="mm-item-body">' +
                '<h3>' + esc(item.name) + '</h3>' +
                (desc ? '<p>' + esc(desc) + '</p>' : '') +
                '<div class="mm-row">' + priceHtml(item) +
                    (out ? '<span class="mm-out">نافذ حالياً</span>'
                         : '<button type="button" class="mm-add" aria-label="أضف">+</button>') +
                '</div>' +
            '</div>' +
            '<div class="mm-item-img">' + itemImage(item, cat) + '</div>' +
        '</article>';
    }

    window.renderPublicMenuUI = function renderPublicMenuUIModern() {
        const nav = document.getElementById('categoriesNav');
        const sections = document.getElementById('menuSections');
        if (!nav || !sections) return;
        if (!document.getElementById('mmHero')) injectHero();
        if (typeof renderMenuAnnouncementBanner === 'function') renderMenuAnnouncementBanner();

        const categories = (getData('sys_categories') || []).filter(c => c && !c.hiddenFromPublicMenu);
        const items = (window.mim89PublicMenuItemsCache || getData('sys_items') || [])
            .filter(i => i && !i.hiddenFromPublicMenu && !i.isPaused);
        const offersBox = document.getElementById('mmOffers');

        nav.innerHTML = '';
        sections.innerHTML = '';
        if (!items.length) {
            if (offersBox) offersBox.style.display = 'none';
            sections.innerHTML =
                '<div class="mm-loading"><div class="mm-spin">🍔</div>' +
                '<div>جاري تحضير المينيو...</div></div>';
            return;
        }

        const catOf = (i) => (typeof getItemCategory === 'function') ? getItemCategory(i) : i.categoryId;
        const byPrice = (a, b) => cleanPrice(a.price) - cleanPrice(b.price);
        const outLast = (a, b) => (isOut(a) ? 1 : 0) - (isOut(b) ? 1 : 0);

        // 🔥 العروض بالأعلى
        const offerCatIds = new Set();
        const offerItems = [];
        categories.forEach(cat => {
            const ci = items.filter(i => catOf(i) === cleanPrice(cat.id));
            if (ci.length && ci.every(isOffer)) {
                offerCatIds.add(String(cat.id));
                ci.forEach(i => offerItems.push({ item: i, cat }));
            }
        });
        if (offersBox) {
            if (offerItems.length) {
                offerItems.sort((a, b) => outLast(a.item, b.item) || byPrice(a.item, b.item));
                offersBox.style.display = '';
                offersBox.innerHTML =
                    '<div class="mm-head"><h2>🔥 عروض اليوم</h2><span>اسحب ←</span></div>' +
                    '<div class="mm-offers-track">' +
                    offerItems.map(o => offerCard(o.item, o.cat)).join('') + '</div>';
            } else {
                offersBox.style.display = 'none';
                offersBox.innerHTML = '';
            }
        }

        // شريط الأقسام
        const addChip = (label, target) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'category-tab';
            b.textContent = label;
            b.setAttribute('data-target', target);
            b.onclick = () => scrollToTarget(target, b);
            nav.appendChild(b);
            return b;
        };
        if (offerItems.length) addChip('🔥 العروض', 'mmOffers');

        const ordered = categories.filter(c => !isSoon(c)).concat(categories.filter(isSoon));
        ordered.forEach(cat => {
            if (offerCatIds.has(String(cat.id))) return;
            const ci = items.filter(i => catOf(i) === cleanPrice(cat.id));
            if (!ci.length) return;
            ci.sort((a, b) => outLast(a, b) || byPrice(a, b));
            const sec = document.createElement('section');
            sec.className = 'menu-section mm-section';
            sec.id = 'cat_' + String(cat.id).replace(/[^A-Za-z0-9_\-]/g, '');
            sec.setAttribute('data-category', cat.id);
            sec.innerHTML =
                '<div class="mm-head"><h2>' + esc(cat.name) + '</h2><span>' + ci.length + ' صنف</span></div>' +
                '<div class="mm-list">' + ci.map(i => itemRow(i, cat)).join('') + '</div>';
            sections.appendChild(sec);
            addChip(cat.name, sec.id);
        });

        const first = nav.querySelector('.category-tab');
        if (first) first.classList.add('active');
        setupScrollSpy();
    };

    // الضغط على قسم = تمرير له (بدل إخفاء باقي الأقسام)
    window.filterCategory = function (catId, btn) {
        const target = catId === 'all' ? 'mmHero' : 'cat_' + catId;
        scrollToTarget(target, btn);
    };

    let spyLock = 0;
    function setActiveChip(btn) {
        const nav = document.getElementById('categoriesNav');
        if (!nav || !btn) return;
        nav.querySelectorAll('.category-tab').forEach(b => b.classList.toggle('active', b === btn));
        const left = btn.offsetLeft - (nav.clientWidth - btn.offsetWidth) / 2;
        nav.scrollTo({ left, behavior: 'smooth' });
    }
    function scrollToTarget(id, btn) {
        const el = document.getElementById(id);
        if (!el) return;
        const nav = document.getElementById('categoriesNav');
        const offset = (nav ? nav.offsetHeight : 0) + 8;
        const y = el.getBoundingClientRect().top + window.pageYOffset - offset;
        spyLock = Date.now() + 900;
        window.scrollTo({ top: y, behavior: 'smooth' });
        setActiveChip(btn);
    }
    let spyBound = false;
    function setupScrollSpy() {
        if (spyBound) return;
        spyBound = true;
        let ticking = false;
        window.addEventListener('scroll', () => {
            if (ticking) return;
            ticking = true;
            requestAnimationFrame(() => {
                ticking = false;
                if (Date.now() < spyLock) return;
                const nav = document.getElementById('categoriesNav');
                if (!nav) return;
                const line = nav.getBoundingClientRect().bottom + 40;
                let current = null;
                nav.querySelectorAll('.category-tab').forEach(b => {
                    const el = document.getElementById(b.getAttribute('data-target'));
                    if (el && el.getBoundingClientRect().top <= line) current = b;
                });
                if (!current) current = nav.querySelector('.category-tab');
                if (current && !current.classList.contains('active')) setActiveChip(current);
            });
        }, { passive: true });
    }

    // ------------------------------------------------------------------
    // 🛒 السلة: تطلع بس لما يكون بيها شي + تنبيه عند الإضافة
    function wrapCart() {
        if (typeof window.updateCartBadge === 'function' && !window.updateCartBadge.__mm) {
            const orig = window.updateCartBadge;
            const wrapped = function () {
                const r = orig.apply(this, arguments);
                syncCartBar();
                return r;
            };
            wrapped.__mm = true;
            window.updateCartBadge = wrapped;
        }
        if (typeof window.addCustomizedItemToCart === 'function' && !window.addCustomizedItemToCart.__mm) {
            const origAdd = window.addCustomizedItemToCart;
            const wrappedAdd = function () {
                const before = (typeof cart !== 'undefined' && cart) ? cart.length : 0;
                const name = (typeof currentDetailItem !== 'undefined' && currentDetailItem) ? currentDetailItem.name : '';
                const r = origAdd.apply(this, arguments);
                const after = (typeof cart !== 'undefined' && cart) ? cart.length : 0;
                if (after > before) {
                    toast('✓ انضاف «' + name + '» للسلة');
                    const bar = document.querySelector('.floating-cart-bar');
                    if (bar) { bar.classList.remove('mm-bump'); void bar.offsetWidth; bar.classList.add('mm-bump'); }
                    if (navigator.vibrate) { try { navigator.vibrate(30); } catch (_) {} }
                }
                syncCartBar();
                return r;
            };
            wrappedAdd.__mm = true;
            window.addCustomizedItemToCart = wrappedAdd;
        }
        const btn = document.querySelector('.floating-cart-bar .checkout-green-btn');
        if (btn && !btn.dataset.mm) {
            btn.dataset.mm = '1';
            btn.innerHTML = 'شوف سلتك <i class="fa-solid fa-arrow-left"></i>';
        }
        syncCartBar();
        // السلة ممكن تتغيّر من نافذة السلة (حذف/كمية) - نتابعها بهدوء
        setInterval(syncCartBar, 1200);
    }
    function syncCartBar() {
        const n = (typeof cart !== 'undefined' && Array.isArray(cart))
            ? cart.reduce((s, i) => s + (cleanPrice(i.qty) || 0), 0) : 0;
        document.body.classList.toggle('mm-has-cart', n > 0);
    }
    let toastTimer = null;
    function toast(msg) {
        let t = document.getElementById('mmToast');
        if (!t) {
            t = document.createElement('div');
            t.id = 'mmToast';
            t.className = 'mm-toast';
            document.body.appendChild(t);
        }
        t.textContent = msg;
        t.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
    }
    // التشغيل: بعد ما تكمل الصفحة (index.html يكمّل تجهيزها بسكربت بعد هذا الملف)
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
