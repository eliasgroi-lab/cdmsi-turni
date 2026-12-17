import { supabase } from './supabase-client.js';

function monthBounds(anno, mese) {
  const mm = String(mese).padStart(2, '0');
  const lastDay = new Date(anno, mese, 0).getDate();
  return {
    start: `${anno}-${mm}-01`,
    end: `${anno}-${mm}-${String(lastDay).padStart(2, '0')}`
  };
}

export async function getAree() {
  const { data, error } = await supabase
    .from('aree')
    .select('*')
    .order('ordine_stampa', { ascending: true });
  if (error) throw error;
  return data;
}

export async function getConsulenti() {
  const { data, error } = await supabase
    .from('consulenti')
    .select('*')
    .order('nome_breve', { ascending: true });
  if (error) throw error;
  return data;
}

export async function getGiorniMese(anno, mese) {
  const { start, end } = monthBounds(anno, mese);
  const { data, error } = await supabase
    .from('calendario_giorni')
    .select('*')
    .gte('data', start)
    .lte('data', end)
    .order('data', { ascending: true });
  if (error) throw error;
  return data;
}

export async function getTurniMese(anno, mese) {
  const { start, end } = monthBounds(anno, mese);
  const { data, error } = await supabase
    .from('turni')
    .select('*')
    .gte('data', start)
    .lte('data', end);
  if (error) throw error;
  return data;
}

export async function upsertTurno({ data: dataGiorno, area_id, consulente_id }) {
  const payload = {
    data: dataGiorno,
    area_id,
    consulente_id,
    stato: 'confermato',
    consulente_originale_id: null,
    sostituito_il: null
  };

  const { data, error } = await supabase
    .from('turni')
    .upsert(payload, { onConflict: 'data,area_id' })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteTurno(turnoId) {
  const { error } = await supabase.from('turni').delete().eq('id', turnoId);
  if (error) throw error;
}

export async function registraSostituzione(turnoAttuale, nuovoConsulenteId) {
  const payload = {
    consulente_id: nuovoConsulenteId,
    stato: 'sostituito',
    consulente_originale_id: turnoAttuale.consulente_originale_id ?? turnoAttuale.consulente_id,
    sostituito_il: new Date().toISOString()
  };

  const { data, error } = await supabase
    .from('turni')
    .update(payload)
    .eq('id', turnoAttuale.id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function aggiornaGiorno(dataGiorno, aperto, motivoChiusura) {
  const { data, error } = await supabase
    .from('calendario_giorni')
    .update({
      aperto,
      motivo_chiusura: aperto ? null : (motivoChiusura?.trim() || 'Chiusura CDMSI')
    })
    .eq('data', dataGiorno)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function generaAnno(anno) {
  const { data, error } = await supabase.rpc('genera_calendario_anno', { p_anno: anno });
  if (error) throw error;
  return data;
}

export async function aggiungiConsulente({ nome_breve, area_id }) {
  const { data, error } = await supabase
    .from('consulenti')
    .insert({
      nome_breve: nome_breve.trim(),
      area_id: area_id ? Number(area_id) : null,
      attivo: true
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function toggleConsulenteAttivo(id, attivo) {
  const { data, error } = await supabase
    .from('consulenti')
    .update({ attivo })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function getTurniLog(limit = 60) {
  const { data, error } = await supabase
    .from('turni_log')
    .select('*')
    .order('eseguito_il', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data;
}

export async function getTurniScoperti(giorni = 14) {
  const { data, error } = await supabase.rpc('get_turni_scoperti', { p_giorni: giorni });
  if (error) throw error;
  return data ?? [];
}