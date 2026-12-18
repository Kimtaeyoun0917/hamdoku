/**
 * 햄도쿠 (HamDoku) - 스도쿠 생성, 유일해 검증 및 논리 힌트 엔진
 * 4x4 (2x2 박스), 6x6 (2x3 박스), 9x9 (3x3 박스) 완벽 지원
 */

const STAGES = [
  {
    id: 'lv1',
    step: 1,
    tier: '왕초보',
    name: '아기 햄찌의 첫걸음',
    subtitle: '4×4 미니 퍼즐로 규칙 익히기',
    size: 4,
    boxRows: 2,
    boxCols: 2,
    holes: 7, // 16칸 중 7칸 빈칸
    maxMistakes: 5,
    seedReward: 10,
    badgeEmoji: '🍼',
    hamsterTitle: '아기 햄찌',
    desc: '가로, 세로, 2×2 네모 칸에 1~4가 한 번씩만 들어가요!'
  },
  {
    id: 'lv2',
    step: 2,
    tier: '초보',
    name: '볼빵빵 워밍업',
    subtitle: '6×6 퍼즐로 두뇌 말랑하게 깨우기',
    size: 6,
    boxRows: 2,
    boxCols: 3,
    holes: 16, // 36칸 중 16칸 빈칸
    maxMistakes: 5,
    seedReward: 20,
    badgeEmoji: '🌻',
    hamsterTitle: '소풍 햄찌',
    desc: '가로, 세로, 2×3 박스에 1~6을 겹치지 않게 채워보세요!'
  },
  {
    id: 'lv3',
    step: 3,
    tier: '초급',
    name: '해바라기씨 수집가',
    subtitle: '9×9 정통 스도쿠 입문',
    size: 9,
    boxRows: 3,
    boxCols: 3,
    holes: 34, // 81칸 중 34칸 빈칸 (47개 힌트)
    maxMistakes: 4,
    seedReward: 35,
    badgeEmoji: '🌱',
    hamsterTitle: '탐험 햄찌',
    desc: '기본 스캔만으로 술술 풀리는 기분 좋은 9×9 입문 단계예요.',
    requireSinglesOnly: true
  },
  {
    id: 'lv4',
    step: 4,
    tier: '중급',
    name: '쳇바퀴 질주 본능',
    subtitle: '집중력과 추론이 필요한 본격 두뇌 회전',
    size: 9,
    boxRows: 3,
    boxCols: 3,
    holes: 45, // 81칸 중 45칸 빈칸 (36개 힌트)
    maxMistakes: 3,
    seedReward: 55,
    badgeEmoji: '⚡',
    hamsterTitle: '질주 햄찌',
    desc: '숨은 외톨이 숫자를 찾아내며 논리력을 한 단계 끌어올려요!'
  },
  {
    id: 'lv5',
    step: 5,
    tier: '고수',
    name: '황금씨앗 연금술사',
    subtitle: '연필 메모 기능 필수! 치밀한 후보 소거',
    size: 9,
    boxRows: 3,
    boxCols: 3,
    holes: 52, // 81칸 중 52칸 빈칸 (29개 힌트)
    maxMistakes: 3,
    seedReward: 85,
    badgeEmoji: '👑',
    hamsterTitle: '박사 햄찌',
    desc: '메모(✏️)로 후보 숫자를 적어두고 짝꿍 숫자를 소거해보세요!'
  },
  {
    id: 'lv6',
    step: 6,
    tier: '최고수',
    name: '우주 최강 햄도쿠 마스터',
    subtitle: '극한의 논리 추론! 상위 1% 두뇌 챌린지',
    size: 9,
    boxRows: 3,
    boxCols: 3,
    holes: 58, // 81칸 중 58칸 빈칸 (23개 힌트, 유일해 보장)
    maxMistakes: 3,
    seedReward: 150,
    badgeEmoji: '🏆',
    hamsterTitle: '전설의 햄신',
    desc: '단 하나의 유일한 정답만 존재합니다. 최고의 두뇌에 도전하세요!',
    requireAdvanced: true
  }
];

