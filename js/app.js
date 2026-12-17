import { DEFAULT_YEAR } from './config.js';
import { signIn, signOut, getCurrentSessionAndProfile } from './auth.js';
import {
  getAree,
  getConsulenti,
  getGiorniMese,
  getTurniMese,
  getTurniScoperti
} from './data-api.js';
import { renderCalendar, initRecurrenceModal } from './calendar.js';
import { initSubstitutionModal, openSubstitutionModal } from './substitutions.js';
import { initAdminControls, renderAdminDays, renderAdminConsulenti } from './admin.js';
import { escapeHtml } from './supabase-client.js';

const now = new Date();
const state = {
  profilo: null,
  aree: [],
  consulenti: [],
  anno: now.getFullYear() >= DEFAULT_YEAR ? now.getFullYear() : DEFAULT_YEAR,
  mese: now.getFullYear() >= DEFAULT_YEAR ? now.getMonth() + 1 : 1,
  giorni: [],
  turni: []
};

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function getTodayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

async function refreshAlerts() {
  const banner = document.getElementById('alert-banner');
  if (!state.profilo || state.profilo.ruolo === 'accoglienza') {
    banner.classList.add('hidden');
    return;
  }

  try {
    const scoperti = await getTurniScoperti(14);
    const filtrati =
      state.profilo.ruolo === 'responsabile'
        ? scoperti.filter((s) => s.area_id === state.profilo.area_id)
        : scoperti;

    if (!filtrati.length) {
      banner.classList.add('hidden');
      return;
    }

    const preview = filtrati
      .slice(0, 4)
      .map((s) => `${s.data} (${s.area_nome})`)
      .join(' · ');

    banner.innerHTML = `
      <strong>Attenzione: ${filtrati.length} turni scoperti nei prossimi 14 giorni.</strong>
      <span>${escapeHtml(preview)}${filtrati.length > 4 ? ' …' : ''}</span>
    `;
    banner.classList.remove('hidden');
  } catch {
    banner.classList.add('hidden');
  }
}

async function loadMonthData() {
  const calContainer = document.getElementById('calendar-container');
  calContainer.innerHTML = '<div class="empty-state">Caricamento calendario...</div>';

  const [giorni, turni] = await Promise.all([
    getGiorniMese(state.anno, state.mese),
    getTurniMese(state.anno, state.mese)
  ]);

  state.giorni = giorni;
  state.turni = turni;

  renderCalendar({
    container: calContainer,
    aree: state.aree,
    consulenti: state.consulenti,
    giorni: state.giorni,
    turni: state.turni,
    profilo: state.profilo,
    onDataChanged: async () => {
      await loadMonthData();
      await refreshAlerts();
    },
    onOpenSub: openSubstitutionModal,
    showToast
  });

  if (state.profilo.ruolo === 'admin') {
    renderAdminDays({
      giorni: state.giorni,
      onDataChanged: async () => {
        await loadMonthData();
        await refreshAlerts();
      },
      showToast
    });
  }
}

async function reloadConsulenti() {
  state.consulenti = await getConsulenti();
  if (state.profilo.ruolo === 'admin') {
    renderAdminConsulenti({
      aree: state.aree,
      consulenti: state.consulenti,
      onConsulentiChanged: reloadConsulenti,
      showToast
    });
  }
  await loadMonthData();
}

