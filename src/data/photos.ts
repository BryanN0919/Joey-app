// Photos on entries. Saved in this phone's documents folder; entries keep only the file names, so a
// caregiver on another phone sees that a photo exists but not the photo itself (no cloud storage yet).
import { Alert } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';

const folder = () => {
  const dir = new Directory(Paths.document, 'photos');
  if (!dir.exists) dir.create({ idempotent: true });
  return dir;
};

/** The local file for a saved photo, or null when it was taken on another phone. */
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
