"""为数命 SPU 社区 README 生成封面横幅（亮/暗两版）和 5 张赛题预览卡。

用法（在仓库根目录运行，需要 Pillow）：
    python3 docs/readme/make_art.py . --fonts <字体目录>

字体目录里要有 MaShanZheng.ttf（马善政楷书）和 NotoSansSC-VF.ttf（思源黑体可变字重），
两者都是 SIL Open Font License 1.1，字体文件不放进本仓库。
素材只用仓库里已有的图片：
  public/art/wuhan.png            首页主视觉（设计阶段 AI 生成，见 生成提示词.md）
  public/art/<题>.png             五个服务图标（设计阶段 AI 生成）
  public/shots/<题号>/*.png       应用真实截图（npm run shots 导出）
配色取自 src/style.css 的 --ink、--muted、--blue、--wash。
"""
import argparse, os
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

ap = argparse.ArgumentParser()
ap.add_argument('root', help='仓库根目录')
ap.add_argument('--fonts', required=True, help='放 MaShanZheng.ttf 和 NotoSansSC-VF.ttf 的目录')
args = ap.parse_args()

ROOT = args.root
OUT = os.path.join(ROOT, 'docs', 'readme')
os.makedirs(OUT, exist_ok=True)
BRUSH = os.path.join(args.fonts, 'MaShanZheng.ttf')
SANS = os.path.join(args.fonts, 'NotoSansSC-VF.ttf')
ART = os.path.join(ROOT, 'public', 'art')
SHOTS = os.path.join(ROOT, 'public', 'shots')


def brush(size):
    return ImageFont.truetype(BRUSH, size)


def sans(size, weight=400):
    f = ImageFont.truetype(SANS, size)
    f.set_variation_by_axes([weight])
    return f


INK = (21, 37, 73)         # --ink   #152549
MUTED = (99, 116, 147)     # --muted #637493
BLUE = (36, 104, 246)      # --blue  #2468f6
WASH = (243, 247, 255)     # --wash  #f3f7ff
TEXT = (40, 52, 84)


def save(im, name):
    im.convert('RGB').save(os.path.join(OUT, name), quality=85, optimize=True, progressive=True)


def spaced(draw, xy, text, font, fill, gap):
    x, y = xy
    for ch in text:
        draw.text((x, y), ch, font=font, fill=fill)
        x += draw.textlength(ch, font=font) + gap
    return x


# ---------- 封面横幅 1252×370 ----------
BW, BH = 1252, 370


def base_banner():
    im = Image.open(os.path.join(ART, 'wuhan.png')).convert('RGB')
    im = im.resize((BW, round(im.size[1] * BW / im.size[0])), Image.LANCZOS)
    top = 18                                  # 留住豚豚头顶，裁掉一部分底部云
    return im.crop((0, top, BW, top + BH))


def left_wash(im, color, a0, a1, x_end):
    """左侧加一层渐隐底色，让文字压在天空上更清楚。"""
    over = Image.new('RGBA', im.size, color + (0,))
    mask = Image.new('L', im.size, 0)
    md = ImageDraw.Draw(mask)
    for x in range(x_end):
        t = x / x_end
        md.line([(x, 0), (x, im.size[1])], fill=int(a0 + (a1 - a0) * t))
    over.putalpha(mask)
    out = im.convert('RGBA')
    out.alpha_composite(over)
    return out


