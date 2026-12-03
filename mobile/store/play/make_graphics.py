"""Google Play graphics for BJJ Flow: the 512 icon, the 1024x500 feature graphic and
framed 1080x1920 screenshots (from raw phone captures in screenshots/raw/).

    python -I make_graphics.py            # icon + feature graphic
    python -I make_graphics.py shots      # also frame the screenshots

Shapes come from assets/brand/mark.svg (the Face-off mark); fonts are Windows' Segoe UI.
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFont, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
BG = (13, 13, 16)            # #0D0D10
SURFACE = (23, 23, 28)       # #17171C
INK = (244, 244, 245)        # #F4F4F5
RED = (230, 57, 70)          # #E63946
MUTED = (161, 161, 170)      # #A1A1AA
FONTS = 'C:/Windows/Fonts/'
BLACK = FONTS + 'seguibl.ttf'
BOLD = FONTS + 'segoeuib.ttf'
REGULAR = FONTS + 'segoeui.ttf'

LEFT = [(12, 22), (28, 22), (46, 50), (28, 78), (12, 78), (30, 50)]
RIGHT = [(88, 22), (72, 22), (54, 50), (72, 78), (88, 78), (70, 50)]


def draw_mark(draw, x, y, height, ink=INK):
    """The two facing chevrons; (x, y) is the top-left of the mark's 76x56 box."""
    s = height / 56
    for poly, fill in ((LEFT, ink), (RIGHT, RED)):
        draw.polygon([(x + (px - 12) * s, y + (py - 22) * s) for px, py in poly], fill=fill)


def supersampled(size, paint, factor=4):
    """Paint at `factor`x and scale down, for smooth edges."""
    big = Image.new('RGBA', (size[0] * factor, size[1] * factor), BG + (255,))
    paint(big, factor)
    return big.resize(size, Image.LANCZOS)


def text_width(draw, text, font, tracking=0):
    return draw.textlength(text, font=font) + tracking * (len(text) - 1)


def draw_tracked(draw, xy, text, font, fill, tracking=0):
    x, y = xy
    for ch in text:
        draw.text((x, y), ch, font=font, fill=fill)
        x += draw.textlength(ch, font=font) + tracking


def icon():
    """Same drawing as assets/brand/logo.svg, painted at 2048 and scaled to 512."""
    big = Image.new('RGBA', (2048, 2048), BG + (255,))
    d = ImageDraw.Draw(big)
    s = 6.3488 * 2           # logo.svg: translate(194.56) scale(6.3488) on 1024
    ox = oy = 194.56 * 2
    for poly, fill in ((LEFT, INK), (RIGHT, RED)):
        d.polygon([(ox + px * s, oy + py * s) for px, py in poly], fill=fill)
    big.resize((512, 512), Image.LANCZOS).save(os.path.join(HERE, 'icon-512.png'))


def feature_graphic():
    W, H = 1024, 500

    def paint(img, f):
        d = ImageDraw.Draw(img)
        # A faint red glow behind the mark.
        glow = Image.new('RGBA', img.size, (0, 0, 0, 0))
        gd = ImageDraw.Draw(glow)
        gd.ellipse((60 * f, 70 * f, 460 * f, 430 * f), fill=RED + (70,))
        glow = glow.filter(ImageFilter.GaussianBlur(90 * f))
        img.alpha_composite(glow)
        d = ImageDraw.Draw(img)

        mark_h = 190
        draw_mark(d, 120 * f, (H - mark_h) / 2 * f, mark_h * f)

        x = 430 * f
        word = ImageFont.truetype(BLACK, 96 * f)
        draw_tracked(d, (x, 150 * f), 'BJJ', word, INK, tracking=4 * f)
        bjj_w = text_width(d, 'BJJ ', word, 4 * f)
        draw_tracked(d, (x + bjj_w, 150 * f), 'FLOW', word, RED, tracking=4 * f)
        tag = ImageFont.truetype(BOLD, 34 * f)
        d.text((x + 4 * f, 285 * f), 'Seus treinos. Sua evolução.', font=tag, fill=INK)
        d.text((x + 4 * f, 330 * f), 'Sua academia.', font=tag, fill=MUTED)

    img = supersampled((W, H), paint, factor=3).convert('RGB')
    img.save(os.path.join(HERE, 'feature-graphic.png'))


