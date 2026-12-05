import math, os, sys
C, S = math.cos(math.pi/6), 0.5
BB = []
def P(x, y, z):
    p = ((x - y) * C, (x + y) * S - z); BB.append(p); return p
def addbb(x, y): BB.append((x, y))
def pts(*ps): return ' '.join(f'{a:.2f},{b:.2f}' for a, b in ps)
def poly(ps, fill): return f'<polygon points="{pts(*ps)}" fill="{fill}" stroke="{fill}" stroke-width="1.6" stroke-linejoin="round"/>'

PAL = {
 'lav':   ('#EAE3FF', '#CBBDF7', '#A995EA', '#6B57D6'),
 'mint':  ('#D9F3E6', '#ABDFC5', '#80C6A3', '#2F7A55'),
 'butter':('#FFF2C6', '#F9DA88', '#EBC05C', '#7A5600'),
 'blush': ('#FFDEDE', '#F5B3B3', '#E39191', '#A63434'),
 'peach': ('#FFE5D2', '#F6C3A0', '#E8A277', '#A8521C'),
 'lavD':  ('#D9CEFF', '#A995EA', '#7E68DA', '#6B57D6'),
 'mintD': ('#BFEBD5', '#80C6A3', '#5AAE86', '#2F7A55'),
 'sky':   ('#DDEFFF', '#B1D5F4', '#8BBBE6', '#2F6BAE'),
}

def box(x, y, z, w, d, h, c):
    t, l, r, _ = PAL[c]
    top = poly([P(x,y,z+h), P(x+w,y,z+h), P(x+w,y+d,z+h), P(x,y+d,z+h)], t)
    left = poly([P(x,y+d,z), P(x+w,y+d,z), P(x+w,y+d,z+h), P(x,y+d,z+h)], l)
    right = poly([P(x+w,y,z), P(x+w,y+d,z), P(x+w,y+d,z+h), P(x+w,y,z+h)], r)
    return left + right + top

# local-plane transforms
def m_left(x0, y0, z0):   # plane y=y0, u along +x, v up
    e, f = P(x0, y0, z0); return f'matrix({C:.4f} {S} 0 -1 {e:.2f} {f:.2f})'
def m_right(x0, y0, z0):  # plane x=x0, u along -y, v up
    e, f = P(x0, y0, z0); return f'matrix({C:.4f} {-S} 0 -1 {e:.2f} {f:.2f})'
def m_top(x0, y0, z0):    # plane z=z0, u along x, v along y
    e, f = P(x0, y0, z0); return f'matrix({C:.4f} {S} {-C:.4f} {S} {e:.2f} {f:.2f})'

def cyl(cx, cy, z0, h, r0, c, r1=None, grad='g'):
    r1 = r0 if r1 is None else r1
    t, l, r, _ = PAL[c]
    k = math.sqrt(2)
    sx0, sy0 = P(cx, cy, z0); sx1, sy1 = P(cx, cy, z0 + h)
    rx0, ry0, rx1, ry1 = r0*C*k, r0*S*k, r1*C*k, r1*S*k
    side = (f'<path d="M{sx1-rx1:.2f},{sy1:.2f} L{sx0-rx0:.2f},{sy0:.2f} '
            f'A{rx0:.2f},{ry0:.2f} 0 0 0 {sx0+rx0:.2f},{sy0:.2f} L{sx1+rx1:.2f},{sy1:.2f} Z" fill="url(#{grad}-{c})"/>')
    top = f'<ellipse cx="{sx1:.2f}" cy="{sy1:.2f}" rx="{rx1:.2f}" ry="{ry1:.2f}" fill="{t}"/>'
    addbb(sx0 - rx0, sy0 + ry0); addbb(sx0 + rx0, sy0 + ry0); addbb(sx1 - rx1, sy1 - ry1); addbb(sx1 + rx1, sy1 - ry1)
    return side + top

def grads():
    out = '<defs>'
    for name, (t, l, r, _) in PAL.items():
        out += (f'<linearGradient id="g-{name}" x1="0" x2="1" y1="0" y2="0">'
                f'<stop offset="0" stop-color="{l}"/><stop offset="0.55" stop-color="{l}"/><stop offset="1" stop-color="{r}"/></linearGradient>')
    return out + '</defs>'

