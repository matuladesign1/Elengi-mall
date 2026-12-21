// Version navigateur (iPhone, ordinateur) : choix d'un fichier et téléchargement
import * as DocumentPicker from 'expo-document-picker';

export type PickedFile = { name: string; bytes: Uint8Array };

export async function pickFile(): Promise<PickedFile | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
  const a = r.canceled ? null : r.assets?.[0];
  if (!a) return null;
  const buffer = a.file ? await a.file.arrayBuffer() : await (await fetch(a.uri)).arrayBuffer();
  return { name: a.name ?? 'fichier.csv', bytes: new Uint8Array(buffer) };
}

export async function shareText(name: string, text: string, mime = 'text/csv'): Promise<boolean> {
  const d = (globalThis as any).document;
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  const a = d.createElement('a');
  a.href = url; a.download = name; d.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return true;
}
