const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { v4: uuidv4 } = require('uuid');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

const PORT = process.env.PORT || 3000;
const QUESTIONS_FILE = path.join(__dirname, 'data', 'questions.json');
const USERS_FILE = path.join(__dirname, 'data', 'users.json');
const TAXONOMY_FILE = path.join(__dirname, 'data', 'taxonomy.json');

const ROOM_CAPACITY = 5;
const QUESTIONS_PER_ROUND = 4;
const COUNTDOWN_SECONDS = 5;
const SUMMARY_SECONDS = 3;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Helpers: Read / Write JSON
function readJSON(filePath, fallback = []) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const data = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(data);
  } catch (err) {
    console.error(`Error reading ${filePath}:`, err);
    return fallback;
  }
}

function writeJSON(filePath, data) {
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
    return true;
  } catch (err) {
    console.error(`Error writing ${filePath}:`, err);
    return false;
  }
}

// REST: Server Network Info (For Center Admin QR Code)
app.get('/api/server-info', (req, res) => {
  const interfaces = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push({ name, address: iface.address });
      }
    }
  }
  res.json({ ips, port: PORT });
});

// REST: Taxonomy — merges fixed taxonomy + any new grades/subjects found in questions bank
app.get('/api/taxonomy', (req, res) => {
  const taxonomy = readJSON(TAXONOMY_FILE, { grades: [] });
  const questions = readJSON(QUESTIONS_FILE, []);

  // Build a merged map starting from taxonomy
  const gradeMap = {};
  taxonomy.grades.forEach(g => {
    gradeMap[g.name] = new Set(g.subjects);
  });

  // Add any grades/subjects from APPROVED questions not in taxonomy
  questions
    .filter(q => q.status === 'APPROVED' && q.grade && q.subject)
    .forEach(q => {
      if (!gradeMap[q.grade]) {
        gradeMap[q.grade] = new Set();
      }
      gradeMap[q.grade].add(q.subject);
    });

  const mergedGrades = Object.keys(gradeMap).map(gradeName => ({
    name: gradeName,
    subjects: [...gradeMap[gradeName]]
  }));

  res.json({ grades: mergedGrades });
});

// REST: Authentication
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body;
  const users = readJSON(USERS_FILE, []);
  const user = users.find(u => u.username.toLowerCase() === (username || '').toLowerCase() && u.password === password);

  if (!user) {
    return res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
  }

  const { password: _, ...userData } = user;
  res.json({ success: true, user: userData });
});

app.post('/api/auth/register', (req, res) => {
  const { username, password, name, role, avatar } = req.body;
  if (!username || !password || !name || !role) {
    return res.status(400).json({ error: 'يرجى ملء جميع الحقول المطلوبة' });
  }

  const users = readJSON(USERS_FILE, []);
  if (users.some(u => u.username.toLowerCase() === username.toLowerCase())) {
    return res.status(400).json({ error: 'اسم المستخدم مسجل مسبقاً، اختر اسماً آخر' });
  }

  const newUser = {
    id: 'u_' + Date.now(),
    username,
    password,
    name,
    role: (role === 'teacher' ? 'teacher' : 'student'),
    avatar: avatar || (role === 'teacher' ? '👨‍🏫' : '🎮'),
    globalScore: 0,
    matchesPlayed: 0,
    firstPlaces: 0
  };

  users.push(newUser);
  writeJSON(USERS_FILE, users);

  const { password: _, ...userData } = newUser;
  res.status(201).json({ success: true, user: userData });
});

// REST: Questions Management
app.get('/api/questions', (req, res) => {
  const { role, teacherId } = req.query;
  const questions = readJSON(QUESTIONS_FILE, []);

  if (role === 'admin') {
    // Admin sees all questions
    return res.json(questions);
  } else if (role === 'teacher' && teacherId) {
    // Teacher sees their own questions (all statuses)
    return res.json(questions.filter(q => q.teacherId === teacherId));
  } else {
    // Public / Student: only approved questions
    return res.json(questions.filter(q => q.status === 'APPROVED'));
  }
});

