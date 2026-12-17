import { supabase } from './supabase-client.js';

export async function signIn(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function getCurrentSessionAndProfile() {
  const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
  if (sessionErr) throw sessionErr;
  const user = sessionData.session?.user;
  if (!user) return null;

  const { data: profilo, error: profErr } = await supabase
    .from('profili')
    .select('id, email, ruolo, area_id')
    .eq('id', user.id)
    .maybeSingle();

  if (profErr) throw profErr;
  if (!profilo) {
    throw new Error(
      'Account autenticato ma non associato a nessun ruolo nella tabella profili. Contatta l’amministratore.'
    );
  }
  return { user, profilo };
}