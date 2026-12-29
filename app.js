(() => {
  'use strict';

  /* ======================================================================
     Константы и утилиты
     ====================================================================== */

  const STORAGE_KEY = 'mafia-tables-v1';
  const THEME_KEY = 'mafia-tables-theme';

  const ROLES = {
    civilian: { label: 'Мирный', nom: 'Лучший мирный', cls: 'civilian' },
    mafia: { label: 'Мафия', nom: 'Лучший мафиози', cls: 'mafia' },
    sheriff: { label: 'Шериф', nom: 'Лучший шериф', cls: 'sheriff' },
    don: { label: 'Дон', nom: 'Лучший дон', cls: 'don' }
  };
  const ROLE_ORDER = ['civilian', 'mafia', 'sheriff', 'don'];

  const WINNERS = {
    mafia: { label: 'Победа мафии', badge: 'mafia' },
    town: { label: 'Победа мирных', badge: 'town' },
    draw: { label: 'Ничья', badge: 'draw' }
  };
  const WINNING_ROLES = {
    mafia: ['mafia', 'don'],
    town: ['civilian', 'sheriff'],
    draw: []
  };

  const EXAMPLE_GAME_TEXT = `Статистика игры (ID 684224)
Победа мафии
Судья: Судья 1
№
1
2
3
4
5
6
7
8
9
10
Ник
Игрок 1
Игрок 2
Игрок 3
Игрок 4
Игрок 5
Игрок 6
Игрок 7
Игрок 8
Игрок 9
Игрок 10
Роль
Шериф
Мирный
Мирный
Мирный
Мирный
Мафия
Мирный
Мафия
Мирный
Дон
Итог
0
-0.10
0
-0.30
-0.10
1.30
-0.10
1.50
0.10
1.40`;

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function round2(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 0;
    const result = Math.round((n + (n >= 0 ? 1 : -1) * Number.EPSILON) * 100) / 100;
    return Object.is(result, -0) ? 0 : result;
  }

  function normNick(value) {
    if (value == null || value === '') return '';
    const cleaned = String(value).replace(/\s+/g, ' ').trim();
    if (!cleaned) return '';
    // Remove punctuation/symbols, collapse spaces, lower case
    const re = /[!"#$%&'()*+,./:;<=>?@\[\\\]^_`{|}~]/g;
    let cleaned2 = cleaned.replace(re, '').replace(/\s+/g, ' ').trim().toLowerCase();
    return cleaned2;
  }

  function sortNickKey(value) {
    if (value == null || value === '') return '';
    const cleaned = String(value).replace(/\s+/g, ' ').trim();
    if (!cleaned) return '';
    const re = /[!"#$%&'()*+,./:;<=>?@\[\\\]^_`{|}~]/g;
    return cleaned.replace(re, '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function escapeHtml(unsafe) {
    if (unsafe == null) return '';
    return unsafe
      .toString()
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtNum(value, { plus = true } = {}) {
    const v = round2(value);
    if (v > 0) return plus ? `+${v.toFixed(2).replace('.', ',')}` : v.toFixed(2).replace('.', ',');
    if (v < 0) return `−${(-v).toFixed(2).replace('.', ',')}`;
    return '0,00';
  }

  function scoreClass(value) {
    const v = round2(value);
    if (v > 0) return 'pos';
    if (v < 0) return 'neg';
    return 'zero';
  }

  function plural(n, forms) {
    const mod10 = Math.abs(n) % 10, mod100 = Math.abs(n) % 100;
    return forms[mod10 === 1 && mod100 !== 11 ? 0 : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? 1 : 2];
  }

  function formatDate(iso) {
    try {
      return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso));
    } catch (_) { return ''; }
  }

  function formatDateTime(iso) {
    try {
      return new Intl.DateTimeFormat('ru-RU', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit'
      }).format(new Date(iso));
    } catch (_) { return ''; }
  }

  /* ======================================================================
     Роли и индикаторы
     ====================================================================== */

  function formatTime(iso) {
    try {
      return new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
    } catch (_) { return ''; }
  }

  function toNumber(value, fallback = 0) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
    const n = Number(String(value ?? '').replace(',', '.').trim());
    return Number.isFinite(n) ? n : fallback;
  }

  /* ======================================================================
     Ячейка игрока
     ====================================================================== */

  function playerCell(nick, extraClass = '', role = '') {
    const title = nick ? ` title="${escapeHtml(nick)}"` : '';
    return `<div class="player-cell"><span class="player-name ${extraClass}"${title}>${escapeHtml(nick || 'Без ника')}</span></div>`;
  }

  function searchIndex(nick) {
    return escapeHtml(String(nick || '').toLocaleLowerCase('ru'));
  }

  /* ======================================================================
     Разбор вставленной статистики игры
     ====================================================================== */

  function canonicalRole(raw) {
    if (!raw) return '';
    const r = String(raw).toLowerCase().replace(/ё/g, 'е').trim();
    if (/дон|^don$/.test(r)) return 'don';
    if (/мирн|civil/.test(r)) return 'civilian';
    if (/мафи|mafia/.test(r)) return 'mafia';
    if (/шериф|sheriff|comis/.test(r)) return 'sheriff';
    return '';
  }

  function canonicalWinner(raw) {
    if (!raw) return '';
    const s = String(raw).toLowerCase().replace(/ё/g, 'е').trim();
    if (WINNERS[s]) return s;
    if (/ничь|нич|draw/.test(s)) return 'draw';
    if (/мафи|mafia|дон/.test(s)) return 'mafia';
    if (/мирн|город|town|civil/.test(s)) return 'town';
    return '';
  }

  function parseScore(raw) {
    if (raw == null || raw === '') return 0;
    const s = String(raw).replace(',', '.').trim();
    const n = Number(s);
    return Number.isFinite(n) ? n : 0;
  }

  function parseGameText(rawText) {
    if (!rawText || typeof rawText !== 'string') return null;
    const lines = rawText.split('\n').map(l => l.trim()).filter(l => l.length > 0);
    if (lines.length < 3) return null;

    // ID игры
    let externalId = '';
    const idLine = lines.find(l => /ID\s+\S+/.test(l));
    if (idLine) {
      const m = idLine.match(/ID\s+(\d+)/i);
      if (m) externalId = m[1].trim();
    }

    // Победитель
    let winner = '';
    const winLine = lines.find(l => /победил|победа|draw|ничья/i.test(l));
    if (winLine) {
      const low = winLine.toLowerCase();
      if (/ничь|draw/.test(low)) winner = 'draw';
      else if (/мафи|mafia|дон/.test(low)) winner = 'mafia';
      else if (/мирн|town/.test(low)) winner = 'town';
    }

    // Судья
    let judge = '';
    const judgeLine = lines.find(l => /судья|ведущий|Judge/i.test(l));
    if (judgeLine) {
      const m = judgeLine.match(/[:：]\s*(.+)$/i);
      if (m) judge = m[1].trim();
    }

    // Игроки: парсим пары "Ник Роль" и "Ник Итог"
    const players = [];
    const seen = new Set();

    // Табличный формат: строки игроков идут после "№", а роли и баллы
    // находятся в отдельных блоках одинаковой длины.
    const roleIndex = lines.findIndex(l => /^Роль$/i.test(l));
    const scoreIndex = lines.findIndex((l, index) => index > roleIndex && /^Итог$/i.test(l));
    let numberedPlayers = lines
      .slice(0, roleIndex > 0 ? roleIndex : lines.length)
      .map(line => line.match(/^\d+\s+(.+)$/))
      .filter(Boolean)
      .map(match => match[1].trim());
    // На сайте номера и ники могут копироваться отдельными колонками.
    const nickIndex = lines.findIndex((line, index) => index < roleIndex && /^Ник$/i.test(line));
    if (nickIndex >= 0) numberedPlayers = lines.slice(nickIndex + 1, roleIndex);
    const roleBlock = roleIndex >= 0 && scoreIndex > roleIndex
      ? lines.slice(roleIndex + 1, scoreIndex)
      : [];
    const scoreBlock = scoreIndex >= 0 ? lines.slice(scoreIndex + 1) : [];
    if (nickIndex >= 0 && (!numberedPlayers.length || roleBlock.length < numberedPlayers.length || scoreBlock.length < numberedPlayers.length)) return null;
    if (numberedPlayers.length && roleBlock.length >= numberedPlayers.length && scoreBlock.length >= numberedPlayers.length) {
      if (numberedPlayers.some((nick, index) => !canonicalRole(roleBlock[index]) || !/^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(scoreBlock[index]))) return null;
      numberedPlayers.forEach((nick, index) => {
        const key = normNick(nick);
        if (!key || seen.has(key)) return;
        seen.add(key);
        players.push({
          nick,
          role: canonicalRole(roleBlock[index]) || 'civilian',
          score: parseScore(scoreBlock[index])
        });
      });
    }

    let i = 0;
    while (!players.length && i < lines.length) {
      const line = lines[i];
      // Пропускаем заголовки
      if (/^(Статистика|Роль|Итог|Судья|ID)$/i.test(line)) {
        i++;
        continue;
      }
      // Если это ник (не число, не пустое)
      if (!/^\d+$/.test(line) && line.length > 0) {
        const nick = line;
        i++;
        if (i < lines.length) {
          const roleLine = lines[i];
          i++;
          if (i < lines.length) {
            const scoreLine = lines[i];
            i++;
            const role = canonicalRole(roleLine);
            const score = parseScore(scoreLine);
            const key = normNick(nick);
            if (key && !seen.has(key)) {
              seen.add(key);
              players.push({ nick, role: role || 'civilian', score });
            }
          }
        }
      } else {
        i++;
      }
    }

    // Если игроков нет, пробуем альтернативный разбор
    if (!players.length) {
      const allLines = lines.filter(l => !/^(Статистика|Роль|Итог|Судья|ID)$/i.test(l) && l.trim().length > 0);
      for (let i = 0; i + 2 < allLines.length; i += 3) {
        const nick = allLines[i].trim();
        const role = allLines[i + 1] ? allLines[i + 1] : '';
        const score = allLines[i + 2] ? parseScore(allLines[i + 2]) : 0;
        if (nick) {
          const key = normNick(nick);
          if (key && !seen.has(key)) {
            seen.add(key);
            players.push({ nick, role: canonicalRole(role) || 'civilian', score });
          }
        }
      }
    }

    // Определение победителя
    if (!winner && players.length > 0) {
      const mafiaCount = players.filter(p => /mafia|don/i.test(p.role || '')).length;
      const townCount = players.filter(p => /civilian|sheriff/i.test(p.role || '')).length;
      if (mafiaCount > townCount) winner = 'mafia';
      else if (townCount > mafiaCount) winner = 'town';
    }

    const game = {
      id: uid('g'),
      externalId,
      winner: winner || 'town',
      judge: judge || '',
      players: [],
      createdAt: new Date().toISOString()
    };

    // Уникальность по нику
    const pSeen = new Set();
    for (const p of players) {
      const key = normNick(p.nick);
      if (!key || pSeen.has(key)) continue;
      pSeen.add(key);
      game.players.push({ nick: p.nick, role: p.role || 'civilian', score: round2(p.score) });
    }

    if (!game.players.length) return null;

    return game;
  }

  /* ======================================================================
     Санитизация данных
     ====================================================================== */

  function sanitizeGame(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const winner = canonicalWinner(raw.winner);
    const players = [];
    const seen = new Set();
    if (Array.isArray(raw.players)) {
      for (const rp of raw.players) {
        if (!rp || typeof rp !== 'object') continue;
        const nick = String(rp.nick ?? rp.name ?? '').replace(/\s+/g, ' ').trim();
        const role = canonicalRole(rp.role ?? rp.rawRole);
        const score = Number.isFinite(Number(rp.score ?? rp.scoreRaw ?? rp.result)) ? round2(rp.score ?? rp.scoreRaw ?? rp.result) : 0;
        const key = normNick(nick);
        if (!nick || !role || seen.has(key)) continue;
        seen.add(key);
        players.push({ nick, role, score });
      }
    }
    if (!winner || !players.length) return null;
    return {
      id: typeof raw.id === 'string' && raw.id ? raw.id : uid('g'),
      externalId: String(raw.externalId ?? '').replace(/\s+/g, ' ').trim().slice(0, 40),
      winner,
      judge: String(raw.judge ?? '').replace(/\s+/g, ' ').trim().slice(0, 80),
      createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : new Date().toISOString(),
      players
    };
  }

  function sanitizeSeries(raw, stats) {
    if (!raw || typeof raw !== 'object') return null;
    const games = [];
    if (Array.isArray(raw.games)) {
      for (const rg of raw.games) {
        const game = sanitizeGame(rg);
        if (game) games.push(game);
        else if (stats) stats.droppedGames += 1;
      }
    }
    const rawDate = raw.dateHeld || raw.date || raw.createdAt;
    return {
      id: typeof raw.id === 'string' && raw.id ? raw.id : uid('s'),
      name: String(raw.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Серия',
      number: Number.isSafeInteger(raw.number) && raw.number > 0 ? raw.number : undefined,
      dateHeld: typeof rawDate === 'string' && rawDate ? rawDate : new Date().toISOString().slice(0, 10),
      multiplier: Number.isFinite(Number(raw.multiplier)) && Number(raw.multiplier) > 0 ? round2(raw.multiplier) : 1,
      games
    };
  }

  function sanitizeTournament(raw, index, stats) {
    if (!raw || typeof raw !== 'object') return null;
    const series = [];
    if (Array.isArray(raw.series)) {
      for (const rs of raw.series) {
        const s = sanitizeSeries(rs, stats);
        if (s) series.push(s);
        else if (stats) stats.droppedSeries += 1;
      }
    }
    const rawName = raw.name ?? raw.tournamentName ?? `Турнир ${index + 1}`;
    return {
      id: typeof raw.id === 'string' && raw.id ? raw.id : uid('t'),
      name: String(rawName).replace(/\s+/g, ' ').trim().slice(0, 90) || 'Турнир',
      description: typeof raw.description === 'string' && raw.description ? raw.description.slice(0, 180) : '',
      hasCompensation: raw.hasCompensation === true,
      createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : new Date().toISOString(),
      adjustments: sanitizeAdjustments(raw.adjustments),
      series
    };
  }

  function sanitizeAdjustments(raw) {
    if (!raw || typeof raw !== 'object') return {};
    const result = {};
    for (const [key, value] of Object.entries(raw)) {
      const nick = String(key).trim();
      if (!nick) continue;
      const item = value && typeof value === 'object' ? value : {};
      result[normNick(nick)] = {
        nick,
        compensation: Number.isFinite(Number(item.compensation)) ? Math.max(0, round2(item.compensation)) : 0,
        penalty: Number.isFinite(Number(item.penalty)) ? Math.max(0, round2(item.penalty)) : 0
      };
    }
    return result;
  }

  function sanitizeTournamentList(rawList) {
    if (rawList && !Array.isArray(rawList) && Array.isArray(rawList.tournaments)) rawList = rawList.tournaments;
    const stats = { droppedGames: 0, droppedSeries: 0, droppedTournaments: 0 };
    let result = { tournaments: [], stats };
    if (Array.isArray(rawList)) {
      for (const [i, rt] of rawList.entries()) {
        const t = sanitizeTournament(rt, i, stats);
        if (t) result.tournaments.push(t);
        else if (stats) stats.droppedTournaments = (stats.droppedTournaments || 0) + 1;
      }
    } else {
      const t = sanitizeTournament(rawList, 0, stats);
      if (t) result.tournaments.push(t);
      else if (stats) stats.droppedTournaments = (stats.droppedTournaments || 0) + 1;
    }
    result.stats = stats;
    return result;
  }

  /* ======================================================================
     Расчетные функции
     ====================================================================== */

  function tournamentSummary(t) {
    let totalGames = 0, totalPlayers = new Set(), wins = 0;
    for (const s of t.series) {
      totalGames += s.games.length;
      for (const g of s.games) {
        for (const p of g.players) {
          totalPlayers.add(normNick(p.nick));
        }
      }
    }
    return { totalGames, totalPlayers: totalPlayers.size, wins };
  }

  function selectedSeries(t, id) {
    if (!id) return t.series[0] || { id: '', name: '', games: [] };
    return t.series.find(s => s.id === id) || t.series[0] || { id: '', name: '', games: [] };
  }

  function nextSeriesNumber(tournament) {
    return tournament.series.reduce((max, series, index) => {
      const nameNumber = /^Серия\s+(\d+)$/i.exec(series.name || '');
      const storedNumber = Number.isSafeInteger(series.number) && series.number > 0 ? series.number : 0;
      const parsedNumber = nameNumber ? Number(nameNumber[1]) : 0;
      return Math.max(max, index + 1, storedNumber, Number.isSafeInteger(parsedNumber) ? parsedNumber : 0);
    }, 0) + 1;
  }

  function standingsFor(tournament, seriesId) {
    const allSeries = !seriesId;
    const series = allSeries
      ? { id: '', name: 'Все серии', dateHeld: '', games: tournament.series.flatMap(s => (s.games || []).map(g => ({ ...g, seriesId: s.id }))) }
      : { ...selectedSeries(tournament, seriesId), games: selectedSeries(tournament, seriesId).games.map(g => ({ ...g, seriesId })) };
    const playerMap = new Map();

    for (const g of series.games) {
      for (const p of g.players) {
        const nick = normNick(p.nick);
        if (!nick) continue;
        const sourceSeries = tournament.series.find(s => s.id === g.seriesId);
        const multiplier = Number(sourceSeries?.multiplier) > 0 ? Number(sourceSeries.multiplier) : 1;
        const winningRoles = WINNING_ROLES[g.winner] || [];
        const won = winningRoles.includes(p.role || '');
        const weightedScore = round2(p.score * multiplier);
        const key = normNick(p.nick);
        const existing = playerMap.get(key);
        if (existing) {
          existing.games += 1;
          const delta = round2(won ? weightedScore - multiplier : weightedScore);
          if (delta > 0) existing.plus = round2(existing.plus + delta);
          else if (delta < 0) existing.minus = round2(existing.minus + delta);
          existing.total = Number((existing.total + weightedScore).toFixed(2));
          existing.avg = Number((existing.total / existing.games).toFixed(2));
          if (won) existing.wins += 1;
          existing.seriesIds.add(g.seriesId || '');
        } else {
          playerMap.set(key, {
            nick: p.nick,
            key,
            role: p.role || 'civilian',
            games: 1,
            total: weightedScore,
            avg: weightedScore,
            wins: won ? 1 : 0,
            plus: 0,
            minus: 0
          });
          playerMap.get(key).seriesIds = new Set([g.seriesId || '']);
           const delta = round2((WINNING_ROLES[g.winner] || []).includes(p.role || '') ? weightedScore - multiplier : weightedScore);
          if (delta > 0) playerMap.get(key).plus = round2(delta);
          else if (delta < 0) playerMap.get(key).minus = round2(delta);
        }
      }
    }

    const rows = [];
    for (const [, p] of playerMap) {
      const adjustment = allSeries ? (tournament.adjustments?.[p.key] || {}) : {};
       p.compensation = tournament.hasCompensation === true ? Math.max(0, Number(adjustment.compensation) || 0) : 0;
       p.penalty = Math.max(0, Number(adjustment.penalty) || 0);
      p.total = round2(p.total + p.compensation - p.penalty);
      rows.push({
        nick: p.nick,
        key: p.key,
        role: p.role,
        games: p.games,
        wins: p.wins,
        avg: p.avg,
        total: p.total,
        plus: p.plus,
        minus: p.minus,
        compensation: p.compensation,
        penalty: p.penalty,
        seriesCount: p.seriesIds.size
      });
    }

    // Сортировка: сумма итогов ↓, победы ↓, средний итог ↓, игры ↑, ник по алфавиту
    const keyComparator = (a, b) => {
      if (b.total !== a.total) return b.total - a.total;
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.avg !== a.avg) return b.avg - a.avg;
      if (b.games !== a.games) return a.games - b.games;
      return sortNickKey(a.nick).localeCompare(sortNickKey(b.nick), 'ru');
    };

    rows.sort(keyComparator);
    rows.forEach((row, i) => row.place = i + 1);

    return {
      rows,
      series,
      gamesCount: series.games.length,
      playersCount: playerMap.size
    };
  }

  function nominationsFor(tournament, seriesId, nomScope) {
    const series = nomScope === 'all'
      ? { id: '', name: 'Все серии', games: tournament.series.flatMap(s => s.games || []) }
      : selectedSeries(tournament, seriesId);
    const players = [];

    for (const g of series.games) {
      for (const p of g.players) {
        const nick = normNick(p.nick);
        if (!nick) continue;
        const won = g.winner && WINNING_ROLES[g.winner] && WINNING_ROLES[g.winner].includes(p.role);
        const owner = tournament.series.find(s => s.games.includes(g));
        const multiplier = owner?.multiplier || 1;
        players.push({ nick: p.nick, role: p.role, won, score: round2((p.score - (won ? 1 : 0)) * multiplier) });
      }
    }

    // Расчет номинаций per role
    const playerData = {};
    for (const p of players) {
      const playerKey = `${p.role}:${normNick(p.nick)}`;
      if (!playerData[playerKey]) playerData[playerKey] = { role: p.role, nick: p.nick, total: 0, wins: 0, games: 0 };
      playerData[playerKey].total = round2(playerData[playerKey].total + p.score);
      playerData[playerKey].wins += p.won ? 1 : 0;
      playerData[playerKey].games += 1;
    }

     const nominations = [];
    for (const role of ROLE_ORDER) {
      const candidates = Object.values(playerData)
        .filter(player => player.role === role)
        .sort((a, b) => b.total - a.total || b.wins - a.wins || a.nick.localeCompare(b.nick, 'ru'));
      candidates.forEach((candidate, index) => nominations.push({
        role, rank: index + 1,
        nom: ROLES[role]?.nom || 'Лучшая игра',
        plus: 0, minus: 0,
        balance: round2(candidate.total), nick: candidate.nick, wins: candidate.wins,
        games: candidate.games
      }));
    }

    // Сортировка: баланс ↓, плюс ↓, победы ↓, игры ↑, ник по алфавиту
    nominations.sort((a, b) => {
      if (b.balance !== a.balance) return b.balance - a.balance;
      if (b.wins !== a.wins) return b.wins - a.wins;
      return sortNickKey(a.nick).localeCompare(sortNickKey(b.nick), 'ru');
    });

    return { nominations, series };
  }

  /* ======================================================================
     Генерация HTML
     ====================================================================== */

  function icon(name, cls = '') {
    const paths = {
      plus: '<path d="M12 5v14M5 12h14"/>',
      minus: '<path d="M5 12h14"/>',
      edit: '<path d="M4 20h4L20 8l-4-4L4 16v4ZM13.5 6.5l4 4"/>',
      trash: '<path d="M4 7h16M10 4h4M6 7l1 13h10l1-13M10 11v5m4-5v5"/>',
      image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m4 18 5-5 4 4 3-3 4 4"/>',
      chevronDown: '<path d="m6 9 6 6 6-6"/>',
      chevronUp: '<path d="m6 15 6-6 6 6"/>',
      clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
      sparkles: '<path d="m12 3 1.8 4.9L18.7 9.7l-4.9 1.8L12 16.4l-1.8-4.9L5.3 9.7l4.9-1.8L12 3ZM19 15l.9 2.3 2.3.9-2.3.9L19 21.4l-.9-2.3-2.3-.9 2.3-.9L19 15ZM5 3l.7 1.8 1.8.7-1.8.7L5 8l-.7-1.8-1.8-.7 1.8-.7L5 3Z"/>',
      layers: '<path d="m12 3 9 5-9 5-9-5 9-5ZM3 12.5l9 5 9-5M3 17l9 5 9-5"/>',
      cards: '<rect x="4" y="5" width="12" height="15" rx="2"/><path d="M8 5V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-1"/>',
      trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0V4ZM12 13v5m-4 2h8M4 5h4m8 0h4M4 5v2a4 4 0 0 0 4 4m12-6v2a4 4 0 0 1-4 4"/>',
      copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
      download: '<path d="M12 4v11m0 0 4-4m-4 4-4-4M5 20h14"/>',
      upload: '<path d="M12 16V5m0 0 4 4m-4-4-4 4M5 20h14"/>',
      save: '<path d="M5 4h11l3 3v13H5V4Zm3 0v5h8V4M8 20v-6h8v6"/>',
      sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
      moon: '<path d="M20.2 14.2A8.5 8.5 0 1 1 9.8 3.8a8.5 8.5 0 0 0 10.4 10.4Z"/>',
      info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8.5v.2"/>',
      check: '<path d="m5 12.5 4.5 4.5L19 6.5"/>',
      more: '<circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
      arrowUp: '<path d="M12 19V5m0 0-6 6m6-6 6 6"/>',
      arrowDown: '<path d="M12 5v14m0 0-6-6m6 6 6-6"/>',
      search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
      close: '<path d="M6 6l12 12M18 6 6 18"/>',
      alert: '<path d="M12 4 3 20h18L12 4Zm0 6v5m0 3v.2"/>'
    };
    return `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${paths[name] || ''}</svg>`;
  }

  /* Состояние приложения */
  let state = {
    tournaments: [],
    activeTournamentId: null,
    lastSavedAt: null,
    dirty: false,
    ui: defaultUi()
  };

  function defaultUi() {
    return {
      theme: 'dark',
      tab: 'series',
      selectedSeries: {},
      search: '',
      nomScope: 'all',
      nomSeries: {},
      nomExpanded: {},
      showWelcome: true,
      renamingTournamentId: null,
      importMode: 'add',
      exportTheme: 'dark'
    };
  }

  function activeTournament() {
    return state.tournaments.find(t => t.id === state.activeTournamentId) || state.tournaments[0] || null;
  }

  /* Хранение состояния */
  function applyTheme(theme, { persist = false } = {}) {
    const value = theme === 'light' ? 'light' : 'dark';
    state.ui.theme = value;
    document.documentElement.dataset.theme = value;
    if (persist) {
      try { localStorage.setItem(THEME_KEY, value); } catch (_) {}
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', value === 'light' ? '#f3ede3' : '#0c0a0f');
    const next = value === 'light' ? 'тёмную' : 'светлую';
    document.querySelectorAll('[data-action="toggle-theme"]').forEach(btn => {
      btn.setAttribute('aria-label', `Переключить на ${next} тему`);
      btn.title = `Переключить на ${next} тему`;
      btn.setAttribute('aria-pressed', value === 'light' ? 'true' : 'false');
    });
  }

  function updateSaveIndicator() {
    const el = document.querySelector('#saveIndicator');
    if (!el) return;
    if (state.lastSavedAt) {
      el.textContent = `Сохранено в ${formatTime(state.lastSavedAt)}`;
      el.title = `Данные сохранены в браузере: ${formatDateTime(state.lastSavedAt)}`;
    } else {
      el.textContent = 'Автосохранение';
      el.title = 'Данные сохраняются в браузере автоматически';
    }
  }

  function loadFromStorage() {
    const savedTheme = (() => {
      try { return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'; } catch (_) { return 'dark'; }
    })();
    state.ui = { ...defaultUi(), theme: savedTheme };
    let hasSavedUi = false;
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      if (data) {
        const parsed = JSON.parse(data);
        if (parsed && Array.isArray(parsed.tournaments)) {
          state.tournaments = parsed.tournaments;
          state.activeTournamentId = parsed.activeTournamentId || null;
          state.lastSavedAt = typeof parsed.savedAt === 'string' ? parsed.savedAt : null;
        }
        if (parsed && parsed.ui) {
          hasSavedUi = true;
          state.ui = { ...defaultUi(), ...parsed.ui, theme: savedTheme, renamingTournamentId: null };
        }
      }
    } catch (e) {
      console.warn('Storage load error', e);
    }
    // Приветствие показываем только при пустом хранилище (или для демо-турнира,
    // автоматически созданного прежней версией приложения без сохранённого ui).
    const onlyLegacyDemo = !hasSavedUi && state.tournaments.length > 0 && state.tournaments.every(t => t.id === 't_demo');
    state.ui.showWelcome = !state.tournaments.length || onlyLegacyDemo;
    if (!state.tournaments.length) state.activeTournamentId = null;
    else if (!state.tournaments.some(t => t.id === state.activeTournamentId)) state.activeTournamentId = state.tournaments[0].id;
    document.documentElement.dataset.theme = state.ui.theme;
  }

  function saveState() {
    try {
      state.lastSavedAt = new Date().toISOString();
      const data = JSON.stringify({
        app: 'mafia-tables',
        version: 1,
        tournaments: state.tournaments,
        activeTournamentId: state.activeTournamentId,
        ui: state.ui,
        savedAt: state.lastSavedAt
      });
      localStorage.setItem(STORAGE_KEY, data);
      state.dirty = false;
      updateSaveIndicator();
      document.dispatchEvent(new Event('state:saved'));
    } catch (e) {
      console.warn('Storage save error', e);
    }
  }

  function onStorageSync(event) {
    if (event.key !== STORAGE_KEY || !event.newValue) return;
    if (document.querySelector('#modal')?.open) return;
    try {
      const other = JSON.parse(event.newValue);
      if (!other || !Array.isArray(other.tournaments)) return;
      const theme = state.ui.theme;
      state.tournaments = other.tournaments;
      state.activeTournamentId = other.activeTournamentId || other.tournaments[0]?.id || null;
      if (other.ui) state.ui = { ...defaultUi(), ...other.ui, theme };
      state.lastSavedAt = typeof other.savedAt === 'string' ? other.savedAt : new Date().toISOString();
      if (!state.tournaments.length) state.ui.showWelcome = true;
      updateSaveIndicator();
      renderApp();
    } catch (_) {}
  }

  function onModalEdit(event) {
    const modal = document.querySelector('#modal');
    if (modal?.open && modal.contains(event.target) && event.target.matches('input, textarea, select')) state.dirty = true;
  }

  function closeOpenMenus(except) {
    document.querySelectorAll('details.nom-dropdown[open], details.action-menu[open]').forEach(details => {
      if (details !== except) details.open = false;
    });
  }

  /* ======================================================================
     Инициализация и рендер
     ====================================================================== */

  function init() {
    loadFromStorage();
    state.dirty = false;
    window.addEventListener('beforeunload', event => {
      if (!state.dirty) return;
      event.preventDefault();
      event.returnValue = '';
    });
    document.addEventListener('input', onModalEdit, true);
    document.addEventListener('change', onModalEdit, true);
    window.addEventListener('storage', onStorageSync);

    // Единый обработчик переключения темы (кнопка в верхней панели).
    document.querySelectorAll('[data-action="toggle-theme"]').forEach(btn => btn.addEventListener('click', () => {
      applyTheme(state.ui.theme === 'light' ? 'dark' : 'light', { persist: true });
    }));
    document.querySelectorAll('[data-action="export-json"]').forEach(btn => btn.addEventListener('click', exportBackup));
    document.querySelectorAll('[data-action="import-json"], [data-action="open-import"]').forEach(btn => btn.addEventListener('click', openImportModal));
    document.querySelectorAll('[data-action="brand"]').forEach(link => link.addEventListener('click', event => {
      event.preventDefault();
      state.ui.showWelcome = true;
      state.ui.renamingTournamentId = null;
      renderApp();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }));
    // Закрытие выпадающих меню по клику вне и по Esc.
    document.addEventListener('click', event => {
      const summary = event.target.closest('summary');
      document.querySelectorAll('details.nom-dropdown[open], details.action-menu[open]').forEach(details => {
        if (summary && details.contains(summary)) return;
        details.open = false;
      });
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') closeOpenMenus(null);
    });

    applyTheme(state.ui.theme);
    updateSaveIndicator();
    renderApp();
  }

  function loadDemoTournament() {
    const demoText = `Статистика игры (ID 637525)
Победа мафии
Судья: Судья 1
№
1
2
3
4
5
6
7
8
9
10
Ник
Игрок 1
Игрок 2
Игрок 3
Игрок 4
Игрок 5
Игрок 6
Игрок 7
Игрок 8
Игрок 9
Игрок 10
Роль
Мафия
Мафия
Дон
Шериф
Мирный
Мирный
Мирный
Мирный
Мирный
Мирный
Итог
0
0.40
-0.30
1.50
-0.30
0
0.10
1.50
1.70
-0.30`;

    const game = parseGameText(demoText);
    if (game) {
      const tournament = {
        id: 't_demo',
        name: 'Демо-турнир',
        description: 'Пример турнира для ознакомления',
        createdAt: new Date().toISOString(),
        series: [{
          id: 's_demo',
          name: 'Серия 1',
          number: 1,
          dateHeld: new Date().toISOString().slice(0, 10),
          multiplier: 1,
          games: [game]
        }]
      };
      const existingIndex = state.tournaments.findIndex(item => item.id === tournament.id);
      if (existingIndex < 0) state.tournaments.push(tournament);
      else state.tournaments[existingIndex] = tournament;
      state.activeTournamentId = 't_demo';
      state.ui.showWelcome = false;
      state.ui.tab = 'series';
      saveState();
    }
  }

  function renderApp() {
    state.ui.nomExpanded ||= {};
    const t = activeTournament();
    if (!t || state.ui.showWelcome) {
      const app = document.querySelector('#app');
      if (app) app.innerHTML = renderHome();
      bindHomeEvents();
      return;
    }

    renderMain(t);
  }

  function bindPlayerSearch() {
    const input = document.querySelector('[data-player-search]');
    if (!input) return;
    const clear = document.querySelector('[data-action="clear-search"]');
    const clearSearch = () => {
      input.value = '';
      state.ui.search = '';
      if (clear) clear.hidden = true;
      applyPlayerSearch(true);
      input.focus();
    };
    input.addEventListener('input', () => {
      state.ui.search = input.value;
      if (clear) clear.hidden = !input.value;
      applyPlayerSearch(false);
    });
    input.addEventListener('keydown', event => {
      if (event.key === 'Escape' && input.value) {
        event.preventDefault();
        event.stopPropagation();
        clearSearch();
      }
    });
    if (clear) clear.addEventListener('click', clearSearch);
    applyPlayerSearch(false);
  }

  function applyPlayerSearch(resetOpened) {
    const query = String(state.ui.search || '').trim().toLocaleLowerCase('ru');
    const status = document.querySelector('[data-search-status]');
    const rows = Array.from(document.querySelectorAll('.searchable-player-row'));
    const matching = [];

    rows.forEach(row => {
      const match = !query || (row.dataset.playerSearchText || '').includes(query);
      row.hidden = !match;
      if (match && query) matching.push(row);
    });

    // Раскрываем серии и игры, в которых есть совпадения; при очистке поиска
    // закрываем только те, что были раскрыты самим поиском.
    document.querySelectorAll('details.series-card, details.game-card').forEach(details => {
      if (query) {
        const hasMatch = matching.some(row => details.contains(row));
        if (hasMatch && !details.open) {
          details.open = true;
          details.dataset.searchOpened = '1';
        }
      } else if (resetOpened && details.dataset.searchOpened) {
        if (details.open) details.open = false;
        delete details.dataset.searchOpened;
      }
    });

    document.querySelectorAll('.searchable-player-table').forEach(table => {
      const empty = table.querySelector('.player-search-empty');
      if (!empty) return;
      const hasVisible = Array.from(table.querySelectorAll('.searchable-player-row')).some(row => !row.hidden);
      empty.hidden = !query || hasVisible;
    });

    if (status) {
      if (!query) {
        status.textContent = '';
        status.hidden = true;
        status.classList.remove('is-empty');
      } else {
        status.hidden = false;
        status.textContent = matching.length ? `Найдено: ${matching.length}` : 'Ничего не найдено';
        status.classList.toggle('is-empty', !matching.length);
      }
    }
  }

  function closeModal(modal) {
    if (modal?.open) modal.close();
    if (modal) modal.innerHTML = '';
    document.body.style.overflow = '';
    if (!modal || modal.id === 'modal') state.dirty = false;
  }

  function showToast(message, options = {}) {
    const container = document.querySelector('#toasts');
    if (!container) return null;
    const { type = 'info', actionLabel = '', onAction = null, duration = 3200 } = options;
    const toast = document.createElement('div');
    toast.className = `toast toast--${type}${actionLabel ? ' toast--undo' : ''}`;
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
    const toastIcon = document.createElement('span');
    toastIcon.className = 'toast__icon';
    toastIcon.innerHTML = icon(type === 'success' ? 'check' : type === 'error' ? 'alert' : 'info');
    const text = document.createElement('span');
    text.className = 'toast__text';
    text.textContent = message;
    toast.append(toastIcon, text);
    let timer = null;
    const dismiss = () => {
      clearTimeout(timer);
      toast.classList.add('is-leaving');
      setTimeout(() => toast.remove(), 220);
    };
    if (actionLabel && onAction) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'toast__action';
      button.textContent = actionLabel;
      button.addEventListener('click', () => { clearTimeout(timer); toast.remove(); onAction(); });
      toast.appendChild(button);
    }
    container.querySelectorAll('.toast--undo').forEach(old => old.remove());
    container.appendChild(toast);
    while (container.children.length > 4) container.firstElementChild.remove();
    timer = setTimeout(dismiss, duration);
    return toast;
  }

  function askConfirm({ title, message, confirmLabel = 'Удалить', cancelLabel = 'Отмена', tone = 'danger', iconName = '' }) {
    const dialog = document.querySelector('#confirm');
    if (!dialog) return Promise.resolve(window.confirm(String(message).replace(/<[^>]+>/g, '')));
    return new Promise(resolve => {
      let settled = false;
      const finish = value => {
        if (settled) return;
        settled = true;
        dialog.onclick = null;
        dialog.oncancel = null;
        if (dialog.open) dialog.close();
        dialog.innerHTML = '';
        resolve(value);
      };
      const gold = tone === 'gold';
      dialog.innerHTML = `<div class="modal-card">
        <div class="confirm-body">
          <div class="confirm-ico ${gold ? 'confirm-ico--gold' : ''}">${icon(iconName || (gold ? 'info' : 'trash'))}</div>
          <h2 id="confirmTitle">${escapeHtml(title)}</h2>
          <p>${message}</p>
        </div>
        <footer class="modal__foot"><div class="modal__foot-actions">
          <button class="btn btn--secondary" type="button" data-confirm="cancel">${escapeHtml(cancelLabel)}</button>
          <button class="btn ${gold ? 'btn--primary' : 'btn--danger-solid'}" type="button" data-confirm="ok">${escapeHtml(confirmLabel)}</button>
        </div></footer>
      </div>`;
      dialog.querySelector('[data-confirm="cancel"]').addEventListener('click', () => finish(false));
      dialog.querySelector('[data-confirm="ok"]').addEventListener('click', () => finish(true));
      dialog.oncancel = event => { event.preventDefault(); finish(false); };
      dialog.onclick = event => { if (event.target === dialog) finish(false); };
      dialog.showModal();
    });
  }

  function showFormModal(title, body, onSave, { saveLabel = 'Сохранить', size = 'modal--sm' } = {}) {
    const modal = document.querySelector('#modal');
    if (!modal) return;
    modal.onclick = null;
    modal.className = `modal ${size}`;
    modal.innerHTML = `<div class="modal-card"><header class="modal__head"><div class="modal__head-text"><h2 id="modalTitle">${escapeHtml(title)}</h2></div><button class="icon-btn modal__close" type="button" data-action="close-modal" aria-label="Закрыть">${icon('close')}</button></header><section class="modal__body">${body}</section><footer class="modal__foot"><div class="modal__foot-actions"><button class="btn btn--secondary" type="button" data-action="close-modal">Отмена</button><button class="btn btn--primary" type="button" data-action="save-form">${escapeHtml(saveLabel)}</button></div></footer></div>`;
    document.body.style.overflow = 'hidden';
    modal.showModal();
    modal.querySelectorAll('[data-action="close-modal"]').forEach(button => button.addEventListener('click', () => closeModal(modal)));
    modal.querySelector('[data-action="save-form"]').addEventListener('click', () => onSave(modal, () => closeModal(modal)));
    modal.querySelector('.modal-card')?.addEventListener('keydown', event => {
      if (event.key === 'Enter' && event.target.matches('input')) {
        event.preventDefault();
        modal.querySelector('[data-action="save-form"]')?.click();
      }
    });
    modal.oncancel = event => { event.preventDefault(); closeModal(modal); };
    modal.onclick = event => { if (event.target === modal) closeModal(modal); };
  }

  function openTournamentModal(tournament) {
    showFormModal('Изменить турнир', `<label class="field"><span>Название</span><input name="name" value="${escapeHtml(tournament.name)}" maxlength="90"></label><label class="field"><span>Описание</span><textarea name="description" maxlength="180" rows="3">${escapeHtml(tournament.description || '')}</textarea></label><label class="compensation-option"><input class="compensation-option__input" type="checkbox" name="hasCompensation" ${tournament.hasCompensation ? 'checked' : ''}><span class="compensation-option__switch" aria-hidden="true"></span><span class="compensation-option__copy"><strong>Компенсации</strong><small>Добавить столбец компенсаций в итоговую таблицу</small></span><span class="compensation-option__state" data-compensation-state>${tournament.hasCompensation ? 'Включены' : 'Выключены'}</span></label>`, (modal, done) => {
      const name = modal.querySelector('[name="name"]').value.replace(/\s+/g, ' ').trim();
      if (!name) return showToast('Введите название турнира', { type: 'error' });
      tournament.name = name.slice(0, 90);
      tournament.description = modal.querySelector('[name="description"]').value.trim().slice(0, 180);
      tournament.hasCompensation = modal.querySelector('[name="hasCompensation"]').checked;
      if (!tournament.hasCompensation) {
        Object.values(tournament.adjustments || {}).forEach(adjustment => { adjustment.compensation = 0; });
      }
      saveState(); renderApp(); done();
    });
    const checkbox = document.querySelector('#modal [name="hasCompensation"]');
    const stateLabel = document.querySelector('#modal [data-compensation-state]');
    checkbox?.addEventListener('change', () => {
      if (stateLabel) stateLabel.textContent = checkbox.checked ? 'Включены' : 'Выключены';
    });
  }

  function openSeriesModal(tournament, series) {
    showFormModal('Изменить серию', `<label class="field"><span>Название</span><input name="name" value="${escapeHtml(series.name)}" maxlength="80"></label><div class="form-grid-2"><label class="field"><span>Дата</span><input type="date" name="dateHeld" value="${escapeHtml(series.dateHeld || '')}"></label><label class="field"><span>Коэффициент</span><input type="number" min="0.01" step="0.01" name="multiplier" value="${series.multiplier || 1}"></label></div><p class="field__hint" style="margin-top:10px">Коэффициент умножает все итоги игроков в этой серии: например, ×1,25.</p>`, (modal, done) => {
      const name = modal.querySelector('[name="name"]').value.replace(/\s+/g, ' ').trim();
      const multiplier = toNumber(modal.querySelector('[name="multiplier"]').value, 0);
      if (!name) return showToast('Введите название серии', { type: 'error' });
      if (!Number.isFinite(multiplier) || multiplier <= 0) return showToast('Коэффициент должен быть больше нуля', { type: 'error' });
      series.name = name.slice(0, 80);
      series.dateHeld = modal.querySelector('[name="dateHeld"]').value;
      series.multiplier = round2(multiplier);
      saveState(); renderApp(); done();
    });
  }

  function openGameEditModal(tournament, series, game) {
    const rows = game.players.map((player, index) => `<div class="edit-player-row"><input name="nick-${index}" value="${escapeHtml(player.nick)}" maxlength="60" aria-label="Ник игрока ${index + 1}"><select name="role-${index}" aria-label="Роль игрока ${index + 1}">${ROLE_ORDER.map(role => `<option value="${role}" ${player.role === role ? 'selected' : ''}>${ROLES[role].label}</option>`).join('')}</select><input type="number" step="0.01" name="score-${index}" value="${player.score}" aria-label="Итог игрока ${index + 1}"></div>`).join('');
    showFormModal('Редактировать игру', `<div class="form-grid-2"><label class="field"><span>ID игры</span><input name="externalId" value="${escapeHtml(game.externalId || '')}" maxlength="40"></label><label class="field"><span>Победитель</span><select name="winner"><option value="town" ${game.winner === 'town' ? 'selected' : ''}>Победа мирных</option><option value="mafia" ${game.winner === 'mafia' ? 'selected' : ''}>Победа мафии</option><option value="draw" ${game.winner === 'draw' ? 'selected' : ''}>Ничья</option></select></label></div><label class="field"><span>Судья</span><input name="judge" value="${escapeHtml(game.judge || '')}" maxlength="80"></label><div class="edit-players">${rows}</div>`, (modal, done) => {
      const seen = new Set();
      const players = [];
      game.players.forEach((player, index) => {
        const nick = (modal.querySelector(`[name="nick-${index}"]`).value.replace(/\s+/g, ' ').trim() || player.nick).slice(0, 60);
        const key = normNick(nick);
        if (!key || seen.has(key)) return;
        seen.add(key);
        players.push({
          nick,
          role: modal.querySelector(`[name="role-${index}"]`).value,
          score: round2(toNumber(modal.querySelector(`[name="score-${index}"]`).value, 0))
        });
      });
      if (!players.length) return showToast('В игре должен остаться хотя бы один игрок', { type: 'error' });
      game.externalId = modal.querySelector('[name="externalId"]').value.replace(/\s+/g, ' ').trim().slice(0, 40);
      game.judge = modal.querySelector('[name="judge"]').value.replace(/\s+/g, ' ').trim().slice(0, 80);
      game.winner = modal.querySelector('[name="winner"]').value;
      game.players = players;
      saveState(); renderApp(); done();
    }, { saveLabel: 'Сохранить игру' });
  }

  function exportBackup() {
    const payload = { app: 'mafia-tables', version: 1, exportedAt: new Date().toISOString(), tournaments: state.tournaments };
    downloadText(JSON.stringify(payload, null, 2), `mafia-tables-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
    showToast('Резервная копия сохранена', { type: 'success' });
  }

  function openImportModal() {
    const modal = document.querySelector('#modal');
    if (!modal) return;
    modal.onclick = null;
    modal.className = 'modal modal--import';
    modal.innerHTML = `<div class="modal-card">
      <header class="modal__head">
        <div class="modal__head-icon">${icon('upload')}</div>
        <div class="modal__head-text"><h2 id="modalTitle">Импорт турниров</h2><p>Выберите файл резервной копии или вставьте JSON ниже.</p></div>
        <button class="icon-btn modal__close" type="button" data-close aria-label="Закрыть">${icon('close')}</button>
      </header>
      <section class="modal__body">
        <label class="dropzone" data-dropzone>
          ${icon('upload')}
          <strong>Выберите JSON-файл</strong>
          <span>или перетащите его сюда · до 50 МБ</span>
          <input type="file" accept="application/json,.json" data-file class="sr-only" tabindex="-1">
        </label>
        <div class="import-divider">или вставьте JSON</div>
        <textarea class="textarea import-textarea" data-json rows="7" spellcheck="false" aria-label="JSON для импорта" placeholder="Вставьте сюда содержимое резервной копии…"></textarea>
        <p class="import-summary" data-preview role="status"></p>
        <div class="field import-mode-field">
          <span>Режим импорта</span>
          <div class="import-modes" role="radiogroup" aria-label="Режим импорта">
            <button class="import-mode is-active" type="button" role="radio" aria-checked="true" data-import-mode="add"><strong>Добавить к текущим</strong><small>Турниры из файла появятся рядом с уже сохранёнными</small></button>
            <button class="import-mode" type="button" role="radio" aria-checked="false" data-import-mode="replace"><strong>Заменить все данные</strong><small>Текущие турниры будут заменены данными из файла</small></button>
          </div>
        </div>
      </section>
      <footer class="modal__foot">
        <span class="modal__foot-info" data-import-info>Файл ещё не выбран</span>
        <div class="modal__foot-actions">
          <button class="btn btn--secondary" type="button" data-close>Отмена</button>
          <button class="btn btn--primary" type="button" data-import-run disabled>Импортировать</button>
        </div>
      </footer>
    </div>`;

    let result = null;
    let mode = 'add';
    const text = modal.querySelector('[data-json]');
    const fileInput = modal.querySelector('[data-file]');
    const dropzone = modal.querySelector('[data-dropzone]');
    const preview = modal.querySelector('[data-preview]');
    const info = modal.querySelector('[data-import-info]');
    const runButton = modal.querySelector('[data-import-run]');

    const setPreview = (message, kind) => {
      preview.textContent = message;
      preview.className = `import-summary is-visible${kind ? ` import-summary--${kind}` : ''}`;
    };

    const validate = () => {
      result = null;
      const raw = text.value.trim();
      if (!raw) {
        setPreview('Выберите файл или вставьте JSON для предпросмотра.', '');
        info.textContent = 'Файл ещё не выбран';
        runButton.disabled = true;
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (!(Array.isArray(parsed) || (parsed && typeof parsed === 'object' && (Array.isArray(parsed.tournaments) || Array.isArray(parsed.series))))) throw new Error('format');
        result = sanitizeTournamentList(parsed);
        if (!result.tournaments.length) throw new Error('empty');
        const s = result.stats;
        const countSeries = result.tournaments.reduce((n, t) => n + t.series.length, 0);
        const countGames = result.tournaments.reduce((n, t) => n + t.series.reduce((m, sr) => m + sr.games.length, 0), 0);
        const countPlayers = result.tournaments.reduce((n, t) => n + t.series.reduce((m, sr) => m + sr.games.reduce((k, g) => k + g.players.length, 0), 0), 0);
        const dropped = s.droppedTournaments + s.droppedSeries + s.droppedGames;
        setPreview(
          `Турниров: ${result.tournaments.length} · серий: ${countSeries} · игр: ${countGames} · игроков: ${countPlayers}` +
          (dropped ? `. Пропущено повреждённых записей: турниров ${s.droppedTournaments}, серий ${s.droppedSeries}, игр ${s.droppedGames}.` : '.'),
          dropped ? 'warn' : 'ok'
        );
        info.textContent = `Готово к импорту: ${result.tournaments.length} ${plural(result.tournaments.length, ['турнир', 'турнира', 'турниров'])}`;
        runButton.disabled = false;
      } catch (_) {
        result = null;
        setPreview('Не удалось распознать турниры в JSON. Проверьте формат файла.', 'error');
        info.textContent = 'Импорт невозможен';
        runButton.disabled = true;
      }
    };

    const readFile = async file => {
      if (!file) return;
      if (file.size > 50 * 1024 * 1024) {
        setPreview('Файл больше 50 МБ — уменьшите его или вставьте JSON вручную.', 'error');
        return;
      }
      try {
        text.value = await file.text();
        validate();
      } catch (_) {
        setPreview('Не удалось прочитать файл.', 'error');
      }
    };

    text.addEventListener('input', validate);
    fileInput.addEventListener('change', event => { readFile(event.target.files[0]); event.target.value = ''; });
    ['dragenter', 'dragover'].forEach(type => dropzone.addEventListener(type, event => { event.preventDefault(); dropzone.classList.add('is-drag'); }));
    ['dragleave', 'drop'].forEach(type => dropzone.addEventListener(type, event => { event.preventDefault(); dropzone.classList.remove('is-drag'); }));
    dropzone.addEventListener('drop', event => readFile(event.dataTransfer?.files?.[0]));

    modal.querySelectorAll('[data-import-mode]').forEach(button => button.addEventListener('click', () => {
      mode = button.dataset.importMode;
      modal.querySelectorAll('[data-import-mode]').forEach(item => {
        const active = item === button;
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-checked', active ? 'true' : 'false');
      });
    }));

    modal.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => closeModal(modal)));
    modal.oncancel = event => { event.preventDefault(); closeModal(modal); };
    modal.onclick = event => { if (event.target === modal) closeModal(modal); };

    runButton.addEventListener('click', async () => {
      if (!result) return;
      const imported = result.tournaments;
      if (mode === 'replace') {
        const ok = await askConfirm({
          title: 'Заменить все данные?',
          message: `Сейчас сохранено турниров: <b>${state.tournaments.length}</b>. Они будут заменены турнирами из файла: <b>${imported.length}</b>. Это действие нельзя отменить.`,
          confirmLabel: 'Заменить',
          tone: 'danger',
          iconName: 'alert'
        });
        if (!ok) return;
      }
      let incoming = imported;
      if (mode === 'add') {
        incoming = imported.map(t => ({
          ...t,
          id: uid('t'),
          series: t.series.map(s => ({ ...s, id: uid('s'), games: s.games.map(g => ({ ...g, id: uid('g'), players: g.players.map(p => ({ ...p })) })) }))
        }));
      }
      state.tournaments = mode === 'replace' ? incoming : [...state.tournaments, ...incoming];
      state.activeTournamentId = incoming[0].id;
      delete state.ui.selectedSeries[incoming[0].id];
      state.ui.showWelcome = false;
      state.ui.tab = 'series';
      saveState();
      closeModal(modal);
      renderApp();
      showToast(`Импортировано турниров: ${incoming.length}`, { type: 'success' });
    });

    modal.showModal();
  }

  function createTournament() {
    const tournament = {
      id: uid('t'),
      name: 'Новый турнир',
      description: '',
      hasCompensation: false,
      createdAt: new Date().toISOString(),
      series: [{
        id: uid('s'),
        name: 'Серия 1',
        number: 1,
        dateHeld: new Date().toISOString().slice(0, 10),
        multiplier: 1,
        games: []
      }]
    };
    state.tournaments.unshift(tournament);
    state.activeTournamentId = tournament.id;
    delete state.ui.selectedSeries[tournament.id];
    state.ui.showWelcome = false;
    state.ui.tab = 'series';
    saveState();
    renderApp();
    showToast('Турнир создан', { type: 'success' });
  }

  function bindHomeEvents() {
    document.querySelectorAll('[data-action="open-tournament"]').forEach(btn => btn.addEventListener('click', () => {
      const id = btn.dataset.tournamentId;
      if (!id || !state.tournaments.some(t => t.id === id)) return;
      state.activeTournamentId = id;
      state.ui.showWelcome = false;
      renderApp();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }));
    document.querySelectorAll('[data-action="new-tournament"]').forEach(btn => btn.addEventListener('click', createTournament));
    document.querySelectorAll('[data-action="open-import"]').forEach(btn => btn.addEventListener('click', openImportModal));
    document.querySelectorAll('[data-action="load-demo"]').forEach(btn => btn.addEventListener('click', () => {
      loadDemoTournament();
      renderApp();
      showToast('Демо-турнир загружен', { type: 'success' });
    }));
  }

  function renderMain(t) {
    const summary = tournamentSummary(t);
    let panel = '';
    if (state.ui.tab === 'series') panel = renderSeriesTab(t);
    else if (state.ui.tab === 'final') panel = renderFinalTab(t, summary);
    else if (state.ui.tab === 'nominations') panel = renderNominationsTab(t, summary);
    else { state.ui.tab = 'series'; panel = renderSeriesTab(t); }

    const app = document.querySelector('#app');
    if (!app) return;
    const tabs = [
      ['series', 'Серии', 'layers'],
      ['final', 'Итоговая таблица', 'trophy'],
      ['nominations', 'Номинации', 'sparkles']
    ];
    const search = state.ui.tab === 'series' ? (state.ui.search || '') : '';

    app.innerHTML = `
      <header class="header">
        <div class="header__left">
          <h1 class="header__title">Мафия · Турнирные таблицы</h1>
          <p class="header__subtitle">Журнал турниров по настольной мафии</p>
        </div>
        <div class="header__right">
          <button class="btn btn--primary" type="button" data-action="new-tournament">${icon('plus')} Новый турнир</button>
          <button class="btn btn--secondary" type="button" data-action="edit-tournament" data-tournament-id="${escapeHtml(t.id)}">${icon('edit')} Изменить</button>
          <details class="action-menu">
            <summary class="btn btn--secondary action-menu__toggle" aria-haspopup="menu" title="Дополнительные действия">${icon('more')} <span>Ещё</span></summary>
            <div class="action-menu__list" role="menu">
              <button class="action-menu__item" type="button" role="menuitem" data-action="export-tournament-csv">${icon('download')} CSV турнира</button>
              <button class="action-menu__item" type="button" role="menuitem" data-action="import-json">${icon('upload')} Импорт из JSON…</button>
              <hr class="action-menu__sep">
              <button class="action-menu__item action-menu__item--danger" type="button" role="menuitem" data-action="delete-tournament" data-tournament-id="${escapeHtml(t.id)}">${icon('trash')} Удалить турнир</button>
            </div>
          </details>
        </div>
      </header>

      <div class="tournament-layout">
        <aside class="series-sidebar" aria-label="Турниры">
          <div class="series-sidebar__head"><span class="eyebrow">Турниры</span><button class="icon-btn icon-btn--sm" type="button" data-action="new-tournament" title="Новый турнир" aria-label="Новый турнир">${icon('plus')}</button></div>
          <div class="tournament-list">
            ${state.tournaments.map(item => {
              const isRenaming = state.ui.renamingTournamentId === item.id;
              const meta = `${item.series.length} ${plural(item.series.length, ['серия', 'серии', 'серий'])}${item.id === t.id && item.description ? ` · ${escapeHtml(item.description)}` : ''}`;
              if (isRenaming) {
                return `<div class="tournament-item is-active">
                  <form class="tournament-rename" data-rename-form="${escapeHtml(item.id)}">
                    <input class="tournament-rename__input" data-rename-input type="text" value="${escapeHtml(item.name)}" maxlength="90" aria-label="Название турнира" autocomplete="off">
                    <button class="icon-btn icon-btn--sm" type="submit" title="Сохранить название" aria-label="Сохранить название">${icon('check')}</button>
                    <button class="icon-btn icon-btn--sm" type="button" data-action="cancel-tournament-rename" title="Отменить" aria-label="Отменить переименование">${icon('close')}</button>
                  </form>
                </div>`;
              }
              return `<div class="tournament-item ${item.id === t.id ? 'is-active' : ''}">
                <button class="tournament-item__main" type="button" data-action="select-tournament" data-tournament-id="${escapeHtml(item.id)}" ${item.id === t.id ? 'aria-current="true"' : ''}>
                  <strong>${escapeHtml(item.name)}</strong>
                  <small>${meta}</small>
                </button>
                <button class="icon-btn icon-btn--sm tournament-item__edit" type="button" data-action="rename-tournament" data-tournament-id="${escapeHtml(item.id)}" title="Переименовать турнир" aria-label="Переименовать турнир: ${escapeHtml(item.name)}">${icon('edit')}</button>
              </div>`;
            }).join('')}
          </div>
        </aside>
        <div class="tournament-content">
          <nav class="tabs" aria-label="Разделы турнира">
            ${tabs.map(([id, label, ico]) => `<button class="tab ${state.ui.tab === id ? 'is-active' : ''}" type="button" data-action="set-tab" data-tab="${id}" ${state.ui.tab === id ? 'aria-current="page"' : ''}>${icon(ico)}<span>${label}</span></button>`).join('')}
          </nav>
          ${panel}
        </div>
      </div>
    `;

    bindEvents(t);
    bindPlayerSearch();
  }

  function renderHome() {
    if (!state.tournaments.length) {
      const artRows = [
        { rank: 1, nick: 'Мафия', role: 'Мафия', score: 1.7 },
        { rank: 2, nick: 'Sheriff', role: 'Шериф', score: 1.5 },
        { rank: 3, nick: 'Дон', role: 'Дон', score: 1.5 },
        { rank: 4, nick: 'Town', role: 'Мирный', score: 0.4 }
      ];

      return `
      <div class="welcome-top-actions">
        <button class="btn btn--secondary btn--sm" type="button" data-action="open-import">${icon('upload')} Импортировать JSON</button>
      </div>
      <section class="welcome" id="welcome">
        <div class="welcome__intro">
          <span class="welcome__kicker">Настольная мафия · учёт партий</span>
          <h1>От первой партии —<br><em>до финала турнира.</em></h1>
          <p class="welcome__lead">Вставляйте статистику игр с сайта, собирайте их в серии и следите, кто вышел в лидеры турнира и номинациях. Всё считается автоматически и остаётся в вашем браузере.</p>
          <div class="welcome__actions">
            <button class="btn btn--primary btn--lg" type="button" data-action="new-tournament">${icon('plus')} Создать первый турнир</button>
            <button class="btn btn--lg" type="button" data-action="load-demo">${icon('sparkles')} Посмотреть на примере</button>
          </div>
        </div>

        <div class="welcome__art" aria-hidden="true">
          <div class="art-glow"></div>
          <div class="art-card">
            <div class="art-card__head">
              <span class="art-card__kicker">Турнир · финал</span>
              <span class="art-chip">Победа мафии</span>
            </div>
            <div class="art-card__title">Итоговая таблица</div>
            <ol class="art-list">
              ${artRows.map((r) => `
              <li class="art-row ${r.rank === 1 ? 'art-row--top' : ''}">
                <span class="art-rank art-rank--${r.rank === 1 ? 'gold' : r.rank === 2 ? 'silver' : r.rank === 3 ? 'bronze' : 'plain'}">${r.rank}</span>
                <span class="art-row__name">${escapeHtml(r.nick)}</span>
                <span class="art-row__role">${r.role}</span>
                <span class="art-row__score pos">${fmtNum(r.score)}</span>
              </li>`).join('')}
            </ol>
            <div class="art-card__foot">
              <span>ID 637525 · 10 игроков</span>
              <span>Серия 1</span>
            </div>
          </div>
          <div class="art-badge art-badge--top">${icon('trophy')} Номинации считаются сами</div>
          <div class="art-badge art-badge--bottom">${icon('image')} Таблицы в PNG и CSV</div>
        </div>
      </section>
      `;
    }

    const cards = state.tournaments.map(t => {
      const summary = tournamentSummary(t);
      const seriesCount = t.series.length;
      const gamesCount = summary.totalGames;
      const playersCount = summary.totalPlayers;
      const date = formatDate(t.createdAt);
      const desc = t.description ? `<p class="tournament-card__desc">${escapeHtml(t.description)}</p>` : '';
      const metaParts = [
        `${seriesCount} ${plural(seriesCount, ['серия', 'серии', 'серий'])}`,
        `${gamesCount} ${plural(gamesCount, ['игра', 'игры', 'игр'])}`,
        `${playersCount} ${plural(playersCount, ['игрок', 'игрока', 'игроков'])}`
      ];
      return `
        <button class="tournament-card" type="button" data-action="open-tournament" data-tournament-id="${escapeHtml(t.id)}">
          <div class="tournament-card__top">
            <span class="tournament-card__eyebrow">Турнир</span>
            <span class="tournament-card__date">${escapeHtml(date)}</span>
          </div>
          <h2 class="tournament-card__name">${escapeHtml(t.name)}</h2>
          ${desc}
          <div class="tournament-card__meta">
            <span class="tournament-card__meta-item">${icon('layers')}<span>${metaParts[0]}</span></span>
            <span class="tournament-card__meta-item">${icon('cards')}<span>${metaParts[1]}</span></span>
            <span class="tournament-card__meta-item">${icon('trophy')}<span>${metaParts[2]}</span></span>
          </div>
          <span class="tournament-card__cta">Открыть ${icon('chevronDown')}</span>
        </button>`;
    }).join('');

    return `
      <section class="home" aria-labelledby="homeTitle">
        <div class="home__head">
          <div class="home__head-copy">
            <span class="welcome__kicker">Главная</span>
            <h1 class="home__title" id="homeTitle">Турниры</h1>
            <p class="home__lead">Все ваши турниры в одном месте. Откройте нужный турнир или создайте новый.</p>
          </div>
          <div class="home__actions">
            <button class="btn btn--secondary" type="button" data-action="open-import">${icon('upload')} Импорт JSON</button>
            <button class="btn btn--primary" type="button" data-action="new-tournament">${icon('plus')} Новый турнир</button>
          </div>
        </div>
        <div class="home__grid">
          ${cards}
        </div>
      </section>
    `;
  }

  /* ======================================================================
     Рендер вкладок
     ====================================================================== */

  function renderGameCard(t, series, game, index, open) {
    return `<details class="game-card" ${open ? 'open' : ''} data-game-id="${escapeHtml(game.id)}">
      <summary class="game-card__summary">
        <span class="game-card__icon">${icon('cards')}</span>
        <div class="game-card__title-wrap">
          <div class="game-card__title">${escapeHtml(gameTitle(game, index))}</div>
          <div class="game-card__meta">
            <span>${game.judge ? `Судья: ${escapeHtml(game.judge)}` : 'Судья не указан'}</span>
            <span class="dot"></span>
            <span>${game.players.length} ${playersWord(game.players.length)}</span>
            <span class="dot"></span>
            <span>${index + 1}-я в серии</span>
          </div>
        </div>
        ${winnerBadge(game.winner)}
        <span class="game-card__chevron">${icon('chevronDown')}</span>
      </summary>
      <div class="game-card__body">
        <div class="table-wrap">
          <table class="data-table game-table searchable-player-table">
            <thead><tr>
              <th class="center">№</th>
              <th>Игрок</th>
              <th>Роль</th>
              <th class="num">Итог</th>
            </tr></thead>
            <tbody>
              ${game.players.map((p, i) => `
                <tr class="searchable-player-row" data-player-search-text="${searchIndex(p.nick)}">
                  <td class="center num--muted">${i + 1}</td>
                  <td>${playerCell(p.nick)}</td>
                  <td class="role-cell">${roleBadge(p.role)}</td>
                  <td class="num score-cell ${scoreClass(p.score)}">${fmtNum(p.score)}</td>
                </tr>
              `).join('')}
              <tr class="player-search-empty" hidden><td colspan="4">Игроки не найдены</td></tr>
            </tbody>
          </table>
        </div>
        <div class="game-card__foot">
          <span class="game-card__foot-note">${icon('clock')} Добавлена ${escapeHtml(formatDateTime(game.createdAt))}</span>
          <div class="game-card__actions">
            <button class="btn btn--ghost btn--sm" type="button" data-action="export-game-image" data-game-id="${escapeHtml(game.id)}" title="Скачать таблицу игры в PNG">${icon('image')} PNG</button>
            <button class="btn btn--ghost btn--sm" type="button" data-action="copy-game-table" data-game-id="${escapeHtml(game.id)}" title="Скопировать таблицу для Excel">${icon('copy')} Копировать таблицу</button>
            <button class="btn btn--ghost btn--sm" type="button" data-action="export-game-csv" data-game-id="${escapeHtml(game.id)}" title="Скачать таблицу игры в CSV">${icon('download')} CSV</button>
            <button class="btn btn--ghost btn--sm" type="button" data-action="duplicate-game" data-game-id="${escapeHtml(game.id)}" title="Создать новую игру с теми же игроками">${icon('copy')} Дублировать</button>
            <button class="btn btn--ghost btn--sm" type="button" data-action="edit-game" data-game-id="${escapeHtml(game.id)}">${icon('edit')} Изменить</button>
            <button class="btn btn--ghost btn--sm btn--danger-ghost" type="button" data-action="delete-game" data-game-id="${escapeHtml(game.id)}">${icon('trash')} Удалить</button>
          </div>
        </div>
      </div>
    </details>`;
  }

  function gameTitle(game, index) {
    if (game.externalId) return `Игра #${game.externalId} (${index + 1}-я в серии)`;
    return `Игра ${index + 1}`;
  }

  function playersWord(count) {
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) return 'игрок';
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'игрока';
    return 'игроков';
  }

  function gamesWord(count) {
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) return 'игра';
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'игры';
    return 'игр';
  }

  function winnerBadge(winner) {
    const def = WINNERS[winner];
    if (!def) return '';
    return `<span class="badge badge--${def.badge}"><span class="badge__dot" aria-hidden="true"></span>${escapeHtml(def.label)}</span>`;
  }

  function roleBadge(role) {
    const def = ROLES[role];
    if (!def) return '';
    return `<span class="role-badge role-badge--${def.cls}">${def.label}</span>`;
  }

  function renderCalcLegend(kind) {
    const isNominations = kind === 'nominations';
    const items = isNominations
      ? [
          'Балл номинации — это итог игрока за игру, уменьшенный на 1 базовый балл за победу (для ролей победившей стороны), затем умноженный на коэффициент серии.',
          'В минус попадает только фактически отрицательный итог: поражение с нулём не даёт −1.',
          'Компенсация и штраф в номинациях не учитываются.',
          'В каждом ролевом блоке показываются топ-10 игроков; кнопка «Показать больше» раскрывает остальных.'
        ]
      : [
          'Итог игры умножается на коэффициент её серии.',
          '«+» — сумма положительных вкладов, «−» — сумма отрицательных. Победа — это роли победившей стороны: мафия и дон или мирные и шериф.',
          'Компенсация прибавляется, штраф вычитается только в итоговой таблице. Оба значения не могут быть отрицательными.',
          'При равенстве итогов выше тот, у кого больше побед, затем выше средний итог, затем меньше игр.'
        ];
    return `<details class="calc-legend calc-legend--${kind}">
      <summary>${icon('info')} <span>${isNominations ? 'Как считаются номинации' : 'Как считаются итоги'}</span>${icon('chevronDown', 'calc-legend__chev')}</summary>
      <ul>${items.map(item => `<li>${item}</li>`).join('')}</ul>
    </details>`;
  }

  function renderSeriesTab(t) {
    const summary = tournamentSummary(t);
    const search = state.ui.search || '';
    const playerSearch = `
      <div class="player-search" role="search">
        <label class="player-search__label" for="playerSearchInput">Поиск игрока в таблицах серий</label>
        <span class="player-search__field">
          ${icon('search')}
          <input id="playerSearchInput" type="search" data-player-search value="${escapeHtml(search)}" placeholder="Поиск игрока по нику…" autocomplete="off" spellcheck="false">
          <button class="player-search__clear" type="button" data-action="clear-search" aria-label="Очистить поиск" title="Очистить поиск" ${search ? '' : 'hidden'}>${icon('close')}</button>
        </span>
        <span class="player-search__status" data-search-status role="status" aria-live="polite" hidden></span>
      </div>`;
    const seriesCards = t.series.map((series, index) => {
      const rows = standingsFor(t, series.id);
      const isOpen = state.ui.selectedSeries[t.id] === series.id || (!state.ui.selectedSeries[t.id] && index === 0);
      const canDelete = t.series.length > 1;
      const deleteTitle = canDelete ? 'Удалить серию' : 'Нельзя удалить единственную серию';
      return `<details class="series-card" ${isOpen ? 'open' : ''} data-series-id="${escapeHtml(series.id)}">
        <summary class="series-card__summary">
          <span class="series-card__title-wrap"><strong>${escapeHtml(series.name)}</strong><small>${series.dateHeld ? formatDate(series.dateHeld) : 'Дата не указана'} · ${rows.gamesCount} ${gamesWord(rows.gamesCount)} · ${rows.playersCount} ${playersWord(rows.playersCount)}</small></span>
          <span class="series-card__multiplier" title="Коэффициент серии">×${fmtNum(series.multiplier || 1, { plus: false })}</span>
          <span class="game-card__chevron">${icon('chevronDown')}</span>
        </summary>
        <div class="series-card__body">
          <div class="series-card__toolbar">
            <span class="eyebrow">Таблица серии</span>
            <div class="series-card__actions">
              <span class="series-card__move" role="group" aria-label="Порядок серии">
                <button class="icon-btn icon-btn--sm" type="button" data-action="move-series" data-series-id="${escapeHtml(series.id)}" data-direction="up" title="Переместить серию выше" aria-label="Переместить серию выше" ${index === 0 ? 'disabled' : ''}>${icon('arrowUp')}</button>
                <button class="icon-btn icon-btn--sm" type="button" data-action="move-series" data-series-id="${escapeHtml(series.id)}" data-direction="down" title="Переместить серию ниже" aria-label="Переместить серию ниже" ${index === t.series.length - 1 ? 'disabled' : ''}>${icon('arrowDown')}</button>
              </span>
              <button class="btn btn--ghost btn--sm" type="button" data-action="edit-series" data-series-id="${escapeHtml(series.id)}">${icon('edit')} Изменить</button>
              <button class="btn btn--ghost btn--sm" type="button" data-action="duplicate-series" data-series-id="${escapeHtml(series.id)}" title="Создать новую серию с копией игр">${icon('copy')} Дублировать</button>
              <button class="btn btn--ghost btn--sm" type="button" data-action="export-series-image" data-series-id="${escapeHtml(series.id)}" title="Скачать таблицу серии в PNG">${icon('image')} PNG</button>
              <button class="btn btn--ghost btn--sm" type="button" data-action="copy-series-table" data-series-id="${escapeHtml(series.id)}" title="Скопировать таблицу для Excel">${icon('copy')} Копировать</button>
              <button class="btn btn--ghost btn--sm" type="button" data-action="export-series-csv" data-series-id="${escapeHtml(series.id)}" title="Скачать таблицу серии в CSV">${icon('download')} CSV</button>
              <button class="btn btn--ghost btn--sm btn--danger-ghost" type="button" data-action="delete-series" data-series-id="${escapeHtml(series.id)}" title="${deleteTitle}" aria-label="Удалить серию: ${escapeHtml(series.name)}" ${canDelete ? '' : 'disabled'}>${icon('trash')} Удалить</button>
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table standings-table searchable-player-table">
              <thead><tr><th class="center">#</th><th>Игрок</th><th class="center">Игр</th><th class="center">Побед</th><th class="num">Средний</th><th class="num">Сумма</th></tr></thead>
              <tbody>
                ${rows.rows.map(row => `<tr class="searchable-player-row ${['is-first', 'is-second', 'is-third'][row.place - 1] || ''}" data-player-search-text="${searchIndex(row.nick)}">
                  <td class="center"><span class="standings-rank standings-rank--${row.place <= 3 ? row.place : 'other'}">${row.place}</span></td>
                  <td>${playerCell(row.nick, '', row.role)}</td>
                  <td class="center">${row.games}</td>
                  <td class="center">${row.wins}</td>
                  <td class="num">${fmtNum(row.avg, { plus: false })}</td>
                  <td class="num ${scoreClass(row.total)}">${fmtNum(row.total)}</td>
                </tr>`).join('')}
                <tr class="player-search-empty" hidden><td colspan="6">Игроки не найдены</td></tr>
              </tbody>
            </table>
          </div>
          <div class="series-card__games">
            <button class="btn btn--ghost btn--sm" type="button" data-action="add-game" data-series-id="${escapeHtml(series.id)}">${icon('plus')} Добавить игру в серию</button>
            ${series.games.length ? series.games.map((game, i) => renderGameCard(t, series, game, i, false)).join('') : '<p class="muted series-card__empty">В серии пока нет игр.</p>'}
          </div>
        </div>
      </details>`;
    }).join('');

    return `
      <section class="tournament-section">
        <div class="section-head">
          <div class="section-head__main">
            <span class="eyebrow">Серии</span>
            <h2>${escapeHtml(t.name)}</h2>
            <p class="section-head__sub">${t.series.length} ${plural(t.series.length, ['серия', 'серии', 'серий'])} · ${summary.totalGames} ${gamesWord(summary.totalGames)} · ${summary.totalPlayers} ${playersWord(summary.totalPlayers)}</p>
          </div>
          <div class="section-head__actions">
            <button class="btn btn--ghost btn--sm" type="button" data-action="new-series">${icon('layers')} Новая серия</button>
            <button class="btn btn--primary btn--sm" type="button" data-action="add-game">${icon('plus')} Добавить игру</button>
          </div>
        </div>

        ${playerSearch}
        <div class="series-list">${seriesCards || '<p class="muted">Серий пока нет. Создайте первую серию.</p>'}</div>
      </section>
    `;
  }

  function renderFinalTab(t, summary) {
    const compensationEnabled = t.hasCompensation === true;
    if (!summary.totalGames) {
      return `<section class="tournament-section">
        <div class="empty empty--compact">
          <div class="empty__ico">${icon('trophy')}</div>
          <h3>Итоговая таблица пока пуста</h3>
          <p>Добавьте первую игру в серию — итоги, средние баллы и места появятся автоматически.</p>
          <button class="btn btn--primary" type="button" data-action="add-game">${icon('plus')} Добавить игру</button>
        </div>
      </section>`;
    }

    const rows = standingsFor(t);

    return `
      <section class="tournament-section">
        <div class="section-head">
          <div class="section-head__main">
            <span class="eyebrow">Все серии</span>
            <h2>Итоговая таблица</h2>
            <p class="section-head__sub">${summary.totalGames} ${gamesWord(summary.totalGames)} · ${t.series.length} ${plural(t.series.length, ['серия', 'серии', 'серий'])} · ${summary.totalPlayers} ${playersWord(summary.totalPlayers)}</p>
          </div>
          <div class="section-head__actions">
            <button class="btn btn--ghost btn--sm" type="button" data-action="export-final-csv" title="Скачать итоговую таблицу в CSV">${icon('download')} CSV</button>
            <button class="btn btn--ghost btn--sm" type="button" data-action="copy-final-table" title="Скопировать таблицу для Excel">${icon('copy')} Копировать</button>
            <button class="btn btn--secondary btn--sm" type="button" data-action="export-final-image" title="Скачать итоговую таблицу в PNG">${icon('image')} PNG</button>
          </div>
        </div>
        ${renderCalcLegend('final')}

        <div class="table-wrap">
          <table class="data-table standings-table standings-table--final searchable-player-table">
            <thead><tr>
              <th class="center col-place">#</th>
              <th class="col-player">Игрок</th>
              <th class="center col-series">Серий</th>
              <th class="center col-games">Игр</th>
              <th class="center col-wins">Побед</th>
              <th class="num col-avg">Средний</th>
              <th class="num col-plus">+</th>
                <th class="num col-minus">−</th>
              ${compensationEnabled ? '<th class="num">Компенсация</th>' : ''}
              <th class="num">Штраф</th>
              <th class="num col-total">Сумма итогов</th>
            </tr></thead>
            <tbody>
              ${rows.rows.map(row => `<tr class="searchable-player-row ${['is-first', 'is-second', 'is-third'][row.place - 1] || ''}" data-player-search-text="${searchIndex(row.nick)}">
                <td class="col-place"><span class="standings-rank standings-rank--${row.place <= 3 ? row.place : 'other'}">${row.place}</span></td>
                <td class="col-player">${playerCell(row.nick, '', row.role)}</td>
                <td class="center col-series num--muted">${row.seriesCount}</td>
                <td class="center col-games">${row.games}</td>
                <td class="center col-wins">${row.wins}</td>
                <td class="num col-avg">${fmtNum(row.avg, { plus: false })}</td>
                <td class="num col-plus">${fmtNum(row.plus)}</td>
                <td class="num col-minus">${fmtNum(row.minus)}</td>
                ${compensationEnabled ? `<td class="num"><input class="adjustment-input" type="number" min="0" step="0.01" inputmode="decimal" aria-label="Компенсация: ${escapeHtml(row.nick)}" data-action="adjustment" data-player="${escapeHtml(row.key)}" data-kind="compensation" value="${row.compensation || 0}"></td>` : ''}
                <td class="num"><input class="adjustment-input" type="number" min="0" step="0.01" inputmode="decimal" aria-label="Штраф: ${escapeHtml(row.nick)}" data-action="adjustment" data-player="${escapeHtml(row.key)}" data-kind="penalty" value="${row.penalty || 0}"></td>
                <td class="num col-total ${scoreClass(row.total)}">${fmtNum(row.total)}</td>
              </tr>`).join('')}
              <tr class="player-search-empty" hidden><td colspan="${compensationEnabled ? 11 : 10}">Игроки не найдены</td></tr>
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  function renderNominationsTab(t, summary) {
    const seriesId = state.ui.nomSeries[t.id] || t.series[0]?.id || null;
    const scope = state.ui.nomScope === 'series' && t.series.length ? 'series' : 'all';
    const { nominations } = nominationsFor(t, seriesId, scope);
    const selectedNomSeries = selectedSeries(t, seriesId || '');
    const heading = scope === 'all' ? 'По всему турниру' : `По серии ${escapeHtml(selectedNomSeries.name)}`;
    const scopeLabel = scope === 'all' ? 'По всему турниру' : 'По выбранной серии';

    return `
      <section class="tournament-section">
        <div class="section-head">
          <div class="section-head__main">
            <span class="eyebrow">Номинации</span>
            <h2>${heading}</h2>
            <p class="section-head__sub">Четыре ролевых зачёта · топ-10 в каждом блоке</p>
          </div>
          <div class="section-head__actions nomination-actions">
            <details class="nom-dropdown">
              <summary aria-label="Период номинаций: ${scope === 'all' ? 'по всему турниру' : 'по выбранной серии'}">${scopeLabel}</summary>
              <div class="nom-dropdown__menu">
                ${[['all', 'По всему турниру'], ['series', 'По выбранной серии']].map(([value, label]) => `<button type="button" data-action="choose-nom-scope" data-value="${value}" ${scope === value ? 'aria-current="true"' : ''}>${label}</button>`).join('')}
              </div>
            </details>
            ${t.series.length ? `<details class="nom-dropdown">
              <summary aria-label="Серия для номинаций: ${escapeHtml(selectedNomSeries.name)}">${escapeHtml(selectedNomSeries.name)}</summary>
              <div class="nom-dropdown__menu">
                ${t.series.map(s => `<button type="button" data-action="choose-nom-series" data-value="${escapeHtml(s.id)}" ${selectedNomSeries.id === s.id ? 'aria-current="true"' : ''}>${escapeHtml(s.name)}</button>`).join('')}
              </div>
            </details>` : ''}
            <button class="btn btn--ghost btn--sm" type="button" data-action="export-nominations-csv" title="Скачать номинации в CSV">${icon('download')} CSV</button>
            <button class="btn btn--secondary btn--sm" type="button" data-action="export-nominations-image" title="Скачать номинации в PNG">${icon('image')} PNG</button>
          </div>
        </div>
        ${renderCalcLegend('nominations')}

        <div class="nomination-grid">
          ${ROLE_ORDER.map(role => {
            const roleDef = ROLES[role];
            const items = nominations.filter(item => item.role === role);
            const expanded = !!state.ui.nomExpanded[`${t.id}:${role}`];
            const visible = expanded ? items : items.slice(0, 10);
            return `<section class="nomination-panel nomination-panel--${role}">
              <header class="nomination-panel__head">
                <div><span class="eyebrow">${roleDef.label}</span><h3>${roleDef.nom}</h3></div>
                <span class="nomination-panel__count" title="Игроков в зачёте">${items.length}</span>
              </header>
              <ol class="nomination-list searchable-player-table">
                ${visible.map((item, index) => `<li class="nomination-row searchable-player-row ${index < 3 ? `nomination-row--${index + 1}` : ''}" data-player-search-text="${searchIndex(item.nick)}">
                  <span class="nomination-rank">${index + 1}</span>
                  <span class="nomination-player">${escapeHtml(item.nick)}<small>${item.wins} ${plural(item.wins, ['победа', 'победы', 'побед'])} · ${item.games} ${gamesWord(item.games)}</small></span>
                  <strong class="nomination-balance ${scoreClass(item.balance)}">${fmtNum(item.balance)}</strong>
                </li>`).join('') || '<li class="nomination-empty muted">Нет данных</li>'}
                <li class="player-search-empty" hidden>Игроки не найдены</li>
              </ol>
              ${items.length > 10 ? `<button class="btn btn--ghost btn--sm nomination-more" type="button" data-action="toggle-nominations" data-role="${role}">${expanded ? 'Свернуть' : `Показать больше (${items.length - 10})`}</button>` : ''}
            </section>`;
          }).join('')}
        </div>
      </section>
    `;
  }

  function locateGame(tournament, gameId) {
    for (const series of tournament.series) {
      const index = series.games.findIndex(game => game.id === gameId);
      if (index >= 0) return { series, game: series.games[index], index };
    }
    return null;
  }

  function makeSeries(tournament) {
    const number = nextSeriesNumber(tournament);
    return {
      id: uid('s'),
      name: `Серия ${number}`,
      number,
      dateHeld: new Date().toISOString().slice(0, 10),
      multiplier: 1,
      games: []
    };
  }

  function createSeries(t) {
    const series = makeSeries(t);
    t.series.push(series);
    state.ui.selectedSeries[t.id] = series.id;
    saveState();
    renderApp();
    showToast('Серия создана', { type: 'success' });
  }

  function moveSeries(t, seriesId, direction) {
    const index = t.series.findIndex(series => series.id === seriesId);
    const target = direction === 'up' ? index - 1 : index + 1;
    if (index < 0 || target < 0 || target >= t.series.length) return;
    [t.series[index], t.series[target]] = [t.series[target], t.series[index]];
    state.ui.selectedSeries[t.id] = seriesId;
    saveState();
    renderApp();
  }

  function duplicateSeries(t, series) {
    const clone = {
      id: uid('s'),
      name: `${series.name} — копия`.slice(0, 80),
      number: nextSeriesNumber(t),
      dateHeld: series.dateHeld,
      multiplier: series.multiplier,
      games: series.games.map(game => ({
        id: uid('g'),
        externalId: '',
        winner: game.winner,
        judge: game.judge,
        createdAt: new Date().toISOString(),
        players: game.players.map(player => ({ ...player }))
      }))
    };
    t.series.splice(t.series.indexOf(series) + 1, 0, clone);
    state.ui.selectedSeries[t.id] = clone.id;
    saveState();
    renderApp();
    showToast('Серия скопирована', { type: 'success' });
  }

  function duplicateGame(t, series, game) {
    const clone = {
      id: uid('g'),
      externalId: '',
      winner: game.winner,
      judge: game.judge,
      createdAt: new Date().toISOString(),
      players: game.players.map(player => ({ ...player }))
    };
    series.games.splice(series.games.indexOf(game) + 1, 0, clone);
    state.ui.selectedSeries[t.id] = series.id;
    saveState();
    renderApp();
    showToast('Игра создана по шаблону', { type: 'success' });
  }

  let lastDeletion = null;
  let lastDeletionTimer = null;

  function rememberDeletion(record) {
    lastDeletion = record;
    clearTimeout(lastDeletionTimer);
    lastDeletionTimer = setTimeout(() => { if (lastDeletion === record) lastDeletion = null; }, 9000);
  }

  function undoLastDeletion() {
    const record = lastDeletion;
    if (!record) return;
    clearTimeout(lastDeletionTimer);
    lastDeletion = null;
    if (record.type === 'tournament') {
      state.tournaments.splice(Math.min(record.index, state.tournaments.length), 0, record.tournament);
      state.activeTournamentId = record.tournament.id;
    } else if (record.type === 'series') {
      const owner = state.tournaments.find(item => item.id === record.tournamentId);
      if (!owner) return showToast('Не удалось отменить: турнир уже удалён', { type: 'error' });
      owner.series.splice(Math.min(record.index, owner.series.length), 0, record.series);
      state.activeTournamentId = owner.id;
      state.ui.selectedSeries[owner.id] = record.series.id;
    } else if (record.type === 'game') {
      const owner = state.tournaments.find(item => item.id === record.tournamentId);
      const series = owner?.series.find(item => item.id === record.seriesId);
      if (!owner || !series) return showToast('Не удалось отменить: серия уже удалена', { type: 'error' });
      series.games.splice(Math.min(record.index, series.games.length), 0, record.game);
      state.activeTournamentId = owner.id;
      state.ui.selectedSeries[owner.id] = series.id;
    }
    state.ui.showWelcome = false;
    saveState();
    renderApp();
    showToast('Удаление отменено', { type: 'success' });
  }

  async function deleteTournament(t) {
    const ok = await askConfirm({
      title: 'Удалить турнир?',
      message: `Турнир <b>«${escapeHtml(t.name)}»</b> и все его серии и игры будут удалены.`,
      confirmLabel: 'Удалить',
      tone: 'danger'
    });
    if (!ok) return;
    const index = state.tournaments.indexOf(t);
    if (index < 0) return;
    const [removed] = state.tournaments.splice(index, 1);
    const next = state.tournaments[index] || state.tournaments[index - 1] || null;
    state.activeTournamentId = next?.id || null;
    state.ui.showWelcome = !state.activeTournamentId;
    state.ui.renamingTournamentId = null;
    delete state.ui.selectedSeries[t.id];
    delete state.ui.nomSeries[t.id];
    rememberDeletion({ type: 'tournament', index, tournament: removed });
    saveState();
    renderApp();
    showToast('Удалено', { type: 'info', actionLabel: 'Отменить', onAction: undoLastDeletion, duration: 9000 });
  }

  async function deleteSeries(t, series) {
    if (t.series.length <= 1) return showToast('Нельзя удалить единственную серию', { type: 'error' });
    const ok = await askConfirm({
      title: 'Удалить серию?',
      message: `Серия <b>«${escapeHtml(series.name)}»</b> и все её игры (${series.games.length}) будут удалены.`,
      confirmLabel: 'Удалить',
      tone: 'danger'
    });
    if (!ok) return;
    const index = t.series.indexOf(series);
    if (index < 0) return;
    t.series.splice(index, 1);
    if (state.ui.selectedSeries[t.id] === series.id) delete state.ui.selectedSeries[t.id];
    if (state.ui.nomSeries[t.id] === series.id) delete state.ui.nomSeries[t.id];
    rememberDeletion({ type: 'series', tournamentId: t.id, index, series });
    saveState();
    renderApp();
    showToast('Удалено', { type: 'info', actionLabel: 'Отменить', onAction: undoLastDeletion, duration: 9000 });
  }

  async function deleteGame(t, series, game) {
    const index = series.games.indexOf(game);
    const ok = await askConfirm({
      title: 'Удалить игру?',
      message: `Игра <b>«${escapeHtml(gameTitle(game, index))}»</b> будет удалена из серии «${escapeHtml(series.name)}».`,
      confirmLabel: 'Удалить',
      tone: 'danger'
    });
    if (!ok || index < 0) return;
    series.games.splice(index, 1);
    state.ui.selectedSeries[t.id] = series.id;
    rememberDeletion({ type: 'game', tournamentId: t.id, seriesId: series.id, index, game });
    saveState();
    renderApp();
    showToast('Удалено', { type: 'info', actionLabel: 'Отменить', onAction: undoLastDeletion, duration: 9000 });
  }

  function openPngExportModal({ title, description = '', extraHtml = '', onExport }) {
    const defaultTheme = state.ui.exportTheme === 'light' ? 'light' : 'dark';
    const body = `<div class="export-form">
      <p class="field__hint">${escapeHtml(description)}</p>
      ${extraHtml}
      <fieldset class="field export-fieldset">
        <legend class="field__label">Тема изображения</legend>
        <div class="choice-group" role="radiogroup" aria-label="Тема изображения">
          <label class="choice"><input type="radio" name="pngTheme" value="dark" ${defaultTheme === 'dark' ? 'checked' : ''}><span>${icon('moon')} Тёмная</span></label>
          <label class="choice"><input type="radio" name="pngTheme" value="light" ${defaultTheme === 'light' ? 'checked' : ''}><span>${icon('sun')} Светлая</span></label>
        </div>
      </fieldset>
    </div>`;
    showFormModal(title, body, (modal, done) => {
      const theme = modal.querySelector('input[name="pngTheme"]:checked')?.value === 'light' ? 'light' : 'dark';
      state.ui.exportTheme = theme;
      const result = onExport({ modal, theme });
      if (result === false) return;
      saveState();
      done();
    }, { saveLabel: 'Скачать PNG' });
  }

  function renderPlayerTablePreview(modal, game) {
    const tbody = modal.querySelector('#playersBody');
    const count = modal.querySelector('#playersCount');
    const meta = modal.querySelector('#draftGameMeta');
    if (!tbody) return;
    if (!game || !game.players.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="draft-empty">Разберите статистику, чтобы увидеть игроков и проверить роли с баллами.</td></tr>';
      if (count) count.textContent = '0';
      if (meta) { meta.innerHTML = ''; meta.hidden = true; }
      return;
    }
    tbody.innerHTML = game.players.map((player, index) => `<tr data-player-row="${index}">
      <td class="draft-row-num">${index + 1}</td>
      <td><input class="draft-input" data-player-field="nick" type="text" value="${escapeHtml(player.nick || '')}" maxlength="60" placeholder="Игрок ${index + 1}" aria-label="Ник игрока ${index + 1}" autocomplete="off"></td>
      <td class="draft-col-role"><select class="draft-select" data-player-field="role" aria-label="Роль игрока ${index + 1}">${ROLE_ORDER.map(role => `<option value="${role}" ${player.role === role ? 'selected' : ''}>${ROLES[role].label}</option>`).join('')}</select></td>
      <td class="draft-col-score"><input class="draft-input draft-input--score ${scoreClass(player.score)}" data-player-field="score" type="number" step="0.01" inputmode="decimal" value="${round2(player.score)}" aria-label="Итог игрока ${index + 1}"></td>
      <td class="draft-col-act"><button class="row-remove" type="button" data-remove-player="${index}" title="Убрать игрока" aria-label="Убрать игрока ${index + 1} из игры">${icon('close')}</button></td>
    </tr>`).join('');
    if (count) count.textContent = String(game.players.length);
    if (meta) {
      meta.innerHTML = `${winnerBadge(game.winner)}${game.externalId ? `<span>ID ${escapeHtml(game.externalId)}</span>` : ''}${game.judge ? `<span>Судья: ${escapeHtml(game.judge)}</span>` : ''}`;
      meta.hidden = false;
    }
  }

  function openGameModal(tournament, seriesId = null) {
    const modal = document.querySelector('#modal');
    if (!modal) return;
    let targetSeries = seriesId ? tournament.series.find(series => series.id === seriesId) : null;
    if (!targetSeries) {
      targetSeries = tournament.series.find(series => series.id === state.ui.selectedSeries[tournament.id]) || tournament.series[tournament.series.length - 1] || null;
    }
    const newNumber = nextSeriesNumber(tournament);
    modal.onclick = null;
    modal.className = 'modal modal--game';
    modal.innerHTML = `<div class="modal-card">
      <header class="modal__head">
        <div class="modal__head-icon">${icon('cards')}</div>
        <div class="modal__head-text">
          <h2 id="modalTitle">Добавить игру</h2>
          <p>Вставьте статистику партии и проверьте список игроков перед сохранением.</p>
        </div>
        <button class="icon-btn modal__close" type="button" data-action="close-modal" aria-label="Закрыть окно">${icon('close')}</button>
      </header>
      <section class="modal__body">
        <div class="game-workbench">
          <div class="workbench-panel modal__left">
            <div class="workbench-panel__head"><span class="workbench-step">1</span><strong class="workbench-panel__title">Статистика игры</strong></div>
            <p class="workbench-panel__hint">На сайте выделите и скопируйте блок от строки «Статистика игры (ID 123456)» до последних баллов включительно. Вставьте его сюда или нажмите «Вставить пример».</p>
            <textarea class="paste-area modal__textarea" placeholder="Вставьте блок статистики с сайта" spellcheck="false" aria-label="Статистика игры"></textarea>
            <p class="paste-status" id="pasteStatus" role="status" aria-live="polite"></p>
            <div class="paste-actions">
              <button class="btn btn--primary btn--sm" type="button" data-action="parse-text">${icon('check')} Разобрать текст</button>
              <button class="btn btn--secondary btn--sm" type="button" data-action="insert-example">${icon('sparkles')} Вставить пример</button>
            </div>
          </div>
          <div class="workbench-panel modal__right">
            <div class="draft-head"><div class="draft-head__title"><span class="workbench-step">2</span><strong>Игроки</strong><span class="count-pill" id="playersCount">0</span></div><span class="draft-head__hint">можно править</span></div>
            <div class="draft-game-meta" id="draftGameMeta" hidden></div>
            <div class="players-table draft-table-wrap" id="playersTable">
              <table class="draft-table draft-table--preview">
                <thead><tr><th scope="col">№</th><th scope="col">Игрок</th><th scope="col">Роль</th><th scope="col">Итог</th><th scope="col"><span class="sr-only">Убрать</span></th></tr></thead>
                <tbody id="playersBody"></tbody>
              </table>
            </div>
          </div>
        </div>
      </section>
      <footer class="modal__foot">
        <label class="game-dest" for="gameSeriesSelect">
          <span class="game-dest__label">Серия</span>
          <select class="input game-dest__select" id="gameSeriesSelect">
            ${tournament.series.map(series => `<option value="${escapeHtml(series.id)}" ${targetSeries && series.id === targetSeries.id ? 'selected' : ''}>${escapeHtml(series.name)}</option>`).join('')}
            <option value="__new" ${targetSeries ? '' : 'selected'}>+ Новая серия (Серия ${newNumber})</option>
          </select>
        </label>
        <div class="modal__foot-actions">
          <button class="btn btn--secondary" type="button" data-action="close-modal">Отмена</button>
          <button class="btn btn--primary" type="button" data-action="save-game">Сохранить игру</button>
        </div>
      </footer>
    </div>`;

    let draftGame = null;
    const textarea = modal.querySelector('.modal__textarea');
    const status = modal.querySelector('#pasteStatus');
    const body = modal.querySelector('#playersBody');
    const setStatus = (message, kind = 'info') => {
      status.className = `paste-status is-visible paste-status--${kind}`;
      status.innerHTML = `${icon(kind === 'ok' ? 'check' : kind === 'error' ? 'alert' : 'info')}<span>${escapeHtml(message)}</span>`;
    };
    const hideStatus = () => {
      status.className = 'paste-status';
      status.innerHTML = '';
    };
    const parseAndPreview = (showError = false) => {
      const text = textarea.value.trim();
      if (!text) {
        draftGame = null;
        renderPlayerTablePreview(modal, null);
        hideStatus();
        if (showError) {
          setStatus('Вставьте статистику игры или нажмите «Вставить пример».', 'error');
          showToast('Вставьте статистику игры', { type: 'error' });
        }
        return null;
      }
      const game = parseGameText(text);
      if (!game || !game.players.length) {
        draftGame = null;
        renderPlayerTablePreview(modal, null);
        if (showError) {
          setStatus('Не удалось распознать статистику. Проверьте, что скопирован весь блок от «Статистика игры» до последних баллов.', 'error');
          showToast('Не удалось распознать статистику', { type: 'error' });
        }
        return null;
      }
      draftGame = game;
      renderPlayerTablePreview(modal, draftGame);
      setStatus(`Распознано игроков: ${game.players.length}${game.judge ? ` · Судья: ${game.judge}` : ''}`, 'ok');
      return game;
    };

    let inputTimer = null;
    textarea.addEventListener('input', () => {
      clearTimeout(inputTimer);
      inputTimer = setTimeout(() => {
        if (!textarea.value.trim()) {
          draftGame = null;
          renderPlayerTablePreview(modal, null);
          hideStatus();
        } else {
          parseAndPreview(false);
        }
      }, 280);
    });
    body.addEventListener('input', event => {
      const field = event.target.dataset?.playerField;
      if (!field || !draftGame) return;
      const index = Number(event.target.closest('[data-player-row]')?.dataset.playerRow);
      const player = draftGame.players[index];
      if (!player) return;
      if (field === 'score') {
        player.score = parseScore(event.target.value);
        event.target.classList.remove('pos', 'neg', 'zero');
        event.target.classList.add(scoreClass(player.score));
      } else {
        player[field] = event.target.value;
      }
    });
    body.addEventListener('click', event => {
      const button = event.target.closest('[data-remove-player]');
      if (!button || !draftGame) return;
      const index = Number(button.dataset.removePlayer);
      if (!Number.isInteger(index)) return;
      draftGame.players.splice(index, 1);
      renderPlayerTablePreview(modal, draftGame);
    });

    modal.querySelectorAll('[data-action="close-modal"]').forEach(button => button.addEventListener('click', () => closeModal(modal)));
    modal.querySelector('[data-action="parse-text"]').addEventListener('click', () => parseAndPreview(true));
    modal.querySelector('[data-action="insert-example"]').addEventListener('click', () => {
      textarea.value = EXAMPLE_GAME_TEXT;
      parseAndPreview(true);
      textarea.focus();
    });
    modal.querySelector('[data-action="save-game"]').addEventListener('click', () => {
      if (!draftGame) {
        if (!parseAndPreview(true)) return;
      }
      const seen = new Set();
      const players = [];
      draftGame.players.forEach((player, index) => {
        const nick = String(player.nick || '').replace(/\s+/g, ' ').trim().slice(0, 60) || `Игрок ${index + 1}`;
        const key = normNick(nick);
        if (!key || seen.has(key)) return;
        seen.add(key);
        players.push({ nick, role: ROLES[player.role] ? player.role : 'civilian', score: round2(parseScore(player.score)) });
      });
      if (!players.length) {
        setStatus('В игре должен остаться хотя бы один игрок.', 'error');
        showToast('В игре должен остаться хотя бы один игрок', { type: 'error' });
        return;
      }
      const chosen = modal.querySelector('#gameSeriesSelect')?.value || '__new';
      let destination = chosen !== '__new' ? tournament.series.find(series => series.id === chosen) : null;
      if (!destination) {
        destination = makeSeries(tournament);
        tournament.series.push(destination);
      }
      destination.games.push({
        id: draftGame.id || uid('g'),
        externalId: draftGame.externalId || '',
        winner: WINNERS[draftGame.winner] ? draftGame.winner : 'town',
        judge: draftGame.judge || '',
        createdAt: new Date().toISOString(),
        players
      });
      state.activeTournamentId = tournament.id;
      state.ui.tab = 'series';
      state.ui.selectedSeries[tournament.id] = destination.id;
      state.ui.search = '';
      closeModal(modal);
      saveState();
      renderApp();
      showToast(`Игра добавлена в серию «${destination.name}»`, { type: 'success' });
    });
    modal.oncancel = event => { event.preventDefault(); closeModal(modal); };
    modal.onclick = event => { if (event.target === modal) closeModal(modal); };
    document.body.style.overflow = 'hidden';
    state.dirty = false;
    modal.showModal();
    renderPlayerTablePreview(modal, null);
    textarea.focus();
  }

  function bindEvents(t) {
    const app = document.querySelector('#app');
    if (!app) return;
    const on = (selector, handler, type = 'click') => app.querySelectorAll(selector).forEach(element => element.addEventListener(type, handler));

    on('[data-action="set-tab"]', event => {
      state.ui.tab = event.currentTarget.dataset.tab;
      if (state.ui.tab !== 'series') state.ui.search = '';
      saveState();
      renderApp();
    });
    on('[data-action="new-tournament"]', createTournament);
    on('[data-action="export-tournament-csv"]', () => {
      const hasGames = t.series.some(series => series.games.length);
      if (!hasGames) return showToast('В турнире пока нет игр для экспорта', { type: 'error' });
      downloadText(exportTournamentCsv(t), csvFilename(t.name, 'Все игры'), 'text/csv;charset=utf-8');
      showToast('CSV турнира сохранён', { type: 'success' });
    });
    on('[data-action="import-json"]', openImportModal);
    on('[data-action="edit-tournament"]', () => openTournamentModal(t));
    on('[data-action="delete-tournament"]', () => deleteTournament(t));
    on('[data-action="select-tournament"]', event => {
      state.activeTournamentId = event.currentTarget.dataset.tournamentId;
      state.ui.tab = 'series';
      state.ui.renamingTournamentId = null;
      saveState();
      renderApp();
    });
    on('[data-action="rename-tournament"]', event => {
      state.ui.renamingTournamentId = event.currentTarget.dataset.tournamentId || t.id;
      renderApp();
    });
    on('[data-action="cancel-tournament-rename"]', () => {
      state.ui.renamingTournamentId = null;
      renderApp();
    });
    app.querySelectorAll('[data-rename-form]').forEach(form => {
      const input = form.querySelector('[data-rename-input]');
      form.addEventListener('submit', event => {
        event.preventDefault();
        const id = form.dataset.renameForm;
        const name = input.value.replace(/\s+/g, ' ').trim();
        if (!name) {
          showToast('Введите название турнира', { type: 'error' });
          input.focus();
          return;
        }
        const item = state.tournaments.find(tournament => tournament.id === id);
        if (item) item.name = name.slice(0, 90);
        state.ui.renamingTournamentId = null;
        saveState();
        renderApp();
        showToast('Турнир переименован', { type: 'success' });
      });
      input.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          state.ui.renamingTournamentId = null;
          renderApp();
        }
      });
    });

    on('[data-action="new-series"]', () => createSeries(t));
    on('[data-action="move-series"]', event => moveSeries(t, event.currentTarget.dataset.seriesId, event.currentTarget.dataset.direction));
    on('[data-action="edit-series"]', event => {
      const series = t.series.find(item => item.id === event.currentTarget.dataset.seriesId);
      if (series) openSeriesModal(t, series);
    });
    on('[data-action="duplicate-series"]', event => {
      const series = t.series.find(item => item.id === event.currentTarget.dataset.seriesId);
      if (series) duplicateSeries(t, series);
    });
    on('[data-action="delete-series"]', event => {
      const series = t.series.find(item => item.id === event.currentTarget.dataset.seriesId);
      if (series) deleteSeries(t, series);
    });
    on('[data-action="export-series-csv"]', event => {
      const series = t.series.find(item => item.id === event.currentTarget.dataset.seriesId);
      if (!series) return;
      downloadText(exportSeriesCsv(t, series), csvFilename(t.name, series.name), 'text/csv;charset=utf-8');
      showToast('CSV серии сохранён', { type: 'success' });
    });
    on('[data-action="copy-series-table"]', event => {
      const series = t.series.find(item => item.id === event.currentTarget.dataset.seriesId);
      if (!series) return;
      copyTableText(seriesTableText(t, series), 'Таблица серии скопирована — вставьте её в Excel', seriesTableHtml(t, series));
    });
    on('[data-action="export-series-image"]', event => {
      const series = t.series.find(item => item.id === event.currentTarget.dataset.seriesId);
      if (!series) return;
      openPngExportModal({
        title: 'Экспорт таблицы серии в PNG',
        description: `Таблица серии «${series.name}» будет сохранена как изображение.`,
        onExport: ({ theme }) => {
          exportTableImage(series.name, standingsFor(t, series.id).rows, pngFilename(t.name, series.name), { theme, kind: 'standings' });
          return true;
        }
      });
    });

    on('[data-action="add-game"]', event => openGameModal(t, event.currentTarget.dataset.seriesId || null));
    on('[data-action="edit-game"]', event => {
      const located = locateGame(t, event.currentTarget.dataset.gameId);
      if (located) openGameEditModal(t, located.series, located.game);
    });
    on('[data-action="duplicate-game"]', event => {
      const located = locateGame(t, event.currentTarget.dataset.gameId);
      if (located) duplicateGame(t, located.series, located.game);
    });
    on('[data-action="delete-game"]', event => {
      const located = locateGame(t, event.currentTarget.dataset.gameId);
      if (located) deleteGame(t, located.series, located.game);
    });
    on('[data-action="export-game-csv"]', event => {
      const located = locateGame(t, event.currentTarget.dataset.gameId);
      if (!located) return;
      const gameLabel = `Игра ${located.index + 1}${located.game.externalId ? ` ID ${located.game.externalId}` : ''}`;
      downloadText(exportGameCsv(located.game), csvFilename(t.name, located.series.name, gameLabel), 'text/csv;charset=utf-8');
      showToast('CSV игры сохранён', { type: 'success' });
    });
    on('[data-action="copy-game-table"]', event => {
      const located = locateGame(t, event.currentTarget.dataset.gameId);
      if (!located) return;
      copyTableText(gameTableText(located.game), 'Таблица игры скопирована — вставьте её в Excel');
    });
    on('[data-action="export-game-image"]', event => {
      const located = locateGame(t, event.currentTarget.dataset.gameId);
      if (!located) return;
      const gameLabel = `Игра ${located.index + 1}${located.game.externalId ? ` ID ${located.game.externalId}` : ''}`;
      openPngExportModal({
        title: 'Экспорт таблицы игры в PNG',
        description: `Таблица игры «${gameTitle(located.game, located.index)}» будет сохранена как изображение.`,
        onExport: ({ theme }) => {
          const rows = located.game.players.map(player => ({ nick: player.nick, role: player.role, total: player.score }));
          exportTableImage(gameTitle(located.game, located.index), rows, pngFilename(t.name, located.series.name, gameLabel), { theme, kind: 'game' });
          return true;
        }
      });
    });

    app.querySelectorAll('[data-action="adjustment"]').forEach(input => {
      input.addEventListener('keydown', event => {
        if (event.key === 'Enter') {
          event.preventDefault();
          input.blur();
        }
      });
      input.addEventListener('change', () => {
        const value = Math.max(0, round2(toNumber(input.value, 0)));
        input.value = value;
        if (!t.adjustments) t.adjustments = {};
        const key = input.dataset.player;
        if (!t.adjustments[key]) t.adjustments[key] = { nick: key, compensation: 0, penalty: 0 };
        t.adjustments[key][input.dataset.kind] = Math.max(0, value);
        saveState();
        renderApp();
      });
    });

    on('[data-action="export-final-csv"]', () => {
      const rows = standingsFor(t).rows;
      if (!rows.length) return showToast('В итоговой таблице пока нет игроков', { type: 'error' });
      downloadText(exportFinalCsv(t), csvFilename(t.name, 'Итоговая таблица'), 'text/csv;charset=utf-8');
      showToast('CSV итоговой таблицы сохранён', { type: 'success' });
    });
    on('[data-action="copy-final-table"]', () => {
      const rows = standingsFor(t).rows;
      if (!rows.length) return showToast('В итоговой таблице пока нет игроков', { type: 'error' });
      copyTableText(finalTableText(t), 'Итоговая таблица скопирована — вставьте её в Excel');
    });
    on('[data-action="export-final-image"]', () => {
      const rows = standingsFor(t).rows;
      if (!rows.length) return showToast('В итоговой таблице пока нет игроков', { type: 'error' });
      openPngExportModal({
        title: 'Экспорт итоговой таблицы в PNG',
        description: 'Выберите диапазон мест и тему изображения. Чтобы сохранить всю таблицу, оставьте диапазон без изменений.',
        extraHtml: `<div class="field export-range">
          <span class="field__label">Диапазон мест</span>
          <div class="form-grid-2">
            <label class="field"><span>С места</span><input class="input" type="number" name="from" min="1" max="${rows.length}" step="1" inputmode="numeric" value="1"></label>
            <label class="field"><span>По место</span><input class="input" type="number" name="to" min="1" max="${rows.length}" step="1" inputmode="numeric" value="${rows.length}"></label>
          </div>
        </div>`,
        onExport: ({ modal, theme }) => {
          const fromValue = modal.querySelector('[name="from"]').value;
          const toValue = modal.querySelector('[name="to"]').value;
          const from = Number(fromValue);
          const to = Number(toValue);
          if (!fromValue || !toValue || !Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to > rows.length || from > to) {
            showToast(`Укажите диапазон мест от 1 до ${rows.length}`, { type: 'error' });
            return false;
          }
          const range = from === 1 && to === rows.length ? '' : ` — места ${from}–${to}`;
          const title = `Итоговая таблица${range}`;
          exportTableImage(title, rows.slice(from - 1, to), pngFilename(t.name, title), { theme, kind: 'standings' });
          showToast('PNG итоговой таблицы сохранён', { type: 'success' });
          return true;
        }
      });
    });

    const nominationContext = () => {
      const series = t.series.find(item => item.id === state.ui.nomSeries[t.id]) || t.series[0] || null;
      const scope = state.ui.nomScope === 'series' && series ? 'series' : 'all';
      const scopeLabel = scope === 'series' ? `По серии ${series.name}` : 'По всему турниру';
      const { nominations } = nominationsFor(t, series?.id, scope);
      return { series, scope, scopeLabel, nominations };
    };
    on('[data-action="choose-nom-scope"]', event => {
      state.ui.nomScope = event.currentTarget.dataset.value === 'series' ? 'series' : 'all';
      saveState();
      renderApp();
    });
    on('[data-action="choose-nom-series"]', event => {
      state.ui.nomSeries[t.id] = event.currentTarget.dataset.value;
      state.ui.nomScope = 'series';
      saveState();
      renderApp();
    });
    on('[data-action="toggle-nominations"]', event => {
      const key = `${t.id}:${event.currentTarget.dataset.role}`;
      state.ui.nomExpanded[key] = !state.ui.nomExpanded[key];
      renderApp();
    });
    app.querySelectorAll('.nom-dropdown').forEach(dropdown => dropdown.addEventListener('toggle', () => {
      if (dropdown.open) document.querySelectorAll('.nom-dropdown[open]').forEach(other => { if (other !== dropdown) other.open = false; });
    }));
    on('[data-action="export-nominations-csv"]', () => {
      const context = nominationContext();
      if (!context.nominations.length) return showToast('Нет данных для экспорта номинаций', { type: 'error' });
      downloadText(exportNominationsCsv(t, context.series?.id, context.scope), csvFilename(t.name, 'Номинации', context.scopeLabel), 'text/csv;charset=utf-8');
      showToast('CSV номинаций сохранён', { type: 'success' });
    });
    on('[data-action="export-nominations-image"]', () => {
      const context = nominationContext();
      if (!context.nominations.length) return showToast('Нет данных для экспорта номинаций', { type: 'error' });
      openPngExportModal({
        title: 'Экспорт номинаций в PNG',
        description: `${context.scopeLabel}. В каждом ролевом блоке можно сохранить топ-10 или топ-3 игрока.`,
        extraHtml: `<label class="field export-top">
          <span class="field__label">Сколько мест в каждом блоке</span>
          <select class="input" name="topN">
            <option value="10" selected>Топ-10</option>
            <option value="3">Топ-3</option>
          </select>
        </label>`,
        onExport: ({ modal, theme }) => {
          const top = modal.querySelector('[name="topN"]')?.value === '3' ? 3 : 10;
          exportNominationsImage(t.name, context.scopeLabel, context.nominations, { theme, top });
          showToast('PNG номинаций сохранён', { type: 'success' });
          return true;
        }
      });
    });

    const renameInput = app.querySelector('[data-rename-input]');
    if (renameInput) {
      renameInput.focus();
      renameInput.select();
    }
  }

  /* ======================================================================
     Экспорт CSV
     ====================================================================== */

  function csvEscape(value) {
    const text = String(value ?? '');
    return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  function csvNumber(value) {
    const v = round2(value);
    return v.toFixed(2).replace('.', ',');
  }

  function csvRows(lines) {
    return '\uFEFF' + lines.map(row => row.map(csvEscape).join(';')).join('\r\n');
  }

  function csvFilename(...parts) {
    const base = parts.map(part => String(part).replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean).join(' — ') || 'Экспорт';
    return `${base}.csv`;
  }

  function exportGameCsv(game) {
    const lines = [['№', 'Игрок', 'Роль', 'Итог']];
    game.players.forEach((player, index) => lines.push([index + 1, player.nick, ROLES[player.role]?.label || player.role, csvNumber(player.score)]));
    return csvRows(lines);
  }

  function excelRows(rows) {
    return rows.map(row => row.map(value => String(value ?? '').replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\r\n');
  }

  function gameTableText(game) {
    const rows = [['№', 'Игрок', 'Роль', 'Итог']];
    game.players.forEach((player, index) => rows.push([index + 1, player.nick, ROLES[player.role]?.label || player.role, csvNumber(player.score)]));
    return excelRows(rows);
  }

  function seriesTableText(tournament, series) {
    const games = series.games || [];
    const rows = [['№', 'Игрок', 'Игры', 'Победы', 'Средний итог', 'Сумма итогов', ...games.flatMap((game, index) => [`Игра ${index + 1} · балл`, `Игра ${index + 1} · роль`])]];
    standingsFor(tournament, series.id).rows.forEach(row => {
      const byNick = new Map(games.map(game => [game.id, game.players.find(player => normNick(player.nick) === row.key)]));
      rows.push([
        row.place, row.nick, row.games, row.wins, csvNumber(row.avg), csvNumber(row.total),
        ...games.flatMap(game => {
          const player = byNick.get(game.id);
          return player ? [csvNumber(player.score), ROLES[player.role]?.label || player.role] : ['', ''];
        })
      ]);
    });
    return excelRows(rows);
  }

  function seriesTableHtml(tournament, series) {
    const games = series.games || [];
    const rows = standingsFor(tournament, series.id).rows;
    const headers = ['№', 'Игрок', 'Игры', 'Победы', 'Средний итог', 'Сумма итогов', ...games.flatMap((_, index) => [`Игра ${index + 1} · балл`, `Игра ${index + 1} · роль`])];
    const roleColors = { civilian: '#f5b7bd', mafia: '#c8cdd2', sheriff: '#ffe39a', don: '#c9a6f2' };
    const th = 'border:1px solid #b9b9b9;padding:5px 8px;background:#e8e8e8;font-weight:bold;';
    const td = 'border:1px solid #b9b9b9;padding:5px 8px;';
    const body = rows.map(row => {
      const cells = [row.place, row.nick, row.games, row.wins, csvNumber(row.avg), csvNumber(row.total)];
      const htmlCells = cells.map((value, index) => `<td style="${td}${index === 0 ? 'font-weight:bold;' : ''}">${escapeHtml(value)}</td>`);
      games.forEach(game => {
        const player = game.players.find(item => normNick(item.nick) === row.key);
        htmlCells.push(player
          ? `<td style="${td}text-align:right;">${escapeHtml(csvNumber(player.score))}</td><td style="${td}background:${roleColors[player.role] || '#ffffff'};">${escapeHtml(ROLES[player.role]?.label || player.role)}</td>`
          : `<td style="${td}"></td><td style="${td}"></td>`);
      });
      return `<tr>${htmlCells.join('')}</tr>`;
    }).join('');
    return `<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:11pt;"><thead><tr>${headers.map(label => `<th style="${th}">${escapeHtml(label)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>`;
  }

  function finalTableText(tournament) {
    const hasCompensation = tournament.hasCompensation === true;
    const rows = [['№', 'Игрок', 'Серий', 'Игр', 'Побед', 'Средний', 'Плюс', 'Минус', ...(hasCompensation ? ['Компенсация'] : []), 'Штраф', 'Сумма итогов']];
    standingsFor(tournament).rows.forEach(row => {
      const values = [row.place, row.nick, row.seriesCount, row.games, row.wins, csvNumber(row.avg), csvNumber(row.plus), csvNumber(row.minus)];
      if (hasCompensation) values.push(csvNumber(row.compensation));
      values.push(csvNumber(row.penalty), csvNumber(row.total));
      rows.push(values);
    });
    return excelRows(rows);
  }

  async function copyTableText(text, successMessage, html = '') {
    try {
      if (html && navigator.clipboard?.write && window.ClipboardItem && window.isSecureContext) {
        await navigator.clipboard.write([new ClipboardItem({
          'text/plain': new Blob([text], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' })
        })]);
      } else if (navigator.clipboard?.writeText && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        const copied = document.execCommand('copy');
        textarea.remove();
        if (!copied) throw new Error('clipboard unavailable');
      }
      showToast(successMessage, { type: 'success' });
    } catch (_) {
      showToast('Не удалось скопировать. Разрешите доступ к буферу обмена или скачайте CSV.', { type: 'error' });
    }
  }

  function exportSeriesCsv(tournament, selected = null) {
    const seriesId = selected?.id || state.ui.selectedSeries[tournament.id] || tournament.series[0]?.id;
    const rows = standingsFor(tournament, seriesId).rows;
    const lines = [['№', 'Игрок', 'Игры', 'Победы', 'Средний итог', 'Сумма итогов']];
    rows.forEach(row => lines.push([row.place, row.nick, row.games, row.wins, csvNumber(row.avg), csvNumber(row.total)]));
    return csvRows(lines);
  }

  function exportFinalCsv(tournament) {
    const rows = standingsFor(tournament).rows;
    const hasCompensation = tournament.hasCompensation === true;
    const lines = [['№', 'Игрок', 'Серий', 'Игр', 'Побед', 'Средний', 'Плюс', 'Минус', ...(hasCompensation ? ['Компенсация'] : []), 'Штраф', 'Сумма итогов']];
    rows.forEach(row => {
      const values = [row.place, row.nick, row.seriesCount, row.games, row.wins, csvNumber(row.avg), csvNumber(row.plus), csvNumber(row.minus)];
      if (hasCompensation) values.push(csvNumber(row.compensation));
      values.push(csvNumber(row.penalty), csvNumber(row.total));
      lines.push(values);
    });
    return csvRows(lines);
  }

  function exportTournamentCsv(tournament) {
    const rows = [['Серия', '№ игры', 'ID игры', 'Дата', 'Победитель', 'Судья', '№ игрока', 'Игрок', 'Роль', 'Итог', 'Коэффициент']];
    tournament.series.forEach((series, seriesIndex) => series.games.forEach((game, gameIndex) => game.players.forEach((player, playerIndex) => {
      rows.push([series.name || `Серия ${seriesIndex + 1}`, gameIndex + 1, game.externalId, series.dateHeld, WINNERS[game.winner]?.label || game.winner, game.judge, playerIndex + 1, player.nick, ROLES[player.role]?.label || player.role, csvNumber(player.score), csvNumber(series.multiplier || 1)]);
    })));
    return csvRows(rows);
  }

  function exportNominationsCsv(tournament, seriesId, scope) {
    const { nominations } = nominationsFor(tournament, seriesId, scope === 'series' ? 'series' : 'all');
    const lines = [['Роль', 'Место', 'Игрок', 'Балл номинации', 'Побед', 'Игр']];
    for (const role of ROLE_ORDER) {
      const items = nominations.filter(item => item.role === role).sort((a, b) => a.rank - b.rank);
      items.forEach((item, index) => lines.push([ROLES[role].nom, index + 1, item.nick, csvNumber(item.balance), item.wins, item.games]));
    }
    return csvRows(lines);
  }

  function downloadText(text, filename, type) {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ======================================================================
     Экспорт PNG
     ====================================================================== */

  function pngFilename(...parts) {
    const name = parts.map(part => String(part).replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/g, '') || 'Без названия').join(' — ');
    return `${name}.png`;
  }

  const PNG_THEMES = {
    dark: {
      bg: '#16131c', panel: '#201b28', panelAlt: '#1d1925', border: '#554735',
      title: '#f5eee4', text: '#f5eee4', muted: '#d3c8bc', faint: '#a99e96',
      accent: '#e4b56b', pos: '#86d6b3', neg: '#f29295', zero: '#c9beb4',
      gold: '#d5a94e', silver: '#a1abbb', bronze: '#b9794c', onMedal: '#251a0a'
    },
    light: {
      bg: '#f6efe4', panel: '#fffdf9', panelAlt: '#f8f2e8', border: '#d9c8ae',
      title: '#241a15', text: '#2a1f18', muted: '#5f5448', faint: '#8a7d72',
      accent: '#9d671c', pos: '#1c7c59', neg: '#b53b3d', zero: '#6c625a',
      gold: '#d5a94e', silver: '#a1abbb', bronze: '#b9794c', onMedal: '#251a0a'
    }
  };

  const PNG_FONTS = {
    display: '"Playfair Display", Georgia, "Times New Roman", serif',
    body: '"Manrope", "Segoe UI", system-ui, sans-serif'
  };

  function fitCanvasText(ctx, text, maxWidth) {
    const value = String(text ?? '');
    if (maxWidth <= 0) return '';
    if (ctx.measureText(value).width <= maxWidth) return value;
    let lo = 0, hi = value.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (ctx.measureText(value.slice(0, mid) + '…').width <= maxWidth) lo = mid;
      else hi = mid - 1;
    }
    return value.slice(0, Math.max(0, lo)).trimEnd() + '…';
  }

  function scoreInk(palette, value) {
    const v = round2(value);
    return v > 0 ? palette.pos : v < 0 ? palette.neg : palette.zero;
  }

  function saveCanvasPng(canvas, filename) {
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function exportNominationsImage(tournamentName, scope, nominations, { theme = 'dark', top = 10 } = {}) {
    const palette = PNG_THEMES[theme === 'light' ? 'light' : 'dark'];
    const limit = top === 3 ? 3 : 10;
    const groups = ROLE_ORDER.map(role => ({
      role,
      items: nominations.filter(item => item.role === role).sort((a, b) => a.rank - b.rank).slice(0, limit)
    }));
    const rowHeight = 40, panelWidth = 520, gap = 20, margin = 32, headHeight = 64;
    const panelHeight = group => headHeight + Math.max(group.items.length, 1) * rowHeight + 10;
    const firstHeight = Math.max(panelHeight(groups[0]), panelHeight(groups[1]));
    const secondHeight = Math.max(panelHeight(groups[2]), panelHeight(groups[3]));
    const canvas = document.createElement('canvas');
    canvas.width = margin * 2 + panelWidth * 2 + gap;
    canvas.height = 122 + firstHeight + gap + secondHeight + margin;
    const ctx = canvas.getContext('2d');
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = palette.accent;
    ctx.font = `800 12px ${PNG_FONTS.body}`;
    ctx.fillText(`НОМИНАЦИИ · ТОП-${limit}`, margin, 36);
    ctx.fillStyle = palette.title;
    ctx.font = `700 32px ${PNG_FONTS.display}`;
    ctx.fillText(fitCanvasText(ctx, 'Номинации', canvas.width - margin * 2), margin, 74);
    ctx.fillStyle = palette.muted;
    ctx.font = `600 15px ${PNG_FONTS.body}`;
    const subtitle = `${tournamentName} — ${scope}`;
    ctx.fillText(fitCanvasText(ctx, subtitle, canvas.width - margin * 2), margin, 100);

    groups.forEach((group, index) => {
      const x = margin + (index % 2) * (panelWidth + gap);
      const topY = 122 + (index >= 2 ? firstHeight + gap : 0);
      const height = index < 2 ? firstHeight : secondHeight;
      ctx.fillStyle = palette.panel;
      ctx.beginPath();
      ctx.roundRect(x, topY, panelWidth, height, 18);
      ctx.fill();
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      const def = ROLES[group.role];
      ctx.fillStyle = palette.accent;
      ctx.font = `800 11px ${PNG_FONTS.body}`;
      ctx.fillText(def.label.toUpperCase(), x + 22, topY + 28);
      ctx.fillStyle = palette.title;
      ctx.font = `700 24px ${PNG_FONTS.display}`;
      ctx.fillText(fitCanvasText(ctx, def.nom, panelWidth - 44), x + 22, topY + 52);

      if (!group.items.length) {
        ctx.fillStyle = palette.faint;
        ctx.font = `600 14px ${PNG_FONTS.body}`;
        ctx.fillText('Нет данных', x + 22, topY + headHeight + 28);
        return;
      }

      group.items.forEach((item, i) => {
        const rowTop = topY + headHeight + i * rowHeight;
        const centerY = rowTop + rowHeight / 2;
        if (i < 3) {
          ctx.fillStyle = i === 0 ? palette.gold : i === 1 ? palette.silver : palette.bronze;
          ctx.beginPath();
          ctx.arc(x + 22 + 13, centerY, 13, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = palette.onMedal;
          ctx.font = `800 12px ${PNG_FONTS.body}`;
          ctx.textAlign = 'center';
          ctx.fillText(String(i + 1), x + 22 + 13, centerY + 4);
          ctx.textAlign = 'left';
        }
        if (i > 0) {
          ctx.strokeStyle = palette.border;
          ctx.globalAlpha = 0.45;
          ctx.beginPath();
          ctx.moveTo(x + 22, rowTop + 0.5);
          ctx.lineTo(x + panelWidth - 22, rowTop + 0.5);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        ctx.fillStyle = palette.text;
        ctx.font = `700 15px ${PNG_FONTS.body}`;
        ctx.fillText(fitCanvasText(ctx, item.nick, panelWidth - 46 - 86 - 26), x + 22 + 34, centerY - 1);
        ctx.fillStyle = palette.faint;
        ctx.font = `600 11px ${PNG_FONTS.body}`;
        ctx.fillText(`${item.wins} побед · ${item.games} игр`, x + 22 + 34, centerY + 14);
        ctx.fillStyle = scoreInk(palette, item.balance);
        ctx.font = `800 17px ${PNG_FONTS.body}`;
        ctx.textAlign = 'right';
        ctx.fillText(fmtNum(item.balance), x + panelWidth - 22, centerY + 5);
        ctx.textAlign = 'left';
      });
    });

    saveCanvasPng(canvas, pngFilename(tournamentName, 'Номинации', scope, `топ-${limit}`));
  }

  function exportTableImage(title, rows, filename, { theme = 'dark', kind = 'standings' } = {}) {
    const palette = PNG_THEMES[theme === 'light' ? 'light' : 'dark'];
    const isGame = kind === 'game';
    const width = 1100, margin = 40, rowHeight = 46, top = 126;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = top + Math.max(rows.length, 1) * rowHeight + 34;
    const ctx = canvas.getContext('2d');
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = palette.accent;
    ctx.font = `800 12px ${PNG_FONTS.body}`;
    ctx.fillText((isGame ? 'Таблица игры' : 'Турнирная таблица').toUpperCase(), margin, 40);
    ctx.fillStyle = palette.title;
    ctx.font = `700 30px ${PNG_FONTS.display}`;
    ctx.fillText(fitCanvasText(ctx, title, width - margin * 2), margin, 80);

    const columns = isGame
      ? [
          { label: '№', x: 56, align: 'center' },
          { label: 'Игрок', x: 100, align: 'left' },
          { label: 'Роль', x: 700, align: 'left' },
          { label: 'Итог', x: width - margin, align: 'right' }
        ]
      : [
          { label: '№', x: 56, align: 'center' },
          { label: 'Игрок', x: 100, align: 'left' },
          { label: 'Игр', x: 610, align: 'right' },
          { label: 'Побед', x: 710, align: 'right' },
          { label: 'Средний', x: 830, align: 'right' },
          { label: 'Сумма итогов', x: width - margin, align: 'right' }
        ];
    ctx.font = `800 11px ${PNG_FONTS.body}`;
    ctx.fillStyle = palette.accent;
    columns.forEach(col => {
      ctx.textAlign = col.align;
      ctx.fillText(col.label.toUpperCase(), col.x, 108);
    });
    ctx.textAlign = 'left';

    rows.forEach((row, i) => {
      const y = top + i * rowHeight;
      const centerY = y + rowHeight / 2;
      ctx.fillStyle = i % 2 ? palette.panelAlt : palette.panel;
      ctx.beginPath();
      ctx.roundRect(24, y + 2, width - 48, rowHeight - 4, 10);
      ctx.fill();
      if (i === 0 && !isGame) {
        ctx.strokeStyle = palette.border;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      const place = row.place ?? i + 1;
      if (place <= 3) {
        ctx.fillStyle = place === 1 ? palette.gold : place === 2 ? palette.silver : palette.bronze;
        ctx.beginPath();
        ctx.arc(56, centerY, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = palette.onMedal;
        ctx.font = `800 12px ${PNG_FONTS.body}`;
        ctx.textAlign = 'center';
        ctx.fillText(String(place), 56, centerY + 4);
        ctx.textAlign = 'left';
      } else {
        ctx.fillStyle = palette.faint;
        ctx.font = `700 13px ${PNG_FONTS.body}`;
        ctx.textAlign = 'center';
        ctx.fillText(String(place), 56, centerY + 4);
        ctx.textAlign = 'left';
      }

      ctx.fillStyle = palette.text;
      ctx.font = `700 15px ${PNG_FONTS.body}`;
      const nickMax = isGame ? 540 : 430;
      ctx.fillText(fitCanvasText(ctx, row.nick || 'Без ника', nickMax), 100, centerY + 5);

      if (isGame) {
        ctx.fillStyle = palette.muted;
        ctx.font = `600 14px ${PNG_FONTS.body}`;
        ctx.fillText(ROLES[row.role]?.label || '—', 700, centerY + 5);
        ctx.fillStyle = scoreInk(palette, row.total ?? 0);
        ctx.font = `800 16px ${PNG_FONTS.body}`;
        ctx.textAlign = 'right';
        ctx.fillText(fmtNum(row.total ?? 0), width - margin, centerY + 5);
        ctx.textAlign = 'left';
        return;
      }

      ctx.fillStyle = palette.muted;
      ctx.font = `600 14px ${PNG_FONTS.body}`;
      ctx.textAlign = 'right';
      ctx.fillText(String(row.games ?? 0), 610, centerY + 5);
      ctx.fillText(String(row.wins ?? 0), 710, centerY + 5);
      ctx.fillText(fmtNum(row.avg ?? 0, { plus: false }), 830, centerY + 5);
      ctx.fillStyle = scoreInk(palette, row.total ?? 0);
      ctx.font = `800 16px ${PNG_FONTS.body}`;
      ctx.fillText(fmtNum(row.total ?? 0), width - margin, centerY + 5);
      ctx.textAlign = 'left';
    });

    if (!rows.length) {
      ctx.fillStyle = palette.faint;
      ctx.font = `600 15px ${PNG_FONTS.body}`;
      ctx.fillText('Нет данных для отображения', margin, top + 30);
    }

    saveCanvasPng(canvas, filename);
  }

  init();
})();
