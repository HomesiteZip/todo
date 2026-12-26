import subprocess as sp,re,time,json,urllib.request as u,sys,os
os.makedirs('out',exist_ok=True)
def sh(*a):return sp.run(['adb','shell',*a],capture_output=True,text=True).stdout
def shot(n):open(f'out/{n}.png','wb').write(sp.run(['adb','exec-out','screencap','-p'],capture_output=True).stdout)
def ui():
  for _ in range(6):
    sh('uiautomator','dump','/sdcard/u.xml');x=sh('cat','/sdcard/u.xml')
    if '<node' in x:return x
    time.sleep(1)
  return ''
def nodes():
  return [(m.group(1),list(map(int,re.findall(r'\d+',m.group(2)))),m.group(0)) for m in re.finditer(r'<node [^>]*?text="([^"]*)"[^>]*?bounds="([^"]+)"[^>]*>',ui())]
def tap(t,desc=False):
  for _ in range(8):
    for tx,b,raw in nodes():
      if (f'content-desc="{t}"' in raw) if desc else tx==t:
        sh('input','tap',str((b[0]+b[2])//2),str((b[1]+b[3])//2));time.sleep(1.5);return
    time.sleep(1)
  shot('fail');raise SystemExit('not found '+t+' '+str([n[0] for n in nodes()]))
def texts():return [n[0] for n in nodes() if n[0]]
F=[0]
def ok(c,m):print('ok  ' if c else 'FAIL',m,flush=True);F[0]|=not c
def db():return json.load(u.urlopen('http://localhost:8080/dump'))
P='app.haruzip.widget/.'
sh('settings','put','secure','show_ime_with_hard_keyboard','0')
def prev():sh('am','start','-W','-n',P+'PreviewActivity');time.sleep(3)
prev();ok('여기를 눌러 로그인해 주세요' in texts(),'logged out state')
sh('am','start','-W','-n',P+'MainActivity');time.sleep(2);shot('1_login')
def login(pw):
  tap2=[n for n in nodes() if 'EditText' in n[2]]
  for n,v in zip(tap2,['me@test.kr',pw]):
    b=n[1];sh('input','tap',str((b[0]+b[2])//2),str((b[1]+b[3])//2));time.sleep(1);sh('input','keyevent','KEYCODE_MOVE_END');sh('input','keyevent',*['67']*20);sh('input','text',v);time.sleep(1)
  sh('input','keyevent','111');time.sleep(1);tap('로그인')
login('bad');time.sleep(2);ok(any('맞지 않아요' in t for t in texts()),'wrong password message')
login('pw123');time.sleep(4);shot('2_home');ok(any('연결됐어요' in t for t in texts()),'login')
time.sleep(2);prev();t=texts();print(t);shot('3_widget')
ok('할 일' in t and '한 일' in t and t.index('할 일')<t.index('런데이')<t.index('한 일')<t.index('옷장정리'),'sections')
ok(not any(x in t for x in['SECRET','DELETED','ENDED']),'hidden, deleted, ended not shown')
u.urlopen('http://localhost:8080/edit').read()
tap('인쇄소에 견적 메일 보내기');time.sleep(5);d=db()['t1'];ok(d['data']['done'] is True and '제목 바뀜' in d['data']['title'] and d['updated_at']>99999999999999,'check keeps newer edit')
tap('런데이');time.sleep(5);r=[v for k,v in db().items() if k.startswith('r_r1_')];ok(len(r)==1 and r[0]['data']['done'] and r[0]['data']['routine']=='r1','routine check')
tap('옷장정리');time.sleep(5);ok(db()['t3']['data']['done'] is False,'uncheck')
t=texts();shot('4_checked');ok(t.index('한 일')<t.index('런데이') and t.index('옷장정리')<t.index('한 일'),'moved between sections')
sh('svc','wifi','disable');sh('svc','data','disable');time.sleep(3)
tap('할 일 추가',True);time.sleep(2);shot('5_add');sh('input','text','offline-add');time.sleep(1);sh('input','keyevent','66');time.sleep(3)
prev();ok('offline-add' in texts() and not any(v['data'].get('title')=='offline-add' for v in db().values()),'offline add shows at once')
sh('svc','wifi','enable');sh('svc','data','enable')
for _ in range(40):
  time.sleep(3)
  if any(v['data'].get('title')=='offline-add' for v in db().values()):break
v=[v for v in db().values() if v['data'].get('title')=='offline-add'];ok(len(v)==1 and v[0]['data']['cat']=='c1','offline add uploaded later')
sh('cmd','uimode','night','yes');time.sleep(3);prev();shot('6_dark');sh('cmd','uimode','night','no');time.sleep(2)
# real launcher
sh('input','keyevent','3');time.sleep(2);sh('am','start','-W','-n',P+'MainActivity');time.sleep(3);tap('바탕화면에 위젯 추가');time.sleep(3);shot('7_pin')
for lab in ['Add to home screen','Add automatically','ADD AUTOMATICALLY','Add to Home screen']:
  if lab in texts():tap(lab);break
time.sleep(3);sh('input','keyevent','3');time.sleep(5);shot('8_launcher');t=texts();print(t);ok('옷장정리' in t,'widget on launcher')
if '옷장정리' in t:tap('옷장정리');time.sleep(5);ok(db()['t3']['data']['done'] is True,'tap on launcher widget');shot('9_launcher_tapped')
print(sh('logcat','-d','-s','haru:*','AndroidRuntime:E')[-4000:])
sys.exit(F[0])
