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
