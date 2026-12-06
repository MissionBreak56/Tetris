import json,shutil,tkinter as tk
from datetime import datetime
from pathlib import Path
from tkinter import ttk,filedialog,messagebox,simpledialog
from .core import open_save,PasswordRequired,JSON_KEYS,validate_data
class SaveManagerApp:
 def __init__(self,r):
  self.root=r;r.title("Tetris Save Manager");r.geometry("1020x660");r.minsize(820,540);self.doc=None;self.profile_id=None
  s=ttk.Style()
  try:s.theme_use("vista")
  except tk.TclError:pass
  s.configure("Treeview",rowheight=27,font=("Segoe UI",9))
  top=ttk.Frame(r,padding=12);top.pack(fill="x");ttk.Label(top,text="TETRIS SAVE MANAGER",font=("Segoe UI",16,"bold")).pack(side="left");ttk.Button(top,text="Abrir backup",command=self.open_file).pack(side="right")
  self.path=ttk.Label(r,text="Abra um arquivo .json ou .tmb exportado pelo Tetris.",padding=(14,0));self.path.pack(anchor="w")
  pane=ttk.Panedwindow(r,orient="horizontal");pane.pack(fill="both",expand=True,padx=12,pady=12);left=ttk.Frame(pane,padding=8);right=ttk.Frame(pane,padding=8);pane.add(left,weight=1);pane.add(right,weight=4)
  ttk.Label(left,text="PERFIS",font=("Segoe UI",10,"bold")).pack(anchor="w")
  self.profiles=ttk.Treeview(left,columns=("games","best"),show="tree headings",height=12)
  for col,title,width in [("#0","Perfil",130),("games","Partidas",65),("best","Recorde",85)]:self.profiles.heading(col,text=title);self.profiles.column(col,width=width)
  self.profiles.pack(fill="both",expand=True,pady=8);self.profiles.bind("<<TreeviewSelect>>",self.select_profile)
  self.summary=tk.StringVar(value="Nenhum save carregado.");ttk.Label(left,textvariable=self.summary,wraplength=220).pack(anchor="w")
  ttk.Label(right,text="DADOS DO PERFIL",font=("Segoe UI",10,"bold")).pack(anchor="w")
  self.keys=ttk.Treeview(right,columns=("value","type"),show="tree headings")
  for col,title,width in [("#0","Campo",190),("value","Valor",440),("type","Formato",80)]:self.keys.heading(col,text=title);self.keys.column(col,width=width)
  sb=ttk.Scrollbar(right,orient="vertical",command=self.keys.yview);self.keys.configure(yscrollcommand=sb.set);self.keys.pack(side="left",fill="both",expand=True,pady=8);sb.pack(side="right",fill="y");self.keys.bind("<Double-1>",lambda _e:self.edit())
  foot=ttk.Frame(r,padding=12);foot.pack(fill="x");self.status=tk.StringVar(value="Offline • arquivos processados localmente");ttk.Label(foot,textvariable=self.status).pack(side="left")
  ttk.Button(foot,text="Editar campo",command=self.edit).pack(side="right",padx=3);ttk.Button(foot,text="Salvar cópia…",command=self.save_copy).pack(side="right",padx=3);ttk.Button(foot,text="Substituir original + backup",command=self.overwrite).pack(side="right",padx=3)
 def open_file(self):
  p=filedialog.askopenfilename(filetypes=[("Backups Tetris","*.json *.tmb"),("Todos","*.*")])
  if not p:return
  try:
   try:self.doc=open_save(p)
   except PasswordRequired:
    pw=simpledialog.askstring("Backup protegido","Senha do arquivo TMB:",show="*")
    if pw is None:return
    self.doc=open_save(p,pw)
   self.path.configure(text=str(self.doc.path));self.populate();self.status.set(("TMB protegido" if self.doc.encrypted else self.doc.kind.upper())+" • arquivo validado")
  except Exception as e:messagebox.showerror("Não foi possível abrir",str(e))
 def populate(self):
  for x in self.profiles.get_children():self.profiles.delete(x)
  info=validate_data(self.doc.data)
  for p in info["summary"]:self.profiles.insert("","end",iid=p["id"],text=p["name"],values=(p["games"],f'{p["best"]:,}'.replace(",",".")))
  target=info["current"] if info["current"] in self.doc.data["profiles"] else next(iter(self.doc.data["profiles"]))
  self.profiles.selection_set(target);self.profile_id=target;self.show_keys();self.summary.set(f'{len(info["profiles"])} perfil(is) • ativo: {info["current"]}')
 def select_profile(self,_=None):
  s=self.profiles.selection()
  if s:self.profile_id=s[0];self.show_keys()
 def show_keys(self):
  for x in self.keys.get_children():self.keys.delete(x)
  if not self.doc or not self.profile_id:return
  for k,v in sorted(self.doc.data["profiles"].get(self.profile_id,{}).items()):
   typ="JSON" if k in JSON_KEYS else "Texto"
   try:preview=json.dumps(json.loads(v),ensure_ascii=False) if typ=="JSON" else v
   except Exception:preview="[JSON inválido]"
   if len(preview)>120:preview=preview[:117]+"…"
   self.keys.insert("","end",iid=k,text=k,values=(preview,typ))
 def edit(self):
  if not self.doc or not self.profile_id:messagebox.showinfo("Editor","Abra um backup primeiro.");return
  s=self.keys.selection()
  if not s:messagebox.showinfo("Editor","Selecione um campo.");return
  k=s[0];old=self.doc.data["profiles"][self.profile_id][k];w=tk.Toplevel(self.root);w.title("Editar: "+k);w.geometry("680x440");w.transient(self.root);w.grab_set()
  ttk.Label(w,text=f"Perfil: {self.profile_id}    Campo: {k}",padding=10).pack(anchor="w");t=tk.Text(w,wrap="none",font=("Consolas",10),undo=True)
  if k in JSON_KEYS:
   try:old=json.dumps(json.loads(old),ensure_ascii=False,indent=2)
   except Exception:pass
  t.insert("1.0",old);t.pack(fill="both",expand=True,padx=10,pady=8)
  ttk.Label(w,text="JSON completo: será validado." if k in JSON_KEYS else "Até 40 caracteres: letras, números, ponto, hífen e sublinhado.",padding=8).pack(anchor="w")
  def apply():
   try:self.doc.set_value(self.profile_id,k,t.get("1.0","end-1c"));self.show_keys();self.status.set("Alterações pendentes • ainda não gravadas");w.destroy()
   except Exception as e:messagebox.showerror("Valor inválido",str(e),parent=w)
  ttk.Button(w,text="Aplicar alteração",command=apply).pack(anchor="e",padx=10,pady=10)
 def write(self,p,backup=False):
  content=self.doc.encoded();target=Path(p);bak=None
  if backup and target.exists():
   bak=target.with_suffix(target.suffix+".bak")
   if bak.exists():bak=target.with_suffix(target.suffix+".bak."+datetime.now().strftime("%Y%m%d-%H%M%S"))
   shutil.copy2(target,bak)
  tmp=target.with_suffix(target.suffix+".tmp");tmp.write_bytes(content);tmp.replace(target);self.doc.path=target;self.doc.dirty=False;self.path.configure(text=str(target));self.status.set("Salvo e validado")
  messagebox.showinfo("Concluído","Arquivo salvo.\n\nImporte-o no Tetris: Configurações → Backup e restauração → Importar backup.")
 def save_copy(self):
  if not self.doc:return
  ext=".tmb" if self.doc.kind=="tmb" else ".json";p=filedialog.asksaveasfilename(defaultextension=ext,initialfile="tetris-save-editado"+ext,filetypes=[("Backup Tetris",f"*{ext}")])
  if p:
   try:self.write(p)
   except Exception as e:messagebox.showerror("Falha ao salvar",str(e))
 def overwrite(self):
  if not self.doc:return
  if not messagebox.askyesno("Confirmar","Substituir o original? Uma cópia .bak será criada antes."):return
  try:self.write(self.doc.path,True)
  except Exception as e:messagebox.showerror("Falha ao salvar",str(e))
def run():
 r=tk.Tk();SaveManagerApp(r);r.mainloop()
