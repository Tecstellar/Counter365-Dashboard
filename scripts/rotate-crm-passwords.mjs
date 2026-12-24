#!/usr/bin/env node
/**
 * Counter365 CRM Account Password Hasher & Rotator
 *
 * Usage:
 *   SUPABASE_SERVICE_ROLE_KEY=... node scripts/rotate-crm-passwords.mjs --hash-plaintext
 *   SUPABASE_SERVICE_ROLE_KEY=... node scripts/rotate-crm-passwords.mjs --rotate-all
 *
 * Format matches src/lib/passwordHash.ts: scrypt:<16-byte-salt-hex>:<64-byte-hash-hex>
 * NOTE: Never pipe --rotate-all output into a tracked git file! Share rotated passwords securely.
 */
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const SCRYPT_PREFIX = 'scrypt';
const KEY_LENGTH = 64;

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, KEY_LENGTH).toString('hex');
  return `${SCRYPT_PREFIX}:${salt}:${derived}`;
}

function generateStrongPassword(length = 16) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*';
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const rotateAll = args.has('--rotate-all');
  const hashPlaintextOnly = args.has('--hash-plaintext') || !rotateAll;

  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://tziqjkklqtmjlncoraba.supabase.co';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!serviceRoleKey) {
    console.error('Error: SUPABASE_SERVICE_ROLE_KEY environment variable is required.');
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: accounts, error } = await supabase
    .from('crm_user_accounts')
    .select('id, email, name, crm_role, password')
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Failed to query crm_user_accounts:', error.message);
    process.exit(1);
  }

  if (!accounts || accounts.length === 0) {
    console.log('No rows in crm_user_accounts.');
    return;
  }

  if (rotateAll) {
    console.log('Rotating passwords for ALL CRM accounts...');
    for (const acc of accounts) {
      const nextPlain = generateStrongPassword(16);
      const nextHash = hashPassword(nextPlain);
      const { error: updErr } = await supabase
        .from('crm_user_accounts')
        .update({ password: nextHash, updated_at: new Date().toISOString() })
        .eq('id', acc.id);
      if (updErr) {
        console.error(`Failed updating ${acc.email}:`, updErr.message);
        process.exit(1);
      }
      console.log(`[ROTATED] ${acc.email} (${acc.crm_role}) -> temporary password: ${nextPlain}`);
    }
    console.log('Done. Distribute each temporary password out-of-band and instruct staff to change it.');
    return;
  }

  if (hashPlaintextOnly) {
    let upgraded = 0;
    for (const acc of accounts) {
      const pwd = String(acc.password || '');
      if (pwd && !pwd.startsWith(`${SCRYPT_PREFIX}:`)) {
        const nextHash = hashPassword(pwd);
        const { error: updErr } = await supabase
          .from('crm_user_accounts')
          .update({ password: nextHash, updated_at: new Date().toISOString() })
          .eq('id', acc.id);
        if (updErr) {
          console.error(`Failed hashing plaintext password for ${acc.email}:`, updErr.message);
          process.exit(1);
        }
        upgraded += 1;
        console.log(`[HASHED] Upgraded legacy plaintext password to scrypt for ${acc.email}`);
      } else {
        console.log(`[OK] ${acc.email} already uses scrypt hash`);
      }
    }
    console.log(`Completed. Upgraded ${upgraded} account(s).`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
