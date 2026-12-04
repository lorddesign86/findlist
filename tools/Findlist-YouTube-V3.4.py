"""Findlist — YouTube public data pilot. Python 3.10+ with Tk."""
import json
import os
import re
import threading
import tkinter as tk
from queue import Queue, Empty
from tkinter import ttk, messagebox
from urllib.parse import urlencode, unquote, urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError

SETUP = """
begin;
create or replace function public.findlist_existing_v33()
returns jsonb language sql security definer set search_path='' as $$
 select coalesce(jsonb_agg(channel_id),'[]'::jsonb) from findlist_yt.channels
$$;
create or replace function public.findlist_add_v33(payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare cid text := payload->'channel'->>'id';
begin
 lock table findlist_yt.channels in share row exclusive mode;
 if exists(select 1 from findlist_yt.channels where channel_id=cid) then
  return jsonb_build_object('skipped',true,'channel_id',cid);
 end if;
 return public.findlist_yt_import_v3(payload);
end; $$;
revoke all on function public.findlist_existing_v33(), public.findlist_add_v33(jsonb) from public,anon,authenticated;
grant execute on function public.findlist_existing_v33(), public.findlist_add_v33(jsonb) to service_role;
notify pgrst, 'reload schema';
commit;
select jsonb_array_length(public.findlist_existing_v33()) as "기존 채널 수";
"""
VERIFY = """select c.title,c.channel_id,c.subscribers,c.fetched_at,
c.details->>'country' as country,c.details->'business' as public_mentions,
c.details->>'banner' as banner,
count(v.video_id) as saved_videos
from findlist_yt.channels c left join findlist_yt.videos v using(channel_id)
group by c.channel_id order by c.fetched_at desc limit 10;"""


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


from http.client import HTTPException


class ServiceError(RuntimeError):
    pass


class ChannelError(RuntimeError):
    pass


retry_context = threading.local()


def request(url, headers, body=None):
    source = "YouTube " + urlsplit(url).path.split("/")[-1] if body is None else "Supabase"
    for attempt in range(4):
        try:
            return send_request(url,headers,body)
        except HTTPError as exc:
            reason = f"HTTP {exc.code}"
            if exc.code not in (408,429,500,502,503,504):
                raise
        except (OSError,HTTPException,json.JSONDecodeError) as exc:
            reason = type(getattr(exc,"reason",exc)).__name__
        if attempt == 3:
            raise ServiceError(f"{source} · {reason} · 재시도 3회 실패")
        delay = 2 ** (attempt+1)
        getattr(retry_context,"emit",lambda x:None)(f"{source} · {reason} · {delay}초 후 재시도 {attempt+1}/3")
        if getattr(retry_context,"stop",threading.Event()).wait(delay):
            raise ServiceError("사용자 일시정지")


def send_request(url, headers, body=None):
    data = None if body is None else json.dumps(body).encode()
    req = Request(url, data=data, headers=headers)
    try:
        with build_opener(NoRedirect).open(req, timeout=25) as response:
            return json.load(response)
    except HTTPError as error:
        if error.code in (408,500,502,503,504):
            error.close()
            raise
        source = "YouTube" if body is None else "Supabase"
        try:
            details=json.loads(error.read(8192))
            code=details.get("code") or details["error"]["errors"][0]["reason"]
            if not re.fullmatch(r"[A-Za-z0-9_]{1,60}",str(code)):
                code=""
        except (ValueError,KeyError,IndexError,TypeError,AttributeError):
            code=""
        finally:
            error.close()
        if error.code==429 and code not in ('quotaExceeded','dailyLimitExceeded','QUOTA_EXCEEDED'):
            raise
        if body is None and error.code==404 and "/playlistItems?" in url:
            raise ChannelError("업로드 목록 없음 · HTTP 404")
        if body is not None and code in ("22P05","22021","22003","23505"):
            raise ChannelError(f"Supabase 데이터 오류 · {code}")
        hint = {400:"입력값과 API 설정을 확인하세요.",401:"프로젝트 URL과 Secret key를 확인하세요.",
                403:"키 권한, API 활성화 및 할당량을 확인하세요.",
                404:"채널 또는 신규 전용 SQL 실행 여부를 확인하세요.",
                429:"호출 한도를 확인하세요."}.get(error.code,"설정과 서비스 상태를 확인하세요.")
        raise ServiceError(f"{source} HTTP {error.code} {code} · {hint}") from None


def channel_filter(value):
    value = value.strip()
    if value.startswith(("https://", "http://")):
        url = urlsplit(value)
        if url.hostname not in ("youtube.com","www.youtube.com","m.youtube.com"):
            raise RuntimeError("유튜브 채널 주소를 입력하세요.")
        parts = unquote(url.path).strip("/").split("/")
        value = parts[1] if parts[0]=="channel" and len(parts)>1 else parts[0]
    if re.fullmatch(r"UC[\w-]{22}",value,re.ASCII):
        return {"id":value}
    if re.fullmatch(r"@[^/?#\s]+",value):
        return {"forHandle":value}
    raise RuntimeError("@핸들 또는 UC로 시작하는 채널 ID를 입력하세요.")


def thumbnail(snippet):
    images = snippet.get("thumbnails",{})
    return next((images[s]["url"] for s in ("maxres","standard","high","medium","default") if s in images),None)


def public_text(text):
    lines = text.splitlines()
    contacts = []
    for i, line in enumerate(lines):
        context = "\n".join(lines[max(0,i-1):i+1])
        if re.search(r"광고|협찬|제휴|협업|비즈니스|비지니스|사업\s*문의|섭외|business|partnership|sponsor|collab",context,re.I):
            for email in re.findall(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}",line):
                contacts.append(dict(email=email,context=context))
    return dict(description=text,business=contacts,
                links=list(dict.fromkeys(u.rstrip(".,)]>") for u in re.findall(r'https?://[^\s<>"]+',text))),
                hashtags=list(dict.fromkeys(re.findall(r"(?<!\w)#[\w가-힣]+",text))))


