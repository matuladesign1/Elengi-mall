// Fichiers choisis ou partagés par l'utilisateur (téléphone). Version navigateur : files.web.ts
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export type PickedFile = { name: string; bytes: Uint8Array };

// Tous les types sont proposés : beaucoup de téléphones ne reconnaissent pas le type d'un fichier .csv
export async function pickFile(): Promise<PickedFile | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
  const a = r.canceled ? null : r.assets?.[0];
  if (!a) return null;
  return { name: a.name ?? 'fichier.csv', bytes: await new File(a.uri).bytes() };
}

// Enregistre un texte dans un fichier puis ouvre le partage du téléphone (Fichiers, WhatsApp, e-mail…)
export async function shareText(name: string, text: string, mime = 'text/csv'): Promise<boolean> {
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  file.write(text);
  if (!(await Sharing.isAvailableAsync())) return false;
  await Sharing.shareAsync(file.uri, { mimeType: mime, UTI: 'public.comma-separated-values-text', dialogTitle: name });
  return true;
}
