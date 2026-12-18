# Luna Studio

一張插畫做成的網頁版 Live2D 風格虛擬角色：WebGL 2、純 ES modules、不需要建置。

A Live2D-style web avatar built from a single illustration. WebGL 2, plain ES modules, no build step.

![Luna Studio](docs/screenshot.jpg)

| 加油 Cheer | 比 YA Peace |
| --- | --- |
| ![Cheer](docs/cheer.gif) | ![Peace](docs/peace.gif) |

## 功能 Features

- 網格變形、彈簧物理（頭髮、裙子、飾品）、3×3 手繪頭部角度
- 13 種表情（6 種為手繪整臉表情）、12 個動作、自動表演
- 手臂姿勢組與過渡關鍵格（揮手、比 YA、指、握拳）
- 麥克風與音檔對嘴、鏡頭臉部與手臂追蹤（MediaPipe，全部在本機執行）
- 動作錄製與 JSON 匯出匯入、WebM 錄影
- OBS 直播模式（透明背景、隱藏介面、網址參數）與快捷鍵
- 預覽／錄製／直播三種模式的介面，中英雙語，支援手機版面

## 線上試玩 Live demo

<https://ammosu.github.io/luna-studio/>

## 執行 Run

```bash
cd web
python -m http.server 8003 --bind 127.0.0.1
```

開啟 <http://127.0.0.1:8003/>。操作說明見 [web/README.md](web/README.md)。

## 測試 Tests

```bash
cd web
for t in rig keys camera arms broadcast controls director effects idle lipsync png snap timeline; do node tests/$t.mjs; done
```

`tools/snap.py` 用 Playwright 拍下每個表情、動作與參數的截圖，供目視檢查。

## 製作方式 How it was made

1. 角色原圖與所有圖層、表情、手勢圖由影像模型產生與編輯，再用 `tools/` 內的腳本切割成圖層。
2. 網頁骨架與綁定由 coding agent 反覆「截圖 → 找出最明顯的問題 → 修正 → 測試」打磨，紀錄在 [REVIEW.md](REVIEW.md)，待辦在 [ROADMAP.md](ROADMAP.md)。

完整的分工、心法與可照做的步驟見 [docs/WORKFLOW.md](docs/WORKFLOW.md)。

`tools/` 內的切圖腳本需要 `src/` 與 `parts/` 的原始素材，這些中間檔沒有放進 repo；成品圖層在 `web/assets/`。

## 授權 License

MIT，見 [LICENSE](LICENSE)。

`web/vendor/mediapipe/` 內為 Google MediaPipe Tasks Vision（`@mediapipe/tasks-vision` 1.4.0）與 Face Landmarker、Pose Landmarker (lite) 模型，採 Apache License 2.0，授權全文見 [web/vendor/mediapipe/LICENSE](web/vendor/mediapipe/LICENSE)。