SHADOW = True
def shadow(cx, cy, rx, ry=None):
    ry = ry or rx * 0.5
    if not SHADOW: return ''
    addbb(cx - rx, cy - ry); addbb(cx + rx, cy + ry)
    return f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry:.1f}" fill="#2B2838" opacity="0.07"/>'

def svg(body, vb=None, size=None, pad=3):
    xs = [p[0] for p in BB]; ys = [p[1] for p in BB]
    x0, x1, y0, y1 = min(xs) - pad, max(xs) + pad, min(ys) - pad, max(ys) + pad
    side = max(x1 - x0, y1 - y0); cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    vb = f'{cx - side/2:.1f} {cy - side/2:.1f} {side:.1f} {side:.1f}'
    BB.clear()
    s = f' width="{size}" height="{size}"' if size else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}"{s}>{grads()}{body}</svg>'

ART = {}

# Logo: stack of tab cards
def logo():
    b = shadow(-2, 8, 48)
    b += box(-30, -22, 0, 60, 44, 9, 'peach')
    b += box(-34, -20, 13, 60, 44, 9, 'mint')
    b += box(-28, -26, 26, 60, 44, 9, 'lav')
    b += box(-28, -26, 35, 20, 10, 5, 'lav')   # folder tab nub
    # card lines on top
    b += f'<g transform="{m_top(-28, -26, 35)}" stroke="#A995EA" stroke-width="3" stroke-linecap="round"><path d="M10 18 H44 M10 28 H36"/></g>'
    return svg(b)
ART['logo'] = logo()

def logo_small():  # chunky version for 16px
    b = box(-30, -24, 0, 60, 48, 16, 'mintD')
    b += box(-30, -24, 22, 60, 48, 16, 'lavD')
    return svg(b)
ART['logo-small'] = logo_small()

# Keep: padlock
def padlock():
    x, y, z, w, d, h = -16, -6, 0, 34, 14, 28
    b = shadow(*P(x + w/2, y + d/2, 0), 26)
    # shackle in plane through the body's middle depth
    for uu, vv in ((4, 0), (30, 0), (4, 26), (30, 26), (17, 28)):
        P(x + uu, y + d/2, z + h - 2 + vv)
    b += box(x, y, z, w, d, h, 'mint')
    for sx_ in (7, 27):
        ex, ey = P(x + sx_, y + d/2, z + h)
        b += f'<ellipse cx="{ex:.2f}" cy="{ey:.2f}" rx="3.6" ry="2" fill="#5AAE86"/>'
    shackle = 'M7 0 V12 A10 10 0 0 0 27 12 V0'
    b += f'<g transform="{m_left(x, y + d/2, z + h)}" fill="none" stroke-linecap="butt"><path d="{shackle}" stroke="#80C6A3" stroke-width="6"/></g>'
    b += f'<g transform="{m_left(x, y + d, z)}" fill="#2F7A55"><circle cx="17" cy="16" r="3.6"/><rect x="15.4" y="6" width="3.2" height="9" rx="1.6"/></g>'
    return svg(b)
ART['keep'] = padlock()

# Snooze: alarm clock
def clock():
    x, y, z, w, d, h = -16, -8, 3, 32, 16, 30
    b = shadow(*P(x + w/2, y + d/2, 0), 26)
    # legs
    b += box(x + 2, y + d - 4, 0, 4, 4, 4, 'butter') + box(x + w - 6, y + d - 4, 0, 4, 4, 4, 'butter')
    b += box(x, y, z, w, d, h, 'butter')
    # bells: upright domes standing on the top face, leaning outward
    for bx, tilt in ((x + 8, -20), (x + w - 8, 20)):
        sx, sy = P(bx, y + d/2, z + h)
        addbb(sx - 14, sy - 24); addbb(sx + 14, sy - 24)
        b += (f'<g transform="translate({sx:.2f} {sy:.2f}) rotate({tilt})">'
              f'<ellipse cx="0" cy="0" rx="2.6" ry="1.4" fill="#C99A35"/>'
              f'<rect x="-1.5" y="-6" width="3" height="6" fill="#C99A35"/>'
              f'<path d="M-9 -6 A9 9 0 0 1 9 -6 Z" fill="#EBC05C"/>'
              f'<ellipse cx="0" cy="-6" rx="9" ry="2.2" fill="#D9A945"/>'
              f'<path d="M-5 -9 A5 5 0 0 1 -1 -13" stroke="#FFF2C6" stroke-width="2" fill="none" stroke-linecap="round"/>'
              f'<circle cx="0" cy="-16.5" r="2" fill="#C99A35"/></g>')
    b += (f'<g transform="{m_left(x, y + d, z)}"><circle cx="16" cy="15" r="11" fill="#FFFDF6"/>'
          f'<path d="M16 15 V22 M16 15 L21 12" stroke="#7A5600" stroke-width="2.4" stroke-linecap="round" fill="none"/></g>')
    return svg(b)