def channel_details(item,terms):
    info = item["snippet"]
    brand = item.get("brandingSettings",{})
    words = [t.strip() for t in terms.split(" · ") if t.strip()]
    return dict(**public_text(info.get("description","")),url="https://www.youtube.com/channel/"+item["id"],
                country=info.get("country"),created=info.get("publishedAt"),language=info.get("defaultLanguage"),
                profile_images=info.get("thumbnails",{}),banner=brand.get("image",{}).get("bannerExternalUrl"),
                keywords=brand.get("channel",{}).get("keywords"),topics=item.get("topicDetails",{}),
                search_terms=words,search_categories=[t for t,keys in TOPICS.items() if set(keys).intersection(words)],
                uploads=item["contentDetails"]["relatedPlaylists"]["uploads"],status=item.get("status",{}))


def video_details(video):
    info = video["snippet"]
    return dict(**public_text(info.get("description","")),url="https://www.youtube.com/watch?v="+video["id"],
                thumbnails=info.get("thumbnails",{}),tags=info.get("tags",[]),category_id=info.get("categoryId"),
                audio_language=info.get("defaultAudioLanguage"),language=info.get("defaultLanguage"),
                paid=video.get("paidProductPlacementDetails",{}).get("hasPaidProductPlacement"),
                live=video.get("liveStreamingDetails",{}),broadcast=info.get("liveBroadcastContent"),
                topics=video.get("topicDetails",{}),content=video.get("contentDetails",{}),status=video.get("status",{}))



def collect(key, value, terms=""):
    def api(route, **params):
        url = "https://www.googleapis.com/youtube/v3/"+route+"?"+urlencode(params)
        return request(url,{"X-Goog-Api-Key":key})["items"]

    found = api("channels",part="snippet,statistics,contentDetails,brandingSettings,topicDetails,status",**channel_filter(value))
    if not found:
        raise RuntimeError("채널을 찾지 못했습니다. @핸들을 확인하세요.")
    item = found[0]
    info, stats = item["snippet"], item["statistics"]
    channel = dict(id=item["id"],title=info["title"],handle=info.get("customUrl"),
                   thumbnail=thumbnail(info),views=stats.get("viewCount"),
                   video_count=stats.get("videoCount"),
                   subscribers=None if stats.get("hiddenSubscriberCount") else stats.get("subscriberCount"))
    channel["details"] = channel_details(item, terms)
    playlist = item["contentDetails"]["relatedPlaylists"]["uploads"]
    uploads = api("playlistItems",part="contentDetails",playlistId=playlist,maxResults=50)
    ids = list(dict.fromkeys(x["contentDetails"]["videoId"] for x in uploads))
    videos = []
    if ids:
        parts = "snippet,statistics,contentDetails,status,topicDetails,liveStreamingDetails,recordingDetails"
        try:
            items = api("videos",part=parts+",paidProductPlacementDetails",id=",".join(ids))
        except RuntimeError as exc:
            if "HTTP 400" not in str(exc) and "HTTP 403 forbidden " not in str(exc):
                raise
            items = api("videos",part=parts,id=",".join(ids))
            channel["details"]["notice"] = "유료 광고 표시 필드 조회 불가"
        for video in items:
            snippet = video["snippet"]
            if snippet["channelId"] != channel["id"] or video["status"]["privacyStatus"]!="public":
                continue
            stats = video.get("statistics",{})
            videos.append(dict(id=video["id"],title=snippet["title"],published_at=snippet["publishedAt"],
                               thumbnail=thumbnail(snippet),duration=video.get("contentDetails",{}).get("duration"),
                               views=stats.get("viewCount"),likes=stats.get("likeCount"),
                               comments=stats.get("commentCount"),details=video_details(video)))
    if ids and not videos:
        raise RuntimeError("조회 가능한 공개 영상이 없어 저장을 중단했습니다.")
    return {"channel":channel,"videos":videos}


def rpc(url, secret, route, payload):
    url = url.rstrip("/")
    if not re.fullmatch(r"https://[a-z0-9]{20}\.supabase\.co",url):
        raise RuntimeError("Supabase 기본 Project URL을 확인하세요.")
    if not re.fullmatch(r"sb_secret_[\w-]+",secret):
        raise RuntimeError("Supabase Secret key 형식을 확인하세요.")
    return request(url+"/rest/v1/rpc/"+route,
                     {"apikey":secret,"Content-Type":"application/json"},payload)


def save(url, secret, snapshot):
    result = rpc(url,secret,"findlist_add_v33",{"payload": snapshot})
    if result.get("skipped"): return False
    if result.get("channel_id")!=snapshot["channel"]["id"] or result.get("count")!=len(snapshot["videos"]):
        raise RuntimeError("저장 결과를 SQL로 확인하세요.")


import csv
from datetime import datetime, timezone, timedelta
from tkinter import filedialog

