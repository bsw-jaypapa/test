# 고양이 쓰다듬기

사진 속 고양이를 손가락(또는 마우스)으로 쓰다듬으면 털이 결대로 눕고, 고양이가 기대고 눈을 감고 골골거립니다.

    python3 -m http.server 8000   # http://localhost:8000

`index.html`을 더블클릭해서 열면 브라우저가 사진 읽기를 막으므로 서버로 열어야 합니다.

| 파일 | 역할 |
| --- | --- |
| `scenes.js` | 사진별 눈·귀·코·앞발 위치 |
| `cat.js` | 손길 → 털·살 시뮬레이션, 고양이 반응 |
| `shaders.js` | 털 가닥, 눈꺼풀, 얼굴 움직임 렌더링 (WebGL 2) |
| `sound.js` | 골골송 합성 |
| `tools/build_rig.py` | 사진에서 털 길이·결 방향 지도 생성 (`numpy`, `opencv-python-headless`) |