ART['snooze'] = clock()

# Close: trash bin
def bin_():
    b = shadow(0, 4, 26)
    b += cyl(0, 0, 0, 34, 14, 'blush', r1=17)
    k = math.sqrt(2)
    for off in (-7, 0, 7):
        x0, y0 = P(0, 0, 3); x1, y1 = P(0, 0, 31)
        b += f'<line x1="{x0+off*1.0:.2f}" y1="{y0+9:.2f}" x2="{x1+off*1.2:.2f}" y2="{y1+11:.2f}" stroke="#E39191" stroke-width="2.4" stroke-linecap="round"/>'
    b += cyl(0, 0, 34, 4, 19, 'blush')
    hx, hy = P(0, 0, 38)
    b += f'<path d="M{hx-6:.2f},{hy:.2f} q6,-9 12,0" fill="none" stroke="#E39191" stroke-width="3.2" stroke-linecap="round"/>'; addbb(hx, hy - 8)
    return svg(b)
ART['close'] = bin_()

# Empty: potted plant
def plant():
    b = shadow(0, 4, 26)
    b += cyl(0, 0, 0, 26, 13, 'peach', r1=17)
    sx, sy = P(0, 0, 26)
    b += f'<ellipse cx="{sx:.2f}" cy="{sy:.2f}" rx="{17*C*1.414-3:.2f}" ry="{17*S*1.414-2:.2f}" fill="#C9A27E"/>'
    leaves = [(-8, -40, -28), (8, -44, 26), (0, -54, -4), (-14, -30, -55), (14, -32, 55)]
    for lx, ly, rot in leaves:
        addbb(sx + lx - 14, sy + ly - 16); addbb(sx + lx + 14, sy + ly - 16)
        b += (f'<g transform="translate({sx+lx:.2f} {sy+ly:.2f}) rotate({rot})">'
              f'<ellipse cx="0" cy="0" rx="7" ry="17" fill="#ABDFC5"/><ellipse cx="2" cy="0" rx="3.5" ry="15" fill="#80C6A3" opacity=".55"/></g>')
    return svg(b)
ART['fresh'] = plant()

# Paused: mug
def mug():
    b = shadow(2, 4, 24)
    sx, sy = P(0, 0, 14)
    b += f'<path d="M{sx+18:.2f},{sy-6:.2f} c14,-2 16,18 0,18" fill="none" stroke="#A995EA" stroke-width="5" stroke-linecap="round"/>'
    b += cyl(0, 0, 0, 30, 14, 'lav')
    tx, ty = P(0, 0, 30)
    b += f'<ellipse cx="{tx:.2f}" cy="{ty:.2f}" rx="{14*C*1.414-3:.2f}" ry="{14*S*1.414-2:.2f}" fill="#D9B892"/>'
    b += f'<text x="{tx+14:.2f}" y="{ty-14:.2f}" font-family="Arial Rounded MT Bold, Arial, sans-serif" font-weight="700" font-size="13" fill="#A995EA">z</text>'
    b += f'<text x="{tx+22:.2f}" y="{ty-24:.2f}" font-family="Arial Rounded MT Bold, Arial, sans-serif" font-weight="700" font-size="9" fill="#CBBDF7">z</text>'
    addbb(tx + 30, ty - 34); addbb(sx + 34, sy)
    return svg(b)
ART['paused'] = mug()

SHADOW = False
for name, fn in [('keep', padlock), ('snooze', clock), ('close', bin_), ('logo', logo)]:
    ART[name + '-ui'] = fn()
out = sys.argv[1]
os.makedirs(out, exist_ok=True)
for k, v in ART.items():
    open(os.path.join(out, f'{k}.svg'), 'w').write(v)
print(list(ART))