async function enterApp(profilo) {
  state.profilo = profilo;
  document.getElementById('login-view').classList.add('hidden');
  document.getElementById('app-view').classList.remove('hidden');

  const [aree, consulenti] = await Promise.all([getAree(), getConsulenti()]);
  state.aree = aree;
  state.consulenti = consulenti;

  const areaAssegnata = aree.find((a) => a.id === profilo.area_id)?.nome;
  document.getElementById('user-badge').textContent = areaAssegnata
    ? `${profilo.email} · Responsabile (${areaAssegnata})`
    : `${profilo.email} · ${profilo.ruolo.toUpperCase()}`;

  // Mostra/nascondi controlli per ruolo
  const adminTabBtn = document.querySelector('.tab-btn[data-tab="admin"]');
  const recBtn = document.getElementById('btn-open-recurrence');
  adminTabBtn.classList.toggle('hidden', profilo.ruolo !== 'admin');
  recBtn.classList.toggle('hidden', profilo.ruolo === 'accoglienza');

  document.getElementById('btn-print-today').href = `stampa.html?data=${getTodayIso()}`;
  document.getElementById('cal-year').value = state.anno;
  document.getElementById('cal-month').value = state.mese;

  if (profilo.ruolo === 'admin') {
    renderAdminConsulenti({
      aree: state.aree,
      consulenti: state.consulenti,
      onConsulentiChanged: reloadConsulenti,
      showToast
    });
  }

  await loadMonthData();
  await refreshAlerts();
}

function setupEventListeners() {
  // Login
  const loginForm = document.getElementById('login-form');
  const loginError = document.getElementById('login-error');

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    loginError.classList.add('hidden');
    const btn = document.getElementById('login-btn');
    btn.disabled = true;

    try {
      const email = document.getElementById('login-email').value.trim();
      const password = document.getElementById('login-password').value;
      await signIn(email, password);
      const session = await getCurrentSessionAndProfile();
      await enterApp(session.profilo);
    } catch (err) {
      loginError.textContent = err.message || 'Credenziali non valide.';
      loginError.classList.remove('hidden');
    } finally {
      btn.disabled = false;
    }
  });

  // Logout
  document.getElementById('btn-logout').addEventListener('click', async () => {
    await signOut();
    window.location.reload();
  });

  // Navigazione Tab principali
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById('tab-calendar').classList.toggle('hidden', btn.dataset.tab !== 'calendar');
      document.getElementById('tab-admin').classList.toggle('hidden', btn.dataset.tab !== 'admin');
    });
  });

  // Controlli mese/anno
  const yearInput = document.getElementById('cal-year');
  const monthSelect = document.getElementById('cal-month');

  const syncControlsAndLoad = async () => {
    yearInput.value = state.anno;
    monthSelect.value = state.mese;
    await loadMonthData();
  };

  yearInput.addEventListener('change', async () => {
    state.anno = Number(yearInput.value) || DEFAULT_YEAR;
    await syncControlsAndLoad();
  });

  monthSelect.addEventListener('change', async () => {
    state.mese = Number(monthSelect.value);
    await syncControlsAndLoad();
  });

  document.getElementById('btn-prev-month').addEventListener('click', async () => {
    state.mese -= 1;
    if (state.mese < 1) {
      state.mese = 12;
      state.anno -= 1;
    }
    await syncControlsAndLoad();
  });

  document.getElementById('btn-next-month').addEventListener('click', async () => {
    state.mese += 1;
    if (state.mese > 12) {
      state.mese = 1;
      state.anno += 1;
    }
    await syncControlsAndLoad();
  });

  // Modali e controlli admin
  initSubstitutionModal({
    onSaved: async () => {
      await loadMonthData();
      await refreshAlerts();
    },
    showToast
  });

  initRecurrenceModal({
    getState: () => state,
    onSaved: async () => {
      await loadMonthData();
      await refreshAlerts();
    },
    showToast
  });

  initAdminControls({
    getState: () => state,
    onDataChanged: async () => {
      await loadMonthData();
      await refreshAlerts();
    },
    onConsulentiChanged: reloadConsulenti,
    showToast
  });
}

async function bootstrap() {
  setupEventListeners();
  try {
    const session = await getCurrentSessionAndProfile();
    if (session?.profilo) {
      await enterApp(session.profilo);
    }
  } catch (err) {
    const loginError = document.getElementById('login-error');
    loginError.textContent = err.message;
    loginError.classList.remove('hidden');
  }
}

bootstrap();