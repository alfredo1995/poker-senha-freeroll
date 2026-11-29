alter table public.tournaments
  drop constraint if exists tournaments_room_check;

alter table public.tournaments
  add constraint tournaments_room_check
  check (
    room in (
      'GGPoker', 'ACR', 'WPT', 'PokerStars', '888poker', 'PartyPoker',
      'CoinPoker', 'RedStar', 'PPPoker', 'Suprema', '7K Poker',
      'ChampionPoker', 'KKPoker', 'PokerKing', 'Ignition', 'YaPoker',
      'BetOnline', 'TigerGaming'
    )
  );
