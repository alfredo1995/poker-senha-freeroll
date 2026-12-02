import os

BANNERS = os.path.join(os.path.dirname(__file__), "..", "public", "rooms", "banners")

TEMPLATE = '''<svg xmlns="http://www.w3.org/2000/svg" width="900" height="340" viewBox="0 0 900 340"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="{dark}"/><stop offset=".55" stop-color="{mid}"/><stop offset="1" stop-color="{darker}"/></linearGradient><radialGradient id="glow"><stop stop-color="{accent}" stop-opacity=".45"/><stop offset="1" stop-color="{accent}" stop-opacity="0"/></radialGradient></defs><rect width="900" height="340" fill="url(#bg)"/><ellipse cx="742" cy="172" rx="320" ry="280" fill="url(#glow)"/><path d="M0 300 400 0h170L190 340H0zm520 40L820 0h80v115L670 340z" fill="{accent}" opacity=".07"/><path d="M0 250 900 90M0 120 900 260" stroke="{accent2}" stroke-width="1" opacity=".09"/><text x="742" y="238" text-anchor="middle" font-family="Arial,sans-serif" font-size="200" font-weight="700" fill="{accent2}" opacity=".16">{suit}</text><text x="55" y="86" fill="#ffffff" font-family="Arial,sans-serif" font-size="36" font-weight="800" letter-spacing="3">SENHA FREEROLL POKER</text><rect x="57" y="100" width="120" height="4" rx="2" fill="{accent}"/><text x="742" y="300" text-anchor="middle" font-family="Arial,sans-serif" font-size="20" font-weight="700" letter-spacing="4" fill="{accent2}" opacity=".6">FREEROLLS</text></svg>'''

ROOMS = {
    "coinpoker": dict(dark="#0b2a1a", mid="#14532d", darker="#06170f", accent="#22c55e", accent2="#86efac", suit="\u2660"),
    "redstar": dict(dark="#210914", mid="#4b101f", darker="#100a12", accent="#ef2948", accent2="#ff7188", suit="\u2605"),
    "suprema": dict(dark="#101024", mid="#242050", darker="#090b15", accent="#a28aff", accent2="#c7b4ff", suit="\u265b"),
    "7kpoker": dict(dark="#0a1a2f", mid="#12305a", darker="#06101d", accent="#3b82f6", accent2="#93c5fd", suit="\u2666"),
    "championpoker": dict(dark="#1a1400", mid="#3a2c00", darker="#0d0a00", accent="#eab308", accent2="#fde047", suit="\u2663"),
    "kkpoker": dict(dark="#04201f", mid="#0b3b39", darker="#02100f", accent="#14b8a6", accent2="#5eead4", suit="\u2660"),
    "pokerking": dict(dark="#0a1030", mid="#1a2060", darker="#05081a", accent="#6366f1", accent2="#a5b4fc", suit="\u265a"),
    "ignition": dict(dark="#2a0f00", mid="#5a2200", darker="#150800", accent="#f97316", accent2="#fdba74", suit="\u2660"),
    "yapoker": dict(dark="#061a2a", mid="#0b3a5a", darker="#030d15", accent="#06b6d4", accent2="#67e8f9", suit="\u2666"),
    "betonline": dict(dark="#0a1f0a", mid="#14401a", darker="#050d05", accent="#22c55e", accent2="#86efac", suit="\u2663"),
    "tigergaming": dict(dark="#2a1500", mid="#5a3000", darker="#150a00", accent="#f59e0b", accent2="#fcd34d", suit="\u2660"),
}

for slug, cfg in ROOMS.items():
    path = os.path.join(BANNERS, slug + ".svg")
    with open(path, "w", encoding="utf-8") as f:
        f.write(TEMPLATE.format(**cfg))
    print("wrote", path)