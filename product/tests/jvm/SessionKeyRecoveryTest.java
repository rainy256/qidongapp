package com.rainy256.qidongapp;

import java.security.GeneralSecurityException;
import java.security.InvalidKeyException;
import java.security.KeyStore;
import java.security.PublicKey;
import java.security.cert.Certificate;
import java.security.UnrecoverableKeyException;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;

public class SessionKeyRecoveryTest {
    // Android supplies KeyPermanentlyInvalidatedException.class at the call site.
    static class PermanentInvalidation extends InvalidKeyException {}

    static class Keys implements SessionKeyRecovery.Keys {
        SecretKey key;
        GeneralSecurityException readError;
        boolean cannotCreate;
        int deleted, created;
        public SecretKey read() throws GeneralSecurityException {
            if (readError != null) throw readError;
            return key;
        }
        public void delete() { ++deleted; key = null; readError = null; }
        public SecretKey create() throws GeneralSecurityException {
            ++created;
            if (cannotCreate) throw new InvalidKeyException();
            return key = KeyGenerator.getInstance("AES").generateKey();
        }
        void recover() throws GeneralSecurityException {
            SessionKeyRecovery.prepare(this, PermanentInvalidation.class);
        }
    }

    static void check(boolean yes) {
        if (!yes) throw new AssertionError();
    }

    public static void main(String[] args) throws Exception {
        // A certificate entry has no retrievable key; never mistake it for a missing alias.
        KeyStore records = KeyStore.getInstance("JKS");
        records.load(null);
        check(SessionKeyRecovery.readKey(records, "session") == null);
        records.setCertificateEntry("session", new Certificate("X.509") {
            public byte[] getEncoded() { return new byte[0]; }
            public void verify(PublicKey k) {}
            public void verify(PublicKey k, String provider) {}
            public String toString() { return "fixture"; }
            public PublicKey getPublicKey() { return null; }
        });
        try { SessionKeyRecovery.readKey(records, "session"); throw new AssertionError("overwrote certificate entry"); }
        catch (InvalidKeyException expected) { check(records.containsAlias("session")); }

        Keys ks = new Keys();
        ks.recover(); // A confirmed missing key can be created without deleting anything.
        SecretKey first = ks.key;
        check(first != null && ks.deleted == 0 && ks.created == 1);
        ks.recover(); // Good key, damaged record: use the real AES-GCM round trip, keep it.
        check(ks.key == first && ks.deleted == 0 && ks.created == 1);
        for (GeneralSecurityException err : new GeneralSecurityException[] {
            new UnrecoverableKeyException("temporary provider outage"), new InvalidKeyException("locked") }) {
            ks.readError = err;
            try { ks.recover(); throw new AssertionError("unknown failure accepted"); }
            catch (GeneralSecurityException expected) { check(expected == err); }
            check(ks.key == first && ks.deleted == 0 && ks.created == 1);
        }
        ks.readError = new UnrecoverableKeyException("wrapped invalidation");
        ks.readError.initCause(new PermanentInvalidation());
        ks.recover();
        check(ks.key != first && ks.deleted == 1 && ks.created == 2);
        ks.readError = new PermanentInvalidation();
        ks.cannotCreate = true;
        try { ks.recover(); throw new AssertionError("reported success without usable key"); }
        catch (InvalidKeyException expected) { check(ks.key == null && ks.deleted == 2); }
    }
}
