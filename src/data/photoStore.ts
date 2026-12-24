// Family photo storage on Supabase: a private bucket, readable only by the family (see the
// family_photos migration). Downloads use one-minute signed links, never public URLs.
import { Directory, File, Paths } from 'expo-file-system';
import { PHOTO_BUCKET, type PhotoStore } from './photoSync';
import { supabase } from './supabase';

const missing = (message: string | undefined) => /not.?found|does not exist|404/i.test(message ?? '');

export const supabasePhotoStore: PhotoStore = {
  upload: async (path, bytes) => {
    const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, body, { contentType: 'image/jpeg', upsert: false });
    // Already there (an earlier upload whose answer was lost) counts as done.
    if (error && !/exist|duplicate|409/i.test(error.message)) throw error;
  },
  fetchTo: async (path, name) => {
    const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrl(path, 60);
    if (error || !data?.signedUrl) {
      if (missing(error?.message)) return false; // not uploaded yet by the phone that took it
      throw error ?? new Error('no_signed_url');
    }
    const dir = new Directory(Paths.document, 'photos');
    if (!dir.exists) dir.create({ idempotent: true });
    const dest = new File(dir, name);
    if (!dest.exists) await File.downloadFileAsync(data.signedUrl, dest, { idempotent: true });
    return true;
  },
  remove: async (paths) => {
    const { error } = await supabase.storage.from(PHOTO_BUCKET).remove(paths);
    if (error) throw error;
  },
};
