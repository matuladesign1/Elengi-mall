// Version web (Safari, Chrome) : les fichiers choisis ou enregistrés sont des adresses blob: ou data:,
// lues avec fetch au lieu du module de fichiers du téléphone.
import { supabase, SUPABASE_URL } from './supabase';

export const publicUrl = (bucket: string, path?: string | null) =>
  path ? `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${path}` : undefined;

export const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export async function uploadFile(bucket: string, path: string, uri: string, contentType: string) {
  const blob = await (await fetch(uri)).blob();
  const { error } = await supabase.storage.from(bucket).upload(path, blob, { contentType, upsert: false });
  if (error) throw error;
  return path;
}

export async function fileBase64(uri: string): Promise<string> {
  const blob = await (await fetch(uri)).blob();
  return await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

const signed = new Map<string, { url: string; until: number }>();
export async function signedUrl(bucket: string, path: string) {
  const hit = signed.get(bucket + path);
  if (hit && hit.until > Date.now()) return hit.url;
  const { data } = await supabase.storage.from(bucket).createSignedUrl(path, 3600);
  if (data?.signedUrl) signed.set(bucket + path, { url: data.signedUrl, until: Date.now() + 3_300_000 });
  return data?.signedUrl;
}
