package com.missionbreak56.tetris.savemanager;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.widget.*;
import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;

/** Standalone mobile companion for editing exported Tetris game backups. */
public final class MainActivity extends Activity {
    private static final int OPEN_BACKUP=10, SAVE_BACKUP=11, COMPARE_BACKUP=12, RESTORE_BACKUP=13;
    private final int bg=Color.rgb(16,20,29), panel=Color.rgb(27,34,47), panel2=Color.rgb(35,44,59);
    private final int text=Color.rgb(240,244,250), muted=Color.rgb(156,169,188), teal=Color.rgb(54,214,197);
    private final ArrayDeque<String> undo=new ArrayDeque<>();
    private LinearLayout page, content, profileCard;
    private TextView fileLabel, profileInfo, status;
    private Spinner profiles;
    private SaveCodec doc;
    private Uri openedUri;
    private String selectedProfile;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(bg); getWindow().setNavigationBarColor(bg);
        getWindow().getDecorView().setSystemUiVisibility(0);
        buildScreen();
        refresh();
    }

    private void buildScreen() {
        page=new LinearLayout(this); page.setOrientation(LinearLayout.VERTICAL); page.setBackgroundColor(bg);
        LinearLayout header=new LinearLayout(this); header.setOrientation(LinearLayout.VERTICAL); header.setPadding(dp(20),dp(18),dp(20),dp(14));
        TextView brand=label("TETRIS  /  SAVE MANAGER",18,text,true); header.addView(brand);
        TextView sub=label("EDITOR DE BACKUPS",11,teal,true); LinearLayout.LayoutParams sp=new LinearLayout.LayoutParams(-1,-2);sp.topMargin=dp(4);header.addView(sub,sp);
        LinearLayout blocks=new LinearLayout(this);blocks.setOrientation(LinearLayout.HORIZONTAL);blocks.setGravity(Gravity.CENTER_VERTICAL);
        int[] colors={0xff31c9bd,0xffed6685,0xfff0c45c,0xff7d8cff,0xffa47be8,0xff55b9ed,0xfff18b50};
        for(int c:colors){View v=new View(this);GradientDrawable gd=new GradientDrawable();gd.setColor(c);gd.setCornerRadius(dp(3));v.setBackground(gd);LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(dp(18),dp(7));lp.rightMargin=dp(5);blocks.addView(v,lp);}
        LinearLayout.LayoutParams bp=new LinearLayout.LayoutParams(-1,dp(8));bp.topMargin=dp(12);header.addView(blocks,bp);
        page.addView(header);
        ScrollView scroll=new ScrollView(this);scroll.setFillViewport(true);
        content=new LinearLayout(this);content.setOrientation(LinearLayout.VERTICAL);content.setPadding(dp(16),dp(4),dp(16),dp(28));scroll.addView(content);
        page.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        status=label("Abra um backup JSON ou TMB exportado pelo jogo.",12,muted,false);
        status.setPadding(dp(18),dp(10),dp(18),dp(12));page.addView(status);
        setContentView(page);
    }

    private void refresh() {
        content.removeAllViews();
        card(content,"ARQUIVO", "Os dados são processados localmente no aparelho.");
        LinearLayout actions=row(content);
        button(actions,"ABRIR BACKUP",teal,()->openPicker(OPEN_BACKUP));
        button(actions,"COMPARAR",panel2,()->openPicker(COMPARE_BACKUP));
        LinearLayout saveRow=row(content);
        button(saveRow,"EXPORTAR CÓPIA",panel2,()->savePicker());
        button(saveRow,"DESFAZER",panel2,()->undo());
        fileLabel=label(doc==null?"Nenhum backup aberto":("Formato "+doc.kind.toUpperCase(LocaleHolder.ROOT)+" • "+(doc.encrypted?"protegido por senha":"sem criptografia")),12,muted,false);
        content.addView(fileLabel);
        if(doc==null) {
            card(content,"COMO COMEÇAR","1. No Tetris, abra Configurações → Backup e restauração.\n2. Exporte o backup para o armazenamento do celular.\n3. Abra o arquivo aqui, edite e exporte uma cópia.\n4. Importe a cópia pelo próprio jogo.");
            card(content,"PRIVACIDADE","Sem login, sem anúncios, sem telemetria e sem acesso amplo ao armazenamento. O seletor de documentos do Android concede acesso somente aos arquivos escolhidos.");
            return;
        }
        try {
            JSONObject summary=doc.validate();
            JSONArray rows=summary.getJSONArray("profiles");
            ArrayList<String> names=new ArrayList<>(),ids=new ArrayList<>();
            for(int i=0;i<rows.length();i++){JSONObject p=rows.getJSONObject(i);ids.add(p.getString("id"));names.add(p.getString("name")+"  ·  "+p.getString("id"));}
            if(selectedProfile==null||!ids.contains(selectedProfile))selectedProfile=summary.optString("current",ids.get(0));
            int idx=Math.max(0,ids.indexOf(selectedProfile));
            card(content,"PERFIL ATIVO","Selecione qual perfil será alterado. As mudanças não são gravadas até exportar o arquivo.");
            profiles=new Spinner(this);
            ArrayAdapter<String> adapter=new ArrayAdapter<>(this,android.R.layout.simple_spinner_dropdown_item,names);
            profiles.setAdapter(adapter);profiles.setSelection(idx);
            profiles.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener(){
                public void onNothingSelected(android.widget.AdapterView<?> p){}
                public void onItemSelected(android.widget.AdapterView<?> p,View v,int pos,long id){selectedProfile=ids.get(pos);showProfileInfo();}
            });
            content.addView(profiles);
            profileInfo=label("",13,text,false);profileInfo.setPadding(0,dp(10),0,dp(10));content.addView(profileInfo);
            showProfileInfo();
            card(content,"ESTRELAS","Adicione qualquer quantidade de estrelas. O editor registra a recompensa no formato do jogo.");
            LinearLayout starRow=row(content);
            button(starRow,"+100",panel2,()->addStars(100));button(starRow,"+500",panel2,()->addStars(500));
            LinearLayout starRow2=row(content);
            button(starRow2,"+1.000",panel2,()->addStars(1000));button(starRow2,"+10.000",panel2,()->addStars(10000));
            button(content,"QUANTIDADE PERSONALIZADA",teal,()->customStars());
            card(content,"PROGRESSO E CONQUISTAS","Edite métricas já existentes, libere itens específicos ou aplique o desbloqueio completo.");
            button(content,"EDITAR PROGRESSO",panel2,()->editProgress());
            button(content,"DESBLOQUEIOS SELETIVOS",panel2,()->selectiveUnlock());
            button(content,"LIBERAR TUDO",panel2,()->unlockAll());
            card(content,"RESTAURAÇÃO","Carregue outro backup para substituir os dados em memória. O arquivo original não é alterado.");
            button(content,"CARREGAR VERSÃO ANTERIOR",panel2,()->openPicker(RESTORE_BACKUP));
            card(content,"SEGURANÇA","O app mantém até 50 etapas para desfazer. A exportação cria um novo arquivo; o backup original permanece intacto.");
        } catch(Exception e) { card(content,"ERRO AO LER BACKUP",e.getMessage()); }
    }

    private void showProfileInfo() {
        if(doc==null||profileInfo==null||selectedProfile==null)return;
        try {
            JSONObject p=doc.data.getJSONObject("profiles").getJSONObject(selectedProfile);
            JSONObject stats=new JSONObject(p.optString("stats","{}"));
            JSONObject all=stats.optJSONObject("all");if(all==null)all=new JSONObject();
            JSONObject ach=new JSONObject(p.optString("achv","{}"));
            JSONArray themes=new JSONArray(p.optString("themes","[]"));
            profileInfo.setText("Partidas: "+all.optLong("games",0)+"   •   Melhor pontuação: "+all.optLong("bestScore",0)+"\nConquistas: "+ach.length()+"   •   Temas registrados: "+themes.length());
        }catch(Exception ignored){}
    }

    private void openPicker(int request) {
        Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT);i.addCategory(Intent.CATEGORY_OPENABLE);i.setType("*/*");
        i.putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"application/json","application/octet-stream","text/plain"});
        startActivityForResult(i,request);
    }

    @Override protected void onActivityResult(int req,int result,Intent data) {
        super.onActivityResult(req,result,data);if(result!=RESULT_OK||data==null||data.getData()==null)return;
        Uri uri=data.getData();
        try {
            if(req==SAVE_BACKUP){exportTo(uri);return;}
            byte[] bytes=read(uri);
            if(req==OPEN_BACKUP)load(bytes,uri);
            else if(req==COMPARE_BACKUP)compare(bytes);
            else if(req==RESTORE_BACKUP)restore(bytes);
        } catch(Exception e){showError(e.getMessage());}
    }

    private byte[] read(Uri uri)throws Exception {
        try(InputStream in=getContentResolver().openInputStream(uri);ByteArrayOutputStream out=new ByteArrayOutputStream()){
            if(in==null)throw new Exception("Não foi possível abrir o arquivo.");
            byte[] b=new byte[8192];int n,total=0;
            while((n=in.read(b))>0){total+=n;if(total>SaveCodec.MAX_BYTES)throw new Exception("Arquivo excede o limite de 9 MB.");out.write(b,0,n);}
            return out.toByteArray();
        }
    }

    private void load(byte[] bytes,Uri uri)throws Exception {
        try { doc=SaveCodec.open(bytes,null); }
        catch(SaveCodec.PasswordNeededException need) {
            EditText input=editText("Senha do backup TMB",true);
            new AlertDialog.Builder(this).setTitle("Backup protegido").setMessage("Digite a senha para descriptografar este arquivo.").setView(input)
                .setNegativeButton("Cancelar",null).setPositiveButton("Abrir",(d,w)->{
                    try{doc=SaveCodec.open(bytes,input.getText().toString());openedUri=uri;selectedProfile=null;undo.clear();refresh();status.setText("Backup aberto com sucesso.");}
                    catch(Exception e){showError("Não foi possível abrir: senha incorreta ou arquivo inválido.");}
                }).show();return;
        }
        openedUri=uri;selectedProfile=null;undo.clear();refresh();status.setText("Backup aberto e validado.");
    }

    private void savePicker() {
        if(doc==null){showError("Abra um backup primeiro.");return;}
        try {
            Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT);i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType("json".equals(doc.kind)?"application/json":"application/octet-stream");
            i.putExtra(Intent.EXTRA_TITLE,"tetris-backup-editado."+("json".equals(doc.kind)?"json":"tmb"));
            startActivityForResult(i,SAVE_BACKUP);
        } catch(Exception e){showError(e.getMessage());}
    }

    private void exportTo(Uri uri) {
        try(OutputStream out=getContentResolver().openOutputStream(uri,"w")){
            if(out==null)throw new Exception("Não foi possível gravar no destino.");
            out.write(doc.encode());out.flush();status.setText("Backup exportado. Importe-o pelo menu de backup do Tetris.");undo.clear();
        }catch(Exception e){showError("Falha ao exportar: "+e.getMessage());}
    }

    private void mutate()throws Exception {
        if(doc==null||selectedProfile==null)throw new Exception("Abra um backup e selecione um perfil.");
        undo.push(doc.data.toString());while(undo.size()>50)undo.removeLast();
    }

    private void undo() {
        if(doc==null||undo.isEmpty()){status.setText("Não há alterações para desfazer.");return;}
        try{doc.data=new JSONObject(undo.pop());refresh();status.setText("Última alteração desfeita.");}
        catch(Exception e){showError(e.getMessage());}
    }

    private void addStars(long amount) {
        try {
            mutate();JSONObject p=profile();JSONObject rewards=new JSONObject(p.optString("rewards","{}"));
            JSONObject spent=new JSONObject(p.optString("spent","{}"));long earned=0,spentTotal=0;
            Iterator<String> it=rewards.keys();while(it.hasNext()){Object v=rewards.opt(it.next());if(v instanceof JSONObject)earned+=((JSONObject)v).optLong("n",0);}
            for(int i=0;i<SaveCodec.STAR_KEYS.length;i++)if(spent.has(SaveCodec.STAR_KEYS[i]))spentTotal+=SaveCodec.STAR_COSTS[i];
            if(amount<1||amount>9007199254740991L||earned>9007199254740991L-amount)throw new Exception("Quantidade excede o limite numérico seguro.");
            int index=1;while(rewards.has("save_manager_manual_"+index))index++;
            rewards.put("save_manager_manual_"+index,new JSONObject().put("n",amount).put("t",System.currentTimeMillis()));
            p.put("rewards",rewards.toString());refresh();
            status.setText("Adicionadas "+amount+" estrelas. Saldo estimado: "+Math.max(0,earned+amount-spentTotal)+".");
        }catch(Exception e){showError(e.getMessage());}
    }

    private void customStars() {
        EditText input=editText("Quantidade inteira positiva",false);
        new AlertDialog.Builder(this).setTitle("Adicionar estrelas").setMessage("Informe quantas estrelas deseja adicionar.").setView(input)
            .setNegativeButton("Cancelar",null).setPositiveButton("Adicionar",(d,w)->{
                String v=input.getText().toString().trim();
                try{long n=Long.parseLong(v);if(n<1||n>9007199254740991L)throw new NumberFormatException();addStars(n);}
                catch(Exception e){showError("Informe um número inteiro positivo válido.");}
            }).show();
    }

    private void unlockAll() {
        new AlertDialog.Builder(this).setTitle("Liberar tudo").setMessage("Serão liberadas 30 conquistas, 8 temas e 5 skins conhecidos pelo jogo. Estatísticas e histórico de partidas não serão inventados.")
            .setNegativeButton("Cancelar",null).setPositiveButton("Liberar",(d,w)->applyUnlock(SaveCodec.ACHIEVEMENTS,SaveCodec.UNLOCKS)).show();
    }

    private void selectiveUnlock() {
        String[] all=new String[SaveCodec.ACHIEVEMENTS.length+SaveCodec.UNLOCKS.length];
        boolean[] checked=new boolean[all.length];
        for(int i=0;i<SaveCodec.ACHIEVEMENTS.length;i++)all[i]="Conquista · "+SaveCodec.ACHIEVEMENTS[i];
        for(int i=0;i<SaveCodec.UNLOCKS.length;i++)all[SaveCodec.ACHIEVEMENTS.length+i]="Tema/skin · "+SaveCodec.UNLOCKS[i];
        new AlertDialog.Builder(this).setTitle("Escolha o que liberar").setMultiChoiceItems(all,checked,(d,w,c)->checked[w]=c)
            .setNegativeButton("Cancelar",null).setPositiveButton("Aplicar",(d,w)->{
                ArrayList<String>a=new ArrayList<>(),u=new ArrayList<>();
                for(int i=0;i<checked.length;i++)if(checked[i]){if(i<SaveCodec.ACHIEVEMENTS.length)a.add(SaveCodec.ACHIEVEMENTS[i]);else u.add(SaveCodec.UNLOCKS[i-SaveCodec.ACHIEVEMENTS.length]);}
                applyUnlock(a.toArray(new String[0]),u.toArray(new String[0]));
            }).show();
    }

    private void applyUnlock(String[] achievements,String[] unlocks) {
        try {
            mutate();JSONObject p=profile(),ach=new JSONObject(p.optString("achv","{}")),rewards=new JSONObject(p.optString("rewards","{}")),spent=new JSONObject(p.optString("spent","{}"));
            long now=System.currentTimeMillis();
            for(String key:achievements)if(!ach.has(key))ach.put(key,now);
            for(int i=0;i<SaveCodec.REWARD_ACH.length;i++)for(String key:achievements)if(key.equals(SaveCodec.REWARD_ACH[i])&&!rewards.has(SaveCodec.REWARD_IDS[i]))rewards.put(SaveCodec.REWARD_IDS[i],new JSONObject().put("n",SaveCodec.REWARD_AMOUNTS[i]).put("t",now));
            for(String key:unlocks)if(!spent.has(key))spent.put(key,now);
            p.put("achv",ach.toString()).put("rewards",rewards.toString()).put("spent",spent.toString());
            refresh();status.setText("Desbloqueios aplicados. Exporte o backup para gravar.");
        }catch(Exception e){showError(e.getMessage());}
    }

    private void editProgress() {
        try {
            JSONObject stats=new JSONObject(profile().optString("stats","{}"));
            ArrayList<Metric> metrics=new ArrayList<>();collect(stats,new ArrayList<>(),metrics);
            if(metrics.isEmpty()){showError("Este perfil não possui métricas numéricas editáveis em stats.");return;}
            String[] names=new String[metrics.size()];for(int i=0;i<names.length;i++)names[i]=metrics.get(i).path+"  =  "+metrics.get(i).value;
            new AlertDialog.Builder(this).setTitle("Métrica existente").setItems(names,(d,which)->editMetric(metrics.get(which))).setNegativeButton("Fechar",null).show();
        }catch(Exception e){showError("Estatísticas inválidas: "+e.getMessage());}
    }

    private void editMetric(Metric m) {
        EditText input=editText(String.valueOf(m.value),false);
        new AlertDialog.Builder(this).setTitle("Editar "+m.path).setMessage("Somente valores numéricos existentes podem ser alterados.").setView(input)
            .setNegativeButton("Cancelar",null).setPositiveButton("Aplicar",(d,w)->{
                try{
                    double n=Double.parseDouble(input.getText().toString().trim());if(n<0||Double.isNaN(n)||Double.isInfinite(n)||n>9007199254740991d)throw new Exception("Valor inválido.");
                    mutate();JSONObject stats=new JSONObject(profile().optString("stats","{}"));setPath(stats,m.parts,n);profile().put("stats",stats.toString());refresh();status.setText("Progresso alterado. Exporte para gravar.");
                }catch(Exception e){showError(e.getMessage());}
            }).show();
    }

    private static final class Metric {String path;double value;ArrayList<String> parts;Metric(String p,double v,ArrayList<String>x){path=p;value=v;parts=x;}}
    private void collect(Object node,ArrayList<String> path,List<Metric> out)throws Exception {
        if(node instanceof JSONObject){JSONObject o=(JSONObject)node;Iterator<String> it=o.keys();while(it.hasNext()){String k=it.next();ArrayList<String> p=new ArrayList<>(path);p.add(k);collect(o.get(k),p,out);}}
        else if(node instanceof JSONArray){JSONArray a=(JSONArray)node;for(int i=0;i<a.length();i++){ArrayList<String>p=new ArrayList<>(path);p.add(String.valueOf(i));collect(a.get(i),p,out);}}
        else if(node instanceof Number){StringBuilder b=new StringBuilder();for(String x:path){if(b.length()>0)b.append('.');b.append(x);}out.add(new Metric(b.toString(),((Number)node).doubleValue(),new ArrayList<>(path)));}
    }
    private void setPath(Object node,List<String> path,double value)throws Exception {
        Object current=node;
        for(int i=0;i<path.size()-1;i++){String k=path.get(i);current=current instanceof JSONObject?((JSONObject)current).get(k):((JSONArray)current).get(Integer.parseInt(k));}
        String last=path.get(path.size()-1);Object old=current instanceof JSONObject?((JSONObject)current).get(last):((JSONArray)current).get(Integer.parseInt(last));
        if(!(old instanceof Number))throw new Exception("O campo selecionado não é numérico.");
        Object next=Math.floor(value)==value?(Object)(long)value:value;
        if(current instanceof JSONObject)((JSONObject)current).put(last,next);else ((JSONArray)current).put(Integer.parseInt(last),next);
    }

    private void compare(byte[] bytes)throws Exception {
        SaveCodec other;
        try{other=SaveCodec.open(bytes,null);}
        catch(SaveCodec.PasswordNeededException e){showError("O comparador ainda não abre backups TMB protegidos por senha. Desbloqueie o arquivo primeiro.");return;}
        if(doc==null){showError("Abra o primeiro backup antes de comparar.");return;}
        ArrayList<String> differences=new ArrayList<>();
        JSONObject a=doc.data.optJSONObject("profiles"),b=other.data.optJSONObject("profiles");
        Iterator<String> ids=a.keys();while(ids.hasNext()){String id=ids.next();JSONObject left=a.optJSONObject(id),right=b.optJSONObject(id);if(right==null){differences.add(id+": perfil ausente no segundo save");continue;}
            Iterator<String> keys=left.keys();while(keys.hasNext()){String k=keys.next();if(!left.optString(k).equals(right.optString(k)))differences.add(id+" / "+k);}
        }
        ids=b.keys();while(ids.hasNext()){String id=ids.next();if(!a.has(id))differences.add(id+": perfil novo no segundo save");}
        StringBuilder diffText=new StringBuilder();for(int i=0;i<Math.min(80,differences.size());i++){if(diffText.length()>0)diffText.append("\n");diffText.append(differences.get(i));}String msg=differences.isEmpty()?"Os backups não apresentam diferenças nos perfis.":diffText.toString()+(differences.size()>80?"\n… e mais "+(differences.size()-80)+" diferenças.":"");
        new AlertDialog.Builder(this).setTitle("Comparação: "+differences.size()+" diferenças").setMessage(msg).setPositiveButton("OK",null).show();
    }

    private void restore(byte[] bytes)throws Exception {
        SaveCodec restored;
        try{restored=SaveCodec.open(bytes,null);}
        catch(SaveCodec.PasswordNeededException e){showError("Para restaurar, abra primeiro o backup protegido e depois use a versão descriptografada.");return;}
        new AlertDialog.Builder(this).setTitle("Carregar versão anterior").setMessage("Substituir os dados atualmente abertos pelo conteúdo deste backup? O arquivo original não será modificado.")
            .setNegativeButton("Cancelar",null).setPositiveButton("Restaurar",(d,w)->{
                try{mutate();doc.data=restored.data;doc.outer=restored.outer;doc.kind=restored.kind;doc.encrypted=restored.encrypted;doc.password=restored.password;selectedProfile=null;refresh();status.setText("Versão anterior carregada. Exporte para salvar.");}
                catch(Exception e){showError(e.getMessage());}
            }).show();
    }

    private JSONObject profile()throws Exception{return doc.data.getJSONObject("profiles").getJSONObject(selectedProfile);}
    private void card(LinearLayout parent,String title,String body) {
        LinearLayout c=new LinearLayout(this);c.setOrientation(LinearLayout.VERTICAL);c.setPadding(dp(14),dp(12),dp(14),dp(12));c.setBackground(round(panel,dp(12)));
        TextView t=label(title,11,teal,true);c.addView(t);
        TextView b=label(body,13,muted,false);LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);lp.topMargin=dp(7);c.addView(b,lp);
        LinearLayout.LayoutParams cp=new LinearLayout.LayoutParams(-1,-2);cp.topMargin=dp(10);cp.bottomMargin=dp(4);parent.addView(c,cp);
    }
    private LinearLayout row(LinearLayout parent){LinearLayout r=new LinearLayout(this);r.setOrientation(LinearLayout.HORIZONTAL);r.setGravity(Gravity.CENTER_VERTICAL);LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);lp.topMargin=dp(7);parent.addView(r,lp);return r;}
    private void button(LinearLayout parent,String title,int color,Runnable action) {
        TextView b=label(title,12,color==teal?bg:text,true);b.setGravity(Gravity.CENTER);b.setPadding(dp(10),dp(13),dp(10),dp(13));b.setBackground(round(color,dp(9)));b.setOnClickListener(v->action.run());
        LinearLayout.LayoutParams lp=parent.getOrientation()==LinearLayout.HORIZONTAL?new LinearLayout.LayoutParams(0,-2,1):new LinearLayout.LayoutParams(-1,-2);lp.rightMargin=dp(5);lp.bottomMargin=dp(3);parent.addView(b,lp);
    }
    private TextView label(String value,int size,int color,boolean bold){TextView t=new TextView(this);t.setText(value);t.setTextSize(size);t.setTextColor(color);if(bold)t.setTypeface(Typeface.DEFAULT,Typeface.BOLD);return t;}
    private GradientDrawable round(int color,int radius){GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(radius);return d;}
    private int dp(int n){return (int)(n*getResources().getDisplayMetrics().density+0.5f);}
    private EditText editText(String hint,boolean password){EditText e=new EditText(this);e.setSingleLine(true);e.setHint(hint);e.setTextColor(text);e.setHintTextColor(muted);e.setPadding(dp(12),dp(8),dp(12),dp(8));e.setInputType(password?InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD:InputType.TYPE_CLASS_TEXT|InputType.TYPE_NUMBER_FLAG_DECIMAL|InputType.TYPE_NUMBER_FLAG_SIGNED);return e;}
    private void showError(String msg){new AlertDialog.Builder(this).setTitle("Tetris Save Manager").setMessage(msg==null?"Ocorreu um erro.":msg).setPositiveButton("OK",null).show();}
    private static final class LocaleHolder {static final java.util.Locale ROOT=java.util.Locale.ROOT;}
}