// Teacher submits a new question (starts as PENDING for admin approval)
app.post('/api/questions', (req, res) => {
  const { grade, subject, question, options, correctIndex, timeLimit, teacherId, teacherName } = req.body;
  if (!grade || !subject || !question || !options || options.length !== 4 || correctIndex === undefined) {
    return res.status(400).json({ error: 'بيانات السؤال غير مكتملة' });
  }

  const questions = readJSON(QUESTIONS_FILE, []);
  const newQuestion = {
    id: 'q_' + Date.now(),
    grade,
    subject,
    question,
    options,
    correctIndex: parseInt(correctIndex, 10),
    timeLimit: parseInt(timeLimit || 15, 10),
    teacherId: teacherId || 'unknown_teacher',
    teacherName: teacherName || 'معلم معتمد',
    status: 'PENDING', // Needs admin approval!
    ratings: [],
    calculatedDifficulty: 'UNRATED',
    reportCount: 0
  };

  questions.push(newQuestion);
  writeJSON(QUESTIONS_FILE, questions);
  res.status(201).json({ success: true, question: newQuestion });
});

// Bulk upload questions from Excel / CSV
app.post('/api/questions/bulk', (req, res) => {
  const { questions: newQuestions, teacherId, teacherName, role } = req.body;
  if (!Array.isArray(newQuestions) || newQuestions.length === 0) {
    return res.status(400).json({ error: 'لم يتم العثور على أي أسئلة صالحة للرفع' });
  }

  const questions = readJSON(QUESTIONS_FILE, []);
  const defaultStatus = (role === 'admin') ? 'APPROVED' : 'PENDING';
  let addedCount = 0;

  newQuestions.forEach((q, idx) => {
    if (q.question && q.options && q.options.length === 4 && q.grade && q.subject && q.correctIndex !== undefined) {
      const newQuestion = {
        id: 'q_' + (Date.now() + idx + Math.floor(Math.random() * 1000)),
        grade: q.grade,
        subject: q.subject,
        question: q.question,
        options: q.options,
        correctIndex: parseInt(q.correctIndex, 10),
        timeLimit: parseInt(q.timeLimit || 15, 10),
        teacherId: teacherId || 'unknown_teacher',
        teacherName: teacherName || 'معلم معتمد',
        status: defaultStatus,
        ratings: [],
        calculatedDifficulty: 'UNRATED',
        reportCount: 0
      };
      questions.push(newQuestion);
      addedCount++;
    }
  });

  writeJSON(QUESTIONS_FILE, questions);
  res.status(201).json({ success: true, count: addedCount });
});

// Admin approves or rejects a question
app.put('/api/questions/:id/status', (req, res) => {
  const { status } = req.body; // 'APPROVED' or 'REJECTED'
  if (!['APPROVED', 'REJECTED'].includes(status)) {
    return res.status(400).json({ error: 'حالة غير صالحة' });
  }

  const questions = readJSON(QUESTIONS_FILE, []);
  const q = questions.find(item => item.id === req.params.id);
  if (!q) return res.status(404).json({ error: 'السؤال غير موجود' });

  q.status = status;
  writeJSON(QUESTIONS_FILE, questions);
  res.json({ success: true, question: q });
});

// Delete question (teacher or admin)
app.delete('/api/questions/:id', (req, res) => {
  const questions = readJSON(QUESTIONS_FILE, []);
  const filtered = questions.filter(q => q.id !== req.params.id);
  writeJSON(QUESTIONS_FILE, filtered);
  res.json({ success: true });
});

// Students rate a question after the match
// Rating values: 1 (Easy), 2 (Medium), 3 (Hard), 0 (Report/Error)
app.post('/api/questions/:id/rate', (req, res) => {
  const { studentId, rating } = req.body;
  const numRating = parseInt(rating, 10);
  if (![0, 1, 2, 3].includes(numRating)) {
    return res.status(400).json({ error: 'تقييم غير صالح' });
  }

  const questions = readJSON(QUESTIONS_FILE, []);
  const q = questions.find(item => item.id === req.params.id);
  if (!q) return res.status(404).json({ error: 'السؤال غير موجود' });

  if (!q.ratings) q.ratings = [];

  // Remove previous rating from this student if any
  q.ratings = q.ratings.filter(r => r.studentId !== studentId);
  q.ratings.push({ studentId, rating: numRating });

  if (numRating === 0) {
    q.reportCount = (q.reportCount || 0) + 1;
  }

  // Recalculate majority difficulty based on non-zero votes
  const validVotes = q.ratings.filter(r => r.rating > 0).map(r => r.rating);
  if (validVotes.length > 0) {
    const counts = { 1: 0, 2: 0, 3: 0 };
    validVotes.forEach(v => counts[v]++);

    if (counts[3] > counts[2] && counts[3] > counts[1]) {
      q.calculatedDifficulty = 'HARD';
    } else if (counts[1] > counts[2] && counts[1] > counts[3]) {
      q.calculatedDifficulty = 'EASY';
    } else {
      q.calculatedDifficulty = 'MEDIUM';
    }
  }

  writeJSON(QUESTIONS_FILE, questions);
  res.json({ success: true, calculatedDifficulty: q.calculatedDifficulty });
});

