package com.missionbreak56.tetris.savemanager;

import android.util.Base64;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.Normalizer;
import java.util.Iterator;
import java.util.Locale;
import java.util.UUID;

import javax.crypto.AEADBadTagException;
import javax.crypto.Cipher;
import javax.crypto.SecretKey;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;

/** Parser/serializer for the Tetris JSON v1 and TMB v2 backup formats. */
final class SaveCodec {
    static final int MAX_BYTES = 9_000_000;
    static final String[] ACHIEVEMENTS = {
        "first_game","games_10","games_50","time_1h","first_tetris","tetris_5","tetris_25",
        "first_tspin","tspin_5","tspin_25","lines_100","lines_500","lines_1000","lines_2000",
        "lines_5000","level_5","level_10","level_20","combo_4","combo_5","combo_8","perfect",
        "score_10k","score_100k","sprint","daily_1","daily_7","versus_win","tourney_win","online_win"
    };
    static final String[] UNLOCKS = {
        "theme:4","theme:5","theme:6","theme:7","theme:8","theme:9","theme:10","theme:11",
        "skin:glass","skin:pixel","skin:outline","skin:candy","skin:metal"
    };
    static final String[] REWARD_IDS = {
        "m_games_10","m_games_50","m_time_1h","m_tetris_5","m_tetris_25","m_tspin_5","m_tspin_25",
        "m_lines_100","m_lines_500","m_lines_2000","m_level_10","m_combo_5","m_perfect_1",
        "m_sprint_1","m_daily_1","m_daily_7"
    };
    static final String[] REWARD_ACH = {
        "games_10","games_50","time_1h","tetris_5","tetris_25","tspin_5","tspin_25",
        "lines_100","lines_500","lines_2000","level_10","combo_5","perfect","sprint","daily_1","daily_7"
    };
    static final int[] REWARD_AMOUNTS = {1,2,2,1,2,1,2,1,2,3,2,1,3,2,1,3};
    static final String[] STAR_KEYS = {
        "theme:4","theme:5","theme:6","theme:7","theme:8","theme:9","theme:10","theme:11",
        "skin:glass","skin:pixel","skin:outline","skin:candy","skin:metal"
    };
    static final int[] STAR_COSTS = {2,2,2,4,3,3,3,3,3,2,2,3,4};

    JSONObject data;
    JSONObject outer;
    String kind;
    boolean encrypted;
    String password;

