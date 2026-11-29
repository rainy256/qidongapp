package com.rainy256.qidongapp;

import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.InvalidKeyException;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;

@CapacitorPlugin(name="SecureSession")
public class SecureSessionPlugin extends Plugin {
    private static final String ALIAS = "qidongapp.session.v1";
    private static final String PREF = "qidong_secure_session";

    private SharedPreferences prefs() { return getContext().getSharedPreferences(PREF, 0); }
    private static KeyStore openStore() throws GeneralSecurityException, IOException {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        return store;
    }

    // Read-only: a restored record with a missing or unusable key is not a new login.
    private static SecretKey existingKey(KeyStore store) throws GeneralSecurityException {
        return SessionKeyRecovery.readKey(store, ALIAS);
    }

    private static SecretKey generateKey() throws GeneralSecurityException {
        KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        kg.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256).build());
        return kg.generateKey();
    }

    private static void prepareRecoveryKey() throws GeneralSecurityException, IOException {
        KeyStore store = openStore();
        SessionKeyRecovery.prepare(new SessionKeyRecovery.Keys() {
            public SecretKey read() throws GeneralSecurityException { return existingKey(store); }
            public void delete() throws GeneralSecurityException { store.deleteEntry(ALIAS); }
            public SecretKey create() throws GeneralSecurityException { return generateKey(); }
        }, KeyPermanentlyInvalidatedException.class);
    }

    private void clearRecord() throws IOException {
        if (!prefs().edit().remove("cipher").remove("iv").commit()) throw new IOException();
    }

    @PluginMethod public void get(PluginCall call) {
        try {
            SharedPreferences p = prefs();
            JSObject out = new JSObject();
            if (p.contains("cipher") || p.contains("iv")) {
                String ciphertext = p.getString("cipher", null), iv = p.getString("iv", null);
                if (ciphertext == null || iv == null) throw new GeneralSecurityException();
                SecretKey key = existingKey(openStore());
                if (key == null) throw new InvalidKeyException();
                byte[] raw = SessionKeyRecovery.decrypt(key, Base64.decode(iv, Base64.NO_WRAP),
                    Base64.decode(ciphertext, Base64.NO_WRAP));
                String token = new String(raw, StandardCharsets.UTF_8);
                if (!token.matches("[a-f0-9]{64}")) throw new GeneralSecurityException();
                out.put("token", token);
            }
            call.resolve(out);
        } catch (Exception e) { call.reject("Secure session unavailable"); }
    }

    @PluginMethod public void set(PluginCall call) {
        try {
            String token = call.getString("token");
            if (token == null || !token.matches("[a-f0-9]{64}")) { call.reject("Invalid session"); return; }
            SecretKey key = existingKey(openStore());
            Cipher c = SessionKeyRecovery.encryptor(key == null ? generateKey() : key);
            String encrypted = Base64.encodeToString(c.doFinal(token.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
            if (!prefs().edit().putString("cipher", encrypted)
                    .putString("iv", Base64.encodeToString(c.getIV(), Base64.NO_WRAP)).commit()) throw new IOException();
            call.resolve();
        } catch (Exception e) { call.reject("Secure session write failed"); }
    }

    @PluginMethod public void clear(PluginCall call) {
        try { clearRecord(); call.resolve(); }
        catch (Exception e) { call.reject("Secure session clear failed"); }
    }

    @PluginMethod public void resetLocal(PluginCall call) {
        if (!Boolean.TRUE.equals(call.getBoolean("confirmed"))) { call.reject("Confirmation required"); return; }
        try {
            prepareRecoveryKey();
            clearRecord();
            call.resolve();
        } catch (Exception e) { call.reject("Secure session recovery failed"); }
    }
}