class SudokuEngine {
  static shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  static getBoxIndex(r, c, boxRows, boxCols, size) {
    const boxesPerRow = size / boxCols;
    return Math.floor(r / boxRows) * boxesPerRow + Math.floor(c / boxCols);
  }

  static popcount(mask) {
    let c = 0;
    while (mask) {
      mask &= mask - 1;
      c++;
    }
    return c;
  }

  /**
   * 비트마스크 + MRV(최소 후보 우선) 백트래킹으로 완성된 스도쿠 정답판 생성
   */
  static generateSolvedBoard(size, boxRows, boxCols) {
    const total = size * size;
    const board = new Array(total).fill(0);
    const fullMask = (1 << (size + 1)) - 2; // bits 1..size set

    const rowMask = new Array(size).fill(0);
    const colMask = new Array(size).fill(0);
    const boxMask = new Array(size).fill(0);

    const fill = (filledCount) => {
      if (filledCount === total) return true;

      // MRV: 후보 개수가 가장 적은 빈칸 선택
      let bestIdx = -1;
      let bestAvail = 0;
      let minCount = size + 1;

      for (let idx = 0; idx < total; idx++) {
        if (board[idx] !== 0) continue;
        const r = Math.floor(idx / size);
        const c = idx % size;
        const b = this.getBoxIndex(r, c, boxRows, boxCols, size);
        const used = rowMask[r] | colMask[c] | boxMask[b];
        const avail = fullMask & ~used;
        if (avail === 0) return false;
        const cnt = this.popcount(avail);
        if (cnt < minCount) {
          minCount = cnt;
          bestIdx = idx;
          bestAvail = avail;
          if (cnt === 1) break;
        }
      }

      const r = Math.floor(bestIdx / size);
      const c = bestIdx % size;
      const b = this.getBoxIndex(r, c, boxRows, boxCols, size);

      const candidates = [];
      for (let num = 1; num <= size; num++) {
        if (bestAvail & (1 << num)) candidates.push(num);
      }
      const shuffled = this.shuffle(candidates);

      for (const num of shuffled) {
        const bit = 1 << num;
        board[bestIdx] = num;
        rowMask[r] |= bit;
        colMask[c] |= bit;
        boxMask[b] |= bit;

        if (fill(filledCount + 1)) return true;

        board[bestIdx] = 0;
        rowMask[r] &= ~bit;
        colMask[c] &= ~bit;
        boxMask[b] &= ~bit;
      }
      return false;
    };

    fill(0);
    return board;
  }

  /**
   * 유일해 검증기: 해의 개수를 최대 limit(기본 2)까지만 초고속 카운트
   */
  static countSolutions(boardInput, size, boxRows, boxCols, limit = 2) {
    const total = size * size;
    const board = boardInput.slice();
    const fullMask = (1 << (size + 1)) - 2;

    const rowMask = new Array(size).fill(0);
    const colMask = new Array(size).fill(0);
    const boxMask = new Array(size).fill(0);

    let emptyCount = 0;
    for (let idx = 0; idx < total; idx++) {
      const val = board[idx];
      if (val === 0) {
        emptyCount++;
        continue;
      }
      const r = Math.floor(idx / size);
      const c = idx % size;
      const b = this.getBoxIndex(r, c, boxRows, boxCols, size);
      const bit = 1 << val;
      if ((rowMask[r] & bit) || (colMask[c] & bit) || (boxMask[b] & bit)) {
        return 0; // 잘못된 보드
      }
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;
    }

    let solutions = 0;

    const solve = (remaining) => {
      if (remaining === 0) {
        solutions++;
        return;
      }
      if (solutions >= limit) return;

      let bestIdx = -1;
      let bestAvail = 0;
      let minCount = size + 1;

      for (let idx = 0; idx < total; idx++) {
        if (board[idx] !== 0) continue;
        const r = Math.floor(idx / size);
        const c = idx % size;
        const b = this.getBoxIndex(r, c, boxRows, boxCols, size);
        const avail = fullMask & ~(rowMask[r] | colMask[c] | boxMask[b]);
        if (avail === 0) return;
        const cnt = this.popcount(avail);
        if (cnt < minCount) {
          minCount = cnt;
          bestIdx = idx;
          bestAvail = avail;
          if (cnt === 1) break;
        }
      }

      const r = Math.floor(bestIdx / size);
      const c = bestIdx % size;
      const b = this.getBoxIndex(r, c, boxRows, boxCols, size);

      let mask = bestAvail;
      while (mask && solutions < limit) {
        const bit = mask & -mask;
        mask ^= bit;
        const num = Math.round(Math.log2(bit));

        board[bestIdx] = num;
        rowMask[r] |= bit;
        colMask[c] |= bit;
        boxMask[b] |= bit;

        solve(remaining - 1);

        board[bestIdx] = 0;
        rowMask[r] &= ~bit;
        colMask[c] &= ~bit;
        boxMask[b] &= ~bit;
      }
    };

    solve(emptyCount);
    return solutions;
  }