// Leaderboards
// 1. Students Global Leaderboard
app.get('/api/leaderboard/students', (req, res) => {
  const users = readJSON(USERS_FILE, []);
  const students = users
    .filter(u => u.role === 'student')
    .map(u => ({
      id: u.id,
      name: u.name,
      avatar: u.avatar,
      globalScore: u.globalScore || 0,
      matchesPlayed: u.matchesPlayed || 0,
      firstPlaces: u.firstPlaces || 0
    }))
    .sort((a, b) => b.globalScore - a.globalScore);

  res.json(students);
});

// 2. Teachers Hall of Fame (لوحة شرف المعلمين)
app.get('/api/leaderboard/teachers', (req, res) => {
  const users = readJSON(USERS_FILE, []);
  const questions = readJSON(QUESTIONS_FILE, []);
  const teachers = users.filter(u => u.role === 'teacher');

  const stats = teachers.map(t => {
    const teacherQuestions = questions.filter(q => q.teacherId === t.id && q.status === 'APPROVED');
    const easyCount = teacherQuestions.filter(q => q.calculatedDifficulty === 'EASY').length;
    const mediumCount = teacherQuestions.filter(q => q.calculatedDifficulty === 'MEDIUM').length;
    const hardCount = teacherQuestions.filter(q => q.calculatedDifficulty === 'HARD').length;
    const unratedCount = teacherQuestions.filter(q => q.calculatedDifficulty === 'UNRATED').length;

    return {
      id: t.id,
      name: t.name,
      avatar: t.avatar,
      totalApproved: teacherQuestions.length,
      easyCount,
      mediumCount,
      hardCount,
      unratedCount
    };
  }).sort((a, b) => b.totalApproved - a.totalApproved);

  res.json(stats);
});

// Real-Time Matchmaking & Game State
const rooms = {};

function sortLeaderboard(players) {
  return [...players].sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    return a.totalTimeMs - b.totalTimeMs; // Tie breaker: fastest total milliseconds!
  });
}

function findOrCreateRoom(grade, subject) {
  for (const roomId in rooms) {
    const room = rooms[roomId];
    if (room.grade === grade && room.subject === subject && room.status === 'WAITING' && room.players.length < ROOM_CAPACITY) {
      return room;
    }
  }

  const roomId = 'room_' + uuidv4().substring(0, 6);
  const newRoom = {
    id: roomId,
    grade,
    subject,
    players: [],
    status: 'WAITING',
    currentQuestionIndex: 0,
    questions: [],
    questionStartTime: 0,
    timer: null,
    answersReceived: 0
  };

  rooms[roomId] = newRoom;
  return newRoom;
}

function startCountdown(room) {
  if (room.status !== 'WAITING') return;
  room.status = 'COUNTDOWN';

  // Only pick APPROVED questions for this grade & subject
  const allQuestions = readJSON(QUESTIONS_FILE, [])
    .filter(q => q.grade === room.grade && q.subject === room.subject && q.status === 'APPROVED');

  if (allQuestions.length === 0) {
    // Fallback: any approved questions
    const fallbackApproved = readJSON(QUESTIONS_FILE, []).filter(q => q.status === 'APPROVED');
    room.questions = [...fallbackApproved].sort(() => 0.5 - Math.random()).slice(0, QUESTIONS_PER_ROUND);
  } else {
    // Pick exactly QUESTIONS_PER_ROUND (e.g. 4 questions) at random!
    room.questions = [...allQuestions].sort(() => 0.5 - Math.random()).slice(0, QUESTIONS_PER_ROUND);
  }

  let count = COUNTDOWN_SECONDS;
  io.to(room.id).emit('countdown_start', { count, roomCapacity: ROOM_CAPACITY });

  const interval = setInterval(() => {
    count--;
    if (count > 0) {
      io.to(room.id).emit('countdown_tick', { count });
    } else {
      clearInterval(interval);
      startMatch(room);
    }
  }, 1000);
}

function startMatch(room) {
  room.status = 'IN_PROGRESS';
  room.currentQuestionIndex = 0;
  sendQuestion(room);
}

