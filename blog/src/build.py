"""네이버 블로그 새 글을 읽어 위젯에 보일 카드 그림을 만든다.

- 각 카드는 정해진 카테고리에 새 글이 있을 때만 바뀐다(state.json과 비교).
- 결과: blog/card1~5.png와 p2~p4.png(위젯이 보여 주는 그림. p는 59-2번 디자인), blog/links.json(누르면 갈 주소)
"""
import html, io, json, re, sys, urllib.request
import xml.etree.ElementTree as ET
from datetime import timezone, timedelta
from email.utils import parsedate_to_datetime
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

SRC = Path(__file__).parent
OUT = SRC.parent
RSS = "https://rss.blog.naver.com/ebest_main.xml"
BLOG = "https://blog.naver.com/ebest_main"
UA = {"User-Agent": "Mozilla/5.0"}
KST = timezone(timedelta(hours=9))
S = 2  # 선명하게 보이도록 두 배로 그린다
W, H = 170, 316
NAVY, GRAY = "#17335f", "#6a6f77"

# 카드 번호, 메뉴 이름(블로그 카테고리 이름과 같다), 띠 색, 글자색, 몇 번째 최신 글인지
CARDS = [
    (1, "학사일정", "#3b8cec", "#ffffff", 0),
    (2, "학원소식", "#d9e6f7", NAVY, 0),
    (3, "입시뉴스", "#f3e7d3", NAVY, 0),
    (4, "학원소식", "#d9e6f7", NAVY, 1),
    (5, "내신분석", "#f0c24b", NAVY, 0),
]
PARTS = [("elem", "초등부"), ("mid", "중등부"), ("high", "고등부")]


def font(size, weight):
    f = ImageFont.truetype(str(SRC / "NotoSansKR.ttf"), round(size * S))
    f.set_variation_by_axes([weight])
    return f


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
        return r.read()


def read_posts():
    posts = []
    for it in ET.fromstring(get(RSS)).iter("item"):
        text = lambda k: (it.findtext(k) or "").strip()
        img = re.search(r'<img[^>]+src=["\']([^"\']+)', text("description"))
        posts.append({
            "title": html.unescape(text("title")),
            "link": re.sub(r"\?.*$", "", text("link")),
            "category": text("category"),
            "date": parsedate_to_datetime(text("pubDate")),
            "thumb": html.unescape(img[1]) if img else "",
        })
    if not posts:
        raise SystemExit("블로그 글 목록이 비어 있습니다")
    return sorted(posts, key=lambda p: p["date"], reverse=True)


def wrap(title, f, width, lines=2):
    """단어 단위로 줄을 나누고, 넘치면 ...으로 줄인다."""
    title = re.sub(r"\s+", " ", title).strip()
    out, cur = [], ""
    for word in title.split(" "):
        while word:
            trial = f"{cur} {word}".strip()
            if f.getlength(trial) <= width:
                cur, word = trial, ""
            elif cur:
                out.append(cur)
                cur = ""
            else:  # 한 단어가 한 줄보다 길 때
                n = max(1, next(k for k in range(len(word), 0, -1) if k == 1 or f.getlength(word[:k]) <= width))
                out.append(word[:n])
                word = word[n:]
    if cur:
        out.append(cur)
    if len(out) > lines:
        last = out[lines - 1]
        while last and f.getlength(last + "...") > width:
            last = last[:-1]
        out = out[:lines - 1] + [last.rstrip() + "..."]
    return out


