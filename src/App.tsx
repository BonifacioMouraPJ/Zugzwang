import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { BoonIcon } from './game/boons';
import { Game, type Banner as BannerData, type UiState } from './game/game';
import { BOARDS_PER_CAMPAIGN, LEVELS_PER_BOARD, levelComposition, levelDef, levelIsBoss, roman } from './game/nights';
import { ICON_PATHS, PIECE_PATHS } from './game/pieces';
import type { ScoreEntry } from './game/storage';
import type { PieceType } from './game/types';

const NO_SUB = (): (() => void) => () => {};
const NO_SNAP = (): UiState | null => null;
const PIECE_NAMES: Record<PieceType, string> = { p: 'peão', n: 'cavalo', b: 'bispo', r: 'torre', q: 'dama', k: 'rei' };

function Glyph({ icon, className }: { icon: BoonIcon | PieceType; className?: string }) {
  const d = (PIECE_PATHS as Record<string, string>)[icon] ?? ICON_PATHS[icon] ?? '';
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <path d={d} fill="currentColor" />
    </svg>
  );
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button className={`toggle ${on ? 'on' : ''}`} role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <span className="knob" />
      {label}
    </button>
  );
}

function Scores({ scores, highlight }: { scores: ScoreEntry[]; highlight: number }) {
  return (
    <div className="scores">
      <div className="label">Os caídos</div>
      <ol>
        {scores.slice(0, 5).map((s, i) => (
          <li key={`${s.date}-${i}`} className={i === highlight ? 'me' : ''}>
            <span className="rank">{i + 1}</span>
            <span className="nm">{s.name}</span>
            <span className="nt">Noite {roman(s.night)}</span>
            <span className="sc">{s.score.toLocaleString()}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Banner({ banner }: { banner: BannerData | null }) {
  const [shown, setShown] = useState<BannerData | null>(banner);
  useEffect(() => {
    if (banner) setShown(banner);
  }, [banner]);
  if (!shown) return null;
  return (
    <div key={shown.key} className={`banner ${shown.kind} ${banner ? 'in' : 'out'}`}>
      <div className="banner-title">{shown.title}</div>
      <div className="banner-sub">{shown.subtitle}</div>
    </div>
  );
}

function Hud({ ui, game, timerRef }: { ui: UiState; game: Game; timerRef: React.RefObject<HTMLDivElement | null> }) {
  return (
    <>
      <div className="hud-night">
        <div className="label">Nível {roman(ui.level)}{ui.stages > 1 ? ` · Etapa ${ui.stage}/${ui.stages}` : ''}</div>
        <div className="night-num">{roman(ui.night)}</div>
        <div className="horde">
          <div className="label">A horda</div>
          <div className="horde-icons">
            {ui.horde.map((t, i) => (
              <Glyph key={i} icon={t} className={t === 'k' ? 'boss' : undefined} />
            ))}
            {ui.horde.length === 0 && <span className="none">—</span>}
          </div>
          {ui.approaching.length > 0 && <div className="approaching">Na margem: {ui.approaching.map((t, i) => <Glyph key={i} icon={t} />)}</div>}
        </div>
        <div className="court">
          <div className="label">A tua corte</div>
          <div className="court-icons">
            {ui.army.map((t, i) => (
              <Glyph key={i} icon={t} />
            ))}
          </div>
        </div>
      </div>
      <div className="hud-score">
        <div className="score-block">
          <div className="label">Pontuação</div>
          <div className="score-num">{ui.score.toLocaleString()}</div>
          <div className="best">Recorde {ui.best.toLocaleString()}</div>
        </div>
        <div className={`mult ${ui.mult > 1 ? 'hot' : ''}`} title="Combo multiplier">
          ×{ui.mult}
        </div>
        <div className="hud-actions">
          <button onClick={() => game.togglePause()} aria-label="Pausa">
            <svg viewBox="0 0 16 16">
              <path d="M3 2h4v12H3zM9 2h4v12H9z" fill="currentColor" />
            </svg>
          </button>
          <button onClick={() => game.setSetting('sound', !ui.settings.sound)} aria-label="Som">
            <svg viewBox="0 0 16 16">
              <path d="M2 6h3l4-3v10l-4-3H2z" fill="currentColor" />
              {ui.settings.sound ? <path d="M11 5.5a3.5 3.5 0 0 1 0 5" fill="none" stroke="currentColor" strokeWidth="1.4" /> : <path d="M11 6l4 4M15 6l-4 4" stroke="currentColor" strokeWidth="1.4" />}
            </svg>
          </button>
        </div>
      </div>
      <div className="hud-status">
        <div className={`candle ${ui.timerOn ? 'on' : ''}`}>
          <div className="candle-bar" ref={timerRef} />
        </div>
        <div className={`status ${ui.inCheck ? 'danger' : ''}`}>{ui.status}</div>
      </div>
    </>
  );
}

function Title({ ui, game }: { ui: UiState; game: Game }) {
  return (
    <div className="overlay title">
      <div className="title-inner">
        <div className="kicker">um horror de xadrez</div>
        <h1 className="logo">ZUGZWANG</h1>
        <p className="tagline">Tens de jogar. A escuridão joga contigo.</p>
        <button className="btn primary" onClick={() => game.showLevels()}>
          Escolher nível <span className="key">Enter</span>
        </button>
        <div className="title-row">
          <button className="btn ghost" onClick={() => game.setHelp(true)}>
            Como jogar
          </button>
          <Toggle label="Vela" on={ui.settings.timer} onChange={(v) => game.setSetting('timer', v)} />
          <Toggle label="Som" on={ui.settings.sound} onChange={(v) => game.setSetting('sound', v)} />
        </div>
        {typeof navigator !== 'undefined' && /android|iphone|ipad|ipod/i.test(navigator.userAgent) && <InstallHint />}
        {ui.scores.length > 0 && <Scores scores={ui.scores} highlight={-1} />}
      </div>
    </div>
  );
}

function LevelSelect({ ui, game }: { ui: UiState; game: Game }) {
  const [selectedBoard, setSelectedBoard] = useState(Math.min(BOARDS_PER_CAMPAIGN, Math.ceil(ui.level / LEVELS_PER_BOARD)));
  const boardStart = (selectedBoard - 1) * LEVELS_PER_BOARD + 1;
  const currentBoardUnlocked = boardStart <= ui.levelProgress.unlocked;
  const boardProgress = Math.max(0, Math.min(LEVELS_PER_BOARD, ui.levelProgress.unlocked - boardStart + 1));
  const boardDef = levelDef(boardStart);
  return (
    <div className="overlay levels">
      <div className="panel level-panel">
        <div className="kicker">Mapa da campanha</div>
        <h2>Escolhe um tabuleiro</h2>
        <p className="level-intro">Cada tabuleiro tem 64 níveis, um por casa. Os primeiros sete ensinam os movimentos peça a peça; depois a dificuldade cresce a cada desafio.</p>
        <div className="world-tabs" role="tablist" aria-label="Tabuleiros da campanha">
          {Array.from({ length: BOARDS_PER_CAMPAIGN }, (_, index) => {
            const board = index + 1;
            const firstLevel = index * LEVELS_PER_BOARD + 1;
            const accessible = firstLevel <= ui.levelProgress.unlocked;
            const active = selectedBoard === board;
            return (
              <button key={board} role="tab" aria-selected={active} className={`world-tab ${active ? 'active' : ''} ${accessible ? '' : 'locked'}`} disabled={!accessible} onClick={() => setSelectedBoard(board)}>
                <span>Tabuleiro {roman(board)}</span>
                <small>{accessible ? levelDef(firstLevel).name.split(' · ')[0] : 'Bloqueado'}</small>
              </button>
            );
          })}
        </div>
        <div className="board-heading">
          <div>
            <div className="label">TABULEIRO {roman(selectedBoard)} · 64 NÍVEIS</div>
            <strong>{boardDef.name.split(' · ')[0]}</strong>
          </div>
          <span>{boardProgress}/64 casas abertas</span>
        </div>
        <div className={`chess-level-grid ${currentBoardUnlocked ? '' : 'board-locked'}`} role="grid" aria-label={`Níveis do Tabuleiro ${roman(selectedBoard)}`}>
          {Array.from({ length: LEVELS_PER_BOARD }, (_, index) => {
            const row = Math.floor(index / 8);
            const col = index % 8;
            const id = boardStart + index;
            const file = String.fromCharCode(65 + col);
            const rank = 8 - row;
            const unlocked = id <= ui.levelProgress.unlocked;
            const completed = ui.levelProgress.completed.includes(id);
            const current = id === ui.levelProgress.unlocked;
            const preview = levelComposition(id);
            if (levelIsBoss(id)) preview.push('k');
            const previewText = ` · inimigos: ${preview.map((type) => PIECE_NAMES[type]).join(', ')}`;
            return (
              <button key={id} role="gridcell" className={`square-level ${(row + col) % 2 ? 'dark-square' : 'light-square'} ${unlocked ? 'unlocked' : 'locked'} ${completed ? 'completed' : ''} ${current ? 'current' : ''} ${preview.length ? 'tutorial-square' : ''}`} disabled={!unlocked} aria-label={`Casa ${file}${rank}, nível ${index + 1}${completed ? ', concluído' : unlocked ? ', disponível' : ', bloqueado'}${previewText}`} title={`Nível ${index + 1} · ${file}${rank}${previewText}`} onClick={() => game.startLevel(id)}>
                <span className="square-coordinate">{file}{rank}</span>
                <span className="square-number">{String(index + 1).padStart(2, '0')}</span>
                <span className="square-preview">{preview.slice(0, 2).map((type, i) => <Glyph key={i} icon={type} />)}{preview.length > 2 && <small>+{preview.length - 2}</small>}</span>
                {completed ? <span className="square-state" aria-hidden="true">✓</span> : !unlocked ? <span className="square-state" aria-hidden="true">×</span> : null}
              </button>
            );
          })}
        </div>
        <p className="level-intro">Cada casa mostra a formação inimiga prevista. As peças novas aparecem primeiro sozinhas; depois entram combinações, reforços e o Rei Negro.</p>
        <div className="board-legend"><span><i className="legend-current" /> Próximo desafio</span><span><i className="legend-done" /> Concluído</span><span><i className="legend-locked" /> Bloqueado</span></div>
        <button className="btn ghost" onClick={() => game.quitToTitle()}>Voltar ao menu</button>
      </div>
    </div>
  );
}

function InstallHint() {
  const isApple = /iphone|ipad|ipod/i.test(navigator.userAgent);
  return (
    <p className="install-hint">
      {isApple
        ? 'Para instalar: toca em Partilhar e escolhe “Adicionar ao ecrã principal”.'
        : 'Podes instalar este jogo pelo menu do navegador: “Instalar aplicação” ou “Adicionar ao ecrã inicial”.'}
    </p>
  );
}

function Reward({ ui, game }: { ui: UiState; game: Game }) {
  const preparation = ui.phase === 'prepare';
  return (
    <div className="overlay reward">
      <div className="panel">
        <div className="kicker">{preparation ? `Preparação · Nível ${ui.level}` : 'Aurora'}</div>
        <h2>{preparation ? 'Escolhe a tua dádiva inicial' : ui.picks > 1 ? 'Escolhe duas dádivas' : 'Escolhe uma dádiva'}</h2>
        {preparation && <p className="level-intro">Levas apenas uma ajuda para este nível. As outras dádivas terão de ser conquistadas durante a partida.</p>}
        <div className="cards">
          {ui.rewards?.map((b, i) => (
            <button key={b.id} className="card" onClick={() => game.chooseBoon(i)}>
              <span className="card-key">{i + 1}</span>
              <Glyph icon={b.icon} className="card-icon" />
              <span className="card-text">
                <span className="card-name">{b.name}</span>
                <span className="card-desc">{b.desc}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function GameOver({ ui, game }: { ui: UiState; game: Game }) {
  const r = ui.result;
  if (!r) return null;
  return (
    <div className={`overlay over ${r.reason.startsWith('Xeque-mate') ? 'checkmate' : ''}`}>
      <div className="panel">
        <div className="kicker">{r.newBest ? 'Novo recorde — a escuridão lembra-se de ti' : r.reason}</div>
        <h2 className="blood">{r.reason.startsWith('Xeque-mate') ? 'XEQUE-MATE' : r.reason.startsWith('ZUGZWANG') ? 'ZUGZWANG' : 'O REI CAIU'}</h2>
        <div className="stats">
          <div>
            <b>{r.score.toLocaleString()}</b>
            <span>pontos</span>
          </div>
          <div>
            <b>{roman(ui.level)}</b>
            <span>nível</span>
          </div>
          <div>
            <b>{r.kills}</b>
            <span>capturas</span>
          </div>
          <div>
            <b>×{Math.max(1, Math.min(8, r.bestStreak))}</b>
            <span>melhor combo</span>
          </div>
        </div>
        <label className="name">
          Nome
          <input value={ui.name} maxLength={12} spellCheck={false} autoComplete="off" onChange={(e) => game.rename(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && game.startRun()} />
        </label>
        {ui.scores.length > 0 && <Scores scores={ui.scores} highlight={r.rank} />}
        <div className="row">
          <button className="btn primary" onClick={() => game.startLevel(ui.level)}>
            Tentar novamente <span className="key">R</span>
          </button>
          <button className="btn ghost" onClick={() => game.closeResult()}>
            Níveis
          </button>
        </div>
      </div>
    </div>
  );
}

function Pause({ ui, game }: { ui: UiState; game: Game }) {
  return (
    <div className="overlay pause">
      <div className="panel small">
        <h2>Jogo em pausa</h2>
        <button className="btn primary" onClick={() => game.togglePause()}>
          Continuar <span className="key">Esc</span>
        </button>
        <button className="btn" onClick={() => game.startRun()}>
          Recomeçar <span className="key">R</span>
        </button>
        <button className="btn" onClick={() => game.setHelp(true)}>
          Como jogar
        </button>
        <div className="toggles">
          <Toggle label="Som" on={ui.settings.sound} onChange={(v) => game.setSetting('sound', v)} />
          <Toggle label="Vela" on={ui.settings.timer} onChange={(v) => game.setSetting('timer', v)} />
          <Toggle label="Abanar ecrã" on={ui.settings.shake} onChange={(v) => game.setSetting('shake', v)} />
        </div>
        <button className="btn ghost" onClick={() => game.quitToTitle()}>
          Voltar ao menu
        </button>
      </div>
    </div>
  );
}

function Help({ game }: { game: Game }) {
  return (
    <div className="overlay help">
      <div className="panel">
        <div className="kicker">Guia de sobrevivência</div>
        <h2>Como sobreviver</h2>
        <ul className="rules">
          <li>
            <b>Move como no xadrez.</b> Toca numa peça e depois numa casa iluminada. Toca noutra peça para a selecionar ou arrasta-a.
          </li>
          <li>
            <b>A escuridão responde.</b> Depois de cada jogada, cada peça inimiga tenta avançar uma vez.
          </li>
          <li>
            <b>Protege o teu Rei.</b> Se ficar em xeque, resolve o ataque na tua jogada seguinte. Se não houver saída, é xeque-mate.
          </li>
          <li>
            <b>Combo.</b> Captura em jogadas seguidas para aumentar o multiplicador, até ×8.
          </li>
          <li>
            <b>A vela é opcional.</b> Quando se apaga, a horda joga duas vezes. Desliga-a no menu para jogar sem pressão de tempo.
          </li>
          <li>
            <b>Capturas rápidas.</b> Capturar nos primeiros 2,5 segundos dá 50% mais pontos.
          </li>
          <li>
            <b>Sem jogadas legais?</b> É zugzwang: perdes a jogada, a horda avança e depois tentas novamente.
          </li>
          <li>
            <b>O Rei inimigo.</b> A horda normal termina quando todos os inimigos e reforços forem derrotados. Nas noites de chefe, captura o Rei Negro.
          </li>
          <li>
            <b>Prepara uma jogada.</b> Seleciona o destino durante o movimento da horda; a jogada acontece quando chegar a tua vez.
          </li>
          <li>
            <b>As tuas peças caídas regressam</b> como inimigas. Ao derrotá-las, recuperas a peça para a tua corte na noite seguinte. A dádiva Ritual de Regresso recupera uma imediatamente.
          </li>
          <li>
            <b>O Rei Negro surge a cada três noites.</b> Só pode ser capturado quando nenhum aliado o protege. Quando fica sozinho, ajoelha-se e deixa de atacar.
          </li>
          <li>
            <b>Os peões inimigos que atravessam o tabuleiro</b> transformam-se em cavalos; a partir da Noite V, tornam-se damas.
          </li>
        </ul>
        <div className="keys"><b>Teclas:</b> setas ou WASD movem o cursor · Espaço/Enter selecionam ou preparam jogada · Tab troca de peça · Esc pausa · M ativa/desativa o som · R recomeça</div>
        <button className="btn primary" onClick={() => game.setHelp(false)}>
          Fechar guia
        </button>
      </div>
    </div>
  );
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<HTMLDivElement>(null);
  const hudRef = useRef<HTMLDivElement>(null);
  const [game, setGame] = useState<Game | null>(null);
  const ui = useSyncExternalStore(game ? game.subscribe : NO_SUB, game ? game.getSnapshot : NO_SNAP);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const g = new Game(canvas);
    (window as unknown as { __zugzwang?: Game }).__zugzwang = g;
    setGame(g);
    const measure = () => {
      const el = areaRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      g.setBoardArea({ left: r.left, top: r.top, width: r.width, height: r.height });
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (areaRef.current) ro.observe(areaRef.current);
    window.addEventListener('resize', measure);
    let last = -2;
    g.onFrame = (frac, sx, sy) => {
      const bar = timerRef.current;
      if (bar) {
        if (frac !== last) {
          last = frac;
          bar.style.transform = `scaleX(${frac < 0 ? 0 : frac})`;
          bar.parentElement?.classList.toggle('urgent', frac >= 0 && frac < 0.3);
        }
      }
      const hud = hudRef.current;
      if (hud) {
        const t = sx || sy ? `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px)` : '';
        if (hud.style.transform !== t) hud.style.transform = t;
      }
    };
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
      g.destroy();
      setGame(null);
    };
  }, []);

  const playing = !!ui && ui.phase !== 'title';
  return (
    <div className="app" data-phase={ui?.phase ?? 'boot'}>
      <canvas ref={canvasRef} className="stage" />
      <div className={`hud ${playing ? 'live' : ''}`} ref={hudRef}>
        {ui && game && playing && <Hud ui={ui} game={game} timerRef={timerRef} />}
        <div className="board-area" ref={areaRef} />
      </div>
      <Banner banner={ui?.banner ?? null} />
      {ui && game && ui.phase === 'title' && <Title ui={ui} game={game} />}
      {ui && game && ui.phase === 'levels' && <LevelSelect ui={ui} game={game} />}
      {ui && game && (ui.phase === 'reward' || ui.phase === 'prepare') && ui.rewards && <Reward ui={ui} game={game} />}
      {ui && game && ui.phase === 'gameover' && <GameOver ui={ui} game={game} />}
      {ui && game && ui.paused && !ui.help && <Pause ui={ui} game={game} />}
      {ui && game && ui.help && <Help game={game} />}
    </div>
  );
}