function sendQuestion(room) {
  if (!rooms[room.id]) return;
  const currentQ = room.questions[room.currentQuestionIndex];
  if (!currentQ) {
    endGame(room);
    return;
  }

  room.status = 'QUESTION_ACTIVE';
  room.questionStartTime = Date.now();
  room.answersReceived = 0;

  room.players.forEach(p => {
    p.currentAnswer = null;
  });

  io.to(room.id).emit('new_question', {
    questionIndex: room.currentQuestionIndex + 1,
    totalQuestions: room.questions.length,
    question: currentQ.question,
    options: currentQ.options,
    timeLimit: currentQ.timeLimit,
    startTime: room.questionStartTime,
    teacherName: currentQ.teacherName || 'معلم معتمد' // Attribution!
  });

  if (room.timer) clearTimeout(room.timer);
  room.timer = setTimeout(() => {
    handleQuestionTimeout(room);
  }, currentQ.timeLimit * 1000);
}

function handleQuestionTimeout(room) {
  if (room.status !== 'QUESTION_ACTIVE') return;
  const currentQ = room.questions[room.currentQuestionIndex];
  const maxTimeMs = currentQ.timeLimit * 1000;

  room.players.forEach(p => {
    if (!p.currentAnswer) {
      p.currentAnswer = {
        optionIndex: -1,
        isCorrect: false,
        timeMs: maxTimeMs,
        pointsEarned: 0
      };
      p.totalTimeMs += maxTimeMs;
    }
  });

  showRoundSummary(room);
}

function showRoundSummary(room) {
  if (room.timer) clearTimeout(room.timer);
  room.status = 'ROUND_SUMMARY';
  const currentQ = room.questions[room.currentQuestionIndex];

  const roundResults = room.players.map(p => ({
    socketId: p.socketId,
    name: p.name,
    avatar: p.avatar,
    selectedOption: p.currentAnswer ? p.currentAnswer.optionIndex : -1,
    isCorrect: p.currentAnswer ? p.currentAnswer.isCorrect : false,
    timeMs: p.currentAnswer ? p.currentAnswer.timeMs : currentQ.timeLimit * 1000,
    pointsEarned: p.currentAnswer ? p.currentAnswer.pointsEarned : 0,
    totalScore: p.score,
    totalTimeMs: p.totalTimeMs
  }));

  const leaderboard = sortLeaderboard(room.players);

  io.to(room.id).emit('round_summary', {
    correctIndex: currentQ.correctIndex,
    results: roundResults,
    leaderboard: leaderboard.map((p, idx) => ({
      rank: idx + 1,
      name: p.name,
      avatar: p.avatar,
      score: p.score,
      totalTimeMs: p.totalTimeMs
    }))
  });

  setTimeout(() => {
    if (!rooms[room.id]) return;
    room.currentQuestionIndex++;
    if (room.currentQuestionIndex < room.questions.length) {
      sendQuestion(room);
    } else {
      endGame(room);
    }
  }, SUMMARY_SECONDS * 1000);
}

// Reverse points lookup:
// 1st place -> 5 points
// 2nd place -> 4 points
// 3rd place -> 3 points
// 4th place -> 2 points
// 5th place -> 1 point
function getPointsByRank(rank) {
  const pointsMap = { 1: 5, 2: 4, 3: 3, 4: 2, 5: 1 };
  return pointsMap[rank] || 1;
}

function endGame(room) {
  room.status = 'FINISHED';
  const finalLeaderboard = sortLeaderboard(room.players).map((p, idx) => ({
    rank: idx + 1,
    name: p.name,
    avatar: p.avatar,
    score: p.score,
    totalTimeMs: p.totalTimeMs,
    socketId: p.socketId,
    userId: p.userId,
    globalPointsAwarded: getPointsByRank(idx + 1) // e.g. 5, 4, 3, 2, 1
  }));

  // Update persistent user profiles in USERS_FILE
  const users = readJSON(USERS_FILE, []);
  finalLeaderboard.forEach(p => {
    if (p.userId) {
      const user = users.find(u => u.id === p.userId);
      if (user) {
        user.globalScore = (user.globalScore || 0) + p.globalPointsAwarded;
        user.matchesPlayed = (user.matchesPlayed || 0) + 1;
        if (p.rank === 1) {
          user.firstPlaces = (user.firstPlaces || 0) + 1;
        }
        p.newGlobalScore = user.globalScore;
      }
    }
  });
  writeJSON(USERS_FILE, users);

  // Prepare questions review list with teacher names
  const matchQuestionsReview = room.questions.map(q => ({
    id: q.id,
    question: q.question,
    options: q.options,
    correctIndex: q.correctIndex,
    teacherName: q.teacherName,
    calculatedDifficulty: q.calculatedDifficulty || 'UNRATED'
  }));

  io.to(room.id).emit('game_over', {
    leaderboard: finalLeaderboard,
    questionsReview: matchQuestionsReview
  });

  setTimeout(() => {
    delete rooms[room.id];
  }, 180000);
}

