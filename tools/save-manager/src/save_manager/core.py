import base64,copy,hashlib,hmac,json,re,unicodedata
from dataclasses import dataclass
from pathlib import Path
MAX_TEXT=6_000_000;MAX_TMB_TEXT=9_000_000;MAX_VALUE=2_500_000
JSON_KEYS={"stats","history","achv","rewards","daily","tut","ctl","themes","replays","custom","tourney","tourneyWins","vibMap","spent","h2h","ghost"}
STORE_KEYS={"isSound","isMusic","isShowGhost","isVabiration","isTouchControl","index_bg","skin","musicVol","sfxVol","isFx","oppView","startLevel","bestScore","bestScore2Minutes","bestScoreStrategy","bestSprintMs","stats","history","achv","rewards","daily","tut","ctl","themes","zenLevel","vibMap","isPerf","spent","dynTheme","h2h","ghost","ghostRace","updAuto"}
class SaveError(ValueError):pass
class PasswordRequired(SaveError):pass
def compact(x):return json.dumps(x,ensure_ascii=False,separators=(",",":"),allow_nan=False)
def fnv1a_js(s):
 b=s.encode("utf-16-le",errors="surrogatepass");h=2166136261
 for i in range(0,len(b),2):h=((h^(b[i]|b[i+1]<<8))*16777619)&0xffffffff
 return format(h,"x")
def _s(x):
 if x is None:return "null"
 if isinstance(x,bool):return "true" if x else "false"
 return str(x)
def tmb_aad(h):
 e=h.get("enc");ep="-" if e is None else ":".join(_s(e[k]) for k in ("alg","kdf","iter","salt","iv"))
 return "|".join(_s(x) for x in ("TMB",h["fv"],h["app"],h["appVersion"],h["engine"],h["created"],h["scope"],ep)).encode()
def _name(v):
 s="" if v is None else str(v);s="".join(c for c in s if ord(c)>=32 and c not in "<>")
 return re.sub(r"\s+"," ",s).strip()[:16]
def validate_data(d):
 def bad(m):raise SaveError(m)
 if not isinstance(d,dict) or not isinstance(d.get("global"),dict) or not isinstance(d.get("profiles"),dict):bad("Backup incompleto.")
 g,ps=d["global"],d["profiles"]
 if set(g)-{"profiles","ranking"}:bad("Chave global desconhecida.")
 try:state=json.loads(g["profiles"])
 except Exception:bad("Lista de perfis inválida.")
 rows=state.get("list") if isinstance(state,dict) else None
 if not isinstance(rows,list) or not 1<=len(rows)<=5:bad("A lista deve conter de 1 a 5 perfis.")
 clean=[];seen=set()
 for p in rows:
  if not isinstance(p,dict) or not isinstance(p.get("id"),str) or not re.fullmatch(r"p\d+",p["id"]):continue
  n=_name(p.get("name"))
  if not n or p["id"] in seen:continue
  seen.add(p["id"]);q={"id":p["id"],"name":n}
  if isinstance(p.get("av"),int) and not isinstance(p.get("av"),bool) and 0<=p["av"]<16:q["av"]=p["av"]
  if isinstance(p.get("pin"),str) and (re.fullmatch(r"[0-9a-f]{1,8}",p["pin"]) or re.fullmatch(r"v2\$\d{4,7}\$[A-Za-z0-9+/]{22}==\$[0-9a-f]{64}",p["pin"])):q["pin"]=p["pin"]
  clean.append(q)
 if len(clean)!=len(rows):bad("Há perfis inválidos.")
 ids={p["id"] for p in clean}
 if not set(ps).issubset(ids):bad("Dados de perfil inexistente.")
 if "ranking" in g:
  try:json.loads(g["ranking"])
  except Exception:bad("Ranking inválido.")
 total=0
 for pid,o in ps.items():
  if not isinstance(o,dict):bad("Dados de perfil inválidos.")
  for k,v in o.items():
   if not isinstance(v,str) or len(v)>MAX_VALUE:bad("Valor inválido em "+k)
   total+=len(v)
   if k in JSON_KEYS:
    try:json.loads(v)
    except Exception:bad("Dados corrompidos em "+k)
   elif k in STORE_KEYS and not re.fullmatch(r"[A-Za-z0-9_.-]{0,40}",v):bad("Valor simples inválido em "+k)
 if total>MAX_TEXT:bad("Conteúdo grande demais.")
 cur=state.get("current") if state.get("current") in ids else clean[0]["id"];summary=[]
 for p in clean:
  o=ps.get(p["id"],{})
  def val(k,d):
   try:return json.loads(o[k]) if k in o else d
   except Exception:return d
  st,ac,th,hi=val("stats",{"all":{}}),val("achv",{}),val("themes",[]),val("history",[])
  a=st.get("all",{}) if isinstance(st,dict) else {}
  num=lambda x:x if isinstance(x,(int,float)) and not isinstance(x,bool) else 0
  summary.append({"id":p["id"],"name":p["name"],"games":num(a.get("games",0)),"best":num(a.get("bestScore",0)),"achievements":len(ac) if isinstance(ac,dict) else 0,"themes":len(th) if isinstance(th,list) else 0,"history":len(hi) if isinstance(hi,list) else 0})
 return {"profiles":clean,"current":cur,"summary":summary}
