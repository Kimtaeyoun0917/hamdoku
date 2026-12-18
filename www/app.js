/**
 * 햄도쿠 (HamDoku) 메인 게임 컨트롤러 & GitHub 자동 업데이트(OTA + APK) 클라이언트
 */

(function () {
  const STORAGE_PROFILE_KEY = 'hamdoku_profile_v1';
  const STORAGE_SAVE_KEY = 'hamdoku_active_game_v1';
  const GITHUB_REPO = 'Kimtaeyoun0917/hamdoku';
  const REMOTE_VERSION_URLS = [
    `https://kimtaeyoun0917.github.io/hamdoku/version.json`,
    `https://raw.githubusercontent.com/${GITHUB_REPO}/main/www/version.json`
  ];

  // 간식 아이콘 모드 심볼 (1 ~ 9)
  const SNACK_ICONS = ['', '🌻', '🥜', '🧀', '🍓', '🍎', '🌽', '🥕', '🌰', '⭐'];

  // 로컬 번들 버전 정보 (version.json 로드 후 갱신)
  let localAppVersion = {
    version: '1.0.0',
    webBuild: 1,
    apkVersionCode: 1
  };

  // 유저 프로필 데이터
  let profile = loadProfile();

  // 현재 진행 중인 게임 상태
  let game = null;
  let timerInterval = null;
  let isPaused = false;
  let toastTimeout = null;
  let audioCtx = null;

  // ==================== 프로필 저장/불러오기 ====================
  function loadProfile() {
    try {
      const raw = localStorage.getItem(STORAGE_PROFILE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          seeds: typeof parsed.seeds === 'number' ? parsed.seeds : 60,
          soundOn: parsed.soundOn !== false,
          darkMode: Boolean(parsed.darkMode),
          iconMode: Boolean(parsed.iconMode),
          stages: parsed.stages || {}
        };
      }
    } catch (e) {
      console.warn('Profile load error:', e);
    }
    return {
      seeds: 60,
      soundOn: true,
      darkMode: false,
      iconMode: false,
      stages: {}
    };
  }

  function saveProfile() {
    try {
      localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(profile));
    } catch (e) {
      console.warn('Profile save error:', e);
    }
  }

  function loadSavedGame() {
    try {
      const raw = localStorage.getItem(STORAGE_SAVE_KEY);
      if (!raw) return null;
      const saved = JSON.parse(raw);
      if (saved && saved.stageId && Array.isArray(saved.board) && Array.isArray(saved.solution)) {
        return saved;
      }
    } catch (e) {
      console.warn('Saved game load error:', e);
    }
    return null;
  }

  function saveActiveGame() {
    if (!game || game.completed) {
      localStorage.removeItem(STORAGE_SAVE_KEY);
      return;
    }
    try {
      const serializable = {
        stageId: game.stage.id,
        puzzle: game.puzzle,
        board: game.board,
        solution: game.solution,
        memos: game.memos.map((s) => Array.from(s)),
        mistakes: game.mistakes,
        maxMistakes: game.maxMistakes,
        elapsedSec: game.elapsedSec,
        freeHintsLeft: game.freeHintsLeft,
        freeAutoMemoLeft: game.freeAutoMemoLeft,
        hintsUsed: game.hintsUsed
      };
      localStorage.setItem(STORAGE_SAVE_KEY, JSON.stringify(serializable));
    } catch (e) {
      console.warn('Active game save error:', e);
    }
  }

  // ==================== 귀여운 SVG 햄찌 표정 렌더러 ====================
  function getHamsterSvg(mood = 'happy') {
    let eyes = `
      <circle cx="40" cy="52" r="5" fill="#2D1E17"/>
      <circle cx="38.5" cy="50.2" r="1.8" fill="#FFF"/>
      <circle cx="68" cy="52" r="5" fill="#2D1E17"/>
      <circle cx="66.5" cy="50.2" r="1.8" fill="#FFF"/>
    `;
    let mouth = `<path d="M48 62 Q51 66 54 62 Q57 66 60 62" fill="none" stroke="#5C3A21" stroke-width="2.4" stroke-linecap="round"/>`;
    let extra = '';

    if (mood === 'star') {
      eyes = `
        <text x="33" y="57" font-size="14">⭐</text>
        <text x="61" y="57" font-size="14">⭐</text>
      `;
      mouth = `<path d="M47 61 Q54 71 61 61 Z" fill="#FF758F" stroke="#5C3A21" stroke-width="2"/>`;
    } else if (mood === 'oops') {
      eyes = `
        <path d="M35 48 L44 53 L35 57" fill="none" stroke="#2D1E17" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M73 48 L64 53 L73 57" fill="none" stroke="#2D1E17" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
      `;
      mouth = `<circle cx="54" cy="64" r="3.5" fill="#FF758F"/>`;
      extra = `<path d="M78 34 Q82 42 78 45 Q74 42 78 34 Z" fill="#60A5FA"/>`;
    } else if (mood === 'thinking') {
      eyes = `
        <circle cx="41" cy="50" r="4.8" fill="#2D1E17"/>
        <circle cx="40" cy="48.5" r="1.6" fill="#FFF"/>
        <path d="M63 51 Q68 47 73 51" fill="none" stroke="#2D1E17" stroke-width="2.6" stroke-linecap="round"/>
      `;
      mouth = `<path d="M50 63 L58 62" fill="none" stroke="#5C3A21" stroke-width="2.4" stroke-linecap="round"/>`;
      extra = `<text x="75" y="30" font-size="15">💡</text>`;
    }

    return `
      <svg viewBox="0 0 108 100" xmlns="http://www.w3.org/2000/svg">
        <circle cx="28" cy="28" r="14" fill="#D97D2B"/>
        <circle cx="28" cy="28" r="8" fill="#FFAEBC"/>
        <circle cx="80" cy="28" r="14" fill="#D97D2B"/>
        <circle cx="80" cy="28" r="8" fill="#FFAEBC"/>
        <ellipse cx="54" cy="56" rx="36" ry="32" fill="#F4A259"/>
        <circle cx="31" cy="65" r="17" fill="#FFF7EB"/>
        <circle cx="77" cy="65" r="17" fill="#FFF7EB"/>
        <ellipse cx="54" cy="66" rx="30" ry="22" fill="#FFF7EB"/>
        <path d="M54 24 L43 45 Q54 50 65 45 Z" fill="#D97D2B" opacity="0.65"/>
        <ellipse cx="30" cy="63" rx="7" ry="4.5" fill="#FF8FA3" opacity="0.7"/>
        <ellipse cx="78" cy="63" rx="7" ry="4.5" fill="#FF8FA3" opacity="0.7"/>
        ${eyes}
        <ellipse cx="54" cy="57" rx="3.5" ry="2.5" fill="#FF758F"/>
        ${mouth}
        ${extra}
      </svg>
    `;
  }

  // ==================== 효과음 (Web Audio API) ====================
  function playSound(type) {
    if (!profile.soundOn) return;
    try {
      if (!audioCtx) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return;
        audioCtx = new AudioContextClass();
      }
      if (audioCtx.state === 'suspended') {
        audioCtx.resume();
      }
      const now = audioCtx.currentTime;

      const tone = (freq, start, dur, wave = 'sine', gainVal = 0.11) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(gainVal, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(start);
        osc.stop(start + dur);
      };

      if (type === 'tap') {
        tone(540, now, 0.08, 'sine', 0.1);
      } else if (type === 'place') {
        tone(620, now, 0.09, 'triangle', 0.13);
        tone(830, now + 0.05, 0.11, 'triangle', 0.11);
      } else if (type === 'memo') {
        tone(950, now, 0.045, 'sine', 0.06);
      } else if (type === 'unit') {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          tone(f, now + i * 0.055, 0.16, 'triangle', 0.12)
        );
      } else if (type === 'error') {
        tone(250, now, 0.14, 'sawtooth', 0.09);
        tone(195, now + 0.1, 0.18, 'sawtooth', 0.09);
      } else if (type === 'hint') {
        tone(740, now, 0.1, 'sine', 0.11);
        tone(987, now + 0.08, 0.18, 'sine', 0.12);
      } else if (type === 'win') {
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
          tone(f, now + i * 0.09, 0.28, 'triangle', 0.14)
        );
      }
    } catch (e) {
      // ignore audio errors
    }
  }

  // ==================== 유틸리티 ====================
  function formatTime(sec) {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  function displaySymbol(num) {
    if (!num) return '';
    return profile.iconMode ? SNACK_ICONS[num] || String(num) : String(num);
  }

  function showToast(msg, duration = 2600) {
    const el = document.getElementById('toastMsg');
    el.textContent = msg;
    el.classList.remove('hidden');
    if (toastTimeout) clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      el.classList.add('hidden');
    }, duration);
  }

  function applyThemeAndPrefs() {
    document.body.classList.toggle('dark-mode', profile.darkMode);
    document.getElementById('themeToggleHome').textContent = profile.darkMode ? '☀️' : '🌙';
    document.getElementById('soundToggleHome').textContent = profile.soundOn ? '🔊' : '🔇';
    const symBtn = document.getElementById('symbolModeBtn');
    if (symBtn) {
      symBtn.textContent = profile.iconMode ? '123 숫자' : '🌻 아이콘';
    }
  }

  // ==================== 홈 로비 렌더링 ====================
  function getHighestRank() {
    let highest = { badgeEmoji: '🍼', hamsterTitle: '아기 햄찌' };
    for (const st of window.STAGES) {
      if (profile.stages[st.id] && profile.stages[st.id].clears > 0) {
        highest = st;
      }
    }
    return highest;
  }

  function renderHome() {
    document.getElementById('homeScreen').classList.remove('hidden');
    document.getElementById('gameScreen').classList.add('hidden');
    stopTimer();

    document.getElementById('heroMascotSvg').innerHTML = getHamsterSvg('happy');

    const rank = getHighestRank();
    document.getElementById('playerRankChip').textContent = `${rank.badgeEmoji} ${rank.hamsterTitle}`;
    document.getElementById('seedCountText').textContent = profile.seeds;

    let totalStars = 0;
    let totalClears = 0;
    let stagesClearedCount = 0;

    for (const st of window.STAGES) {
      const rec = profile.stages[st.id];
      if (rec && rec.clears > 0) {
        stagesClearedCount++;
        totalStars += rec.stars || 0;
        totalClears += rec.clears || 0;
      }
    }

    document.getElementById('totalStarsText').textContent = totalStars;
    document.getElementById('totalClearsText').textContent = totalClears;
    document.getElementById('roadmapPercentText').textContent = `${stagesClearedCount} / ${window.STAGES.length} 단계 정복`;
    document.getElementById('roadmapFill').style.width = `${Math.round((stagesClearedCount / window.STAGES.length) * 100)}%`;

    // 이어하기 버튼 표시 여부
    const saved = loadSavedGame();
    const resumeBtn = document.getElementById('resumeGameBtn');
    if (saved) {
      const st = window.STAGES.find((s) => s.id === saved.stageId);
      if (st) {
        document.getElementById('resumeBtnLabel').textContent = `▶️ [${st.tier}] ${st.name} (${formatTime(saved.elapsedSec || 0)})`;
        resumeBtn.classList.remove('hidden');
      } else {
        resumeBtn.classList.add('hidden');
      }
    } else {
      resumeBtn.classList.add('hidden');
    }

    // 6단계 카드 리스트 렌더링
    const listEl = document.getElementById('stagesList');
    listEl.innerHTML = '';

    window.STAGES.forEach((st) => {
      const rec = profile.stages[st.id] || { clears: 0, bestTime: null, stars: 0 };
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `stage-card ${rec.clears > 0 ? 'cleared' : ''}`;

      const starsStr = rec.stars > 0
        ? '⭐'.repeat(rec.stars) + '☆'.repeat(3 - rec.stars)
        : '☆☆☆';
      const bestStr = rec.bestTime !== null ? `최고기록 ${formatTime(rec.bestTime)}` : '미클리어';

      btn.innerHTML = `
        <div class="stage-badge-box">
          <span>${st.badgeEmoji}</span>
          <span class="stage-grid-tag">${st.size}×${st.size}</span>
        </div>
        <div class="stage-body">
          <div class="stage-top-line">
            <span class="tier-pill tier-${st.id}">${st.step}단계 · ${st.tier}</span>
            <span class="stage-name">${st.name}</span>
          </div>
          <div class="stage-sub">${st.subtitle}</div>
          <div class="stage-meta">
            <span>🏆 ${bestStr}</span>
            <span>🌻 보상 +${st.seedReward}</span>
          </div>
        </div>
        <div class="stage-right">
          <span class="stars-display">${starsStr}</span>
          <span class="play-chip">${rec.clears > 0 ? `${rec.clears}회 완료` : '도전!'}</span>
        </div>
      `;

      btn.addEventListener('click', () => {
        playSound('tap');
        startNewGame(st.id);
      });
      listEl.appendChild(btn);
    });
  }

  // ==================== 게임 시작 및 복원 ====================
  function startNewGame(stageId) {
    const stage = window.STAGES.find((s) => s.id === stageId) || window.STAGES[0];
    const generated = window.SudokuEngine.generatePuzzle(stage);
    const total = stage.size * stage.size;

    game = {
      stage,
      puzzle: generated.puzzle,
      board: generated.puzzle.slice(),
      solution: generated.solution,
      memos: Array.from({ length: total }, () => new Set()),
      selectedIdx: findFirstEmptyCell(generated.puzzle),
      memoMode: false,
      mistakes: 0,
      maxMistakes: stage.maxMistakes,
      elapsedSec: 0,
      history: [],
      freeHintsLeft: 3,
      freeAutoMemoLeft: 1,
      hintsUsed: 0,
      hintFocusIdx: -1,
      completed: false
    };

    saveActiveGame();
    openGameScreen(`${stage.badgeEmoji} [${stage.tier}] ${stage.desc}`, 'happy');
  }

  function resumeSavedGame() {
    const saved = loadSavedGame();
    if (!saved) return;
    const stage = window.STAGES.find((s) => s.id === saved.stageId);
    if (!stage) return;

    game = {
      stage,
      puzzle: saved.puzzle,
      board: saved.board,
      solution: saved.solution,
      memos: saved.memos.map((arr) => new Set(arr)),
      selectedIdx: findFirstEmptyCell(saved.board),
      memoMode: false,
      mistakes: saved.mistakes || 0,
      maxMistakes: saved.maxMistakes || stage.maxMistakes,
      elapsedSec: saved.elapsedSec || 0,
      history: [],
      freeHintsLeft: typeof saved.freeHintsLeft === 'number' ? saved.freeHintsLeft : 2,
      freeAutoMemoLeft: typeof saved.freeAutoMemoLeft === 'number' ? saved.freeAutoMemoLeft : 1,
      hintsUsed: saved.hintsUsed || 0,
      hintFocusIdx: -1,
      completed: false
    };

    openGameScreen('기다리고 있었어요! 아까 풀던 퍼즐을 이어서 완성해봐요! 찍찍!', 'happy');
  }

  function findFirstEmptyCell(board) {
    const idx = board.findIndex((v) => v === 0);
    return idx >= 0 ? idx : 0;
  }

  function openGameScreen(coachMsg, mood) {
    document.getElementById('homeScreen').classList.add('hidden');
    document.getElementById('gameScreen').classList.remove('hidden');

    document.getElementById('gameTierBadge').textContent = `${game.stage.badgeEmoji} ${game.stage.tier} (${game.stage.size}×${game.stage.size})`;
    setCoach(coachMsg, mood);
    updateMemoUi();
    updateHintBadge();
    buildBoardDom();
    buildNumpadDom();
    refreshBoardUi();
    startTimer();
  }

  function setCoach(text, mood = 'happy') {
    document.getElementById('coachFaceSvg').innerHTML = getHamsterSvg(mood);
    document.getElementById('coachBubbleText').textContent = text;
  }

  // ==================== 타이머 ====================
  function startTimer() {
    stopTimer();
    isPaused = false;
    updateStatusPills();
    timerInterval = setInterval(() => {
      if (!isPaused && game && !game.completed) {
        game.elapsedSec++;
        updateStatusPills();
        if (game.elapsedSec % 10 === 0) saveActiveGame();
      }
    }, 1000);
  }

  function stopTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  function updateStatusPills() {
    if (!game) return;
    document.getElementById('mistakePill').textContent = `❤️ ${game.mistakes}/${game.maxMistakes}`;
    document.getElementById('timerPill').textContent = `⏱️ ${formatTime(game.elapsedSec)}`;
  }

  // ==================== 보드 & 숫자패드 렌더링 ====================
  function buildBoardDom() {
    const gridEl = document.getElementById('sudokuGrid');
    const { size, boxRows, boxCols } = game.stage;

    gridEl.className = `sudoku-grid grid-${size}`;
    gridEl.style.gridTemplateColumns = `repeat(${size}, 1fr)`;
    gridEl.style.gridTemplateRows = `repeat(${size}, 1fr)`;
    gridEl.innerHTML = '';

    const total = size * size;
    for (let idx = 0; idx < total; idx++) {
      const r = Math.floor(idx / size);
      const c = idx % size;
      const cell = document.createElement('div');
      cell.className = 'sudoku-cell';
      cell.dataset.idx = idx;

      if ((c + 1) % boxCols === 0 && c !== size - 1) cell.classList.add('box-right');
      if ((r + 1) % boxRows === 0 && r !== size - 1) cell.classList.add('box-bottom');
      if (c === size - 1) cell.classList.add('last-col');
      if (r === size - 1) cell.classList.add('last-row');

      cell.addEventListener('click', () => {
        if (!game || game.completed) return;
        game.selectedIdx = idx;
        game.hintFocusIdx = -1;
        playSound('tap');
        refreshBoardUi();
      });

      gridEl.appendChild(cell);
    }
  }

  function buildNumpadDom() {
    const padEl = document.getElementById('numpadContainer');
    const { size } = game.stage;
    padEl.className = `numpad numpad-${size}`;
    padEl.innerHTML = '';

    for (let num = 1; num <= size; num++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'num-btn';
      btn.dataset.num = num;
      btn.innerHTML = `
        <span class="num-main">${displaySymbol(num)}</span>
        <span class="num-remain" id="remainNum${num}">${size}개</span>
      `;
      btn.addEventListener('click', () => handleNumberInput(num));
      padEl.appendChild(btn);
    }
  }

  function refreshBoardUi(popIdx = -1) {
    if (!game) return;
    const { size, boxRows, boxCols } = game.stage;
    const gridEl = document.getElementById('sudokuGrid');
    const cells = gridEl.children;
    const sel = game.selectedIdx;
    const selVal = sel >= 0 ? game.board[sel] : 0;
    const selR = sel >= 0 ? Math.floor(sel / size) : -1;
    const selC = sel >= 0 ? sel % size : -1;
    const selBox = sel >= 0 ? window.SudokuEngine.getBoxIndex(selR, selC, boxRows, boxCols, size) : -1;

    const conflicts = window.SudokuEngine.findConflicts(game.board, size, boxRows, boxCols);
    // 정답과 다른 오답 입력 칸도 충돌 표시
    for (let i = 0; i < game.board.length; i++) {
      if (game.puzzle[i] === 0 && game.board[i] !== 0 && game.board[i] !== game.solution[i]) {
        conflicts.add(i);
      }
    }

    const counts = new Array(size + 1).fill(0);

    for (let idx = 0; idx < cells.length; idx++) {
      const cell = cells[idx];
      const val = game.board[idx];
      const isFixed = game.puzzle[idx] !== 0;

      if (val !== 0 && val === game.solution[idx]) {
        counts[val]++;
      }

      const r = Math.floor(idx / size);
      const c = idx % size;
      const b = window.SudokuEngine.getBoxIndex(r, c, boxRows, boxCols, size);

      cell.classList.toggle('fixed', isFixed);
      cell.classList.toggle('user-val', !isFixed && val !== 0);
      cell.classList.toggle('selected', idx === sel);
      cell.classList.toggle('peer', idx !== sel && (r === selR || c === selC || b === selBox));
      cell.classList.toggle('same-num', val !== 0 && selVal !== 0 && val === selVal && idx !== sel);
      cell.classList.toggle('conflict', conflicts.has(idx));
      cell.classList.toggle('hint-focus', idx === game.hintFocusIdx);

      if (val !== 0) {
        cell.innerHTML = `<span class="cell-value ${idx === popIdx ? 'cell-pop' : ''}">${displaySymbol(val)}</span>`;
      } else if (game.memos[idx].size > 0) {
        let memoHtml = `<div class="memo-grid memo-grid-${size}">`;
        for (let n = 1; n <= size; n++) {
          const has = game.memos[idx].has(n);
          const matchCls = has && selVal === n ? 'memo-match' : '';
          memoHtml += `<span class="memo-item ${matchCls}">${has ? displaySymbol(n) : ''}</span>`;
        }
        memoHtml += `</div>`;
        cell.innerHTML = memoHtml;
      } else {
        cell.innerHTML = '';
      }
    }

    // 숫자패드 잔여 개수 갱신
    const padBtns = document.getElementById('numpadContainer').children;
    for (let i = 0; i < padBtns.length; i++) {
      const btn = padBtns[i];
      const num = Number(btn.dataset.num);
      const remain = Math.max(0, size - counts[num]);
      btn.querySelector('.num-main').textContent = displaySymbol(num);
      const remEl = btn.querySelector('.num-remain');
      remEl.textContent = remain === 0 ? '완료✓' : `${remain}개`;
      btn.classList.toggle('completed', remain === 0);
    }

    updateStatusPills();
  }

  // ==================== 입력 및 게임 액션 ====================
  function pushHistory(idx) {
    game.history.push({
      idx,
      prevVal: game.board[idx],
      prevMemos: game.memos.map((s) => new Set(s))
    });
    if (game.history.length > 80) game.history.shift();
  }

  function clearPeerMemos(idx, placedNum) {
    const { size, boxRows, boxCols } = game.stage;
    const r = Math.floor(idx / size);
    const c = idx % size;
    const targetBox = window.SudokuEngine.getBoxIndex(r, c, boxRows, boxCols, size);

    for (let i = 0; i < game.memos.length; i++) {
      const ir = Math.floor(i / size);
      const ic = i % size;
      const ib = window.SudokuEngine.getBoxIndex(ir, ic, boxRows, boxCols, size);
      if (ir === r || ic === c || ib === targetBox) {
        game.memos[i].delete(placedNum);
      }
    }
  }

  function didCompleteAnyUnit(idx) {
    const { size, boxRows, boxCols } = game.stage;
    const r = Math.floor(idx / size);
    const c = idx % size;
    const br = Math.floor(r / boxRows) * boxRows;
    const bc = Math.floor(c / boxCols) * boxCols;

    let rowOk = true;
    let colOk = true;
    let boxOk = true;

    for (let i = 0; i < size; i++) {
      if (game.board[r * size + i] !== game.solution[r * size + i]) rowOk = false;
      if (game.board[i * size + c] !== game.solution[i * size + c]) colOk = false;
    }
    for (let dr = 0; dr < boxRows; dr++) {
      for (let dc = 0; dc < boxCols; dc++) {
        const cellIdx = (br + dr) * size + (bc + dc);
        if (game.board[cellIdx] !== game.solution[cellIdx]) boxOk = false;
      }
    }
    return rowOk || colOk || boxOk;
  }

  function handleNumberInput(num) {
    if (!game || game.completed || isPaused) return;
    const idx = game.selectedIdx;
    if (idx < 0) {
      setCoach('먼저 보드에서 채우고 싶은 빈칸을 터치해주세요!', 'thinking');
      return;
    }
    if (game.puzzle[idx] !== 0) {
      setCoach('처음부터 주어진 고정 숫자는 바꿀 수 없어요!', 'thinking');
      return;
    }

    // 이미 정답으로 채워진 칸은 보호
    if (game.board[idx] === game.solution[idx] && !game.memoMode) {
      if (game.board[idx] === num) return;
    }

    // 메모 모드일 때
    if (game.memoMode) {
      if (game.board[idx] !== 0 && game.board[idx] === game.solution[idx]) return;
      pushHistory(idx);
      if (game.board[idx] !== 0) game.board[idx] = 0;
      if (game.memos[idx].has(num)) {
        game.memos[idx].delete(num);
      } else {
        game.memos[idx].add(num);
      }
      playSound('memo');
      saveActiveGame();
      refreshBoardUi();
      return;
    }

    // 일반 정답 입력 모드
    if (game.board[idx] === num) {
      // 같은 숫자 다시 누르면 지우기
      pushHistory(idx);
      game.board[idx] = 0;
      playSound('tap');
      saveActiveGame();
      refreshBoardUi();
      return;
    }

    pushHistory(idx);
    game.board[idx] = num;
    game.memos[idx].clear();

    if (num === game.solution[idx]) {
      clearPeerMemos(idx, num);
      const unitDone = didCompleteAnyUnit(idx);
      if (unitDone) {
        playSound('unit');
        setCoach('우와! 한 줄(또는 박스)을 깔끔하게 완성했어요! 해바라기씨 박수 짝짝! 🌻', 'star');
      } else {
        playSound('place');
        const praises = [
          '정확해요! 햄찌 볼주머니가 뿌듯해지고 있어요!',
          '빙고! 두뇌 쳇바퀴가 쌩쌩 돌아가는데요?',
          '맞았어요! 다음 빈칸도 스캔해볼까요?',
          '예리한 추론이에요! 찍찍!'
        ];
        setCoach(praises[Math.floor(Math.random() * praises.length)], 'happy');
      }
      refreshBoardUi(idx);
      saveActiveGame();
      checkWinCondition();
    } else {
      // 오답 처리
      game.mistakes++;
      playSound('error');
      setCoach(`앗! 이 자리에는 '${displaySymbol(num)}'이(가) 들어갈 수 없어요! 가로·세로·박스를 다시 확인해봐요!`, 'oops');
      refreshBoardUi(idx);
      saveActiveGame();

      if (game.mistakes >= game.maxMistakes) {
        handleOutOfHearts();
      }
    }
  }

  function handleUndo() {
    if (!game || game.completed || game.history.length === 0) {
      showToast('되돌릴 이전 기록이 없어요');
      return;
    }
    const last = game.history.pop();
    game.board[last.idx] = last.prevVal;
    game.memos = last.prevMemos;
    game.selectedIdx = last.idx;
    playSound('tap');
    saveActiveGame();
    refreshBoardUi();
  }

  function handleErase() {
    if (!game || game.completed) return;
    const idx = game.selectedIdx;
    if (idx < 0 || game.puzzle[idx] !== 0) return;
    if (game.board[idx] === 0 && game.memos[idx].size === 0) return;

    // 이미 맞춘 정답도 지우지 않도록 보호하되 오답이나 메모는 즉시 삭제
    if (game.board[idx] === game.solution[idx]) {
      setCoach('이미 정답으로 확인된 든든한 칸이에요!', 'happy');
      return;
    }

    pushHistory(idx);
    game.board[idx] = 0;
    game.memos[idx].clear();
    playSound('tap');
    saveActiveGame();
    refreshBoardUi();
  }

  function toggleMemoMode() {
    if (!game) return;
    game.memoMode = !game.memoMode;
    playSound('tap');
    updateMemoUi();
    setCoach(
      game.memoMode
        ? '✏️ 메모 모드 ON! 빈칸에 들어갈 수 있는 후보 숫자들을 작게 적어두세요!'
        : '✏️ 메모 모드 OFF! 이제 확정된 정답 숫자를 입력합니다.',
      'thinking'
    );
  }

  function updateMemoUi() {
    const btn = document.getElementById('memoToggleBtn');
    const badge = document.getElementById('memoStateBadge');
    if (!game) return;
    btn.classList.toggle('active-memo', game.memoMode);
    badge.textContent = game.memoMode ? 'ON' : 'OFF';
  }

  function handleAutoMemo() {
    if (!game || game.completed) return;
    if (game.freeAutoMemoLeft > 0) {
      game.freeAutoMemoLeft--;
    } else if (profile.seeds >= 10) {
      profile.seeds -= 10;
      saveProfile();
      showToast('🌻 해바라기씨 10개로 모든 빈칸 후보를 계산했어요!');
    } else {
      showToast('해바라기씨가 부족해요 (10개 필요)');
      return;
    }

    const { size, boxRows, boxCols } = game.stage;
    pushHistory(game.selectedIdx >= 0 ? game.selectedIdx : 0);
    const cands = window.SudokuEngine.getCandidatesMap(game.board, size, boxRows, boxCols);

    for (let i = 0; i < game.board.length; i++) {
      if (game.board[i] === 0) {
        game.memos[i] = new Set(cands[i]);
      } else {
        game.memos[i].clear();
      }
    }

    playSound('hint');
    setCoach('✨ 모든 빈칸에 가능한 후보 숫자를 햄찌가 꼼꼼히 적어두었어요!', 'star');
    saveActiveGame();
    refreshBoardUi();
  }

  function updateHintBadge() {
    if (!game) return;
    const badge = document.getElementById('hintCostBadge');
    badge.textContent = game.freeHintsLeft > 0 ? `무료${game.freeHintsLeft}` : '15🌻';
  }

  function handleSmartHint() {
    if (!game || game.completed) return;

    if (game.freeHintsLeft > 0) {
      game.freeHintsLeft--;
    } else if (profile.seeds >= 15) {
      profile.seeds -= 15;
      saveProfile();
    } else {
      showToast('🌻 해바라기씨가 부족해요! 퍼즐을 클리어해서 모아보세요 (15개 필요)');
      return;
    }

    const { size, boxRows, boxCols } = game.stage;
    const hint = window.SudokuEngine.findLogicalHint(
      game.board,
      game.solution,
      size,
      boxRows,
      boxCols
    );

    if (!hint) return;

    pushHistory(hint.index);
    game.hintsUsed++;
    game.selectedIdx = hint.index;
    game.hintFocusIdx = hint.index;
    game.board[hint.index] = hint.value;
    game.memos[hint.index].clear();
    clearPeerMemos(hint.index, hint.value);

    updateHintBadge();
    playSound('hint');

    const msg = profile.iconMode
      ? hint.message.replace(`'${hint.value}'`, `'${displaySymbol(hint.value)}'`)
      : hint.message;
    setCoach(msg, 'thinking');

    saveActiveGame();
    refreshBoardUi(hint.index);
    checkWinCondition();
  }

  // ==================== 승패 판정 ====================
  function checkWinCondition() {
    if (!game) return;
    for (let i = 0; i < game.board.length; i++) {
      if (game.board[i] !== game.solution[i]) return;
    }

    game.completed = true;
    stopTimer();
    localStorage.removeItem(STORAGE_SAVE_KEY);
    playSound('win');

    // 별점 계산 (실수 0 & 힌트 <=1 => 3성, 실수 <=2 => 2성, 그 외 1성)
    let stars = 3;
    if (game.mistakes >= 3 || game.hintsUsed >= 4) stars = 1;
    else if (game.mistakes >= 1 || game.hintsUsed >= 2) stars = 2;

    const bonusSeeds = game.stage.seedReward + (stars === 3 ? 15 : 0);
    profile.seeds += bonusSeeds;

    const prevRec = profile.stages[game.stage.id] || { clears: 0, bestTime: null, stars: 0 };
    const isFirstClear = prevRec.clears === 0;
    profile.stages[game.stage.id] = {
      clears: prevRec.clears + 1,
      bestTime: prevRec.bestTime === null ? game.elapsedSec : Math.min(prevRec.bestTime, game.elapsedSec),
      stars: Math.max(prevRec.stars, stars)
    };
    saveProfile();

    // 결과 모달 오픈
    document.getElementById('clearModalEmoji').textContent = game.stage.badgeEmoji;
    document.getElementById('clearModalTitle').textContent = `${game.stage.tier} 클리어!`;
    document.getElementById('clearModalDesc').textContent = isFirstClear
      ? `축하해요! 도감에 [${game.stage.hamsterTitle}] 칭호가 새롭게 등록되었어요!`
      : `완벽한 두뇌 회전! 햄찌가 보상으로 해바라기씨를 가져왔어요!`;
    document.getElementById('clearStarsVal').textContent = '⭐'.repeat(stars) + '☆'.repeat(3 - stars);
    document.getElementById('clearTimeVal').textContent = formatTime(game.elapsedSec);
    document.getElementById('clearSeedsVal').textContent = `+${bonusSeeds} 🌻`;

    const currIdx = window.STAGES.findIndex((s) => s.id === game.stage.id);
    const nextBtn = document.getElementById('nextStageBtn');
    if (currIdx >= 0 && currIdx < window.STAGES.length - 1) {
      const nextSt = window.STAGES[currIdx + 1];
      nextBtn.textContent = `다음 단계: ${nextSt.tier} (${nextSt.size}×${nextSt.size}) 도전 →`;
      nextBtn.onclick = () => {
        document.getElementById('clearModal').classList.add('hidden');
        startNewGame(nextSt.id);
      };
    } else {
      nextBtn.textContent = '🏆 최고수 정복 완료! 새 최고수 퍼즐 도전';
      nextBtn.onclick = () => {
        document.getElementById('clearModal').classList.add('hidden');
        startNewGame(game.stage.id);
      };
    }

    document.getElementById('clearModal').classList.remove('hidden');
  }

  function handleOutOfHearts() {
    isPaused = true;
    const modal = document.getElementById('dialogModal');
    document.getElementById('dialogEmoji').textContent = '🥺';
    document.getElementById('dialogTitle').textContent = '하트를 모두 썼어요!';
    document.getElementById('dialogDesc').textContent =
      `해바라기씨 15개(보유: ${profile.seeds}개)로 실수를 고치고 하트를 회복해서 계속 풀까요?`;

    const btnWrap = document.getElementById('dialogButtons');
    btnWrap.innerHTML = '';

    const reviveBtn = document.createElement('button');
    reviveBtn.type = 'button';
    reviveBtn.className = 'primary-btn';
    reviveBtn.textContent = profile.seeds >= 15
      ? '🌻 씨앗 15개로 부활 & 오답 자동 지우기'
      : '🌻 무료 응원 부활 (오답 지우기)';
    reviveBtn.onclick = () => {
      if (profile.seeds >= 15) {
        profile.seeds -= 15;
        saveProfile();
      }
      // 틀린 칸 비우기
      for (let i = 0; i < game.board.length; i++) {
        if (game.puzzle[i] === 0 && game.board[i] !== 0 && game.board[i] !== game.solution[i]) {
          game.board[i] = 0;
        }
      }
      game.mistakes = Math.max(0, game.maxMistakes - 2);
      isPaused = false;
      modal.classList.add('hidden');
      setCoach('휴~ 다시 힘을 냈어요! 끝까지 침착하게 풀어봐요!', 'happy');
      saveActiveGame();
      refreshBoardUi();
    };

    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'secondary-btn';
    retryBtn.textContent = '새 퍼즐 다시 시작하기';
    retryBtn.onclick = () => {
      modal.classList.add('hidden');
      startNewGame(game.stage.id);
    };

    const lobbyBtn = document.createElement('button');
    lobbyBtn.type = 'button';
    lobbyBtn.className = 'secondary-btn';
    lobbyBtn.textContent = '메인 로비로 나가기';
    lobbyBtn.onclick = () => {
      localStorage.removeItem(STORAGE_SAVE_KEY);
      modal.classList.add('hidden');
      renderHome();
    };

    btnWrap.appendChild(reviveBtn);
    btnWrap.appendChild(retryBtn);
    btnWrap.appendChild(lobbyBtn);
    modal.classList.remove('hidden');
  }

  // ==================== 도감 & 가이드 모달 ====================
  function openDexModal() {
    const grid = document.getElementById('dexGrid');
    grid.innerHTML = '';

    window.STAGES.forEach((st) => {
      const rec = profile.stages[st.id];
      const unlocked = rec && rec.clears > 0;
      const div = document.createElement('div');
      div.className = `dex-item ${unlocked ? '' : 'locked'}`;
      div.innerHTML = `
        <div class="dex-emoji">${unlocked ? st.badgeEmoji : '🔒'}</div>
        <div class="dex-name">${unlocked ? st.hamsterTitle : '???'}</div>
        <div class="dex-cond">${st.step}단계 [${st.tier}] ${unlocked ? `${rec.clears}회 정복!` : '클리어 시 해금'}</div>
      `;
      grid.appendChild(div);
    });

    document.getElementById('dexModal').classList.remove('hidden');
  }

  function openHowToModal() {
    const modal = document.getElementById('dialogModal');
    document.getElementById('dialogEmoji').textContent = '🌻';
    document.getElementById('dialogTitle').textContent = '햄도쿠 플레이 가이드';
    document.getElementById('dialogDesc').innerHTML = `
      1️⃣ <b>가로줄, 세로줄, 굵은 네모 박스</b> 안에 1부터 N까지의 숫자(또는 간식)가 겹치지 않게 한 번씩만 들어가야 해요.<br/><br/>
      2️⃣ <b>왕초보(4×4) → 초보(6×6) → 초급~최고수(9×9)</b> 순서로 단계별 두뇌 훈련이 가능해요!<br/><br/>
      3️⃣ 막힐 땐 <b>✏️ 메모</b>로 후보를 적거나 <b>🌻 논리힌트</b>를 누르면 햄찌가 이유까지 친절히 알려줘요!
    `;
    const btnWrap = document.getElementById('dialogButtons');
    btnWrap.innerHTML = '';
    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'primary-btn';
    okBtn.textContent = '준비 완료! 찍찍!';
    okBtn.onclick = () => modal.classList.add('hidden');
    btnWrap.appendChild(okBtn);
    modal.classList.remove('hidden');
  }

  function openPauseModal() {
    if (!game || game.completed) return;
    isPaused = true;
    const modal = document.getElementById('dialogModal');
    document.getElementById('dialogEmoji').textContent = '⏸️';
    document.getElementById('dialogTitle').textContent = '퍼즐 일시정지';
    document.getElementById('dialogDesc').textContent = `${game.stage.tier} · 경과 시간 ${formatTime(game.elapsedSec)}`;

    const btnWrap = document.getElementById('dialogButtons');
    btnWrap.innerHTML = '';

    const resumeBtn = document.createElement('button');
    resumeBtn.type = 'button';
    resumeBtn.className = 'primary-btn';
    resumeBtn.textContent = '계속 풀기';
    resumeBtn.onclick = () => {
      isPaused = false;
      modal.classList.add('hidden');
    };

    const newPuzzleBtn = document.createElement('button');
    newPuzzleBtn.type = 'button';
    newPuzzleBtn.className = 'secondary-btn';
    newPuzzleBtn.textContent = '새 퍼즐로 다시 뽑기';
    newPuzzleBtn.onclick = () => {
      modal.classList.add('hidden');
      startNewGame(game.stage.id);
    };

    const homeBtn = document.createElement('button');
    homeBtn.type = 'button';
    homeBtn.className = 'secondary-btn';
    homeBtn.textContent = '저장하고 로비로 나가기';
    homeBtn.onclick = () => {
      saveActiveGame();
      modal.classList.add('hidden');
      renderHome();
    };

    btnWrap.appendChild(resumeBtn);
    btnWrap.appendChild(newPuzzleBtn);
    btnWrap.appendChild(homeBtn);
    modal.classList.remove('hidden');
  }

  // ==================== GitHub 자동 업데이트 (OTA + APK) ====================
  async function initVersionAndAutoUpdate() {
    try {
      const localRes = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (localRes.ok) {
        localAppVersion = await localRes.json();
      }
    } catch (e) {
      // ignore local fetch failure on file://
    }

    // 네이티브 안드로이드 브릿지가 있으면 버전 정보 동기화
    if (window.HamDokuNative && typeof window.HamDokuNative.getAppInfo === 'function') {
      try {
        const nativeInfo = JSON.parse(window.HamDokuNative.getAppInfo());
        if (nativeInfo.otaVersion) localAppVersion.version = nativeInfo.otaVersion;
        if (nativeInfo.otaWebBuild) localAppVersion.webBuild = nativeInfo.otaWebBuild;
        if (nativeInfo.apkVersionCode) localAppVersion.apkVersionCode = nativeInfo.apkVersionCode;
      } catch (e) {
        console.warn('Native bridge info parse error:', e);
      }
    }

    document.getElementById('appVersionBadge').textContent = `v${localAppVersion.version}`;

    // 방금 자동 업데이트 후 리로드된 경우 환영 토스트 출력
    const justUpdatedVer = sessionStorage.getItem('hamdoku_just_updated');
    if (justUpdatedVer) {
      sessionStorage.removeItem('hamdoku_just_updated');
      showToast(`✨ 최신 버전(v${justUpdatedVer})으로 자동 업그레이드 완료!`, 3500);
      document.getElementById('otaStatusText').textContent = `✨ v${justUpdatedVer} 자동 업데이트 반영됨`;
    }

    // 앱 시작 시 자동으로 GitHub 최신 버전 확인
    checkRemoteUpdate(false);
  }

  // Android Native OTA 완료 콜백 (MainActivity에서 새 파일 다운로드 완료 시 호출)
  window.onHamDokuOtaReady = function (payloadJson) {
    try {
      const info = typeof payloadJson === 'string' ? JSON.parse(payloadJson) : payloadJson;
      const newVer = (info && info.version) || '최신';
      const isHomeVisible = !document.getElementById('homeScreen').classList.contains('hidden');

      if (isHomeVisible) {
        // 홈 화면에서는 사용자 조작 없이 즉시 새 버전으로 자동 전환!
        sessionStorage.setItem('hamdoku_just_updated', newVer);
        window.location.reload();
      } else {
        // 퍼즐 풀이 중일 때는 진행 상태를 안전하게 저장하고 상단 원터치 배너 노출
        saveActiveGame();
        showUpdateBanner(`🌻 새 버전(v${newVer}) 다운로드 완료!`, '지금 반영', () => {
          saveActiveGame();
          sessionStorage.setItem('hamdoku_just_updated', newVer);
          window.location.reload();
        });
      }
    } catch (e) {
      console.warn('OTA ready callback error:', e);
    }
  };

  function showUpdateBanner(text, btnLabel, onClick) {
    const banner = document.getElementById('updateBanner');
    const txtEl = document.getElementById('updateBannerText');
    const btnEl = document.getElementById('updateApplyBtn');
    txtEl.textContent = text;
    btnEl.textContent = btnLabel;
    btnEl.onclick = onClick;
    banner.classList.remove('hidden');
  }

  async function checkRemoteUpdate(isManual = false) {
    const statusEl = document.getElementById('otaStatusText');
    if (isManual) {
      statusEl.textContent = '🔄 GitHub 최신 버전 확인 중...';
    }

    // 1. Android APK 환경이면 네이티브 OTA 업데이터도 함께 트리거
    if (window.HamDokuNative && typeof window.HamDokuNative.triggerOtaCheck === 'function') {
      try {
        window.HamDokuNative.triggerOtaCheck();
      } catch (e) {
        console.warn('triggerOtaCheck error:', e);
      }
    }

    // 2. 원격 version.json 직접 조회
    let remote = null;
    for (const url of REMOTE_VERSION_URLS) {
      try {
        const res = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) {
          remote = await res.json();
          break;
        }
      } catch (e) {
        // 다음 URL 폴백
      }
    }

    if (!remote) {
      if (isManual) {
        statusEl.textContent = '📴 오프라인 모드 (인터넷 연결 시 자동 동기화)';
        showToast('오프라인 상태예요. 온라인 연결 시 자동으로 최신 버전이 반영됩니다!');
      }
      return;
    }

    // 네이티브 APK 자체 버전이 올라간 경우 APK 업그레이드 안내
    if (
      window.HamDokuNative &&
      remote.apkVersionCode &&
      remote.apkVersionCode > (localAppVersion.apkVersionCode || 1)
    ) {
      const apkUrl = remote.apkDownloadUrl || `https://github.com/${GITHUB_REPO}/releases/latest/download/HamDoku.apk`;
      showUpdateBanner(`📦 새 앱 설치파일(v${remote.version}) 출시!`, 'APK 업데이트', () => {
        if (window.HamDokuNative && typeof window.HamDokuNative.openExternalUrl === 'function') {
          window.HamDokuNative.openExternalUrl(apkUrl);
        } else {
          window.open(apkUrl, '_blank');
        }
      });
      statusEl.textContent = `📦 새 APK v${remote.version} 업데이트 가능`;
      return;
    }

    // 웹/게임 빌드(webBuild)가 올라간 경우
    if (remote.webBuild && remote.webBuild > (localAppVersion.webBuild || 1)) {
      statusEl.textContent = `🌻 v${remote.version} 자동 업데이트 동기화 중...`;
      if (!window.HamDokuNative) {
        // 웹 / PWA 환경: 서비스워커 캐시 갱신 후 자동 리로드
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          for (const r of regs) await r.update();
        }
        const isHomeVisible = !document.getElementById('homeScreen').classList.contains('hidden');
        if (isHomeVisible) {
          sessionStorage.setItem('hamdoku_just_updated', remote.version);
          window.location.reload();
        } else {
          saveActiveGame();
          showUpdateBanner(`🌻 새 버전(v${remote.version}) 업데이트 가능!`, '자동 반영', () => {
            saveActiveGame();
            sessionStorage.setItem('hamdoku_just_updated', remote.version);
            window.location.reload();
          });
        }
      }
    } else {
      statusEl.textContent = `✅ 최신 버전 (v${localAppVersion.version})`;
      if (isManual) {
        showToast(`현재 최신 버전(v${localAppVersion.version})을 사용 중이에요! 🐹`);
      }
    }
  }

  // ==================== 이벤트 바인딩 ====================
  function bindEvents() {
    document.getElementById('themeToggleHome').addEventListener('click', () => {
      profile.darkMode = !profile.darkMode;
      saveProfile();
      applyThemeAndPrefs();
      playSound('tap');
    });

    document.getElementById('soundToggleHome').addEventListener('click', () => {
      profile.soundOn = !profile.soundOn;
      saveProfile();
      applyThemeAndPrefs();
      if (profile.soundOn) playSound('place');
    });

    document.getElementById('howToBtn').addEventListener('click', () => {
      playSound('tap');
      openHowToModal();
    });

    document.getElementById('openDexBtn').addEventListener('click', () => {
      playSound('tap');
      openDexModal();
    });

    document.getElementById('closeDexBtn').addEventListener('click', () => {
      document.getElementById('dexModal').classList.add('hidden');
    });

    document.getElementById('heroMascotTap').addEventListener('click', () => {
      playSound('hint');
      const lines = [
        '찍찍! 볼주머니에 해바라기씨 가득 채워주세요!',
        '스도쿠를 매일 풀면 두뇌 회전력이 쑥쑥 올라가요!',
        '막힐 땐 연필 메모(✏️) 기능을 쓰면 고수가 될 수 있어요!',
        '최고수 단계까지 정복해서 전설의 햄신이 되어보세요!'
      ];
      document.getElementById('heroGreeting').textContent = lines[Math.floor(Math.random() * lines.length)];
    });

    document.getElementById('resumeGameBtn').addEventListener('click', () => {
      playSound('tap');
      resumeSavedGame();
    });

    document.getElementById('manualUpdateCheckBtn').addEventListener('click', () => {
      playSound('tap');
      checkRemoteUpdate(true);
    });

    document.getElementById('backToHomeBtn').addEventListener('click', () => {
      playSound('tap');
      saveActiveGame();
      renderHome();
    });

    document.getElementById('pauseGameBtn').addEventListener('click', () => {
      playSound('tap');
      openPauseModal();
    });

    document.getElementById('symbolModeBtn').addEventListener('click', () => {
      profile.iconMode = !profile.iconMode;
      saveProfile();
      applyThemeAndPrefs();
      playSound('tap');
      if (game) refreshBoardUi();
    });

    document.getElementById('undoBtn').addEventListener('click', handleUndo);
    document.getElementById('eraseBtn').addEventListener('click', handleErase);
    document.getElementById('memoToggleBtn').addEventListener('click', toggleMemoMode);
    document.getElementById('autoMemoBtn').addEventListener('click', handleAutoMemo);
    document.getElementById('hintBtn').addEventListener('click', handleSmartHint);

    document.getElementById('replayStageBtn').addEventListener('click', () => {
      document.getElementById('clearModal').classList.add('hidden');
      if (game) startNewGame(game.stage.id);
    });

    document.getElementById('clearHomeBtn').addEventListener('click', () => {
      document.getElementById('clearModal').classList.add('hidden');
      renderHome();
    });

    // PC 키보드 단축키 완벽 지원
    window.addEventListener('keydown', (e) => {
      if (!game || game.completed || isPaused) return;
      if (!document.getElementById('homeScreen').classList.contains('hidden')) return;

      const { size } = game.stage;
      if (e.key >= '1' && e.key <= String(size)) {
        e.preventDefault();
        handleNumberInput(Number(e.key));
      } else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
        e.preventDefault();
        handleErase();
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleMemoMode();
      } else if (e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      } else if (e.key.toLowerCase() === 'h') {
        e.preventDefault();
        handleSmartHint();
      } else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        let idx = game.selectedIdx >= 0 ? game.selectedIdx : 0;
        let r = Math.floor(idx / size);
        let c = idx % size;
        if (e.key === 'ArrowUp') r = (r - 1 + size) % size;
        if (e.key === 'ArrowDown') r = (r + 1) % size;
        if (e.key === 'ArrowLeft') c = (c - 1 + size) % size;
        if (e.key === 'ArrowRight') c = (c + 1) % size;
        game.selectedIdx = r * size + c;
        refreshBoardUi();
      }
    });

    // 앱이 포그라운드로 돌아올 때마다 자동으로 GitHub 업데이트 체크
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        checkRemoteUpdate(false);
      } else if (game && !game.completed) {
        saveActiveGame();
      }
    });
  }

  // ==================== 초기화 ====================
  function bootstrap() {
    applyThemeAndPrefs();
    bindEvents();
    renderHome();
    initVersionAndAutoUpdate();

    // 웹/PWA 환경에서만 Service Worker 등록 (Android WebView 가상 도메인 제외)
    if (
      'serviceWorker' in navigator &&
      location.protocol.startsWith('http') &&
      !location.hostname.endsWith('.local') &&
      !window.HamDokuNative
    ) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})();