// Socket Connections
io.on('connection', (socket) => {
  let userRoomId = null;

  socket.on('join_lobby', ({ userId, name, grade, subject, avatar, globalScore }) => {
    const room = findOrCreateRoom(grade, subject);
    userRoomId = room.id;
    socket.join(room.id);

    // Get latest global score from DB if userId exists
    let realGlobalScore = globalScore || 0;
    if (userId) {
      const users = readJSON(USERS_FILE, []);
      const u = users.find(usr => usr.id === userId);
      if (u) realGlobalScore = u.globalScore || 0;
    }

    const player = {
      socketId: socket.id,
      userId: userId || null,
      name: name || 'متسابق ' + (room.players.length + 1),
      avatar: avatar || '🎮',
      globalScore: realGlobalScore,
      score: 0,
      totalTimeMs: 0,
      currentAnswer: null
    };

    room.players.push(player);

    io.to(room.id).emit('lobby_update', {
      roomId: room.id,
      grade: room.grade,
      subject: room.subject,
      players: room.players.map(p => ({
        socketId: p.socketId,
        userId: p.userId,
        name: p.name,
        avatar: p.avatar,
        globalScore: p.globalScore
      })),
      capacity: ROOM_CAPACITY
    });

    if (room.players.length >= ROOM_CAPACITY) {
      startCountdown(room);
    }
  });

  socket.on('force_start_match', () => {
    if (userRoomId && rooms[userRoomId]) {
      const room = rooms[userRoomId];
      if (room.status === 'WAITING' && room.players.length > 0) {
        startCountdown(room);
      }
    }
  });

  socket.on('submit_answer', ({ optionIndex }) => {
    if (!userRoomId || !rooms[userRoomId]) return;
    const room = rooms[userRoomId];
    if (room.status !== 'QUESTION_ACTIVE') return;

    const player = room.players.find(p => p.socketId === socket.id);
    if (!player || player.currentAnswer) return;

    const now = Date.now();
    const timeMs = Math.max(50, now - room.questionStartTime);
    const currentQ = room.questions[room.currentQuestionIndex];
    const isCorrect = (optionIndex === currentQ.correctIndex);
    const maxTimeMs = currentQ.timeLimit * 1000;

    let pointsEarned = 0;
    if (isCorrect) {
      const speedRatio = Math.max(0, (maxTimeMs - timeMs) / maxTimeMs);
      const speedBonus = Math.round(500 * speedRatio);
      pointsEarned = 1000 + speedBonus;
      player.score += pointsEarned;
    }

    player.totalTimeMs += timeMs;
    player.currentAnswer = {
      optionIndex,
      isCorrect,
      timeMs,
      pointsEarned
    };

    room.answersReceived++;

    io.to(room.id).emit('player_locked_in', {
      socketId: socket.id,
      name: player.name,
      answersCount: room.answersReceived,
      totalPlayers: room.players.length
    });

    if (room.answersReceived >= room.players.length) {
      showRoundSummary(room);
    }
  });

  socket.on('disconnect', () => {
    if (userRoomId && rooms[userRoomId]) {
      const room = rooms[userRoomId];
      room.players = room.players.filter(p => p.socketId !== socket.id);

      if (room.status === 'WAITING') {
        io.to(room.id).emit('lobby_update', {
          roomId: room.id,
          grade: room.grade,
          subject: room.subject,
          players: room.players.map(p => ({
            socketId: p.socketId,
            userId: p.userId,
            name: p.name,
            avatar: p.avatar,
            globalScore: p.globalScore
          })),
          capacity: ROOM_CAPACITY
        });

        if (room.players.length === 0) {
          delete rooms[room.id];
        }
      }
    }
  });
});

server.listen(PORT, () => {
  console.log(`Quiz Battle Arena Enhanced Server running on http://localhost:${PORT}`);
});
