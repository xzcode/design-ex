# Offline fonts

These fonts are packaged with the desktop build and loaded from local URLs by CanvasKit.
No font network requests, system font scanning or remote CSS services are required.

| File | Family | Coverage |
| --- | --- | --- |
| NotoSans-Regular.ttf | Noto Sans | Latin, Greek, Cyrillic |
| NotoSansCJKsc-Regular.otf | Noto Sans CJK SC | Chinese, Japanese kana and Korean hangul; SC glyph forms |
| NotoSansArabic-Regular.ttf | Noto Sans Arabic | Arabic |

All are licensed under SIL Open Font License 1.1. The full distribution copyright and
license notices are preserved in `NOTO_CORE_LICENSE.txt` and `NOTO_CJK_LICENSE.txt`.
They were taken from the container's Debian font distributions. The standalone CJK SC
OpenType face was extracted from NotoSansCJK-Regular.ttc without subsetting or glyph
modifications using `fontTools.ttLib.TTCollection`.

The font is not a complete Unicode solution: colored emoji and additional writing
systems need explicit font-provider integration in a later milestone. The renderer
uses Skia Paragraph shaping and an explicit fallback-family list. Documents retain
the requested family name; when it is unavailable, Noto fallback is used without
rewriting the document.
