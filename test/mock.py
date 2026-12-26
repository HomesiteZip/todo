import json,datetime,re,sys
from http.server import *
from urllib.parse import urlparse,parse_qs
import subprocess
T=subprocess.check_output(['adb','shell','date','+%Y-%m-%d'],text=True).strip()
U='u1';DB={}
def put(id,kind,data,deleted=False,at=1):DB[id]={'user_id':U,'id':id,'kind':kind,'data':data,'deleted':deleted,'updated_at':at}
for n,(i,name,c) in enumerate([('c1','외주','#1E2F98'),('c2','잘 살아보세','#FACE34'),('c3','🤸 운동이라는것','#EB6B2B'),('c4','건강이야기','#CFB290'),('c5','돈','#41D9E7')]):put(i,'category',{'name':name,'color':c,'order':n})
put('t1','todo',{'date':T,'title':'인쇄소에 견적 메일 보내기','cat':'c1','done':False,'order':1})
put('t2','todo',{'date':T,'title':'포스터 시안 두 가지로 정리해서 클라이언트에게 보내고 일정 다시 확인하기','cat':'c1','done':False,'order':2,'time':'15:30','memo':'✓ a'})
put('t3','todo',{'date':T,'title':'옷장정리','cat':'c2','done':True,'order':1})
put('t4','todo',{'date':T,'title':'SECRET','cat':'c4','done':False,'order':1})
put('t5','todo',{'date':T,'title':'DELETED','cat':'c1','done':False,'order':1},True)
put('r1','routine',{'title':'런데이','cat':'c3','time':'','days':[0,1,2,3,4,5,6],'monthDay':None,'start':'2020-01-01','end':None,'order':5})
put('r2','routine',{'title':'ENDED','cat':'c3','days':[0,1,2,3,4,5,6],'monthDay':None,'start':'2020-01-01','end':'2020-02-01','order':5})
tok=[0]
class H(BaseHTTPRequestHandler):
  def log_message(s,*a):pass
  def out(s,code,o):
    b=json.dumps(o,ensure_ascii=False).encode();s.send_response(code);s.send_header('Content-Length',str(len(b)));s.end_headers();s.wfile.write(b);print(s.command,s.path,code,flush=True)
  def do_POST(s):
    b=json.loads(s.rfile.read(int(s.headers['Content-Length'])))
    if s.path.startswith('/auth'):
      if 'password' in b and b['password']!='pw123':return s.out(400,{'msg':'Invalid'})
      if 'refresh_token' in b and b['refresh_token']!=f'R{tok[0]}':return s.out(400,{'msg':'bad refresh'})
      tok[0]+=1;return s.out(200,{'access_token':f'A{tok[0]}','refresh_token':f'R{tok[0]}','expires_in':3600 if tok[0]>1 else 61,'user':{'id':U,'email':'me@test.kr'}})
    if s.headers['Authorization']!=f'Bearer A{tok[0]}':return s.out(401,{})
    print('UPSERT',json.dumps(b,ensure_ascii=False),flush=True);DB[b['id']]=b;s.out(201,None)
  def do_GET(s):
    if s.path=='/dump':return s.out(200,DB)
    if s.path=='/edit':DB['t1']['data']['title']='견적 메일 (제목 바뀜)';DB['t1']['updated_at']=99999999999999;return s.out(200,{})
    if s.headers['Authorization']!=f'Bearer A{tok[0]}':return s.out(401,{})
    q={k:v[0] for k,v in parse_qs(urlparse(s.path).query).items()};R=list(DB.values())
    if 'id' in q:R=[r for r in R if 'eq.'+r['id']==q['id']]
    if q.get('kind')=='in.(category,routine)':R=[r for r in R if r['kind']!='todo']
    if q.get('kind')=='eq.todo':
      m=re.findall(r'\d{4}-\d\d-\d\d',q['data->>date']);assert len(m)==2;R=[r for r in R if r['kind']=='todo' and r['data']['date'] in m]
    if q.get('deleted')=='is.false':R=[r for r in R if not r['deleted']]
    s.out(200,R)
ThreadingHTTPServer(('0.0.0.0',8080),H).serve_forever()
