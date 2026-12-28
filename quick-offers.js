/* ⚡ عروض سريعة - إضافة عرض (صورة + اسم + سعر) خلال ثواني من الأدمن
   - كل عرض يُحفظ كصنف حقيقي بقسم «🔥 عروض سريعة» (يُنشأ تلقائياً)
   - يظهر بشريط «عروض اليوم» بالمينيو الإلكتروني وبالكاشير
   - لا يحتاج أي تعديل بقواعد Firebase (نفس مسار الأصناف العادية) */
(function () {
    'use strict';
    var CAT_NAME = '🔥 عروض سريعة';
    var TEMPLATE = [
        { name: 'عرض الكنتاكي', price: 15000, note: 'الـ 10 قطع' },
        { name: 'ربع شاورمه دجاج', price: 5000, note: '' },
        { name: '5 لفات همبركر', price: 12000, note: '' },
        { name: 'لفة الطاج دجاج', price: 1000, note: '' },
        { name: '4 وجبات شاورمه عادي', price: 10000, note: '' },
        { name: '4 وجبات هنبركر', price: 15000, note: '' },
        { name: '4 وجبات ميتي زنجر', price: 15000, note: '' }
    ];
    var draftImg = '';

    function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
    function num(v) { return (typeof cleanPrice === 'function') ? cleanPrice(v) : (parseInt(String(v).replace(/[^\d]/g, ''), 10) || 0); }
    function fmt(n) { try { return Number(n).toLocaleString('en-US'); } catch (_) { return String(n); } }
    function msg(t) { alert(t); }

    function compress(file, cb) {
        if (!file || !/^image\//.test(file.type)) { msg('⚠️ اختر صورة.'); return; }
        var r = new FileReader();
        r.onload = function (e) {
            var img = new Image();
            img.onload = function () {
                var MAX = 480, ratio = Math.min(MAX / img.width, MAX / img.height, 1);
                var w = Math.round(img.width * ratio), h = Math.round(img.height * ratio);
                var c = document.createElement('canvas'); c.width = w; c.height = h;
                var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
                var q = 0.78, out = c.toDataURL('image/jpeg', q);
                while (out.length > 60 * 1024 * 1.37 && q > 0.35) { q -= 0.1; out = c.toDataURL('image/jpeg', q); }
                cb(out);
            };
            img.onerror = function () { msg('⚠️ تعذّر قراءة الصورة.'); };
            img.src = e.target.result;
        };
        r.readAsDataURL(file);
    }
    function pickPhoto(cb) {
        var inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
        inp.onchange = function () { compress(inp.files && inp.files[0], cb); };
        inp.click();
    }

    async function ensureCategory() {
        var cats = (typeof fetchFreshCategoriesFromCloud === 'function') ? await fetchFreshCategoriesFromCloud() : (getData('sys_categories') || []);
        var c = cats.filter(function (x) { return x && x.name === CAT_NAME; })[0];
        if (!c) {
            var mx = cats.reduce(function (m, x) { return Math.max(m, num(x.id)); }, 0);
            c = { id: mx + 1, name: CAT_NAME };
            cats.push(c);
            if (typeof saveCategoriesToCloud === 'function') await saveCategoriesToCloud(cats);
            else setData('sys_categories', cats);
        }
        return c;
    }

    function allItems() { return getData('sys_items') || []; }
    function offers() { return allItems().filter(function (i) { return i && i.isQuickOffer; }); }

    async function saveOffer(o) {
        var cat = await ensureCategory();
        var id = o.id || ('QO_' + Date.now() + '_' + Math.floor(Math.random() * 1000));
        var data = {
            id: id, docId: id, name: String(o.name).slice(0, 80), price: num(o.price),
            categoryId: cat.id, catId: cat.id, category: cat.id,
            image: o.image || '', ingredients: String(o.note || '').slice(0, 120),
            isQuickOffer: true, isPaused: !!o.isPaused, updatedAt: Date.now(), _imageUploaded: !!o.image
        };
        var items = allItems(), idx = items.findIndex(function (i) { return String(i.id) === String(id); });
        if (idx > -1) items[idx] = Object.assign({}, items[idx], data); else items.unshift(data);
        try { localStorage.setItem('sys_items', JSON.stringify(items)); } catch (_) { /* الذاكرة ممتلئة: السحابة هي المرجع */ }
        if (typeof db !== 'undefined' && db) {
            try { await db.collection('menu_items').doc(String(id)).set(data, { merge: true }); }
            catch (e) { if (typeof showCloudErrorBanner === 'function') showCloudErrorBanner(translateFirestoreError(e)); throw e; }
        }
        if (typeof notifyMenuUpdated === 'function') notifyMenuUpdated();
        return data;
    }

    async function removeOffer(id) {
        var items = allItems().filter(function (i) { return String(i.id) !== String(id); });
        try { localStorage.setItem('sys_items', JSON.stringify(items)); } catch (_) {}
        if (typeof db !== 'undefined' && db) { try { await db.collection('menu_items').doc(String(id)).delete(); } catch (e) { if (typeof showCloudErrorBanner === 'function') showCloudErrorBanner(translateFirestoreError(e)); } }
        if (typeof notifyMenuUpdated === 'function') notifyMenuUpdated();
    }

    function injectStyle() {
        if (document.getElementById('qoStyle')) return;
        var s = document.createElement('style'); s.id = 'qoStyle';
        s.textContent =
            '.qo-card{background:#111118;border:1px solid #262633;border-radius:16px;padding:14px;margin-bottom:12px;color:#fff}' +
            '.qo-card h3{margin:0 0 4px;color:#fbbf24;font-size:1.05rem}.qo-hint{font-size:.78rem;color:#9ca3af;margin-bottom:10px;line-height:1.6}' +
            '.qo-form{display:flex;gap:10px;align-items:flex-start}.qo-ph{flex:none;width:92px;height:92px;border-radius:14px;border:2px dashed #3a3a4a;background:#0d0d11 center/cover no-repeat;color:#9ca3af;display:flex;align-items:center;justify-content:center;text-align:center;font-size:.72rem;cursor:pointer;font-family:inherit}' +
            '.qo-f{flex:1;display:flex;flex-direction:column;gap:6px;min-width:0}.qo-in{width:100%;box-sizing:border-box;background:#0d0d11;border:1px solid #2a2a38;border-radius:10px;color:#fff;padding:10px;font-size:.95rem;font-family:inherit}' +
            '.qo-btn{border:none;border-radius:10px;padding:11px 14px;font-weight:900;cursor:pointer;font-family:inherit;font-size:.9rem}.qo-go{background:#fbbf24;color:#000;width:100%;margin-top:10px}.qo-sec{background:#1d1d27;color:#fff}.qo-del{background:#3b1219;color:#fca5a5;padding:8px 10px}' +
            '.qo-row{display:flex;gap:10px;align-items:center;padding:10px 0;border-top:1px solid #1e1e28}.qo-row.off{opacity:.5}' +
            '.qo-th{flex:none;width:52px;height:52px;border-radius:12px;background:#0d0d11 center/cover no-repeat;border:1px solid #2a2a38;cursor:pointer;color:#6b7280;display:flex;align-items:center;justify-content:center;font-size:.65rem;text-align:center}' +
            '.qo-mid{flex:1;min-width:0}.qo-nm{font-weight:800;font-size:.92rem;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;line-height:1.35}.qo-nt{font-size:.72rem;color:#9ca3af}' +
            '.qo-pr{width:74px;box-sizing:border-box;background:#0d0d11;border:1px solid #2a2a38;border-radius:8px;color:#fbbf24;padding:8px;font-weight:900;font-family:inherit;text-align:center}' +
            '.qo-acts{display:flex;flex-direction:column;gap:4px;flex:none}.qo-acts .qo-btn{padding:6px 9px}.qo-row{gap:8px}';
        document.head.appendChild(s);
    }

    function render(rootId) {
        var root = document.getElementById(rootId); if (!root) return;
        injectStyle(); root.textContent = '';
        draftImg = '';

        var card = el('div', 'qo-card');
        card.appendChild(el('h3', '', '⚡ عروض سريعة'));
        card.appendChild(el('div', 'qo-hint', 'أضف عرض بثواني: صورة + اسم + سعر. يظهر مباشرة في «عروض اليوم» بالمينيو الإلكتروني وبالكاشير.'));
        var form = el('div', 'qo-form');
        var ph = el('button', 'qo-ph', '📷 اضغط لإضافة صورة'); ph.type = 'button';
        ph.onclick = function () { pickPhoto(function (d) { draftImg = d; ph.textContent = ''; ph.style.backgroundImage = 'url("' + d + '")'; ph.style.borderStyle = 'solid'; }); };
        var f = el('div', 'qo-f');
        var nm = el('input', 'qo-in'); nm.placeholder = 'اسم العرض (مثال: عرض الكنتاكي)'; nm.maxLength = 80;
        var pr = el('input', 'qo-in'); pr.placeholder = 'السعر (مثال: 15000)'; pr.inputMode = 'numeric';
        var nt = el('input', 'qo-in'); nt.placeholder = 'وصف قصير (اختياري) مثل: الـ 10 قطع'; nt.maxLength = 120;
        f.appendChild(nm); f.appendChild(pr); f.appendChild(nt);
        form.appendChild(ph); form.appendChild(f); card.appendChild(form);
        var go = el('button', 'qo-btn qo-go', '➕ إضافة العرض'); go.type = 'button';
        go.onclick = async function () {
            var name = nm.value.trim(), price = num(pr.value);
            if (!name || !price) return msg('⚠️ اكتب اسم العرض والسعر.');
            go.disabled = true; go.textContent = '⏳ جاري الحفظ...';
            try { await saveOffer({ name: name, price: price, note: nt.value.trim(), image: draftImg }); render(rootId); }
            catch (e) { go.disabled = false; go.textContent = '➕ إضافة العرض'; msg('⚠️ تعذّر الحفظ بالسحابة، راجع الاتصال.'); }
        };
        card.appendChild(go);
        var tpl = el('button', 'qo-btn qo-sec', '📥 أضف عروض الإعلان الجاهزة (7 عروض) ثم أضف صورها'); tpl.type = 'button'; tpl.style.cssText = 'width:100%;margin-top:8px';
        tpl.onclick = async function () {
            var have = offers().map(function (o) { return o.name; }), added = 0;
            tpl.disabled = true;
            try { for (var i = 0; i < TEMPLATE.length; i++) { if (have.indexOf(TEMPLATE[i].name) < 0) { await saveOffer(TEMPLATE[i]); added++; } } }
            catch (e) { msg('⚠️ تعذّر الحفظ بالسحابة.'); }
            msg(added ? '✅ انضافت ' + added + ' عروض. اضغط على مربع الصورة بكل عرض لإضافة صورته.' : 'العروض موجودة مسبقاً.');
            render(rootId);
        };
        card.appendChild(tpl);
        root.appendChild(card);

        var list = el('div', 'qo-card'), arr = offers();
        list.appendChild(el('h3', '', '📋 عروضك الحالية (' + arr.length + ')'));
        if (!arr.length) list.appendChild(el('div', 'qo-hint', 'ماكو عروض بعد.'));
        arr.forEach(function (o) {
            var row = el('div', 'qo-row' + (o.isPaused ? ' off' : ''));
            var th = el('div', 'qo-th', o.image ? '' : '📷 صورة'); if (o.image && /^(data:image\/|https?:\/\/)/i.test(o.image)) th.style.backgroundImage = 'url("' + o.image + '")';
            th.onclick = function () { pickPhoto(function (d) { saveOffer({ id: o.id, name: o.name, price: o.price, note: o.ingredients, image: d, isPaused: o.isPaused }).then(function () { render(rootId); }).catch(function () { msg('⚠️ تعذّر الحفظ.'); }); }); };
            var mid = el('div', 'qo-mid'); mid.appendChild(el('div', 'qo-nm', o.name)); if (o.ingredients) mid.appendChild(el('div', 'qo-nt', o.ingredients));
            var p = el('input', 'qo-pr'); p.value = o.price; p.inputMode = 'numeric'; p.setAttribute('aria-label', 'السعر');
            p.onchange = function () { var v = num(p.value); if (!v) { p.value = o.price; return; } saveOffer({ id: o.id, name: o.name, price: v, note: o.ingredients, image: o.image, isPaused: o.isPaused }).then(function (d) { o.price = d.price; p.value = d.price; }).catch(function () { msg('⚠️ تعذّر الحفظ.'); }); };
            var acts = el('div', 'qo-acts');
            var tg = el('button', 'qo-btn qo-sec', o.isPaused ? '▶️' : '⏸️'); tg.type = 'button'; tg.title = o.isPaused ? 'تفعيل' : 'إيقاف مؤقت';
            tg.onclick = function () { saveOffer({ id: o.id, name: o.name, price: o.price, note: o.ingredients, image: o.image, isPaused: !o.isPaused }).then(function () { render(rootId); }); };
            var dl = el('button', 'qo-btn qo-del', '🗑️'); dl.type = 'button'; dl.title = 'حذف';
            dl.onclick = function () { if (confirm('حذف عرض «' + o.name + '» نهائياً؟')) removeOffer(o.id).then(function () { render(rootId); }); };
            acts.appendChild(tg); acts.appendChild(dl);
            row.appendChild(th); row.appendChild(mid); row.appendChild(p); row.appendChild(acts);
            list.appendChild(row);
        });
        root.appendChild(list);
    }

    window.MIMQO = { render: render };
})();