TOPICS = {
    "맛집·외식": ["부산 맛집","성수동 맛집","제주 로컬 맛집"],
    "IT·테크": ["노트북 비교","무선이어폰 리뷰","태블릿 추천"],
    "뷰티": ["쿠션 비교","향수 추천","올리브영 하울"],
    "일상·브이로그": ["신혼 일상 브이로그","퇴사 브이로그","워킹맘 브이로그"],
    "식품·요리": ["밀키트 추천","다이어트 도시락","냉동식품 추천"],
    "패션": ["남자 코디","가방 추천","운동화 리뷰"],
    "생활·리빙": ["자취 필수템","인테리어 소품","다이소 추천템"],
    "여행·숙박": ["호캉스 추천","일본 여행 경비","풀빌라 후기"],
    "육아·가족": ["유모차 비교","키즈펜션 후기","출산 준비물"],
    "운동·건강": ["러닝화 추천","단백질 쉐이크 리뷰","등산 장비 추천"],
    "반려동물": ["강아지 간식 추천","고양이 모래 비교","반려견 동반 여행"],
    "자동차": ["전기차 리뷰","블랙박스 리뷰","중고차 추천"],
    "게임": ["스팀게임 추천","게임패드 리뷰","콘솔게임 추천"],
    "앱·서비스": ["영어 공부 앱","AI 도구 추천","영상 편집 앱"],
}
ALL = "전체 분야"


def keywords(topic):
    return [word for name, words in TOPICS.items() if topic in (ALL, name) for word in words]


def discover(key, terms, progress):
    def api(route, **params):
        url = "https://www.googleapis.com/youtube/v3/" + route + "?" + urlencode(params)
        return request(url, {"X-Goog-Api-Key":key})["items"]

    cutoff = (datetime.now(timezone.utc)-timedelta(days=90)).strftime("%Y-%m-%dT%H:%M:%SZ")
    hits = {}
    for num, term in enumerate(terms, 1):
        progress(f"검색 {num}/{len(terms)} · {term}")
        items = api("search", part="snippet", type="video", q=term, maxResults=50,
                    regionCode="KR", relevanceLanguage="ko", publishedAfter=cutoff)
        for item in items:
            snippet = item["snippet"]
            cid = snippet["channelId"]
            hits.setdefault(cid, {})[term] = snippet["title"]
    ids = list(hits)
    rows = []
    for start in range(0, len(ids), 50):
        progress(f"채널 국가와 구독자 확인 중 · {start+1}/{len(ids)}")
        for item in api("channels", part="snippet,statistics", id=",".join(ids[start:start+50]), maxResults=50):
            cid = item["id"]
            info, stats = item["snippet"], item["statistics"]
            country = info.get("country")
            if country and country != "KR":
                continue
            if not country and not any(re.search("[가-힣]", title) for title in hits[cid].values()):
                continue
            subs = None if stats.get("hiddenSubscriberCount") else stats.get("subscriberCount")
            rows.append((info["title"], country or "미설정", int(subs) if subs is not None else None,
                         " · ".join(hits[cid]), info.get("customUrl",""), cid))
    return sorted(rows, key=lambda r:(r[1]!="KR", -(r[2] or 0)))


