import base64,hashlib,json,os,tempfile,unittest
from pathlib import Path
from save_manager.core import open_save,fnv1a_js,compact,tmb_aad,SaveError,PasswordRequired,unlock_all_content,unlock_selected_content,set_progress_metric,add_custom_stars,GAME_ACHIEVEMENTS,GAME_UNLOCKS,validate_data
def fixture():
 st={"list":[{"id":"p1","name":"Thiago","av":2}],"current":"p1","next":2}
 return {"global":{"profiles":compact(st)},"profiles":{"p1":{"bestScore":"1200","stats":compact({"all":{"games":12,"bestScore":1200}}),"achv":compact({"first_win":True}),"history":"[]","themes":"[]"}}}
def json_file(p):
 d=fixture();o={"type":"tetris-backup","v":1,"app":"tetris","engine":"E3","created":1760000000000,"sum":fnv1a_js(compact(d)),"data":d};p.write_text(compact(o))
def tmb_file(p,encrypted=False,pw="SenhaForte123"):
 d=fixture();payload=compact({"type":"tetris-backup-data","scope":"all","profile":None,"data":d}).encode()
 h={"format":"TMB","fv":2,"app":"tetris","appVersion":"1.8.2","engine":"E3","created":1760000000000,"scope":"all","enc":None}
 if encrypted:
  from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
  from cryptography.hazmat.primitives import hashes
  from cryptography.hazmat.primitives.ciphers.aead import AESGCM
  salt,iv=os.urandom(16),os.urandom(12);it=100000;h["enc"]={"alg":"AES-256-GCM","kdf":"PBKDF2-HMAC-SHA256","iter":it,"salt":base64.b64encode(salt).decode(),"iv":base64.b64encode(iv).decode()}
  key=PBKDF2HMAC(algorithm=hashes.SHA256(),length=32,salt=salt,iterations=it).derive(pw.encode());body=AESGCM(key).encrypt(iv,payload,tmb_aad(h))
 else:body=payload
 o=dict(h);o["body"]=base64.b64encode(body).decode();o["sha256"]=hashlib.sha256(tmb_aad(h)+body).hexdigest();p.write_text(compact(o))
