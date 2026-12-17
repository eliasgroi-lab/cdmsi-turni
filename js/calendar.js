import { upsertTurno, deleteTurno } from './data-api.js';
import { escapeHtml } from './supabase-client.js';

const WEEKDAYS = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];

function formatDayLabel(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return `${WEEKDAYS[dt.getDay()]} ${String(d).padStart(2, '0')}`;
}

export function renderCalendar({
  container,
  aree,
  consulenti,
  giorni,
  turni,
  profilo,
  onDataChanged,
  onOpenSub,
  showToast
}) {
  if (!giorni.length) {
    container.innerHTML = `
      <div class="empty-state">
        Nessun giorno presente in calendario per questo mese.
        ${profilo.ruolo === 'admin' ? 'Usa il pannello Amministrazione per generare l’anno.' : ''}
      </div>
    `;
    return;
  }

  const consulentiById = new Map(consulenti.map((c) => [c.id, c]));
  const turniMap = new Map(turni.map((t) => [`${t.data}_${t.area_id}`, t]));

  const headerCols = aree
    .map((a) => {
      const isMyArea = profilo.ruolo === 'responsabile' && profilo.area_id === a.id;
      return `<th class="${isMyArea ? 'my-area-col' : ''}">
        ${escapeHtml(a.nome)}
        ${isMyArea ? '<span class="pill-small">La tua area</span>' : ''}
      </th>`;
    })
    .join('');

  const rowsHtml = giorni
    .map((g) => {
      if (!g.aperto) {
        return `
          <tr class="day-closed">
            <td class="col-day">${escapeHtml(formatDayLabel(g.data))}</td>
            <td colspan="${aree.length}" class="closed-label">
              Chiuso — ${escapeHtml(g.motivo_chiusura || 'Chiusura CDMSI')}
            </td>
          </tr>
        `;
      }

      const cells = aree
        .map((a) => {
          const turno = turniMap.get(`${g.data}_${a.id}`);
          const canEdit =
            profilo.ruolo === 'admin' ||
            (profilo.ruolo === 'responsabile' && profilo.area_id === a.id);

          const isSub = turno?.stato === 'sostituito';
          const origName = turno?.consulente_originale_id
            ? consulentiById.get(turno.consulente_originale_id)?.nome_breve
            : null;

          if (!canEdit) {
            if (!turno) {
              return `<td class="cell-uncovered"><span class="uncovered-text">Scoperto</span></td>`;
            }
            const nome = consulentiById.get(turno.consulente_id)?.nome_breve ?? '—';
            return `
              <td class="${isSub ? 'cell-sub' : 'cell-ok'}">
                <div class="ro-name">
                  <span>${escapeHtml(nome)}</span>
                  ${isSub ? `<span class="badge-sub" title="In sostituzione di ${escapeHtml(origName || '')}">SOST.</span>` : ''}
                </div>
                ${isSub && origName ? `<div class="orig-note">orig: ${escapeHtml(origName)}</div>` : ''}
              </td>
            `;
          }

          // Menu a tendina modificabile
          const areaConsulenti = consulenti.filter(
            (c) =>
              (c.attivo && (c.area_id === a.id || c.area_id === null)) ||
              (turno && c.id === turno.consulente_id)
          );

          const optionsHtml =
            '<option value="">— Scoperto —</option>' +
            areaConsulenti
              .map((c) => {
                const selected = turno?.consulente_id === c.id ? 'selected' : '';
                const inactive = !c.attivo ? ' (inattivo)' : '';
                return `<option value="${c.id}" ${selected}>${escapeHtml(c.nome_breve)}${inactive}</option>`;
              })
              .join('');

          const tdClass = !turno ? 'cell-uncovered' : isSub ? 'cell-sub' : 'cell-ok';

          return `
            <td class="${tdClass}">
              <div class="cell-controls">
                <select
                  class="shift-select"
                  data-date="${g.data}"
                  data-area="${a.id}"
                  data-turno-id="${turno?.id ?? ''}"
                >
                  ${optionsHtml}
                </select>
                ${
                  turno
                    ? `<button type="button" class="btn-mini btn-sub" data-sub-key="${g.data}_${a.id}" title="Registra sostituzione last-minute">Sost.</button>`
                    : ''
                }
              </div>
              ${
                isSub
                  ? `<div class="orig-note"><span class="badge-sub">SOST.</span> orig: ${escapeHtml(origName || '—')}</div>`
                  : ''
              }
            </td>
          `;
        })
        .join('');

      return `
        <tr>
          <td class="col-day">
            <div class="day-cell">
              <span>${escapeHtml(formatDayLabel(g.data))}</span>
              <a class="print-day-link" href="stampa.html?data=${g.data}" target="_blank" title="Apri Foglio Giornata del ${g.data}">🖨️</a>
            </div>
          </td>
          ${cells}
        </tr>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="table-wrap">
      <table class="calendar-table">
        <thead>
          <tr>
            <th class="col-day">Giorno</th>
            ${headerCols}
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  `;

  // Listener cambio menu a tendina
  container.querySelectorAll('.shift-select').forEach((sel) => {
    sel.addEventListener('change', async () => {
      const dataGiorno = sel.dataset.date;
      const areaId = Number(sel.dataset.area);
      const turnoId = sel.dataset.turnoId;
      const consulenteId = sel.value;

      sel.disabled = true;
      try {
        if (!consulenteId) {
          if (turnoId) {
            await deleteTurno(turnoId);
            showToast('Turno rimosso.', 'info');
          }
        } else {
          await upsertTurno({ data: dataGiorno, area_id: areaId, consulente_id: consulenteId });
          showToast('Turno salvato.', 'success');
        }
        await onDataChanged();
      } catch (err) {
        showToast('Errore salvataggio turno: ' + err.message, 'error');
        await onDataChanged();
      }
    });
  });

  // Listener pulsante Sostituisci
  container.querySelectorAll('.btn-sub').forEach((btn) => {
    btn.addEventListener('click', () => {
      const turno = turniMap.get(btn.dataset.subKey);
      if (!turno) return;
      const area = aree.find((a) => a.id === turno.area_id);
      onOpenSub({ turno, area, consulenti, consulentiById });
    });
  });
}

export function initRecurrenceModal({ getState, onSaved, showToast }) {
  const modal = document.getElementById('recurrence-modal');
  const form = document.getElementById('rec-form');
  const areaSel = document.getElementById('rec-area');
  const consSel = document.getElementById('rec-cons');
  const cancelBtn = document.getElementById('rec-cancel');
  const openBtn = document.getElementById('btn-open-recurrence');

  const fillConsultants = () => {
    const { consulenti } = getState();
    const areaId = Number(areaSel.value);
    const list = consulenti.filter((c) => c.attivo && (c.area_id === areaId || c.area_id === null));
    consSel.innerHTML =
      '<option value="">-- Seleziona consulente --</option>' +
      list.map((c) => `<option value="${c.id}">${escapeHtml(c.nome_breve)}</option>`).join('');
  };

  areaSel.addEventListener('change', fillConsultants);

  openBtn.addEventListener('click', () => {
    const { aree, profilo } = getState();
    const allowedAreas =
      profilo.ruolo === 'admin' ? aree : aree.filter((a) => a.id === profilo.area_id);

    areaSel.innerHTML = allowedAreas
      .map((a) => `<option value="${a.id}">${escapeHtml(a.nome)}</option>`)
      .join('');
    areaSel.disabled = profilo.ruolo !== 'admin';
    fillConsultants();
    modal.classList.remove('hidden');
  });

  const close = () => modal.classList.add('hidden');
  cancelBtn.addEventListener('click', close);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) close();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { giorni, turni } = getState();
    const areaId = Number(areaSel.value);
    const weekday = Number(document.getElementById('rec-weekday').value); // 1=Lun..5=Ven
    const consulenteId = consSel.value;
    const overwrite = document.getElementById('rec-overwrite').checked;

    if (!consulenteId) return;

    const existingKeys = new Set(turni.map((t) => `${t.data}_${t.area_id}`));
    const targetDays = giorni.filter((g) => {
      if (!g.aperto) return false;
      const [y, m, d] = g.data.split('-').map(Number);
      const jsDay = new Date(y, m - 1, d).getDay(); // 1..5
      if (jsDay !== weekday) return false;
      return overwrite || !existingKeys.has(`${g.data}_${areaId}`);
    });

    if (!targetDays.length) {
      showToast('Nessun giorno libero compatibile in questo mese.', 'info');
      return;
    }

    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      for (const g of targetDays) {
        await upsertTurno({ data: g.data, area_id: areaId, consulente_id: consulenteId });
      }
      showToast(`Assegnati ${targetDays.length} turni ricorrenti.`, 'success');
      close();
      await onSaved();
    } catch (err) {
      showToast('Errore assegnazione ricorrente: ' + err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });
}