import { File } from 'expo-file-system';
import { supabase, SUPABASE_URL } from './supabase';

export const publicUrl = (bucket: string, path?: string | null) =>
  path ? `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${path}` : undefined;

export const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export async function uploadFile(bucket: string, path: string, uri: string, contentType: string) {
  const bytes = await new File(uri).bytes();
  const { error } = await supabase.storage.from(bucket).upload(path, bytes, { contentType, upsert: false });
  if (error) throw error;
  return path;
}

export const fileBase64 = (uri: string) => new File(uri).base64();

const signed = new Map<string, { url: string; until: number }>();
export async function signedUrl(bucket: string, path: string) {
  const hit = signed.get(bucket + path);
  if (hit && hit.until > Date.now()) return hit.url;
  const { data } = await supabase.storage.from(bucket).createSignedUrl(path, 3600);
  if (data?.signedUrl) signed.set(bucket + path, { url: data.signedUrl, until: Date.now() + 3_300_000 });
  return data?.signedUrl;
}