    static SaveCodec open(byte[] raw, String password) throws Exception {
        if (raw == null || raw.length == 0 || raw.length > MAX_BYTES) throw new Exception("Arquivo vazio ou maior que o limite de 9 MB.");
        JSONObject o = new JSONObject(new String(raw, StandardCharsets.UTF_8).replace("\uFEFF", ""));
        SaveCodec doc = new SaveCodec();
        doc.outer = o;
        if ("tetris-backup".equals(o.optString("type")) && "tetris".equals(o.optString("app"))) {
            if (o.optInt("v", -1) != 1) throw new Exception("Versão JSON não suportada.");
            JSONObject d = o.optJSONObject("data");
            if (d == null) throw new Exception("Backup incompleto.");
            String sum = fnv1a(d.toString());
            if (!sum.equalsIgnoreCase(o.optString("sum"))) throw new Exception("Checksum FNV não confere. O arquivo pode estar alterado.");
            doc.kind = "json";
            doc.data = d;
            doc.validate();
            return doc;
        }
        if (!"TMB".equals(o.optString("format")) || !"tetris".equals(o.optString("app")) || o.optInt("fv", -1) != 2)
            throw new Exception("Formato não reconhecido. Selecione um backup JSON ou TMB do Tetris.");
        String scope = o.optString("scope");
        if (!"all".equals(scope) && !"profile".equals(scope)) throw new Exception("Escopo TMB inválido.");
        byte[] body = Base64.decode(o.getString("body"), Base64.DEFAULT);
        String expected = sha256(concat(aad(o), body));
        if (!constantTime(expected, o.optString("sha256"))) throw new Exception("Checksum SHA-256 TMB não confere.");
        JSONObject enc = o.optJSONObject("enc");
        byte[] plain;
        if (enc == null || o.isNull("enc")) {
            plain = body;
        } else {
            if (!"AES-256-GCM".equals(enc.optString("alg")) || !"PBKDF2-HMAC-SHA256".equals(enc.optString("kdf")))
                throw new Exception("Criptografia TMB não suportada.");
            int iterations = enc.optInt("iter", -1);
            if (iterations < 100000 || iterations > 3000000) throw new Exception("Parâmetros PBKDF2 inválidos.");
            if (password == null) throw new PasswordNeededException();
            byte[] salt = Base64.decode(enc.getString("salt"), Base64.DEFAULT);
            byte[] iv = Base64.decode(enc.getString("iv"), Base64.DEFAULT);
            if (salt.length != 16 || iv.length != 12) throw new Exception("Salt ou IV inválido.");
            PBEKeySpec spec = new PBEKeySpec(Normalizer.normalize(password, Normalizer.Form.NFKC).toCharArray(), salt, iterations, 256);
            SecretKey tmp = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec);
            SecretKeySpec key = new SecretKeySpec(tmp.getEncoded(), "AES");
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
            cipher.updateAAD(aad(o));
            plain = cipher.doFinal(body);
            doc.encrypted = true;
            doc.password = password;
        }
        JSONObject payload = new JSONObject(new String(plain, StandardCharsets.UTF_8));
        if (!"tetris-backup-data".equals(payload.optString("type")) || !scope.equals(payload.optString("scope")))
            throw new Exception("Conteúdo TMB inválido.");
        doc.data = payload.optJSONObject("data");
        if (doc.data == null) throw new Exception("Dados TMB ausentes.");
        doc.kind = "tmb";
        doc.validate();
        return doc;
    }

    byte[] encode() throws Exception {
        validate();
        if ("json".equals(kind)) {
            JSONObject result = new JSONObject(outer.toString());
            result.put("data", data);
            result.put("sum", fnv1a(data.toString()));
            return result.toString().getBytes(StandardCharsets.UTF_8);
        }
        JSONObject h = new JSONObject();
        String[] fields = {"fv","app","appVersion","engine","created","scope"};
        for (String field : fields) h.put(field, outer.get(field));
        h.put("format", "TMB");
        JSONObject enc = null;
        byte[] plain = new JSONObject()
            .put("type","tetris-backup-data")
            .put("scope",h.getString("scope"))
            .put("profile", "all".equals(h.getString("scope")) ? JSONObject.NULL : validate().getJSONArray("profiles").getJSONObject(0).getString("id"))
            .put("data",data).toString().getBytes(StandardCharsets.UTF_8);
        byte[] body;
        if (encrypted) {
            JSONObject oldEnc = outer.getJSONObject("enc");
            int iterations = oldEnc.optInt("iter", 310000);
            byte[] salt = new byte[16], iv = new byte[12];
            java.security.SecureRandom random = new java.security.SecureRandom();
            random.nextBytes(salt); random.nextBytes(iv);
            enc = new JSONObject().put("alg","AES-256-GCM").put("kdf","PBKDF2-HMAC-SHA256")
                .put("iter",iterations).put("salt",Base64.encodeToString(salt,Base64.NO_WRAP))
                .put("iv",Base64.encodeToString(iv,Base64.NO_WRAP));
            h.put("enc",enc);
            JSONObject aadHeader = new JSONObject(h.toString());
            aadHeader.put("format","TMB");
            PBEKeySpec spec = new PBEKeySpec(Normalizer.normalize(password == null ? "" : password, Normalizer.Form.NFKC).toCharArray(),salt,iterations,256);
            SecretKey tmp = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE,new SecretKeySpec(tmp.getEncoded(),"AES"),new GCMParameterSpec(128,iv));
            cipher.updateAAD(aad(aadHeader));
            body = cipher.doFinal(plain);
        } else {
            h.put("enc",JSONObject.NULL);
            body = plain;
        }
        JSONObject result = new JSONObject(h.toString());
        result.put("body",Base64.encodeToString(body,Base64.NO_WRAP));
        result.put("sha256",sha256(concat(aad(result),body)));
        return result.toString().getBytes(StandardCharsets.UTF_8);
    }

    JSONObject validate() throws Exception {
        JSONObject global = data.optJSONObject("global");
        JSONObject profiles = data.optJSONObject("profiles");
        if (global == null || profiles == null) throw new Exception("Estrutura do backup incompleta.");
        JSONObject state = new JSONObject(global.optString("profiles","{}"));
        JSONArray rows = state.optJSONArray("list");
        if (rows == null || rows.length() < 1 || rows.length() > 5) throw new Exception("O backup deve conter de 1 a 5 perfis.");
        for (int i=0;i<rows.length();i++) {
            JSONObject row = rows.optJSONObject(i);
            if (row == null || !row.optString("id").matches("p\\d+") || row.optString("name").trim().isEmpty())
                throw new Exception("Perfil inválido.");
            if (!profiles.has(row.optString("id"))) throw new Exception("Dados de perfil ausentes.");
        }
        Iterator<String> ids = profiles.keys();
        while (ids.hasNext()) {
            String id=ids.next(); JSONObject profile=profiles.optJSONObject(id);
            if (profile==null) throw new Exception("Dados de perfil inválidos.");
            Iterator<String> keys=profile.keys();
            while(keys.hasNext()) {
                String key=keys.next(); Object value=profile.get(key);
                if (!(value instanceof String)) throw new Exception("Valor inválido em "+key);
                String v=(String)value;
                if (v.length()>2_500_000) throw new Exception("Campo grande demais: "+key);
                if (isJsonKey(key)) new JSONTokener(v).nextValue();
            }
        }
        return new JSONObject().put("profiles",rows).put("current",state.optString("current",rows.getJSONObject(0).getString("id")));
    }

    private static boolean isJsonKey(String k) {
        String[] keys={"stats","history","achv","rewards","daily","tut","ctl","themes","replays","custom","tourney","tourneyWins","vibMap","spent","h2h","ghost"};
        for(String x:keys)if(x.equals(k))return true; return false;
    }
    static String fnv1a(String s) {
        long h=2166136261L;
        for(int i=0;i<s.length();i++) { h ^= s.charAt(i); h=(h*16777619L)&0xffffffffL; }
        return Long.toHexString(h);
    }
    private static byte[] aad(JSONObject h) throws Exception {
        JSONObject e=h.optJSONObject("enc");
        String ep="-";
        if(e!=null) ep=e.getString("alg")+":"+e.getString("kdf")+":"+e.getInt("iter")+":"+e.getString("salt")+":"+e.getString("iv");
        String v="TMB|"+h.get("fv")+"|"+h.get("app")+"|"+h.get("appVersion")+"|"+h.get("engine")+"|"+h.get("created")+"|"+h.get("scope")+"|"+ep;
        return v.getBytes(StandardCharsets.UTF_8);
    }
    private static String sha256(byte[] bytes) throws Exception {
        byte[] d=MessageDigest.getInstance("SHA-256").digest(bytes); StringBuilder s=new StringBuilder();
        for(byte b:d)s.append(String.format(Locale.US,"%02x",b&255)); return s.toString();
    }
    private static boolean constantTime(String a,String b) {
        return MessageDigest.isEqual(a.getBytes(StandardCharsets.US_ASCII),b.getBytes(StandardCharsets.US_ASCII));
    }
    private static byte[] concat(byte[] a,byte[] b) {
        byte[] out=new byte[a.length+b.length];System.arraycopy(a,0,out,0,a.length);System.arraycopy(b,0,out,a.length,b.length);return out;
    }
    static final class PasswordNeededException extends Exception {}
}