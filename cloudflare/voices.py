"""이름 소리 만들기: Supertonic 3(공개 음성 AI)로 이름과 문장을 만들고, 음성 인식으로 발음을 확인해 가장 또렷한 것을 고른다.
사용법: python voices.py <SenseVoice 폴더> <결과 폴더> <목소리> [말 빠르기]. 이미 있는 이름은 건너뛰므로 새 이름만 추가됨
필요: pip install supertonic sherpa-onnx lameenc numpy"""
import base64, difflib, json, os, re, sys, time, unicodedata
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); SR = 44100
# 이름: (기본 목소리, 높이 배율, 말 빠르기). 배율 1.2면 몸집이 작은 사람처럼 들림
SETS = {'baby': ('F2', 1.22, .95), 'girl': ('F2', 1, .95), 'boy': ('M1', 1.2, .95), 'sis': ('F1', 1, .95),
        'bro': ('M4', 1, .95), 'squirrel': ('F4', 1.38, .98), 'bear': ('M2', .84, .95)}
PHRASES = {'where': '어디 있을까?', 'again': '다시 찾아볼까?', 'ding': '딩동댕!', 'hi': '안녕! 우리 같이 놀자!'}
NEXT = '90 셀러,91 파르셀,100 찌리리공,101 붐볼,114 덩쿠리,137 폴리곤'  # 곧 넣을 카드

def names():
    t = open(HERE + '/../index.html', encoding='utf8').read(); o = {}
    for f in re.findall(r"\['[가-힣]+','(\d[^']*)'", t) + [NEXT]:
        for x in f.split(','):
            n, s = x.split(' ', 1); o[n] = s.replace('♀', ' 암컷').replace('♂', ' 수컷')
    return o
yeyo = lambda s: s + ('이에요' if (ord(s[-1]) - 44032) % 28 else '예요')
SAME = str.maketrans('ᅣᅲᅭᅧᅨᅢᅤᅬᅫᅰ', 'ᅡᅮᅩᅥᅦᅦᅦᅦᅦᅦ')  # 인식기가 구별하지 못하는 모음
jamo = lambda s: unicodedata.normalize('NFD', re.sub(r'[^가-힣]', '', s)).translate(SAME)
sim = lambda a, b: difflib.SequenceMatcher(None, jamo(a), jamo(b), autojunk=False).ratio()

def trim(w):
    n = SR // 100; r = np.array([np.abs(w[i:i+n]).max() for i in range(0, len(w), n)]); k = np.where(r > .02 * r.max())[0]
    w = w[max(0, (k[0]-3)*n):(k[-1]+9)*n].copy(); f = SR // 125
    w[:f] *= np.linspace(0, 1, f); w[-3*f:] *= np.linspace(1, 0, 3*f); return w

def main(asr_dir, out, name, slow=None):
    import lameenc, sherpa_onnx
    from supertonic import TTS
    base, k, speed = SETS[name]; speed = float(slow or speed)
    tts = TTS(model='supertonic-3', auto_download=True, intra_op_num_threads=1); style = tts.get_voice_style(base)
    rec = sherpa_onnx.OfflineRecognizer.from_sense_voice(model=asr_dir+'/model.onnx', tokens=asr_dir+'/tokens.txt', num_threads=1, language='ko')
    def hear(w):
        x = np.interp(np.arange(0, len(w), SR/16000), np.arange(len(w)), w); z = np.zeros(6400)
        s = rec.create_stream(); s.accept_waveform(16000, np.concatenate([z, x, z]).astype('float32')); rec.decode_stream(s)
        return re.sub(r'<[^>]*>', '', s.result.text)
    def make(text, tries=6):
        best = (-1, None, '')
        for _ in range(tries):
            w = trim(np.squeeze(tts.synthesize(text, voice_style=style, lang='ko', speed=speed/k)[0]).astype(float))
            h = hear(w); s = sim(h, text)
            if s > best[0]: best = (s, w, h)
            if s > .97: break
        s, w, h = best
        if k != 1: w = np.interp(np.arange(0, len(w)-1, k), np.arange(len(w)), w)
        loud = np.sqrt((w[np.abs(w) > .02]**2).mean()); w = np.clip(w * min(.13/loud, .97/np.abs(w).max()), -1, 1)
        e = lameenc.Encoder(); e.set_bit_rate(40); e.set_in_sample_rate(SR); e.set_out_sample_rate(24000); e.set_channels(1); e.set_quality(2); e.silence()
        return base64.b64encode(bytes(e.encode((w*32767).astype('<i2').tobytes()) + e.flush())).decode(), round(s, 2), h
    path = f'{out}/{name}.js'; pack, log = {}, []
    if os.path.exists(path): pack = json.loads(open(path).read().split('=', 2)[2].rstrip(';\n'))
    t0 = time.time()
    for n, s in {**names(), **PHRASES}.items():
        if n in pack: continue
        if n in PHRASES: a, q, h = make(s); pack[n] = a; log.append((q, s, h))
        else:
            r = [make(s + '!'), make('이 친구는 ' + yeyo(s) + '.')]; pack[n] = [x[0] for x in r]
            log += [(r[0][1], s, r[0][2]), (r[1][1], '문장 ' + s, r[1][2])]
    open(path, 'w').write(f'(window.VOICES=window.VOICES||{{}}).{name}=' + json.dumps(pack, separators=(',', ':')) + ';\n')
    log.sort(key=lambda x: x[0]); json.dump(log, open(f'{out}/{name}.log', 'w'), ensure_ascii=False)
    print(name, len(pack), f'{os.path.getsize(path)>>10}KiB', f'{time.time()-t0:.0f}s 평균 {np.mean([x[0] for x in log]):.3f}', '낮은 것:', log[:14], flush=True)
if __name__ == '__main__': main(*sys.argv[1:5])
