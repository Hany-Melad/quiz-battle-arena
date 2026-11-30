// Quiz Battle Arena - Full Enhanced Client Logic
const app = {
  socket: null,
  soundEnabled: true,
  audioCtx: null,

  // Current Logged-in User
  currentUser: null,

  // Match / Room State
  currentRoom: null,
  taxonomyData: null,
  timerInterval: null,
  currentQuestion: null,
  hasAnswered: false,
  authMode: 'login', // 'login' or 'register'
  adminFilter: 'PENDING',

  init() {
    this.initAudio();
    this.restoreUserSession();
    this.initSocket();
    this.setupEventListeners();
    this.loadTaxonomy();
  },

  // Audio Synthesizer
  initAudio() {
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      this.audioCtx = new AudioContext();
    } catch (e) {
      console.warn('Web Audio not supported');
    }
  },

  playSound(type) {
    if (!this.soundEnabled || !this.audioCtx) return;
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }

    const ctx = this.audioCtx;
    const now = ctx.currentTime;

    if (type === 'click') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(450, now);
      osc.frequency.exponentialRampToValueAtTime(150, now + 0.08);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.08);
    } else if (type === 'beep') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(700, now);
      gain.gain.setValueAtTime(0.25, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
    } else if (type === 'start') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(500, now);
      osc.frequency.exponentialRampToValueAtTime(1000, now + 0.3);
      gain.gain.setValueAtTime(0.3, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.3);
    } else if (type === 'correct') {
      [523.25, 659.25, 783.99, 1046.50].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.setValueAtTime(freq, now + idx * 0.07);
        gain.gain.setValueAtTime(0.2, now + idx * 0.07);
        gain.gain.exponentialRampToValueAtTime(0.01, now + idx * 0.07 + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.07);
        osc.stop(now + idx * 0.07 + 0.25);
      });
    } else if (type === 'wrong') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(160, now);
      gain.gain.setValueAtTime(0.25, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.35);
    } else if (type === 'fanfare') {
      [587.33, 659.25, 783.99, 880, 1046.50].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.12);
        gain.gain.setValueAtTime(0.3, now + idx * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.01, now + idx * 0.12 + 0.4);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.12);
        osc.stop(now + idx * 0.12 + 0.4);
      });
    }
  },

  // Authentication State
  restoreUserSession() {
    const saved = localStorage.getItem('quiz_user');
    if (saved) {
      try {
        this.currentUser = JSON.parse(saved);
        this.updateUserUI();
      } catch (e) {
        localStorage.removeItem('quiz_user');
      }
    } else {
      this.updateUserUI();
    }
  },

  updateUserUI() {
    const avatarEl = document.getElementById('header-user-avatar');
    const nameEl = document.getElementById('header-user-name');
    const subEl = document.getElementById('header-user-sub');
    const btnLogout = document.getElementById('btn-logout');
    const navTeacher = document.getElementById('nav-teacher-dash');
    const navAdmin = document.getElementById('nav-admin-dash');
    const navCenterQr = document.getElementById('nav-center-qr');

    if (this.currentUser) {
      avatarEl.textContent = this.currentUser.avatar || '👤';
      nameEl.textContent = this.currentUser.name;

      if (this.currentUser.role === 'student') {
        subEl.textContent = `⭐ ${this.currentUser.globalScore || 0} نقطة`;
        navTeacher.classList.add('hidden');
        navAdmin.classList.add('hidden');
        if (navCenterQr) navCenterQr.classList.add('hidden');
      } else if (this.currentUser.role === 'teacher') {
        subEl.textContent = 'معلم صانع أسئلة 👨‍🏫';
        navTeacher.classList.remove('hidden');
        navAdmin.classList.add('hidden');
        if (navCenterQr) navCenterQr.classList.add('hidden');
      } else if (this.currentUser.role === 'admin') {
        subEl.textContent = 'مشرف المنصة 🛡️';
        navTeacher.classList.remove('hidden');
        navAdmin.classList.remove('hidden');
        if (navCenterQr) navCenterQr.classList.remove('hidden');
      }

      btnLogout.classList.remove('hidden');
    } else {
      avatarEl.textContent = '👤';
      nameEl.textContent = 'تسجيل الدخول';
      subEl.textContent = 'اضغط هنا';
      btnLogout.classList.add('hidden');
      navTeacher.classList.add('hidden');
      navAdmin.classList.add('hidden');
      if (navCenterQr) navCenterQr.classList.add('hidden');
    }
  },

  toggleAuthModal(show) {
    const modal = document.getElementById('modal-auth');
    if (show) {
      modal.classList.remove('hidden');
    } else {
      modal.classList.add('hidden');
    }
    this.playSound('click');
  },

  switchAuthMode(mode) {
    this.authMode = mode;
    const tabLogin = document.getElementById('tab-login');
    const tabRegister = document.getElementById('tab-register');
    const regFields = document.getElementById('register-fields');
    const btnSubmit = document.getElementById('btn-auth-submit');
    const modalTitle = document.getElementById('auth-modal-title');

    if (mode === 'register') {
      tabLogin.classList.remove('active');
      tabRegister.classList.add('active');
      regFields.classList.remove('hidden');
      btnSubmit.textContent = 'إنشاء الحساب 🚀';
      modalTitle.textContent = 'إنشاء حساب جديد بالمنصة ⚡';
    } else {
      tabRegister.classList.remove('active');
      tabLogin.classList.add('active');
      regFields.classList.add('hidden');
      btnSubmit.textContent = 'دخول 🚀';
      modalTitle.textContent = 'تسجيل الدخول إلى المنصة ⚡';
    }
    this.playSound('click');
  },

  handleRoleChangeInAuth() {
    const role = document.getElementById('auth-role').value;
    const avatarOpts = document.querySelectorAll('#auth-avatar-picker .avatar-option');
    if (role === 'teacher') {
      avatarOpts.forEach(o => o.classList.remove('selected'));
      const teacherOpt = document.querySelector('#auth-avatar-picker [data-avatar="👨‍🏫"]');
      if (teacherOpt) teacherOpt.classList.add('selected');
    }
  },

  async handleAuthSubmit(e) {
    e.preventDefault();
    const username = document.getElementById('auth-username').value.trim();
    const password = document.getElementById('auth-password').value.trim();

    if (this.authMode === 'login') {
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password })
        });
        const data = await res.json();
        if (res.ok && data.success) {
          this.currentUser = data.user;
          localStorage.setItem('quiz_user', JSON.stringify(data.user));
          this.updateUserUI();
          this.toggleAuthModal(false);
          alert(`مرحباً بك يا ${data.user.name}! 🎉`);
          if (data.user.role === 'teacher') this.showScreen('screen-teacher');
          else if (data.user.role === 'admin') this.showScreen('screen-admin');
          else this.showScreen('screen-home');
        } else {
          alert(data.error || 'فشل تسجيل الدخول');
        }
      } catch (err) {
        alert('تعذر الاتصال بالسيرفر');
      }
    } else {
      // Register
      const name = document.getElementById('auth-name').value.trim();
      const role = document.getElementById('auth-role').value;
      const selectedAvatarEl = document.querySelector('#auth-avatar-picker .avatar-option.selected');
      const avatar = selectedAvatarEl ? selectedAvatarEl.getAttribute('data-avatar') : '🎮';

      try {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password, name, role, avatar })
        });
        const data = await res.json();
        if (res.ok && data.success) {
          this.currentUser = data.user;
          localStorage.setItem('quiz_user', JSON.stringify(data.user));
          this.updateUserUI();
          this.toggleAuthModal(false);
          alert(`تم إنشاء الحساب بنجاح! مرحباً بك يا ${data.user.name}`);
          if (role === 'teacher') this.showScreen('screen-teacher');
          else this.showScreen('screen-home');
        } else {
          alert(data.error || 'حدث خطأ أثناء إنشاء الحساب');
        }
      } catch (err) {
        alert('تعذر الاتصال بالسيرفر');
      }
    }
  },

  logout() {
    this.currentUser = null;
    localStorage.removeItem('quiz_user');
    this.updateUserUI();
    this.showScreen('screen-home');
    alert('تم تسجيل الخروج بنجاح');
  },

  // Setup Screen & Dropdowns
  async loadTaxonomy() {
    try {
      const res = await fetch('/api/taxonomy');
      this.taxonomyData = await res.json();

      // Populate student grade select
      const studentGradeSelect = document.getElementById('select-grade');
      studentGradeSelect.innerHTML = '<option value="">-- اختر المرحلة الدراسية --</option>';
      this.taxonomyData.grades.forEach(g => {
        studentGradeSelect.innerHTML += `<option value="${g.name}">${g.name}</option>`;
      });

      // Populate teacher modal grade select
      const teacherGradeSelect = document.getElementById('new-q-grade');
      teacherGradeSelect.innerHTML = '<option value="">-- اختر المرحلة الدراسية --</option>';
      this.taxonomyData.grades.forEach(g => {
        teacherGradeSelect.innerHTML += `<option value="${g.name}">${g.name}</option>`;
      });

      if (this.taxonomyData.grades.length > 0) {
        studentGradeSelect.value = this.taxonomyData.grades[0].name;
        this.handleGradeChange();
      }
    } catch (e) {
      console.error('Error loading taxonomy:', e);
    }
  },

  handleGradeChange() {
    const selectedGrade = document.getElementById('select-grade').value;
    const subjectSelect = document.getElementById('select-subject');
    subjectSelect.innerHTML = '<option value="">-- اختر المادة --</option>';

    if (!this.taxonomyData) return;
    const gradeObj = this.taxonomyData.grades.find(g => g.name === selectedGrade);
    if (gradeObj && gradeObj.subjects) {
      gradeObj.subjects.forEach(subj => {
        subjectSelect.innerHTML += `<option value="${subj}">${subj}</option>`;
      });
      if (gradeObj.subjects.length > 0) {
        subjectSelect.value = gradeObj.subjects[0];
      }
    }
  },

  handleTeacherGradeChange() {
    const selectedGrade = document.getElementById('new-q-grade').value;
    const subjectSelect = document.getElementById('new-q-subject');
    subjectSelect.innerHTML = '<option value="">-- اختر المادة --</option>';

    if (!this.taxonomyData) return;
    const gradeObj = this.taxonomyData.grades.find(g => g.name === selectedGrade);
    if (gradeObj && gradeObj.subjects) {
      gradeObj.subjects.forEach(subj => {
        subjectSelect.innerHTML += `<option value="${subj}">${subj}</option>`;
      });
      if (gradeObj.subjects.length > 0) {
        subjectSelect.value = gradeObj.subjects[0];
      }
    }
  },

  startStudentFlow() {
    if (!this.currentUser) {
      this.toggleAuthModal(true);
      return;
    }

    if (this.currentUser.role !== 'student') {
      alert('أنت مسجل حالياً كـ ' + (this.currentUser.role === 'teacher' ? 'معلم' : 'مشرف') + '. يمكنك التنافس كطالب أو إنشاء حساب طالب.');
    }

    document.getElementById('setup-name-display').textContent = this.currentUser.name;
    document.getElementById('setup-avatar-display').textContent = this.currentUser.avatar || '⚡';
    document.getElementById('setup-score-display').textContent = `⭐ الرصيد العام: ${this.currentUser.globalScore || 0} نقطة`;

    this.showScreen('screen-student-setup');
  },

  openTeacherOrLogin() {
    if (!this.currentUser) {
      this.toggleAuthModal(true);
      return;
    }
    if (this.currentUser.role === 'admin') {
      this.showScreen('screen-admin');
    } else if (this.currentUser.role === 'teacher') {
      this.showScreen('screen-teacher');
    } else {
      alert('حسابك الحالي مسجل كـ "طالب". لوحة المعلم والمشرف تتطلب حساب معلم أو مشرف.');
    }
  },

  // Socket.io Events
  initSocket() {
    this.socket = io();

    this.socket.on('lobby_update', (data) => {
      this.currentRoom = data;
      this.renderLobby(data);
    });

    this.socket.on('countdown_start', ({ count }) => {
      this.showCountdown(count);
    });

    this.socket.on('countdown_tick', ({ count }) => {
      this.updateCountdown(count);
    });

    this.socket.on('new_question', (questionData) => {
      this.hideCountdown();
      this.renderQuestion(questionData);
    });

    this.socket.on('player_locked_in', (info) => {
      this.updatePlayerLockedStatus(info);
    });

    this.socket.on('round_summary', (summaryData) => {
      this.renderRoundSummary(summaryData);
    });

    this.socket.on('game_over', (finalData) => {
      this.renderGameOver(finalData);
    });
  },

  setupEventListeners() {
    // Avatar selection in auth modal
    document.querySelectorAll('#auth-avatar-picker .avatar-option').forEach(el => {
      el.addEventListener('click', () => {
        document.querySelectorAll('#auth-avatar-picker .avatar-option').forEach(opt => opt.classList.remove('selected'));
        el.classList.add('selected');
        this.playSound('click');
      });
    });

    // Sound toggle
    const btnSound = document.getElementById('btn-sound-toggle');
    btnSound.addEventListener('click', () => {
      this.soundEnabled = !this.soundEnabled;
      btnSound.textContent = this.soundEnabled ? '🔊' : '🔇';
    });
  },

  showScreen(screenId) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    const target = document.getElementById(screenId);
    if (target) target.classList.add('active');

    // Update active nav button
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    if (screenId === 'screen-home') document.querySelectorAll('.nav-btn')[0]?.classList.add('active');

    this.playSound('click');

    // Lifecycle hooks
    if (screenId === 'screen-teacher') this.loadTeacherMyQuestions();
    if (screenId === 'screen-admin') this.loadAdminQuestions(this.adminFilter);
  },

  joinLobby() {
    const grade = document.getElementById('select-grade').value;
    const subject = document.getElementById('select-subject').value;

    if (!grade || !subject) {
      alert('يرجى اختيار المرحلة والمادة الدراسية');
      return;
    }

    const userId = this.currentUser ? this.currentUser.id : null;
    const name = this.currentUser ? this.currentUser.name : `متسابق ${Math.floor(Math.random() * 900 + 100)}`;
    const avatar = this.currentUser ? this.currentUser.avatar : '🎮';
    const globalScore = this.currentUser ? (this.currentUser.globalScore || 0) : 0;

    this.socket.emit('join_lobby', {
      userId,
      name,
      avatar,
      grade,
      subject,
      globalScore
    });

    this.showScreen('screen-lobby');
  },

  leaveLobby() {
    window.location.reload();
  },

  forceStartMatch() {
    this.playSound('click');
    this.socket.emit('force_start_match');
  },

  renderLobby(data) {
    document.getElementById('lobby-room-id').textContent = `غرفة #${data.roomId}`;
    document.getElementById('lobby-title').textContent = `تحدي ${data.subject}`;
    document.getElementById('lobby-meta').textContent = `المرحلة: ${data.grade} | المادة: ${data.subject}`;
    document.getElementById('lobby-count').textContent = data.players.length;

    const percent = (data.players.length / data.capacity) * 100;
    document.getElementById('lobby-progress-bar').style.width = `${percent}%`;

    const remaining = data.capacity - data.players.length;
    if (remaining > 0) {
      document.getElementById('lobby-status-text').textContent = `بانتظار انضمام ${remaining} متسابقين آخرين لبدء التحدي المباشر تلقائياً...`;
    } else {
      document.getElementById('lobby-status-text').textContent = `اكتملت الغرفة (5/5)! انطلاق التحدي في 4 أسئلة خلال ثوانٍ...`;
    }

    // Render 5 Player Slots with Global Score Badge
    const container = document.getElementById('player-slots-container');
    container.innerHTML = '';

    for (let i = 0; i < data.capacity; i++) {
      const player = data.players[i];
      if (player) {
        const isMe = (player.socketId === this.socket.id);
        container.innerHTML += `
          <div class="slot-card filled ${isMe ? 'is-me' : ''}">
            <div class="slot-avatar">${player.avatar}</div>
            <div class="slot-name">${player.name} ${isMe ? '(أنت)' : ''}</div>
            <div class="slot-global-score">⭐ ${player.globalScore || 0} نقطة</div>
            <span class="slot-badge ready">جاهز للتحدي ✓</span>
          </div>
        `;
      } else {
        container.innerHTML += `
          <div class="slot-card">
            <div class="slot-avatar" style="opacity: 0.3;">👤</div>
            <div class="slot-name" style="color: var(--text-muted);">لاعب ${i + 1}</div>
            <div class="slot-global-score" style="opacity: 0.3;">-</div>
            <span class="slot-badge waiting">في الانتظار...</span>
          </div>
        `;
      }
    }
  },

  showCountdown(count) {
    const overlay = document.getElementById('countdown-overlay');
    const numEl = document.getElementById('countdown-number');
    overlay.classList.remove('hidden');
    numEl.textContent = count;
    this.playSound('beep');
  },

  updateCountdown(count) {
    const numEl = document.getElementById('countdown-number');
    numEl.textContent = count;
    if (count > 0) {
      this.playSound('beep');
    }
  },

  hideCountdown() {
    const overlay = document.getElementById('countdown-overlay');
    overlay.classList.add('hidden');
    this.playSound('start');
  },

  renderQuestion(data) {
    this.currentQuestion = data;
    this.hasAnswered = false;
    this.showScreen('screen-arena');

    document.getElementById('q-counter').textContent = `سؤال ${data.questionIndex} من ${data.totalQuestions}`;
    document.getElementById('question-text').textContent = data.question;

    // Display Teacher Attribution
    document.getElementById('question-teacher-name').textContent = data.teacherName || 'معلم معتمد';

    // Reset round banner
    document.getElementById('round-banner').classList.add('hidden');

    // Reset Options
    for (let i = 0; i < 4; i++) {
      const btn = document.querySelector(`.opt-${i}`);
      const textEl = document.getElementById(`opt-text-${i}`);
      textEl.textContent = data.options[i] || '';
      btn.disabled = false;
      btn.className = `option-card opt-${i}`;
    }

    this.renderMiniPlayerBadges();
    this.startQuestionTimer(data.timeLimit, data.startTime);
  },

  renderMiniPlayerBadges() {
    const container = document.getElementById('arena-players-badges');
    if (!this.currentRoom) return;

    container.innerHTML = this.currentRoom.players.map(p => `
      <div class="player-mini-badge" id="badge-${p.socketId}" title="${p.name}">
        <span class="player-mini-avatar">${p.avatar}</span>
        <span class="player-mini-name">${p.name.substring(0, 7)}</span>
        <span class="badge-status">⏳</span>
      </div>
    `).join('');
  },

  startQuestionTimer(timeLimitSeconds, serverStartTime) {
    if (this.timerInterval) clearInterval(this.timerInterval);

    const totalMs = timeLimitSeconds * 1000;
    const barEl = document.getElementById('question-timer-bar');
    const textEl = document.getElementById('question-timer-text');

    const update = () => {
      const elapsed = Date.now() - serverStartTime;
      const remainingMs = Math.max(0, totalMs - elapsed);
      const remainingSec = Math.ceil(remainingMs / 1000);
      const percent = (remainingMs / totalMs) * 100;

      barEl.style.width = `${percent}%`;
      textEl.textContent = `${remainingSec}s`;

      if (remainingMs <= 0) {
        clearInterval(this.timerInterval);
        this.disableOptions();
      }
    };

    update();
    this.timerInterval = setInterval(update, 100);
  },

  submitAnswer(optionIndex) {
    if (this.hasAnswered) return;
    this.hasAnswered = true;
    this.playSound('click');

    const card = document.querySelector(`.opt-${optionIndex}`);
    if (card) card.classList.add('selected');

    this.disableOptions();
    this.socket.emit('submit_answer', { optionIndex });
  },

  disableOptions() {
    for (let i = 0; i < 4; i++) {
      const btn = document.querySelector(`.opt-${i}`);
      if (btn) btn.disabled = true;
    }
  },

  updatePlayerLockedStatus(info) {
    const badge = document.getElementById(`badge-${info.socketId}`);
    if (badge) {
      badge.classList.add('answered');
      badge.querySelector('.badge-status').textContent = '✓';
    }
  },

  renderRoundSummary(summary) {
    if (this.timerInterval) clearInterval(this.timerInterval);

    for (let i = 0; i < 4; i++) {
      const btn = document.querySelector(`.opt-${i}`);
      if (i === summary.correctIndex) {
        btn.classList.add('correct');
      } else if (btn.classList.contains('selected')) {
        btn.classList.add('wrong');
      }
    }

    const myResult = summary.results.find(r => r.socketId === this.socket.id);
    const banner = document.getElementById('round-banner');
    const title = document.getElementById('round-banner-title');
    const desc = document.getElementById('round-banner-desc');

    banner.classList.remove('hidden', 'correct', 'wrong');

    if (myResult && myResult.isCorrect) {
      this.playSound('correct');
      banner.classList.add('correct');
      title.textContent = 'إجابة صحيحة وممتازة! 🎯';
      const sec = (myResult.timeMs / 1000).toFixed(2);
      desc.textContent = `+${myResult.pointsEarned} نقطة (زمن الإجابة: ${sec} ثانية)`;
    } else {
      this.playSound('wrong');
      banner.classList.add('wrong');
      title.textContent = 'إجابة خاطئة أو انتهى الوقت! ❌';
      desc.textContent = `الإجابة الصحيحة هي: الخيار (${['أ', 'ب', 'ج', 'د'][summary.correctIndex]})`;
    }
  },

  renderGameOver(data) {
    this.playSound('fanfare');
    this.showScreen('screen-gameover');

    const leaderboard = data.leaderboard;
    const podiumContainer = document.getElementById('podium-container');
    podiumContainer.innerHTML = '';

    const first = leaderboard[0];
    const second = leaderboard[1];
    const third = leaderboard[2];

    let podiumHtml = '';

    if (second) {
      podiumHtml += `
        <div class="podium-place">
          <div class="podium-avatar">${second.avatar}</div>
          <div class="podium-name">${second.name}</div>
          <div class="podium-score">${second.score} نقطة</div>
          <div class="podium-points-tag">+${second.globalPointsAwarded} نقاط ⭐</div>
          <div class="podium-pillar pillar-2">
            <span class="pillar-rank">🥈</span>
            <span>المركز الثاني</span>
          </div>
        </div>
      `;
    }

    if (first) {
      podiumHtml += `
        <div class="podium-place">
          <div class="podium-avatar">${first.avatar}</div>
          <div class="podium-name">${first.name} 👑</div>
          <div class="podium-score">${first.score} نقطة</div>
          <div class="podium-points-tag">+${first.globalPointsAwarded} نقاط ⭐</div>
          <div class="podium-pillar pillar-1">
            <span class="pillar-rank">🥇</span>
            <span>البطل الأول</span>
          </div>
        </div>
      `;
    }

    if (third) {
      podiumHtml += `
        <div class="podium-place">
          <div class="podium-avatar">${third.avatar}</div>
          <div class="podium-name">${third.name}</div>
          <div class="podium-score">${third.score} نقطة</div>
          <div class="podium-points-tag">+${third.globalPointsAwarded} نقاط ⭐</div>
          <div class="podium-pillar pillar-3">
            <span class="pillar-rank">🥉</span>
            <span>المركز الثالث</span>
          </div>
        </div>
      `;
    }

    podiumContainer.innerHTML = podiumHtml;

    // Full Standings Table with Reverse Points & Speed
    const tbody = document.getElementById('final-leaderboard-body');
    tbody.innerHTML = leaderboard.map(p => {
      const isMe = (p.socketId === this.socket.id);
      const totalSec = (p.totalTimeMs / 1000).toFixed(2);
      const rankBadge = p.rank === 1 ? '🥇 الأول' : p.rank === 2 ? '🥈 الثاني' : p.rank === 3 ? '🥉 الثالث' : `#${p.rank}`;

      // Update my local user global score if applicable
      if (isMe && this.currentUser && p.newGlobalScore !== undefined) {
        this.currentUser.globalScore = p.newGlobalScore;
        localStorage.setItem('quiz_user', JSON.stringify(this.currentUser));
        this.updateUserUI();
      }

      return `
        <tr class="${isMe ? 'highlight-row' : ''}">
          <td><strong>${rankBadge}</strong></td>
          <td>${p.avatar} ${p.name} ${isMe ? '(أنت)' : ''}</td>
          <td><strong style="color: var(--color-gold);">${p.score}</strong></td>
          <td><span style="color: var(--color-cyan); font-weight: 700;">⏱️ ${totalSec} ثانية</span></td>
          <td><strong style="color: var(--color-gold);">+${p.globalPointsAwarded} ⭐</strong></td>
          <td><strong style="color: var(--color-emerald);">${p.newGlobalScore || (p.globalScore + p.globalPointsAwarded)} ⭐</strong></td>
        </tr>
      `;
    }).join('');

    // Render Question Review and Student Rating Section
    this.renderQuestionsReview(data.questionsReview || []);
  },

  renderQuestionsReview(questions) {
    const listEl = document.getElementById('review-questions-list');
    if (!questions || questions.length === 0) {
      listEl.innerHTML = '<p style="color: var(--text-muted);">لا توجد أسئلة للعرض.</p>';
      return;
    }

    listEl.innerHTML = questions.map((q, idx) => {
      const correctText = q.options[q.correctIndex] || '';
      return `
        <div class="review-question-card" id="rev-q-${q.id}">
          <div class="review-q-title">سؤال ${idx + 1}: ${q.question}</div>
          <div class="review-q-details">
            <span>✅ الإجابة الصحيحة: <strong style="color: var(--color-emerald);">${correctText}</strong></span>
            <span>👨‍🏫 إعداد الأستاذ: <strong style="color: var(--color-cyan);">${q.teacherName || 'معلم معتمد'}</strong></span>
          </div>

          <div class="review-rating-bar">
            <span style="font-size: 0.9rem; font-weight: 700;">قيم صعوبة السؤال:</span>
            <button class="rating-btn r-easy" onclick="app.rateQuestion('${q.id}', 1, this)">🟢 1 (سهل)</button>
            <button class="rating-btn r-med" onclick="app.rateQuestion('${q.id}', 2, this)">🟡 2 (متوسط)</button>
            <button class="rating-btn r-hard" onclick="app.rateQuestion('${q.id}', 3, this)">🔴 3 (صعب)</button>
            <button class="rating-btn r-report" onclick="app.rateQuestion('${q.id}', 0, this)">⚠️ 0 (إبلاغ / خطأ)</button>
            <span class="rating-feedback hidden" id="feed-${q.id}" style="color: var(--color-emerald); font-size: 0.85rem; font-weight: 700;">شكراً لتقييمك! ✓</span>
          </div>
        </div>
      `;
    }).join('');
  },

  async rateQuestion(questionId, ratingValue, btnEl) {
    this.playSound('click');
    const studentId = this.currentUser ? this.currentUser.id : ('anon_' + this.socket.id);

    try {
      const res = await fetch(`/api/questions/${questionId}/rate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId, rating: ratingValue })
      });

      if (res.ok) {
        // Highlight chosen button
        const card = document.getElementById(`rev-q-${questionId}`);
        if (card) {
          card.querySelectorAll('.rating-btn').forEach(b => b.classList.remove('voted'));
          btnEl.classList.add('voted');
          const feed = document.getElementById(`feed-${questionId}`);
          if (feed) feed.classList.remove('hidden');
        }
      }
    } catch (e) {
      console.error('Error submitting rating:', e);
    }
  },

  playAgain() {
    window.location.reload();
  },

  // Students Global Leaderboard
  async openStudentsLeaderboard() {
    this.showScreen('screen-students-leaderboard');
    try {
      const res = await fetch('/api/leaderboard/students');
      const students = await res.json();
      const tbody = document.getElementById('global-students-leaderboard-body');

      tbody.innerHTML = students.map((s, idx) => {
        const rankBadge = idx === 0 ? '🥇 الأول' : idx === 1 ? '🥈 الثاني' : idx === 2 ? '🥉 الثالث' : `#${idx + 1}`;
        const isMe = this.currentUser && this.currentUser.id === s.id;

        return `
          <tr class="${isMe ? 'highlight-row' : ''}">
            <td><strong>${rankBadge}</strong></td>
            <td>${s.avatar || '🎮'} ${s.name} ${isMe ? '(أنت)' : ''}</td>
            <td><strong style="color: var(--color-gold); font-size: 1.1rem;">⭐ ${s.globalScore || 0}</strong></td>
            <td>${s.matchesPlayed || 0} جولة</td>
            <td><strong>${s.firstPlaces || 0} 🥇</strong></td>
          </tr>
        `;
      }).join('');
    } catch (e) {
      console.error(e);
    }
  },

  // Teachers Hall of Fame
  async openTeachersLeaderboard() {
    this.showScreen('screen-teachers-leaderboard');
    try {
      const res = await fetch('/api/leaderboard/teachers');
      const teachers = await res.json();
      const tbody = document.getElementById('teachers-hall-of-fame-body');

      tbody.innerHTML = teachers.map(t => `
        <tr>
          <td><strong>${t.avatar || '👨‍🏫'} ${t.name}</strong></td>
          <td><strong style="color: var(--color-gold);">${t.totalApproved} سؤال</strong></td>
          <td><span style="color: var(--color-emerald); font-weight: 700;">🟢 ${t.easyCount}</span></td>
          <td><span style="color: var(--color-gold); font-weight: 700;">🟡 ${t.mediumCount}</span></td>
          <td><span style="color: var(--color-rose); font-weight: 700;">🔥 ${t.hardCount}</span></td>
          <td><span style="color: var(--text-muted);">${t.unratedCount}</span></td>
        </tr>
      `).join('');
    } catch (e) {
      console.error(e);
    }
  },

  // Teacher Dashboard (My Questions)
  async loadTeacherMyQuestions() {
    if (!this.currentUser) return;
    try {
      const res = await fetch(`/api/questions?role=teacher&teacherId=${this.currentUser.id}`);
      const questions = await res.json();
      const tbody = document.getElementById('teacher-my-questions-body');

      tbody.innerHTML = questions.map(q => {
        let statusBadge = '<span class="slot-badge waiting">قيد المراجعة ⏳</span>';
        if (q.status === 'APPROVED') statusBadge = '<span class="slot-badge ready">معتمد للنشر ✅</span>';
        if (q.status === 'REJECTED') statusBadge = '<span class="slot-badge" style="background: rgba(239, 68, 68, 0.2); color: #f87171;">مرفوض ❌</span>';

        let diffBadge = '⚪ قيد التصنيف';
        if (q.calculatedDifficulty === 'EASY') diffBadge = '🟢 سهل';
        if (q.calculatedDifficulty === 'MEDIUM') diffBadge = '🟡 متوسط';
        if (q.calculatedDifficulty === 'HARD') diffBadge = '🔥 صعب';

        return `
          <tr>
            <td><span class="tag-badge">${q.grade}</span></td>
            <td><strong>${q.subject}</strong></td>
            <td>${q.question}</td>
            <td><strong style="color: var(--color-emerald);">${q.options[q.correctIndex]}</strong></td>
            <td>${statusBadge}</td>
            <td><strong>${diffBadge}</strong></td>
            <td>
              <button class="btn btn-danger" style="padding: 0.3rem 0.6rem; font-size: 0.8rem;" onclick="app.deleteQuestion('${q.id}')">حذف</button>
            </td>
          </tr>
        `;
      }).join('');
    } catch (e) {
      console.error(e);
    }
  },

  toggleAddQuestionModal(show) {
    if (!this.currentUser || (this.currentUser.role !== 'teacher' && this.currentUser.role !== 'admin')) {
      alert('يجب تسجيل الدخول كمعلم أو مشرف لإضافة أسئلة.');
      return;
    }

    const modal = document.getElementById('modal-add-question');
    if (show) {
      document.getElementById('modal-teacher-name-preview').textContent = this.currentUser.name;
      modal.classList.remove('hidden');
    } else {
      modal.classList.add('hidden');
    }
    this.playSound('click');
  },

  async handleCreateQuestion(e) {
    e.preventDefault();
    const grade = document.getElementById('new-q-grade').value;
    const subject = document.getElementById('new-q-subject').value;
    const question = document.getElementById('new-q-text').value.trim();
    const options = [
      document.getElementById('new-q-opt-0').value.trim(),
      document.getElementById('new-q-opt-1').value.trim(),
      document.getElementById('new-q-opt-2').value.trim(),
      document.getElementById('new-q-opt-3').value.trim()
    ];
    const correctIndex = parseInt(document.getElementById('new-q-correct').value, 10);
    const timeLimit = parseInt(document.getElementById('new-q-timelimit').value, 10);

    const teacherId = this.currentUser.id;
    const teacherName = this.currentUser.name;

    try {
      const res = await fetch('/api/questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ grade, subject, question, options, correctIndex, timeLimit, teacherId, teacherName })
      });

      if (res.ok) {
        alert('تم إرسال السؤال بنجاح! سيتم اعتماده ونشره في التحديات بعد مراجعة المشرف لضمان الجودة 🎉');
        this.toggleAddQuestionModal(false);
        document.getElementById('form-add-question').reset();
        this.loadTeacherMyQuestions();
      } else {
        alert('حدث خطأ أثناء حفظ السؤال');
      }
    } catch (err) {
      console.error(err);
    }
  },

  async deleteQuestion(id) {
    if (!confirm('هل أنت متأكد من حذف هذا السؤال؟')) return;
    try {
      await fetch(`/api/questions/${id}`, { method: 'DELETE' });
      this.loadTeacherMyQuestions();
      if (this.currentUser && this.currentUser.role === 'admin') {
        this.loadAdminQuestions(this.adminFilter);
      }
    } catch (e) {
      console.error(e);
    }
  },

  // Admin Dashboard
  async loadAdminQuestions(filter = 'PENDING') {
    this.adminFilter = filter;
    document.querySelectorAll('.admin-tabs button').forEach(b => b.className = 'btn btn-ghost');
    if (filter === 'PENDING') document.getElementById('btn-admin-pending').className = 'btn btn-primary';
    if (filter === 'APPROVED') document.getElementById('btn-admin-approved').className = 'btn btn-primary';
    if (filter === 'REPORTED') document.getElementById('btn-admin-reported').className = 'btn btn-primary';

    try {
      const res = await fetch('/api/questions?role=admin');
      const all = await res.json();
      let filtered = [];

      if (filter === 'PENDING') filtered = all.filter(q => q.status === 'PENDING');
      else if (filter === 'APPROVED') filtered = all.filter(q => q.status === 'APPROVED');
      else if (filter === 'REPORTED') filtered = all.filter(q => (q.reportCount || 0) > 0);

      const tbody = document.getElementById('admin-questions-body');
      if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: var(--text-muted); padding: 2rem;">لا توجد أسئلة في هذا القسم حالياً</td></tr>';
        return;
      }

      tbody.innerHTML = filtered.map(q => `
        <tr>
          <td><strong>${q.teacherName}</strong></td>
          <td><span class="tag-badge">${q.grade}</span><br><small>${q.subject}</small></td>
          <td>
            <strong>${q.question}</strong>
            <br>
            <small style="color: var(--text-muted);">أ: ${q.options[0]} | ب: ${q.options[1]} | ج: ${q.options[2]} | د: ${q.options[3]}</small>
          </td>
          <td><strong style="color: var(--color-emerald);">${q.options[q.correctIndex]}</strong></td>
          <td>
            ${q.status === 'PENDING' ? '⏳ قيد الانتظار' : q.status === 'APPROVED' ? '✅ معتمد' : '❌ مرفوض'}
            ${(q.reportCount || 0) > 0 ? `<br><strong style="color: var(--color-rose);">⚠️ ${q.reportCount} بلاغ</strong>` : ''}
          </td>
          <td>
            <div style="display: flex; gap: 0.4rem;">
              <button class="btn btn-primary" style="padding: 0.35rem 0.6rem; font-size: 0.8rem;" onclick="app.updateQuestionStatus('${q.id}', 'APPROVED')">اعتماد ✅</button>
              <button class="btn btn-warning" style="padding: 0.35rem 0.6rem; font-size: 0.8rem;" onclick="app.updateQuestionStatus('${q.id}', 'REJECTED')">رفض ❌</button>
              <button class="btn btn-danger" style="padding: 0.35rem 0.6rem; font-size: 0.8rem;" onclick="app.deleteQuestion('${q.id}')">حذف 🗑️</button>
            </div>
          </td>
        </tr>
      `).join('');
    } catch (e) {
      console.error(e);
    }
  },

  async updateQuestionStatus(id, newStatus) {
    this.playSound('click');
    try {
      const res = await fetch(`/api/questions/${id}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus })
      });
      if (res.ok) {
        this.loadAdminQuestions(this.adminFilter);
      }
    } catch (e) {
      console.error(e);
    }
  },

  // Center Projector & QR Code (Admin Only)
  serverNetworkInfo: null,
  projectorMode: 'wifi',
  qrCodeInstance: null,
  activeProjectorUrl: '',

  async openCenterProjector() {
    if (!this.currentUser || this.currentUser.role !== 'admin') {
      alert('عذراً! شاشة البروجيكتور والـ QR Code ميزة خاصة بمشرف المنصة فقط.');
      return;
    }

    this.showScreen('screen-center-projector');

    try {
      const res = await fetch('/api/server-info');
      this.serverNetworkInfo = await res.json();
    } catch (e) {
      console.warn('Could not load server-info', e);
    }

    this.setProjectorMode(this.projectorMode);
  },

  setProjectorMode(mode) {
    this.projectorMode = mode;
    document.querySelectorAll('.selector-buttons .btn').forEach(b => {
      b.classList.remove('active', 'btn-secondary');
      b.classList.add('btn-ghost');
    });

    const customWrap = document.getElementById('custom-url-input-wrap');
    if (customWrap) customWrap.classList.add('hidden');

    let targetUrl = window.location.origin;

    if (mode === 'wifi') {
      const btnWifi = document.getElementById('btn-mode-wifi');
      if (btnWifi) {
        btnWifi.classList.add('active', 'btn-secondary');
        btnWifi.classList.remove('btn-ghost');
      }

      let ip = '192.168.1.191';
      const port = (this.serverNetworkInfo && this.serverNetworkInfo.port) || 3000;
      if (this.serverNetworkInfo && this.serverNetworkInfo.ips && this.serverNetworkInfo.ips.length > 0) {
        const wifiIface = this.serverNetworkInfo.ips.find(i => 
          i.name.toLowerCase().includes('wi-fi') || 
          i.name.toLowerCase().includes('wireless') ||
          i.name.toLowerCase().includes('wlan')
        );
        ip = wifiIface ? wifiIface.address : this.serverNetworkInfo.ips[0].address;
      }
      targetUrl = `http://${ip}:${port}`;

    } else if (mode === 'current') {
      const btnCurrent = document.getElementById('btn-mode-current');
      if (btnCurrent) {
        btnCurrent.classList.add('active', 'btn-secondary');
        btnCurrent.classList.remove('btn-ghost');
      }
      targetUrl = window.location.origin;

    } else if (mode === 'custom') {
      const btnCustom = document.getElementById('btn-mode-custom');
      if (btnCustom) {
        btnCustom.classList.add('active', 'btn-secondary');
        btnCustom.classList.remove('btn-ghost');
      }
      if (customWrap) customWrap.classList.remove('hidden');
      const inputVal = document.getElementById('input-custom-url').value.trim();
      targetUrl = inputVal || 'https://civilization-binding-memory-cayman.trycloudflare.com';
    }

    this.activeProjectorUrl = targetUrl;
    this.renderProjectorQr(targetUrl);
  },

  updateCustomQr() {
    const val = document.getElementById('input-custom-url').value.trim();
    if (val) {
      this.activeProjectorUrl = val;
      this.renderProjectorQr(val);
    }
  },

  renderProjectorQr(url) {
    const urlTextEl = document.getElementById('projector-active-url');
    if (urlTextEl) urlTextEl.textContent = url;

    const qrContainer = document.getElementById('qrcode-canvas');
    if (!qrContainer) return;

    qrContainer.innerHTML = '';
    try {
      if (typeof QRCode !== 'undefined') {
        this.qrCodeInstance = new QRCode(qrContainer, {
          text: url,
          width: 250,
          height: 250,
          colorDark: "#0b0f19",
          colorLight: "#ffffff",
          correctLevel: QRCode.CorrectLevel.M
        });
      } else {
        qrContainer.innerHTML = `<img src="https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(url)}" alt="QR Code">`;
      }
    } catch (e) {
      qrContainer.innerHTML = `<img src="https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(url)}" alt="QR Code">`;
    }
  },

  copyProjectorUrl() {
    if (!this.activeProjectorUrl) return;
    navigator.clipboard.writeText(this.activeProjectorUrl).then(() => {
      alert('تم نسخ الرابط بنجاح! 📋\n' + this.activeProjectorUrl);
    }).catch(() => {
      prompt('انسخ الرابط يدوياً:', this.activeProjectorUrl);
    });
  },

  toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(err => {
        console.warn(`Error attempting fullscreen: ${err.message}`);
      });
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  },

  // EXCEL / CSV BULK IMPORT
  parsedExcelQuestions: [],

  downloadExcelTemplate() {
    this.playSound('click');
    if (typeof XLSX === 'undefined') {
      alert('مكتبة الإكسيل جاري تحميلها، يرجى المحاولة بعد لحظات');
      return;
    }

    const headers = ["المرحلة", "المادة", "نص السؤال", "الخيار أ", "الخيار ب", "الخيار ج", "الخيار د", "الإجابة الصحيحة", "الوقت بالثواني"];
    const sampleRows = [
      ["المرحلة الثانوية", "الفيزياء", "ما هي وحدة قياس القوة في النظام الدولي؟", "الجول", "النيوتن", "الباسكال", "الواط", "ب", 15],
      ["المرحلة الثانوية", "الرياضيات", "ما هي قيمة 3 أس 3؟", "9", "18", "27", "81", "ج", 15],
      ["المرحلة الإعدادية", "العلوم", "العضو المسؤول عن ضخ الدم في جسم الإنسان؟", "الرئة", "الكبد", "القلب", "المعدة", "ج", 15]
    ];

    const data = [headers, ...sampleRows];
    const ws = XLSX.utils.aoa_to_sheet(data);

    ws['!cols'] = [
      { wch: 18 }, { wch: 14 }, { wch: 40 },
      { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 },
      { wch: 16 }, { wch: 14 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "الأسئلة");
    XLSX.writeFile(wb, "نموذج_أسئلة_تحدي_المعرفة.xlsx");
  },

  toggleExcelImportModal(show) {
    if (!this.currentUser || (this.currentUser.role !== 'teacher' && this.currentUser.role !== 'admin')) {
      alert('يجب تسجيل الدخول كمعلم أو مشرف لاستيراد الأسئلة.');
      return;
    }

    const modal = document.getElementById('modal-excel-import');
    if (show) {
      document.getElementById('excel-teacher-name-preview').textContent = this.currentUser.name;
      document.getElementById('input-excel-file').value = '';
      document.getElementById('excel-preview-area').classList.add('hidden');
      const btnConfirm = document.getElementById('btn-confirm-excel-import');
      btnConfirm.disabled = true;
      btnConfirm.textContent = '💾 تأكيد وحفظ الأسئلة في بنك الأسئلة';
      this.parsedExcelQuestions = [];
      modal.classList.remove('hidden');
    } else {
      modal.classList.add('hidden');
    }
    this.playSound('click');
  },

  handleExcelFileSelected(event) {
    const file = event.target.files[0];
    if (!file) return;

    if (typeof XLSX === 'undefined') {
      alert('مكتبة الإكسيل غير محملة');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const jsonRows = XLSX.utils.sheet_to_json(worksheet, { defval: '' });

        if (!jsonRows || jsonRows.length === 0) {
          alert('الملف فارغ أو لا يحتوي على بيانات صالحة');
          return;
        }

        const parsed = [];
        jsonRows.forEach(row => {
          const normalized = {};
          for (const key of Object.keys(row)) {
            normalized[key.trim().toLowerCase()] = String(row[key]).trim();
          }

          const grade = normalized['المرحلة'] || normalized['المرحلة الدراسية'] || normalized['grade'] || '';
          const subject = normalized['المادة'] || normalized['المادة الدراسية'] || normalized['subject'] || '';
          const question = normalized['نص السؤال'] || normalized['السؤال'] || normalized['question'] || '';

          const optA = normalized['الخيار أ'] || normalized['خيار أ'] || normalized['خيار 1'] || normalized['أ'] || normalized['opta'] || '';
          const optB = normalized['الخيار ب'] || normalized['خيار ب'] || normalized['خيار 2'] || normalized['ب'] || normalized['optb'] || '';
          const optC = normalized['الخيار ج'] || normalized['خيار ج'] || normalized['خيار 3'] || normalized['ج'] || normalized['optc'] || '';
          const optD = normalized['الخيار د'] || normalized['خيار د'] || normalized['خيار 4'] || normalized['د'] || normalized['optd'] || '';

          let correctRaw = normalized['الإجابة الصحيحة'] || normalized['الاجابة الصحيحة'] || normalized['الإجابة'] || normalized['correct'] || '';
          let correctIndex = 0;

          if (correctRaw === 'ب' || correctRaw === '2' || correctRaw === 'b') correctIndex = 1;
          else if (correctRaw === 'ج' || correctRaw === '3' || correctRaw === 'c') correctIndex = 2;
          else if (correctRaw === 'د' || correctRaw === '4' || correctRaw === 'd') correctIndex = 3;
          else if (correctRaw === optB && optB) correctIndex = 1;
          else if (correctRaw === optC && optC) correctIndex = 2;
          else if (correctRaw === optD && optD) correctIndex = 3;

          const timeLimit = parseInt(normalized['الوقت بالثواني'] || normalized['الوقت'] || normalized['timelimit'] || '15', 10) || 15;

          if (question && optA && optB && grade && subject) {
            parsed.push({
              grade,
              subject,
              question,
              options: [optA, optB, optC || '-', optD || '-'],
              correctIndex,
              timeLimit
            });
          }
        });

        if (parsed.length === 0) {
          alert('تعذر قراءة الأسئلة! يرجى التأكد من مطابقة عناوين الأعمدة للنموذج المحمل.');
          return;
        }

        this.parsedExcelQuestions = parsed;

        document.getElementById('excel-preview-area').classList.remove('hidden');
        document.getElementById('excel-file-summary').textContent = `✅ تم استخراج ${parsed.length} سؤال بنجاح من الملف!`;

        const tbody = document.getElementById('excel-preview-tbody');
        tbody.innerHTML = parsed.slice(0, 3).map((q, idx) => `
          <tr>
            <td><strong>${q.grade}</strong><br><small style="color: var(--color-cyan);">${q.subject}</small></td>
            <td>${q.question}</td>
            <td><small>أ: ${q.options[0]} | ب: ${q.options[1]} | ج: ${q.options[2]} | د: ${q.options[3]}</small></td>
            <td><strong style="color: var(--color-emerald);">${['أ', 'ب', 'ج', 'د'][q.correctIndex]} (${q.options[q.correctIndex]})</strong></td>
          </tr>
        `).join('');

        const btnConfirm = document.getElementById('btn-confirm-excel-import');
        btnConfirm.disabled = false;
        btnConfirm.textContent = `💾 تأكيد وحفظ ${parsed.length} سؤال في بنك الأسئلة`;
        this.playSound('correct');

      } catch (err) {
        console.error('Error reading excel file:', err);
        alert('حدث خطأ أثناء قراءة ملف الإكسيل. تأكد من سلامة صيغة الملف.');
      }
    };

    reader.readAsArrayBuffer(file);
  },

  async submitExcelQuestions() {
    if (!this.parsedExcelQuestions || this.parsedExcelQuestions.length === 0) return;
    this.playSound('click');

    const btnConfirm = document.getElementById('btn-confirm-excel-import');
    btnConfirm.disabled = true;
    btnConfirm.textContent = 'جاري الحفظ... ⏳';

    try {
      const res = await fetch('/api/questions/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questions: this.parsedExcelQuestions,
          teacherId: this.currentUser.id,
          teacherName: this.currentUser.name,
          role: this.currentUser.role
        })
      });

      const data = await res.json();
      if (res.ok && data.success) {
        this.playSound('fanfare');
        alert(`🎉 مبروك! تم استيراد وحفظ ${data.count} سؤال بنجاح في بنك الأسئلة!`);
        this.toggleExcelImportModal(false);

        if (this.currentUser.role === 'teacher') {
          this.loadTeacherMyQuestions();
        } else if (this.currentUser.role === 'admin') {
          this.loadAdminQuestions(this.adminFilter);
        }
      } else {
        alert(data.error || 'حدث خطأ أثناء حفظ الأسئلة');
        btnConfirm.disabled = false;
      }
    } catch (err) {
      console.error(err);
      alert('تعذر الاتصال بالسيرفر لحفظ الأسئلة');
      btnConfirm.disabled = false;
    }
  }
};

document.addEventListener('DOMContentLoaded', () => {
  app.init();
});