@dataclass
class SaveDocument:
 path:Path;kind:str;outer:dict;data:dict;encrypted:bool=False;password:str|None=None;dirty:bool=False
 @property
 def profile_rows(self):return validate_data(self.data)["profiles"]
 def set_value(self,pid,k,v):
  if pid not in self.data["profiles"]:raise SaveError("Perfil não encontrado.")
  if k not in STORE_KEYS and k not in self.data["profiles"][pid]:raise SaveError("Campo não encontrado no backup.")
  if k in JSON_KEYS:
   try:v=compact(json.loads(v))
   except Exception as e:raise SaveError("JSON inválido: "+str(e))
  elif k in STORE_KEYS and not re.fullmatch(r"[A-Za-z0-9_.-]{0,40}",v):raise SaveError("Campo simples aceita letras, números, ponto, hífen ou sublinhado; máximo 40 caracteres.")
  if len(v)>MAX_VALUE:raise SaveError("Valor excede o limite do jogo.")
  self.data["profiles"][pid][k]=v;validate_data(self.data);self.dirty=True
 def encoded(self):
  validate_data(self.data)
  if self.kind=="json":
   o=copy.deepcopy(self.outer);o["data"]=self.data;o["sum"]=fnv1a_js(compact(self.data));return compact(o).encode()
  h={k:self.outer[k] for k in ("format","fv","app","appVersion","engine","created","scope")}
  rows=validate_data(self.data)["profiles"];payload={"type":"tetris-backup-data","scope":h["scope"],"profile":None if h["scope"]=="all" else rows[0]["id"],"data":self.data};plain=compact(payload).encode()
  if self.encrypted:
   from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
   from cryptography.hazmat.primitives import hashes
   from cryptography.hazmat.primitives.ciphers.aead import AESGCM
   import os
   it=int(self.outer["enc"]["iter"]);salt,iv=os.urandom(16),os.urandom(12);pw=unicodedata.normalize("NFKC",self.password or "")
   key=PBKDF2HMAC(algorithm=hashes.SHA256(),length=32,salt=salt,iterations=it).derive(pw.encode())
   h["enc"]={"alg":"AES-256-GCM","kdf":"PBKDF2-HMAC-SHA256","iter":it,"salt":base64.b64encode(salt).decode(),"iv":base64.b64encode(iv).decode()};body=AESGCM(key).encrypt(iv,plain,tmb_aad(h))
  else:h["enc"]=None;body=plain
  o=dict(h);o["body"]=base64.b64encode(body).decode();o["sha256"]=hashlib.sha256(tmb_aad(h)+body).hexdigest();return compact(o).encode()
