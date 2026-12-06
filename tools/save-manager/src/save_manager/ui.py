import json, shutil, tkinter as tk
from datetime import datetime
from pathlib import Path
from tkinter import ttk, filedialog, messagebox, simpledialog
from .core import open_save, PasswordRequired, JSON_KEYS, validate_data, unlock_all_content, unlock_selected_content, add_custom_stars, set_progress_metric, GAME_ACHIEVEMENTS, GAME_UNLOCKS

FIELD_INFO = {
 "bestScore":("Recordes","Melhor pontuação","Maior pontuação registrada no perfil."),
 "bestScore2Minutes":("Recordes","Recorde de 2 minutos","Melhor resultado no modo de 2 minutos."),
 "bestScoreStrategy":("Recordes","Recorde de estratégia","Melhor resultado no modo estratégia."),
 "bestSprintMs":("Recordes","Tempo de Sprint","Melhor tempo registrado no Sprint."),
 "stats":("Estatísticas","Estatísticas gerais","Partidas, pontuação, linhas, níveis e desempenho por modo."),
 "history":("Estatísticas","Histórico de partidas","Resultados recentes e histórico de jogos."),
 "achv":("Conquistas","Conquistas desbloqueadas","Registro de conquistas concluídas."),
 "rewards":("Recompensas","Estrelas recebidas","Recompensas concedidas por conquistas e desafios."),
 "spent":("Desbloqueios","Temas e skins liberados","Itens cosméticos comprados/desbloqueados com estrelas."),
 "themes":("Personalização","Temas personalizados","Temas criados pelo jogador."),
 "skin":("Personalização","Skin das peças","Aparência atual das peças."),
 "index_bg":("Personalização","Plano de fundo","Plano de fundo selecionado."),
 "dynTheme":("Personalização","Tema dinâmico","Ativa ou desativa a troca automática de temas."),
 "custom":("Modos e desafios","Desafios personalizados","Desafios criados pelo jogador."),
 "daily":("Modos e desafios","Desafios diários","Progresso dos desafios diários."),
 "tourney":("Modos e desafios","Torneios","Dados de torneios."),
 "tourneyWins":("Modos e desafios","Vitórias em torneios","Registro de vitórias em torneios."),
 "replays":("Replays","Replays salvos","Partidas gravadas para reprodução."),
 "ghost":("Replays","Dados de fantasma","Dados usados para corridas contra fantasmas."),
 "ghostRace":("Replays","Corrida fantasma","Configuração da corrida contra fantasma."),
 "h2h":("Modo versus","Confrontos","Histórico e dados de confrontos."),
 "ctl":("Controles","Controles personalizados","Mapeamento dos controles."),
 "tut":("Progresso","Tutorial","Progresso do tutorial."),
 "zenLevel":("Progresso","Nível Zen","Nível salvo no modo Zen."),
 "startLevel":("Jogo","Nível inicial","Nível usado ao iniciar uma partida."),
 "isSound":("Configurações","Efeitos sonoros","Ativa ou desativa efeitos sonoros."),
 "isMusic":("Configurações","Música","Ativa ou desativa a música."),
 "musicVol":("Configurações","Volume da música","Volume da trilha sonora."),
 "sfxVol":("Configurações","Volume dos efeitos","Volume dos efeitos sonoros."),
 "isShowGhost":("Configurações","Mostrar fantasma","Exibe a posição projetada da peça."),
 "isTouchControl":("Configurações","Controles de toque","Usa controles por toque."),
 "isVabiration":("Configurações","Vibração","Ativa ou desativa vibração."),
 "isFx":("Configurações","Efeitos visuais","Ativa ou desativa efeitos visuais."),
 "isPerf":("Configurações","Modo desempenho","Configuração de desempenho."),
 "updAuto":("Configurações","Atualização automática","Preferência de atualização automática."),
 "oppView":("Modo versus","Visualização do oponente","Configuração de visualização do adversário."),
 "vibMap":("Controles","Mapa de vibração","Configuração de vibração por controle."),
}
CATEGORIES = ["Todos"] + sorted({v[0] for v in FIELD_INFO.values()}) + ["Outros"]

