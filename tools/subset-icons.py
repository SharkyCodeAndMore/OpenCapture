"""Genera src/assets/icons.woff2 con solo los iconos de Material Symbols que usa la app.

Uso (requiere: pip install fonttools brotli):
    py tools/subset-icons.py
Al agregar un icono nuevo a la interfaz, añade su nombre a ICONS y vuelve a correrlo.
"""
import os
import sys

from fontTools import subset
from fontTools.ttLib import TTFont

ICONS = [
    "videocam_off", "history", "history_toggle_off", "hourglass_empty",
    "volume_up", "volume_down", "volume_off",
    "photo_camera", "replay_30", "radio_button_checked", "stop_circle", "movie",
    "folder_open", "add_box", "keyboard", "settings", "fullscreen", "fullscreen_exit",
    "close", "restart_alt", "info", "error",
    "compare", "save", "delete", "edit",
    "grid_view", "add", "image", "check", "palette", "add_link", "link_off", "school", "content_copy", "open_in_new", "close", "download", "upload", "refresh",
    # Íconos para elegir en los preajustes (SYMBOLS en renderer.js)
    "sports_esports", "videogame_asset", "stadia_controller", "swords", "star", "favorite",
    "bolt", "local_fire_department", "rocket_launch", "pets", "castle", "landscape",
    "nightlight", "light_mode", "music_note", "tv",
]

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = os.path.join(root, "node_modules", "material-symbols", "material-symbols-outlined.woff2")
dst = os.path.join(root, "src", "assets", "icons.woff2")

font = TTFont(src)
by_glyph = {glyph: chr(code) for code, glyph in font.getBestCmap().items()}
wanted = set(ICONS)
glyphs, found = set(), set()

# Cada icono es una ligadura: se busca la que corresponde al nombre escrito.
for lookup in font["GSUB"].table.LookupList.Lookup:
    for st in lookup.SubTable:
        if st.LookupType == 7:
            st = st.ExtSubTable
        if st.LookupType != 4:
            continue
        for first, ligatures in st.ligatures.items():
            for lig in ligatures:
                name = by_glyph.get(first, "?") + "".join(by_glyph.get(c, "?") for c in lig.Component)
                if name in wanted:
                    glyphs.add(lig.LigGlyph)
                    found.add(name)

missing = wanted - found
if missing:
    sys.exit("Iconos no encontrados en la fuente: " + ", ".join(sorted(missing)))

options = subset.Options()
options.layout_closure = False
options.layout_features = ["*"]
options.flavor = "woff2"
options.glyph_names = False
options.notdef_outline = True
subsetter = subset.Subsetter(options)
subsetter.populate(glyphs=glyphs, text="".join(sorted(set("".join(ICONS)))))
subsetter.subset(font)

os.makedirs(os.path.dirname(dst), exist_ok=True)
font.flavor = "woff2"
font.save(dst)
print(f"{len(found)} iconos -> {dst} ({os.path.getsize(dst) / 1024:.1f} KB)")