  /**
   * 초급 검증용: 기본 논리(Naked Single + Hidden Single)만으로 완전히 풀리는지 테스트
   */
  static isSolvableBySingles(puzzleInput, size, boxRows, boxCols) {
    const board = puzzleInput.slice();
    let progress = true;
    while (progress) {
      progress = false;
      const hint = this.findLogicalHint(board, null, size, boxRows, boxCols, true);
      if (hint && (hint.type === 'naked_single' || hint.type === 'hidden_single')) {
        board[hint.index] = hint.value;
        progress = true;
      }
    }
    return board.every((v) => v !== 0);
  }

  /**
   * 단계 설정에 맞춰 유일해가 보장된 퍼즐 생성
   */
  static generatePuzzle(stageConfig) {
    const { size, boxRows, boxCols, holes, requireSinglesOnly, requireAdvanced } = stageConfig;
    const total = size * size;

    let bestPuzzle = null;
    let bestSolution = null;
    let bestDug = -1;

    const maxAttempts = requireAdvanced ? 10 : (requireSinglesOnly ? 6 : (holes >= 56 ? 5 : 2));

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const solution = this.generateSolvedBoard(size, boxRows, boxCols);
      const puzzle = solution.slice();

      // 대칭 + 랜덤 혼합 구멍 뚫기로 아름다운 배치 유도
      const indices = this.shuffle([...Array(total).keys()]);
      let dug = 0;

      for (const idx of indices) {
        if (dug >= holes) break;
        if (puzzle[idx] === 0) continue;

        const backup = puzzle[idx];
        puzzle[idx] = 0;

        // 유일해 검사
        const solCount = this.countSolutions(puzzle, size, boxRows, boxCols, 2);
        if (solCount !== 1) {
          puzzle[idx] = backup;
          continue;
        }

        if (requireSinglesOnly && !this.isSolvableBySingles(puzzle, size, boxRows, boxCols)) {
          puzzle[idx] = backup;
          continue;
        }

        dug++;
      }

      if (dug > bestDug) {
        bestDug = dug;
        bestPuzzle = puzzle;
        bestSolution = solution;
      }
      if (requireAdvanced && this.isSolvableBySingles(puzzle, size, boxRows, boxCols)) {
        continue;
      }
      if (dug >= holes) break;
    }