def discovery_page(parent, tabs, detail, inputs, load_channel):
    parent.columnconfigure(0,weight=1)
    parent.rowconfigure(6,weight=1)
    ttk.Label(parent,text="국내 유튜버 후보 찾기",font=("Malgun Gothic",17,"bold")).grid(row=0,sticky="w")
    api_key = tabs.nametowidget(tabs.tabs()[0]).values[0]
    inputs[0].configure(textvariable=api_key)
    bar = ttk.Frame(parent)
    bar.grid(row=1,sticky="ew",pady=9)
    ttk.Label(bar,text="YouTube API Key  ").pack(side="left")
    ttk.Entry(bar,textvariable=api_key,show="*",width=46).pack(side="left")
    topic = ttk.Combobox(bar,values=[*TOPICS,ALL],state="readonly",width=19)
    topic.pack(side="left",padx=12)
    topic.set("일상·브이로그")
    terms = tk.Text(parent,height=4,wrap="word",font=("Malgun Gothic",10))
    terms.grid(row=2,sticky="ew")
    def reset(event=None):
        terms.delete("1.0","end")
        terms.insert("1.0",", ".join(keywords(topic.get())))
    topic.bind("<<ComboboxSelected>>",reset)
    reset()
    ttk.Label(parent,text="검색어는 쉼표로 구분 · 최근 90일 영상 기준 · 검색어당 최대 50개 영상에서 채널 추출").grid(row=3,sticky="w")
    controls = ttk.Frame(parent)
    controls.grid(row=4,sticky="ew",pady=10)
    minimum = tk.StringVar(value="1000")
    include = tk.BooleanVar(value=False)
    status = tk.StringVar(value="기본 조건은 채널 국가 KR입니다. 국가 미설정 후보는 한국어 제목이 있는 경우만 포함합니다.")
    ttk.Label(parent,textvariable=status,wraplength=880).grid(row=5,sticky="w")
    headers = ("채널명","국가","구독자","발견 검색어","핸들","채널 ID")
    wrap = ttk.Frame(parent)
    wrap.grid(row=6,sticky="nsew",pady=8)
    table = ttk.Treeview(wrap,columns=headers,show="headings",selectmode="browse")
    for name,width in zip(headers,(180,65,90,270,130,210)):
        table.heading(name,text=name,anchor="w")
        table.column(name,width=width,stretch=False)
    for orient in ("vertical","horizontal"):
        vertical = orient=="vertical"
        scroll = ttk.Scrollbar(wrap,orient=orient,command=table.yview if vertical else table.xview)
        scroll.pack(side="right" if vertical else "bottom",fill="y" if vertical else "x")
        table.configure(**{("yscrollcommand" if vertical else "xscrollcommand"):scroll.set})
    table.pack(fill="both",expand=True)
    results, visible = [], []
    messages = Queue()

    def display(*args):
        if not minimum.get().isdigit() or len(minimum.get())>12:
            status.set("최소 구독자 수는 숫자로 입력하세요.")
            return
        floor = int(minimum.get())
        visible[:] = [r for r in results if (include.get() or r[1]=="KR") and (r[2] or 0)>=floor]
        table.delete(*table.get_children())
        for row in visible:
            count = "비공개" if row[2] is None else f"{row[2]:,}"
            table.insert("","end",iid=row[-1],values=(*row[:2],count,*row[3:]))
        status.set(f"국내 후보 {len(results)}개 중 {len(visible)}개 표시 · 중복 채널 제거 · 최소 0명 설정 시 비공개 포함")

    def poll_search():
        try:
            kind, value = messages.get_nowait()
        except Empty:
            parent.after(100,poll_search)
            return
        if kind=="progress":
            status.set(value)
            parent.after(20,poll_search)
            return
        start.configure(state="normal")
        if kind=="error":
            status.set(value)
            return
        results[:] = value
        display()

    def search():
        key = api_key.get().strip()
        words = list(dict.fromkeys(w.strip() for w in re.split(r"[,，\n]",terms.get("1.0","end")) if w.strip()))
        if not key or not 1<=len(words)<=100:
            status.set("YouTube API Key와 검색어 1~100개를 입력하세요.")
            return
        if len(words)>10 and not messagebox.askokcancel("검색 횟수",f"검색 API를 {len(words)}회 사용합니다. 진행할까요?"):
            return
        results.clear()
        display()
        start.configure(state="disabled")
        def worker():
            try:
                rows = discover(key,words,lambda msg:messages.put(("progress",msg)))
                messages.put(("done",rows))
            except RuntimeError as exc:
                messages.put(("error",str(exc)))
            except Exception:
                messages.put(("error","네트워크와 API 응답을 확인하세요."))
        threading.Thread(target=worker,daemon=True).start()
        parent.after(100,poll_search)

    def export():
        if not visible:
            status.set("저장할 후보가 없습니다.")
            return
        path = filedialog.asksaveasfilename(defaultextension=".csv",initialfile="Findlist-KR.csv")
        if not path:
            return
        try:
            with open(path,"w",newline="",encoding="utf-8-sig") as output:
                writer = csv.writer(output)
                writer.writerow([*headers,"채널 URL"])
                for row in visible:
                    writer.writerow(["'"+v if isinstance(v,str) and v.lstrip().startswith(("=","+","-","@")) else v for v in row]+["https://www.youtube.com/channel/"+row[-1]])
            status.set(f"{len(visible)}개 채널 CSV 저장 완료")
        except OSError:
            status.set("파일이 열려 있는지 확인하고 다시 저장하세요.")

    def open_row(event=None):
        if table.selection() and not inputs[1].instate(["disabled"]):
            inputs[1].delete(0,"end")
            inputs[1].insert(0,table.selection()[0])
            tabs.select(detail)
            load_channel(False,table.item(table.selection()[0],"values")[3])
    start = ttk.Button(controls,text="국내 후보 검색",command=search)
    start.pack(side="left")
    ttk.Label(controls,text="   최소 구독자 ").pack(side="left")
    ttk.Entry(controls,textvariable=minimum,width=9).pack(side="left")
    minimum.trace_add("write",display)
    ttk.Checkbutton(controls,text="국가 미설정 포함",variable=include,command=display).pack(side="left",padx=8)
    ttk.Button(controls,text="CSV 저장",command=export).pack(side="right")
    ttk.Button(controls,text="선택 채널 조회",command=open_row).pack(side="right",padx=8)
    table.bind("<Double-1>",open_row)
    ttk.Label(parent,text="채널을 더블클릭하면 영상 목록을 조회합니다. Supabase 저장은 상세 화면에서 진행하세요.").grid(row=7,sticky="w")


from pathlib import Path
import ctypes
from ctypes import wintypes
import time

BASE = Path(os.environ.get("LOCALAPPDATA",str(Path.home()))) / "Findlist"
CONFIG = BASE / "settings.dpapi"
CHECKPOINT = BASE / "new-only-v33.json"


def protect(data, decrypt=False):
    class Blob(ctypes.Structure):
        _fields_ = [("size", wintypes.DWORD), ("data", ctypes.c_void_p)]
    buf = ctypes.create_string_buffer(data)
    source = Blob(len(data),ctypes.addressof(buf))
    target = Blob()
    crypt = ctypes.windll.crypt32
    func = crypt.CryptUnprotectData if decrypt else crypt.CryptProtectData
    if not func(ctypes.byref(source),None,None,None,None,1,ctypes.byref(target)):
        raise OSError("Windows data protection unavailable")
    try:
        return ctypes.string_at(target.data,target.size)
    finally:
        ctypes.windll.kernel32.LocalFree(ctypes.c_void_p(target.data))


def atomic(path, data):
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_bytes(data)
    tmp.replace(path)


