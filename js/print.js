import { supabase, escapeHtml } from './supabase-client.js';
import { getCurrentSessionAndProfile } from './auth.js';
import { getAree, getConsulenti } from './data-api.js';

let areeCache = [];
let consulentiById = new Map();
let currentDate = '';

function getTodayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function shiftIsoDate(iso, deltaDays) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function formatItalianDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const label = dt.toLocaleDateString('it-CH', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function updateTimestamp() {
  const now = new Date();
  const formatted = now.toLocaleString('it-CH', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
  document.getElementById('print-timestamp').textContent = `Stampato il ${formatted}`;
}

async function loadDay(isoDate) {
  currentDate = isoDate;
  document.getElementById('date-picker').value = isoDate;
  document.getElementById('sheet-date-label').textContent = formatItalianDate(isoDate);
  document.title = `Foglio Giornata CDMSI - ${isoDate}`;

  const url = new URL(window.location.href);
  url.searchParams.set('data', isoDate);
  window.history.replaceState({}, '', url);

  const tbody = document.getElementById('shifts-tbody');
  const closedBanner = document.getElementById('closed-banner');
  const closedReason = document.getElementById('closed-reason');
  const statusPill = document.getElementById('sheet-status-pill');

  tbody.innerHTML = '<tr><td colspan="3" class="loading-cell">Caricamento...</td></tr>';

  try {
    const [{ data: giorno, error: errG }, { data: turni, error: errT }] = await Promise.all([
      supabase.from('calendario_giorni').select('*').eq('data', isoDate).maybeSingle(),
      supabase.from('turni').select('*').eq('data', isoDate)
    ]);

    if (errG) throw errG;
    if (errT) throw errT;

    const isClosed = !giorno || !giorno.aperto;
    if (!giorno) {
      statusPill.textContent = 'Non pianificato';
      statusPill.classList.add('closed');
      closedReason.textContent = 'Data non presente nel calendario generato.';
      closedBanner.classList.remove('hidden');
    } else if (!giorno.aperto) {
      statusPill.textContent = 'Chiuso';
      statusPill.classList.add('closed');
      closedReason.textContent = giorno.motivo_chiusura || 'Chiusura CDMSI';
      closedBanner.classList.remove('hidden');
    } else {
      statusPill.textContent = 'Aperto';
      statusPill.classList.remove('closed');
      closedBanner.classList.add('hidden');
    }

    const turniByArea = new Map((turni ?? []).map((t) => [t.area_id, t]));

    tbody.innerHTML = areeCache
      .map((area) => {
        const turno = turniByArea.get(area.id);

        if (isClosed && !turno) {
          return `
            <tr>
              <td class="area-name">${escapeHtml(area.nome)}</td>
              <td class="closed-dash">— Struttura chiusa —</td>
              <td></td>
            </tr>
          `;
        }

        if (!turno) {
          return `
            <tr>
              <td class="area-name">${escapeHtml(area.nome)}</td>
              <td><span class="uncovered">— DA COPRIRE —</span></td>
              <td></td>
            </tr>
          `;
        }

        const consName = consulentiById.get(turno.consulente_id)?.nome_breve ?? '—';
        const isSub = turno.stato === 'sostituito';
        const origName = turno.consulente_originale_id
          ? consulentiById.get(turno.consulente_originale_id)?.nome_breve
          : null;

        return `
          <tr>
            <td class="area-name">${escapeHtml(area.nome)}</td>
            <td>
              <div class="cons-sub-row">
                <span class="cons-name">${escapeHtml(consName)}</span>
                ${isSub ? '<span class="badge-sub">SOST.</span>' : ''}
              </div>
              ${isSub && origName ? `<div class="orig-text">in sost. di ${escapeHtml(origName)}</div>` : ''}
            </td>
            <td></td>
          </tr>
        `;
      })
      .join('');

    updateTimestamp();
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="3" class="uncovered">Errore caricamento: ${escapeHtml(err.message)}</td></tr>`;
  }
}

async function bootstrap() {
  try {
    const session = await getCurrentSessionAndProfile();
    if (!session?.profilo) {
      document.getElementById('auth-warning').classList.remove('hidden');
      return;
    }

    document.getElementById('print-user').textContent = `CDMSI · ${session.profilo.email}`;
    document.getElementById('sheet').classList.remove('hidden');

    const [aree, consulenti] = await Promise.all([getAree(), getConsulenti()]);
    areeCache = aree;
    consulentiById = new Map(consulenti.map((c) => [c.id, c]));

    const params = new URLSearchParams(window.location.search);
    const initialDate = params.get('data') || getTodayIso();

    document.getElementById('date-picker').addEventListener('change', (e) => {
      if (e.target.value) loadDay(e.target.value);
    });
    document.getElementById('btn-prev-day').addEventListener('click', () => {
      loadDay(shiftIsoDate(currentDate, -1));
    });
    document.getElementById('btn-next-day').addEventListener('click', () => {
      loadDay(shiftIsoDate(currentDate, 1));
    });
    document.getElementById('btn-today').addEventListener('click', () => {
      loadDay(getTodayIso());
    });
    document.getElementById('btn-print').addEventListener('click', () => {
      updateTimestamp();
      window.print();
    });

    await loadDay(initialDate);
  } catch (err) {
    document.getElementById('auth-warning').classList.remove('hidden');
    document.getElementById('auth-warning').querySelector('p').textContent = err.message;
  }
}

bootstrap();