def open_save(path,password=None):
 p=Path(path);raw=p.read_bytes()
 if len(raw)>MAX_TMB_TEXT:raise SaveError("Arquivo maior que o limite.")
 try:o=json.loads(raw.decode("utf-8-sig"))
 except Exception as e:raise SaveError("Arquivo não é JSON UTF-8 válido.") from e
 if not isinstance(o,dict):raise SaveError("Formato inválido.")
 if o.get("type")=="tetris-backup" and o.get("app")=="tetris":
  if len(raw)>MAX_TEXT:raise SaveError("Backup JSON excede o limite aceito pelo jogo.")
  if o.get("v")!=1 or not isinstance(o.get("data"),dict):raise SaveError("Versão ou estrutura JSON não suportada.")
  if o.get("sum")!=fnv1a_js(compact(o["data"])):raise SaveError("Checksum FNV não confere; arquivo alterado ou incompleto.")
  validate_data(o["data"]);return SaveDocument(p,"json",o,copy.deepcopy(o["data"]))
 if o.get("format")!="TMB" or o.get("app")!="tetris":raise SaveError("Não é um backup JSON ou TMB do Tetris.")
 if o.get("fv")!=2 or o.get("scope") not in ("all","profile"):raise SaveError("Versão ou escopo TMB não suportado.")
 e=o.get("enc")
 if e is not None:
  if not isinstance(e,dict) or e.get("alg")!="AES-256-GCM" or e.get("kdf")!="PBKDF2-HMAC-SHA256":raise SaveError("Parâmetros de criptografia não suportados.")
  if not isinstance(e.get("iter"),int) or not 100000<=e["iter"]<=3000000:raise SaveError("Iterações PBKDF2 inválidas.")
  if password is None:raise PasswordRequired("Este backup TMB exige senha.")
 try:
  body=base64.b64decode(o["body"],validate=True)
  if len(body)>7_000_000:raise SaveError("Conteúdo TMB grande demais.")
  h={k:o[k] for k in ("fv","app","appVersion","engine","created","scope")};h["enc"]=e;aad=tmb_aad(h)
  if not hmac.compare_digest(hashlib.sha256(aad+body).hexdigest(),str(o.get("sha256",""))):raise SaveError("Checksum SHA-256 TMB não confere.")
  if e is None:plain=body
  else:
   from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
   from cryptography.hazmat.primitives import hashes
   from cryptography.hazmat.primitives.ciphers.aead import AESGCM
   salt,iv=base64.b64decode(e["salt"],validate=True),base64.b64decode(e["iv"],validate=True)
   if len(salt)!=16 or len(iv)!=12:raise SaveError("Salt ou IV inválido.")
   pw=unicodedata.normalize("NFKC",password or "");key=PBKDF2HMAC(algorithm=hashes.SHA256(),length=32,salt=salt,iterations=e["iter"]).derive(pw.encode());plain=AESGCM(key).decrypt(iv,body,aad)
  payload=json.loads(plain.decode())
 except SaveError:raise
 except Exception as e:raise SaveError("Senha incorreta ou arquivo TMB alterado/inválido.") from e
 if payload.get("type")!="tetris-backup-data" or payload.get("scope")!=o["scope"] or not isinstance(payload.get("data"),dict):raise SaveError("Payload TMB inválido.")
 d=payload["data"];validate_data(d)
 if o["scope"]=="profile" and len(d["profiles"])!=1:raise SaveError("Backup de perfil deve conter um perfil.")
 return SaveDocument(p,"tmb",o,copy.deepcopy(d),e is not None,password)


