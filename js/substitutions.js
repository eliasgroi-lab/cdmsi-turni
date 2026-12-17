import { registraSostituzione } from './data-api.js';
import { escapeHtml } from './supabase-client.js';

let currentContext = null;

export function initSubstitutionModal({ onSaved, showToast }) {
  const modal = document.getElementById('sub-modal');
  const form = document.getElementById('sub-form');
  const cancelBtn = document.getElementById('sub-cancel');
  const select = document.getElementById('sub-select');

  const close = () => {
    modal.classList.add('hidden');
    currentContext = null;
  };

  cancelBtn.addEventListener('click', close);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) close();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!currentContext) return;
    const nuovoId = select.value;
    if (!nuovoId) return;

    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    try {
      await registraSostituzione(currentContext.turno, nuovoId);
      showToast('Sostituzione registrata con successo.', 'success');
      close();
      await onSaved();
    } catch (err) {
      showToast('Errore nella sostituzione: ' + err.message, 'error');
    } finally {
      submitBtn.disabled = false;
    }
  });
}

export function openSubstitutionModal({ turno, area, consulenti, consulentiById }) {
  currentContext = { turno, area };
  const modal = document.getElementById('sub-modal');
  const info = document.getElementById('sub-info');
  const select = document.getElementById('sub-select');

  const attuale = consulentiById.get(turno.consulente_id)?.nome_breve ?? '—';
  const originale = turno.consulente_originale_id
    ? consulentiById.get(turno.consulente_originale_id)?.nome_breve
    : null;

  info.innerHTML = `
    <strong>Data:</strong> ${escapeHtml(turno.data)}<br>
    <strong>Area:</strong> ${escapeHtml(area.nome)}<br>
    <strong>Consulente attuale:</strong> ${escapeHtml(attuale)}
    ${originale ? `<br><span class="muted">Pianificato in origine: ${escapeHtml(originale)}</span>` : ''}
  `;

  const candidati = consulenti
    .filter((c) => c.attivo && c.id !== turno.consulente_id)
    .sort((a, b) => {
      const aMatch = a.area_id === area.id || a.area_id === null ? 0 : 1;
      const bMatch = b.area_id === area.id || b.area_id === null ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      return a.nome_breve.localeCompare(b.nome_breve, 'it');
    });

  select.innerHTML =
    '<option value="">-- Seleziona sostituto --</option>' +
    candidati
      .map((c) => {
        const tag = c.area_id && c.area_id !== area.id ? ' (altra area)' : '';
        return `<option value="${c.id}">${escapeHtml(c.nome_breve)}${tag}</option>`;
      })
      .join('');

  modal.classList.remove('hidden');
}