class SaveManagerApp:
 def __init__(self, root):
  self.root=root; root.title("Tetris Save Manager"); root.geometry("1240x790"); root.minsize(980,650)
  self.doc=None; self.profile_id=None; self.original={}; self.undo_stack=[]; self.filter_var=tk.StringVar(); self.category_var=tk.StringVar(value="Todos")
  style=ttk.Style()
  try: style.theme_use("vista")
  except tk.TclError: pass
  style.configure("Treeview",rowheight=29,font=("Segoe UI",9))
  style.configure("Title.TLabel",font=("Segoe UI",16,"bold"))
  top=ttk.Frame(root,padding=12); top.pack(fill="x")
  ttk.Label(top,text="TETRIS SAVE MANAGER",style="Title.TLabel").pack(side="left")
  ttk.Button(top,text="Comparar saves",command=self.compare_saves).pack(side="right",padx=3)
  ttk.Button(top,text="Editar progresso",command=self.edit_progress).pack(side="right",padx=3)
  ttk.Button(top,text="Desbloqueios seletivos",command=self.selective_unlock).pack(side="right",padx=3)
  ttk.Button(top,text="Desfazer",command=self.undo).pack(side="right",padx=3)
  ttk.Button(top,text="Abrir backup",command=self.open_file).pack(side="right",padx=3)
  ttk.Button(top,text="+10.000 ⭐",command=lambda:self.add_stars(10000)).pack(side="right",padx=2)
  ttk.Button(top,text="+1.000 ⭐",command=lambda:self.add_stars(1000)).pack(side="right",padx=2)
  ttk.Button(top,text="+500 ⭐",command=lambda:self.add_stars(500)).pack(side="right",padx=2)
  ttk.Button(top,text="+100 ⭐",command=lambda:self.add_stars(100)).pack(side="right",padx=2)
  ttk.Button(top,text="Adicionar estrelas",command=self.add_stars).pack(side="right",padx=4)
  ttk.Button(top,text="Liberar tudo do game",command=self.unlock_all).pack(side="right",padx=4)
  self.path=ttk.Label(root,text="Abra um backup .json ou .tmb exportado pelo Tetris.",padding=(14,0)); self.path.pack(anchor="w")
  pane=ttk.Panedwindow(root,orient="horizontal"); pane.pack(fill="both",expand=True,padx=12,pady=10)
  left=ttk.Frame(pane,padding=8); right=ttk.Frame(pane,padding=8); pane.add(left,weight=1); pane.add(right,weight=4)
  ttk.Label(left,text="PERFIS",font=("Segoe UI",10,"bold")).pack(anchor="w")
  self.profiles=ttk.Treeview(left,columns=("games","best"),show="tree headings",height=12)
  for col,title,width in [("#0","Perfil",140),("games","Partidas",65),("best","Recorde",85)]:
   self.profiles.heading(col,text=title); self.profiles.column(col,width=width)
  self.profiles.pack(fill="both",expand=True,pady=8); self.profiles.bind("<<TreeviewSelect>>",self.select_profile)
  self.summary=tk.StringVar(value="Nenhum save carregado.")
  ttk.Label(left,textvariable=self.summary,wraplength=220,justify="left").pack(anchor="w",pady=8)
  ttk.Label(left,text="DICA",font=("Segoe UI",9,"bold")).pack(anchor="w",pady=(18,2))
  ttk.Label(left,text="Selecione um campo para ver sua descrição. Dê dois cliques para editar e conferir a prévia antes de aplicar.",wraplength=220,justify="left").pack(anchor="w")
  ttk.Label(right,text="EDITOR DE DADOS",font=("Segoe UI",10,"bold")).pack(anchor="w")
  filters=ttk.Frame(right); filters.pack(fill="x",pady=(8,6))
  ttk.Label(filters,text="Categoria").pack(side="left")
  self.category=ttk.Combobox(filters,textvariable=self.category_var,values=CATEGORIES,state="readonly",width=22)
  self.category.pack(side="left",padx=(5,12)); self.category.bind("<<ComboboxSelected>>",lambda _e:self.show_keys())
  ttk.Label(filters,text="Buscar").pack(side="left")
  search=ttk.Entry(filters,textvariable=self.filter_var); search.pack(side="left",fill="x",expand=True,padx=5)
  self.filter_var.trace_add("write",lambda *_:self.show_keys())
  self.keys=ttk.Treeview(right,columns=("value","type","state"),show="tree headings",height=15)
  for col,title,width in [("#0","Campo",210),("value","Valor atual",390),("type","Formato",75),("state","Estado",95)]:
   self.keys.heading(col,text=title); self.keys.column(col,width=width)
  sb=ttk.Scrollbar(right,orient="vertical",command=self.keys.yview); self.keys.configure(yscrollcommand=sb.set)
  self.keys.pack(side="left",fill="both",expand=True); sb.pack(side="right",fill="y")
  self.keys.bind("<<TreeviewSelect>>",self.show_details); self.keys.bind("<Double-1>",lambda _e:self.edit())
  detail=ttk.LabelFrame(right,text="O que este campo faz",padding=10); detail.pack(fill="x",pady=(9,0))
  self.detail_title=tk.StringVar(value="Nenhum campo selecionado")
  self.detail_desc=tk.StringVar(value="Selecione um campo na lista.")
  self.detail_current=tk.StringVar(value="Valor atual: —")
  ttk.Label(detail,textvariable=self.detail_title,font=("Segoe UI",10,"bold")).pack(anchor="w")
  ttk.Label(detail,textvariable=self.detail_desc,wraplength=850,justify="left").pack(anchor="w",pady=3)
  ttk.Label(detail,textvariable=self.detail_current,wraplength=850,justify="left").pack(anchor="w")
  foot=ttk.Frame(root,padding=12); foot.pack(fill="x")
  self.status=tk.StringVar(value="Offline • dados processados localmente")
  ttk.Label(foot,textvariable=self.status).pack(side="left")
  ttk.Button(foot,text="Restaurar backup…",command=self.restore_backup).pack(side="right",padx=3)
  ttk.Button(foot,text="Editar campo",command=self.edit).pack(side="right",padx=3)
  self.root.protocol("WM_DELETE_WINDOW",self.close_app)
  ttk.Button(foot,text="Salvar cópia…",command=self.save_copy).pack(side="right",padx=3)
  ttk.Button(foot,text="Substituir original + backup",command=self.overwrite).pack(side="right",padx=3)

 def checkpoint(self):
  if self.doc:
   self.undo_stack.append(json.loads(json.dumps(self.doc.data)))
   if len(self.undo_stack)>50:self.undo_stack.pop(0)

 def undo(self):
  if not self.doc or not self.undo_stack:
   messagebox.showinfo("Desfazer","Não há alterações recentes para desfazer.",parent=self.root);return
  self.doc.data=self.undo_stack.pop();self.doc.dirty=True;self.populate()
  self.status.set("Última alteração desfeita • salve para gravar")

 def close_app(self):
  if self.doc and self.doc.dirty and not messagebox.askyesno("Alterações pendentes","Há alterações não salvas. Deseja sair sem gravá-las?",parent=self.root):return
  self.root.destroy()

 def open_file(self):
  if self.doc and self.doc.dirty and not messagebox.askyesno("Alterações pendentes","Descartar as alterações não salvas e abrir outro backup?",parent=self.root):return
  path=filedialog.askopenfilename(filetypes=[("Backups Tetris","*.json *.tmb"),("Todos","*.*")])
  if not path:return
  try:
   try: document=open_save(path)
   except PasswordRequired:
    password=simpledialog.askstring("Backup protegido","Senha do arquivo TMB:",show="*")
    if password is None:return
    document=open_save(path,password)
   self.doc=document; self.original=json.loads(json.dumps(document.data)); self.undo_stack=[]
   self.path.configure(text=str(document.path)); self.populate()
   self.status.set(("TMB protegido" if document.encrypted else document.kind.upper())+" • arquivo validado")
  except Exception as exc: messagebox.showerror("Não foi possível abrir",str(exc))

 def populate(self):
  for item in self.profiles.get_children(): self.profiles.delete(item)
  info=validate_data(self.doc.data)
  for profile in info["summary"]:
   self.profiles.insert("","end",iid=profile["id"],text=profile["name"],values=(profile["games"],f'{profile["best"]:,}'.replace(",",".")))
  target=info["current"] if info["current"] in self.doc.data["profiles"] else next(iter(self.doc.data["profiles"]))
  self.profiles.selection_set(target); self.profile_id=target; self.show_keys()
  self.summary.set(f'{len(info["profiles"])} perfil(is) • perfil ativo: {info["current"]}')

 def select_profile(self,_=None):
  selected=self.profiles.selection()
  if selected: self.profile_id=selected[0]; self.show_keys()

 def field_meta(self,key):
  if key in FIELD_INFO:return FIELD_INFO[key]
  return ("Outros",key,"Campo adicional preservado pelo jogo. O editor não altera seu significado interno.")

 def show_keys(self):
  for item in self.keys.get_children(): self.keys.delete(item)
  if not self.doc or not self.profile_id:return
  category=self.category_var.get(); query=self.filter_var.get().strip().casefold()
  values=self.doc.data["profiles"].get(self.profile_id,{})
  original=self.original.get("profiles",{}).get(self.profile_id,{})
  for key,value in sorted(values.items(),key=lambda pair:(self.field_meta(pair[0])[0],self.field_meta(pair[0])[1].casefold())):
   group,label,desc=self.field_meta(key)
   if category!="Todos" and group!=category:continue
   if query and query not in (key+" "+label+" "+desc).casefold():continue
   is_json=key in JSON_KEYS
   try: preview=json.dumps(json.loads(value),ensure_ascii=False) if is_json else value
   except Exception: preview="[JSON inválido]"
   if len(preview)>110:preview=preview[:107]+"…"
   changed=original.get(key)!=value
   self.keys.insert("","end",iid=key,text=label,values=(preview,"JSON" if is_json else "Texto","Modificado" if changed else "Original"),tags=("changed",) if changed else ())
  self.keys.tag_configure("changed",foreground="#b05a00")

 def show_details(self,_=None):
  selected=self.keys.selection()
  if not selected or not self.doc:return
  key=selected[0];group,label,desc=self.field_meta(key);value=self.doc.data["profiles"][self.profile_id].get(key,"")
  self.detail_title.set(f"{label}  •  {key}  •  {group}")
  self.detail_desc.set(desc)
  self.detail_current.set("Valor atual: "+(value[:500]+("…" if len(value)>500 else "")))

 def edit(self):
  if not self.doc or not self.profile_id:
   messagebox.showinfo("Editor","Abra um backup primeiro."); return
  selected=self.keys.selection()
  if not selected:
   messagebox.showinfo("Editor","Selecione um campo."); return
  key=selected[0]; old=self.doc.data["profiles"][self.profile_id][key]
  group,label,description=self.field_meta(key)
  win=tk.Toplevel(self.root); win.title("Editar campo • "+label); win.geometry("940x650"); win.minsize(760,520); win.transient(self.root); win.grab_set()
  ttk.Label(win,text=f"{label}  |  {key}",font=("Segoe UI",13,"bold"),padding=12).pack(anchor="w")
  ttk.Label(win,text=description,wraplength=880,padding=(12,0)).pack(anchor="w")
  panes=ttk.Panedwindow(win,orient="horizontal"); panes.pack(fill="both",expand=True,padx=12,pady=10)
  before=ttk.LabelFrame(panes,text="ANTES • valor salvo",padding=6)
  after=ttk.LabelFrame(panes,text="DEPOIS • proposta",padding=6)
  panes.add(before,weight=1); panes.add(after,weight=1)
  old_text=old
  if key in JSON_KEYS:
   try:old_text=json.dumps(json.loads(old),ensure_ascii=False,indent=2)
   except Exception:pass
  original_view=tk.Text(before,wrap="none",font=("Consolas",9),height=18)
  original_view.insert("1.0",old_text); original_view.configure(state="disabled"); original_view.pack(fill="both",expand=True)
  editor=tk.Text(after,wrap="none",font=("Consolas",9),height=18,undo=True)
  editor.insert("1.0",old_text); editor.pack(fill="both",expand=True)
  preview=tk.StringVar(value="Nenhuma alteração proposta.")
  ttk.Label(win,textvariable=preview,wraplength=880,padding=8).pack(anchor="w")
  def update_preview(_event=None):
   proposed=editor.get("1.0","end-1c")
   if proposed==old_text: preview.set("Sem alterações.")
   else: preview.set(f"Alteração pendente: {len(old_text)} → {len(proposed)} caracteres. O valor novo só será aplicado após confirmação.")
  editor.bind("<KeyRelease>",update_preview)
  buttons=ttk.Frame(win,padding=10); buttons.pack(fill="x")
  def apply():
   proposed=editor.get("1.0","end-1c")
   if proposed==old_text:win.destroy();return
   if not messagebox.askyesno("Confirmar alteração",f"Aplicar a mudança em {label} ({key}) no perfil {self.profile_id}?",parent=win):return
   try:
    self.checkpoint(); self.doc.set_value(self.profile_id,key,proposed)
    self.show_keys();self.status.set("Alterações pendentes • ainda não gravadas");win.destroy()
   except Exception as exc:messagebox.showerror("Valor inválido",str(exc),parent=win)
  ttk.Button(buttons,text="Cancelar",command=win.destroy).pack(side="right",padx=4)
  ttk.Button(buttons,text="Aplicar alteração",command=apply).pack(side="right",padx=4)


 def add_stars(self, preset_amount=None):
  if not self.doc or not self.profile_id:
   messagebox.showinfo("Adicionar estrelas","Abra um backup e selecione um perfil primeiro.");return
  if preset_amount is None:
   raw=simpledialog.askstring("Adicionar estrelas","Quantas estrelas deseja adicionar?\n\nInforme um número inteiro positivo.",parent=self.root)
   if raw is None:return
   value=raw.strip().replace(" ","")
   if not value.isdigit() or int(value)<=0:
    messagebox.showerror("Quantidade inválida","Digite apenas um número inteiro positivo.",parent=self.root);return
   amount=int(value)
  else:
   amount=int(preset_amount)
  try:
   profile=self.doc.data["profiles"][self.profile_id]
   rewards=json.loads(profile.get("rewards","{}"))
   spent=json.loads(profile.get("spent","{}"))
   from .core import STAR_COSTS
   earned=sum((r.get("n",0) if isinstance(r,dict) else 0) for r in rewards.values())
   spent_total=sum(STAR_COSTS.get(k,0) for k in spent)
   before=max(0,earned-spent_total)
   if not messagebox.askyesno("Confirmar estrelas",
    f"Perfil: {self.profile_id}\nSaldo atual: {before:,} ⭐\nAdicionar: {amount:,} ⭐\nNovo saldo: {before+amount:,} ⭐\n\nConfirmar?",parent=self.root):return
   self.checkpoint(); result=add_custom_stars(self.doc.data,self.profile_id,amount)
   self.doc.dirty=True;self.show_keys()
   self.status.set("Estrelas adicionadas • salve uma cópia para gravar no arquivo")
   messagebox.showinfo("Estrelas adicionadas",
    f"Foram adicionadas {result['added']:,} estrelas.\nSaldo disponível: {result['balance_after']:,} ⭐\n\nAs alterações estão na memória até salvar o backup.",parent=self.root)
  except Exception as exc:messagebox.showerror("Falha ao adicionar estrelas",str(exc),parent=self.root)


 def unlock_all(self):
  if not self.doc or not self.profile_id:
   messagebox.showinfo("Liberar tudo","Abra um backup e selecione um perfil primeiro.");return
  profile=self.doc.data["profiles"][self.profile_id]
  def read_count(key):
   try:return len(json.loads(profile.get(key,"{}")))
   except Exception:return 0
  summary=(f"Perfil: {self.profile_id}\n\n"
   "Esta ação vai:\n"
   "• Desbloquear as 30 conquistas cadastradas no jogo;\n"
   "• Liberar os 8 temas extras (4 a 11);\n"
   "• Liberar as 5 skins especiais;\n"
   "• Registrar as recompensas de estrelas correspondentes.\n\n"
   "Não vai apagar replays, histórico, configurações ou desafios. "
   "Também não vai inventar partidas, pontuações ou estatísticas.\n\n"
   f"Conquistas já registradas: {read_count('achv')} • itens já liberados: {read_count('spent')}\n\n"
   "Deseja aplicar esses desbloqueios neste perfil?")
  if not messagebox.askyesno("Prévia • Liberar tudo",summary,parent=self.root):return
  try:
   self.checkpoint(); result=unlock_all_content(self.doc.data,self.profile_id)
   self.doc.dirty=True;self.show_keys()
   self.status.set("Desbloqueios aplicados • salve uma cópia para gravar no arquivo")
   messagebox.showinfo("Desbloqueios aplicados",
    f"Novas conquistas: {result['achievements']} de {result['achievement_total']}\n"
    f"Novos itens: {result['unlocks']} de {result['unlock_total']}\n\n"
    "As alterações estão apenas na memória até você salvar o backup.")
  except Exception as exc:messagebox.showerror("Falha ao desbloquear",str(exc))

 def selective_unlock(self):
  if not self.doc or not self.profile_id:
   messagebox.showinfo("Desbloqueios","Abra um backup e selecione um perfil primeiro.");return
  win=tk.Toplevel(self.root);win.title("Desbloqueios seletivos");win.geometry("850x600");win.transient(self.root);win.grab_set()
  ttk.Label(win,text="Selecione exatamente o que deseja liberar",font=("Segoe UI",13,"bold"),padding=12).pack(anchor="w")
  panes=ttk.Panedwindow(win,orient="horizontal");panes.pack(fill="both",expand=True,padx=12,pady=8)
  left=ttk.LabelFrame(panes,text="Conquistas",padding=8);right=ttk.LabelFrame(panes,text="Temas e skins",padding=8)
  panes.add(left,weight=1);panes.add(right,weight=1)
  ach=tk.Listbox(left,selectmode="extended",exportselection=False);cos=tk.Listbox(right,selectmode="extended",exportselection=False)
  for item in GAME_ACHIEVEMENTS:ach.insert("end",item)
  for item in GAME_UNLOCKS:cos.insert("end",item)
  ach.pack(fill="both",expand=True);cos.pack(fill="both",expand=True)
  for i in range(ach.size()):ach.selection_set(i)
  for i in range(cos.size()):cos.selection_set(i)
  controls=ttk.Frame(win,padding=10);controls.pack(fill="x")
  ttk.Label(controls,text="As seleções começam marcadas. Use Ctrl ou Shift para escolher itens individuais.",wraplength=560).pack(side="left")
  def apply():
   a=[ach.get(i) for i in ach.curselection()];u=[cos.get(i) for i in cos.curselection()]
   if not a and not u:
    messagebox.showwarning("Nada selecionado","Selecione ao menos uma conquista, tema ou skin.",parent=win);return
   if not messagebox.askyesno("Confirmar desbloqueios",f"Conquistas selecionadas: {len(a)}\\nTemas/skins selecionados: {len(u)}\\n\\nAplicar ao perfil {self.profile_id}?",parent=win):return
   try:
    self.checkpoint();result=unlock_selected_content(self.doc.data,self.profile_id,a,u)
    self.doc.dirty=True;self.show_keys();self.status.set("Desbloqueios seletivos pendentes • salve para gravar")
    messagebox.showinfo("Concluído",f"Novas conquistas: {result['achievements']}\\nNovos itens: {result['unlocks']}",parent=win);win.destroy()
   except Exception as exc:messagebox.showerror("Falha",str(exc),parent=win)
  ttk.Button(controls,text="Cancelar",command=win.destroy).pack(side="right",padx=4)
  ttk.Button(controls,text="Aplicar seleção",command=apply).pack(side="right",padx=4)

 def edit_progress(self):
  if not self.doc or not self.profile_id:
   messagebox.showinfo("Progresso","Abra um backup e selecione um perfil primeiro.");return
  try:stats=json.loads(self.doc.data["profiles"][self.profile_id].get("stats","{}"))
  except Exception as exc:messagebox.showerror("Progresso","Estatísticas inválidas: "+str(exc));return
  metrics=[]
  def walk(node,path=()):
   if isinstance(node,dict):
    for key,value in node.items():walk(value,path+(str(key),))
   elif isinstance(node,list):
    for index,value in enumerate(node):walk(value,path+(str(index),))
   elif isinstance(node,(int,float)) and not isinstance(node,bool):
    metrics.append((path,node))
  walk(stats)
  if not metrics:
   messagebox.showinfo("Progresso","Este save não contém métricas numéricas existentes em stats.");return
  win=tk.Toplevel(self.root);win.title("Editor de progresso");win.geometry("760x520");win.transient(self.root);win.grab_set()
  ttk.Label(win,text="Editar métricas que já existem no save",font=("Segoe UI",12,"bold"),padding=12).pack(anchor="w")
  ttk.Label(win,text="O editor não cria campos novos nem altera o histórico. Isso reduz o risco de corromper a estrutura do jogo.",padding=(12,4),wraplength=700).pack(anchor="w")
  body=ttk.Frame(win,padding=12);body.pack(fill="both",expand=True)
  listing=tk.Listbox(body,exportselection=False);listing.pack(side="left",fill="both",expand=True)
  for path,value in metrics:listing.insert("end",f"{'.'.join(path)}   =   {value}")
  pane=ttk.Frame(body,padding=10);pane.pack(side="right",fill="y")
  ttk.Label(pane,text="Novo valor").pack(anchor="w")
  entry=ttk.Entry(pane,width=24);entry.pack(anchor="w",pady=5)
  current=tk.StringVar(value="Selecione uma métrica.")
  ttk.Label(pane,textvariable=current,wraplength=220).pack(anchor="w",pady=5)
  def selected(_=None):
   sel=listing.curselection()
   if sel:
    path,value=metrics[sel[0]];entry.delete(0,"end");entry.insert(0,str(value));current.set("Campo: "+ ".".join(path)+"\\nAtual: "+str(value))
  listing.bind("<<ListboxSelect>>",selected)
  def apply():
   sel=listing.curselection()
   if not sel:messagebox.showinfo("Progresso","Selecione uma métrica.",parent=win);return
   raw=entry.get().strip()
   try:value=float(raw) if "." in raw else int(raw)
   except ValueError:messagebox.showerror("Valor inválido","Digite um número.",parent=win);return
   if isinstance(value,float) and value.is_integer():value=int(value)
   if not messagebox.askyesno("Confirmar",f"Alterar {'.'.join(metrics[sel[0]][0])} para {value}?",parent=win):return
   try:
    self.checkpoint();set_progress_metric(self.doc.data,self.profile_id,metrics[sel[0]][0],value)
    self.doc.dirty=True;self.populate();self.status.set("Progresso alterado • salve para gravar");win.destroy()
   except Exception as exc:messagebox.showerror("Falha ao alterar progresso",str(exc),parent=win)
  buttons=ttk.Frame(win,padding=10);buttons.pack(fill="x")
  ttk.Button(buttons,text="Cancelar",command=win.destroy).pack(side="right",padx=4)
  ttk.Button(buttons,text="Aplicar",command=apply).pack(side="right",padx=4)

 def compare_saves(self):
  if not self.doc:
   messagebox.showinfo("Comparar saves","Abra o primeiro backup antes de comparar.");return
  path=filedialog.askopenfilename(title="Selecione o segundo backup",filetypes=[("Backups Tetris","*.json *.tmb"),("Todos","*.*")])
  if not path:return
  try:
   try:other=open_save(path)
   except PasswordRequired:
    password=simpledialog.askstring("Backup protegido","Senha do segundo arquivo TMB:",show="*")
    if password is None:return
    other=open_save(path,password)
   rows=[]
   ids=sorted(set(self.doc.data["profiles"])|set(other.data["profiles"]))
   for pid in ids:
    left=self.doc.data["profiles"].get(pid);right=other.data["profiles"].get(pid)
    if left is None or right is None:
     rows.append((pid,"Perfil", "Ausente" if left is None else "Presente","Presente" if right is not None else "Ausente"));continue
    for key in sorted(set(left)|set(right)):
     a=left.get(key,"<ausente>");b=right.get(key,"<ausente>")
     if a!=b:rows.append((pid,key,str(a)[:500],str(b)[:500]))
   win=tk.Toplevel(self.root);win.title("Comparação de saves");win.geometry("1100x650");win.transient(self.root)
   ttk.Label(win,text=f"Diferenças encontradas: {len(rows)}",font=("Segoe UI",12,"bold"),padding=10).pack(anchor="w")
   tree=ttk.Treeview(win,columns=("profile","field","first","second"),show="headings")
   for col,title,width in [("profile","Perfil",80),("field","Campo",160),("first","Save aberto",400),("second","Segundo save",400)]:
    tree.heading(col,text=title);tree.column(col,width=width)
   tree.pack(fill="both",expand=True,padx=10,pady=8)
   for row in rows:tree.insert("","end",values=row)
   if not rows:tree.insert("","end",values=("-","Nenhuma diferença","Os dados são iguais",""))
  except Exception as exc:messagebox.showerror("Comparação falhou",str(exc),parent=self.root)

 def restore_backup(self):
  if not self.doc:
   messagebox.showinfo("Restaurar backup","Abra o save original primeiro.");return
  path=filedialog.askopenfilename(title="Escolha um backup anterior",filetypes=[("Backups Tetris","*.json *.tmb *.bak"),("Todos","*.*")])
  if not path:return
  try:
   try:restored=open_save(path)
   except PasswordRequired:
    password=simpledialog.askstring("Backup protegido","Senha do backup TMB:",show="*")
    if password is None:return
    restored=open_save(path,password)
   if not messagebox.askyesno("Confirmar restauração",f"Carregar os dados de {Path(path).name} como versão atual?\\n\\nO arquivo original não será sobrescrito até você usar 'Substituir original + backup'.",parent=self.root):return
   target=self.doc.path
   self.checkpoint()
   self.original=json.loads(json.dumps(self.doc.data))
   restored.path=target;self.doc=restored;self.doc.dirty=True
   self.profile_id=None;self.populate();self.status.set("Versão de backup carregada • salve para restaurar o original")
  except Exception as exc:messagebox.showerror("Restauração falhou",str(exc),parent=self.root)

 def write(self,path,backup=False):
  content=self.doc.encoded(); target=Path(path)
  if backup and target.exists():
   backup_path=target.with_suffix(target.suffix+".bak")
   if backup_path.exists():backup_path=target.with_suffix(target.suffix+".bak."+datetime.now().strftime("%Y%m%d-%H%M%S"))
   shutil.copy2(target,backup_path)
  temp=target.with_suffix(target.suffix+".tmp");temp.write_bytes(content);temp.replace(target)
  self.doc.path=target;self.doc.dirty=False;self.original=json.loads(json.dumps(self.doc.data))
  self.path.configure(text=str(target));self.status.set("Salvo e validado");self.show_keys()
  messagebox.showinfo("Concluído","Arquivo salvo.\n\nImporte-o no Tetris: Configurações → Backup e restauração → Importar backup.")

 def save_copy(self):
  if not self.doc:return
  ext=".tmb" if self.doc.kind=="tmb" else ".json"
  path=filedialog.asksaveasfilename(defaultextension=ext,initialfile="tetris-save-editado"+ext,filetypes=[("Backup Tetris",f"*{ext}")])
  if path:
   try:self.write(path)
   except Exception as exc:messagebox.showerror("Falha ao salvar",str(exc))

 def overwrite(self):
  if not self.doc:return
  if not messagebox.askyesno("Confirmar","Substituir o original? Uma cópia .bak será criada antes."):return
  try:self.write(self.doc.path,True)
  except Exception as exc:messagebox.showerror("Falha ao salvar",str(exc))

def run():
 root=tk.Tk();SaveManagerApp(root);root.mainloop()
