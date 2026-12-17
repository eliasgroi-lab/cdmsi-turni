import {
  aggiornaGiorno,
  generaAnno,
  aggiungiConsulente,
  toggleConsulenteAttivo,
  getTurniLog
} from './data-api.js';
import { escapeHtml } from './supabase-client.js';

export function initAdminControls({ getState, onDataChanged, onConsulentiChanged, showToast }) {
  // Sub-tabs admin
  document.querySelectorAll('.subtab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.subtab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.admin-pane').forEach((p) => p.classList.add('hidden'));
      btn.classList.add('active');
      document.getElementById(`admin-${btn.dataset.subtab}`).classList.remove('hidden');
      if (btn.dataset.subtab === 'log') {
        renderAdminLog({ getState, showToast });
      }
    });
  });

  // Genera calendario intero anno
  document.getElementById('btn-gen-year').addEventListener('click', async () => {
    const yearInput = document.getElementById('gen-year-input');
    const anno = Number(yearInput.value);
    if (!anno || anno < 2025 || anno > 2040) {
      showToast('Inserisci un anno valido (es. 2028).', 'error');
      return;
    }
    try {
      const inserted = await generaAnno(anno);
      showToast(`Anno ${anno}: aggiunti ${inserted} nuovi giorni.`, 'success');
      await onDataChanged();
    } catch (err) {
      showToast('Errore generazione anno: ' + err.message, 'error');
    }
  });

  // Aggiungi nuovo consulente N. Cognome
  document.getElementById('add-cons-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nomeInput = document.getElementById('cons-nome');
    const areaSel = document.getElementById('cons-area');
    if (!nomeInput.value.trim()) return;

    try {
      await aggiungiConsulente({
        nome_breve: nomeInput.value,
        area_id: areaSel.value
      });
      nomeInput.value = '';
      showToast('Consulente aggiunto.', 'success');
      await onConsulentiChanged();
    } catch (err) {
      showToast('Errore inserimento consulente: ' + err.message, 'error');
    }
  });

  // Aggiorna log
  document.getElementById('btn-refresh-log').addEventListener('click', () => {
    renderAdminLog({ getState, showToast });
  });
}