def frame_screenshot(raw_path, out_path, title, subtitle):
    """A 1080x1920 store screenshot: caption on top, the phone capture below in a rounded frame."""
    W, H = 1080, 1920
    out = Image.new('RGBA', (W, H), BG + (255,))
    d = ImageDraw.Draw(out)

    # Caption.
    tf = ImageFont.truetype(BLACK, 66)
    sf = ImageFont.truetype(REGULAR, 38)
    y = 110
    for line in title.split('\n'):
        w = d.textlength(line, font=tf)
        d.text(((W - w) / 2, y), line, font=tf, fill=INK)
        y += 82
    y += 10
    w = d.textlength(subtitle, font=sf)
    d.text(((W - w) / 2, y), subtitle, font=sf, fill=MUTED)

    # Phone capture, scaled to fit whole between the caption and the bottom margin.
    shot = Image.open(raw_path).convert('RGBA')
    top = 470
    pw = min(860, round((H - top - 60) * shot.width / shot.height))
    ph = round(shot.height * pw / shot.width)
    shot = shot.resize((pw, ph), Image.LANCZOS)
    radius = 56
    border = 10
    # Device body.
    body = (W - pw) // 2 - border, top - border, (W + pw) // 2 + border, top + ph + border
    d.rounded_rectangle(body, radius=radius + border, fill=(40, 40, 48, 255))
    mask = Image.new('L', (pw, ph), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, pw, ph), radius=radius, fill=255)
    out.paste(shot, ((W - pw) // 2, top), mask)
    out.convert('RGB').save(out_path)


SHOTS = {
    # file: (pt title, pt subtitle, en title, en subtitle)
    '1-inicio.png': ('Cada treino\nconta', 'Sequência, meta da semana e comunidade',
                     'Every session\ncounts', 'Streak, weekly goal and community'),
    '2-progresso.png': ('Veja sua\nevolução', 'Semana, mês e toda a sua jornada',
                        'See your\nprogress', 'Week, month and your whole journey'),
    '3-treino.png': ('Registre em\nsegundos', 'Tipo, duração, finalizações e foto',
                     'Log it in\nseconds', 'Type, duration, submissions and photo'),
    '4-academias.png': ('Academias\nperto de você', 'Encontre a sua e peça para entrar',
                        'Gyms\nnear you', 'Find yours and ask to join'),
    '5-comunidade.png': ('Treine com\na galera', 'Curtidas, comentários e incentivo',
                         'Train with\nyour crew', 'Likes, comments and cheering'),
    '6-perfil.png': ('Seu perfil\nde atleta', 'Faixa, números e conquistas',
                     'Your athlete\nprofile', 'Belt, numbers and achievements'),
}


def screenshots():
    for lang in ('pt-BR', 'en-US'):
        raw_dir = os.path.join(HERE, 'screenshots', 'raw', lang)
        out_dir = os.path.join(HERE, 'screenshots', lang)
        os.makedirs(out_dir, exist_ok=True)
        for name, (pt, pts, en, ens) in SHOTS.items():
            raw = os.path.join(raw_dir, name)
            if not os.path.exists(raw):
                print('missing', raw)
                continue
            title, sub = (pt, pts) if lang == 'pt-BR' else (en, ens)
            frame_screenshot(raw, os.path.join(out_dir, name), title, sub)
            print('framed', lang, name)


if __name__ == '__main__':
    icon()
    feature_graphic()
    print('icon-512.png, feature-graphic.png')
    if 'shots' in sys.argv[1:]:
        screenshots()