def banner(dst, night):
    im = base_banner()
    if night:
        im = ImageEnhance.Brightness(im).enhance(.46)
        im = ImageEnhance.Color(im).enhance(.85)
        navy = Image.new('RGB', im.size, (10, 20, 52))
        im = Image.blend(im, navy, .32)
        im = left_wash(im, (10, 18, 44), 200, 0, 760)
        title_c, spu_c, sub_c, line_c, note_c = (240, 244, 255), (126, 172, 255), (220, 229, 250), (182, 198, 232), (150, 168, 206)
    else:
        im = left_wash(im, (246, 250, 255), 170, 0, 760)
        title_c, spu_c, sub_c, line_c, note_c = INK, BLUE, INK, (60, 84, 130), MUTED
    d = ImageDraw.Draw(im)
    x0, base = 66, 128                        # 标题基线；楷书「数命」「社区」配黑体「SPU」，同网站标志
    fb, fs = brush(98), sans(80, 800)
    x = x0
    for part, f, c, gap in (('数命', fb, title_c, 18), ('SPU', fs, spu_c, 18), ('社区', fb, title_c, 0)):
        d.text((x, base), part, font=f, fill=c, anchor='ls')
        x += d.textlength(part, font=f) + gap
    spaced(d, (x0 + 4, 162), '五个社区服务智能体的 PC 网站', sans(30, 560), sub_c, 4)
    spaced(d, (x0 + 4, 216), '市集开店 · 企业诊断 · 住客助手 · 时间胶囊 · 远程上岗', sans(19, 440), line_c, 1)
    note = sans(15, 420)
    d.text((x0 + 4, 280), 'SAIG 黑客松 · 赛题 #30–#34', font=note, fill=note_c)
    d.text((x0 + 4, 304), '插图为 AI 生成 · 人物、店铺和数据均为虚构或模拟', font=note, fill=note_c)
    save(im, dst)


banner('banner-light.jpg', False)
banner('banner-dark.jpg', True)


# ---------- 预览卡 1600×900 ----------
def rounded(im, r):
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, im.size[0] - 1, im.size[1] - 1), radius=r, fill=255)
    out = Image.new('RGBA', im.size)
    out.paste(im.convert('RGBA'), (0, 0), m)
    return out, m