import sys, subprocess, msvcrt
from contextlib import contextmanager
SEEDS={k:list(v) for k,v in TOPICS.items()}
EXTRA=['','실사용 후기','추천','비교','브이로그','장단점','내돈내산','신제품','가성비','입문','한달 후기','베스트','솔직 후기','협찬','신상','추천템','언박싱','인기','리뷰','체험기','사용기','꿀팁','체험단','순위','초보','선물','최신','직접 써본','추천 리스트','후기']
def next_word(n):
    cycle,offset=divmod(n,42)
    name=list(SEEDS)[offset%14]
    seed=SEEDS[name][offset//14]
    season,idx=divmod(cycle,len(EXTRA))
    suffix=EXTRA[idx]
    if idx:
        custom={
            '맛집·외식':['현지인 추천','혼밥','데이트 코스','웨이팅','가성비 맛집','점심','저녁','먹방','주말 나들이','예약','솔직 리뷰','핫플','회식','디저트','맛집 투어','숨은 맛집','재방문','노포','신상 맛집','미식 여행','브이로그','한식','양식','일식','중식','혼술','파스타','고기집','카페'],
            '일상·브이로그':['평일 루틴','주말 일상','집밥','아침 루틴','퇴근 후','자기관리','카페 투어','장보기','데일리룩','운동','취미','쇼핑','데이트','맛집','여행','집 꾸미기','살림','뷰티','소비 기록','출근 준비','도시락','산책','요리','쇼핑 하울','휴일','캠핑','소확행','일주일','선물'],
            '여행·숙박':['자유여행','숙소 추천','가족 여행','커플 여행','가성비','일정','맛집','여행 준비','혼자 여행','렌터카','예약 팁','여행 코스','여행 브이로그','교통','경비 공개','여행 꿀팁','여행지 추천','내돈내산','휴양지','여행 후기','아이와 함께','숙박 후기','여행 계획','주말 여행','쇼핑','호캉스','수영장','조식','여행 필수품']
        }
        if name in custom: suffix=custom[name][idx-1]
    if seed.endswith(suffix) and suffix: suffix='직접 비교 '+suffix
    prefix=['','요즘','직장인','주말','처음','한국','일상','직접 경험한','인기 유튜버','대학생','신혼부부','2030','가족','오늘의','나만의','제대로 알아보는']
    stamp=prefix[season%len(prefix)]
    if season>=len(prefix): stamp=datetime.now().strftime('%Y년 %m월 ')+stamp
    return name,' '.join(filter(None,[stamp,seed,suffix]))
@contextmanager
def exclusive():
    BASE.mkdir(parents=True,exist_ok=True)
    with (BASE/'new-only.lock').open('a+b') as f:
        f.seek(0)
        try: msvcrt.locking(f.fileno(),msvcrt.LK_NBLCK,1)
        except OSError: raise RuntimeError('신규 수집이 이미 실행 중입니다.') from None
        try: yield
        finally:
            f.seek(0)
            msvcrt.locking(f.fileno(),msvcrt.LK_UNLCK,1)

def batch(key,url,secret,emit,stop):
    with exclusive():
        return run_new(key,url,secret,emit,stop)

def run_new(key,url,secret,emit,stop):
    retry_context.emit=emit
    retry_context.stop=stop
    existing=rpc(url,secret,"findlist_existing_v33",{})
    if not isinstance(existing,list): raise RuntimeError("기존 채널 확인 실패")
    known=set(existing)
    statefile=BASE/'new-v34.json'
    state={'project':url,'cursor':0,'pending':{},'used':[]}
    if statefile.exists():
        state=json.loads(statefile.read_text(encoding='utf8'))
        if state['project'].rstrip('/')!=url.rstrip('/'): raise RuntimeError('기존 작업과 프로젝트가 다릅니다.')
    elif CHECKPOINT.exists():
        old=json.loads(CHECKPOINT.read_text(encoding='utf8'))
        if old['project'].rstrip('/')==url.rstrip('/'):
            state['pending']=old['hits']
            state['used']=old['queries']
    def commit():
        atomic(statefile,json.dumps(state,ensure_ascii=False).encode())
    count=0
    pending=state['pending']
    emit(f'기존 {len(known)}개 제외 · 대기 {len(pending)}개')
    while not stop.is_set():
        if not pending:
            name,word=next_word(state['cursor'])
            if word in state['used']:
                state['cursor']+=1
                continue
            emit(f"검색 {state['cursor']+1} · {name} · {word}")
            try: rows=discover(key,[word],lambda s:None)
            except ServiceError as exc:
                if any(x in str(exc) for x in ('quotaExceeded','dailyLimitExceeded','QUOTA_EXCEEDED')):
                    commit()
                    return f'검색 할당량 소진 · 신규 {count}개 저장 · 다음 실행에서 이어서 수집'
                raise
            for _,country,subs,_,_,cid in rows:
                if country=='KR' and (subs or 0)>=1000 and cid not in known:
                    pending[cid]=[word]
            state['cursor']+=1
            state['used'].append(word)
            state['used']=state['used'][-2520:]
            commit()
            continue
        cid=next(iter(pending))
        terms=pending[cid]
        if cid not in known:
            for term in terms:
                for name,seeds in SEEDS.items():
                    if any(seed in term for seed in seeds) and term not in TOPICS[name]:
                        TOPICS[name].append(term)
            try:
                snapshot=collect(key,cid,' · '.join(terms))
                if save(url,secret,snapshot) is not False:
                    count+=1
                    emit(f'신규 저장 {count}개 · '+snapshot['channel']['title'])
            except ServiceError as exc:
                if any(x in str(exc) for x in ('quotaExceeded','dailyLimitExceeded','QUOTA_EXCEEDED')):
                    return f'상세 할당량 소진 · 신규 {count}개 저장 · 대기 {len(pending)}개'
                raise
            except RuntimeError as exc:
                if not isinstance(exc,ChannelError) and not str(exc).startswith(('채널을 찾지','조회 가능한')): raise
                with (BASE/'review-v34.log').open('a',encoding='utf8') as f: print(cid,type(exc).__name__,file=f)
                emit('재확인 대상 · '+cid)
            known.add(cid)
        del pending[cid]
        commit()
    return f'일시정지 · 신규 {count}개 저장 · 다음 실행 시 자동 재개'

def daily():
    BASE.mkdir(parents=True,exist_ok=True)
    def log(msg):
        with (BASE/'daily-v34.log').open('a',encoding='utf8') as f:
            print(datetime.now().isoformat(timespec='seconds'),msg,file=f)
    try:
        if not CONFIG.exists(): raise RuntimeError('접속 정보 저장 필요')
        data=json.loads(protect(CONFIG.read_bytes(),True))
        result=batch(*data,log,threading.Event())
        log(result)
        return 0
    except Exception as exc:
        log(str(exc) if isinstance(exc,RuntimeError) else type(exc).__name__)
        return 1

def register_daily():
    if not CONFIG.exists(): raise RuntimeError('먼저 ② 이 PC에 암호화 저장을 눌러 주세요.')
    exe=Path(sys.executable).with_name('pythonw.exe')
    task=subprocess.list2cmdline([str(exe),str(Path(__file__).resolve()),'--daily'])
    subprocess.run(['schtasks','/Create','/TN','Findlist-NewOnly-V34','/SC','DAILY','/ST','17:10','/IT','/TR',task,'/F'],check=True,creationflags=subprocess.CREATE_NO_WINDOW,capture_output=True)

def automatic(page,inputs,tabs):
    page.columnconfigure(1,weight=1)
    page.rowconfigure(9,weight=1)
    ttk.Label(page,text="국내 유튜버 신규 추가 수집",font=("Malgun Gothic",18,"bold")).grid(row=0,columnspan=3,sticky="w")
    ttk.Label(page,text=f"{len(TOPICS)}개 분야 · 대표 검색어 {len(keywords(ALL))}개 · 국가 KR · 구독자 1천 명 이상 · 최근 90일 · 채널당 최대 50건").grid(row=1,columnspan=3,sticky="w",pady=10)
    values = []
    auto_fields = []
    for i,(label,index) in enumerate([("YouTube API Key",0),("Supabase Project URL",2),("Supabase Secret key",3)]):
        var = tk.StringVar(value=inputs[index].get())
        values.append(var)
        inputs[index].configure(textvariable=var)
        ttk.Label(page,text=label).grid(row=i+2,column=0,sticky="w",padx=6)
        widget = ttk.Entry(page,textvariable=var,show="" if index==2 else "*")
        widget.grid(row=i+2,column=1,columnspan=2,sticky="ew",pady=5)
        auto_fields.append(widget)
    page.values=values
    info = tk.StringVar(value="최초 1회 신규 전용 SQL 실행 후 접속 정보를 저장하세요.")
    ttk.Label(page,textvariable=info,wraplength=850).grid(row=7,columnspan=3,sticky="w",pady=6)
    log = tk.Text(page,height=10,wrap="word",font=("Malgun Gothic",10))
    log.grid(row=9,columnspan=3,sticky="nsew")
    log.insert("end","\n".join(name+"    "+", ".join(words) for name,words in TOPICS.items())+"\n")
    log.config(state="disabled")
    if CONFIG.exists():
        try:
            data=json.loads(protect(CONFIG.read_bytes(),True))
            for var,value in zip(values,data):
                var.set(value)
            info.set("저장한 연결 정보를 불러왔습니다.")
        except Exception:
            info.set("저장값을 열 수 없습니다. 다시 입력해 주세요.")
    def remember():
        data = [v.get().strip() for v in values]
        if not all(data):
            info.set("접속 정보 3개를 입력하세요.")
            return
        try:
            atomic(CONFIG,protect(json.dumps(data).encode()))
            info.set("이 Windows 계정에 암호화해 저장했습니다. 다음 실행부터 자동 입력됩니다.")
        except Exception:
            info.set("Windows 암호화 저장 실패 · 저장 위치와 계정을 확인하세요.")
    def forget():
        if messagebox.askyesno("저장값 삭제","이 PC에 저장한 접속 정보를 지울까요?"):
            CONFIG.unlink(missing_ok=True)
            for value in values:
                value.set("")
            info.set("저장된 접속 정보를 지웠습니다.")
    def copy_sql():
        page.clipboard_clear()
        page.clipboard_append(SETUP)
        info.set("복사 완료 · Supabase SQL Editor에서 새 쿼리에 붙여넣고 Run을 누르세요.")
    toolbar=ttk.Frame(page)
    toolbar.grid(row=5,columnspan=3,sticky="w",pady=8)
    buttons=[]
    for title,command in [("① 신규 전용 SQL 복사",copy_sql),("② 이 PC에 암호화 저장",remember),("저장값 삭제",forget)]:
        btn=ttk.Button(toolbar,text=title,command=command)
        btn.pack(side="left",padx=3)
        buttons.append(btn)
    stop=threading.Event()
    events=Queue()
    def busy(running):
        for widget in [*buttons,*auto_fields]:
            widget.configure(state="disabled" if running else "normal")
        for tab in tabs.tabs()[1:]:
            tabs.tab(tab,state="disabled" if running else "normal")
        pause.configure(state="normal" if running else "disabled")
    def poll():
        while not events.empty():
            finished,msg=events.get()
            info.set(msg)
            log.config(state="normal")
            log.insert("end",msg+"\n")
            log.see("end")
            log.config(state="disabled")
            if finished:
                busy(False)
                return
        page.after(150,poll)
    def start():
        data = [v.get().strip() for v in values]
        if not all(data):
            info.set("접속 정보 3개를 입력하세요.")
            return
        if any(x.instate(["disabled"]) for x in inputs):
            info.set("진행 중인 상세 조회가 끝나면 다시 눌러 주세요.")
            return
        if not messagebox.askokcancel("자동 수집",f"{data[1]}\n신규 채널만 API 한도까지 계속 수집합니다. 시작할까요?"):
            return
        stop.clear()
        busy(True)
        def worker():
            try:
                result=batch(*data,lambda msg:events.put((False,msg)),stop)
            except RuntimeError as e:
                result=str(e)+" · 중단 지점에서 재시작 가능"
            except Exception as exc:
                import traceback
                where=traceback.extract_tb(exc.__traceback__)[-1]
                result=f"중단 · {type(exc).__name__} · {where.name} {where.lineno}행"
            events.put((True,result))
        threading.Thread(target=worker,daemon=True).start()
        page.after(150,poll)
    go=ttk.Button(toolbar,text="③ 신규만 수집 시작 / 이어서",command=start)
    go.pack(side="left",padx=4)
    buttons.append(go)
    pause=ttk.Button(toolbar,text="일시정지",command=stop.set,state="disabled")
    pause.pack(side="left")
    def schedule_job():
        try:
            register_daily()
            info.set('매일 17:10 자동 수집 등록 완료 · Windows 로그인 필요')
        except RuntimeError as exc: info.set(str(exc))
        except Exception: info.set('작업 스케줄러 등록 실패 · Windows 작업 스케줄러를 확인하세요.')
    ttk.Button(toolbar,text="④ 매일 17:10 등록",command=schedule_job).pack(side='left',padx=5)
    ttk.Label(page,text="검색어 자동 확장 · 할당량 소진 시 중단 · 다음 실행 시 이어서 수집").grid(row=6,columnspan=3,sticky="w")



def main():
    root = tk.Tk()
    root.title("Findlist  /  YouTube V3.4 신규 전용")
    root.geometry("1020x710")
    tabs = ttk.Notebook(root)
    tabs.pack(fill="both",expand=True)
    auto = ttk.Frame(tabs,padding=20)
    tabs.add(auto,text="  전체 자동 수집  ")
    first = ttk.Frame(tabs,padding=20)
    tabs.add(first,text="  국내 유튜버 찾기  ")
    frame = ttk.Frame(tabs,padding=22)
    tabs.add(frame,text="  채널 상세 · Supabase 저장  ")
    frame.columnconfigure(1,weight=1)
    frame.rowconfigure(8,weight=1)
    ttk.Label(frame,text="YouTube 채널 수집",font=("Malgun Gothic",18,"bold")).grid(row=0,column=0,columnspan=2,sticky="w")
    def copy(sql):
        root.clipboard_clear()
        root.clipboard_append(sql)
        status.set("SQL 복사 완료 · Supabase → SQL Editor → New query에 붙여넣고 Run을 누르세요.")
    ttk.Button(frame,text="① 신규 전용 SQL 복사",command=lambda:copy(SETUP)).grid(row=1,column=0,pady=14)
    ttk.Label(frame,text="  신규 전용 SQL 1회 실행 · 직접 입력한 연락처는 별도 보관").grid(row=1,column=1,sticky="w")
    inputs = []
    for i,(label,env) in enumerate([("YouTube API Key","YOUTUBE_API_KEY"),("채널 @핸들 또는 URL",""),
                                     ("Supabase Project URL","SUPABASE_URL"),("Supabase Secret key","SUPABASE_SECRET_KEY")]):
        ttk.Label(frame,text=label).grid(row=i+2,column=0,sticky="w")
        field = ttk.Entry(frame,show="*" if i in (0,3) else "")
        field.insert(0,os.getenv(env,"") if env else "")
        field.grid(row=i+2,column=1,sticky="ew",pady=6)
        inputs.append(field)
    status = tk.StringVar(value="자동 수집 탭에서 접속 정보를 저장할 수 있습니다. 채널 조회 후 저장할 데이터를 확인하세요.")
    actions = ttk.Frame(frame)
    actions.grid(row=6,column=0,columnspan=2,sticky="w",pady=10)
    ttk.Label(frame,textvariable=status,wraplength=730).grid(row=7,column=0,columnspan=2,sticky="w")
    pages = ttk.Notebook(frame)
    pages.grid(row=8,column=0,columnspan=2,sticky="nsew",pady=5)
    listing = ttk.Frame(pages)
    pages.add(listing,text="영상 목록")
    grid = ttk.Treeview(listing,columns=("title","date","views","likes","comments"),show="headings")
    for col,label,width in zip(grid["columns"],["영상 제목","게시일 UTC","조회수","좋아요","댓글"],[330,95,90,75,60]):
        grid.heading(col,text=label)
        grid.column(col,width=width,minwidth=40)
    scroll = ttk.Scrollbar(listing,command=grid.yview)
    scroll.pack(side="right",fill="y")
    grid.configure(yscrollcommand=scroll.set)
    grid.pack(fill="both",expand=True)
    panels = []
    for name in ("채널 상세","공개 문의 단서","영상 상세 · 더블클릭","저장 데이터"):
        panel = tk.Text(pages,wrap="word",font=("Malgun Gothic",10))
        pages.add(panel,text=name)
        panels.append(panel)

    def show(panel,text):
        panel.config(state="normal")
        panel.delete("1.0","end")
        panel.insert("1.0",text)
        panel.config(state="disabled")

    def pretty(data):
        return json.dumps(data,ensure_ascii=False,indent=2)

    def render_snapshot(data):
        c = data["channel"]
        d = c["details"]
        overview = {"채널명":c["title"],"구독자":c["subscribers"],"누적 조회":c["views"],
                    "공개 영상 수":c["video_count"],"국가":d["country"],"개설일":d["created"],
                    "검색 분야":d["search_categories"],"발견 검색어":d["search_terms"],
                    "채널 주소":d["url"],"프로필 이미지":c["thumbnail"],"배너":d["banner"],
                    "키워드":d["keywords"],"채널 소개":d["description"]}
        show(panels[0],"\n\n".join(f"{k}    {v if v is not None else '미확인'}" for k,v in overview.items()))
        evidence = []
        for obj in [c,*data["videos"]]:
            for match in obj["details"]["business"]:
                evidence.append(obj["title"]+"\n"+obj["details"]["url"]+"\n"+match["context"])
        show(panels[1],"공개 문구에서 찾은 후보 · 직접 확인 필요\n\n"+("\n\n".join(evidence) or "미확인"))
        show(panels[3],pretty(data))
        if data["videos"]:
            show(panels[2],pretty(data["videos"][0]))

    def video_info(event):
        if snapshot and grid.selection():
            render_snapshot(snapshot)
            for v in snapshot["videos"]:
                if v["id"]==grid.selection()[0]:
                    show(panels[2],pretty(v))
                    pages.select(panels[2])
                    break
    grid.bind("<Double-1>",video_info)

    def export_json():
        if not snapshot:
            status.set("먼저 채널을 조회하세요.")
            return
        path = filedialog.asksaveasfilename(defaultextension=".json",initialfile=snapshot["channel"]["id"]+".json")
        if path:
            with open(path,"w",encoding="utf8") as f:
                f.write(pretty(snapshot))

    def contact_editor():
        if not snapshot:
            status.set("먼저 채널을 조회하세요.")
            return
        c = snapshot["channel"]
        url,secret = [x.get().strip() for x in inputs[2:]]
        def contact(edit):
            return rpc(url,secret,"findlist_contact_v3",{"cid":c["id"],"edit":edit})
        try:
            old = contact(None)
        except Exception:
            messagebox.showerror("확인 실패","신규 전용 SQL과 Supabase 접속 정보를 확인하세요.")
            return
        win = tk.Toplevel(root)
        win.title(c["title"]+" · 광고 문의처")
        win.grab_set()
        fields = []
        for label,k in [("직접 확인한 업무용 이메일","email"),("출처 · 공개 가능 여부 확인 기록","source_note")]:
            ttk.Label(win,text=label).pack(anchor="w",padx=16,pady=5)
            field = ttk.Entry(win,width=52)
            field.insert(0,old.get(k,""))
            field.pack(padx=16)
            fields.append(field)
        public = tk.BooleanVar(value=old.get("published",False))
        fields[0].bind("<KeyRelease>",lambda e:public.set(False))
        ttk.Checkbutton(win,text="고객 공개 허용을 확인했습니다",variable=public).pack(pady=10)
        def submit(clear=False):
            email,note = [x.get().strip() for x in fields]
            if clear:
                if not messagebox.askyesno("삭제","직접 입력한 연락처를 삭제할까요?",parent=win):
                    return
                edit={"action":"clear"}
            elif not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+",email) or not note:
                messagebox.showerror("입력 확인","이메일과 확인 기록을 입력하세요.",parent=win)
                return
            else:
                edit=dict(email=email,source_note=note,published=public.get())
            try:
                contact(edit)
                win.destroy()
                status.set("문의처 변경 완료")
            except Exception:
                messagebox.showerror("저장 실패","접속 정보와 입력 내용을 확인하세요.",parent=win)
        ttk.Button(win,text="별도 저장",command=submit).pack(pady=5)
        ttk.Button(win,text="수동 연락처 삭제",command=lambda:submit(True)).pack(pady=5)
    ttk.Label(frame,text="최근 업로드 최대 50건 · 이미 저장된 채널은 제외합니다.").grid(row=9,column=0,columnspan=2,sticky="w")
    queue = Queue()
    snapshot = None

    def run(write, terms=""):
        nonlocal snapshot
        key,handle,url,secret = [x.get().strip() for x in inputs]
        if write:
            if not snapshot or not messagebox.askokcancel("저장 확인",f"{url}\n{snapshot['channel']['title']} · {len(snapshot['videos'])}건을 저장할까요?"):
                return
        else:
            if not key:
                status.set("YouTube API Key를 입력하세요.")
                return
            snapshot = None
            grid.delete(*grid.get_children())
            for panel in panels:
                show(panel,"")
            pages.select(listing)
        for widget in [*inputs,fetch,store]:
            widget.config(state="disabled")
        status.set("저장 중…" if write else "공개 영상 조회 중…")
        def worker():
            try:
                if write:
                    if save(url,secret,snapshot) is False: raise RuntimeError("이미 등록된 채널입니다. 기존 자료를 유지했습니다.")
                    queue.put(("saved",None))
                else:
                    queue.put(("loaded",collect(key,handle,terms)))
            except RuntimeError as error:
                queue.put(("error",str(error)))
            except Exception:
                queue.put(("error","네트워크 연결 또는 API 응답을 확인하세요."))
        threading.Thread(target=worker,daemon=True).start()
        root.after(100,poll)

    def poll():
        nonlocal snapshot
        try:
            kind,data = queue.get_nowait()
        except Empty:
            root.after(100,poll)
            return
        for widget in [*inputs,fetch]:
            widget.config(state="normal")
        if kind=="loaded":
            snapshot = data
            render_snapshot(snapshot)
            for v in snapshot["videos"]:
                grid.insert("","end",iid=v["id"],values=[v["title"],v["published_at"][:10],
                            *("—" if v[k] is None else f"{int(v[k]):,}" for k in ("views","likes","comments"))])
        if snapshot:
            store.config(state="normal")
        if kind=="error":
            status.set(data)
        else:
            label = "저장 완료" if kind=="saved" else "조회 완료"
            status.set(f"{label} · {snapshot['channel']['title']} · 공개 영상 {len(snapshot['videos'])}건")

    fetch = ttk.Button(actions,text="② 채널 조회",command=lambda:run(False))
    fetch.pack(side="left")
    store = ttk.Button(actions,text="③ Supabase 저장",state="disabled",command=lambda:run(True))
    store.pack(side="left",padx=10)
    ttk.Button(actions,text="④ 저장 확인 SQL 복사",command=lambda:copy(VERIFY)).pack(side="left")
    ttk.Button(actions,text="광고 문의처 관리",command=contact_editor).pack(side="left",padx=5)
    ttk.Button(actions,text="전체 JSON 저장",command=export_json).pack(side="left")
    automatic(auto,inputs,tabs)
    discovery_page(first,tabs,frame,inputs,run)
    root.mainloop()


if __name__=="__main__":
    if "--daily" in sys.argv: raise SystemExit(daily())
    main()