export function renderAdminDays({ giorni, onDataChanged, showToast }) {
  const container = document.getElementById('admin-days-container');
  if (!giorni.length) {
    container.innerHTML = '<div class="empty-state">Nessun giorno generato per questo mese.</div>';
    return;
  }

  const rows = giorni
    .map(
      (g) => `
      <tr class="${g.aperto ? '' : 'day-closed'}">
        <td><strong>${escapeHtml(g.data)}</strong></td>
        <td>
          <label class="toggle-inline">
            <input type="checkbox" class="day-open-chk" data-date="${g.data}" ${g.aperto ? 'checked' : ''}>
            <span>${g.aperto ? 'Aperto' : 'Chiuso'}</span>
          </label>
        </td>
        <td>
          <input
            type="text"
            class="day-reason-input"
            data-date="${g.data}"
            value="${escapeHtml(g.motivo_chiusura || '')}"
            placeholder="Motivo chiusura (es. Ponte, Festivo)"
            ${g.aperto ? 'disabled' : ''}
          >
        </td>
        <td>
          <button type="button" class="btn-mini btn-save-day" data-date="${g.data}">Salva</button>
        </td>
      </tr>
    `
    )
    .join('');

  container.innerHTML = `
    <div class="table-wrap">
      <table class="simple-table">
        <thead>
          <tr><th>Data</th><th>Stato</th><th>Motivo chiusura</th><th>Azione</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;

  container.querySelectorAll('.day-open-chk').forEach((chk) => {
    chk.addEventListener('change', () => {
      const date = chk.dataset.date;
      const reasonInput = container.querySelector(`.day-reason-input[data-date="${date}"]`);
      reasonInput.disabled = chk.checked;
      chk.nextElementSibling.textContent = chk.checked ? 'Aperto' : 'Chiuso';
    });
  });

  container.querySelectorAll('.btn-save-day').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const date = btn.dataset.date;
      const chk = container.querySelector(`.day-open-chk[data-date="${date}"]`);
      const reasonInput = container.querySelector(`.day-reason-input[data-date="${date}"]`);
      btn.disabled = true;
      try {
        await aggiornaGiorno(date, chk.checked, reasonInput.value);
        showToast(`Giorno ${date} aggiornato.`, 'success');
        await onDataChanged();
      } catch (err) {
        showToast('Errore aggiornamento giorno: ' + err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });
  });
}

export function renderAdminConsulenti({ aree, consulenti, onConsulentiChanged, showToast }) {
  const areaSel = document.getElementById('cons-area');
  if (areaSel.options.length <= 1) {
    areaSel.innerHTML =
      '<option value="">Tutte le aree (trasversale)</option>' +
      aree.map((a) => `<option value="${a.id}">${escapeHtml(a.nome)}</option>`).join('');
  }

  const areeById = new Map(aree.map((a) => [a.id, a.nome]));
  const container = document.getElementById('admin-cons-container');

  const rows = consulenti
    .map(
      (c) => `
      <tr class="${c.attivo ? '' : 'row-muted'}">
        <td><strong>${escapeHtml(c.nome_breve)}</strong></td>
        <td>${escapeHtml(c.area_id ? areeById.get(c.area_id) : 'Tutte le aree')}</td>
        <td>${c.attivo ? '<span class="pill-ok">Attivo</span>' : '<span class="pill-off">Disattivo</span>'}</td>
        <td>
          <button
            type="button"
            class="btn-mini btn-toggle-cons"
            data-id="${c.id}"
            data-next="${!c.attivo}"
          >
            ${c.attivo ? 'Disattiva' : 'Riattiva'}
          </button>
        </td>
      </tr>
    `
    )
    .join('');

  container.innerHTML = `
    <div class="table-wrap">
      <table class="simple-table">
        <thead>
          <tr><th>Nome breve</th><th>Area</th><th>Stato</th><th>Azione</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;

  container.querySelectorAll('.btn-toggle-cons').forEach((btn) => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        await toggleConsulenteAttivo(btn.dataset.id, btn.dataset.next === 'true');
        showToast('Stato consulente aggiornato.', 'success');
        await onConsulentiChanged();
      } catch (err) {
        showToast('Errore aggiornamento consulente: ' + err.message, 'error');
      }
    });
  });
}

export async function renderAdminLog({ getState, showToast }) {
  const container = document.getElementById('admin-log-container');
  container.innerHTML = '<div class="empty-state">Caricamento storico...</div>';
  try {
    const logs = await getTurniLog(60);
    const { aree, consulenti } = getState();
    const areeById = new Map(aree.map((a) => [a.id, a.nome]));
    const consById = new Map(consulenti.map((c) => [c.id, c.nome_breve]));

    if (!logs.length) {
      container.innerHTML = '<div class="empty-state">Nessuna modifica registrata finora.</div>';
      return;
    }

    const rows = logs
      .map((l) => {
        const when = new Date(l.eseguito_il).toLocaleString('it-CH');
        const oldName = l.vecchio_consulente_id ? consById.get(l.vecchio_consulente_id) || '—' : '—';
        const newName = l.nuovo_consulente_id ? consById.get(l.nuovo_consulente_id) || '—' : '—';
        return `
          <tr>
            <td>${escapeHtml(when)}</td>
            <td>${escapeHtml(l.data)}</td>
            <td>${escapeHtml(areeById.get(l.area_id) || String(l.area_id))}</td>
            <td><strong>${escapeHtml(l.azione)}</strong> ${l.stato === 'sostituito' ? '<span class="badge-sub">SOST.</span>' : ''}</td>
            <td>${escapeHtml(oldName)} → ${escapeHtml(newName)}</td>
          </tr>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="table-wrap">
        <table class="simple-table">
          <thead>
            <tr><th>Quando</th><th>Data turno</th><th>Area</th><th>Azione</th><th>Variazione</th></tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  } catch (err) {
    showToast('Errore caricamento log: ' + err.message, 'error');
  }
}