def place(card, path, box_w, xy, r=16, ring=0):
    im = Image.open(path).convert('RGB')
    im = im.resize((box_w, round(im.size[1] * box_w / im.size[0])), Image.LANCZOS)   # 等比缩放，不变形
    if ring:                                  # 小图加一圈白边，压在大图上更分得清
        frame = Image.new('RGB', (im.size[0] + ring * 2, im.size[1] + ring * 2), (255, 255, 255))
        inner, m = rounded(im, r)
        frame.paste(inner, (ring, ring), m)
        im, r = frame, r + ring
    img, m = rounded(im, r)
    sh = Image.new('RGBA', (img.size[0] + 80, img.size[1] + 80), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle((40, 52, 40 + img.size[0], 52 + img.size[1]), radius=r, fill=(21, 50, 120, 64))
    sh = sh.filter(ImageFilter.GaussianBlur(18))
    card.alpha_composite(sh, (xy[0] - 40, xy[1] - 40))
    card.paste(img, xy, m)


CARDS = [
    ('30', 'market', '市集开店', 'OPC 市集摊主一句话开店', '说三句话，生成店铺页和商品卡',
     ['SAIG 流式生成，实测模型 11.5 秒', '价格只认原话，夸大用语标红剔除', '智能体答完逐个对账，自测 18/18'],
     'SAIG · qwen4-max 流式生成', '小图里的样例店铺页是 SAIG 事先生成的快照',
     ('30-1 市集开店 · 三句话开店与核对.png', '30-3 市集开店 · 店铺智能体问答.png')),
    ('31', 'diagnosis', '企业诊断', '企业 AI 转型快速诊断', '≤10 问访谈，出诊断和工期价格',
     ['第 2–8 问由 SAIG 现场写', '模型只判复杂度，价格按公式计算', '7 句引用逐字核对，都出自原话'],
     'SAIG · qwen4-max 访谈与报告', '两张都是样例企业快照（SAIG 事先生成，非实时）',
     ('31-3 企业 AI 转型诊断 · 智能体建议与按周试点.png', '31-1 企业 AI 转型诊断 · 对话访谈.png')),
    ('32', 'guest', '住客助手', '巴公房子中英文住客助手', '中英文问答，史实带出处角标',
     ['检索 73 条资料，用提问的语言作答', '证件号前端、服务端两次打码', '自测 20 问实答 20/20（要求 ≥17）'],
     'SAIG · qwen4-max + 火山 Seed-TTS', '',
     ('32-1 住客助手 · 中英文问答（SAIG 模型实时作答）.png', '32-2 建筑历史 · 史实带可点的出处角标.png')),
    ('33', 'capsule', '时间胶囊', 'Mark印时间胶囊 · 写给十年后的自己', '陪聊后用原话成信，只存密文',
     ['开场 1 问固定，最多 4 次 SAIG 追问', '信里每句标出处，逐句校验 5/5', 'AES-256-GCM 加密，服务端不落盘'],
     'SAIG · qwen4-max + qwen-image-2.0', '大图取自示例页，是预置示例（非实时生成）',
     ('33-1 时间胶囊 · SAIG 陪聊与原话成信.png', '33-6 时间胶囊 · 卡片页没有密码看不到正文.png')),
    ('34', 'coffee', '远程上岗', '助残机器人咖啡厅远程上岗排班', '确定性排班，独立核验，计时结算',
     ['20 位虚构伙伴、一周 92 个岗位需求', '5 条硬约束独立核验，0 处不符', 'SAIG 整理一句话时段，缺口 1 → 0'],
     'SAIG · qwen4-max · 排班不用模型', '',
     ('34-1 机器人咖啡厅 · 周排班总表与核验.png', '34-6 机器人咖啡厅 · 一句话说可用时段（SAIG 整理）.png')),
]

CW, CH = 1600, 900
sky = Image.open(os.path.join(ART, 'wuhan.png')).convert('RGBA')
sky = sky.resize((CW, round(sky.size[1] * CW / sky.size[0])), Image.LANCZOS)
sky.putalpha(Image.new('L', sky.size, 34))

for no, icon, title, full, sub, bullets, chip, caveat, (main, second) in CARDS:
    card = Image.new('RGBA', (CW, CH), WASH + (255,))
    card.alpha_composite(sky, (0, CH - sky.size[1] + 60))     # 底部淡淡的江景和云
    d = ImageDraw.Draw(card)
    x = 72
    tag = f'#{no}'
    tf = sans(26, 700)
    tw = d.textlength(tag, font=tf)
    d.rounded_rectangle((x, 84, x + tw + 36, 126), radius=21, fill=BLUE)
    d.text((x + 18, 88), tag, font=tf, fill='white')
    d.text((x + tw + 52, 90), full, font=sans(22, 500), fill=MUTED)
    d.text((x - 4, 150), title, font=brush(104), fill=INK)
    ic = Image.open(os.path.join(ART, icon + '.png')).convert('RGBA').resize((112, 112), Image.LANCZOS)
    card.alpha_composite(ic, (x + int(d.textlength(title, font=brush(104))) + 8, 156))
    d.text((x, 290), sub, font=sans(27, 620), fill=TEXT)
    y = 356
    for b in bullets:
        d.ellipse((x + 2, y + 13, x + 12, y + 23), fill=BLUE)
        d.text((x + 26, y), b, font=sans(22, 400), fill=(64, 76, 104))
        y += 50
    cf = sans(20, 600)
    cw = d.textlength(chip, font=cf)
    d.rounded_rectangle((x, 540, x + cw + 52, 582), radius=21, fill=(232, 240, 255), outline=(170, 196, 250))
    d.ellipse((x + 18, 556, x + 28, 566), fill=BLUE)
    d.text((x + 38, 548), chip, font=cf, fill=(22, 76, 196))
    foot = sans(15, 400)
    d.text((x, CH - 76 if caveat else CH - 52), '截图来自本仓库 public/shots · 人物和数据均为虚构或模拟', font=foot, fill=(112, 126, 152))
    if caveat:
        d.text((x, CH - 52), caveat, font=foot, fill=(112, 126, 152))
    place(card, os.path.join(SHOTS, no, main), 900, (640, 118))
    place(card, os.path.join(SHOTS, no, second), 470, (560, 512), r=12, ring=6)
    save(card, f'preview-{no}.jpg')

for n in sorted(os.listdir(OUT)):
    p = os.path.join(OUT, n)
    print(f'{os.path.getsize(p) // 1024:>5} KB  {n}')
