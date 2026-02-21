import nacl from 'tweetnacl';
import { decodeBase64, decodeUTF8, encodeBase64, encodeUTF8 } from 'tweetnacl-util';
import { supabase } from '@/lib/supabase';

export function generateEncryptionKey(): Uint8Array {
  return nacl.randomBytes(nacl.secretbox.keyLength);
}

export async function storeEncryptionKey(userId: string, key: Uint8Array): Promise<void> {
  const { error } = await supabase
    .from('user_encryption_keys')
    .upsert({ user_id: userId, encryption_key: encodeBase64(key) });
  if (error) throw error;
}

export async function getEncryptionKey(userId: string): Promise<Uint8Array | null> {
  const { data, error } = await supabase
    .from('user_encryption_keys')
    .select('encryption_key')
    .eq('user_id', userId)
    .single();
  if (error || !data) return null;
  return decodeBase64(data.encryption_key);
}

export async function deleteEncryptionKey(userId: string): Promise<void> {
  const { error } = await supabase
    .from('user_encryption_keys')
    .delete()
    .eq('user_id', userId);
  if (error) throw error;
}

export function encrypt(plaintext: string, key: Uint8Array): string {
  const nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
  const encrypted = nacl.secretbox(decodeUTF8(plaintext), nonce, key);
  const fullMessage = new Uint8Array(nonce.length + encrypted.length);
  fullMessage.set(nonce);
  fullMessage.set(encrypted, nonce.length);
  return encodeBase64(fullMessage);
}

export function decrypt(ciphertext: string, key: Uint8Array): string | null {
  const fullMessage = decodeBase64(ciphertext);
  const nonce = fullMessage.slice(0, nacl.secretbox.nonceLength);
  const message = fullMessage.slice(nacl.secretbox.nonceLength);
  const decrypted = nacl.secretbox.open(message, nonce, key);
  if (!decrypted) return null;
  return encodeUTF8(decrypted);
}

export function encryptData<T>(data: T, key: Uint8Array): string {
  return encrypt(JSON.stringify(data), key);
}

export function decryptData<T>(ciphertext: string, key: Uint8Array): T | null {
  const plaintext = decrypt(ciphertext, key);
  if (!plaintext) return null;
  return JSON.parse(plaintext) as T;
}