# Conteúdo desbloqueável confirmado no código do jogo (rewards.js, themes.js, skins.js e achv.js).
GAME_ACHIEVEMENTS = (
 "first_game","games_10","games_50","time_1h","first_tetris","tetris_5","tetris_25",
 "first_tspin","tspin_5","tspin_25","lines_100","lines_500","lines_1000","lines_2000",
 "lines_5000","level_5","level_10","level_20","combo_4","combo_5","combo_8","perfect",
 "score_10k","score_100k","sprint","daily_1","daily_7","versus_win","tourney_win","online_win"
)
GAME_REWARD_IDS = {
 "games_10":("m_games_10",1),"games_50":("m_games_50",2),"time_1h":("m_time_1h",2),
 "tetris_5":("m_tetris_5",1),"tetris_25":("m_tetris_25",2),"tspin_5":("m_tspin_5",1),
 "tspin_25":("m_tspin_25",2),"lines_100":("m_lines_100",1),"lines_500":("m_lines_500",2),
 "lines_2000":("m_lines_2000",3),"level_10":("m_level_10",2),"combo_5":("m_combo_5",1),
 "perfect":("m_perfect_1",3),"sprint":("m_sprint_1",2),"daily_1":("m_daily_1",1),"daily_7":("m_daily_7",3)
}
GAME_UNLOCKS = tuple(
 [f"theme:{i}" for i in range(4,12)] +
 ["skin:glass","skin:pixel","skin:outline","skin:candy","skin:metal"]
)


STAR_COSTS = {
 "theme:4":2,"theme:5":2,"theme:6":2,"theme:7":4,"theme:8":3,"theme:9":3,"theme:10":3,"theme:11":3,
 "skin:glass":3,"skin:pixel":2,"skin:outline":2,"skin:candy":3,"skin:metal":4,
}

def add_custom_stars(data, profile_id, amount, timestamp=None):
 """Adiciona uma quantidade escolhida de estrelas como recompensa compatível com o jogo."""
 import time
 if profile_id not in data.get("profiles", {}):
  raise SaveError("Perfil não encontrado.")
 if isinstance(amount, bool) or not isinstance(amount, int) or amount < 1 or amount > 9007199254740991:
  raise SaveError("Informe uma quantidade inteira positiva dentro do limite numérico seguro.")
 profile = data["profiles"][profile_id]
 try:
  rewards = json.loads(profile.get("rewards", "{}"))
 except Exception as exc:
  raise SaveError("Recompensas inválidas; não foi possível calcular as estrelas.") from exc
 if not isinstance(rewards, dict):
  raise SaveError("Estrutura de recompensas inválida.")
 spent_raw = profile.get("spent", "{}")
 try:
  spent = json.loads(spent_raw)
 except Exception as exc:
  raise SaveError("Desbloqueios inválidos; não foi possível calcular o saldo.") from exc
 if not isinstance(spent, dict):
  raise SaveError("Estrutura de desbloqueios inválida.")
 earned = 0
 for reward in rewards.values():
  value = reward.get("n", 0) if isinstance(reward, dict) else 0
  if isinstance(value, (int, float)) and not isinstance(value, bool) and value >= 0:
   earned += value
 spent_total = sum(STAR_COSTS.get(key, 0) for key in spent)
 current_balance = max(0, earned - spent_total)
 if earned + amount > 9007199254740991:
  raise SaveError("A quantidade ultrapassa o limite numérico seguro do jogo.")
 index = 1
 while f"save_manager_manual_{index}" in rewards:
  index += 1
 stamp = int(timestamp if timestamp is not None else time.time() * 1000)
 rewards[f"save_manager_manual_{index}"] = {"n": amount, "t": stamp}
 profile["rewards"] = compact(rewards)
 validate_data(data)
 return {"added": amount, "balance_before": current_balance, "balance_after": max(0, earned + amount - spent_total)}

