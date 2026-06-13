# 漢字化 Kanjicize

A real-time video-to-kanji art filter that renders your webcam feed as colored Japanese characters in the terminal.

Instead of traditional ASCII art characters like `@#%*+=-:. `, Kanjicize maps pixel intensity to kanji of varying visual density — from the notoriously complex **鬱** down to a single stroke **丶** — producing a uniquely beautiful terminal output.

## Features

- **Real-time webcam capture** — streams your camera feed directly into the terminal
- **Kanji-based rendering** — uses the visual density of Japanese characters to represent brightness levels
- **True-color output** — maps original pixel colors to ANSI 24-bit color codes for full RGB rendering
- **Customizable character sets** — swap in any set of characters ordered by visual complexity
- **Adjustable resolution** — control output quality/size to fit your terminal

## How It Works

1. Each frame is captured from the webcam via OpenCV
2. The frame is converted to grayscale to compute per-pixel intensity
3. Each pixel's intensity is mapped to a kanji character — dense characters for dark pixels, sparse ones for bright pixels
4. The original RGB color of each pixel is converted to an ANSI escape code and applied to the character
5. The result is printed to the terminal, overwriting the previous frame

**Default character density ramp (dark → light):**

```
丶 一 二 三 日 代 花 冊 森 鬱
```

## Requirements

- Python ≥ 3.13
- A webcam
- A terminal with true-color (24-bit) support

## Installation

```bash
git clone https://github.com/geniusjoelraj/kanjicize.git
cd kanjicize
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

## Usage

### Live Webcam Mode

Stream your webcam as kanji art in real time:

```bash
python main.py
```

Press `Ctrl+C` to stop.

### Single Image Mode

Convert a single image to kanji art:

```bash
python toimage.py <image_path> <quality>
```

- `image_path` — path to the image file
- `quality` — output height in characters (e.g. `100`)

**Example:**

```bash
python toimage.py photo.jpg 80
```

## Project Structure

```
kanjicize/
├── main.py            # Webcam capture loop + real-time rendering
├── toimage.py         # Image-to-kanji conversion engine
├── colors.py          # ANSI color utilities (RGB + intensity palettes)
├── requirements.txt   # Python dependencies
├── pyproject.toml     # Project metadata
└── .gitignore
```

## Customization

### Character Set

Edit the `chars` string in `main.py` or pass a custom set to `toimage.to_ascii()`. Characters should be ordered from **most dense** (darkest) to **least dense** (lightest):

```python
chars = "鬱森冊花代日三二一丶"
```

### Color Mode

In `toimage.py`, set `colored = False` to use an intensity-based monochrome palette instead of true-color RGB.

## License

This project is open source. See the repository for license details.
