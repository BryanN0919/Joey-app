// Photos on entries. Saved in this phone's documents folder, and entries keep only the file names.
// photoSync.ts shares them with the family's other phones through private Supabase Storage.
import { Alert } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import type { PhotoFiles } from './photoSync';

const folder = () => {
  const dir = new Directory(Paths.document, 'photos');
  if (!dir.exists) dir.create({ idempotent: true });
  return dir;
};

/** The local file for a saved photo, or null until photo sync has fetched it from the family. */
export function photoUri(name: string): string | null {
  const f = new File(folder(), name);
  return f.exists ? f.uri : null;
}

async function keep(uri: string): Promise<string> {
  const name = `${randomUUID()}.jpg`;
  await new File(uri).copy(new File(folder(), name));
  return name;
}

/** Takes or picks photos and copies them into Joey's folder. Returns the new file names. */
export async function addPhotos(source: 'camera' | 'library', max: number): Promise<string[]> {
  const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    Alert.alert(source === 'camera' ? 'Camera is off for Joey' : 'Photos are off for Joey', 'You can allow access in Settings.');
    return [];
  }
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.7, exif: false };
  const result =
    source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync({ ...opts, allowsMultipleSelection: max > 1, selectionLimit: max });
  if (result.canceled) return [];
  const names: string[] = [];
  for (const a of result.assets.slice(0, max)) names.push(await keep(a.uri));
  return names;
}

/** Removes photo files no longer on an entry. Missing files are fine. */
export function deletePhotos(names: string[]) {
  for (const n of names) {
    try {
      const f = new File(folder(), n);
      if (f.exists) f.delete();
    } catch {
      // already gone
    }
  }
}

/** This phone's photo folder, for photo sync. */
export const photoFiles: PhotoFiles = {
  exists: (name) => new File(folder(), name).exists,
  read: (name) => new File(folder(), name).bytes(),
  remove: (name) => deletePhotos([name]),
  list: () =>
    folder()
      .list()
      .filter((f): f is File => f instanceof File)
      .map((f) => ({ name: f.name, modified: f.modificationTime ?? null })),
};

/** "Delete all data" and signing out of a cleared phone: every photo goes too. */
export function removeAllPhotos() {
  try {
    const dir = new Directory(Paths.document, 'photos');
    if (dir.exists) dir.delete();
  } catch {
    // nothing to remove
  }
}
