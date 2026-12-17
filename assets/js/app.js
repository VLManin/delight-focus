/* Delight Focus — интерфейс сайта: шапка, каталог, корзина, заказ, личный кабинет. */
(function () {
  'use strict';

  var DF = window.DF;
  if (!DF) return;

  /* ========================================================================
     Утилиты
     ======================================================================== */

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function money(n) {
    var num = Math.round(Number(n) || 0);
    return String(num).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' ₽';
  }

  function digits(str) { return String(str || '').replace(/\D/g, ''); }
  function normEmail(str) { return String(str || '').trim().toLowerCase(); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function formatDate(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return pad2(d.getDate()) + '.' + pad2(d.getMonth() + 1) + '.' + d.getFullYear() + ', ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function formatDateLong(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
  }
  function initials(name) {
    return String(name || '').trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0); }).join('').toUpperCase() || 'DF';
  }
  function safeNext(next) {
    if (!next) return '';
    var s = String(next).trim();
    if (/^[a-z0-9_-]+\.html(\?[a-z0-9_=&%.-]*)?(#[a-z0-9_-]*)?$/i.test(s) && s.indexOf('//') === -1) return s;
    return '';
  }
  function qsParam(name) {
    try { return new URLSearchParams(window.location.search).get(name) || ''; } catch (e) { return ''; }
  }

  var store = {
    get: function (key, fallback) {
      try {
        var raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch (e) { return fallback; }
    },
    set: function (key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
    },
    remove: function (key) {
      try { localStorage.removeItem(key); } catch (e) { /* noop */ }
    }
  };

  var KEYS = {
    users: 'df_users_v1',
    session: 'df_session_v1',
    cart: 'df_cart_v1',
    favorites: 'df_favorites_v1',
    orders: 'df_orders_v1',
    leads: 'df_leads_v1',
    promo: 'df_promo_v1'
  };

  function getUsers() { var v = store.get(KEYS.users, []); return Array.isArray(v) ? v : []; }
  function saveUsers(users) { store.set(KEYS.users, users); }
  function getSession() { return store.get(KEYS.session, null); }
  function setSession(email) { store.set(KEYS.session, { email: email, at: new Date().toISOString() }); }
  function clearSession() { store.remove(KEYS.session); }
  function currentUser() {
    var session = getSession();
    if (!session || !session.email) return null;
    return getUsers().filter(function (u) { return u.email === session.email; })[0] || null;
  }
  function getProduct(id) {
    return DF.products.filter(function (p) { return p.id === id; })[0] || null;
  }
  function getProject(id) {
    return DF.projects.filter(function (p) { return p.id === id; })[0] || null;
  }
  function getOrders() { var v = store.get(KEYS.orders, []); return Array.isArray(v) ? v : []; }
  function saveOrders(orders) { store.set(KEYS.orders, orders); }

  /* ========================================================================
     Состояние
     ======================================================================== */

  var state = {
    cart: [],
    favorites: [],
    promo: '',
    user: null
  };

  function loadState() {
    var rawCart = store.get(KEYS.cart, []);
    state.cart = [];
    if (Array.isArray(rawCart)) {
      rawCart.forEach(function (item) {
        if (!item || !getProduct(item.id)) return;
        var qty = Math.max(1, Math.min(getProduct(item.id).stock || 99, parseInt(item.qty, 10) || 1));
        var existing = state.cart.filter(function (c) { return c.id === item.id; })[0];
        if (existing) existing.qty = Math.min(getProduct(item.id).stock || 99, existing.qty + qty);
        else state.cart.push({ id: item.id, qty: qty });
      });
    }
    var rawFav = store.get(KEYS.favorites, []);
    state.favorites = Array.isArray(rawFav) ? rawFav.filter(function (id) { return !!getProduct(id); }) : [];
    var rawPromo = store.get(KEYS.promo, '');
    state.promo = rawPromo && DF.promos[rawPromo] ? rawPromo : '';
    state.user = currentUser();
  }

  function saveCart() { store.set(KEYS.cart, state.cart); }
  function saveFavorites() { store.set(KEYS.favorites, state.favorites); }
  function savePromo() { if (state.promo) store.set(KEYS.promo, state.promo); else store.remove(KEYS.promo); }

  function cartCount() {
    return state.cart.reduce(function (sum, item) { return sum + item.qty; }, 0);
  }

  function cartDetails() {
    var items = state.cart.map(function (item) {
      var product = getProduct(item.id);
      return product ? { id: item.id, qty: item.qty, product: product } : null;
    }).filter(Boolean);
    var subtotal = items.reduce(function (sum, item) { return sum + item.product.price * item.qty; }, 0);
    var promo = state.promo && DF.promos[state.promo] ? DF.promos[state.promo] : null;
    var promoEligible = !!(promo && subtotal >= (promo.min || 0));
    var discount = promoEligible ? Math.round(subtotal * promo.value / 100) : 0;
    return {
      items: items,
      count: items.reduce(function (sum, item) { return sum + item.qty; }, 0),
      subtotal: subtotal,
      promo: promo,
      promoCode: state.promo,
      promoEligible: promoEligible,
      discount: discount
    };
  }

  var FREE_DELIVERY_FROM = 50000;
  var DELIVERY_PRICE = 990;

  function computeTotals(delivery, details) {
    var d = details || cartDetails();
    var deliveryCost = delivery === 'pickup' ? 0 : ((d.subtotal - d.discount) >= FREE_DELIVERY_FROM ? 0 : (d.items.length ? DELIVERY_PRICE : 0));
    return {
      subtotal: d.subtotal,
      discount: d.discount,
      deliveryCost: deliveryCost,
      total: Math.max(0, d.subtotal - d.discount + deliveryCost)
    };
  }

  /* ========================================================================
     Иконки и логотип
     ======================================================================== */

  var ICONS = {
    arrowUpRight: '<path d="M6 18 18 6M8 6h10v10"/>',
    arrowRight: '<path d="M4 12h15M13 6l6 6-6 6"/>',
    arrowDown: '<path d="M12 4v15M6 13l6 6 6-6"/>',
    arrowUp: '<path d="M12 20V5M6 11l6-6 6 6"/>',
    chevronLeft: '<path d="m14 6-6 6 6 6"/>',
    chevronRight: '<path d="m10 6 6 6-6 6"/>',
    account: '<circle cx="12" cy="8" r="3.4"/><path d="M4.5 20c.8-3.4 3.6-5.3 7.5-5.3s6.7 1.9 7.5 5.3"/>',
    cart: '<path d="M3 4h2.2l2.2 11.2h10.9L20.5 7H6.1"/><circle cx="9" cy="19.4" r="1.3"/><circle cx="17" cy="19.4" r="1.3"/>',
    cartPlus: '<path d="M3 4h2.2l2.2 11.2h10.9L20.5 7H6.1"/><circle cx="9" cy="19.4" r="1.3"/><circle cx="17" cy="19.4" r="1.3"/><path d="M12 8.2v4.6M9.7 10.5h4.6"/>',
    close: '<path d="M5 5l14 14M19 5 5 19"/>',
    heart: '<path d="M12 20.3S4 15.1 4 9.4C4 6.7 6.1 4.8 8.6 4.8c1.5 0 2.7.7 3.4 1.8.7-1.1 1.9-1.8 3.4-1.8C17.9 4.8 20 6.7 20 9.4c0 5.7-8 10.9-8 10.9Z"/>',
    check: '<path d="m5 12.6 4.5 4.5L19 6.6"/>',
    star: '<path d="m12 3 2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8L12 3Z" fill="currentColor" stroke="none"/>',
    search: '<circle cx="10.8" cy="10.8" r="6.3"/><path d="m16 16 4.5 4.5"/>',
    shield: '<path d="M12 3 5 6v5.5c0 4.2 2.8 7.4 7 9.5 4.2-2.1 7-5.3 7-9.5V6l-7-3Z"/><path d="m8.8 12 2.2 2.2 4.4-4.6"/>',
    truck: '<path d="M3 6h11v10H3zM14 9h4l3 3.5V16h-7z"/><circle cx="7" cy="18" r="1.8"/><circle cx="17.5" cy="18" r="1.8"/>',
    chat: '<path d="M4 5h16v11H9l-5 4V5Z"/><path d="M8 9.5h8M8 12.8h5"/>',
    eye: '<path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="1.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
    trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l.9 13h9.2l.9-13M10 11v5.5M14 11v5.5"/>'
  };

  function icon(name, cls) {
    return '<svg class="' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  }

  function logoSvg(cls) {
    return '<svg class="' + (cls || '') + '" viewBox="0 0 64 64" aria-hidden="true">' +
      '<path d="M9 6h17v52H9z" fill="#F4F0E8"/>' +
      '<path d="M26 6c14.9 0 27 11.6 27 26S40.9 58 26 58V46.5c8.8 0 15.5-6.4 15.5-14.5S34.8 17.5 26 17.5V6z" fill="#FFB03A"/>' +
      '<circle cx="28.5" cy="32" r="9.5" fill="none" stroke="#FFB03A" stroke-width="1.6"/>' +
      '<circle cx="28.5" cy="32" r="4.2" fill="#FFB03A"/>' +
      '</svg>';
  }

  function logoHTML(cls) {
    return '<a class="logo ' + (cls || '') + '" href="index.html" aria-label="Delight Focus — на главную">' +
      logoSvg('logo__mark') +
      '<span class="logo__text"><span class="logo__name">DE<em>LIGHT</em></span><span class="logo__sub">Focus</span></span>' +
      '</a>';
  }

  function reticleSvg(cls) {
    return '<svg class="' + (cls || '') + '" viewBox="0 0 200 200" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true">' +
      '<circle cx="100" cy="100" r="78"/><circle cx="100" cy="100" r="52" stroke-dasharray="3 7"/><circle cx="100" cy="100" r="24"/>' +
      '<path d="M100 0v58M100 142v58M0 100h58M142 100h58"/>' +
      '<circle cx="100" cy="100" r="4.5" fill="currentColor" stroke="none"/>' +
      '<path d="M100 100 162 38" stroke-opacity=".55"/><path d="M100 100 38 38" stroke-opacity=".25"/>' +
      '</svg>';
  }

  /* ========================================================================
     Шапка, мобильное меню, футер
     ======================================================================== */

  var PAGE = document.body.getAttribute('data-page') || '';

  function activeNavId() {
    if (PAGE === 'product') return 'catalog';
    return PAGE;
  }

  function headerActionsHTML() {
    var user = state.user;
    var count = cartCount();
    var accountLabel = user ? (user.name.split(/\s+/)[0] || 'Кабинет') : 'Личный кабинет';
    return '' +
      '<a class="header-phone" href="' + esc(DF.brand.phoneHref) + '">' + esc(DF.brand.phone) + '</a>' +
      '<a class="header-pill" href="account.html" data-account-pill aria-label="' + (user ? 'Личный кабинет' : 'Войти в личный кабинет') + '" title="' + (user ? 'Личный кабинет' : 'Личный кабинет') + '">' +
        icon('account') +
        '<span class="header-pill__label">' + esc(accountLabel) + '</span>' +
      '</a>' +
      '<a class="header-pill header-cart" href="cart.html" aria-label="Корзина, товаров: ' + count + '" title="Корзина">' +
        icon('cart') +
        '<span class="cart-count"' + (count ? '' : ' hidden') + '>' + count + '</span>' +
      '</a>' +
      '<button class="burger" id="burger" type="button" data-action="toggle-menu" aria-label="Открыть меню" aria-expanded="false" aria-controls="mobileMenu">' +
        '<span></span><span></span><span></span>' +
      '</button>';
  }

  function renderHeader() {
    var host = document.getElementById('site-header');
    if (!host) return;
    var active = activeNavId();
    host.innerHTML = '<header class="site-header" id="headerBar">' +
      '<div class="container container--wide header-inner">' +
        logoHTML('') +
        '<nav class="site-nav" aria-label="Основная навигация">' +
          DF.nav.map(function (item) {
            return '<a class="site-nav__link' + (item.id === active ? ' is-active' : '') + '" href="' + item.href + '"' + (item.id === active ? ' aria-current="page"' : '') + '>' + esc(item.label) + '</a>';
          }).join('') +
        '</nav>' +
        '<div class="header-actions" id="headerActions">' + headerActionsHTML() + '</div>' +
      '</div>' +
    '</header>' +
    '<div class="mobile-menu" id="mobileMenu" aria-hidden="true">' +
      '<div class="mobile-menu__head">' +
        logoHTML('') +
        '<button class="mobile-menu__close" type="button" data-action="close-menu" aria-label="Закрыть меню">' + icon('close') + '</button>' +
      '</div>' +
      '<nav class="mobile-menu__nav" aria-label="Мобильная навигация">' +
        DF.nav.map(function (item, i) {
          return '<a class="mobile-menu__link' + (item.id === active ? ' is-active' : '') + '" href="' + item.href + '"><span>' + pad2(i + 1) + '</span>' + esc(item.label) + '</a>';
        }).join('') +
      '</nav>' +
      '<div class="mobile-menu__meta">' +
        '<a href="' + esc(DF.brand.phoneHref) + '">' + esc(DF.brand.phone) + '</a>' +
        '<a href="mailto:' + esc(DF.brand.email) + '">' + esc(DF.brand.email) + '</a>' +
        '<span class="mono">' + esc(DF.brand.city) + ' · ' + esc(DF.brand.hours) + '</span>' +
        '<a class="btn btn--primary" href="account.html">' + (state.user ? 'Личный кабинет' : 'Войти в личный кабинет') + icon('arrowUpRight', 'btn__icon') + '</a>' +
      '</div>' +
    '</div>';
    syncHeaderScroll();
  }

  function refreshHeaderActions() {
    var host = document.getElementById('headerActions');
    if (host) host.innerHTML = headerActionsHTML();
  }

  function syncHeaderScroll() {
    var bar = document.getElementById('headerBar');
    if (!bar) return;
    bar.classList.toggle('is-scrolled', window.scrollY > 24);
  }

  function setMenu(open) {
    var menu = document.getElementById('mobileMenu');
    if (!menu) return;
    menu.classList.toggle('is-open', open);
    menu.setAttribute('aria-hidden', open ? 'false' : 'true');
    document.body.classList.toggle('menu-open', open);
    var burger = document.getElementById('burger');
    if (burger) {
      burger.setAttribute('aria-expanded', open ? 'true' : 'false');
      burger.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
    }
    if (open) {
      window.setTimeout(function () { var first = menu.querySelector('.mobile-menu__link'); if (first) first.focus(); }, 120);
    } else if (burger) {
      burger.focus();
    }
  }

  function renderFooter() {
    var host = document.getElementById('site-footer');
    if (!host) return;
    var year = new Date().getFullYear();
    host.innerHTML = '<footer class="site-footer">' +
      '<div class="container">' +
        '<div class="footer-top">' +
          '<div class="footer-brand">' +
            logoHTML('logo--footer') +
            '<p class="footer-tagline">Архитектурное освещение полного цикла: концепция, светотехнический расчёт, проект, поставка, монтаж и сервис. Махачкала — работаем по России.</p>' +
          '</div>' +
          '<div class="footer-grid">' +
            '<div class="footer-col">' +
              '<span class="footer-col__title">Навигация</span>' +
              '<nav class="footer-nav" aria-label="Навигация в подвале">' +
                DF.nav.map(function (i) { return '<a href="' + i.href + '">' + esc(i.label) + '</a>'; }).join('') +
              '</nav>' +
            '</div>' +
            '<div class="footer-col">' +
              '<span class="footer-col__title">Контакты</span>' +
              '<a href="' + esc(DF.brand.phoneHref) + '">' + esc(DF.brand.phone) + '</a>' +
              '<a href="mailto:' + esc(DF.brand.email) + '">' + esc(DF.brand.email) + '</a>' +
              '<a href="' + esc(DF.brand.telegram) + '" target="_blank" rel="noopener">Telegram ' + esc(DF.brand.telegramLabel) + '</a>' +
              '<span>' + esc(DF.brand.address) + '</span>' +
            '</div>' +
            '<div class="footer-col">' +
              '<span class="footer-col__title">Клиентам</span>' +
              '<a href="account.html">Личный кабинет</a>' +
              '<a href="cart.html">Корзина и заказ</a>' +
              '<a href="partners.html">Стать партнёром</a>' +
              '<span>' + esc(DF.brand.hours) + '</span>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="footer-bottom">' +
          '<p>© ' + year + ' Delight Focus · Архитектурное освещение</p>' +
          '<p><a href="privacy.html">Политика конфиденциальности</a> · <a href="consent.html">Согласие на обработку данных</a> · <a href="brand.html">Айдентика</a></p>' +
          '<a class="to-top" href="#top">Наверх ' + icon('arrowUp') + '</a>' +
        '</div>' +
      '</div>' +
    '</footer>';
  }

  /* ========================================================================
     Тост, валидация, маска телефона, появление секций
     ======================================================================== */

  function toast(message) {
    var stack = document.getElementById('toastStack');
    if (!stack) {
      stack = document.createElement('div');
      stack.className = 'toast-stack';
      stack.id = 'toastStack';
      stack.setAttribute('aria-live', 'polite');
      document.body.appendChild(stack);
    }
    var node = document.createElement('div');
    node.className = 'toast';
    node.innerHTML = icon('check') + '<span>' + esc(message) + '</span>';
    stack.appendChild(node);
    window.setTimeout(function () {
      node.classList.add('is-leaving');
      window.setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 320);
    }, 3000);
  }

  function fieldWrap(input) {
    return input ? input.closest('.field') : null;
  }

  function setFieldError(input, message) {
    if (!input) return;
    var wrap = fieldWrap(input);
    if (wrap) {
      wrap.classList.add('is-invalid');
      var err = wrap.querySelector('.field__error');
      if (err) err.textContent = message;
    }
    input.setAttribute('aria-invalid', 'true');
  }

  function clearFieldError(input) {
    if (!input) return;
    var wrap = fieldWrap(input);
    if (wrap) wrap.classList.remove('is-invalid');
    input.removeAttribute('aria-invalid');
  }

  function clearFormErrors(form) {
    if (!form) return;
    $$('.field.is-invalid', form).forEach(function (f) { f.classList.remove('is-invalid'); });
    $$('.checkbox.is-invalid', form).forEach(function (f) { f.classList.remove('is-invalid'); });
    $$('[aria-invalid="true"]', form).forEach(function (el) { el.removeAttribute('aria-invalid'); });
  }

  function setFormStatus(form, text, type) {
    var status = form ? form.querySelector('.form-status') : null;
    if (!status) return;
    status.textContent = text;
    status.className = 'form-status is-visible ' + (type === 'success' ? 'is-success' : 'is-error');
  }

  function clearFormStatus(form) {
    var status = form ? form.querySelector('.form-status') : null;
    if (!status) return;
    status.textContent = '';
    status.className = 'form-status';
  }

  function focusFirstInvalid(form) {
    var first = form ? form.querySelector('.is-invalid input, .is-invalid select, .is-invalid textarea, .is-invalid .checkbox__box') : null;
    if (first && first.focus) first.focus();
  }

  function attachPhoneMask(input) {
    if (!input || input.dataset.maskAttached === '1') return;
    input.dataset.maskAttached = '1';
    input.setAttribute('inputmode', 'tel');
    input.setAttribute('autocomplete', 'tel');
    if (!input.getAttribute('placeholder')) input.setAttribute('placeholder', '+7 (___) ___-__-__');
    input.addEventListener('input', function () {
      var raw = input.value.replace(/[^\d+]/g, '');
      var d = raw.replace(/\D/g, '');
      if (!d) { input.value = ''; return; }
      if (d.charAt(0) === '8') d = '7' + d.slice(1);
      if (d.charAt(0) !== '7') d = '7' + d;
      d = d.slice(0, 11);
      var res = '+7';
      if (d.length > 1) res += ' (' + d.slice(1, 4);
      if (d.length >= 5) res += ') ' + d.slice(4, 7);
      if (d.length >= 8) res += '-' + d.slice(7, 9);
      if (d.length >= 10) res += '-' + d.slice(9, 11);
      input.value = res;
    });
  }

  function initPhoneMasks(root) {
    $$('input[data-phone]', root || document).forEach(attachPhoneMask);
  }

  function initReveal(root) {
    var nodes = $$('.reveal:not(.is-visible)', root || document);
    if (!nodes.length) return;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || !('IntersectionObserver' in window)) {
      nodes.forEach(function (n) { n.classList.add('is-visible'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.06, rootMargin: '0px 0px -36px 0px' });
    nodes.forEach(function (n) { io.observe(n); });
  }

  /* ========================================================================
     Корзина и избранное: действия
     ======================================================================== */

  function addToCart(id, qty) {
    var product = getProduct(id);
    if (!product) return false;
    var amount = Math.max(1, parseInt(qty, 10) || 1);
    var existing = state.cart.filter(function (c) { return c.id === id; })[0];
    var max = product.stock > 0 ? product.stock : 99;
    if (existing) {
      if (existing.qty >= max) {
        toast('В корзине уже максимальное количество: ' + max + ' шт.');
        return false;
      }
      existing.qty = Math.min(max, existing.qty + amount);
    } else {
      state.cart.push({ id: id, qty: Math.min(max, amount) });
    }
    saveCart();
    refreshHeaderActions();
    toast(product.name + ' — добавлено в корзину');
    return true;
  }

  function setCartQty(id, qty) {
    var product = getProduct(id);
    if (!product) return;
    var idx = -1;
    state.cart.forEach(function (c, i) { if (c.id === id) idx = i; });
    if (idx === -1) return;
    var max = product.stock > 0 ? product.stock : 99;
    var next = parseInt(qty, 10);
    if (isNaN(next) || next < 1) {
      state.cart.splice(idx, 1);
    } else {
      state.cart[idx].qty = Math.min(max, next);
    }
    saveCart();
    refreshHeaderActions();
  }

  function removeCartItem(id) {
    var product = getProduct(id);
    state.cart = state.cart.filter(function (c) { return c.id !== id; });
    saveCart();
    refreshHeaderActions();
    if (product) toast(product.name + ' — удалено из корзины');
  }

  function toggleFavorite(id) {
    var product = getProduct(id);
    if (!product) return;
    var exists = state.favorites.indexOf(id) !== -1;
    if (exists) state.favorites = state.favorites.filter(function (f) { return f !== id; });
    else state.favorites.push(id);
    saveFavorites();
    $$('[data-toggle-fav="' + id + '"]').forEach(function (btn) {
      btn.classList.toggle('is-active', !exists);
      btn.setAttribute('aria-pressed', !exists ? 'true' : 'false');
    });
    toast(exists ? product.name + ' — удалено из избранного' : product.name + ' — в избранном');
    if (PAGE === 'account' && state.user) renderAccountPage();
  }

  /* ========================================================================
     Разметка: проекты и товары
     ======================================================================== */

  function projectImageClass(project) {
    return project.id === 'meridian' ? ' project-card__img--portrait' : '';
  }

  function projectCardHTML(project, opts) {
    opts = opts || {};
    var index = opts.index || '01';
    var chip = opts.chip === false ? '' : '<span class="project-card__tag">' + esc(project.type) + '</span>';
    var desc = opts.main ? '<p class="project-card__desc">' + esc(project.tagline) + '</p>' : '';
    var attrs = opts.linkToModal
      ? 'href="#' + project.id + '" data-project-open="' + project.id + '"'
      : 'href="projects.html#' + project.id + '"';
    return '<a class="project-card reveal" ' + attrs + (opts.delay ? ' data-delay="' + opts.delay + '"' : '') + ' aria-label="' + esc(project.title) + ' — открыть проект">' +
      '<span class="project-card__media">' +
        '<img class="project-card__img' + projectImageClass(project) + '" src="' + project.image + '" alt="' + esc(project.title + ', ' + project.city + ' — архитектурная подсветка') + '" loading="lazy" width="1280" height="853">' +
      '</span>' +
      '<span class="project-card__shade"></span>' +
      '<span class="project-card__top">' +
        '<span class="project-card__index">' + esc(index) + '</span>' + chip +
      '</span>' +
      '<span class="project-card__body">' +
        '<span class="project-card__meta"><span>' + esc(project.city) + '</span><span>' + esc(project.year) + '</span><span>' + esc(project.temp) + '</span></span>' +
        '<span class="project-card__title">' + esc(project.title) + '</span>' +
        desc +
        '<span class="project-card__more">Смотреть проект ' + icon('arrowUpRight') + '</span>' +
      '</span>' +
    '</a>';
  }

  function productCardHTML(product) {
    var fav = state.favorites.indexOf(product.id) !== -1;
    var discount = product.oldPrice ? Math.round((1 - product.price / product.oldPrice) * 100) : 0;
    var badges = '';
    if (product.badge) badges += '<span class="badge">' + esc(product.badge) + '</span>';
    if (discount > 0) badges += '<span class="badge badge--muted">−' + discount + '%</span>';
    var low = product.stock > 0 && product.stock <= 10;
    var stockText = product.stock > 0 ? 'В наличии: ' + product.stock + ' шт.' : 'Под заказ';
    return '<article class="product-card" data-product-id="' + product.id + '">' +
      '<div class="product-card__media">' +
        '<a href="product.html?id=' + product.id + '" aria-label="' + esc(product.name) + ' — подробнее">' +
          '<img class="product-card__img" src="' + product.image + '" alt="' + esc(product.name + ' — ' + product.category.toLowerCase()) + '" loading="lazy" width="1100" height="733">' +
        '</a>' +
        (badges ? '<div class="product-card__badges">' + badges + '</div>' : '') +
      '</div>' +
      '<button class="fav-btn' + (fav ? ' is-active' : '') + '" type="button" data-toggle-fav="' + product.id + '" aria-pressed="' + (fav ? 'true' : 'false') + '" aria-label="Добавить в избранное: ' + esc(product.name) + '">' + icon('heart') + '</button>' +
      '<div class="product-card__body">' +
        '<span class="product-card__cat">' + esc(product.category) + '</span>' +
        '<h3 class="product-card__title"><a href="product.html?id=' + product.id + '">' + esc(product.name) + '</a></h3>' +
        '<p class="product-card__tagline">' + esc(product.tagline) + '</p>' +
        '<ul class="product-card__specs">' + product.shortSpecs.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul>' +
        '<div class="product-card__foot">' +
          '<div>' +
            '<div class="price">' + (product.oldPrice ? '<span class="price__old">' + money(product.oldPrice) + '</span>' : '') + '<span>' + money(product.price) + '</span></div>' +
            '<span class="product-card__stock' + (low ? ' product-card__stock--low' : '') + '">' + stockText + '</span>' +
          '</div>' +
          '<button class="add-btn" type="button" data-add-cart="' + product.id + '" aria-label="Добавить в корзину: ' + esc(product.name) + '">' + icon('cartPlus') + '</button>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  /* ========================================================================
     Модальное окно проекта
     ======================================================================== */

  var modalState = { lastFocus: null, onClose: null, open: false };

  function ensureModalRoot() {
    var root = document.getElementById('modalRoot');
    if (!root) {
      root = document.createElement('div');
      root.id = 'modalRoot';
      document.body.appendChild(root);
    }
    return root;
  }

  function openModal(html, label, onClose) {
    var root = ensureModalRoot();
    modalState.lastFocus = document.activeElement;
    modalState.onClose = onClose || null;
    modalState.open = true;
    root.innerHTML = '<div class="modal is-open" role="dialog" aria-modal="true" aria-label="' + esc(label || 'Диалог') + '">' +
      '<div class="modal__backdrop" data-modal-close></div>' +
      '<div class="modal__dialog" role="document">' + html + '</div>' +
    '</div>';
    document.body.classList.add('modal-open');
    window.setTimeout(function () {
      var closeBtn = root.querySelector('.modal__close');
      if (closeBtn) closeBtn.focus();
    }, 30);
  }

  function closeModal() {
    if (!modalState.open) return;
    var root = document.getElementById('modalRoot');
    if (root) root.innerHTML = '';
    document.body.classList.remove('modal-open');
    modalState.open = false;
    if (typeof modalState.onClose === 'function') {
      var cb = modalState.onClose;
      modalState.onClose = null;
      cb();
    }
    if (modalState.lastFocus && modalState.lastFocus.focus) modalState.lastFocus.focus();
  }

  function modalKeydown(e) {
    if (!modalState.open) return;
    if (e.key === 'Escape') { e.preventDefault(); closeModal(); return; }
    if (e.key !== 'Tab') return;
    var root = document.getElementById('modalRoot');
    var dialog = root ? root.querySelector('.modal__dialog') : null;
    if (!dialog) return;
    var items = $$('a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])', dialog).filter(function (el) {
      return el.offsetParent !== null;
    });
    if (!items.length) return;
    var first = items[0];
    var last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  function projectModalHTML(project) {
    var equip = project.equipment.map(function (id) { return getProduct(id); }).filter(Boolean);
    return '<button class="modal__close" type="button" data-modal-close aria-label="Закрыть окно проекта">' + icon('close') + '</button>' +
      '<div class="pm-hero">' +
        '<img src="' + project.image + '" alt="' + esc(project.title + ' — ' + project.type.toLowerCase()) + '">' +
        '<div class="pm-hero__grad"></div>' +
        '<div class="pm-hero__content">' +
          '<div class="pm-kicker"><span>' + esc(project.category) + '</span><span>' + esc(project.city) + '</span><span>' + esc(project.year) + '</span></div>' +
          '<h2 class="pm-title" id="pmTitle">' + esc(project.title) + '</h2>' +
        '</div>' +
      '</div>' +
      '<div class="pm-body">' +
        '<p class="pm-lead">' + esc(project.tagline) + '</p>' +
        '<div class="pm-facts">' +
          project.facts.map(function (f) { return '<div class="pm-fact"><b>' + esc(f[1]) + '</b><span>' + esc(f[0]) + '</span></div>'; }).join('') +
        '</div>' +
        '<div class="pm-grid">' +
          '<div class="pm-section">' +
            '<h3>Задача</h3>' +
            '<p>' + esc(project.challenge) + '</p>' +
            '<h3 style="margin-top:10px">Решение</h3>' +
            '<ul class="pm-list">' + project.solution.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul>' +
          '</div>' +
          '<div class="pm-section">' +
            '<h3>Объект</h3>' +
            '<p>' + esc(project.description) + '</p>' +
            '<h3 style="margin-top:10px">Результат</h3>' +
            '<div class="pm-result">' + esc(project.result) + '</div>' +
          '</div>' +
        '</div>' +
        (equip.length ? '<div class="pm-section"><h3>Оборудование в проекте</h3><div class="pm-equipment">' +
          equip.map(function (p) { return '<a href="product.html?id=' + p.id + '">' + esc(p.name) + '</a>'; }).join('') +
        '</div></div>' : '') +
        '<div class="pm-cta">' +
          '<p>Хотите такой же свет для своего объекта? Подготовим концепцию и расчёт под вашу задачу.</p>' +
          '<a class="btn btn--primary" href="contacts.html?project=' + encodeURIComponent(project.title) + '">Обсудить похожий проект ' + icon('arrowUpRight', 'btn__icon') + '</a>' +
        '</div>' +
      '</div>';
  }

  function openProjectModal(id, updateHash) {
    var project = getProject(id);
    if (!project) return;
    openModal(projectModalHTML(project), project.title, function () {
      if (updateHash !== false && PAGE === 'projects') {
        try { history.replaceState(null, '', window.location.pathname + window.location.search); } catch (e) { /* noop */ }
      }
    });
    if (updateHash !== false && PAGE === 'projects') {
      try { history.replaceState(null, '', window.location.pathname + window.location.search + '#' + id); } catch (e) { /* noop */ }
    }
  }

  /* ========================================================================
     Главная
     ======================================================================== */

  function initHome() {
    var main = getProject('severny-fasad');
    var side = [getProject('gelios'), getProject('astra')];
    var bento = document.getElementById('homeProjects');
    if (bento && main) {
      bento.innerHTML = '<div class="projects-bento__main">' + projectCardHTML(main, { index: '01', main: true }) + '</div>' +
        '<div class="projects-bento__side">' + side.map(function (p, i) {
          return p ? projectCardHTML(p, { index: pad2(i + 2), delay: i + 1, chip: true }) : '';
        }).join('') + '</div>';
    }

    var rail = document.getElementById('homeRail');
    if (rail) {
      var featured = ['focus-m12', 'liniya-l600', 'volna-w60', 'liniya-l1200-rgbw', 'beam-g48'].map(getProduct).filter(Boolean);
      rail.innerHTML = featured.map(productCardHTML).join('');
    }

    var prev = document.getElementById('railPrev');
    var next = document.getElementById('railNext');
    if (rail && prev && next) {
      var step = function () {
        var card = rail.querySelector('.product-card');
        return card ? card.getBoundingClientRect().width + 18 : 320;
      };
      var sync = function () {
        prev.disabled = rail.scrollLeft <= 4;
        next.disabled = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 4;
      };
      prev.addEventListener('click', function () { rail.scrollBy({ left: -step() * 1.5, behavior: 'smooth' }); });
      next.addEventListener('click', function () { rail.scrollBy({ left: step() * 1.5, behavior: 'smooth' }); });
      rail.addEventListener('scroll', sync, { passive: true });
      window.addEventListener('resize', sync);
      window.setTimeout(sync, 60);
    }

    bindLeadForm(document.getElementById('leadForm'), 'Заявка с главной');
  }

  /* ========================================================================
     Страница проектов
     ======================================================================== */

  var projectsFilter = { category: 'Все' };

  function renderProjectsGrid() {
    var grid = document.getElementById('projectsGrid');
    if (!grid) return;
    var list = DF.projects.filter(function (p) {
      return projectsFilter.category === 'Все' || p.category === projectsFilter.category;
    });
    grid.innerHTML = list.map(function (p, i) {
      return projectCardHTML(p, { index: pad2(i + 1), linkToModal: true });
    }).join('');
    var count = document.getElementById('projectsCount');
    if (count) count.textContent = list.length + ' ' + plural(list.length, ['проект', 'проекта', 'проектов']);
    var empty = document.getElementById('projectsEmpty');
    if (empty) empty.hidden = list.length > 0;
    initReveal(grid);
  }

  function initProjectsPage() {
    var fromUrl = qsParam('category');
    if (fromUrl && DF.projectCategories.indexOf(fromUrl) !== -1) projectsFilter.category = fromUrl;
    var filters = document.getElementById('projectFilters');
    if (filters) {
      filters.innerHTML = DF.projectCategories.map(function (cat) {
        var n = cat === 'Все' ? DF.projects.length : DF.projects.filter(function (p) { return p.category === cat; }).length;
        return '<button class="chip' + (cat === projectsFilter.category ? ' is-active' : '') + '" type="button" data-project-filter="' + esc(cat) + '">' + esc(cat) + ' <small>' + n + '</small></button>';
      }).join('');
    }
    var count = document.getElementById('projectsCount');
    if (count) count.textContent = DF.projects.length + ' ' + plural(DF.projects.length, ['проект', 'проекта', 'проектов']);
    renderProjectsGrid();

    var hash = window.location.hash.replace('#', '');
    if (hash && getProject(hash)) {
      window.setTimeout(function () { openProjectModal(hash, false); }, 80);
    }
    window.addEventListener('hashchange', function () {
      var id = window.location.hash.replace('#', '');
      if (id && getProject(id) && !modalState.open) openProjectModal(id, false);
    });
  }

  function plural(n, forms) {
    var a = Math.abs(n) % 100;
    var b = a % 10;
    if (a > 10 && a < 20) return forms[2];
    if (b > 1 && b < 5) return forms[1];
    if (b === 1) return forms[0];
    return forms[2];
  }

  /* ========================================================================
     Страница каталога
     ======================================================================== */

  var catalogState = { category: 'Все', sort: 'popular', query: '' };

  function filteredProducts() {
    var q = catalogState.query.trim().toLowerCase();
    var list = DF.products.filter(function (p) {
      var inCat = catalogState.category === 'Все' || p.category === catalogState.category;
      if (!inCat) return false;
      if (!q) return true;
      var hay = [p.name, p.category, p.tagline, p.description, p.shortSpecs.join(' '), p.badge].join(' ').toLowerCase();
      return hay.indexOf(q) !== -1;
    });
    if (catalogState.sort === 'price-asc') list.sort(function (a, b) { return a.price - b.price; });
    else if (catalogState.sort === 'price-desc') list.sort(function (a, b) { return b.price - a.price; });
    else if (catalogState.sort === 'rating') list.sort(function (a, b) { return b.rating - a.rating || b.reviews - a.reviews; });
    else if (catalogState.sort === 'new') {
      list.sort(function (a, b) {
        var an = a.badge === 'Новинка' ? 0 : 1;
        var bn = b.badge === 'Новинка' ? 0 : 1;
        return an - bn;
      });
    }
    return list;
  }

  function renderCatalog() {
    var grid = document.getElementById('catalogGrid');
    if (!grid) return;
    var list = filteredProducts();
    grid.innerHTML = list.map(productCardHTML).join('');
    var count = document.getElementById('catalogCount');
    if (count) count.innerHTML = 'Показано <b>' + list.length + '</b> из ' + DF.products.length + ' ' + plural(DF.products.length, ['позиции', 'позиций', 'позиций']);
    var empty = document.getElementById('catalogEmpty');
    if (empty) empty.hidden = list.length > 0;
    var chips = $$('[data-catalog-category]');
    chips.forEach(function (chip) { chip.classList.toggle('is-active', chip.getAttribute('data-catalog-category') === catalogState.category); });
  }

  function initCatalogPage() {
    var fromUrl = qsParam('category');
    if (fromUrl && DF.categories.indexOf(fromUrl) !== -1) catalogState.category = fromUrl;
    var fromQuery = qsParam('q');
    if (fromQuery) catalogState.query = fromQuery;
    var filters = document.getElementById('catalogFilters');
    if (filters) {
      filters.innerHTML = DF.categories.map(function (cat) {
        var n = cat === 'Все' ? DF.products.length : DF.products.filter(function (p) { return p.category === cat; }).length;
        return '<button class="chip' + (cat === catalogState.category ? ' is-active' : '') + '" type="button" data-catalog-category="' + esc(cat) + '">' + esc(cat) + ' <small>' + n + '</small></button>';
      }).join('');
    }
    var search = document.getElementById('catalogSearch');
    if (search) {
      search.value = catalogState.query;
      search.addEventListener('input', function () {
        catalogState.query = search.value;
        renderCatalog();
      });
    }
    var sort = document.getElementById('catalogSort');
    if (sort) {
      sort.addEventListener('change', function () {
        catalogState.sort = sort.value;
        renderCatalog();
      });
    }
    renderCatalog();
  }

  /* ========================================================================
     Страница товара
     ======================================================================== */

  function initProductPage() {
    var root = document.getElementById('productRoot');
    if (!root) return;
    var id = qsParam('id');
    var product = getProduct(id);
    if (!product) {
      root.innerHTML = '<div class="container"><div class="empty-state"><div class="empty-state__icon">' + icon('search') + '</div><h3>Товар не найден</h3><p>Возможно, ссылка устарела. Откройте каталог и выберите оборудование из актуальной линейки.</p><a class="btn btn--primary" href="catalog.html">Перейти в каталог ' + icon('arrowUpRight', 'btn__icon') + '</a></div></div>';
      return;
    }
    document.title = product.name + ' — купить в каталоге Delight Focus';
    var metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', product.name + ' — ' + product.tagline + ' Цена ' + money(product.price) + ', гарантия 5 лет, доставка по России.');
    var discount = product.oldPrice ? Math.round((1 - product.price / product.oldPrice) * 100) : 0;
    var fav = state.favorites.indexOf(product.id) !== -1;
    var related = DF.products.filter(function (p) { return p.id !== product.id && p.category === product.category; })
      .concat(DF.products.filter(function (p) { return p.id !== product.id && p.category !== product.category; })).slice(0, 3);

    root.innerHTML = '<div class="product-page"><div class="container">' +
      '<nav class="breadcrumbs product-breadcrumbs" aria-label="Хлебные крошки">' +
        '<a href="index.html">Главная</a><span aria-hidden="true">/</span>' +
        '<a href="catalog.html">Каталог</a><span aria-hidden="true">/</span>' +
        '<a href="catalog.html?category=' + encodeURIComponent(product.category) + '">' + esc(product.category) + '</a><span aria-hidden="true">/</span>' +
        '<span aria-current="page">' + esc(product.name) + '</span>' +
      '</nav>' +
      '<div class="product-detail">' +
        '<div class="product-gallery">' +
          '<div class="product-gallery__main">' +
            '<img src="' + product.image + '" alt="' + esc(product.name + ' — ' + product.category.toLowerCase()) + '" width="1100" height="733">' +
            (product.badge ? '<span class="badge product-gallery__badge">' + esc(product.badge) + '</span>' : '') +
          '</div>' +
          '<div class="product-gallery__caption"><span>DF / ' + esc(product.id.toUpperCase()) + '</span><span>Серия Delight Focus · ' + esc(product.category) + '</span></div>' +
        '</div>' +
        '<div class="product-info" data-buy-scope>' +
          '<div class="product-info__top">' +
            '<span class="product-info__cat">' + esc(product.category) + ' · арт. ' + esc(product.id.toUpperCase()) + '</span>' +
            '<span class="product-rating">' + icon('star') + '<b>' + product.rating.toFixed(1) + '</b> · ' + product.reviews + ' ' + plural(product.reviews, ['отзыв', 'отзыва', 'отзывов']) + '</span>' +
          '</div>' +
          '<h1 class="product-info__title">' + esc(product.name) + '</h1>' +
          '<p class="product-info__tagline">' + esc(product.tagline) + '</p>' +
          '<div class="product-price">' +
            '<span class="product-price__now">' + money(product.price) + '</span>' +
            (product.oldPrice ? '<span class="product-price__old">' + money(product.oldPrice) + '</span><span class="product-price__save">выгода ' + discount + '%</span>' : '') +
          '</div>' +
          '<ul class="product-short-specs">' + product.shortSpecs.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul>' +
          '<p class="product-info__desc">' + esc(product.description) + '</p>' +
          '<div class="buy-row">' +
            '<div class="qty" aria-label="Количество">' +
              '<button class="qty__btn" type="button" data-qty-action="dec" aria-label="Уменьшить количество">−</button>' +
              '<input class="qty__input" type="number" id="productQty" value="1" min="1" max="' + Math.max(1, product.stock) + '" inputmode="numeric" aria-label="Количество">' +
              '<button class="qty__btn" type="button" data-qty-action="inc" aria-label="Увеличить количество">+</button>' +
            '</div>' +
            '<button class="btn btn--primary" type="button" data-add-cart="' + product.id + '" data-use-qty="true" data-label="В корзину">' + icon('cartPlus', 'btn__icon') + '<span>В корзину</span></button>' +
            '<button class="btn btn--outline" type="button" id="buyNowBtn">Купить сразу ' + icon('arrowRight', 'btn__icon') + '</button>' +
            '<button class="fav-btn' + (fav ? ' is-active' : '') + '" type="button" data-toggle-fav="' + product.id + '" aria-pressed="' + (fav ? 'true' : 'false') + '" aria-label="Добавить в избранное" style="position:static;width:52px;height:52px;background:transparent">' + icon('heart') + '</button>' +
          '</div>' +
          '<div class="product-perks">' +
            '<div class="perk">' + icon('truck') + '<span>Доставка по России<br>бесплатно от ' + money(FREE_DELIVERY_FROM) + '</span></div>' +
            '<div class="perk">' + icon('shield') + '<span>Гарантия<br>до 5 лет</span></div>' +
            '<div class="perk">' + icon('chat') + '<span>Помощь инженера<br>с подбором и расчётом</span></div>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="product-sections">' +
        '<div class="product-block">' +
          '<h2>Особенности</h2>' +
          '<ul class="feature-list">' + product.features.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ul>' +
          '<h2 style="margin-top:32px">Комплект поставки</h2>' +
          '<ul class="included-list">' + product.included.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ul>' +
        '</div>' +
        '<div class="product-block">' +
          '<h2>Технические характеристики</h2>' +
          '<dl class="spec-table">' + product.specs.map(function (row) { return '<div class="spec-row"><dt>' + esc(row[0]) + '</dt><dd>' + esc(row[1]) + '</dd></div>'; }).join('') + '</dl>' +
        '</div>' +
      '</div>' +
      '<section class="related">' +
        '<div class="section-head"><div class="section-head__main"><span class="section-head__index">Ещё из каталога</span><h2 class="h2 section-head__title">С этим часто <em>смотрят</em></h2></div><div class="section-head__aside"><a class="arrow-link" href="catalog.html">Весь каталог ' + icon('arrowUpRight') + '</a></div></div>' +
        '<div class="product-grid">' + related.map(productCardHTML).join('') + '</div>' +
      '</section>' +
    '</div></div>';

    var qtyInput = document.getElementById('productQty');
    var buyScope = root.querySelector('[data-buy-scope]');
    if (qtyInput && buyScope) {
      buyScope.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-qty-action]');
        if (!btn) return;
        var maxVal = parseInt(qtyInput.max, 10) || 99;
        var cur = parseInt(qtyInput.value, 10) || 1;
        qtyInput.value = btn.getAttribute('data-qty-action') === 'inc' ? Math.min(maxVal, cur + 1) : Math.max(1, cur - 1);
      });
      qtyInput.addEventListener('change', function () {
        var maxVal = parseInt(qtyInput.max, 10) || 99;
        qtyInput.value = Math.max(1, Math.min(maxVal, parseInt(qtyInput.value, 10) || 1));
      });
    }
    var buyNow = document.getElementById('buyNowBtn');
    if (buyNow) {
      buyNow.addEventListener('click', function () {
        var qty = qtyInput ? parseInt(qtyInput.value, 10) || 1 : 1;
        if (addToCart(product.id, qty)) window.location.href = 'cart.html';
      });
    }
    initReveal(root);
  }

  /* ========================================================================
     Проверка полей и пароли
     ======================================================================== */

  function validEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || '').trim()); }
  function validName(v) { return String(v || '').trim().length >= 2; }
  function validPhone(v) { var d = digits(v); return d.length === 11 && d.charAt(0) === '7'; }
  function firstName(name) { return String(name || '').trim().split(/\s+/)[0] || 'друг'; }

  function validateField(input, condition, message) {
    if (!input) return true;
    if (!condition) { setFieldError(input, message); return false; }
    clearFieldError(input);
    return true;
  }

  function bytesToHex(buffer) {
    var bytes = new Uint8Array(buffer);
    var out = '';
    for (var i = 0; i < bytes.length; i++) out += ('0' + bytes[i].toString(16)).slice(-2);
    return out;
  }

  /* Резервный хеш для окружений без crypto.subtle (например, file://). */
  function fallbackHash(str) {
    var h1 = 0x811c9dc5;
    var h2 = 0xc2b2ae35;
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193);
      h2 = Math.imul(h2 ^ c, 0x85ebca6b) ^ (h2 >>> 13);
    }
    function hex(n) { return ('00000000' + (n >>> 0).toString(16)).slice(-8); }
    return hex(h1) + hex(h2) + hex(h1 ^ h2) + hex(Math.imul(h1, h2));
  }

  function randomHex(len) {
    var out = '';
    try {
      var arr = new Uint8Array(Math.ceil(len / 2));
      (window.crypto || window.msCrypto).getRandomValues(arr);
      for (var i = 0; i < arr.length; i++) out += ('0' + arr[i].toString(16)).slice(-2);
    } catch (e) {
      for (var j = 0; j < len; j++) out += Math.floor(Math.random() * 16).toString(16);
    }
    return out.slice(0, len);
  }

  function hashPassword(password, salt) {
    var data = salt + ':' + password + ':delight-focus';
    try {
      if (window.crypto && window.crypto.subtle && window.TextEncoder) {
        return window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(data)).then(bytesToHex, function () { return fallbackHash(data); });
      }
    } catch (e) { /* переходим к резервному хешу */ }
    return Promise.resolve(fallbackHash(data));
  }

  /* ========================================================================
     Формы заявок
     ======================================================================== */

  function bindLeadForm(form, source) {
    if (!form || form.dataset.leadBound === '1') return;
    form.dataset.leadBound = '1';
    initPhoneMasks(form);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      clearFormErrors(form);
      clearFormStatus(form);
      var name = form.querySelector('[name="name"]');
      var phone = form.querySelector('[name="phone"]');
      var email = form.querySelector('[name="email"]');
      var message = form.querySelector('[name="message"]');
      var topic = form.querySelector('[name="topic"]');
      var company = form.querySelector('[name="company"]');
      var consent = form.querySelector('[name="consent"]');
      var ok = true;
      if (name && !validateField(name, validName(name.value), 'Укажите имя — минимум 2 символа')) ok = false;
      if (phone && !validateField(phone, validPhone(phone.value), 'Введите телефон в формате +7 (___) ___-__-__')) ok = false;
      if (email && email.value.trim() && !validateField(email, validEmail(email.value), 'Проверьте формат e-mail, например name@company.ru')) ok = false;
      if (consent && !consent.checked) {
        var box = consent.closest('.checkbox');
        if (box) box.classList.add('is-invalid');
        ok = false;
      }
      if (!ok) {
        setFormStatus(form, 'Проверьте выделенные поля и попробуйте ещё раз.', 'error');
        focusFirstInvalid(form);
        return;
      }
      var leads = store.get(KEYS.leads, []);
      if (!Array.isArray(leads)) leads = [];
      leads.push({
        id: 'L-' + Date.now().toString(36) + '-' + randomHex(4),
        source: source || 'Форма на сайте',
        name: name ? name.value.trim().replace(/\s+/g, ' ') : '',
        phone: phone ? phone.value.trim() : '',
        email: email ? email.value.trim() : '',
        company: company ? company.value.trim() : '',
        topic: topic ? topic.value : '',
        message: message ? message.value.trim() : '',
        page: window.location.pathname,
        createdAt: new Date().toISOString()
      });
      store.set(KEYS.leads, leads);
      form.reset();
      clearFormErrors(form);
      setFormStatus(form, (name && name.value.trim() ? '' : '') + 'Заявка отправлена. Спасибо! Менеджер Delight Focus свяжется с вами в течение рабочего дня.', 'success');
      toast('Заявка отправлена — мы свяжемся с вами');
    });
  }

  function initContactsPage() {
    var form = document.getElementById('contactForm');
    bindLeadForm(form, 'Страница контактов');
    var project = qsParam('project');
    if (project && form) {
      var msg = form.querySelector('[name="message"]');
      if (msg && !msg.value) msg.value = 'Здравствуйте! Хочу обсудить проект, похожий на «' + project + '». Расскажите, пожалуйста, о стоимости и сроках.';
      var topic = form.querySelector('[name="topic"]');
      if (topic) {
        var opt = topic.querySelector('option[value="project"]');
        if (opt) topic.value = 'project';
      }
    }
  }

  /* ========================================================================
     Корзина: разметка и сценарии
     ======================================================================== */

  var cartUI = { bound: false, placedOrder: null };
  var checkoutState = { delivery: 'delivery', payment: 'card' };
  var PAYMENT_LABELS = { card: 'Картой онлайн', invoice: 'Счёт для юрлица', manager: 'Обсудить с менеджером' };

  function cartHeadHTML(count) {
    return '<div class="cart-head"><span class="eyebrow">Корзина · ' + count + ' ' + plural(count, ['товар', 'товара', 'товаров']) + '</span>' +
      '<h1 class="h1 cart-head__title">Ваш <em>заказ</em></h1>' +
      '<p class="lead">Проверьте состав и количество. Промокод, доставку и способ оплаты можно выбрать ниже.</p></div>';
  }

  function cartItemsHTML() {
    var d = cartDetails();
    return d.items.map(function (it) {
      var p = it.product;
      return '<article class="cart-item">' +
        '<a href="product.html?id=' + p.id + '" aria-label="' + esc(p.name) + ' — открыть товар"><img class="cart-item__img" src="' + p.image + '" alt="' + esc(p.name) + '" width="104" height="78"></a>' +
        '<div class="cart-item__info">' +
          '<span class="cart-item__cat">' + esc(p.category) + '</span>' +
          '<a class="cart-item__title" href="product.html?id=' + p.id + '">' + esc(p.name) + '</a>' +
          '<span class="cart-item__meta">' + esc(p.shortSpecs.join(' · ')) + '</span>' +
          '<div class="cart-item__controls">' +
            '<div class="qty qty--sm">' +
              '<button class="qty__btn" type="button" data-cart-qty="dec" aria-label="Уменьшить количество: ' + esc(p.name) + '">−</button>' +
              '<input class="qty__input" type="number" inputmode="numeric" min="1" max="' + Math.max(1, p.stock) + '" value="' + it.qty + '" data-cart-qty-input="' + p.id + '" aria-label="Количество: ' + esc(p.name) + '">' +
              '<button class="qty__btn" type="button" data-cart-qty="inc" aria-label="Увеличить количество: ' + esc(p.name) + '">+</button>' +
            '</div>' +
            '<button class="cart-item__remove" type="button" data-cart-remove="' + p.id + '">Удалить</button>' +
          '</div>' +
        '</div>' +
        '<div class="cart-item__price"><span>' + money(p.price * it.qty) + '</span><small>' + money(p.price) + ' / шт.</small></div>' +
      '</article>';
    }).join('');
  }

  function cartSummaryHTML() {
    var details = cartDetails();
    var totals = computeTotals(checkoutState.delivery, details);
    var rows = '';
    rows += '<div class="summary-row"><span>Товары (' + details.count + ')</span><b>' + money(details.subtotal) + '</b></div>';
    if (details.discount > 0) {
      rows += '<div class="summary-row summary-row--discount"><span>Скидка ' + esc(details.promoCode) + '</span><b>−' + money(details.discount) + '</b></div>';
    }
    rows += '<div class="summary-row"><span>Доставка</span><b>' + (checkoutState.delivery === 'pickup' ? 'Самовывоз' : (totals.deliveryCost === 0 ? 'Бесплатно' : money(totals.deliveryCost))) + '</b></div>';
    rows += '<div class="summary-row summary-row--total"><span>К оплате</span><b>' + money(totals.total) + '</b></div>';

    var promoBlock;
    if (details.promoCode && details.promo) {
      var note = details.promoEligible
        ? esc(details.promoCode) + ' · ' + esc(details.promo.label)
        : esc(details.promoCode) + ' · ' + esc(details.promo.label) + ' — пока не применён: минимальная сумма заказа ' + money(details.promo.min);
      promoBlock = '<div class="promo-applied' + (details.promoEligible ? '' : ' promo-applied--off') + '"><span>' + note + '</span><button type="button" data-promo-remove>Убрать</button></div>';
    } else {
      promoBlock = '<div class="promo-form">' +
          '<input class="input" id="promoInput" type="text" placeholder="Промокод" aria-label="Промокод" autocomplete="off" maxlength="20">' +
          '<button class="btn btn--outline btn--sm" type="button" data-promo-apply>Применить</button>' +
        '</div>' +
        '<p class="summary-note" id="promoHint">Есть промокод? Введите его здесь — скидка пересчитается сразу.</p>';
    }
    return '<div class="summary-card">' +
      '<h2>Итого</h2>' +
      '<div class="summary-rows">' + rows + '</div>' +
      promoBlock +
      '<p class="summary-note">Бесплатная доставка по России при заказе от ' + money(FREE_DELIVERY_FROM) + '. Самовывоз из Махачкалы — бесплатно.</p>' +
    '</div>';
  }

  function renderSummary() {
    var host = document.getElementById('cartSummary');
    if (host) host.innerHTML = cartSummaryHTML();
    var totalEl = document.getElementById('checkoutTotal');
    if (totalEl) totalEl.textContent = money(computeTotals(checkoutState.delivery).total);
  }

  function renderCartItems() {
    var host = document.getElementById('cartItems');
    if (host) host.innerHTML = cartItemsHTML();
  }

  function applyPromo() {
    var input = document.getElementById('promoInput');
    if (!input) return;
    var hint = document.getElementById('promoHint');
    var code = input.value.trim().toUpperCase();
    if (!code) {
      if (hint) { hint.textContent = 'Введите промокод.'; hint.style.color = 'var(--danger)'; }
      input.focus();
      return;
    }
    var promo = DF.promos[code];
    var details = cartDetails();
    if (!promo) {
      if (hint) { hint.textContent = 'Промокод «' + code + '» не найден. Проверьте написание.'; hint.style.color = 'var(--danger)'; }
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      return;
    }
    if (details.subtotal < (promo.min || 0)) {
      if (hint) { hint.textContent = 'Промокод ' + code + ' действует при заказе от ' + money(promo.min) + '. Добавьте товаров ещё на ' + money(promo.min - details.subtotal) + '.'; hint.style.color = 'var(--danger)'; }
      input.focus();
      return;
    }
    state.promo = code;
    savePromo();
    renderSummary();
    toast('Промокод ' + code + ' применён: ' + promo.label);
  }

  function authRequiredHTML() {
    return '<section class="auth-required" id="checkout">' +
      '<span class="auth-required__icon" aria-hidden="true">' + icon('lock') + '</span>' +
      '<h2>Войдите, чтобы оформить заказ</h2>' +
      '<p>Оформление доступно зарегистрированным клиентам: так вы сможете отслеживать статус заказа, хранить историю покупок и повторять заказы в пару кликов. Регистрация занимает меньше минуты.</p>' +
      '<div class="auth-required__actions">' +
        '<a class="btn btn--primary" href="account.html?tab=login&next=cart.html%23checkout">Войти ' + icon('arrowUpRight', 'btn__icon') + '</a>' +
        '<a class="btn btn--outline" href="account.html?tab=register&next=cart.html%23checkout">Зарегистрироваться</a>' +
      '</div>' +
    '</section>';
  }

  function checkoutHTML() {
    var u = state.user;
    var totals = computeTotals(checkoutState.delivery, cartDetails());
    var isPickup = checkoutState.delivery === 'pickup';
    var freeDelivery = computeTotals('delivery', cartDetails()).deliveryCost === 0;
    return '<section class="checkout-block" id="checkout">' +
      '<div class="checkout-block__head"><h2>Оформление заказа</h2><p>Проверьте контактные данные и выберите способ доставки и оплаты. Поля со звёздочкой обязательны.</p></div>' +
      '<form class="checkout-form" id="checkoutForm" novalidate>' +
        '<div class="form-section"><span class="form-section__title">01 · Получатель</span><div class="form-grid">' +
          '<div class="field"><label for="coName">Имя и фамилия <span class="req">*</span></label><input class="input" id="coName" name="name" type="text" autocomplete="name" value="' + esc(u.name) + '"><span class="field__error" role="alert"></span></div>' +
          '<div class="field"><label for="coPhone">Телефон <span class="req">*</span></label><input class="input" id="coPhone" name="phone" type="tel" data-phone value="' + esc(u.phone || '') + '"><span class="field__error" role="alert"></span></div>' +
          '<div class="field field--full"><label for="coEmail">E-mail</label><input class="input" id="coEmail" type="email" value="' + esc(u.email) + '" readonly aria-readonly="true"><span class="field__hint">Это ваш логин. На этот адрес менеджер пришлёт счёт и документы по заказу.</span></div>' +
        '</div></div>' +
        '<div class="form-section"><span class="form-section__title">02 · Доставка</span>' +
          '<div class="radio-cards">' +
            '<label class="radio-card"><input type="radio" name="delivery" value="delivery"' + (isPickup ? '' : ' checked') + '><b>Доставка по России</b><small>Транспортной компанией, 3–7 дней · ' + (freeDelivery ? 'бесплатно' : money(DELIVERY_PRICE)) + '</small></label>' +
            '<label class="radio-card"><input type="radio" name="delivery" value="pickup"' + (isPickup ? ' checked' : '') + '><b>Самовывоз</b><small>' + esc(DF.brand.city) + ', ' + esc(DF.brand.addressShort) + ' · бесплатно</small></label>' +
          '</div>' +
          '<div id="deliveryFields"' + (isPickup ? ' hidden' : '') + '><div class="form-grid">' +
            '<div class="field"><label for="coCity">Город <span class="req">*</span></label><input class="input" id="coCity" name="city" type="text" autocomplete="address-level2" value="' + esc(u.city || '') + '" placeholder="Москва"><span class="field__error" role="alert"></span></div>' +
            '<div class="field"><label for="coAddress">Адрес доставки <span class="req">*</span></label><input class="input" id="coAddress" name="address" type="text" autocomplete="street-address" placeholder="Улица, дом, корпус, офис"><span class="field__error" role="alert"></span></div>' +
          '</div></div>' +
        '</div>' +
        '<div class="form-section"><span class="form-section__title">03 · Оплата</span>' +
          '<div class="radio-cards radio-cards--three">' +
            '<label class="radio-card"><input type="radio" name="payment" value="card"' + (checkoutState.payment === 'card' ? ' checked' : '') + '><b>Картой онлайн</b><small>Карта или СБП · ссылку пришлёт менеджер</small></label>' +
            '<label class="radio-card"><input type="radio" name="payment" value="invoice"' + (checkoutState.payment === 'invoice' ? ' checked' : '') + '><b>Счёт для юрлица</b><small>Оплата по счёту, закрывающие документы</small></label>' +
            '<label class="radio-card"><input type="radio" name="payment" value="manager"' + (checkoutState.payment === 'manager' ? ' checked' : '') + '><b>Обсудить с менеджером</b><small>Подбор, скидка на объём, этапы</small></label>' +
          '</div>' +
          '<div id="companyFields"' + (checkoutState.payment === 'invoice' ? '' : ' hidden') + '><div class="form-grid">' +
            '<div class="field"><label for="coCompany">Название организации <span class="req">*</span></label><input class="input" id="coCompany" name="company" type="text" autocomplete="organization" placeholder="ООО «Пример»"><span class="field__error" role="alert"></span></div>' +
            '<div class="field"><label for="coInn">ИНН <span class="req">*</span></label><input class="input" id="coInn" name="inn" type="text" inputmode="numeric" maxlength="12" placeholder="10 или 12 цифр"><span class="field__error" role="alert"></span></div>' +
          '</div></div>' +
        '</div>' +
        '<div class="form-section"><span class="form-section__title">04 · Подтверждение</span>' +
          '<label class="checkbox"><input type="checkbox" id="coConsent" name="consent"><span class="checkbox__box"></span><span>Я согласен с <a href="privacy.html" target="_blank" rel="noopener">политикой конфиденциальности</a> и даю согласие на обработку персональных данных <span style="color:var(--accent)">*</span></span></label>' +
          '<label class="checkbox"><input type="checkbox" id="coNews" name="news"><span class="checkbox__box"></span><span>Хочу получать новости о новых светильниках, проектах и спецпредложениях</span></label>' +
          '<div class="form-status" role="status" aria-live="polite"></div>' +
          '<button class="btn btn--primary btn--block" type="submit">Подтвердить заказ · <span id="checkoutTotal">' + money(totals.total) + '</span></button>' +
          '<p class="form-note">Оплата на сайте не проводится: менеджер Delight Focus свяжется с вами в течение рабочего дня, подтвердит наличие и сроки, пришлёт счёт или ссылку на оплату. Заказ сохранится в личном кабинете.</p>' +
        '</div>' +
      '</form>' +
    '</section>';
  }

  function orderSuccessHTML(order) {
    var st = STATUS[order.status] || STATUS.awaiting;
    var places = order.items.reduce(function (sum, it) { return sum + it.qty; }, 0);
    var goodsTotal = order.total - (order.deliveryCost || 0);
    return '<div class="order-success" role="status">' +
      '<span class="order-success__icon" aria-hidden="true">' + icon('check') + '</span>' +
      '<span class="order-success__number">Заказ № ' + esc(order.id) + '</span>' +
      '<h2>Заказ оформлен</h2>' +
      '<p>Спасибо, ' + esc(firstName(order.customer.name)) + '! Менеджер Delight Focus свяжется с вами по телефону ' + esc(order.customer.phone) + ' в течение рабочего дня, подтвердит наличие и сроки, пришлёт счёт или ссылку на оплату.</p>' +
      '<div class="order-success__details">' +
        '<div><span>Состав заказа</span><b>' + places + ' ' + plural(places, ['товар', 'товара', 'товаров']) + ' на ' + money(goodsTotal) + '</b></div>' +
        '<div><span>Доставка</span><b>' + esc(order.deliveryLabel) + (order.deliveryMethod === 'delivery' && order.customer.city ? ', ' + esc(order.customer.city) : '') + '</b></div>' +
        '<div><span>Оплата</span><b>' + esc(order.paymentLabel) + ' · ' + esc(st.label) + '</b></div>' +
      '</div>' +
      '<div class="order-success__actions">' +
        '<a class="btn btn--primary" href="account.html#orders">Личный кабинет ' + icon('arrowUpRight', 'btn__icon') + '</a>' +
        '<a class="btn btn--outline" href="catalog.html">Продолжить покупки</a>' +
      '</div>' +
    '</div>';
  }

  function renderCartPage() {
    var root = document.getElementById('cartRoot');
    if (!root) return;
    if (cartUI.placedOrder) {
      root.innerHTML = orderSuccessHTML(cartUI.placedOrder);
      return;
    }
    var details = cartDetails();
    if (!details.items.length) {
      root.innerHTML = '<div class="cart-head"><span class="eyebrow">Корзина</span><h1 class="h1 cart-head__title">Пока <em>пусто</em></h1></div>' +
        '<div class="empty-state"><div class="empty-state__icon">' + icon('cart') + '</div>' +
          '<h3>В корзине нет товаров</h3>' +
          '<p>Загляните в каталог: прожекторы, линейные светильники, заливающие приборы и системы управления для архитектурного света.</p>' +
          '<div class="empty-state__actions"><a class="btn btn--primary" href="catalog.html">Перейти в каталог ' + icon('arrowUpRight', 'btn__icon') + '</a>' +
          (state.favorites.length ? '<a class="btn btn--outline" href="account.html#favorites">Избранное (' + state.favorites.length + ')</a>' : '') + '</div>' +
        '</div>';
      return;
    }
    root.innerHTML = cartHeadHTML(details.count) +
      '<div class="cart-layout">' +
        '<div class="cart-main">' +
          '<div class="cart-items" id="cartItems">' + cartItemsHTML() + '</div>' +
          (state.user ? checkoutHTML() : authRequiredHTML()) +
        '</div>' +
        '<aside class="cart-aside" id="cartSummary">' + cartSummaryHTML() + '</aside>' +
      '</div>';
    var form = document.getElementById('checkoutForm');
    if (form) bindCheckoutForm(form);
  }

  function cartRootClick(e) {
    var t = e.target.closest('[data-cart-qty]');
    if (t) {
      var wrap = t.closest('.qty');
      var input = wrap ? wrap.querySelector('.qty__input') : null;
      if (!input) return;
      var id = input.getAttribute('data-cart-qty-input');
      var cur = parseInt(input.value, 10) || 1;
      setCartQty(id, t.getAttribute('data-cart-qty') === 'inc' ? cur + 1 : cur - 1);
      renderCartItems();
      renderSummary();
      var again = document.querySelector('[data-cart-qty-input="' + id + '"]');
      if (again && document.activeElement === document.body) { /* фокус остаётся на кнопке через делегирование */ }
      return;
    }
    t = e.target.closest('[data-cart-remove]');
    if (t) {
      removeCartItem(t.getAttribute('data-cart-remove'));
      renderCartPage();
      return;
    }
    if (e.target.closest('[data-promo-apply]')) { applyPromo(); return; }
    t = e.target.closest('[data-promo-remove]');
    if (t) {
      state.promo = '';
      savePromo();
      renderSummary();
      toast('Промокод убран');
    }
  }

  function bindCheckoutForm(form) {
    initPhoneMasks(form);
    form.addEventListener('change', function (e) {
      var el = e.target;
      if (el.name === 'delivery') {
        checkoutState.delivery = el.value;
        var df = document.getElementById('deliveryFields');
        if (df) df.hidden = checkoutState.delivery !== 'delivery';
        renderSummary();
      } else if (el.name === 'payment') {
        checkoutState.payment = el.value;
        var cf = document.getElementById('companyFields');
        if (cf) cf.hidden = checkoutState.payment !== 'invoice';
        clearFormErrors(form);
      }
      if (el.matches && el.matches('.checkbox input')) {
        var box = el.closest('.checkbox');
        if (box) box.classList.remove('is-invalid');
      }
      if (el.matches && el.matches('.input')) clearFieldError(el);
    });
    form.addEventListener('input', function (e) {
      if (e.target.matches && e.target.matches('.input')) clearFieldError(e.target);
    });
    form.addEventListener('submit', handleCheckout);
  }

  function nextOrderId() {
    var d = new Date();
    var stamp = String(d.getFullYear()).slice(2) + pad2(d.getMonth() + 1) + pad2(d.getDate());
    var existing = getOrders().map(function (o) { return o.id; });
    var id;
    do { id = 'DF-' + stamp + '-' + Math.floor(1000 + Math.random() * 9000); } while (existing.indexOf(id) !== -1);
    return id;
  }

  function handleCheckout(e) {
    e.preventDefault();
    var form = e.currentTarget;
    clearFormErrors(form);
    clearFormStatus(form);
    var name = document.getElementById('coName');
    var phone = document.getElementById('coPhone');
    var city = document.getElementById('coCity');
    var address = document.getElementById('coAddress');
    var company = document.getElementById('coCompany');
    var inn = document.getElementById('coInn');
    var consent = document.getElementById('coConsent');
    var news = document.getElementById('coNews');
    var isDelivery = checkoutState.delivery === 'delivery';
    var isInvoice = checkoutState.payment === 'invoice';
    var ok = true;
    if (!validateField(name, validName(name.value), 'Укажите имя и фамилию получателя')) ok = false;
    if (!validateField(phone, validPhone(phone.value), 'Введите телефон в формате +7 (___) ___-__-__')) ok = false;
    if (isDelivery) {
      if (!validateField(city, String(city.value).trim().length >= 2, 'Укажите город доставки')) ok = false;
      if (!validateField(address, String(address.value).trim().length >= 5, 'Укажите улицу, дом, корпус или офис')) ok = false;
    }
    if (isInvoice) {
      if (!validateField(company, String(company.value).trim().length >= 2, 'Укажите название организации')) ok = false;
      var innDigits = digits(inn.value);
      if (!validateField(inn, innDigits.length === 10 || innDigits.length === 12, 'ИНН состоит из 10 или 12 цифр')) ok = false;
    }
    if (!consent.checked) {
      var box = consent.closest('.checkbox');
      if (box) box.classList.add('is-invalid');
      ok = false;
    }
    if (!ok) {
      setFormStatus(form, 'Проверьте выделенные поля — без них мы не сможем принять заказ.', 'error');
      focusFirstInvalid(form);
      return;
    }
    var details = cartDetails();
    var user = state.user;
    if (!details.items.length || !user) { renderCartPage(); return; }
    var totals = computeTotals(checkoutState.delivery, details);
    var order = {
      id: nextOrderId(),
      email: user.email,
      items: details.items.map(function (it) {
        return { id: it.product.id, name: it.product.name, price: it.product.price, qty: it.qty, image: it.product.image };
      }),
      subtotal: totals.subtotal,
      discount: totals.discount,
      promo: details.discount > 0 ? details.promoCode : '',
      deliveryCost: totals.deliveryCost,
      total: totals.total,
      deliveryMethod: checkoutState.delivery,
      deliveryLabel: isDelivery ? 'Транспортной компанией' : 'Самовывоз, ' + DF.brand.city,
      payment: checkoutState.payment,
      paymentLabel: PAYMENT_LABELS[checkoutState.payment] || 'Картой онлайн',
      status: checkoutState.payment === 'manager' ? 'manager' : 'awaiting',
      customer: {
        name: name.value.trim().replace(/\s+/g, ' '),
        phone: phone.value.trim(),
        email: user.email,
        city: isDelivery ? city.value.trim() : DF.brand.city,
        address: isDelivery ? address.value.trim() : DF.brand.address,
        company: isInvoice ? company.value.trim() : '',
        inn: isInvoice ? digits(inn.value) : '',
        newsletter: !!(news && news.checked)
      },
      createdAt: new Date().toISOString(),
      paidAt: null
    };
    var orders = getOrders();
    orders.push(order);
    saveOrders(orders);
    state.cart = [];
    saveCart();
    state.promo = '';
    savePromo();
    refreshHeaderActions();
    cartUI.placedOrder = order;
    try { history.replaceState(null, '', 'cart.html?order=' + encodeURIComponent(order.id)); } catch (err) { /* noop */ }
    renderCartPage();
    toast('Заказ ' + order.id + ' оформлен');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function initCartPage() {
    var root = document.getElementById('cartRoot');
    if (!root) return;
    var orderParam = qsParam('order');
    if (orderParam && state.user) {
      var found = getOrders().filter(function (o) { return o.id === orderParam && o.email === state.user.email; })[0];
      if (found) cartUI.placedOrder = found;
    }
    if (!cartUI.bound) {
      cartUI.bound = true;
      root.addEventListener('click', cartRootClick);
      root.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && e.target && e.target.id === 'promoInput') { e.preventDefault(); applyPromo(); }
      });
      root.addEventListener('change', function (e) {
        var inp = e.target.closest('[data-cart-qty-input]');
        if (!inp) return;
        setCartQty(inp.getAttribute('data-cart-qty-input'), inp.value);
        renderCartItems();
        renderSummary();
      });
    }
    renderCartPage();
  }

  /* ========================================================================
     Личный кабинет
     ======================================================================== */

  var STATUS = {
    awaiting: { label: 'Ожидает оплаты', cls: '' },
    paid: { label: 'Оплачен', cls: 'status-chip--paid' },
    manager: { label: 'Согласование с менеджером', cls: 'status-chip--accent' }
  };

  var accountState = { tab: 'profile', authTab: 'login', next: '' };

  function userOrders() {
    if (!state.user) return [];
    return getOrders().filter(function (o) { return o.email === state.user.email; }).reverse();
  }

  function fieldHTML(id, label, type, value, required, extra) {
    return '<div class="field"><label for="' + id + '">' + esc(label) + (required ? ' <span class="req">*</span>' : '') + '</label>' +
      '<input class="input" id="' + id + '" type="' + type + '" value="' + esc(value) + '"' + (extra ? ' ' + extra : '') + '>' +
      '<span class="field__error" role="alert"></span></div>';
  }

  function orderCardHTML(order) {
    var st = STATUS[order.status] || STATUS.awaiting;
    var canPay = order.status === 'awaiting';
    var items = order.items.map(function (it) {
      return '<div class="order-item"><span><a class="order-item__link" href="product.html?id=' + it.id + '">' + esc(it.name) + '</a> <b>× ' + it.qty + '</b></span><b>' + money(it.price * it.qty) + '</b></div>';
    }).join('');
    var meta = '<span>Доставка: ' + esc(order.deliveryLabel) + (order.deliveryMethod === 'delivery' && order.customer.city ? ', ' + esc(order.customer.city) : '') + '</span>' +
      '<span>Оплата: ' + esc(order.paymentLabel) + '</span>' +
      (order.promo ? '<span>Промокод: ' + esc(order.promo) + '</span>' : '') +
      (order.discount ? '<span>Скидка: −' + money(order.discount) + '</span>' : '');
    var payLabel = order.payment === 'card' ? 'Оплатить · демо' : 'Отметить оплату · демо';
    return '<article class="order-card" data-order-id="' + esc(order.id) + '">' +
      '<div class="order-card__head">' +
        '<div><div class="order-card__num">Заказ № ' + esc(order.id) + '</div><div class="order-card__date">' + esc(formatDate(order.createdAt)) + '</div></div>' +
        '<span class="status-chip ' + st.cls + '">' + esc(st.label) + '</span>' +
      '</div>' +
      '<div class="order-card__items">' + items + '</div>' +
      '<div class="order-card__foot">' +
        '<div class="order-card__meta">' + meta + '</div>' +
        '<div class="order-card__pay"><span class="order-card__total">' + money(order.total) + '</span>' +
          (canPay ? '<button class="btn btn--ghost btn--sm" type="button" data-pay-order="' + esc(order.id) + '" title="Демо-режим: имитация оплаты, деньги не списываются">' + payLabel + '</button>' : '') +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function profilePanelHTML(tab) {
    var u = state.user;
    return '<section class="account-panel' + (tab === 'profile' ? ' is-active' : '') + '" data-account-panel="profile">' +
      '<div class="panel">' +
        '<div class="panel-head"><div><h2>Профиль</h2><p>Контактные данные для оформления заказов и связи с вами.</p></div></div>' +
        '<form id="profileForm" novalidate>' +
          '<div class="form-grid">' +
            fieldHTML('pfName', 'Имя и фамилия', 'text', u.name, true, 'autocomplete="name"') +
            fieldHTML('pfPhone', 'Телефон', 'tel', u.phone || '', true, 'data-phone') +
            '<div class="field"><label for="pfEmail">E-mail</label><input class="input" id="pfEmail" type="email" value="' + esc(u.email) + '" readonly aria-readonly="true"><span class="field__hint">E-mail — это ваш логин. Для смены напишите менеджеру.</span></div>' +
            fieldHTML('pfCity', 'Город', 'text', u.city || '', false, 'autocomplete="address-level2" placeholder="Махачкала"') +
          '</div>' +
          '<div class="form-actions"><button class="btn btn--primary" type="submit">Сохранить изменения</button><div class="form-status" role="status" aria-live="polite"></div></div>' +
        '</form>' +
      '</div>' +
      '<div class="panel">' +
        '<div class="panel-head"><div><h2>Безопасность</h2><p>Смена пароля. Минимальная длина — 6 символов.</p></div></div>' +
        '<form id="passwordForm" novalidate>' +
          '<div class="form-grid">' +
            '<div class="field"><label for="pwCurrent">Текущий пароль <span class="req">*</span></label><div class="input-wrap"><input class="input" id="pwCurrent" type="password" autocomplete="current-password"><button class="input-toggle" type="button" data-toggle-pass="pwCurrent" aria-label="Показать пароль">' + icon('eye') + '</button></div><span class="field__error" role="alert"></span></div>' +
            '<div class="field"><label for="pwNew">Новый пароль <span class="req">*</span></label><div class="input-wrap"><input class="input" id="pwNew" type="password" autocomplete="new-password"><button class="input-toggle" type="button" data-toggle-pass="pwNew" aria-label="Показать пароль">' + icon('eye') + '</button></div><span class="field__error" role="alert"></span></div>' +
          '</div>' +
          '<div class="form-actions"><button class="btn btn--outline" type="submit">Изменить пароль</button><div class="form-status" role="status" aria-live="polite"></div></div>' +
        '</form>' +
      '</div>' +
    '</section>';
  }

  function ordersPanelHTML(tab, orders) {
    var body = orders.length
      ? orders.map(orderCardHTML).join('')
      : '<div class="account-empty"><h3>Заказов пока нет</h3><p>Выберите оборудование в каталоге — после оформления заказ появится здесь вместе с составом и статусом оплаты.</p><a class="btn btn--primary" href="catalog.html">Перейти в каталог ' + icon('arrowUpRight', 'btn__icon') + '</a></div>';
    return '<section class="account-panel' + (tab === 'orders' ? ' is-active' : '') + '" data-account-panel="orders">' +
      '<div class="panel-head panel-head--flush"><div><h2>Мои заказы</h2><p>История заказов, состав и статусы оплаты.</p></div></div>' +
      body +
    '</section>';
  }

  function favoritesPanelHTML(tab) {
    var favs = state.favorites.map(getProduct).filter(Boolean);
    var body = favs.length
      ? '<div class="product-grid">' + favs.map(productCardHTML).join('') + '</div>'
      : '<div class="account-empty"><h3>В избранном пусто</h3><p>Нажимайте на сердечко в карточке товара, чтобы сохранить оборудование и вернуться к нему позже.</p><a class="btn btn--primary" href="catalog.html">Перейти в каталог ' + icon('arrowUpRight', 'btn__icon') + '</a></div>';
    return '<section class="account-panel' + (tab === 'favorites' ? ' is-active' : '') + '" data-account-panel="favorites">' +
      '<div class="panel-head panel-head--flush"><div><h2>Избранное</h2><p>Оборудование, которое вы отметили. Цены и наличие всегда актуальны.</p></div></div>' +
      body +
    '</section>';
  }

  function dashboardHTML(tab) {
    var user = state.user;
    if (!user) return '';
    var orders = userOrders();
    var ordersSum = orders.reduce(function (sum, o) { return sum + (Number(o.total) || 0); }, 0);
    var favCount = state.favorites.length;
    var navBtn = function (id, label, count) {
      return '<button class="account-nav__btn' + (tab === id ? ' is-active' : '') + '" type="button" data-account-tab="' + id + '"' + (tab === id ? ' aria-current="true"' : '') + '>' + label + '<span>' + count + '</span></button>';
    };
    return '<div class="account-head"><span class="eyebrow">Личный кабинет</span><h1 class="h2 account-head__title">Здравствуйте, <em>' + esc(firstName(user.name)) + '</em></h1></div>' +
      '<div class="account-layout">' +
        '<aside class="account-side">' +
          '<div class="account-user">' +
            '<span class="account-avatar" aria-hidden="true">' + esc(initials(user.name)) + '</span>' +
            '<div><div class="account-user__name">' + esc(user.name) + '</div><div class="account-user__email">' + esc(user.email) + '</div></div>' +
            '<span class="mono">Клиент с ' + esc(formatDateLong(user.createdAt)) + '</span>' +
          '</div>' +
          '<nav class="account-nav" aria-label="Разделы личного кабинета">' +
            navBtn('profile', 'Профиль', '') +
            navBtn('orders', 'Мои заказы', orders.length) +
            navBtn('favorites', 'Избранное', favCount) +
            '<button class="account-nav__btn account-nav__btn--exit" type="button" data-account-action="logout"><span>Выйти из аккаунта</span>' + icon('arrowRight') + '</button>' +
          '</nav>' +
        '</aside>' +
        '<div class="account-main">' +
          '<div class="account-stats">' +
            '<div class="account-stat"><b>' + orders.length + '</b><span>' + plural(orders.length, ['заказ', 'заказа', 'заказов']) + '</span></div>' +
            '<div class="account-stat"><b>' + money(ordersSum) + '</b><span>сумма заказов</span></div>' +
            '<div class="account-stat"><b>' + favCount + '</b><span>в избранном</span></div>' +
          '</div>' +
          profilePanelHTML(tab) +
          ordersPanelHTML(tab, orders) +
          favoritesPanelHTML(tab) +
        '</div>' +
      '</div>';
  }

  function loginFormHTML() {
    return '<div class="auth-form__head"><h2>Вход в кабинет</h2><p>Рады видеть вас снова. Введите e-mail и пароль.</p></div>' +
      '<div class="field"><label for="loginEmail">E-mail <span class="req">*</span></label><input class="input" id="loginEmail" name="email" type="email" autocomplete="email" placeholder="name@company.ru"><span class="field__error" role="alert"></span></div>' +
      '<div class="field"><label for="loginPass">Пароль <span class="req">*</span></label><div class="input-wrap"><input class="input" id="loginPass" name="password" type="password" autocomplete="current-password" placeholder="Минимум 6 символов"><button class="input-toggle" type="button" data-toggle-pass="loginPass" aria-label="Показать пароль">' + icon('eye') + '</button></div><span class="field__error" role="alert"></span></div>' +
      '<div class="form-status" role="status" aria-live="polite"></div>' +
      '<button class="btn btn--primary btn--block" type="submit">Войти в кабинет ' + icon('arrowUpRight', 'btn__icon') + '</button>' +
      '<p class="form-note">Впервые у нас? <button class="link-btn" type="button" data-auth-tab="register">Создайте аккаунт</button> — это займёт меньше минуты.</p>';
  }

  function registerFormHTML() {
    return '<div class="auth-form__head"><h2>Создать аккаунт</h2><p>Один аккаунт — для заказов, избранного и истории покупок.</p></div>' +
      '<div class="field"><label for="regName">Имя и фамилия <span class="req">*</span></label><input class="input" id="regName" name="name" type="text" autocomplete="name" placeholder="Иван Петров"><span class="field__error" role="alert"></span></div>' +
      '<div class="form-grid">' +
        '<div class="field"><label for="regEmail">E-mail <span class="req">*</span></label><input class="input" id="regEmail" name="email" type="email" autocomplete="email" placeholder="name@company.ru"><span class="field__error" role="alert"></span></div>' +
        '<div class="field"><label for="regPhone">Телефон <span class="req">*</span></label><input class="input" id="regPhone" name="phone" type="tel" data-phone autocomplete="tel"><span class="field__error" role="alert"></span></div>' +
      '</div>' +
      '<div class="field"><label for="regPass">Пароль <span class="req">*</span></label><div class="input-wrap"><input class="input" id="regPass" name="password" type="password" autocomplete="new-password" placeholder="Минимум 6 символов"><button class="input-toggle" type="button" data-toggle-pass="regPass" aria-label="Показать пароль">' + icon('eye') + '</button></div><span class="field__error" role="alert"></span></div>' +
      '<label class="checkbox"><input type="checkbox" id="regConsent" name="consent"><span class="checkbox__box"></span><span>Я принимаю <a href="privacy.html" target="_blank" rel="noopener">политику конфиденциальности</a> и даю согласие на обработку персональных данных <span style="color:var(--accent)">*</span></span></label>' +
      '<div class="form-status" role="status" aria-live="polite"></div>' +
      '<button class="btn btn--primary btn--block" type="submit">Зарегистрироваться ' + icon('arrowUpRight', 'btn__icon') + '</button>' +
      '<p class="form-note">Уже есть аккаунт? <button class="link-btn" type="button" data-auth-tab="login">Войдите</button>.</p>';
  }

  function authViewHTML(active) {
    var isReg = active === 'register';
    return '<div class="auth-wrap">' +
      '<aside class="auth-aside">' +
        '<span class="eyebrow eyebrow--accent">Личный кабинет</span>' +
        '<h1 class="auth-aside__title">Свет <em>под контролем</em></h1>' +
        '<p>Личный кабинет Delight Focus — история заказов и статусы оплаты, сохранённые контакты, избранное оборудование и быстрый повторный заказ.</p>' +
        '<ul class="auth-list">' +
          ['История заказов и статусы оплаты', 'Избранное оборудование для вашего объекта', 'Повторный заказ в пару кликов', 'Персональные условия для партнёров и проектировщиков'].map(function (t) { return '<li>' + icon('check') + '<span>' + t + '</span></li>'; }).join('') +
        '</ul>' +
        '<span class="mono">DF · Client area · ' + esc(DF.brand.city) + '</span>' +
      '</aside>' +
      '<div class="auth-card">' +
        '<div class="auth-tabs" role="tablist" aria-label="Вход и регистрация">' +
          '<button class="auth-tab' + (isReg ? '' : ' is-active') + '" type="button" role="tab" aria-selected="' + (isReg ? 'false' : 'true') + '" data-auth-tab="login">Вход</button>' +
          '<button class="auth-tab' + (isReg ? ' is-active' : '') + '" type="button" role="tab" aria-selected="' + (isReg ? 'true' : 'false') + '" data-auth-tab="register">Регистрация</button>' +
        '</div>' +
        '<form class="auth-form' + (isReg ? '' : ' is-active') + '" id="loginForm" novalidate>' + loginFormHTML() + '</form>' +
        '<form class="auth-form' + (isReg ? ' is-active' : '') + '" id="registerForm" novalidate>' + registerFormHTML() + '</form>' +
      '</div>' +
    '</div>';
  }

  function attachAuthForms() {
    var login = document.getElementById('loginForm');
    var register = document.getElementById('registerForm');
    if (login) login.addEventListener('submit', handleLogin);
    if (register) { register.addEventListener('submit', handleRegister); initPhoneMasks(register); }
  }

  function bindDashboardForms() {
    var profile = document.getElementById('profileForm');
    if (profile) profile.addEventListener('submit', handleProfileSave);
    var password = document.getElementById('passwordForm');
    if (password) password.addEventListener('submit', handlePasswordChange);
  }

  function switchAuthTab(name) {
    if (name !== 'login' && name !== 'register') return;
    accountState.authTab = name;
    var root = document.getElementById('accountRoot');
    if (!root) return;
    $$('.auth-tab', root).forEach(function (b) {
      var on = b.getAttribute('data-auth-tab') === name;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('.auth-form', root).forEach(function (f) { f.classList.toggle('is-active', f.id === (name === 'login' ? 'loginForm' : 'registerForm')); });
    clearFormErrors(root);
    $$('.form-status', root).forEach(function (s) { s.className = 'form-status'; s.textContent = ''; });
    var first = root.querySelector('.auth-form.is-active .input');
    if (first) first.focus();
  }

  function switchAccountTab(id) {
    if (['profile', 'orders', 'favorites'].indexOf(id) === -1) return;
    accountState.tab = id;
    $$('[data-account-tab]').forEach(function (b) {
      var on = b.getAttribute('data-account-tab') === id;
      b.classList.toggle('is-active', on);
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
    $$('[data-account-panel]').forEach(function (p) { p.classList.toggle('is-active', p.getAttribute('data-account-panel') === id); });
    try { history.replaceState(null, '', window.location.pathname + window.location.search + (id === 'profile' ? '' : '#' + id)); } catch (e) { /* noop */ }
  }

  function renderAccountPage(tab) {
    var root = document.getElementById('accountRoot');
    if (!root) return;
    if (!state.user) {
      if (tab === 'login' || tab === 'register') accountState.authTab = tab;
      root.innerHTML = authViewHTML(accountState.authTab);
      attachAuthForms();
      return;
    }
    if (tab === 'profile' || tab === 'orders' || tab === 'favorites') accountState.tab = tab;
    root.innerHTML = dashboardHTML(accountState.tab);
    bindDashboardForms();
    initPhoneMasks(root);
  }

  function initAccountPage() {
    accountState.next = safeNext(qsParam('next'));
    accountState.authTab = qsParam('tab') === 'register' ? 'register' : 'login';
    var hash = window.location.hash.replace('#', '');
    accountState.tab = (hash === 'orders' || hash === 'favorites' || hash === 'profile') ? hash : 'profile';
    renderAccountPage();
    window.addEventListener('hashchange', function () {
      if (!state.user) return;
      var h = window.location.hash.replace('#', '');
      switchAccountTab((h === 'orders' || h === 'favorites' || h === 'profile') ? h : 'profile');
    });
  }

  function finishLogin(user, prefix) {
    setSession(user.email);
    state.user = user;
    refreshHeaderActions();
    toast(prefix ? prefix + firstName(user.name) + '!' : 'С возвращением, ' + firstName(user.name) + '!');
    if (accountState.next) { window.location.href = accountState.next; return; }
    try { history.replaceState(null, '', 'account.html'); } catch (e) { /* noop */ }
    accountState.tab = 'profile';
    renderAccountPage('profile');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleLogin(e) {
    e.preventDefault();
    var form = e.currentTarget;
    clearFormErrors(form);
    clearFormStatus(form);
    var emailEl = document.getElementById('loginEmail');
    var passEl = document.getElementById('loginPass');
    var ok = true;
    if (!validateField(emailEl, validEmail(emailEl.value), 'Введите корректный e-mail, например name@company.ru')) ok = false;
    if (!validateField(passEl, passEl.value.length >= 6, 'Пароль должен содержать минимум 6 символов')) ok = false;
    if (!ok) {
      setFormStatus(form, 'Проверьте выделенные поля.', 'error');
      focusFirstInvalid(form);
      return;
    }
    var email = normEmail(emailEl.value);
    var user = getUsers().filter(function (u) { return u.email === email; })[0];
    var fail = function () {
      setFieldError(passEl, 'Неверный e-mail или пароль');
      setFormStatus(form, 'Неверный e-mail или пароль. Проверьте раскладку клавиатуры или зарегистрируйте новый аккаунт.', 'error');
      passEl.focus();
      passEl.select();
    };
    if (!user) { fail(); return; }
    var btn = form.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    hashPassword(passEl.value, user.salt).then(function (hash) {
      if (btn) btn.disabled = false;
      if (hash !== user.passHash) { fail(); return; }
      finishLogin(user);
    });
  }

  function handleRegister(e) {
    e.preventDefault();
    var form = e.currentTarget;
    clearFormErrors(form);
    clearFormStatus(form);
    var nameEl = document.getElementById('regName');
    var emailEl = document.getElementById('regEmail');
    var phoneEl = document.getElementById('regPhone');
    var passEl = document.getElementById('regPass');
    var consentEl = document.getElementById('regConsent');
    var email = normEmail(emailEl.value);
    var existing = getUsers().filter(function (u) { return u.email === email; })[0];
    var ok = true;
    if (!validateField(nameEl, validName(nameEl.value), 'Укажите имя — минимум 2 символа')) ok = false;
    if (!validateField(emailEl, validEmail(emailEl.value), 'Введите корректный e-mail, например name@company.ru')) ok = false;
    else if (existing) { setFieldError(emailEl, 'Аккаунт с таким e-mail уже существует. Войдите или укажите другой адрес.'); ok = false; }
    if (!validateField(phoneEl, validPhone(phoneEl.value), 'Введите телефон в формате +7 (___) ___-__-__')) ok = false;
    if (!validateField(passEl, passEl.value.length >= 6, 'Пароль должен содержать минимум 6 символов')) ok = false;
    if (!consentEl.checked) {
      var box = consentEl.closest('.checkbox');
      if (box) box.classList.add('is-invalid');
      ok = false;
    }
    if (!ok) {
      setFormStatus(form, 'Проверьте выделенные поля — осталось совсем немного.', 'error');
      focusFirstInvalid(form);
      return;
    }
    var btn = form.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    var salt = randomHex(16);
    hashPassword(passEl.value, salt).then(function (hash) {
      var users = getUsers();
      if (users.some(function (u) { return u.email === email; })) {
        if (btn) btn.disabled = false;
        setFieldError(emailEl, 'Аккаунт с таким e-mail уже существует. Войдите или укажите другой адрес.');
        setFormStatus(form, 'Аккаунт с таким e-mail уже существует.', 'error');
        emailEl.focus();
        return;
      }
      var user = {
        name: nameEl.value.trim().replace(/\s+/g, ' '),
        email: email,
        phone: phoneEl.value.trim(),
        city: '',
        salt: salt,
        passHash: hash,
        createdAt: new Date().toISOString()
      };
      users.push(user);
      saveUsers(users);
      finishLogin(user, 'Аккаунт создан — добро пожаловать, ');
    });
  }

  function handleProfileSave(e) {
    e.preventDefault();
    var form = e.currentTarget;
    clearFormErrors(form);
    clearFormStatus(form);
    var name = document.getElementById('pfName');
    var phone = document.getElementById('pfPhone');
    var city = document.getElementById('pfCity');
    var ok = true;
    if (!validateField(name, validName(name.value), 'Укажите имя — минимум 2 символа')) ok = false;
    if (!validateField(phone, validPhone(phone.value), 'Введите телефон в формате +7 (___) ___-__-__')) ok = false;
    if (!ok) {
      setFormStatus(form, 'Проверьте выделенные поля.', 'error');
      focusFirstInvalid(form);
      return;
    }
    var users = getUsers();
    var user = users.filter(function (u) { return u.email === state.user.email; })[0];
    if (!user) { setFormStatus(form, 'Не удалось сохранить. Войдите в аккаунт заново.', 'error'); return; }
    user.name = name.value.trim().replace(/\s+/g, ' ');
    user.phone = phone.value.trim();
    user.city = city.value.trim();
    saveUsers(users);
    state.user = user;
    refreshHeaderActions();
    renderAccountPage('profile');
    toast('Профиль обновлён');
  }

  function handlePasswordChange(e) {
    e.preventDefault();
    var form = e.currentTarget;
    clearFormErrors(form);
    clearFormStatus(form);
    var cur = document.getElementById('pwCurrent');
    var nw = document.getElementById('pwNew');
    var ok = true;
    if (!cur.value) { setFieldError(cur, 'Введите текущий пароль'); ok = false; }
    if (nw.value.length < 6) { setFieldError(nw, 'Новый пароль должен содержать минимум 6 символов'); ok = false; }
    if (!ok) {
      setFormStatus(form, 'Проверьте выделенные поля.', 'error');
      focusFirstInvalid(form);
      return;
    }
    var users = getUsers();
    var user = users.filter(function (u) { return u.email === state.user.email; })[0];
    if (!user) { setFormStatus(form, 'Не удалось сохранить. Войдите в аккаунт заново.', 'error'); return; }
    hashPassword(cur.value, user.salt).then(function (hash) {
      if (hash !== user.passHash) {
        setFieldError(cur, 'Текущий пароль указан неверно');
        setFormStatus(form, 'Проверьте выделенные поля.', 'error');
        cur.focus();
        return;
      }
      var salt = randomHex(16);
      hashPassword(nw.value, salt).then(function (newHash) {
        user.salt = salt;
        user.passHash = newHash;
        saveUsers(users);
        cur.value = '';
        nw.value = '';
        setFormStatus(form, 'Пароль изменён. Используйте его при следующем входе.', 'success');
      });
    });
  }

  function logout() {
    clearSession();
    state.user = null;
    accountState.next = '';
    refreshHeaderActions();
    try { history.replaceState(null, '', 'account.html'); } catch (e) { /* noop */ }
    renderAccountPage('login');
    toast('Вы вышли из аккаунта');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function payOrderDemo(id) {
    if (!state.user) return;
    var orders = getOrders();
    var order = orders.filter(function (o) { return o.id === id && o.email === state.user.email; })[0];
    if (!order || order.status !== 'awaiting') return;
    order.status = 'paid';
    order.paidAt = new Date().toISOString();
    saveOrders(orders);
    renderAccountPage('orders');
    toast('Заказ ' + order.id + ': оплата отмечена (демо-режим, деньги не списываются)');
  }

  /* ========================================================================
     Общие обработчики и запуск
     ======================================================================== */

  function onDocClick(e) {
    var t = e.target.closest ? e.target.closest('[data-action]') : null;
    if (t) {
      var action = t.getAttribute('data-action');
      if (action === 'toggle-menu') setMenu(!document.body.classList.contains('menu-open'));
      else if (action === 'close-menu') setMenu(false);
    }

    t = e.target.closest('[data-add-cart]');
    if (t) {
      var qty = 1;
      if (t.getAttribute('data-use-qty') === 'true') {
        var qtyInput = document.getElementById('productQty');
        qty = qtyInput ? (parseInt(qtyInput.value, 10) || 1) : 1;
      }
      if (addToCart(t.getAttribute('data-add-cart'), qty)) {
        t.classList.add('is-added');
        window.setTimeout(function () { t.classList.remove('is-added'); }, 1300);
        var label = t.querySelector('span');
        if (label && t.dataset.label) {
          var original = t.dataset.label;
          label.textContent = 'Добавлено ✓';
          window.setTimeout(function () { label.textContent = original; }, 1500);
        }
      }
      return;
    }

    t = e.target.closest('[data-toggle-fav]');
    if (t) { toggleFavorite(t.getAttribute('data-toggle-fav')); return; }

    t = e.target.closest('[data-project-open]');
    if (t && PAGE === 'projects') { e.preventDefault(); openProjectModal(t.getAttribute('data-project-open')); return; }

    t = e.target.closest('[data-modal-close]');
    if (t) { closeModal(); return; }

    if (e.target.closest('#catalogReset')) {
      catalogState.category = 'Все';
      catalogState.query = '';
      var searchInput = document.getElementById('catalogSearch');
      if (searchInput) searchInput.value = '';
      renderCatalog();
      return;
    }

    t = e.target.closest('[data-catalog-category]');
    if (t) { catalogState.category = t.getAttribute('data-catalog-category'); renderCatalog(); return; }

    t = e.target.closest('[data-project-filter]');
    if (t) {
      projectsFilter.category = t.getAttribute('data-project-filter');
      $$('[data-project-filter]').forEach(function (c) { c.classList.toggle('is-active', c === t); });
      renderProjectsGrid();
      return;
    }

    t = e.target.closest('[data-auth-tab]');
    if (t) { switchAuthTab(t.getAttribute('data-auth-tab')); return; }

    t = e.target.closest('[data-toggle-pass]');
    if (t) {
      var passInput = document.getElementById(t.getAttribute('data-toggle-pass'));
      if (passInput) {
        var show = passInput.type === 'password';
        passInput.type = show ? 'text' : 'password';
        t.setAttribute('aria-label', show ? 'Скрыть пароль' : 'Показать пароль');
        t.setAttribute('aria-pressed', show ? 'true' : 'false');
      }
      return;
    }

    t = e.target.closest('[data-account-tab]');
    if (t) { switchAccountTab(t.getAttribute('data-account-tab')); return; }

    t = e.target.closest('[data-account-action]');
    if (t && t.getAttribute('data-account-action') === 'logout') { logout(); return; }

    t = e.target.closest('[data-pay-order]');
    if (t) { payOrderDemo(t.getAttribute('data-pay-order')); return; }
  }

  function init() {
    loadState();
    renderHeader();
    renderFooter();
    initPhoneMasks();

    window.addEventListener('scroll', syncHeaderScroll, { passive: true });
    document.addEventListener('keydown', modalKeydown);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && document.body.classList.contains('menu-open')) setMenu(false);
    });
    document.addEventListener('click', onDocClick);
    document.addEventListener('input', function (e) {
      var el = e.target;
      if (el && el.matches && el.matches('.input, .select, .textarea')) clearFieldError(el);
    });
    document.addEventListener('change', function (e) {
      var el = e.target;
      if (el && el.matches && el.matches('.checkbox input')) {
        var box = el.closest('.checkbox');
        if (box) box.classList.remove('is-invalid');
      }
    });

    if (PAGE === 'home') initHome();
    else if (PAGE === 'projects') initProjectsPage();
    else if (PAGE === 'catalog') initCatalogPage();
    else if (PAGE === 'product') initProductPage();
    else if (PAGE === 'cart') initCartPage();
    else if (PAGE === 'account') initAccountPage();
    else if (PAGE === 'contacts') initContactsPage();
    else if (PAGE === 'partners') bindLeadForm(document.getElementById('partnerForm'), 'Партнёрская заявка');

    initReveal(document);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

})();