def panel(name):
    """썸네일이 없을 때 쓰는 로고 그림"""
    n = W * S
    g = Image.linear_gradient("L").resize((n, n))
    im = Image.blend(g, g.rotate(90), 0.5)  # 왼쪽 위에서 오른쪽 아래로 어두워지는 그라데이션
    im = Image.composite(Image.new("RGB", (n, n), "#17509c"), Image.new("RGB", (n, n), "#3b8cec"), im)
    crest = Image.open(SRC / "crest.png").convert("RGBA").resize((n, n))
    crest.putalpha(crest.getchannel("A").point(lambda a: a * 14 // 100))
    im.paste(crest, (n // 5, n // 20), crest)
    d = ImageDraw.Draw(im)
    d.rectangle((n // 2 - 13 * S, 61 * S, n // 2 + 13 * S, 64 * S - 1), fill="#d9a520")
    d.text((n // 2, 92 * S), name, font=font(24 if len(name) > 3 else 38, 800), fill="#ffffff", anchor="mm")
    return im


def square(url):
    # 네이버 썸네일은 주소 끝의 type 값으로 크기가 정해진다
    im = Image.open(io.BytesIO(get(url))).convert("RGB")
    k = min(im.size)
    x, y = (im.width - k) // 2, (im.height - k) // 2
    return im.crop((x, y, x + k, y + k)).resize((W * S, W * S), Image.LANCZOS)


def card(menu, bar, fg, title, sub, pic):
    im = Image.new("RGB", (W * S, H * S), "#ffffff")
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, W * S, 40 * S - 1), fill=bar)
    d.text((W * S // 2, 20 * S), menu, font=font(17, 800), fill=fg, anchor="mm")
    im.paste(pic, (0, 40 * S))
    y = 221
    f = font(16, 800)
    for line in wrap(title, f, (W - 24) * S, 2):
        d.text((13 * S, (y + 12) * S), line, font=f, fill=NAVY, anchor="lm")
        y += 23
    y += 4
    for line in sub:
        d.text((13 * S, (y + 10) * S), line, font=font(14, 500), fill=GRAY, anchor="lm")
        y += 20
    return im


def schedule_card(menu, bar, fg, month):
    im = card(menu, bar, fg, "", [], panel(month).crop((0, 22 * S, W * S, 142 * S)))
    d = ImageDraw.Draw(im)
    d.rectangle((0, 160 * S, W * S, H * S), fill="#ffffff")
    for i, (_, part) in enumerate(PARTS):
        y = (160 + 52 * i) * S
        if i:
            d.rectangle((13 * S, y, (W - 13) * S, y + S - 1), fill="#dfe3e8")
        d.text((13 * S, y + 26 * S), f"{part} 일정", font=font(16, 800), fill=NAVY, anchor="lm")
        d.text(((W - 13) * S, y + 26 * S), "보기", font=font(14, 500), fill=GRAY, anchor="rm")
    return im


def plain_card(title, pic):
    """59-2번 디자인의 칸: 메뉴 이름은 배경 간판에 있어서 사진과 제목만 그린다"""
    im = Image.new("RGB", (W * S, 160 * S), "#fffdf8")
    w, h = 162 * S, 98 * S
    if pic:
        pic = pic.resize((w, w), Image.LANCZOS)
        top = (w - h) * 15 // 100  # 글자가 많은 위쪽이 보이게 자른다
        im.paste(pic.crop((0, top, w, top + h)), (4 * S, 0))
    else:
        ImageDraw.Draw(im).rectangle((4 * S, 0, 166 * S - 1, h - 1), fill="#eef2f8")
        crest = Image.open(SRC / "crest.png").convert("RGBA").resize((62 * S, 62 * S), Image.LANCZOS)
        im.paste(crest, (54 * S, 18 * S), crest)
    d, f = ImageDraw.Draw(im), font(15, 600)
    for i, line in enumerate(wrap(title or "곧 새 글이 올라옵니다", f, 160 * S)):
        d.text((85 * S, (118 + 22 * i) * S), line, font=f, fill=NAVY, anchor="mm")
    return im


def plain_cards(state):
    for name, key in [("p2", "card2"), ("p3", "card3"), ("p4", "card5")]:
        png, post = OUT / f"{name}.png", state[key]
        new = {"title": post["title"], "thumb": post.get("thumb", "")}
        if png.exists() and state.get(name) == new:
            continue
        try:
            pic = square(new["thumb"]) if new["thumb"] else None
        except Exception as e:
            print("썸네일 실패:", e)
            pic = None
        plain_card(new["title"], pic).save(png, optimize=True)
        state[name] = new
        print("바뀜:", name, new["title"])


def main():
    posts = read_posts()
    state_file = OUT / "links.json"
    state = json.loads(state_file.read_text("utf-8")) if state_file.exists() else {}
    before = json.dumps(state, sort_keys=True)
    for no, menu, bar, fg, nth in CARDS:
        key, png = f"card{no}", OUT / f"card{no}.png"
        post = next(iter([p for p in posts if p["category"] == menu][nth:]), None)
        renamed = state.get(key, {}).get("menu") != menu  # 카드의 카테고리를 바꿨으면 새로 그린다
        if no == 1 and post:
            # 학사일정은 부별 글이 따로 있어서 한 장에 세 줄로 묶고, 줄마다 그 부의 최신 글로 보낸다
            links = {}
            for k, part in PARTS:
                p = next((p for p in posts if p["category"] == menu and part[:2] in p["title"]), post)
                links[k] = {"link": p["link"], "title": p["title"]}
            state.update(links)
            m = re.search(r"(\d{1,2})월", post["title"])
            month = f"{m[1] if m else post['date'].astimezone(KST).month}월"
            new = {"link": post["link"], "title": f"{month} 학사일정", "menu": menu}
            if png.exists() and not renamed and state.get(key) == new:
                continue
            im = schedule_card(menu, bar, fg, month)
            state[key] = new
        elif post is None:
            if png.exists() and not renamed:
                continue  # 새 글이 없으면 지금 보이는 카드를 그대로 둔다
            im = card(menu, bar, fg, "곧 새 글이 올라옵니다", [], panel(menu))
            state[key] = {"link": BLOG, "title": "", "menu": menu}
        else:
            new = {"link": post["link"], "title": post["title"], "thumb": post["thumb"], "menu": menu}
            if png.exists() and not renamed and state.get(key) == new:
                continue
            day = post["date"].astimezone(KST)
            try:
                pic = square(post["thumb"]) if post["thumb"] else panel(menu)
            except Exception as e:  # 썸네일만 못 받으면 로고 그림으로
                print("썸네일 실패:", e)
                pic = panel(menu)
            im = card(menu, bar, fg, post["title"], [f"{day.year}. {day.month}. {day.day}."], pic)
            state[key] = new
        im.save(png, optimize=True)
        print("바뀜:", key, state[key]["title"])
    plain_cards(state)
    if json.dumps(state, sort_keys=True) != before:
        state_file.write_text(json.dumps(state, ensure_ascii=False, indent=1) + "\n", "utf-8")
    print("카테고리:", sorted({p["category"] for p in posts}), "글", len(posts), "개")


if __name__ == "__main__":
    sys.exit(main())
