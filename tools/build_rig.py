"""사진 → 털 지도(assets/*-fur.png) 생성.  사용법: python3 tools/build_rig.py 원본1 원본2 원본3 [debug.png]
R,G = 털이 눕는 방향(-1..1), B = 털 길이(0..1, 1 = 100px). 좌표는 모두 가로 2000px 기준."""
import sys, cv2, numpy as np

SCENES = {
 'fluffy': dict(
  outline=[(700,205),(830,275),(960,268),(1080,270),(1215,190),(1225,430),(1300,500),(1480,520),(1600,650),(1660,900),(1640,1000),(1480,1010),(1470,1200),(1380,1260),(1250,1190),(1220,1080),(900,1160),(820,1150),(790,1300),(740,1333),(640,1333),(615,1200),(620,1000),(560,880),(640,600),(665,480),(730,400),(690,230)],
  nose=(910,530), head=(955,430,300,260), body=60, flow=lambda x,y:((x-960)/550, np.ones_like(x)),
  zones=[(950,850,330,230,82),(1540,800,160,250,55),(715,1220,100,130,30),(1350,1130,120,120,34),
         (730,520,90,110,40),(1160,540,110,110,40),(960,330,150,60,28),(920,430,40,90,10),(910,570,110,60,13),(910,530,48,42,0),(745,270,60,80,14),(1175,280,60,100,14)],
  eyes=[(826,450,39),(1035,450,43)]),
 'loaf': dict(
  outline=[(620,175),(740,185),(870,240),(1030,220),(1190,110),(1240,95),(1250,280),(1335,450),(1400,490),(1480,520),(1470,400),(1560,380),(1750,470),(2000,700),(2000,790),(1750,870),(1690,920),(1520,1000),(1370,1045),(1070,980),(1010,930),(800,960),(785,880),(850,790),(900,770),(700,650),(625,500),(660,350)],
  nose=(942,640), head=(975,440,370,330), body=11, flow=lambda x,y:(np.ones_like(x), .45*np.ones_like(x)),
  zones=[(1760,620,240,200,85),(890,880,100,80,24),(1280,930,220,110,20),
         (700,520,100,120,44),(1220,500,130,150,46),(940,330,150,80,26),(940,490,45,90,10),(940,680,130,70,13),(942,640,52,44,0),(720,240,80,70,16),(1170,220,70,110,16)],
  eyes=[(824,500,46),(1061,485,46)]),
 'lounge': dict(
  outline=[(155,248),(320,285),(540,265),(600,248),(625,330),(665,430),(760,450),(1000,405),(1200,420),(1400,465),(1560,560),(1690,690),(1800,640),(2000,635),(2000,985),(1700,960),(1560,880),(1560,780),(1480,770),(1360,805),(1080,848),(1000,835),(760,865),(520,905),(240,958),(160,900),(260,810),(270,740),(330,690),(230,590),(180,470),(210,390)],
  nose=(378,618), head=(420,480,270,220), body=10, flow=lambda x,y:(np.ones_like(x), .25*np.ones_like(x)),
  zones=[(1810,810,260,170,90),(300,870,180,80,18),(1080,790,90,60,0),
         (240,520,70,100,34),(580,530,90,110,36),(400,390,120,60,20),(382,510,30,70,8),(390,650,90,50,10),(378,618,38,32,0),(250,320,60,60,12),(560,320,60,70,12)],
  eyes=[(305,513,32),(470,513,34)]),
}
srcs, debug = sys.argv[1:4], sys.argv[4] if len(sys.argv) > 4 else None
dbg = []
for (name, s), src in zip(SCENES.items(), srcs):
    im = cv2.imread(src); H = round(2000*im.shape[0]/im.shape[1])
    cv2.imwrite(f'assets/{name}.jpg', cv2.resize(im, (2560, round(2560*H/2000)), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 88])
    cv2.imwrite(f'assets/{name}-thumb.jpg', cv2.resize(im, (240, round(240*H/2000)), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 85])
    W2, H2 = 500, round(500*H/2000); k = 2000/W2
    sm = cv2.resize(im, (W2, H2), interpolation=cv2.INTER_AREA)
    # 손으로 찍은 윤곽선을 GrabCut으로 다듬는다
    m = np.zeros((H2, W2), np.uint8); cv2.fillPoly(m, [np.int32(np.array(s['outline'])/k)], 1)
    e = np.ones((3,3), np.uint8)
    gc = np.where(cv2.erode(m, e, iterations=6) > 0, 1, np.where(cv2.dilate(m, e, iterations=5) > 0, np.where(m > 0, 3, 2), 0)).astype(np.uint8)
    cv2.grabCut(sm, gc, None, np.zeros((1,65)), np.zeros((1,65)), 4, cv2.GC_INIT_WITH_MASK)
    m = cv2.medianBlur(((gc == 1) | (gc == 3)).astype(np.uint8), 7).astype(np.float32)
    y, x = np.mgrid[0:H2, 0:W2].astype(np.float32)*k
    ell = lambda cx, cy, rx, ry: np.sqrt(((x-cx)/rx)**2 + ((y-cy)/ry)**2)
    # 길이
    L = np.full((H2, W2), float(s['body']), np.float32)
    for cx, cy, rx, ry, l in s['zones']:
        w = np.clip((1.25-ell(cx,cy,rx,ry))/.5, 0, 1); w = w*w*(3-2*w); L = L*(1-w)+l*w
    for cx, cy, r in s['eyes']:
        L *= np.clip((ell(cx,cy,r,r)-1.2)/1.2, 0, 1)
    L *= cv2.GaussianBlur(m, (0,0), 1.5)*(m > 0)
    # 결: 사진의 구조 텐서 방향 + 손으로 준 안내 방향으로 부호 결정
    hx, hy, hrx, hry = s['head']; nx, ny = s['nose']
    hw = np.clip((1.35-ell(hx,hy,hrx,hry))/.4, 0, 1)
    fx, fy = s['flow'](x, y); n = np.hypot(fx, fy); fx, fy = fx/n, fy/n
    rx_, ry_ = x-nx, y-ny; n = np.hypot(rx_, ry_)+1e-3
    gx, gy = rx_/n*hw+fx*(1-hw), ry_/n*hw+fy*(1-hw); n = np.hypot(gx, gy)+1e-3; gx, gy = gx/n, gy/n
    g = cv2.cvtColor(cv2.resize(im, (1000, H2*2), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY).astype(np.float32)
    dx, dy = cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1)
    A, B, C = [cv2.resize(cv2.GaussianBlur(q, (0,0), 9), (W2, H2)) for q in (dx*dx, dy*dy, dx*dy)]
    th = .5*np.arctan2(2*C, A-B)+np.pi/2; coh = np.sqrt((A-B)**2+4*C*C)/(A+B+1e-3)
    tx, ty = np.cos(th), np.sin(th); dot = tx*gx+ty*gy; sg = np.sign(dot)
    w = coh*np.clip((abs(dot)-.35)/.4, 0, 1)
    vx, vy = [cv2.GaussianBlur(q, (0,0), 5) for q in (gx*(1-w)+tx*sg*w, gy*(1-w)+ty*sg*w)]
    n = np.hypot(vx, vy)+1e-3; vx, vy = vx/n, vy/n
    cv2.imwrite(f'assets/{name}-fur.png', np.dstack([np.clip(L/100*255,0,255), vy*127.5+127.5, vx*127.5+127.5]).round().astype(np.uint8))
    d = cv2.resize(im, (1000, H2*2)); hm = cv2.applyColorMap(np.uint8(np.clip(cv2.resize(L,(1000,H2*2))/90*255,0,255)), 2)
    d = np.where(cv2.resize(L,(1000,H2*2))[...,None] > 1, d*.6+hm*.4, d*.35).astype(np.uint8)
    for yy in range(8, H2, 14):
        for xx in range(8, W2, 14):
            if L[yy,xx] > 3: cv2.arrowedLine(d, (xx*2,yy*2), (int(xx*2+vx[yy,xx]*20), int(yy*2+vy[yy,xx]*20)), (255,255,255), 1, tipLength=.35)
    dbg.append(d)
if debug: cv2.imwrite(debug, np.vstack(dbg))
