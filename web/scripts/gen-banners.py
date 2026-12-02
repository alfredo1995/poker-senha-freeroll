import os

BANNERS = os.path.join(os.path.dirname(__file__), "..", "public", "rooms", "banners")

TEMPLATE = '''<svg xmlns="http://www.w3.org/2000/svg" width="900" height="340" viewBox="0 0 900 340"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="{dark}"/><stop offset=".55" stop-color="{mid}"/><stop offset="1" stop-color="{darker}"/></linearGradient><radialGradient id="glow"><stop stop-color="{accent}" stop-opacity=".5"/><stop offset="1" stop-color="{accent}" stop-opacity="0"/></radialGradient><linearGradient id="card" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ffffff"/><stop offset="1" stop-color="#dbe4ee"/></linearGradient></defs><rect width="900" height="340" fill="url(#bg)"/><ellipse cx="742" cy="172" rx="320" ry="280" fill="url(#glow)"/><path d="M0 300 400 0h170L190 340H0zm520 40L820 0h80v115L670 340z" fill="{accent}" opacity=".08"/><path d="M0 250 900 90M0 120 900 260" stroke="{accent2}" stroke-width="1" opacity=".1"/><g transform="translate(742 178)"><g transform="translate(-6 30)"><ellipse cx="0" cy="40" rx="60" ry="19" fill="{chip}"/><ellipse cx="0" cy="29" rx="60" ry="19" fill="{chipLight}"/><ellipse cx="0" cy="18" rx="60" ry="19" fill="{chip}"/><ellipse cx="0" cy="7" rx="60" ry="19" fill="{chipLight}"/><text x="0" y="15" text-anchor="middle" font-family="Arial,sans-serif" font-size="24" font-weight="700" fill="{chipText}">{suit}</text></g><g transform="translate(40 -50) rotate(16)"><rect x="-30" y="-42" width="60" height="84" rx="8" fill="url(#card)"/><text x="0" y="-10" text-anchor="middle" font-family="Arial,sans-serif" font-size="28" font-weight="700" fill="{chip}">{suit}</text><text x="0" y="34" text-anchor="middle" font-family="Arial,sans-serif" font-size="20" font-weight="700" fill="{chip}">{suit}</text></g><path d="M-130-100h34m-17-17v34M130 90h34m-17-17v34" stroke="{accent2}" stroke-width="4" opacity=".8"/></g><text x="60" y="300" fill="{accent2}" font-family="Arial,sans-serif" font-size="14" font-weight="600" letter-spacing="3" opacity=".55">senha-freeroll-poker</text></svg>'''

ROOMS = {
    "coinpoker": dict(name="CoinPoker", dark="#0b2a1a", mid="#14532d", darker="#06170f", accent="#22c55e", accent2="#86efac", chip="#1f9d55", chipLight="#34d399", chipText="#06170f", suit="\u2660"),
    "redstar": dict(name="RedStar Poker", dark="#210914", mid="#4b101f", darker="#100a12", accent="#ef2948", accent2="#ff7188", chip="#b91c3c", chipLight="#ef4444", chipText="#ffffff", suit="\u2605"),
    "suprema": dict(name="SUPREMA", dark="#101024", mid="#242050", darker="#090b15", accent="#a28aff", accent2="#c7b4ff", chip="#6d28d9", chipLight="#8b5cf6", chipText="#ffffff", suit="\u265b"),
    "7kpoker": dict(name="7K Poker", dark="#0a1a2f", mid="#12305a", darker="#06101d", accent="#3b82f6", accent2="#93c5fd", chip="#1d4ed8", chipLight="#3b82f6", chipText="#ffffff", suit="\u2666"),
    "championpoker": dict(name="ChampionPoker", dark="#1a1400", mid="#3a2c00", darker="#0d0a00", accent="#eab308", accent2="#fde047", chip="#a16207", chipLight="#eab308", chipText="#1a1400", suit="\u2663"),
    "kkpoker": dict(name="KKPoker", dark="#04201f", mid="#0b3b39", darker="#02100f", accent="#14b8a6", accent2="#5eead4", chip="#0f766e", chipLight="#14b8a6", chipText="#ffffff", suit="\u2660"),
    "pokerking": dict(name="PokerKing", dark="#0a1030", mid="#1a2060", darker="#05081a", accent="#6366f1", accent2="#a5b4fc", chip="#4338ca", chipLight="#6366f1", chipText="#ffffff", suit="\u265a"),
    "ignition": dict(name="Ignition", dark="#2a0f00", mid="#5a2200", darker="#150800", accent="#f97316", accent2="#fdba74", chip="#c2410c", chipLight="#f97316", chipText="#ffffff", suit="\u2660"),
    "yapoker": dict(name="YaPoker", dark="#061a2a", mid="#0b3a5a", darker="#030d15", accent="#06b6d4", accent2="#67e8f9", chip="#0e7490", chipLight="#06b6d4", chipText="#ffffff", suit="\u2666"),
    "betonline": dict(name="BetOnline", dark="#0a1f0a", mid="#14401a", darker="#050d05", accent="#22c55e", accent2="#86efac", chip="#15803d", chipLight="#22c55e", chipText="#ffffff", suit="\u2663"),
    "tigergaming": dict(name="TigerGaming", dark="#2a1500", mid="#5a3000", darker="#150a00", accent="#f59e0b", accent2="#fcd34d", chip="#b45309", chipLight="#f59e0b", chipText="#1a1400", suit="\u2660"),
}

for slug, cfg in ROOMS.items():
    path = os.path.join(BANNERS, slug + ".svg")
    with open(path, "w", encoding="utf-8") as f:
        f.write(TEMPLATE.format(**cfg))
    print("wrote", path)