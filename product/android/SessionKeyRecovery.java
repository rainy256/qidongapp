package com.rainy256.qidongapp;

import java.security.GeneralSecurityException;
import java.security.InvalidKeyException;
import java.security.Key;
import java.security.KeyStore;
import java.security.ProviderException;
import javax.crypto.Cipher;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

// Separate the recovery policy from Android's bridge so that provider failures
// can be exercised without invalidating a real device's key.
final class SessionKeyRecovery {
    private static final String MODE = "AES/GCM/NoPadding";

    interface Keys {
        SecretKey read() throws GeneralSecurityException;
        void delete() throws GeneralSecurityException;
        SecretKey create() throws GeneralSecurityException;
    }

    static SecretKey readKey(KeyStore store, String alias) throws GeneralSecurityException {
        Key key = store.getKey(alias, null); // An exception is never interpreted as a missing key.
        if (key == null && !store.containsAlias(alias)) return null;
        if (!(key instanceof SecretKey)) throw new InvalidKeyException(); // Includes certificate-only entries.
        return (SecretKey) key;
    }

    static Cipher encryptor(SecretKey key) throws GeneralSecurityException {
        Cipher c = Cipher.getInstance(MODE);
        c.init(Cipher.ENCRYPT_MODE, key);
        return c;
    }

    static byte[] decrypt(SecretKey key, byte[] iv, byte[] ciphertext) throws GeneralSecurityException {
        Cipher c = Cipher.getInstance(MODE);
        c.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
        return c.doFinal(ciphertext);
    }

    private static void checkKey(SecretKey key) throws GeneralSecurityException {
        Cipher c = encryptor(key);
        byte[] encrypted = c.doFinal(new byte[] { 1 });
        byte[] probe = decrypt(key, c.getIV(), encrypted);
        if (probe.length != 1 || probe[0] != 1) throw new InvalidKeyException();
    }

    private static boolean hasCause(Throwable failure, Class<? extends Throwable> type) {
        for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
            if (type.isInstance(cause)) return true;
        }
        return false;
    }

    static void prepare(Keys keys, Class<? extends Throwable> permanentInvalidation) throws GeneralSecurityException {
        try {
            SecretKey key = keys.read();
            if (key != null) {
                checkKey(key);
                return; // Damaged record, usable key: keep the key.
            }
        } catch (GeneralSecurityException | ProviderException failure) {
            // A generic UnrecoverableKeyException may mean temporary service failure.
            if (!hasCause(failure, permanentInvalidation)) throw failure;
            keys.delete();
        }
        checkKey(keys.create()); // Only for confirmed missing or permanently invalid keys.
    }
}
