// État du service d'IA (clés configurées dans les secrets Supabase) : null si la vérification échoue.
export async function aiStatus(supabase) {
  try {
    const { data, error } = await supabase.functions.invoke('ai', { body: { action: 'status' } });
    return error || !data ? null : data;
  } catch {
    return null;
  }
}