def unlock_selected_content(data, profile_id, achievement_ids=(), unlock_ids=(), timestamp=None):
 """Aplica desbloqueios escolhidos, sem alterar estatísticas de partidas."""
 import time
 if profile_id not in data.get("profiles", {}):
  raise SaveError("Perfil não encontrado.")
 achievements_selected = set(achievement_ids)
 unlocks_selected = set(unlock_ids)
 if not achievements_selected.issubset(set(GAME_ACHIEVEMENTS)):
  raise SaveError("A seleção contém conquistas desconhecidas.")
 if not unlocks_selected.issubset(set(GAME_UNLOCKS)):
  raise SaveError("A seleção contém itens desconhecidos.")
 profile = data["profiles"][profile_id]
 stamp = int(timestamp if timestamp is not None else time.time() * 1000)
 def load(key):
  raw = profile.get(key, "{}")
  try:
   value = json.loads(raw)
  except Exception as exc:
   raise SaveError("Não foi possível preparar " + key + ": JSON inválido.") from exc
  if not isinstance(value, dict):
   raise SaveError("Estrutura inválida em " + key + ".")
  return value
 achievements = load("achv")
 new_achievements = [key for key in achievements_selected if not achievements.get(key)]
 for key in achievements_selected:
  achievements.setdefault(key, stamp)
 rewards = load("rewards")
 for key, (rid, amount) in GAME_REWARD_IDS.items():
  if key in achievements_selected:
   rewards.setdefault(rid, {"n": amount, "t": stamp})
 spent = load("spent")
 new_unlocks = [key for key in unlocks_selected if key not in spent]
 for key in unlocks_selected:
  spent.setdefault(key, stamp)
 profile["achv"] = compact(achievements)
 profile["rewards"] = compact(rewards)
 profile["spent"] = compact(spent)
 validate_data(data)
 return {"achievements": len(new_achievements), "unlocks": len(new_unlocks),
         "achievement_total": len(achievements_selected), "unlock_total": len(unlocks_selected)}

def unlock_all_content(data, profile_id, timestamp=None):
 """Atalho compatível para liberar todas as conquistas e cosméticos conhecidos."""
 return unlock_selected_content(data, profile_id, GAME_ACHIEVEMENTS, GAME_UNLOCKS, timestamp)

def set_progress_metric(data, profile_id, path, value):
 """Altera somente uma métrica numérica já existente em stats, preservando a estrutura."""
 if profile_id not in data.get("profiles", {}):
  raise SaveError("Perfil não encontrado.")
 if isinstance(value, bool) or not isinstance(value, (int, float)) or value < 0 or value > 9007199254740991:
  raise SaveError("Informe um número não negativo dentro do limite seguro.")
 if not isinstance(path, (list, tuple)) or not path or any(not isinstance(part, str) for part in path):
  raise SaveError("Caminho de progresso inválido.")
 profile = data["profiles"][profile_id]
 try:
  stats = json.loads(profile.get("stats", "{}"))
 except Exception as exc:
  raise SaveError("Estatísticas inválidas.") from exc
 node = stats
 for part in path[:-1]:
  if isinstance(node, dict) and part in node:
   node = node[part]
  elif isinstance(node, list) and part.isdigit() and int(part) < len(node):
   node = node[int(part)]
  else:
   raise SaveError("A métrica não existe no save; novos campos não serão inventados.")
 key = path[-1]
 if isinstance(node, dict) and key in node:
  old = node[key]
  setter = lambda new: node.__setitem__(key, new)
 elif isinstance(node, list) and key.isdigit() and int(key) < len(node):
  old = node[int(key)]
  setter = lambda new: node.__setitem__(int(key), new)
 else:
  raise SaveError("A métrica não existe no save; novos campos não serão inventados.")
 if isinstance(old, bool) or not isinstance(old, (int, float)):
  raise SaveError("A métrica selecionada não é numérica.")
 setter(value)
 profile["stats"] = compact(stats)
 validate_data(data)
 return {"before": old, "after": value}
 return {"before": old, "after": value}