class Tests(unittest.TestCase):
 def setUp(self):self.tmp=tempfile.TemporaryDirectory();self.p=Path(self.tmp.name)/"backup.json"
 def tearDown(self):self.tmp.cleanup()
 def test_fnv(self):self.assertEqual(fnv1a_js("hello"),"4f9f2cab")
 def test_json_edit_roundtrip(self):
  json_file(self.p);d=open_save(self.p);d.set_value("p1","bestScore","999999");d.set_value("p1","stats",'{"all":{"games":99,"bestScore":999999}}');self.p.write_bytes(d.encoded());r=open_save(self.p)
  self.assertEqual(r.data["profiles"]["p1"]["bestScore"],"999999");self.assertEqual(json.loads(r.data["profiles"]["p1"]["stats"])["all"]["games"],99)
 def test_preserves_replays_and_future_fields(self):
  json_file(self.p)
  o=json.loads(self.p.read_text())
  replay_value=compact({"items":[{"score":12345,"moves":[1,2,3]}]})
  future_value="future:value/with spaces"
  o["data"]["profiles"]["p1"]["replays"]=replay_value
  o["data"]["profiles"]["p1"]["futureExtension"]=future_value
  o["sum"]=fnv1a_js(compact(o["data"]))
  self.p.write_text(compact(o))
  d=open_save(self.p)
  self.assertEqual(d.data["profiles"]["p1"]["replays"],replay_value)
  self.assertEqual(d.data["profiles"]["p1"]["futureExtension"],future_value)
  d.set_value("p1","replays",compact({"items":[{"score":54321}]}))
  self.p.write_bytes(d.encoded())
  reopened=open_save(self.p)
  self.assertEqual(json.loads(reopened.data["profiles"]["p1"]["replays"])["items"][0]["score"],54321)
  self.assertEqual(reopened.data["profiles"]["p1"]["futureExtension"],future_value)
 def test_tmb_plain(self):
  tmb_file(self.p);d=open_save(self.p);d.set_value("p1","bestScore","4321");self.p.write_bytes(d.encoded());self.assertEqual(open_save(self.p).data["profiles"]["p1"]["bestScore"],"4321")
 def test_tmb_encrypted(self):
  tmb_file(self.p,True)
  with self.assertRaises(PasswordRequired):open_save(self.p)
  d=open_save(self.p,"SenhaForte123");d.set_value("p1","bestScore","7777");self.p.write_bytes(d.encoded());self.assertEqual(open_save(self.p,"SenhaForte123").data["profiles"]["p1"]["bestScore"],"7777")
 def test_bad_password_and_tamper(self):
  tmb_file(self.p,True)
  with self.assertRaises(SaveError):open_save(self.p,"errada")
  o=json.loads(self.p.read_text());o["created"]+=1;self.p.write_text(compact(o))
  with self.assertRaises(SaveError):open_save(self.p,"SenhaForte123")
 def test_invalid_json_and_unknown_key(self):
  json_file(self.p);d=open_save(self.p)
  with self.assertRaises(SaveError):d.set_value("p1","stats","{broken")
  o=json.loads(self.p.read_text());o["data"]["profiles"]["p1"]["hacked"]="opaque future field";o["sum"]=fnv1a_js(compact(o["data"]));self.p.write_text(compact(o))
  reopened=open_save(self.p)
  self.assertEqual(reopened.data["profiles"]["p1"]["hacked"],"opaque future field")
  self.p.write_bytes(reopened.encoded())
  self.assertEqual(open_save(self.p).data["profiles"]["p1"]["hacked"],"opaque future field")


 def test_add_custom_stars(self):
  data=fixture()
  data["profiles"]["p1"]["rewards"]=compact({"existing":{"n":3,"t":100}})
  data["profiles"]["p1"]["spent"]=compact({"theme:4":100})
  result=add_custom_stars(data,"p1",250, timestamp=123456)
  profile=data["profiles"]["p1"]
  rewards=json.loads(profile["rewards"])
  self.assertEqual(result,{"added":250,"balance_before":1,"balance_after":251})
  self.assertEqual(rewards["existing"]["n"],3)
  self.assertEqual(rewards["save_manager_manual_1"],{"n":250,"t":123456})
  validate_data(data)

 def test_add_custom_stars_rejects_invalid_amount(self):
  data=fixture()
  for amount in (0,-1,1.5,True,9007199254740992):
   with self.subTest(amount=amount):
    with self.assertRaises(SaveError):add_custom_stars(data,"p1",amount)


 def test_unlock_all_content_preserves_gameplay_data(self):
  data=fixture()
  data["profiles"]["p1"]["replays"]=compact({"items":[{"score":123}]})
  before_stats=data["profiles"]["p1"]["stats"]
  result=unlock_all_content(data,"p1",timestamp=123456)
  profile=data["profiles"]["p1"]
  self.assertEqual(result["achievements"],len(GAME_ACHIEVEMENTS))
  self.assertEqual(result["unlocks"],len(GAME_UNLOCKS))
  self.assertTrue(set(GAME_ACHIEVEMENTS).issubset(set(json.loads(profile["achv"]))))
  self.assertEqual(set(json.loads(profile["spent"])),set(GAME_UNLOCKS))
  self.assertEqual(profile["stats"],before_stats)
  self.assertEqual(json.loads(profile["replays"])["items"][0]["score"],123)
  validate_data(data)
 def test_unlock_all_is_idempotent(self):
  data=fixture()
  first=unlock_all_content(data,"p1",timestamp=123)
  second=unlock_all_content(data,"p1",timestamp=456)
  self.assertEqual(first["achievements"],len(GAME_ACHIEVEMENTS))
  self.assertEqual(first["unlocks"],len(GAME_UNLOCKS))
  self.assertEqual(second["achievements"],0)
  self.assertEqual(second["unlocks"],0)


 def test_selective_unlock_only_changes_selected_items(self):
  data=fixture()
  result=unlock_selected_content(data,"p1",["games_10","first_game"],["theme:4","skin:glass"],timestamp=123)
  profile=data["profiles"]["p1"]
  self.assertEqual(result,{"achievements":2,"unlocks":2,"achievement_total":2,"unlock_total":2})
  self.assertEqual(set(json.loads(profile["achv"])),{"first_win","games_10","first_game"})
  self.assertEqual(set(json.loads(profile["spent"])),{"theme:4","skin:glass"})
  self.assertEqual(json.loads(profile["rewards"])["m_games_10"],{"n":1,"t":123})
  self.assertNotIn("m_games_50",json.loads(profile["rewards"]))
  with self.assertRaises(SaveError):
   unlock_selected_content(data,"p1",["unknown-achievement"],[])

 def test_progress_metric_updates_existing_nested_values_only(self):
  data=fixture()
  data["profiles"]["p1"]["stats"]=compact({"all":{"games":12,"bestScore":1200},"modes":[{"lines":50}]})
  result=set_progress_metric(data,"p1",["all","games"],99)
  self.assertEqual(result,{"before":12,"after":99})
  set_progress_metric(data,"p1",["modes","0","lines"],80)
  stats=json.loads(data["profiles"]["p1"]["stats"])
  self.assertEqual(stats["all"]["games"],99)
  self.assertEqual(stats["modes"][0]["lines"],80)
  with self.assertRaises(SaveError):
   set_progress_metric(data,"p1",["all","newMetric"],1)
  with self.assertRaises(SaveError):
   set_progress_metric(data,"p1",["all","games"],-1)

if __name__=="__main__":unittest.main()
