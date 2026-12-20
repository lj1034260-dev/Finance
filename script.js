/* =========================================================================
   AEGIS WEALTH CONTROL TOWER — CORE ENGINE
   ========================================================================= */
(function () {
  'use strict';

  /* ---------------------------------------------------------------------
     STATE & PERSISTENCE
     --------------------------------------------------------------------- */
  const STORAGE_KEY = 'aegis_wct_data_v1';
  const SETTINGS_KEY = 'aegis_wct_settings_v1';

  const defaultState = () => ({
    transactions: [],   // {id, type, description, value, category, date, payment, nature?}
    goals: [],          // {id, name, term, target, current}
    debts: [],          // {id, name, creditor, kind, parcels:[{due, value, paid}]}
    investments: [],    // {id, category, type, name, institution, value, date}
    series: []          // lançamentos fixos: {id, start, end, skip[], day, tmpl}
  });

  const defaultSettings = () => ({
    soundOn: false,
    emergencyMode: false,
    remindersOn: true,
    notified: [],
    sidebarCollapsed: false
  });

  let state = loadState();
  let settings = loadSettings();
  let activeView = 'overview';
  const dirtyViews = new Set();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return {
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
        goals: Array.isArray(parsed.goals) ? parsed.goals : [],
        debts: Array.isArray(parsed.debts) ? parsed.debts.filter(d => d && Array.isArray(d.parcels)) : [],
        series: Array.isArray(parsed.series) ? parsed.series.filter(x => x && x.tmpl && x.start) : [],
        investments: Array.isArray(parsed.investments) ? parsed.investments.filter(x => x && typeof x.value === 'number').map(x => (x.category === 'renda_fixa' && x.type === 'Outros') ? Object.assign(x, { type: 'Caixinhas' }) : x) : []
      };
    } catch (e) {
      console.error('Falha ao carregar dados locais:', e);
      return defaultState();
    }
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return defaultSettings();
      return Object.assign(defaultSettings(), JSON.parse(raw));
    } catch (e) {
      return defaultSettings();
    }
  }

  function persistState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function persistSettings() {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }

  function uid() {
    return 'id_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  /* ---------------------------------------------------------------------
     UTILITIES
     --------------------------------------------------------------------- */
  const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const fmtBRL = (n) => BRL.format(isFinite(n) ? n : 0);
  const fmtPct = (n) => `${(isFinite(n) ? n : 0).toFixed(1)}%`;

  function parseDateSafe(d) {
    if (typeof d === 'string') {
      const m = d.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    }
    const dt = new Date(d);
    return isNaN(dt.getTime()) ? new Date() : dt;
  }

  function monthKey(date) {
    const d = parseDateSafe(date);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  function currentMonthKey() {
    return monthKey(new Date());
  }

  function weekdayLabelsPt() {
    return ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  }

  function playTick(freq = 440, duration = 0.06) {
    if (!settings.soundOn) return;
    try {
      const ctx = playTick._ctx || (playTick._ctx = new (window.AudioContext || window.webkitAudioContext)());
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch (e) { /* audio not available, ignore */ }
  }

  /* ---------------------------------------------------------------------
     ÍCONES EMBUTIDOS (traço no estilo Lucide) — não dependem de CDN/internet
     --------------------------------------------------------------------- */
  const ICONS = {
    'bell': '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    'menu': '<line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="18" y2="18"/>',
    'layout-dashboard': '<rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/>',
    'target': '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    'trending-up': '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
    'landmark': '<line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/>',
    'settings': '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
    'wallet': '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
    'piggy-bank': '<path d="M19 5c-1.5 0-2.8 1.4-3 2-3.5-1.5-11-.3-11 5 0 1.8 0 3 2 4.5V20h4v-2h3v2h4v-4c1-.5 1.7-1 2-2h2v-4h-2c0-1-.5-1.5-1-2V5z"/><path d="M2 9v1c0 1.1.9 2 2 2h1"/><path d="M16 11h.01"/>',
    'shield': '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
    'shield-half': '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="M12 22V2"/>',
    'bar-chart-3': '<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    'banknote': '<rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
    'file-text': '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
    'coins': '<circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18"/><path d="M7 6h1v4"/><path d="m16.71 13.88.7.71-2.82 2.82"/>',
    'building': '<rect width="16" height="20" x="4" y="2" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01M16 6h.01M12 6h.01M12 10h.01M12 14h.01M16 10h.01M16 14h.01M8 10h.01M8 14h.01"/>',
    'plus-circle': '<circle cx="12" cy="12" r="10"/><path d="M8 12h8"/><path d="M12 8v8"/>',
    'plus': '<path d="M5 12h14"/><path d="M12 5v14"/>',
    'save': '<path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/>',
    'terminal': '<polyline points="4 17 10 11 4 5"/><line x1="12" x2="20" y1="19" y2="19"/>',
    'calendar-clock': '<path d="M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.5"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h5"/><circle cx="17.5" cy="17.5" r="4.5"/><path d="M17.5 15.5v2l1 1"/>',
    'calendar-days': '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01"/>',
    'arrow-up-from-line': '<path d="m18 9-6-6-6 6"/><path d="M12 3v14"/><path d="M5 21h14"/>',
    'arrow-down-to-line': '<path d="M12 17V3"/><path d="m6 11 6 6 6-6"/><path d="M19 21H5"/>',
    'arrow-up-down': '<path d="m21 16-4 4-4-4"/><path d="M17 20V4"/><path d="m3 8 4-4 4 4"/><path d="M7 4v16"/>',
    'zap': '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
    'trash-2': '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>',
    'sliders-horizontal': '<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>',
    'siren': '<path d="M7 18v-6a5 5 0 1 1 10 0v6"/><path d="M5 21a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-1a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2z"/><path d="M21 12h1"/><path d="M18.5 4.5 18 5"/><path d="M2 12h1"/><path d="M12 2v1"/><path d="m4.929 4.929.707.707"/><path d="M12 12v6"/>',
    'search': '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    'pie-chart': '<path d="M21.21 15.89A10 10 0 1 1 8 2.83"/><path d="M22 12A10 10 0 0 0 12 2v10z"/>',
    'panel-left-close': '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="m16 15-3-3 3-3"/>',
    'mountain': '<path d="m8 3 4 8 5-5 5 15H2L8 3z"/>',
    'hourglass': '<path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/>',
    'grid-3x3': '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
    'flame': '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
    'feather': '<path d="M12.67 19a2 2 0 0 0 1.416-.588l6.154-6.172a6 6 0 0 0-8.49-8.49L5.586 9.914A2 2 0 0 0 5 11.328V18a1 1 0 0 0 1 1z"/><path d="M16 8 2 22"/><path d="M17.5 15H9"/>',
    'download': '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
    'database': '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5V19A9 3 0 0 0 21 19V5"/><path d="M3 12A9 3 0 0 0 21 12"/>',
    'credit-card': '<rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/>',
    'chevron-right': '<path d="m9 18 6-6-6-6"/>',
    'chevron-left': '<path d="m15 18-6-6 6-6"/>',
    'activity': '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/>',
    'check-circle': '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/>',
    'x-circle': '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
    'info': '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>'
  };

  function refreshIcons(root) {
    (root || document).querySelectorAll('[data-lucide]:not([data-icon-done])').forEach(el => {
      const body = ICONS[el.getAttribute('data-lucide')] || ICONS['info'];
      el.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
      el.setAttribute('data-icon-done', '1');
    });
  }
  // qualquer conteúdo criado depois (listas, cartões, avisos) ganha ícone sozinho
  let iconTimer = null;
  new MutationObserver(() => { clearTimeout(iconTimer); iconTimer = setTimeout(() => refreshIcons(), 0); })
    .observe(document.body, { childList: true, subtree: true });

  function showToast(message, type = 'info') {
    const stack = document.getElementById('toastStack');
    const icon = type === 'success' ? 'check-circle' : type === 'error' ? 'x-circle' : 'info';
    const el = document.createElement('div');
    el.className = `toast toast--${type} glass-panel`;
    el.innerHTML = `<i data-lucide="${icon}"></i><span>${message}</span>`;
    stack.appendChild(el);
    refreshIcons(el);
    setTimeout(() => el.remove(), 3000);
    playTick(type === 'error' ? 220 : type === 'success' ? 660 : 500);
  }

  /* ---------------------------------------------------------------------
     NAVIGATION
     --------------------------------------------------------------------- */
  const viewTitles = {
    overview: 'Dashboard',
    transactions: 'Transações',
    goals: 'Metas',
    invest: 'Investimentos',
    settings: 'Configurações'
  };

  function setView(view) {
    document.querySelectorAll('.nav-item, .bnav-item').forEach(b => b.classList.toggle('is-active', b.dataset.view === view));
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('is-active', v.id === `view-${view}`));
    document.getElementById('viewTitle').textContent = viewTitles[view] || '';
    document.getElementById('sidebar').classList.remove('is-mobile-open');
    activeView = view;
    if (dirtyViews.has(view)) renderView(view);
  }

  document.querySelectorAll('.nav-item, .bnav-item').forEach(btn => {
    btn.addEventListener('click', () => { setView(btn.dataset.view); window.scrollTo(0, 0); playTick(500); });
  });

  document.getElementById('sidebarCollapse').addEventListener('click', () => {
    settings.sidebarCollapsed = !settings.sidebarCollapsed;
    document.getElementById('sidebar').classList.toggle('is-collapsed', settings.sidebarCollapsed);
    persistSettings();
  });
  if (settings.sidebarCollapsed) document.getElementById('sidebar').classList.add('is-collapsed');

  document.getElementById('mobileMenuBtn').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('is-mobile-open');
  });

  /* ---------------------------------------------------------------------
     PARTICLES BACKGROUND
     --------------------------------------------------------------------- */
  (function initParticles() {
    const canvas = document.getElementById('particlesCanvas');
    const ctx = canvas.getContext('2d');
    let particles = [];
    let w, h, rafId = 0, last = 0, resizeT;

    function resize() {
      w = canvas.width = canvas.offsetWidth;
      h = canvas.height = canvas.offsetHeight;
    }
    window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(resize, 150); });
    resize();

    const COUNT = Math.min(35, Math.floor((w * h) / 30000));
    for (let i = 0; i < COUNT; i++) {
      particles.push({
        x: Math.random() * w, y: Math.random() * h,
        r: Math.random() * 1.6 + 0.4,
        vx: (Math.random() - 0.5) * 0.3,
        vy: (Math.random() - 0.5) * 0.3,
        a: Math.random() * 0.5 + 0.15
      });
    }

    // ~30fps, pausa quando a aba está oculta
    function frame(t) {
      rafId = requestAnimationFrame(frame);
      if (t - last < 33) return;
      last = t;
      ctx.clearRect(0, 0, w, h);
      for (const p of particles) {
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0) p.x = w; else if (p.x > w) p.x = 0;
        if (p.y < 0) p.y = h; else if (p.y > h) p.y = 0;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(196, 157, 120, ${p.a})`;
        ctx.fill();
      }
    }
    rafId = requestAnimationFrame(frame);
    document.addEventListener('visibilitychange', () => {
      cancelAnimationFrame(rafId);
      if (!document.hidden) rafId = requestAnimationFrame(frame);
    });
  })();

  /* ---------------------------------------------------------------------
     MODALS
     --------------------------------------------------------------------- */
  function openModal(id) { document.getElementById(id).classList.add('is-open'); }
  function closeModal(id) { document.getElementById(id).classList.remove('is-open'); }

  document.querySelectorAll('[data-close-modal]').forEach(btn => {
    btn.addEventListener('click', () => btn.closest('.modal-backdrop').classList.remove('is-open'));
  });
  document.querySelectorAll('.modal-backdrop').forEach(bd => {
    bd.addEventListener('click', (e) => { if (e.target === bd) bd.classList.remove('is-open'); });
  });

  /* ---- janela de ações genérica (Editar / Excluir / Guardar) ---- */
  const actionsList = document.getElementById('actionsList');

  function renderActionButtons(actions) {
    actionsList.innerHTML = '';
    actions.forEach(a => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.action = a.key;
      b.className = 'btn btn--block ' + (a.kind === 'primary' ? 'btn--primary' : a.kind === 'danger' ? 'btn--ghost btn--danger' : 'btn--ghost');
      b.textContent = a.label;
      b.addEventListener('click', () => {
        if (a.confirm) { showActionConfirm(a, actions); return; }
        closeModal('modalActions');
        a.run();
      });
      actionsList.appendChild(b);
    });
  }

  function showActionConfirm(a, actions) {
    actionsList.innerHTML = '';
    const p = document.createElement('p');
    p.className = 'actions-confirm';
    p.textContent = a.confirm;
    const yes = document.createElement('button');
    yes.type = 'button'; yes.dataset.action = 'confirm';
    yes.className = 'btn btn--block btn--ghost btn--danger';
    yes.textContent = a.confirmLabel || 'Confirmar';
    yes.addEventListener('click', () => { closeModal('modalActions'); a.run(); });
    const no = document.createElement('button');
    no.type = 'button'; no.dataset.action = 'cancel';
    no.className = 'btn btn--block btn--ghost';
    no.textContent = 'Cancelar';
    no.addEventListener('click', () => renderActionButtons(actions));
    actionsList.append(p, yes, no);
  }

  function openActions({ title, sub, actions }) {
    document.getElementById('actionsTitle').textContent = title;
    document.getElementById('actionsSub').textContent = sub || '';
    renderActionButtons(actions);
    openModal('modalActions');
  }

  /* ---- formulário de transação (novo / editar) ---- */
  const txForm = document.getElementById('formTransaction');
  let editingTxId = null;

  // garante que valores antigos (ex.: categoria que saiu da lista) continuem editáveis
  function ensureOption(select, value, label) {
    if (value === undefined || value === null || value === '') return;
    if (![...select.options].some(o => o.value === String(value))) {
      const o = document.createElement('option');
      o.value = value; o.textContent = label || value;
      select.appendChild(o);
    }
  }

  function syncTxForm() {
    const type = txForm.elements.type.value;
    const isIn = type === 'entrada', isOut = type === 'saida';
    document.getElementById('sourceWrap').style.display = isIn ? 'flex' : 'none';
    document.getElementById('catWrap').style.display = isOut ? 'flex' : 'none';
    document.getElementById('saidaRow').style.display = isOut ? 'grid' : 'none';
  }
  txForm.elements.type.addEventListener('change', syncTxForm);
  txForm.addEventListener('reset', () => setTimeout(syncTxForm));

  function openTxModal(tx) {
    editingTxId = tx ? tx.id : null;
    txForm.reset();
    document.getElementById('txModalTitle').textContent = tx ? 'Editar transação' : 'Nova Transação';
    document.getElementById('txSubmitLabel').textContent = tx ? 'Salvar alterações' : 'Salvar Transação';
    const f = txForm.elements;
    if (tx) {
      f.type.value = tx.type === 'entrada' ? 'entrada' : 'saida';
      f.date.value = tx.date;
      f.description.value = tx.description;
      f.value.value = tx.value;
      ensureOption(f.payment, tx.payment, PAYMENT_LABELS[tx.payment]);
      f.payment.value = tx.payment;
      if (tx.type === 'entrada') {
        const src = tx.source || tx.category;
        ensureOption(f.source, src);
        f.source.value = src;
      } else {
        ensureOption(f.category, tx.category);
        f.category.value = tx.category;
        f.nature.value = tx.nature === 'fixa' ? 'fixa' : 'variavel';
        f.status.value = tx.status === 'apagar' ? 'apagar' : 'pago';
      }
    } else {
      f.date.value = todayISO();
      f.type.value = txTab === 'entrada' ? 'entrada' : 'saida';
      f.nature.value = txSub === 'fixa' ? 'fixa' : 'variavel';
    }
    document.getElementById('txRepeat').checked = !!(tx && tx.seriesId);
    document.getElementById('applyFutureWrap').hidden = !(tx && tx.seriesId);
    syncTxForm();
    openModal('modalTransaction');
  }

  // o mesmo botão serve às duas abas: "Nova Transação" ou "Nova Dívida"
  document.getElementById('btnNewTransaction').addEventListener('click', () => {
    if (txTab === 'divida') openDebtModal(); else openTxModal();
  });
  document.getElementById('btnNewGoal').addEventListener('click', () => openGoalModal());

  /* ---------------------------------------------------------------------
     FORM: NOVA / EDITAR TRANSAÇÃO
     --------------------------------------------------------------------- */
  document.getElementById('formTransaction').addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const type = fd.get('type') === 'entrada' ? 'entrada' : 'saida';
    const data = {
      type,
      description: fd.get('description').trim(),
      value: parseFloat(fd.get('value')) || 0,
      category: fd.get('category'),
      date: fd.get('date'),
      payment: fd.get('payment')
    };
    if (type === 'entrada') {
      data.source = fd.get('source');
      data.category = data.source;
    } else {
      data.nature = fd.get('nature') === 'fixa' ? 'fixa' : 'variavel';
      data.status = fd.get('status') === 'apagar' ? 'apagar' : 'pago';
    }

    const repeat = fd.get('repeat') === 'on';
    const applyFuture = fd.get('applyFuture') === 'on';
    const editing = !!editingTxId;
    let tx = editing ? state.transactions.find(t => t.id === editingTxId) : null;
    if (editing && tx) {
      delete tx.source; delete tx.nature; delete tx.status;
      Object.assign(tx, data);
    } else {
      tx = Object.assign({ id: uid() }, data);
      state.transactions.push(tx);
    }
    applySeriesChoice(tx, repeat, applyFuture);
    persistState();
    editingTxId = null;
    e.target.reset();
    closeModal('modalTransaction');
    showToast(editing ? 'Transação atualizada.' : 'Transação salva com sucesso.', 'success');
    applyTxTab(tx.type, tx.nature);
    const dd = parseDateSafe(tx.date);
    txMonth = { y: dd.getFullYear(), m: dd.getMonth() };
    renderAll();
  });

  // template da série = campos do lançamento sem id/data/status
  function seriesTmpl(tx) {
    const o = { type: tx.type, description: tx.description, value: tx.value, category: tx.category, payment: tx.payment };
    if (tx.type === 'entrada') o.source = tx.source;
    else o.nature = tx.nature;
    return o;
  }
  function applySeriesChoice(tx, repeat, applyFuture) {
    const k = monthKey(tx.date);
    const se = tx.seriesId && state.series.find(x => x.id === tx.seriesId);
    if (repeat && !se) {
      const ns = { id: uid(), start: k, end: null, skip: [], day: parseDateSafe(tx.date).getDate(), tmpl: seriesTmpl(tx) };
      state.series.push(ns);
      tx.seriesId = ns.id;
    } else if (repeat && se) {
      if (applyFuture) {
        se.tmpl = seriesTmpl(tx);
        se.day = parseDateSafe(tx.date).getDate();
        state.transactions.forEach(t => {
          if (t.seriesId === se.id && t.id !== tx.id && monthKey(t.date) > k) {
            Object.assign(t, se.tmpl, { date: `${monthKey(t.date)}-${pad2(dayInMonth(monthKey(t.date), se.day))}` });
            if (t.type === 'entrada') { delete t.nature; delete t.status; }
          }
        });
      }
    } else if (!repeat && se) {
      // desmarcar "fixar": para a repetição depois deste mês
      state.transactions = state.transactions.filter(t => !(t.seriesId === se.id && t.id !== tx.id && monthKey(t.date) > k));
      se.end = k;
      delete tx.seriesId;
      if (!state.transactions.some(t => t.seriesId === se.id)) state.series = state.series.filter(x => x.id !== se.id);
    }
  }

  /* ---------------------------------------------------------------------
     COMPUTED METRICS
     --------------------------------------------------------------------- */
  function computeMetrics() {
    const mKey = currentMonthKey();
    const txThisMonth = countedTx().filter(t => monthKey(t.date) === mKey);

    const income = txThisMonth.filter(t => t.type === 'entrada').reduce((s, t) => s + t.value, 0);
    const expenses = txThisMonth.filter(t => t.type === 'saida').reduce((s, t) => s + t.value, 0);
    const investedThisMonth = txThisMonth.filter(t => t.type === 'investimento').reduce((s, t) => s + t.value, 0);

    // Saldo em conta = entradas - despesas pagas (dívidas, metas e investimentos não entram)
    const totalIncomeAll = countedTx().filter(t => t.type === 'entrada').reduce((s, t) => s + t.value, 0);
    const totalExpensesAll = countedTx().filter(t => t.type === 'saida').reduce((s, t) => s + t.value, 0);
    const balance = totalIncomeAll - totalExpensesAll;
    const invested = investTotalAll();
    const gross = balance + invested;

    const savingsRate = income > 0 ? ((income - expenses) / income) * 100 : 0;

    return { income, expenses, balance, invested, gross, savingsRate };
  }

  /* ---------------------------------------------------------------------
     KPI RENDER (with count-up animation)
     --------------------------------------------------------------------- */
  function animateValue(el, from, to, formatter, duration = 700) {
    const start = performance.now();
    function step(now) {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const val = from + (to - from) * eased;
      el.textContent = formatter(val);
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  const prevValues = {};
  function setKpi(key, value, formatter) {
    const el = document.querySelector(`[data-counter="${key}"]`);
    if (!el) return;
    const from = prevValues[key] !== undefined ? prevValues[key] : 0;
    animateValue(el, from, value, formatter);
    prevValues[key] = value;
  }

  function renderOverview() {
    const metrics = computeMetrics();

    setKpi('balance', metrics.balance, fmtBRL);
    setKpi('income', metrics.income, fmtBRL);
    setKpi('expenses', metrics.expenses, fmtBRL);
    setKpi('gross', metrics.gross, fmtBRL);

    const hasData = state.transactions.length > 0;
    const balTrend = document.querySelector('[data-trend="balance"]');
    balTrend.textContent = hasData ? (metrics.balance >= 0 ? 'Entradas menos despesas pagas' : 'Saldo negativo — reveja seus gastos') : 'Sem dados ainda';
    balTrend.className = 'kpi-card__trend ' + (hasData ? (metrics.balance >= 0 ? 'is-up' : 'is-down') : '');
    document.querySelector('[data-trend="gross"]').textContent =
      `Saldo ${fmtBRL(metrics.balance)} + investido ${fmtBRL(metrics.invested)}`;

    renderCharts(metrics);
  }

  /* ---------------------------------------------------------------------
     CHART.JS GLOBAL DEFAULTS
     --------------------------------------------------------------------- */
  if (window.Chart) {
    Chart.defaults.color = '#a9b4c0';
    Chart.defaults.font.family = "'IBM Plex Mono', monospace";
    Chart.defaults.borderColor = 'rgba(255,255,255,0.06)';
    Chart.defaults.animation = { duration: 350 };
  }

  const charts = {}; // registry of Chart.js instances by canvas id

  function upsertChart(canvasId, config, mode) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return null;
    if (charts[canvasId]) {
      charts[canvasId].data = config.data;
      charts[canvasId].options = config.options;
      charts[canvasId].config.type = config.type;
      charts[canvasId].update(mode);
      return charts[canvasId];
    }
    charts[canvasId] = new Chart(ctx, config);
    return charts[canvasId];
  }

  function toggleEmpty(key, isEmpty) {
    const overlay = document.querySelector(`[data-empty-for="${key}"]`);
    if (overlay) overlay.classList.toggle('is-hidden', !isEmpty);
    const canvas = document.getElementById(key);
    if (canvas) canvas.style.opacity = isEmpty ? '0.05' : '1';
    const heat = document.getElementById(key);
    if (key === 'heatmapWrap' && heat) heat.style.opacity = isEmpty ? '0.05' : '1';
  }

  function gradientFor(ctx, colorStops) {
    const g = ctx.createLinearGradient(0, 0, 0, 260);
    colorStops.forEach(([stop, color]) => g.addColorStop(stop, color));
    return g;
  }

  /* ---------------------------------------------------------------------
     CHART: CASHFLOW
     --------------------------------------------------------------------- */
  function renderCashflowChart() {
    const mKey = currentMonthKey();
    const now = new Date();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const income = new Array(daysInMonth).fill(0);
    const expense = new Array(daysInMonth).fill(0);

    let hasData = false;
    countedTx().filter(t => monthKey(t.date) === mKey).forEach(t => {
      const day = parseDateSafe(t.date).getDate() - 1;
      if (day < 0 || day >= daysInMonth) return;
      if (t.type === 'entrada') { income[day] += t.value; hasData = true; }
      if (t.type === 'saida') { expense[day] += t.value; hasData = true; }
    });

    toggleEmpty('chartCashflow', !hasData);
    const canvas = document.getElementById('chartCashflow');
    const ctx = canvas.getContext('2d');

    upsertChart('chartCashflow', {
      type: 'line',
      data: {
        labels: Array.from({ length: daysInMonth }, (_, i) => i + 1),
        datasets: [
          {
            label: 'Receitas',
            data: income,
            borderColor: '#c49d78',
            backgroundColor: gradientFor(ctx, [[0, 'rgba(196, 157, 120,0.35)'], [1, 'rgba(196, 157, 120,0)']]),
            fill: true, tension: 0.35, pointRadius: 0, borderWidth: 2
          },
          {
            label: 'Despesas',
            data: expense,
            borderColor: '#d4776a',
            backgroundColor: gradientFor(ctx, [[0, 'rgba(212, 119, 106,0.28)'], [1, 'rgba(212, 119, 106,0)']]),
            fill: true, tension: 0.35, pointRadius: 0, borderWidth: 2
          }
        ]
      },
      options: baseLineOptions()
    });
  }

  function baseLineOptions() {
    return {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true } },
        tooltip: {
          backgroundColor: '#1e2130', borderColor: 'rgba(196, 157, 120,0.3)', borderWidth: 1,
          titleColor: '#eceff4', bodyColor: '#a9b4c0', padding: 10,
          callbacks: { label: (c) => `${c.dataset.label}: ${fmtBRL(c.parsed.y)}` }
        }
      },
      scales: {
        x: { grid: { display: false }, ticks: { font: { size: 10 } } },
        y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { callback: (v) => fmtBRL(v).replace('R$', 'R$ ') } }
      }
    };
  }

  /* ---------------------------------------------------------------------
     CHART: CATEGORY DONUT
     --------------------------------------------------------------------- */
  const CATEGORY_COLORS = {
    'Alimentação': '#c49d78', 'Transporte': '#8e9da3', 'Moradia': '#6b7a99',
    'Lazer': '#e0c3a3', 'Educação': '#a7b6c2', 'Saúde': '#d4776a',
    'Investimentos': '#a07f5e', 'Metas': '#8c86b0', 'Moto': '#d9935f', 'Corte de cabelo': '#c98b9b', 'Cartão de crédito': '#b8625a', 'Roupa': '#7fa3b5', 'Festa': '#e6b85c', 'Salário': '#b5c4a8', 'Outros': '#5b667a'
  };

  function categoryBreakdown() {
    const map = {};
    countedTx().filter(t => t.type === 'saida').forEach(t => {
      map[t.category] = (map[t.category] || 0) + t.value;
    });
    return map;
  }

  function renderCategoryChart(canvasId) {
    const map = categoryBreakdown();
    const labels = Object.keys(map);
    const data = Object.values(map);
    toggleEmpty(canvasId, labels.length === 0);
    upsertChart(canvasId, {
      type: 'doughnut',
      data: {
        labels,
        datasets: [{
          data,
          backgroundColor: labels.map(l => CATEGORY_COLORS[l] || '#5b667a'),
          borderColor: '#141722', borderWidth: 3, hoverOffset: 6
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: '68%',
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 9, boxHeight: 9, font: { size: 10 }, usePointStyle: true } },
          tooltip: {
            backgroundColor: '#1e2130', borderColor: 'rgba(196, 157, 120,0.3)', borderWidth: 1,
            callbacks: { label: (c) => `${c.label}: ${fmtBRL(c.parsed)}` }
          }
        }
      }
    });
  }

  /* ---------------------------------------------------------------------
     CHART: WEEKDAY BEHAVIOR
     --------------------------------------------------------------------- */
  function renderWeekdayChart() {
    const totals = new Array(7).fill(0);
    let hasData = false;
    countedTx().filter(t => t.type === 'saida').forEach(t => {
      const wd = parseDateSafe(t.date).getDay();
      totals[wd] += t.value;
      hasData = true;
    });
    toggleEmpty('chartWeekday', !hasData);
    upsertChart('chartWeekday', {
      type: 'bar',
      data: {
        labels: weekdayLabelsPt(),
        datasets: [{
          data: totals,
          backgroundColor: totals.map((v, i) => v === Math.max(...totals) && v > 0 ? '#e0c3a3' : '#8e9da3'),
          borderRadius: 6, maxBarThickness: 34
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#1e2130', borderColor: 'rgba(196, 157, 120,0.3)', borderWidth: 1,
            callbacks: { label: (c) => fmtBRL(c.parsed.y) }
          }
        },
        scales: {
          x: { grid: { display: false } },
          y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { callback: (v) => fmtBRL(v).replace('R$', 'R$ ') } }
        }
      }
    });
  }

  function horizontalBarOptions() {
    return {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#1e2130', borderColor: 'rgba(196, 157, 120,0.3)', borderWidth: 1,
          callbacks: { label: (c) => fmtBRL(c.parsed.x) }
        }
      },
      scales: {
        x: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { callback: (v) => fmtBRL(v).replace('R$', 'R$ ') } },
        y: { grid: { display: false }, ticks: { font: { size: 10 } } }
      }
    };
  }

  /* ---------------------------------------------------------------------
     ANALYSIS VIEW: TOP BIGGEST / SMALLEST
     --------------------------------------------------------------------- */
  function renderAnalysisCharts() {
    const expenses = countedTx().filter(t => t.type === 'saida');
    const biggest = [...expenses].sort((a, b) => b.value - a.value).slice(0, 10);
    const smallest = [...expenses].sort((a, b) => a.value - b.value).slice(0, 10);

    toggleEmpty('chartTopBiggest', biggest.length === 0);
    upsertChart('chartTopBiggest', {
      type: 'bar',
      data: { labels: biggest.map(t => t.description), datasets: [{ data: biggest.map(t => t.value), backgroundColor: '#d4776a', borderRadius: 6 }] },
      options: horizontalBarOptions()
    });

    toggleEmpty('chartTopSmallest', smallest.length === 0);
    upsertChart('chartTopSmallest', {
      type: 'bar',
      data: { labels: smallest.map(t => t.description), datasets: [{ data: smallest.map(t => t.value), backgroundColor: '#8e9da3', borderRadius: 6 }] },
      options: horizontalBarOptions()
    });

    renderHeatmap();
  }

  function renderHeatmap() {
    const wrap = document.getElementById('heatmapWrap');
    const expenses = countedTx().filter(t => t.type === 'saida');
    toggleEmpty('heatmapWrap', expenses.length === 0);
    if (expenses.length === 0) { wrap.innerHTML = ''; return; }

    const categories = [...new Set(expenses.map(t => t.category))].slice(0, 6);
    const matrix = {}; // category -> [7 values]
    let max = 0;
    categories.forEach(c => matrix[c] = new Array(7).fill(0));
    expenses.forEach(t => {
      if (!categories.includes(t.category)) return;
      const wd = parseDateSafe(t.date).getDay();
      matrix[t.category][wd] += t.value;
      max = Math.max(max, matrix[t.category][wd]);
    });

    const wdLabels = weekdayLabelsPt();
    let html = `<div class="heatmap-row"><div class="heatmap-label"></div>${wdLabels.map(l => `<div class="heatmap-label" style="text-align:center">${l}</div>`).join('')}</div>`;
    categories.forEach(cat => {
      html += `<div class="heatmap-row"><div class="heatmap-label">${cat}</div>`;
      matrix[cat].forEach(val => {
        const intensity = max > 0 ? val / max : 0;
        const bg = `rgba(196, 157, 120, ${0.08 + intensity * 0.75})`;
        html += `<div class="heatmap-cell" title="${fmtBRL(val)}" style="background:${bg}"></div>`;
      });
      html += `</div>`;
    });
    wrap.innerHTML = html;
  }

  /* ---------------------------------------------------------------------
     METAS & OBJETIVOS  (clicar na meta: Guardar / Editar / Excluir)
     --------------------------------------------------------------------- */
  const goalForm = document.getElementById('formGoal');
  const saveForm = document.getElementById('formSave');
  let editingGoalId = null;
  let savingGoalId = null;

  function openGoalModal(goal) {
    editingGoalId = goal ? goal.id : null;
    goalForm.reset();
    document.getElementById('goalModalTitle').textContent = goal ? 'Editar meta' : 'Nova Meta';
    document.getElementById('goalSubmitLabel').textContent = goal ? 'Salvar alterações' : 'Salvar Meta';
    if (goal) {
      const f = goalForm.elements;
      f.name.value = goal.name;
      f.term.value = goal.term;
      f.target.value = goal.target;
      f.current.value = goal.current;
    }
    openModal('modalGoal');
  }

  goalForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const data = {
      name: fd.get('name').trim(),
      term: fd.get('term'),
      target: parseFloat(fd.get('target')) || 0,
      current: parseFloat(fd.get('current')) || 0
    };
    const editing = !!editingGoalId;
    const goal = editing ? state.goals.find(g => g.id === editingGoalId) : null;
    if (editing && goal) Object.assign(goal, data);
    else state.goals.push(Object.assign({ id: uid() }, data));
    persistState();
    editingGoalId = null;
    e.target.reset();
    closeModal('modalGoal');
    showToast(editing ? 'Meta atualizada.' : 'Meta cadastrada.', 'success');
    renderAll();
  });

  function openSaveModal(goal) {
    savingGoalId = goal.id;
    saveForm.reset();
    document.getElementById('saveTitle').textContent = 'Guardar em ' + goal.name;
    openModal('modalSave');
  }

  saveForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const goal = state.goals.find(g => g.id === savingGoalId);
    const value = parseFloat(fd.get('value')) || 0;
    if (!goal || value <= 0) { showToast('Informe um valor maior que zero.', 'error'); return; }
    goal.current += value;
    state.transactions.push({
      id: uid(), type: 'meta', goalId: goal.id,
      description: 'Aporte: ' + goal.name, value, category: 'Metas',
      date: todayISO(), payment: fd.get('where')
    });
    persistState();
    savingGoalId = null;
    e.target.reset();
    closeModal('modalSave');
    showToast('Valor guardado na meta.', 'success');
    renderAll();
  });

  function deleteGoal(id) {
    state.goals = state.goals.filter(g => g.id !== id);
    state.transactions = state.transactions.filter(t => !(t.type === 'meta' && t.goalId === id));
    persistState();
    renderAll();
    showToast('Meta removida.', 'info');
  }

  function openGoalActions(id) {
    const g = state.goals.find(x => x.id === id);
    if (!g) return;
    openActions({
      title: g.name,
      sub: `${fmtBRL(g.current)} de ${fmtBRL(g.target)}`,
      actions: [
        { key: 'save', label: 'Guardar', kind: 'primary', run: () => openSaveModal(g) },
        { key: 'edit', label: 'Editar', run: () => openGoalModal(g) },
        { key: 'delete', label: 'Excluir', kind: 'danger', confirm: `Excluir a meta "${g.name}" e os aportes dela?`, confirmLabel: 'Sim, excluir', run: () => deleteGoal(id) }
      ]
    });
  }

  function renderGoals() {
    const cols = { short: document.getElementById('goalsShort'), medium: document.getElementById('goalsMedium'), long: document.getElementById('goalsLong') };
    Object.values(cols).forEach(c => c.innerHTML = '');

    document.getElementById('goalsEmptyState').classList.toggle('is-hidden', state.goals.length > 0);

    state.goals.forEach(g => {
      const pct = g.target > 0 ? Math.min(100, (g.current / g.target) * 100) : 0;
      const card = document.createElement('div');
      card.className = 'goal-card glass-panel';
      card.dataset.openGoal = g.id;
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.innerHTML = `
        <div class="goal-card__top">
          <span class="goal-card__pct">${pct.toFixed(0)}%</span>
          <span class="goal-card__name">${esc(g.name)}</span>
        </div>
        <div class="goal-card__amounts">${fmtBRL(g.current)} / ${fmtBRL(g.target)}</div>
        <div class="goal-bar"><div class="goal-bar__fill" style="width:${pct}%"></div></div>
      `;
      (cols[g.term] || cols.short).appendChild(card);
    });
  }

  document.addEventListener('click', (e) => {
    const card = e.target.closest('[data-open-goal]');
    if (card) openGoalActions(card.dataset.openGoal);
  });
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-open-goal]')) {
      e.preventDefault();
      openGoalActions(e.target.dataset.openGoal);
    }
  });

  /* ---------------------------------------------------------------------
     MAIN OVERVIEW CHARTS AGGREGATOR
     --------------------------------------------------------------------- */
  function renderCharts() {
    renderCashflowChart();
    renderCategoryChart('chartCategory');
    renderWeekdayChart();
    renderAnalysisCharts();
  }

  /* ---------------------------------------------------------------------
     TRANSAÇÕES  (abas: Entradas · Despesas · Dívidas)
     --------------------------------------------------------------------- */
  let txPage = 1;
  const TX_PER_PAGE = 8;
  let txSort = { key: 'date', dir: 'desc' };
  let txTab = 'entrada';   // entrada | saida | divida
  let txSub = 'fixa';      // dentro de Despesas: fixa | variavel

  const TX_EMPTY = {
    entrada: 'Nenhuma entrada registrada. Clique em "Nova Transação" para lançar uma.',
    saida: 'Nenhuma despesa nesta divisão. Clique em "Nova Transação" para lançar uma.',
    divida: ''
  };
  const TX_CAT_HEAD = { entrada: 'Fonte', saida: 'Categoria', divida: 'Categoria' };
  const PAYMENT_LABELS = {
    pix: 'Pix', credito: 'Cartão de Crédito', debito: 'Cartão de Débito', dinheiro: 'Dinheiro',
    debito_auto: 'Débito automático', conta_corrente: 'Conta corrente', poupanca: 'Conta poupança', investimentos: 'Investimentos'
  };
  const STATUS_LABELS = { pago: 'Pago', apagar: 'A pagar', atrasado: 'Atrasado' };

  // status efetivo: "A pagar" vira "Atrasado" sozinho quando a data já passou
  function txStatus(t) {
    if (t.type !== 'saida') return 'pago';
    if ((t.status || 'pago') === 'pago') return 'pago';
    return daysUntil(t.date) < 0 ? 'atrasado' : 'apagar';
  }
  // despesa só pesa no patrimônio e nos gráficos depois de paga
  const isCounted = (t) => t.type === 'entrada' ? t.date <= todayISO() : (t.type !== 'saida' || txStatus(t) === 'pago');
  const countedTx = () => state.transactions.filter(isCounted);

  // só ajusta estado + interface; quem chama decide quando renderizar
  function applyTxTab(tab, sub) {
    txTab = (tab === 'saida' || tab === 'divida') ? tab : 'entrada';
    if (sub === 'fixa' || sub === 'variavel') txSub = sub;
    txPage = 1;
    document.getElementById('searchTx').value = '';
    document.getElementById('filterCategory').value = '';
    const bills = txTab === 'divida';
    document.querySelectorAll('[data-tx-tab]').forEach(b => {
      const on = b.dataset.txTab === txTab;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });
    document.querySelectorAll('[data-tx-sub]').forEach(b => {
      const on = b.dataset.txSub === txSub;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });
    document.getElementById('txSubSeg').hidden = txTab !== 'saida';
    document.getElementById('txListPanel').hidden = bills;
    document.getElementById('txDebtsBlock').hidden = !bills;
    document.getElementById('txNewLabel').textContent = bills ? 'Nova Dívida' : 'Nova Transação';
    document.getElementById('txTable').classList.toggle('tx-table--entrada', txTab === 'entrada');
    document.getElementById('thCategoryLabel').textContent = TX_CAT_HEAD[txTab];
    document.getElementById('txEmptyText').textContent = TX_EMPTY[txTab];
  }

  // transações da aba atual (despesas sem 'nature' contam como variáveis)
  function scopedTx() {
    return state.transactions.filter(t =>
      t.type === txTab && (txTab !== 'saida' || (t.nature || 'variavel') === txSub) && inTxMonth(t));
  }


  /* ---- mês exibido em Transações + lançamentos fixos (séries) ---- */
  const MONTHS_PT = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  let txMonth = { y: new Date().getFullYear(), m: new Date().getMonth() }; // m = -1 → todos os meses

  function txViewKey() { return txMonth.m < 0 ? currentMonthKey() : `${txMonth.y}-${pad2(txMonth.m + 1)}`; }
  function inTxMonth(t) { return txMonth.m < 0 || monthKey(t.date) === txViewKey(); }
  function nextMonthKey(k) { const [y, m] = k.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${pad2(m + 1)}`; }
  function prevMonthKey(k) { const [y, m] = k.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${pad2(m - 1)}`; }
  function dayInMonth(key, day) { const [y, m] = key.split('-').map(Number); return Math.min(day, new Date(y, m, 0).getDate()); }

  // cria as ocorrências que faltam de cada lançamento fixo, até o mês visto (máx. 12 meses à frente)
  function materializeSeries(limitKey) {
    const cur = currentMonthKey();
    let limit = limitKey > cur ? limitKey : cur;
    const [cy, cm] = cur.split('-').map(Number);
    const cap = `${cy + 1}-${pad2(cm)}`;
    if (limit > cap) limit = cap;
    let changed = false;
    state.series.forEach(se => {
      const have = new Set(state.transactions.filter(t => t.seriesId === se.id).map(t => monthKey(t.date)));
      const skip = new Set(se.skip || []);
      for (let k = se.start; k <= limit; k = nextMonthKey(k)) {
        if (se.end && k > se.end) break;
        if (have.has(k) || skip.has(k)) continue;
        const tx = Object.assign({ id: uid(), seriesId: se.id }, se.tmpl, { date: `${k}-${pad2(dayInMonth(k, se.day))}` });
        if (tx.type === 'saida') tx.status = 'apagar';
        state.transactions.push(tx);
        changed = true;
      }
    });
    if (changed) persistState();
  }

  function syncMonthNav() {
    const ms = document.getElementById('monthSelect'), ys = document.getElementById('yearSelect');
    if (!ms.options.length) {
      ms.innerHTML = '<option value="-1">Todos os meses</option>' + MONTHS_PT.map((n, i) => `<option value="${i}">${n}</option>`).join('');
    }
    const cy = new Date().getFullYear();
    const years = new Set([cy - 1, cy, cy + 1, txMonth.y]);
    state.transactions.forEach(t => years.add(parseDateSafe(t.date).getFullYear()));
    ys.innerHTML = [...years].sort().map(y => `<option value="${y}">${y}</option>`).join('');
    ms.value = String(txMonth.m);
    ys.value = String(txMonth.y);
    ys.disabled = txMonth.m < 0;
    document.getElementById('monthPrev').disabled = txMonth.m < 0;
    document.getElementById('monthNext').disabled = txMonth.m < 0;
  }
  function setTxMonth(y, m) {
    txMonth = { y, m };
    txPage = 1;
    renderTransactionsTable();
  }
  document.getElementById('monthSelect').addEventListener('change', (e) => setTxMonth(txMonth.y, parseInt(e.target.value, 10)));
  document.getElementById('yearSelect').addEventListener('change', (e) => setTxMonth(parseInt(e.target.value, 10), txMonth.m));
  document.getElementById('monthPrev').addEventListener('click', () => {
    if (txMonth.m < 0) return;
    const k = prevMonthKey(txViewKey()).split('-').map(Number); setTxMonth(k[0], k[1] - 1);
  });
  document.getElementById('monthNext').addEventListener('click', () => {
    if (txMonth.m < 0) return;
    const k = nextMonthKey(txViewKey()).split('-').map(Number); setTxMonth(k[0], k[1] - 1);
  });

  function populateCategoryFilter(list) {
    const select = document.getElementById('filterCategory');
    const current = select.value;
    const categories = [...new Set(list.map(t => t.category))].sort();
    select.innerHTML = '<option value="">Todas as categorias</option>' +
      categories.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    select.value = categories.includes(current) ? current : '';
  }

  function getFilteredSortedTx() {
    const search = document.getElementById('searchTx').value.trim().toLowerCase();
    const category = document.getElementById('filterCategory').value;

    let list = scopedTx().filter(t => {
      if (search && !String(t.description).toLowerCase().includes(search)) return false;
      if (category && t.category !== category) return false;
      return true;
    });

    list.sort((a, b) => {
      let va = a[txSort.key], vb = b[txSort.key];
      if (txSort.key === 'date') { va = new Date(a.date).getTime(); vb = new Date(b.date).getTime(); }
      if (txSort.key === 'value') { va = a.value; vb = b.value; }
      if (typeof va === 'string') { va = va.toLowerCase(); vb = vb.toLowerCase(); }
      if (va < vb) return txSort.dir === 'asc' ? -1 : 1;
      if (va > vb) return txSort.dir === 'asc' ? 1 : -1;
      return 0;
    });
    return list;
  }

  function renderTxSummary(scoped) {
    const el = document.getElementById('txSummary');
    if (txTab === 'entrada') {
      el.textContent = `Total: ${fmtBRL(scoped.reduce((s, t) => s + t.value, 0))}`;
      return;
    }
    const by = { pago: 0, apagar: 0, atrasado: 0 };
    scoped.forEach(t => { by[txStatus(t)] += t.value; });
    el.textContent = `Pago ${fmtBRL(by.pago)} · A pagar ${fmtBRL(by.apagar)} · Atrasado ${fmtBRL(by.atrasado)}`;
  }

  function renderTransactionsTable() {
    syncMonthNav();
    materializeSeries(txViewKey());
    const scoped = scopedTx();
    populateCategoryFilter(scoped);
    renderTxSummary(scoped);
    const list = getFilteredSortedTx();
    const totalPages = Math.max(1, Math.ceil(list.length / TX_PER_PAGE));
    txPage = Math.min(txPage, totalPages);
    const pageItems = list.slice((txPage - 1) * TX_PER_PAGE, txPage * TX_PER_PAGE);

    const tbody = document.getElementById('txTableBody');
    tbody.innerHTML = pageItems.map(t => {
      const isOut = t.type === 'saida';
      const st = txStatus(t);
      const check = isOut
        ? `<button type="button" class="paid-check${st === 'pago' ? ' is-on' : ''}" data-toggle-paid="${t.id}" aria-pressed="${st === 'pago'}" aria-label="${st === 'pago' ? 'Marcar como a pagar' : 'Marcar como pago'}" title="${st === 'pago' ? 'Pago — clique para desfazer' : 'Marcar como pago'}"></button>`
        : '';
      const pill = isOut ? `<span class="tag-pill tag-pill--${st}">${STATUS_LABELS[st]}</span>` : '';
      return `
      <tr data-open-tx="${t.id}">
        <td>${parseDateSafe(t.date).toLocaleDateString('pt-BR')}</td>
        <td><button type="button" class="cell-link" data-open-tx="${t.id}">${esc(t.description)}</button>${t.seriesId ? '<span class="tag-fixed" title="Repete todo mês">fixo</span>' : ''}</td>
        <td>${esc(t.category)}</td>
        <td>${esc(PAYMENT_LABELS[t.payment] || t.payment)}</td>
        <td class="value-cell ${t.type === 'entrada' ? 'is-pos' : (isOut ? 'is-neg' : '')}">${fmtBRL(t.value)}</td>
        <td class="col-check">${check}</td>
        <td class="col-status">${pill}</td>
      </tr>`;
    }).join('');

    document.getElementById('txEmptyState').classList.toggle('is-hidden', list.length > 0);
    document.getElementById('paginationInfo').textContent = `${list.length} registro(s)`;
    document.getElementById('pagCurrent').textContent = `${txPage} / ${totalPages}`;
  }

  // renderizador da aba Transações: lista, ou Dívidas
  function renderTransactions() {
    if (txTab === 'divida') renderDebts();
    else renderTransactionsTable();
  }

  document.querySelectorAll('[data-tx-tab]').forEach(btn => {
    btn.addEventListener('click', () => { applyTxTab(btn.dataset.txTab); renderTransactions(); playTick(500); });
  });
  document.querySelectorAll('[data-tx-sub]').forEach(btn => {
    btn.addEventListener('click', () => { applyTxTab('saida', btn.dataset.txSub); renderTransactions(); playTick(500); });
  });

  document.getElementById('searchTx').addEventListener('input', () => { txPage = 1; renderTransactionsTable(); });
  document.getElementById('filterCategory').addEventListener('change', () => { txPage = 1; renderTransactionsTable(); });
  document.getElementById('pagPrev').addEventListener('click', () => { if (txPage > 1) { txPage--; renderTransactionsTable(); } });
  document.getElementById('pagNext').addEventListener('click', () => { txPage++; renderTransactionsTable(); });

  document.querySelectorAll('#txTable th[data-sort]').forEach(th => {
    th.addEventListener('click', () => {
      const key = th.dataset.sort;
      if (txSort.key === key) txSort.dir = txSort.dir === 'asc' ? 'desc' : 'asc';
      else { txSort.key = key; txSort.dir = 'asc'; }
      renderTransactionsTable();
    });
  });

  function toggleTxPaid(id) {
    const t = state.transactions.find(x => x.id === id);
    if (!t || t.type !== 'saida') return;
    const wasPaid = txStatus(t) === 'pago';
    t.status = wasPaid ? 'apagar' : 'pago';
    persistState();
    renderAll();
    showToast(wasPaid ? 'Despesa marcada como a pagar.' : 'Despesa marcada como paga.', 'success');
  }

  function deleteTx(id) {
    const tx = state.transactions.find(t => t.id === id);
    if (!tx) return;
    const g = tx.type === 'meta' && state.goals.find(x => x.id === tx.goalId);
    if (g) g.current = Math.max(0, g.current - tx.value);
    state.transactions = state.transactions.filter(t => t.id !== id);
    persistState();
    renderAll();
    showToast('Transação removida.', 'info');
  }

  // exclui este mês e todos os seguintes de um lançamento fixo
  function deleteSeriesFrom(id) {
    const tx = state.transactions.find(t => t.id === id);
    if (!tx || !tx.seriesId) return;
    const se = state.series.find(x => x.id === tx.seriesId);
    const k = monthKey(tx.date);
    state.transactions = state.transactions.filter(t => !(t.seriesId === tx.seriesId && monthKey(t.date) >= k));
    if (se) {
      se.end = prevMonthKey(k);
      if (se.end < se.start) state.series = state.series.filter(x => x.id !== se.id);
    }
    persistState();
    renderAll();
    showToast('Lançamento removido deste mês em diante.', 'info');
  }

  function openTxActions(id) {
    const t = state.transactions.find(x => x.id === id);
    if (!t) return;
    const actions = [{ key: 'edit', label: 'Editar', run: () => openTxModal(t) }];
    if (t.seriesId) {
      actions.push({ key: 'delete', label: 'Excluir só este mês', kind: 'danger', confirm: 'Excluir apenas este mês?', confirmLabel: 'Sim, excluir', run: () => {
        const se = state.series.find(x => x.id === t.seriesId);
        if (se) { se.skip = se.skip || []; se.skip.push(monthKey(t.date)); }
        deleteTx(id);
      } });
      actions.push({ key: 'deleteAll', label: 'Excluir este e os próximos', kind: 'danger', confirm: 'Excluir este mês e todos os seguintes?', confirmLabel: 'Sim, excluir', run: () => deleteSeriesFrom(id) });
    } else {
      actions.push({ key: 'delete', label: 'Excluir', kind: 'danger', confirm: 'Excluir este lançamento?', confirmLabel: 'Sim, excluir', run: () => deleteTx(id) });
    }
    openActions({
      title: t.description,
      sub: `${fmtBRL(t.value)} · ${parseDateSafe(t.date).toLocaleDateString('pt-BR')}`,
      actions
    });
  }

  document.addEventListener('click', (e) => {
    const chk = e.target.closest('[data-toggle-paid]');
    if (chk) { toggleTxPaid(chk.dataset.togglePaid); return; }
    const open = e.target.closest('[data-open-tx]');
    if (open) openTxActions(open.dataset.openTx);
  });

  /* ---------------------------------------------------------------------
     DÍVIDAS  (antiga aba Gastos Futuros; agora dentro de Transações)
     --------------------------------------------------------------------- */
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad2 = (n) => String(n).padStart(2, '0');

  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function addMonthsISO(iso, add) {
    const [y, m, d] = iso.split('-').map(Number);
    const total = (m - 1) + add;
    const ny = y + Math.floor(total / 12);
    const nm = ((total % 12) + 12) % 12;
    const last = new Date(ny, nm + 1, 0).getDate();
    return `${ny}-${pad2(nm + 1)}-${pad2(Math.min(d, last))}`;
  }

  function daysUntil(iso) {
    const due = parseDateSafe(iso); due.setHours(0, 0, 0, 0);
    const t = new Date(); t.setHours(0, 0, 0, 0);
    return Math.round((due - t) / 86400000);
  }

  const debtForm = document.getElementById('formDebt');
  const DEBT_KINDS = { cartao: 'Cartão de crédito', emprestimo: 'Empréstimo', financiamento: 'Financiamento', outro: 'Outro' };
  let editingDebtId = null;
  let viewingDebtId = null;
  let debtConfirming = false;

  const roundMoney = (n) => Math.round(n * 100) / 100;

  // situação de uma parcela (nada disso mexe em saldo ou patrimônio)
  function parcelStatus(p) {
    if (p.paid) return { key: 'pago', label: 'Paga' };
    const d = daysUntil(p.due);
    if (d < 0) return { key: 'atrasado', label: `Atrasada · ${-d}d` };
    if (d === 0) return { key: 'breve', label: 'Vence hoje' };
    if (d <= 7) return { key: 'breve', label: `Vence em ${d}d` };
    return { key: 'apagar', label: 'A pagar' };
  }

  function debtInfo(d) {
    const open = d.parcels.filter(p => !p.paid);
    const late = open.filter(p => daysUntil(p.due) < 0);
    const next = open.slice().sort((a, b) => a.due < b.due ? -1 : a.due > b.due ? 1 : 0)[0] || null;
    return {
      total: d.parcels.length,
      paidN: d.parcels.length - open.length,
      remaining: roundMoney(open.reduce((s, p) => s + p.value, 0)),
      lateN: late.length,
      lateValue: roundMoney(late.reduce((s, p) => s + p.value, 0)),
      next,
      done: open.length === 0
    };
  }

  function openDebtModal(debt) {
    editingDebtId = debt ? debt.id : null;
    debtForm.reset();
    const f = debtForm.elements;
    document.getElementById('debtModalTitle').textContent = debt ? 'Editar dívida' : 'Nova Dívida';
    document.getElementById('debtSubmitLabel').textContent = debt ? 'Salvar alterações' : 'Salvar Dívida';
    document.getElementById('debtNewOnly').hidden = !!debt;
    document.getElementById('debtEditHint').hidden = !debt;
    f.count.required = !debt; f.firstDue.required = !debt;
    if (debt) {
      f.name.value = debt.name;
      f.kind.value = debt.kind;
      f.creditor.value = debt.creditor;
      const open = debt.parcels.find(p => !p.paid) || debt.parcels[debt.parcels.length - 1];
      f.value.value = open ? open.value : '';
    } else {
      f.firstDue.value = todayISO();
    }
    openModal('modalDebt');
  }

  debtForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const name = fd.get('name').trim();
    const creditor = fd.get('creditor').trim();
    const kind = DEBT_KINDS[fd.get('kind')] ? fd.get('kind') : 'outro';
    const value = parseFloat(fd.get('value')) || 0;
    if (value <= 0) { showToast('Informe o valor da parcela.', 'error'); return; }
    const editing = !!editingDebtId;
    const debt = editing ? state.debts.find(x => x.id === editingDebtId) : null;
    if (editing && debt) {
      Object.assign(debt, { name, creditor, kind });
      debt.parcels.forEach(p => { if (!p.paid) p.value = value; });
      showToast('Dívida atualizada.', 'success');
    } else {
      const n = Math.max(1, Math.min(120, parseInt(fd.get('count'), 10) || 1));
      const first = fd.get('firstDue') || todayISO();
      const parcels = [];
      for (let i = 0; i < n; i++) parcels.push({ due: addMonthsISO(first, i), value, paid: false });
      state.debts.push({ id: uid(), name, creditor, kind, parcels });
      showToast('Dívida cadastrada.', 'success');
    }
    persistState();
    editingDebtId = null;
    e.target.reset();
    closeModal('modalDebt');
    renderAll();
    if (viewingDebtId) renderDebtView();
  });

  function openDebtView(id) {
    viewingDebtId = id;
    debtConfirming = false;
    renderDebtView();
    openModal('modalDebtView');
  }

  function renderDebtView() {
    const d = state.debts.find(x => x.id === viewingDebtId);
    if (!d) { closeModal('modalDebtView'); return; }
    const info = debtInfo(d);
    document.getElementById('debtViewTitle').textContent = d.name;
    document.getElementById('debtViewSub').textContent =
      `${DEBT_KINDS[d.kind] || 'Outro'} · para ${d.creditor} · ${info.paidN} de ${info.total} pagas · falta ${fmtBRL(info.remaining)}`;
    document.getElementById('debtParcels').innerHTML = d.parcels.map((p, i) => {
      const st = parcelStatus(p);
      return `<div class="parcel-row">
        <span class="parcel-n">${i + 1}/${info.total}</span>
        <span class="parcel-date">${parseDateSafe(p.due).toLocaleDateString('pt-BR')}</span>
        <span class="parcel-val">${fmtBRL(p.value)}</span>
        <span class="tag-pill tag-pill--${st.key}">${st.label}</span>
        <button type="button" class="paid-check${p.paid ? ' is-on' : ''}" data-toggle-parcel="${i}" aria-pressed="${p.paid}" aria-label="${p.paid ? 'Desfazer pagamento da parcela' : 'Marcar parcela como paga'}" title="${p.paid ? 'Paga — clique para desfazer' : 'Marcar como paga'}"></button>
      </div>`;
    }).join('');
    const box = document.getElementById('debtViewActions');
    if (debtConfirming) {
      box.innerHTML = `<p class="actions-confirm">Excluir a dívida "${esc(d.name)}" e todas as parcelas?</p>
        <button type="button" class="btn btn--block btn--ghost btn--danger" data-debt-action="confirm">Sim, excluir</button>
        <button type="button" class="btn btn--block btn--ghost" data-debt-action="cancel">Cancelar</button>`;
    } else {
      box.innerHTML = `<button type="button" class="btn btn--block btn--ghost" data-debt-action="edit">Editar</button>
        <button type="button" class="btn btn--block btn--ghost btn--danger" data-debt-action="delete">Excluir</button>`;
    }
  }

  function toggleParcel(idx) {
    const d = state.debts.find(x => x.id === viewingDebtId);
    const p = d && d.parcels[idx];
    if (!p) return;
    p.paid = !p.paid;
    persistState();
    renderDebtView();
    renderAll();
  }

  function deleteDebt(id) {
    state.debts = state.debts.filter(x => x.id !== id);
    viewingDebtId = null; debtConfirming = false;
    persistState();
    closeModal('modalDebtView');
    renderAll();
    showToast('Dívida removida.', 'info');
  }

  document.addEventListener('click', (e) => {
    const card = e.target.closest('[data-open-debt]');
    if (card) { openDebtView(card.dataset.openDebt); return; }
    const par = e.target.closest('[data-toggle-parcel]');
    if (par) { toggleParcel(parseInt(par.dataset.toggleParcel, 10)); return; }
    const act = e.target.closest('[data-debt-action]');
    if (!act) return;
    const d = state.debts.find(x => x.id === viewingDebtId);
    if (!d) return;
    const a = act.dataset.debtAction;
    if (a === 'edit') { closeModal('modalDebtView'); openDebtModal(d); }
    else if (a === 'delete') { debtConfirming = true; renderDebtView(); }
    else if (a === 'cancel') { debtConfirming = false; renderDebtView(); }
    else if (a === 'confirm') deleteDebt(d.id);
  });

  // fechar a janela de parcelas limpa o estado de confirmação
  document.getElementById('modalDebtView').addEventListener('click', (e) => {
    if (e.target.id === 'modalDebtView' || e.target.closest('[data-close-modal]')) { viewingDebtId = null; debtConfirming = false; }
  });

  function renderDebts() {
    const all = state.debts;
    const infos = all.map(d => ({ d, i: debtInfo(d) }));
    const remaining = roundMoney(infos.reduce((s, x) => s + x.i.remaining, 0));
    const lateValue = roundMoney(infos.reduce((s, x) => s + x.i.lateValue, 0));
    const nexts = infos.filter(x => x.i.next).sort((a, b) => a.i.next.due < b.i.next.due ? -1 : 1);
    document.getElementById('debtStatRemaining').textContent = fmtBRL(remaining);
    const lateEl = document.getElementById('debtStatOverdue');
    lateEl.textContent = fmtBRL(lateValue);
    lateEl.classList.toggle('is-late', lateValue > 0);
    document.getElementById('debtStatNext').textContent = nexts.length
      ? `${parseDateSafe(nexts[0].i.next.due).toLocaleDateString('pt-BR')} · ${nexts[0].d.name}` : '—';

    let list = infos.slice();
    list.sort((a, b) => {
      if (a.i.done !== b.i.done) return a.i.done ? 1 : -1;
      const da = a.i.next ? a.i.next.due : '9999', db = b.i.next ? b.i.next.due : '9999';
      return da < db ? -1 : da > db ? 1 : 0;
    });

    document.getElementById('debtGrid').innerHTML = list.map(({ d, i }) => {
      let st;
      if (i.done) st = { key: 'pago', label: 'Quitada' };
      else if (i.lateN) st = { key: 'atrasado', label: i.lateN === 1 ? '1 parcela atrasada' : `${i.lateN} parcelas atrasadas` };
      else { const ps = parcelStatus(i.next); st = { key: ps.key === 'breve' ? 'breve' : 'apagar', label: ps.key === 'breve' ? ps.label : 'Em dia' }; }
      const pct = Math.round((i.paidN / i.total) * 100);
      return `<button type="button" class="debt-card${i.done ? ' is-done' : ''}" data-open-debt="${d.id}">
        <div class="debt-card__top"><span class="debt-card__kind">${esc(DEBT_KINDS[d.kind] || 'Outro')}</span><span class="tag-pill tag-pill--${st.key}">${st.label}</span></div>
        <h4 class="debt-card__name">${esc(d.name)}</h4>
        <div class="debt-card__to">Para: ${esc(d.creditor)}</div>
        <div class="debt-card__bar"><span style="width:${pct}%"></span></div>
        <div class="debt-card__row"><span>${i.paidN} de ${i.total} parcelas pagas</span><strong>${i.done ? 'R$ 0,00' : fmtBRL(i.remaining)}</strong></div>
        <div class="debt-card__next">${i.next ? `Próxima: ${fmtBRL(i.next.value)} em ${parseDateSafe(i.next.due).toLocaleDateString('pt-BR')}` : 'Todas as parcelas pagas'}</div>
      </button>`;
    }).join('');
    const empty = document.getElementById('debtsEmptyState');
    empty.style.display = list.length ? 'none' : 'flex';
    document.getElementById('debtsEmptyText').textContent = 'Nenhuma dívida por aqui. Clique em "Nova Dívida" para cadastrar.';
  }

  /* ---------------------------------------------------------------------
     INVESTIMENTOS — pastas (como no Nubank): total → pasta → tipo → aplicações
     Cada aplicação tem ficha (rendimento, risco, vencimento...), plano de aporte
     (manual ou débito automático) e histórico de aportes.
     Não mexe no saldo em conta; só entra no Patrimônio Bruto.
     --------------------------------------------------------------------- */

  /* ---------------------------------------------------------------------
     MATEMÁTICA DE INVESTIMENTOS (funções puras — testadas em tests/regressao.js)
     Rendimento ESTIMADO: juros compostos pela taxa anual informada (base 365 dias).
     --------------------------------------------------------------------- */
  const Calc = (function () {
    const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
    const DAY = 86400000;
    const dayDiff = (aISO, bISO) => Math.round((Date.UTC(+bISO.slice(0, 4), +bISO.slice(5, 7) - 1, +bISO.slice(8, 10)) - Date.UTC(+aISO.slice(0, 4), +aISO.slice(5, 7) - 1, +aISO.slice(8, 10))) / DAY);
    // taxa anual em decimal (12 → 0.12); sem taxa → 0
    function annualRate(x) {
      const pct = x.ratePct != null ? x.ratePct : (x.category === 'renda_variavel' || x.category === 'acoes' ? x.yield : null);
      return pct > 0 ? pct / 100 : 0;
    }
    // fluxos de dinheiro: entrada inicial (= valor − aportes) na data da aplicação, e cada aporte
    function flows(x) {
      const deps = (x.deposits || []).map(d => ({ date: d.date, v: d.value }));
      const init = Math.max(0, (x.value || 0) - deps.reduce((s, d) => s + d.v, 0));
      return [{ date: x.date, v: init }].concat(deps);
    }
    // valor acumulado (aplicado + rendimento) na data D
    function valueAt(x, asOf) {
      const r = annualRate(x);
      return flows(x).reduce((s, f) => {
        if (f.date > asOf) return s;
        return s + f.v * Math.pow(1 + r, dayDiff(f.date, asOf) / 365);
      }, 0);
    }
    const earnings = (x, asOf) => r2(valueAt(x, asOf) - flows(x).filter(f => f.date <= asOf).reduce((s, f) => s + f.v, 0));
    const monthlyRate = (annual) => Math.pow(1 + annual, 1 / 12) - 1;
    // projeção mês a mês: V[k+1] = V[k]*(1+i) + aporte ; devolve [V0..Vn]
    function project(v0, annual, aporte, months) {
      const i = monthlyRate(annual), out = [v0];
      let v = v0;
      for (let k = 0; k < months; k++) { v = v * (1 + i) + aporte; out.push(v); }
      return out;
    }
    function monthsToMaturity(x, today) {
      if (!x.maturity) return null;
      const d = dayDiff(today, x.maturity);
      return d <= 0 ? 0 : Math.ceil(d / 30.4375);
    }
    return { r2, dayDiff, annualRate, flows, valueAt, earnings, monthlyRate, project, monthsToMaturity };
  })();
  window.AegisCalc = Calc;

  const INVEST_CATS = {
    renda_fixa: { label: 'Renda fixa', icon: 'landmark', types: ['Tesouro Direto', 'LCI', 'LCA', 'CDB', 'Caixinhas'] },
    renda_variavel: { label: 'Renda variável', icon: 'trending-up', types: ['Fundos imobiliários', 'ETFs', 'Fundos de investimento', 'Outros'] },
    reserva: { label: 'Reserva de emergência', icon: 'shield', types: ['Reserva de emergência'] },
    acoes: { label: 'Ações', icon: 'bar-chart-3', types: ['Ações'] }
  };
  const TYPE_ICONS = {
    'Tesouro Direto': 'landmark', 'LCI': 'building', 'LCA': 'file-text', 'CDB': 'banknote', 'Caixinhas': 'piggy-bank',
    'Fundos imobiliários': 'building', 'ETFs': 'pie-chart', 'Fundos de investimento': 'coins', 'Outros': 'coins',
    'Reserva de emergência': 'shield', 'Ações': 'bar-chart-3'
  };
  const LBL = {
    indexer: { pos: 'Pós-fixado', pre: 'Pré-fixado', ipca: 'IPCA + inflação' },
    risk: { baixo: 'Baixo', moderado: 'Moderado', alto: 'Alto' },
    guarantee: { tesouro: 'Tesouro Nacional', fgc: 'FGC', nenhuma: 'Sem garantia' },
    payout: { semestral: 'Semestrais', vencimento: 'No vencimento' },
    liquidity: { diaria: 'Diária', vencimento: 'No vencimento' },
    mode: { manual: 'Manual', auto: 'Débito automático' }
  };
  const isVariable = (cat) => cat === 'renda_variavel' || cat === 'acoes';
  let investPath = { cat: null, type: null };
  let editingInvestId = null;
  let viewingInvestId = null;
  let investConfirming = false;
  let aporteInvestId = null;
  const investForm = document.getElementById('formInvest');
  const aporteForm = document.getElementById('formAporte');

  const investTotalAll = () => roundMoney(state.investments.reduce((s, x) => s + (x.value || 0), 0));
  const investSum = (cat, type) => roundMoney(state.investments
    .filter(x => (!cat || x.category === cat) && (!type || x.type === type))
    .reduce((s, x) => s + (x.value || 0), 0));
  const investCount = (cat, type) => state.investments.filter(x => (!cat || x.category === cat) && (!type || x.type === type)).length;
  const rateText = (x) => x.rate || (x.yield ? `${String(x.yield).replace('.', ',')}% a.a.` : '—');
  const dateBR = (iso) => parseDateSafe(iso).toLocaleDateString('pt-BR');

  function effectiveType() {
    if (!investPath.cat) return null;
    const c = INVEST_CATS[investPath.cat];
    return investPath.type || (c.types.length === 1 ? c.types[0] : null);
  }

  function renderInvest() {
    const cat = investPath.cat;
    const type = effectiveType();
    const total = investTotalAll();

    const crumbs = document.getElementById('investCrumbs');
    if (!cat) crumbs.innerHTML = '';
    else {
      const c = INVEST_CATS[cat];
      let h = `<button type="button" class="crumb" data-invest-nav="root">Investimentos</button><span class="crumb-sep">›</span>`;
      if (c.types.length > 1 && type) h += `<button type="button" class="crumb" data-invest-nav="cat">${esc(c.label)}</button><span class="crumb-sep">›</span><span class="crumb crumb--now">${esc(type)}</span>`;
      else h += `<span class="crumb crumb--now">${esc(c.label)}</span>`;
      crumbs.innerHTML = h;
    }

    const scopeLabel = !cat ? 'Total investido' : (type && INVEST_CATS[cat].types.length > 1 ? type : INVEST_CATS[cat].label);
    const scopeValue = !cat ? total : investSum(cat, type);
    document.getElementById('investTotalLabel').textContent = scopeLabel;
    setKpi('investTotal', scopeValue, fmtBRL);
    const n = investCount(cat, type);
    document.getElementById('investTotalSub').textContent = n ? `${n} aplicaç${n === 1 ? 'ão' : 'ões'}` : 'Sem aplicações';

    const folders = document.getElementById('investFolders');
    const itemsPanel = document.getElementById('investItemsPanel');
    const emptyEl = document.getElementById('investEmpty');
    let showFolders = false, showItems = false;
    if (!cat) {
      showFolders = true;
      folders.innerHTML = Object.entries(INVEST_CATS).map(([k, c]) => folderCard('cat', k, c.label, c.icon, investSum(k), investCount(k), total)).join('');
    } else if (!type) {
      showFolders = true;
      const c = INVEST_CATS[cat], catTotal = investSum(cat);
      folders.innerHTML = c.types.map(t => folderCard('type', t, t, TYPE_ICONS[t] || 'coins', investSum(cat, t), investCount(cat, t), catTotal)).join('');
    } else {
      const items = state.investments.filter(x => x.category === cat && x.type === type).sort((a, b) => b.value - a.value);
      document.getElementById('investTableBody').innerHTML = items.map(x => `<tr>
        <td><button type="button" class="cell-link" data-open-invest="${x.id}">${esc(x.name)}</button></td>
        <td>${esc(x.institution || '—')}</td>
        <td>${esc(rateText(x))}</td>
        <td>${x.maturity ? dateBR(x.maturity) : '—'}</td>
        <td class="value-cell is-pos">${fmtBRL(x.value)}</td>
      </tr>`).join('');
      showItems = items.length > 0;
    }
    folders.hidden = !showFolders;
    itemsPanel.hidden = !showItems;
    emptyEl.style.display = (!cat && !state.investments.length) || (cat && type && !showItems) ? 'flex' : 'none';
    document.getElementById('investEmptyText').textContent = !cat
      ? 'Nenhuma aplicação ainda. Clique em "Nova Transação" para registrar o primeiro investimento.'
      : 'Nada guardado nesta pasta ainda. Use "Nova Transação" para registrar.';
    renderInvestCharts();
    const earnAll = roundMoney(itemsInScope().reduce((s, x) => s + Calc.earnings(x, todayISO()), 0));
    if (earnAll > 0) {
      const base = scopeValue - earnAll;
      document.getElementById('investTotalSub').textContent += ` · rendimento estimado ${fmtBRL(earnAll)}${base > 0 ? ` (+${(earnAll / base * 100).toFixed(1).replace('.', ',')}%)` : ''}`;
    }
  }


  /* ---------- gráficos de investimentos ---------- */
  const INV_COLORS = ['#c49d78', '#6b7a99', '#8e9da3', '#d4776a', '#7dbf92', '#e0c3a3', '#9d8cc4', '#5f9ea0'];
  const horizonMonths = (val, items) => {
    if (val !== 'venc') return parseInt(val, 10);
    const today = todayISO();
    const ms = items.map(x => Calc.monthsToMaturity(x, today)).filter(m => m != null);
    return ms.length ? Math.max(1, Math.max(...ms)) : 72;
  };
  function itemsInScope() {
    const cat = investPath.cat, type = effectiveType();
    return state.investments.filter(x => (!cat || x.category === cat) && (!type || x.type === type));
  }
  // grupos do gráfico: raiz → pastas; pasta → tipos; tipo → aplicações
  function investGroups(items) {
    const cat = investPath.cat, type = effectiveType();
    const map = new Map();
    items.forEach(x => {
      const key = !cat ? INVEST_CATS[x.category].label : (!type ? x.type : x.name);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(x);
    });
    return [...map.entries()].map(([label, list]) => {
      const applied = roundMoney(list.reduce((s, x) => s + (x.value || 0), 0));
      const earn = roundMoney(list.reduce((s, x) => s + Calc.earnings(x, todayISO()), 0));
      return { label, items: list, applied, earn };
    });
  }
  // série histórica (mensal) + projeção para um conjunto de aplicações
  function evoSeries(items, months) {
    const today = todayISO();
    const first = items.reduce((m, x) => (!m || x.date < m ? x.date : m), null) || today;
    let start = first.slice(0, 7);
    const tk = today.slice(0, 7);
    const back = (k, n) => { for (let i = 0; i < n; i++) k = prevMonthKey(k); return k; };
    if (start < back(tk, 36)) start = back(tk, 36);
    const labels = [], hist = [], proj = [];
    for (let k = start; k <= tk; k = nextMonthKey(k)) {
      const end = k === tk ? today : `${k}-${pad2(dayInMonth(k, 31))}`;
      labels.push(k); hist.push(Calc.r2(items.reduce((s, x) => s + Calc.valueAt(x, end), 0))); proj.push(null);
    }
    // projeção: soma das projeções individuais (cada uma com sua taxa e aporte)
    const per = items.map(x => Calc.project(Calc.valueAt(x, today), Calc.annualRate(x), x.plan && x.plan.on ? (x.plan.value || 0) : 0, months));
    proj[proj.length - 1] = hist[hist.length - 1];
    let k = tk;
    for (let i = 1; i <= months; i++) {
      k = nextMonthKey(k);
      labels.push(k); hist.push(null); proj.push(Calc.r2(per.reduce((s, a) => s + a[i], 0)));
    }
    return { labels, hist, proj, final: proj[proj.length - 1] };
  }
  const moneyTick = (v) => fmtBRL(v).replace('R$', 'R$ ');
  const tipStyle = { backgroundColor: '#1e2130', borderColor: 'rgba(196,157,120,0.3)', borderWidth: 1 };
  function evoConfig(ev) {
    return {
      type: 'line',
      data: { labels: ev.labels, datasets: [
        { label: 'Histórico', data: ev.hist, borderColor: '#c49d78', backgroundColor: 'rgba(196,157,120,0.12)', fill: true, tension: 0.25, pointRadius: 0, spanGaps: false },
        { label: 'Projeção', data: ev.proj, borderColor: '#7dbf92', borderDash: [6, 4], tension: 0.25, pointRadius: 0, spanGaps: false }
      ] },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } }, tooltip: Object.assign({ callbacks: { label: (c) => c.parsed.y == null ? null : `${c.dataset.label}: ${fmtBRL(c.parsed.y)}` } }, tipStyle) },
        scales: { x: { ticks: { maxTicksLimit: 8, maxRotation: 0 }, grid: { display: false } }, y: { ticks: { callback: moneyTick } } } }
    };
  }

  function renderInvestCharts() {
    const box = document.getElementById('investCharts');
    const items = itemsInScope();
    box.hidden = !items.length || !window.Chart;
    if (box.hidden) return;
    const groups = investGroups(items);
    const cat = investPath.cat, type = effectiveType();
    document.getElementById('investPieTag').textContent = !cat ? 'por pasta' : (!type ? 'por tipo' : 'por aplicação');
    upsertChart('chartInvestPie', {
      type: 'doughnut',
      data: { labels: groups.map(g => g.label), datasets: [{ data: groups.map(g => g.applied), backgroundColor: groups.map((_, i) => INV_COLORS[i % INV_COLORS.length]), borderColor: '#1e2130', borderWidth: 2 }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: '58%', animation: { animateRotate: true, animateScale: true, duration: 900 },
        plugins: { legend: { display: false }, tooltip: Object.assign({ callbacks: { label: (c) => `${c.label}: ${fmtBRL(c.parsed)}` } }, tipStyle) } }
    });
    upsertChart('chartInvestYield', {
      type: 'bar',
      data: { labels: groups.map(g => g.label), datasets: [
        { label: 'Aplicado', data: groups.map(g => g.applied), backgroundColor: '#6b7a99', stack: 's' },
        { label: 'Rendimento estimado', data: groups.map(g => Math.max(0, g.earn)), backgroundColor: '#7dbf92', stack: 's' }
      ] },
      options: { responsive: true, maintainAspectRatio: false, animation: { duration: 800 },
        plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } }, tooltip: Object.assign({ callbacks: { label: (c) => `${c.dataset.label}: ${fmtBRL(c.parsed.y)}` } }, tipStyle) },
        scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, ticks: { callback: moneyTick } } } }
    });
    document.getElementById('investYieldList').innerHTML = groups.map((g, i) => {
      const pct = g.applied > 0 ? (g.earn / (g.applied - g.earn || g.applied)) * 100 : 0;
      return `<li><span><span class="dot" style="background:${INV_COLORS[i % INV_COLORS.length]}"></span>${esc(g.label)}</span><span class="is-pos">+ ${fmtBRL(g.earn)} (${pct.toFixed(1).replace('.', ',')}%)</span></li>`;
    }).join('');
    const months = horizonMonths(document.getElementById('investHorizon').value, items);
    const ev = evoSeries(items, months);
    upsertChart('chartInvestEvo', evoConfig(ev));
    const hasRate = items.some(x => Calc.annualRate(x) > 0);
    document.getElementById('investEvoNote').textContent = (hasRate ? '' : 'Informe a "Taxa estimada (% ao ano)" nas aplicações para ver o rendimento. ') +
      `Em ${months} meses: ${fmtBRL(ev.final)} (estimativa pela taxa informada, sem imposto nem inflação).`;
  }
  document.getElementById('investHorizon').addEventListener('change', () => renderInvestCharts());

  function renderFichaSim(x) {
    if (!window.Chart) return;
    const months = horizonMonths(document.getElementById('fichaHorizon').value, [x]);
    const ev = evoSeries([x], months);
    upsertChart('chartInvestFicha', evoConfig(ev));
    const today = todayISO();
    const aporte = x.plan && x.plan.on ? (x.plan.value || 0) : 0;
    const start = Calc.valueAt(x, today);
    const aportado = roundMoney(aporte * months);
    const fin = ev.final;
    const rows = [
      ['Valor hoje (c/ rendimento)', fmtBRL(start)],
      ['Aportes no período', fmtBRL(aportado)],
      [`Valor em ${months} meses`, fmtBRL(fin)],
      ['Rendimento no período', fmtBRL(fin - start - aportado)]
    ];
    document.getElementById('fichaSim').innerHTML = rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
  }
  document.getElementById('fichaHorizon').addEventListener('change', () => {
    const x = state.investments.find(i => i.id === viewingInvestId); if (x) renderFichaSim(x);
  });

  function folderCard(level, key, label, icon, value, count, base) {
    const pct = base > 0 ? Math.round((value / base) * 100) : 0;
    return `<button type="button" class="folder-card" data-open-folder="${esc(key)}" data-folder-level="${level}">
      <i data-lucide="${icon}" class="folder-card__icon"></i>
      <span class="folder-card__name">${esc(label)}</span>
      <span class="folder-card__value">${fmtBRL(value)}</span>
      <span class="folder-card__bar"><span style="width:${pct}%"></span></span>
      <span class="folder-card__meta">${count} aplicaç${count === 1 ? 'ão' : 'ões'} · ${pct}%</span>
    </button>`;
  }

  /* ---------- formulário (campos mudam conforme a pasta) ---------- */
  function groupsFor(cat) {
    return { fixed: cat === 'renda_fixa' || cat === 'reserva', rf: cat === 'renda_fixa', reserva: cat === 'reserva', variable: isVariable(cat) };
  }
  function syncInvestForm() {
    const f = investForm.elements;
    const g = groupsFor(f.category.value);
    investForm.querySelectorAll('[data-group]').forEach(box => {
      const on = box.dataset.group === 'plan' ? f.aportes.value === 'sim' : !!g[box.dataset.group];
      box.hidden = !on;
      box.querySelectorAll('input,select').forEach(el => { el.disabled = !on; });
    });
  }
  function applyGuaranteeDefault() {
    if (editingInvestId) return;
    const f = investForm.elements;
    f.guarantee.value = f.type.value === 'Tesouro Direto' ? 'tesouro' : f.type.value === 'Caixinhas' ? 'nenhuma' : 'fgc';
  }
  function fillInvestTypes(cat, selected) {
    const sel = investForm.elements.type;
    const types = (INVEST_CATS[cat] || INVEST_CATS.renda_fixa).types;
    sel.innerHTML = types.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('');
    sel.value = types.includes(selected) ? selected : types[0];
  }

  investForm.elements.category.innerHTML = Object.entries(INVEST_CATS).map(([k, c]) => `<option value="${k}">${esc(c.label)}</option>`).join('');
  investForm.elements.category.addEventListener('change', () => {
    fillInvestTypes(investForm.elements.category.value); syncInvestForm(); applyGuaranteeDefault();
  });
  investForm.elements.type.addEventListener('change', applyGuaranteeDefault);
  investForm.elements.aportes.addEventListener('change', syncInvestForm);

  function openInvestModal(item) {
    editingInvestId = item ? item.id : null;
    investForm.reset();
    const f = investForm.elements;
    document.getElementById('investModalTitle').textContent = item ? 'Editar aplicação' : 'Nova Transação';
    document.getElementById('investSubmitLabel').textContent = item ? 'Salvar alterações' : 'Salvar';
    const cat = item ? item.category : (investPath.cat || 'renda_fixa');
    f.category.value = cat;
    fillInvestTypes(cat, item ? item.type : investPath.type);
    if (item) {
      ['name', 'institution', 'date', 'value', 'rate', 'ratePct', 'indexer', 'maturity', 'guarantee', 'payout', 'minValue', 'liquidity', 'qty', 'price', 'avg', 'yield', 'segment', 'risk']
        .forEach(k => { if (item[k] != null && f[k]) f[k].value = item[k]; });
      f.aportes.value = item.plan && item.plan.on ? 'sim' : 'nao';
      if (item.plan && item.plan.on) { f.planValue.value = item.plan.value; f.planMode.value = item.plan.mode; }
    } else {
      f.date.value = todayISO();
      applyGuaranteeDefault();
    }
    syncInvestForm();
    openModal('modalInvest');
  }

  document.getElementById('btnNewInvest').addEventListener('click', () => openInvestModal());

  investForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const num = (k) => { const v = parseFloat(fd.get(k)); return isFinite(v) ? v : null; };
    const category = INVEST_CATS[fd.get('category')] ? fd.get('category') : 'renda_fixa';
    const type = INVEST_CATS[category].types.includes(fd.get('type')) ? fd.get('type') : INVEST_CATS[category].types[0];
    const g = groupsFor(category);
    const data = {
      category, type, name: fd.get('name').trim(), institution: (fd.get('institution') || '').trim(),
      date: fd.get('date') || todayISO(), risk: fd.get('risk') || 'baixo'
    };
    if (g.fixed) { data.value = num('value'); data.rate = (fd.get('rate') || '').trim(); data.ratePct = num('ratePct'); }
    if (g.rf) Object.assign(data, { indexer: fd.get('indexer'), maturity: fd.get('maturity') || '', guarantee: fd.get('guarantee'), payout: fd.get('payout'), minValue: num('minValue') });
    if (g.reserva) data.liquidity = fd.get('liquidity');
    if (g.variable) {
      Object.assign(data, { qty: num('qty'), price: num('price'), avg: num('avg'), yield: num('yield'), segment: (fd.get('segment') || '').trim() });
      data.value = roundMoney((data.qty || 0) * (data.price || 0));
    }
    data.plan = fd.get('aportes') === 'sim'
      ? { on: true, value: num('planValue') || 0, mode: fd.get('planMode') === 'auto' ? 'auto' : 'manual' }
      : { on: false };
    if (!(data.value > 0)) { showToast('Informe um valor maior que zero.', 'error'); return; }
    const editing = !!editingInvestId;
    const item = editing ? state.investments.find(x => x.id === editingInvestId) : null;
    if (editing && item) Object.assign(item, data);
    else state.investments.push(Object.assign({ id: uid(), initial: data.value, deposits: [] }, data));
    persistState();
    editingInvestId = null;
    e.target.reset();
    closeModal('modalInvest');
    showToast(editing ? 'Aplicação atualizada.' : 'Aplicação registrada.', 'success');
    renderAll();
  });

  /* ---------- ficha da aplicação ---------- */
  function openInvestView(id) {
    viewingInvestId = id; investConfirming = false;
    renderInvestView();
    openModal('modalInvestView');
  }

  function investDetailRows(x) {
    const rows = [];
    const add = (k, v) => { if (v != null && v !== '' && v !== '—') rows.push([k, v]); };
    const deposited = roundMoney((x.deposits || []).reduce((s, d) => s + d.value, 0));
    add('Valor atual', fmtBRL(x.value));
    add('Valor de entrada', fmtBRL(x.initial != null ? x.initial : x.value));
    add('Total aportado', fmtBRL(deposited));
    if (Calc.annualRate(x) > 0) add('Rendimento estimado até hoje', fmtBRL(Calc.earnings(x, todayISO())));
    add('Data da aplicação', x.date ? dateBR(x.date) : '');
    if (x.ratePct != null) add('Taxa estimada', `${String(x.ratePct).replace('.', ',')}% ao ano`);
    add('Rendimento', x.rate || (x.yield ? `${String(x.yield).replace('.', ',')}% a.a. em dividendos` : ''));
    if (x.indexer) add('Indexador', LBL.indexer[x.indexer]);
    if (x.maturity) { const d = daysUntil(x.maturity); add('Vencimento', `${dateBR(x.maturity)} · ${d < 0 ? 'vencido' : d === 0 ? 'hoje' : `em ${d}d`}`); }
    if (x.guarantee) add('Garantia', LBL.guarantee[x.guarantee]);
    if (x.payout && x.category === 'renda_fixa') add('Pagamento de juros', LBL.payout[x.payout]);
    if (x.minValue) add('Valor mínimo', fmtBRL(x.minValue));
    if (x.liquidity) add('Liquidez', LBL.liquidity[x.liquidity]);
    if (x.qty) add('Quantidade', String(x.qty).replace('.', ','));
    if (x.price) add('Cotação atual', fmtBRL(x.price));
    if (x.avg) add('Preço médio', fmtBRL(x.avg));
    add('Segmento', x.segment);
    add('Risco', LBL.risk[x.risk]);
    add('Aporte mensal', x.plan && x.plan.on ? `${fmtBRL(x.plan.value)} · ${LBL.mode[x.plan.mode]}` : 'Sem aportes');
    return rows;
  }

  function renderInvestView() {
    const x = state.investments.find(i => i.id === viewingInvestId);
    if (!x) { closeModal('modalInvestView'); return; }
    document.getElementById('investViewTitle').textContent = x.name;
    document.getElementById('investViewSub').textContent =
      `${INVEST_CATS[x.category] ? INVEST_CATS[x.category].label : ''} › ${x.type}${x.institution ? ' · ' + x.institution : ''}`;
    document.getElementById('investDetails').innerHTML = investDetailRows(x)
      .map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
    const deps = (x.deposits || []).slice().sort((a, b) => a.date < b.date ? 1 : -1);
    document.getElementById('investDeposits').innerHTML =
      (deps.length ? deps.map(d => `<div class="dep-row">
          <span>${dateBR(d.date)}</span><span class="dep-val">+ ${fmtBRL(d.value)}</span>
          <span class="dep-tag">${d.auto ? 'débito automático' : 'manual'}</span>
          <button type="button" class="dep-remove" data-del-deposit="${d.id}">Remover</button></div>`).join('')
        : '<div class="dep-empty">Nenhum aporte registrado ainda.</div>')
      + `<div class="dep-row"><span>${x.date ? dateBR(x.date) : ''}</span><span>Entrada inicial</span><span class="dep-tag">${fmtBRL(x.initial != null ? x.initial : x.value)}</span><span></span></div>`;
    renderFichaSim(x);
    const box = document.getElementById('investViewActions');
    if (investConfirming) {
      box.innerHTML = `<p class="actions-confirm">Excluir "${esc(x.name)}" e o histórico de aportes?</p>
        <button type="button" class="btn btn--block btn--ghost btn--danger" data-invest-action="confirm">Sim, excluir</button>
        <button type="button" class="btn btn--block btn--ghost" data-invest-action="cancel">Cancelar</button>`;
    } else {
      box.innerHTML = `<button type="button" class="btn btn--block btn--primary" data-invest-action="aporte">Aporte</button>
        <button type="button" class="btn btn--block btn--ghost" data-invest-action="edit">Editar</button>
        <button type="button" class="btn btn--block btn--ghost btn--danger" data-invest-action="delete">Excluir</button>`;
    }
  }

  document.getElementById('modalInvestView').addEventListener('click', (e) => {
    if (e.target.id === 'modalInvestView' || e.target.closest('[data-close-modal]')) { viewingInvestId = null; investConfirming = false; }
  });

  function deleteInvest(id) {
    state.investments = state.investments.filter(x => x.id !== id);
    viewingInvestId = null; investConfirming = false;
    persistState();
    closeModal('modalInvestView');
    renderAll();
    showToast('Aplicação removida.', 'info');
  }

  /* ---------- aporte ---------- */
  function openAporte(x) {
    aporteInvestId = x.id;
    aporteForm.reset();
    const f = aporteForm.elements;
    const auto = !!(x.plan && x.plan.on && x.plan.mode === 'auto');
    document.getElementById('aporteSub').textContent = `${x.name} · valor atual ${fmtBRL(x.value)}`;
    document.getElementById('aporteAutoWrap').hidden = !auto;
    f.confirm.disabled = !auto;
    document.getElementById('aporteAutoText').textContent = auto ? `Confirmo que o débito automático de ${fmtBRL(x.plan.value)} foi feito` : '';
    document.getElementById('aporteValueWrap').hidden = auto;
    f.value.disabled = auto;
    if (!auto && x.plan && x.plan.on) f.value.value = x.plan.value;
    const variable = isVariable(x.category);
    document.getElementById('aporteQtyWrap').hidden = !variable;
    f.qty.disabled = !variable;
    f.date.value = todayISO();
    openModal('modalAporte');
  }

  aporteForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const x = state.investments.find(i => i.id === aporteInvestId);
    if (!x) return;
    const fd = new FormData(e.target);
    const auto = !!(x.plan && x.plan.on && x.plan.mode === 'auto');
    const value = auto ? x.plan.value : (parseFloat(fd.get('value')) || 0);
    if (!(value > 0)) { showToast('Informe um valor maior que zero.', 'error'); return; }
    const qty = parseFloat(fd.get('qty')) || 0;
    x.deposits = x.deposits || [];
    x.deposits.push({ id: uid(), date: fd.get('date') || todayISO(), value, auto, qty: qty || undefined });
    x.value = roundMoney(x.value + value);
    if (qty) x.qty = (x.qty || 0) + qty;
    persistState();
    closeModal('modalAporte');
    showToast('Aporte registrado.', 'success');
    renderAll();
    openInvestView(x.id);
  });

  function removeDeposit(depId) {
    const x = state.investments.find(i => i.id === viewingInvestId);
    const d = x && (x.deposits || []).find(k => k.id === depId);
    if (!d) return;
    x.deposits = x.deposits.filter(k => k.id !== depId);
    x.value = roundMoney(Math.max(0, x.value - d.value));
    if (d.qty) x.qty = Math.max(0, (x.qty || 0) - d.qty);
    persistState();
    renderInvestView();
    renderAll();
    showToast('Aporte removido.', 'info');
  }

  document.addEventListener('click', (e) => {
    const f = e.target.closest('[data-open-folder]');
    if (f) {
      if (f.dataset.folderLevel === 'cat') investPath = { cat: f.dataset.openFolder, type: null };
      else investPath = { cat: investPath.cat, type: f.dataset.openFolder };
      renderInvest(); playTick(500); return;
    }
    const nav = e.target.closest('[data-invest-nav]');
    if (nav) {
      investPath = nav.dataset.investNav === 'root' ? { cat: null, type: null } : { cat: investPath.cat, type: null };
      renderInvest(); playTick(500); return;
    }
    const it = e.target.closest('[data-open-invest]');
    if (it) { openInvestView(it.dataset.openInvest); return; }
    const del = e.target.closest('[data-del-deposit]');
    if (del) { removeDeposit(del.dataset.delDeposit); return; }
    const act = e.target.closest('[data-invest-action]');
    if (!act) return;
    const x = state.investments.find(i => i.id === viewingInvestId);
    if (!x) return;
    const a = act.dataset.investAction;
    if (a === 'aporte') { closeModal('modalInvestView'); openAporte(x); }
    else if (a === 'edit') { closeModal('modalInvestView'); openInvestModal(x); }
    else if (a === 'delete') { investConfirming = true; renderInvestView(); }
    else if (a === 'cancel') { investConfirming = false; renderInvestView(); }
    else if (a === 'confirm') deleteInvest(x.id);
  });

  /* ---------------------------------------------------------------------
     RESET
     --------------------------------------------------------------------- */
  function resetAllData() {
    if (!confirm('Tem certeza que deseja apagar todos os dados salvos? Esta ação não pode ser desfeita.')) return;
    state = defaultState();
    localStorage.removeItem(STORAGE_KEY);
    Object.keys(prevValues).forEach(k => delete prevValues[k]);
    renderAll();
    showToast('Todos os dados foram apagados.', 'info');
  }
  document.getElementById('btnReset2').addEventListener('click', resetAllData);

  /* ---------------------------------------------------------------------
     EXPORT SUMMARY
     --------------------------------------------------------------------- */
  document.getElementById('btnExport').addEventListener('click', () => {
    const metrics = computeMetrics();
    const lines = [
      'AEGIS WEALTH CONTROL TOWER — RESUMO FINANCEIRO',
      `Gerado em: ${new Date().toLocaleString('pt-BR')}`,
      '',
      `Saldo em Conta: ${fmtBRL(metrics.balance)}`,
      `Patrimônio Bruto Total: ${fmtBRL(metrics.gross)}`,
      `Receita do Mês: ${fmtBRL(metrics.income)}`,
      `Despesas do Mês: ${fmtBRL(metrics.expenses)}`,
      '',
      `Total de Transações: ${state.transactions.length}`,
      `Metas Cadastradas: ${state.goals.length}`
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `aegis-resumo-financeiro-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
    showToast('Resumo financeiro exportado.', 'success');
  });

  /* ---------------------------------------------------------------------
     EMERGENCY / CONTINGENCY MODE
     --------------------------------------------------------------------- */
  function setEmergencyMode(on) {
    settings.emergencyMode = on;
    document.body.classList.toggle('emergency-mode', on);
    document.getElementById('settingsEmergencyToggle').setAttribute('aria-checked', String(on));
    persistSettings();
    if (on) {
      showToast('Modo Contingência ativado — plano emergencial em vigor.', 'error');
    } else {
      showToast('Modo Contingência desativado.', 'info');
    }
  }

  document.getElementById('settingsEmergencyToggle').addEventListener('click', () => setEmergencyMode(!settings.emergencyMode));
  if (settings.emergencyMode) setEmergencyMode(true);

  /* ---------------------------------------------------------------------
     SOUND TOGGLE
     --------------------------------------------------------------------- */
  function setSound(on) {
    settings.soundOn = on;
    document.getElementById('settingsSoundToggle').setAttribute('aria-checked', String(on));
    persistSettings();
  }
  document.getElementById('settingsSoundToggle').addEventListener('click', () => setSound(!settings.soundOn));
  setSound(settings.soundOn);

  /* ---------------------------------------------------------------------
     RENDER ALL
     --------------------------------------------------------------------- */
  const viewRenderers = {
    overview: renderOverview,
    transactions: renderTransactions,
    goals: renderGoals,
    invest: renderInvest
  };

  function renderView(v) {
    dirtyViews.delete(v);
    if (viewRenderers[v]) viewRenderers[v]();
  }

  // Renderiza só a aba visível; as demais são marcadas e renderizam ao abrir

  /* ---------------------------------------------------------------------
     LEMBRETES DE VENCIMENTO (véspera e dia) — texto simples, sem a palavra "dívida"
     --------------------------------------------------------------------- */
  // pura: devolve os lembretes devidos hoje (parcelas abertas que vencem amanhã ou hoje)
  function dueReminders(debts, today) {
    const out = [];
    debts.forEach(d => (d.parcels || []).forEach((p, i) => {
      if (p.paid) return;
      const diff = Calc.dayDiff(today, p.due);
      if (diff !== 0 && diff !== 1) return;
      out.push({
        key: `${d.id}|${i}|${p.due}|${diff}`,
        title: `Lembrete: pagar ${d.name}`,
        body: `${diff === 1 ? 'Vence amanhã' : 'Vence hoje'} · ${fmtBRL(p.value)}`
      });
    }));
    return out;
  }
  window.AegisReminders = { dueReminders };

  function notifStatusText() {
    if (!('Notification' in window)) return 'Este aparelho/navegador não oferece avisos do sistema. Os lembretes aparecem dentro do app.';
    if (Notification.permission === 'granted') return 'Avisos do aparelho permitidos. Eles chegam quando o app está aberto ou instalado.';
    if (Notification.permission === 'denied') return 'Avisos bloqueados nas configurações do navegador. Os lembretes aparecem dentro do app.';
    return 'Ainda sem permissão para avisos do aparelho. Os lembretes aparecem dentro do app.';
  }
  function syncRemindersUi() {
    document.getElementById('settingsRemindersToggle').setAttribute('aria-checked', String(settings.remindersOn));
    document.getElementById('notifStatus').textContent = notifStatusText();
  }
  function pushSystemNotification(r) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const opts = { body: r.body, tag: r.key, icon: 'icons/icon-192.png' };
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.ready) {
        navigator.serviceWorker.ready.then(reg => reg.showNotification(r.title, opts)).catch(() => new Notification(r.title, opts));
      } else new Notification(r.title, opts);
    } catch (e) { /* alguns navegadores móveis só aceitam via service worker */ }
  }
  function checkReminders() {
    if (!settings.remindersOn) return [];
    const fresh = dueReminders(state.debts, todayISO()).filter(r => !settings.notified.includes(r.key));
    if (!fresh.length) return [];
    fresh.forEach(r => {
      showToast(`${r.title} — ${r.body}`, 'info');
      pushSystemNotification(r);
      settings.notified.push(r.key);
    });
    settings.notified = settings.notified.slice(-80);
    persistSettings();
    return fresh;
  }
  window.AegisReminders.check = checkReminders;
  document.getElementById('settingsRemindersToggle').addEventListener('click', () => {
    settings.remindersOn = !settings.remindersOn; persistSettings(); syncRemindersUi();
    if (settings.remindersOn) checkReminders();
  });
  document.getElementById('btnNotifPermission').addEventListener('click', () => {
    if (!('Notification' in window)) { syncRemindersUi(); return; }
    Notification.requestPermission().then(() => { syncRemindersUi(); checkReminders(); });
  });
  setInterval(checkReminders, 30 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkReminders(); });

  function renderAll() {
    materializeSeries(txViewKey());
    Object.keys(viewRenderers).forEach(v => dirtyViews.add(v));
    renderView(activeView);
  }

  /* ---------------------------------------------------------------------
     INIT
     --------------------------------------------------------------------- */
  refreshIcons();
  applyTxTab(txTab, txSub);
  renderAll();
  syncRemindersUi();
  setTimeout(checkReminders, 600);

})();