    return {
      puzzle: bestPuzzle,
      solution: bestSolution,
      holesCount: bestDug
    };
  }

  /**
   * 각 칸의 가능한 후보 숫자 집합 계산
   */
  static getCandidatesMap(board, size, boxRows, boxCols) {
    const total = size * size;
    const candidates = new Array(total).fill(null);

    for (let idx = 0; idx < total; idx++) {
      if (board[idx] !== 0) {
        candidates[idx] = [];
        continue;
      }
      const r = Math.floor(idx / size);
      const c = idx % size;
      const br = Math.floor(r / boxRows) * boxRows;
      const bc = Math.floor(c / boxCols) * boxCols;

      const used = new Set();
      for (let i = 0; i < size; i++) {
        if (board[r * size + i] !== 0) used.add(board[r * size + i]);
        if (board[i * size + c] !== 0) used.add(board[i * size + c]);
      }
      for (let dr = 0; dr < boxRows; dr++) {
        for (let dc = 0; dc < boxCols; dc++) {
          const val = board[(br + dr) * size + (bc + dc)];
          if (val !== 0) used.add(val);
        }
      }

      const avail = [];
      for (let n = 1; n <= size; n++) {
        if (!used.has(n)) avail.push(n);
      }
      candidates[idx] = avail;
    }
    return candidates;
  }

  /**
   * 현재 보드에서 충돌(중복)하는 칸 인덱스 Set 반환
   */
  static findConflicts(board, size, boxRows, boxCols) {
    const conflicts = new Set();
    const total = size * size;

    for (let idx = 0; idx < total; idx++) {
      const val = board[idx];
      if (val === 0) continue;

      const r = Math.floor(idx / size);
      const c = idx % size;
      const br = Math.floor(r / boxRows) * boxRows;
      const bc = Math.floor(c / boxCols) * boxCols;

      // 같은 행
      for (let cc = 0; cc < size; cc++) {
        const other = r * size + cc;
        if (other !== idx && board[other] === val) {
          conflicts.add(idx);
          conflicts.add(other);
        }
      }
      // 같은 열
      for (let rr = 0; rr < size; rr++) {
        const other = rr * size + c;
        if (other !== idx && board[other] === val) {
          conflicts.add(idx);
          conflicts.add(other);
        }
      }
      // 같은 박스
      for (let dr = 0; dr < boxRows; dr++) {
        for (let dc = 0; dc < boxCols; dc++) {
          const other = (br + dr) * size + (bc + dc);
          if (other !== idx && board[other] === val) {
            conflicts.add(idx);
            conflicts.add(other);
          }
        }
      }
    }
    return conflicts;
  }

  /**
   * 햄찌의 스마트 논리 힌트: 왜 그 칸에 그 숫자가 들어가는지 친절하게 설명
   */
  static findLogicalHint(board, solution, size, boxRows, boxCols, silent = false) {
    // 1. 먼저 틀리게 입력된 칸이 있는지 확인 (solution이 주어졌을 때)
    if (solution) {
      for (let idx = 0; idx < board.length; idx++) {
        if (board[idx] !== 0 && board[idx] !== solution[idx]) {
          const r = Math.floor(idx / size) + 1;
          const c = (idx % size) + 1;
          return {
            type: 'fix_error',
            index: idx,
            value: solution[idx],
            message: silent
              ? ''
              : `앗! ${r}행 ${c}열의 숫자가 정답과 달라요. 햄찌가 바른 길로 고쳐줄게요!`
          };
        }
      }
    }

    const cands = this.getCandidatesMap(board, size, boxRows, boxCols);

    // 2. 외톨이 칸 (Naked Single): 후보가 단 1개인 빈칸
    for (let idx = 0; idx < board.length; idx++) {
      if (board[idx] === 0 && cands[idx].length === 1) {
        const val = cands[idx][0];
        const r = Math.floor(idx / size) + 1;
        const c = (idx % size) + 1;
        return {
          type: 'naked_single',
          index: idx,
          value: val,
          message: silent
            ? ''
            : `💡 [외톨이 숫자 발견!] ${r}행 ${c}열은 가로·세로·박스에 다른 숫자들이 모두 있어서 '${val}'만 들어갈 수 있어요!`
        };
      }
    }

    // 3. 숨은 외톨이 (Hidden Single) - 박스 단위
    const boxesPerRow = size / boxCols;
    for (let b = 0; b < size; b++) {
      const br = Math.floor(b / boxesPerRow) * boxRows;
      const bc = (b % boxesPerRow) * boxCols;
      const cells = [];
      for (let dr = 0; dr < boxRows; dr++) {
        for (let dc = 0; dc < boxCols; dc++) {
          cells.push((br + dr) * size + (bc + dc));
        }
      }
      for (let num = 1; num <= size; num++) {
        if (cells.some((i) => board[i] === num)) continue;
        const possible = cells.filter((i) => board[i] === 0 && cands[i].includes(num));
        if (possible.length === 1) {
          const target = possible[0];
          const r = Math.floor(target / size) + 1;
          const c = (target % size) + 1;
          return {
            type: 'hidden_single',
            index: target,
            value: num,
            relatedCells: cells,
            message: silent
              ? ''
              : `🌻 [박스 속 숨은 자리!] 이 네모 박스에서 '${num}'이 들어갈 수 있는 빈칸은 ${r}행 ${c}열 딱 한 곳뿐이에요!`
          };
        }
      }
    }

    // 4. 숨은 외톨이 (Hidden Single) - 가로줄(행) 단위
    for (let r = 0; r < size; r++) {
      const cells = [];
      for (let c = 0; c < size; c++) cells.push(r * size + c);
      for (let num = 1; num <= size; num++) {
        if (cells.some((i) => board[i] === num)) continue;
        const possible = cells.filter((i) => board[i] === 0 && cands[i].includes(num));
        if (possible.length === 1) {
          const target = possible[0];
          const col = (target % size) + 1;
          return {
            type: 'hidden_single',
            index: target,
            value: num,
            relatedCells: cells,
            message: silent
              ? ''
              : `🔍 [가로줄 스캔!] ${r + 1}번째 가로줄에서 '${num}'이 들어갈 수 있는 자리는 ${col}열뿐이에요!`
          };
        }
      }
    }

    // 5. 숨은 외톨이 (Hidden Single) - 세로줄(열) 단위
    for (let c = 0; c < size; c++) {
      const cells = [];
      for (let r = 0; r < size; r++) cells.push(r * size + c);
      for (let num = 1; num <= size; num++) {
        if (cells.some((i) => board[i] === num)) continue;
        const possible = cells.filter((i) => board[i] === 0 && cands[i].includes(num));
        if (possible.length === 1) {
          const target = possible[0];
          const row = Math.floor(target / size) + 1;
          return {
            type: 'hidden_single',
            index: target,
            value: num,
            relatedCells: cells,
            message: silent
              ? ''
              : `🔍 [세로줄 스캔!] ${c + 1}번째 세로줄에서 '${num}'이 들어갈 수 있는 자리는 ${row}행뿐이에요!`
          };
        }
      }
    }

    // 6. 고급 단계 폴백: 후보가 가장 적은(2개 등) 핵심 돌파구 칸을 골라 해결
    if (solution) {
      let bestIdx = -1;
      let minLen = size + 1;
      for (let idx = 0; idx < board.length; idx++) {
        if (board[idx] === 0 && cands[idx].length > 0 && cands[idx].length < minLen) {
          minLen = cands[idx].length;
          bestIdx = idx;
        }
      }
      if (bestIdx !== -1) {
        const r = Math.floor(bestIdx / size) + 1;
        const c = (bestIdx % size) + 1;
        return {
          type: 'advanced_breakthrough',
          index: bestIdx,
          value: solution[bestIdx],
          message: `✨ [고수 돌파구!] ${r}행 ${c}열(후보: ${cands[bestIdx].join(', ')})의 심화 추론 정답은 '${solution[bestIdx]}'이에요! 여기서부터 실마리가 풀릴 거예요!`
        };
      }
    }

    return null;
  }
}

window.STAGES = STAGES;
window.SudokuEngine = SudokuEngine;
